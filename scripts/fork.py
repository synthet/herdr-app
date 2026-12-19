#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Keep the fork's changes on top of upstream Herdr.

  status      what upstream has that the fork doesn't, and what would conflict
  merge       start a merge of upstream on a sync branch
  conflicts   what is still unresolved, with what each side did
  audit       lines either side added that the result lost
  regen       rebuild the generated files
  check       the fork's changes are all still there (also run by CI)
  finish      check everything, then commit the merge
  abort       drop an unfinished merge

fork/fork.toml holds the rules; fork/README.md explains them. Upstream is read
only: this script fetches it by URL and never pushes, adds a remote or writes
git config.
"""
from __future__ import annotations

import argparse
import datetime
import functools
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

try:
    import tomllib
except ImportError:  # pragma: no cover
    sys.exit("fork.py needs Python 3.11 or newer")

MANIFEST = "fork/fork.toml"
UPSTREAM_MD = "UPSTREAM.md"
NOTICE = "Modified by the Synth Mux project"
REF_OURS, REF_THEIRS, REF_BASE = "refs/fork/ours", "refs/fork/upstream", "refs/fork/base"
ZERO = "0" * 40


class Stop(Exception):
    """A problem to show without a traceback."""


# --- git -------------------------------------------------------------------


def git_bytes(*args, data=None, ok=(0,), env=None) -> bytes:
    run = subprocess.run(["git", "-c", "core.quotepath=false", *args], input=data, capture_output=True,
                         env={**os.environ, **(env or {})})
    if run.returncode not in ok:
        raise Stop(f"git {' '.join(args[:3])} failed: {run.stderr.decode('utf-8', 'replace').strip()}")
    return run.stdout


def git(*args, data=None, ok=(0,), env=None) -> str:
    return git_bytes(*args, data=data, ok=ok, env=env).decode("utf-8", "replace")


def rev(name):
    out = git("rev-parse", "--verify", "--quiet", name + "^{commit}", ok=(0, 1, 128)).strip()
    return out or None


def short(commit):
    return commit[:8]


def describe(commit):
    return git("describe", "--tags", "--match", "v*", commit, ok=(0, 128)).strip()


def tree(commit):
    """path -> (mode, type, oid)"""
    out = {}
    for row in git("ls-tree", "-r", "-z", commit).split("\0"):
        if row:
            meta, path = row.split("\t", 1)
            mode, kind, oid = meta.split()
            out[path] = (mode, kind, oid)
    return out


def blobs(oids):
    """oid -> bytes, in one git process."""
    oids = list(dict.fromkeys(oids))
    if not oids:
        return {}
    raw = git_bytes("cat-file", "--batch", data="\n".join(oids).encode() + b"\n")
    out, at = {}, 0
    for oid in oids:
        end = raw.index(b"\n", at)
        head = raw[at:end].split()
        if len(head) != 3:
            raise Stop(f"missing object {oid}")
        size = int(head[2])
        out[oid] = raw[end + 1:end + 1 + size]
        at = end + 2 + size
    return out


def unmerged():
    """path -> {stage: (mode, oid)}"""
    out = {}
    for row in git("ls-files", "-u", "-z").split("\0"):
        if row:
            meta, path = row.split("\t", 1)
            mode, oid, stage = meta.split()
            out.setdefault(path, {})[int(stage)] = (mode, oid)
    return out


# --- manifest --------------------------------------------------------------


@functools.lru_cache(maxsize=None)
def glob(pattern):
    """** crosses folders, * does not."""
    out = re.escape(pattern).replace(r"\*\*", ".*").replace(r"\*", "[^/]*").replace(r"\?", "[^/]")
    return re.compile(out + r"\Z")


def matches(path, patterns):
    return any(glob(p).match(path) for p in patterns)


def is_text(data):
    return b"\0" not in data[:8000]


HASH_COMMENTS = {".py", ".sh", ".ps1", ".toml", ".yml", ".yaml", ""}


def is_comment(path, line):
    s = line.lstrip()
    name = path.rsplit("/", 1)[-1]
    ext = "." + name.rsplit(".", 1)[-1] if "." in name else ""
    if path.endswith(".d.ts"):
        return False  # the API's documentation
    if ext in {".rs", ".js", ".ts", ".css"}:
        return s.startswith(("//", "/*", "* "))
    return ext in HASH_COMMENTS and s.startswith("#")


def written(generated):
    """Every file a generated entry's command writes."""
    return [generated["path"], *generated.get("also", [])]


class Manifest:
    def __init__(self, data):
        self.data = data
        self.upstream = data["upstream"]
        names = data.get("names", {})
        self.skip = names.get("skip", [])
        keep = names.get("keep", [])
        self.keep = re.compile("|".join(f"(?:{k})" for k in keep)) if keep else None
        self.rules = [(re.compile(r["from"]), r["to"], r.get("comments", True)) for r in names.get("rule", [])]
        self.hint = re.compile("|".join(f"(?:{r['from']})" for r in names.get("rule", [])) or r"(?!)")
        self.allow = {p: [re.compile(x) for x in xs] for p, xs in names.get("allow", {}).items()}
        self.moves = data.get("moves", {})
        paths = data.get("paths", {})
        self.ours, self.removed = paths.get("ours", []), paths.get("removed", [])
        self.generated = data.get("generated", [])
        self.deltas = data.get("delta", [])

    @classmethod
    def load(cls, root):
        with open(Path(root) / MANIFEST, "rb") as f:
            return cls(tomllib.load(f))

    def line(self, path, line):
        """One line as the fork would write it."""
        if not self.hint.search(line):
            return line
        comment = is_comment(path, line)
        spans = [m.span() for m in self.keep.finditer(line)] if self.keep else []
        pieces, at = [], 0
        for a, b in spans:
            pieces += [(line[at:a], True), (line[a:b], False)]
            at = b
        pieces.append((line[at:], True))
        out = []
        for piece, change in pieces:
            if change:
                for pattern, to, in_comments in self.rules:
                    if in_comments or not comment:
                        piece = pattern.sub(to, piece)
            out.append(piece)
        return "".join(out)

    def translate(self, path, data, ours=None):
        """A file's content with the fork's names. A line the fork left as it
        was stays that way, so it matches the fork's copy exactly."""
        if not is_text(data) or matches(path, self.skip):
            return data
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            return data
        kept = set(ours.decode("utf-8", "replace").split("\n")) if ours and is_text(ours) else set()
        out = []
        for line in text.split("\n"):
            new = self.line(path, line)
            out.append(line if new != line and line in kept and new not in kept else new)
        return "\n".join(out).encode("utf-8")

    def path(self, path):
        return self.moves.get(path, path)

    def start(self, path):
        return next((g["start"] for g in self.generated if path in written(g)), None)


# --- the merge -------------------------------------------------------------


class Merge:
    """Upstream's change, translated to the fork's names, merged into the fork.

    base and theirs are rebuilt as trees that use the fork's names, paths and
    removals. Git then merges those, with its own rename detection.
    """

    def __init__(self, manifest, ours, theirs, base=None):
        version = git("version")
        if tuple(map(int, re.findall(r"\d+", version)[:2])) < (2, 40):
            raise Stop(f"needs git 2.40 or newer, this is {version.strip()}")
        self.m = manifest
        self.ours, self.theirs = ours, theirs
        self.base = base or git("merge-base", ours, theirs, ok=(0, 1)).strip()
        if not self.base:
            raise Stop("no common commit with upstream: was an earlier sync squashed? See fork/README.md")
        self.skipped = []  # upstream changes that are not taken, as (kind, path)
        self._build()

    def _build(self):
        b, t, o = tree(self.base), tree(self.theirs), tree(self.ours)
        self.o = o
        changed = [p for p in sorted(set(b) | set(t)) if b.get(p) != t.get(p)]
        self.changed = changed
        need = [e[2] for p in changed for e in (b.get(p), t.get(p), o.get(self.m.path(p))) if e and e[1] == "blob"]
        content = blobs(need)
        new_b, new_t = {}, {}
        for p, e in b.items():
            if p not in self.m.moves and not matches(p, self.m.removed):
                new_b[p] = e
        for p in self.m.moves:
            if p in b:
                new_b[self.m.path(p)] = b[p]
        new_t = dict(new_b)
        fresh = {}  # (path, oid) -> bytes to write

        def put(target, p, entry, mine):
            q = self.m.path(p)
            if entry is None:
                target.pop(q, None)
                return
            mode, kind, oid = entry
            if kind == "blob":
                data = content[oid]
                new = self.m.translate(p, data, mine)
                if new != data:
                    oid = fresh.setdefault((q, oid), new)
            target[q] = (mode, kind, oid)

        for p in changed:
            q = self.m.path(p)
            if matches(p, self.m.removed):
                self.skipped.append(("removed here", p))
                continue
            mine = o.get(q)
            mine_data = content.get(mine[2]) if mine else None
            put(new_b, p, b.get(p), mine_data)
            put(new_t, p, t.get(p), mine_data)
            start = self.m.start(p) or ("ours" if matches(q, self.m.ours) else None)
            if start == "ours":
                # Same on both sides: git sees no upstream change to take.
                if q in new_t:
                    new_b[q] = new_t[q]
                else:
                    new_b.pop(q, None)
                if self.m.start(p) is None:
                    self.skipped.append(("fork's version kept", p))
            elif start == "theirs" and mine:
                new_b[q] = mine
        self._write(fresh, new_b, new_t)
        self.fresh = fresh
        stamp = {"GIT_AUTHOR_NAME": "fork.py", "GIT_AUTHOR_EMAIL": "fork@localhost", "GIT_COMMITTER_NAME": "fork.py",
                 "GIT_COMMITTER_EMAIL": "fork@localhost", "GIT_AUTHOR_DATE": "@0 +0000", "GIT_COMMITTER_DATE": "@0 +0000"}
        self.base_commit = git("commit-tree", self._tree(new_b), "-m", "upstream before, in the fork's names", env=stamp).strip()
        self.theirs_commit = git("commit-tree", self._tree(new_t), "-p", self.base_commit, "-m",
                                 "upstream now, in the fork's names", env=stamp).strip()

    def _write(self, fresh, *trees):
        """Stores translated blobs, then swaps their ids into the trees."""
        with tempfile.TemporaryDirectory(prefix="fork-") as d:
            values = list(dict.fromkeys(v for v in fresh.values()))
            files = []
            for i, v in enumerate(values):
                f = os.path.join(d, str(i))
                with open(f, "wb") as out:
                    out.write(v)
                files.append(f)
            ids = git("hash-object", "-w", "--no-filters", "--stdin-paths", data="\n".join(files).encode()).split() if files else []
        oid = dict(zip(values, ids))
        for t in trees:
            for p, (mode, kind, x) in list(t.items()):
                if isinstance(x, bytes):
                    t[p] = (mode, kind, oid[x])

    @staticmethod
    def _tree(entries):
        with tempfile.TemporaryDirectory(prefix="fork-") as d:
            env = {"GIT_INDEX_FILE": os.path.join(d, "index")}
            rows = "".join(f"{mode} {oid}\t{p}\0" for p, (mode, _, oid) in entries.items())
            git("update-index", "-z", "--index-info", data=rows.encode(), env=env)
            return git("write-tree", env=env).strip()

    def run(self, refs=False):
        """(tree, {path: {stage: (mode, oid)}}). With refs, the sides get names
        for the conflict markers and for git show."""
        base, ours, theirs = self.base_commit, self.ours, self.theirs_commit
        if refs:
            for ref, commit in ((REF_OURS, ours), (REF_THEIRS, theirs), (REF_BASE, base)):
                git("update-ref", ref, commit)
            base, ours, theirs = REF_BASE, REF_OURS, REF_THEIRS
        out = git("-c", "merge.conflictStyle=zdiff3", "-c", "merge.renameLimit=30000", "merge-tree", "--write-tree", "-z",
                  "--no-messages", f"--merge-base={base}", ours, theirs, ok=(0, 1))
        fields = out.split("\0")
        result, stages, i = fields[0], {}, 1
        while i < len(fields) and fields[i]:
            meta, path = fields[i].split("\t", 1)
            mode, oid, stage = meta.split()
            stages.setdefault(path, {})[int(stage)] = (mode, oid)
            i += 1
        return result, stages

    def commits(self, *paths):
        span = f"{self.base}..{self.theirs}"
        return [l for l in git("log", "--format=%h %s", span, "--", *paths).splitlines() if l]

    def upstream_paths(self, path):
        """The upstream names of a fork path."""
        return [k for k, v in self.m.moves.items() if v == path] or [path]


def drop_refs():
    for ref in (REF_OURS, REF_THEIRS, REF_BASE):
        git("update-ref", "-d", ref)


def fetch(manifest, to=None):
    """The upstream commit to merge."""
    if to and rev(to):
        return rev(to)
    git("fetch", "--no-tags", "--quiet", manifest.upstream["url"], to or manifest.upstream["branch"])
    return rev("FETCH_HEAD")


def merging():
    return rev("MERGE_HEAD")


# --- audit -----------------------------------------------------------------


def body(data):
    """Lines that carry meaning, without indentation."""
    if data is None or not is_text(data):
        return Counter()
    lines = (l.strip() for l in data.decode("utf-8", "replace").replace("\r\n", "\n").split("\n"))
    return Counter(l for l in lines if len(re.findall(r"\w", l)) >= 4)


def lost_lines(base, ours, theirs, result):
    """What a resolution dropped: lines one side added that the result lacks,
    and lines one side deleted that came back."""
    b, o, t, r = body(base), body(ours), body(theirs), body(result)
    return {
        "fork lines lost": (o - b) - r,
        "upstream lines lost": (t - b) - r,
        "fork deletions undone": ((b - o) & (r - o)) - (t - b),
        "upstream deletions undone": ((b - t) & (r - t)) - (o - b),
    }


def audit(merge, read):
    """path -> findings, for the files upstream changed."""
    base, theirs = tree(merge.base_commit), tree(merge.theirs_commit)
    paths = [p for p in sorted(set(base) | set(theirs)) if base.get(p) != theirs.get(p) and merge.m.start(p) is None]
    side = lambda t, p: t[p][2] if p in t and t[p][1] == "blob" else None
    content = blobs([x for p in paths for x in (side(base, p), side(theirs, p), side(merge.o, p)) if x])
    get = lambda t, p: content.get(side(t, p))
    out = {}
    for p in paths:
        found = {k: v for k, v in lost_lines(get(base, p), get(merge.o, p), get(theirs, p), read(p)).items() if v}
        if found:
            out[p] = found
    return out


def new_names(merge):
    """Upstream's new lines that name Herdr: (renamed by the rules, left alone)."""
    b, t = tree(merge.base), tree(merge.theirs)
    paths = [p for p in merge.changed if p in t and t[p][1] == "blob" and not matches(p, merge.m.skip + merge.m.removed)
             and not matches(merge.m.path(p), merge.m.ours) and merge.m.start(p) is None]
    content = blobs([e[p][2] for p in paths for e in (b, t) if p in e])
    renamed, left = [], []
    for p in paths:
        new = body(content[t[p][2]]) - (body(content[b[p][2]]) if p in b else Counter())
        for line in new:
            if re.search("herdr", line, re.I):
                to = merge.m.line(p, line)
                if to != line:
                    renamed.append((p, to))
                elif not is_comment(p, line) and not (merge.m.keep and merge.m.keep.search(line)):
                    left.append((p, line))
    return renamed, left


def show_names(merge):
    renamed, left = new_names(merge)
    for title, rows in (("renamed automatically: is each one still true for Synth Mux?", renamed),
                        ("still say Herdr: rename, or leave on purpose?", left)):
        if rows:
            print(f"\n{title}")
            for p, line in rows:
                print(f"  {p}: {line[:150]}")
    if not renamed and not left:
        print("no new upstream line names Herdr")


def differs(line, others, width=140):
    """A long line from where it stops matching the closest other line."""
    if len(line) <= width:
        return line
    at = max((len(os.path.commonprefix([line, o])) for o in others), default=0)
    start = max(0, min(at - 40, len(line) - width))
    return ("..." if start else "") + line[start:start + width] + ("..." if start + width < len(line) else "")


def show_audit(found, read, limit=12):
    for path, kinds in found.items():
        now = body(read(path))
        print(f"\n{path}")
        for kind, lines in kinds.items():
            print(f"  {kind}: {sum(lines.values())}")
            for line in list(lines)[:limit]:
                print(f"    {differs(line, now)}")
            if len(lines) > limit:
                print(f"    ... {len(lines) - limit} more")


# --- check -----------------------------------------------------------------


def tracked(root):
    files = dict.fromkeys(f for f in git("ls-files", "-z").split("\0") if f)  # a conflict lists a file three times
    return [f for f in files if (Path(root) / f).is_file()]


def recorded(root):
    """(commit, {submodule: commit}) as UPSTREAM.md says."""
    text = (Path(root) / UPSTREAM_MD).read_text(encoding="utf-8")
    commit = re.search(r"\| Upstream commit \| `([0-9a-f]{40})`", text)
    if not commit:
        raise Stop(f"{UPSTREAM_MD} has no 'Upstream commit' row")
    sub = re.search(r"submodule \| `([0-9a-f]{40})`", text)
    return commit[1], sub[1] if sub else None


def check_names(m, files, read):
    out = []
    for f in files:
        if matches(f, m.skip):
            continue
        data = read(f)
        if not is_text(data):
            continue
        allowed = [x for p, xs in m.allow.items() if glob(p).match(f) for x in xs]
        for n, line in enumerate(data.decode("utf-8", "replace").replace("\r\n", "\n").split("\n"), 1):
            if m.hint.search(line):
                new = m.line(f, line)
                if new != line and not any(a.search(line) for a in allowed):
                    out.append(f"{f}:{n}: old name: {line.strip()[:140]}")
    return out


def check_deltas(m, files, read):
    out, known = [], set(files)
    for d in m.deltas:
        for pattern in d.get("files", []):
            if not any(glob(pattern).match(f) for f in files):
                out.append(f"{d['id']}: no file matches {pattern}: moved upstream? Update {MANIFEST}")
        for r in d.get("require", []):
            if r["file"] not in known:
                out.append(f"{d['id']}: {r['file']} is gone ({d['why']})")
            elif r["text"] not in read(r["file"]).decode("utf-8", "replace"):
                now = [f for f in files if not matches(f, m.skip) and r["text"].encode() in read(f)]
                out.append(f"{d['id']}: {r['file']} no longer has: {r['text']}"
                           + (f" (now in {', '.join(now[:3])}? Then update {MANIFEST})" if now else ""))
        for r in d.get("forbid", []):
            pattern = re.compile(r["pattern"])
            for f in files:
                if matches(f, r["paths"]) and not matches(f, r.get("allow", [])):
                    data = read(f)
                    if is_text(data):
                        for n, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
                            if pattern.search(line):
                                out.append(f"{f}:{n}: {d['id']}: {line.strip()[:140]}")
    return out


def changed_from_upstream(upstream):
    """Upstream's files that the working tree changed, in their fork paths."""
    out = []
    rows = git("diff", "--name-status", "-z", "-M", "--ignore-submodules", upstream, "--").split("\0")
    i = 0
    while i < len(rows) and rows[i]:
        if rows[i][0] in "RC":
            if rows[i][1:] != "100":  # moved, not changed
                out.append(rows[i + 2])
            i += 3
        else:
            if rows[i][0] == "M":
                out.append(rows[i + 1])
            i += 2
    return out


def missing_notices(root, upstream, read):
    listed = (Path(root) / UPSTREAM_MD).read_text(encoding="utf-8")
    out = []
    for f in changed_from_upstream(upstream):
        if not (Path(root) / f).is_file() or f in (".gitmodules",):
            continue
        # A name of its own in the list, so background@2x.png can follow its folder.
        if f"`{f}`" in listed or f"`{f.rsplit('/', 1)[-1]}`" in listed:
            continue
        if NOTICE.encode() not in read(f)[:1500]:
            out.append(f)
    return out


def add_notice(root, path):
    """True when the file's format has a place for the notice."""
    p = Path(root) / path
    data = p.read_bytes()
    if not is_text(data):
        return False
    text = f"Derived from Herdr. {NOTICE} in {datetime.date.today().year}."
    spdx = "SPDX-License-Identifier: Apache-2.0"
    crlf = b"\r\n" in data
    s = data.decode("utf-8").replace("\r\n", "\n")
    if p.suffix in {".rs", ".js", ".ts", ".css"} and not path.endswith(".d.ts"):
        head = f"// {text}\n// {spdx}\n" + ("\n" if s.startswith("//!") else "")
    elif p.suffix in {".md", ".html"} and not s.startswith("---\n"):
        head = f"<!-- {text} -->\n"
    elif p.suffix in HASH_COMMENTS:
        head = f"# {text}\n# {spdx}\n"
    else:
        return False
    at = s.index("\n") + 1 if s.startswith("#!") else 0
    s = s[:at] + head + s[at:]
    p.write_bytes((s.replace("\n", "\r\n") if crlf else s).encode("utf-8"))
    return True


def run_check(root, m, upstream=None, finishing=False):
    """Every problem found. upstream is the commit being merged, if any."""
    files = tracked(root)
    cache = {}

    def read(f):
        if f not in cache:
            cache[f] = (Path(root) / f).read_bytes()
        return cache[f]

    out, notes = [], []
    for f in files:
        if matches(f, m.removed):
            out.append(f"{f}: removed from the fork, but it is back")
        data = read(f)
        if not f.startswith("vendor/") and is_text(data) and re.search(rb"(?m)^(<{7}|>{7}|\|{7}) ", data):
            out.append(f"{f}: has conflict markers")
    out += check_names(m, files, read)
    out += check_deltas(m, files, read)
    commit, sub = recorded(root)
    if finishing and commit != upstream:
        out.append(f"{UPSTREAM_MD}: says {short(commit)}, but {short(upstream)} is being merged")
    commit = upstream or commit
    if not rev(commit):
        notes.append(f"upstream commit {short(commit)} isn't in this clone: skipped the notice and history checks")
    else:
        for f in missing_notices(root, commit, read):
            out.append(f"{f}: changed from upstream without a notice (add one, or list it in {UPSTREAM_MD})")
        if not upstream and git("merge-base", "HEAD", commit, ok=(0, 1)).strip() != rev(commit):
            out.append(f"upstream {short(commit)} is not in this branch's history: the sync was squashed or rebased. "
                       "Land syncs as merge commits, see fork/README.md")
    for path in m.upstream.get("submodules", []):
        row = git("ls-files", "-s", "--", path).split()
        if sub and row and row[1] != sub and (finishing or not upstream):
            out.append(f"{UPSTREAM_MD}: submodule {path} is {short(row[1])}, the table says {short(sub)}")
    return out, notes


# --- commands --------------------------------------------------------------


def kind(stages):
    have = set(stages)
    if have >= {1, 2, 3}:
        return "both changed it"
    return {frozenset({1, 2}): "upstream deleted or moved it, the fork changed it",
            frozenset({1, 3}): "the fork deleted or moved it, upstream changed it",
            frozenset({2, 3}): "both added it", frozenset({2}): "only the fork has it here",
            frozenset({3}): "only upstream has it here"}.get(frozenset(have), "renamed or moved differently")


def deltas_for(m, path):
    return [d for d in m.deltas if matches(path, d.get("files", []))]


def cmd_status(root, m, a):
    theirs = fetch(m, a.to)
    base = git("merge-base", "HEAD", theirs).strip()
    log = git("log", "--format=%h %cs %s", f"{base}..{theirs}").splitlines()
    merge = stages = None
    if log:
        merge = Merge(m, rev("HEAD"), theirs)
        _, stages = merge.run()
    if a.json:
        print(json.dumps({"base": base, "upstream": theirs, "behind": len(log), "commits": log,
                          "conflicts": sorted(stages or {}), "skipped": merge.skipped if merge else []}, indent=1))
        return 0
    print(f"merged up to  {short(base)} {describe(base)}\nupstream      {short(theirs)} {describe(theirs)}")
    if not log:
        print("nothing new upstream")
        return 0
    print(f"\n{len(log)} new commits")
    print("\n".join("  " + l for l in log[:a.limit]))
    if len(log) > a.limit:
        print(f"  ... {len(log) - a.limit} more")
    show_plan(m, merge, stages)
    print("\nstart with: python scripts/fork.py merge")
    return 0


def show_plan(m, merge, stages):
    print(f"\n{len(merge.changed)} files changed upstream, {len(stages)} conflicts")
    for p, s in sorted(stages.items()):
        ids = ", ".join(d["id"] for d in deltas_for(m, p))
        print(f"  {p}: {kind(s)}" + (f"  [{ids}]" if ids else ""))
    if merge.skipped:
        print("\nnot taken from upstream (look whether the fork needs the same change):")
        for why, p in merge.skipped:
            print(f"  {p}: {why}")
    touched = [p for g in m.generated for p in written(g) if p in merge.changed]
    if touched:
        print("\nto regenerate: " + ", ".join(touched))
    renamed, left = new_names(merge)
    if renamed or left:
        print(f"\n{len(renamed)} new upstream lines were renamed and {len(left)} still say Herdr: read them with 'audit --names'")


def cmd_merge(root, m, a):
    if merging():
        raise Stop("a merge is already in progress: finish it, or run abort")
    if git("status", "--porcelain", "--untracked-files=no").strip():
        raise Stop("uncommitted changes: commit them first")
    theirs = fetch(m, a.to)
    if git("merge-base", "HEAD", theirs, ok=(0, 1)).strip() == theirs:
        print("nothing new upstream")
        return 0
    merge = Merge(m, rev("HEAD"), theirs)
    result, stages = merge.run(refs=True)
    branch = git("branch", "--show-current").strip()
    if not branch.startswith("sync/"):
        branch = a.branch or f"sync/upstream-{datetime.date.today():%Y-%m-%d}-{short(theirs)}"
        git("switch", "--no-track", "-c", branch)
    # A merge that is open, with the fork's files, then the translated result
    # put in its place: git status, mergetool and commit all work as usual.
    git("merge", "--no-commit", "--no-ff", "-s", "ours", theirs)
    git("read-tree", "--reset", "-u", result)
    rows = ""
    for p, by_stage in stages.items():
        rows += f"0 {ZERO}\t{p}\0" + "".join(f"{mode} {oid} {n}\t{p}\0" for n, (mode, oid) in sorted(by_stage.items()))
    if rows:
        git("update-index", "-z", "--index-info", data=rows.encode())
        # Replays resolutions recorded on this computer. They stay unmerged, to be looked at.
        git("-c", "rerere.enabled=true", "rerere", ok=(0, 1))
    print(f"merging {short(theirs)} {describe(theirs)} on {branch}")
    show_plan(m, merge, stages)
    for path in m.upstream.get("submodules", []):
        if path in merge.changed:
            print(f"\nsubmodule {path} moved: run git submodule update {path}")
    print("\nnext: python scripts/fork.py conflicts" if stages else "\nno conflicts. next: python scripts/fork.py regen, then audit and the tests")
    return 0


def current(m):
    theirs = merging()
    if not theirs:
        raise Stop("no merge in progress")
    return Merge(m, rev("HEAD"), theirs)


def cmd_conflicts(root, m, a):
    merge = current(m)
    left = unmerged()
    if a.path:
        left = {p: s for p, s in left.items() if p == a.path.replace("\\", "/")}
        if not left:
            raise Stop(f"{a.path} has no conflict")
    if not left:
        print("no conflicts left. next: python scripts/fork.py regen, then audit and the tests")
        return 0
    for p, stages in sorted(left.items()):
        up = merge.upstream_paths(p)
        print(f"\n{p}\n  {kind(stages)}")
        for d in deltas_for(m, p):
            print(f"  fork change {d['id']}: {d['why']}")
        for c in merge.commits(*up)[:8]:
            print(f"  upstream {c}")
        if 3 not in stages and 1 in stages:
            for new in moved_to(merge, up[0]):
                print(f"  upstream's version may now be in {new}")
        if a.path:
            for title, x, y in (("what upstream did", 1, 3), ("what the fork did", 1, 2)):
                if x in stages and y in stages:
                    print(f"\n--- {title}\n" + git("diff", stages[x][1], stages[y][1]))
    if not a.path:
        print(f"\n{len(left)} left. 'conflicts <path>' shows what each side did. git add a file when it is resolved.")
    return 1


def moved_to(merge, path):
    out = []
    for row in git("diff", "--find-renames=30%", "--name-status", "--diff-filter=R", merge.base, merge.theirs).splitlines():
        _, old, new = row.split("\t")
        if old == path:
            out.append(new)
    return out


def cmd_audit(root, m, a):
    if a.commit:
        commit = rev(a.commit)
        parents = git("rev-list", "--parents", "-n1", commit).split()[1:]
        if len(parents) != 2:
            raise Stop(f"{a.commit} isn't a merge")
        merge = Merge(m, *parents)
        after = tree(commit)
        read = lambda p: git_bytes("cat-file", "blob", after[p][2]) if p in after and after[p][1] == "blob" else None
    else:
        merge = current(m)
        read = reader(root)
    if a.names:
        show_names(merge)
        return 0
    found = audit(merge, read)
    if not found:
        print("nothing lost from either side")
        return 0
    show_audit(found, read, a.limit)
    print(f"\n{len(found)} files to explain. A line both sides changed shows up for both: that is fine once the result keeps both meanings.")
    return 1


def reader(root):
    return lambda p: (Path(root) / p).read_bytes() if (Path(root) / p).is_file() else None


def cmd_regen(root, m, a):
    failed = []
    for g in m.generated:
        if a.only and g["path"] not in a.only:
            continue
        for command in ([g["before"]] if "before" in g else []) + [g["run"]]:
            tool, *rest = command
            exe = os.environ.get(tool.upper()) or shutil.which(tool)
            print(f"{g['path']}: {' '.join(command)}", flush=True)
            if not exe:
                failed.append(f"{g['path']}: {tool} isn't installed (or set {tool.upper()} to its path)")
                break
            run = subprocess.run([exe, *rest], cwd=root, stdout=subprocess.DEVNULL)
            if run.returncode:
                failed.append(f"{g['path']}: the command failed (exit {run.returncode})")
                break
        else:
            git("add", "--", *written(g))
    for f in failed:
        print("error: " + f, file=sys.stderr)
    return 1 if failed else 0


def report(out, notes):
    for n in notes:
        print("note: " + n)
    for o in out:
        print(o)
    print(f"\n{len(out)} problems" if out else "the fork's changes are all in place")
    return 1 if out else 0


def cmd_check(root, m, a):
    return report(*run_check(root, m, merging()))


def write_upstream(root, m, commit):
    p = Path(root) / UPSTREAM_MD
    data = p.read_bytes()
    crlf = b"\r\n" in data
    s = data.decode("utf-8").replace("\r\n", "\n")
    name = describe(commit)
    at = re.fullmatch(r"(v.+)-(\d+)-g[0-9a-f]+", name)
    where = f" ({at[2]} commits after `{at[1]}`)" if at else f" (`{name}`)" if name else ""
    s = re.sub(r"(\| Upstream commit \| )[^\n]*( \|)", lambda x: f"{x[1]}`{commit}`{where}{x[2]}", s, count=1)
    for path in m.upstream.get("submodules", []):
        row = git("ls-files", "-s", "--", path).split()
        if row:
            s = re.sub(r"(submodule \| )`[0-9a-f]{40}`", lambda x: f"{x[1]}`{row[1]}`", s, count=1)
    p.write_bytes((s.replace("\n", "\r\n") if crlf else s).encode("utf-8"))
    git("add", "--", UPSTREAM_MD)


def cmd_finish(root, m, a):
    merge = current(m)
    theirs = merge.theirs
    left = unmerged()
    if left:
        raise Stop("not resolved yet (git add each one when it is): " + ", ".join(sorted(left)))
    reasons = {}
    for n in a.note:
        path, _, why = n.partition(":")
        if not why.strip():
            raise Stop(f"--note needs 'path: reason', got {n!r}")
        reasons[path.strip().replace("\\", "/")] = why.strip()
    subs = m.upstream.get("submodules", [])
    loose = git("diff", "--name-only", "--ignore-submodules=dirty").split("\n")[:-1]
    stale = [p for p in loose if p in subs]
    if stale:
        raise Stop(f"still at the old commit (don't add it): run git submodule update {' '.join(stale)}")
    if loose:
        raise Stop("changed but not added: " + ", ".join(loose))
    for p in subs:
        want, have = git("ls-tree", theirs, "--", p).split(), git("ls-files", "-s", "--", p).split()
        if want and (not have or have[1] != want[2]) and p not in reasons:
            raise Stop(f"{p} is at {short(have[1]) if have else 'nothing'}, upstream has {short(want[2])}: run git checkout "
                       f"MERGE_HEAD -- {p} and git submodule update {p}, or say why with --note")
    write_upstream(root, m, theirs)
    for f in missing_notices(root, theirs, lambda p: (Path(root) / p).read_bytes()):
        if add_notice(root, f):
            git("add", "--", f)
            print(f"added the notice to {f}")
    problems, notes = run_check(root, m, theirs, finishing=True)
    if problems:
        return report(problems, notes)
    found = audit(merge, reader(root))
    unexplained = {p: f for p, f in found.items() if p not in reasons}
    if unexplained:
        show_audit(unexplained, reader(root))
        print("\nThe result lost these lines. Restore them, or say why they go: --note 'path: reason'")
        return 1
    count = len(git("rev-list", f"{merge.base}..{theirs}").split())
    text = [f"chore(upstream): merge herdr {short(merge.base)}..{short(theirs)}", "",
            f"{count} commits from {m.upstream['url'].removesuffix('.git')}, up to {describe(theirs) or theirs}."]
    if reasons:
        text += ["", "Resolved by hand:"] + [f"- {p}: {w}" for p, w in sorted(reasons.items())]
    if merge.skipped:
        text += ["", "Not taken from upstream:"] + [f"- {p}: {w}" for w, p in merge.skipped]
    message = "\n".join(text) + "\n"
    if a.dry_run:
        print(message)
        return 0
    git("-c", "rerere.enabled=true", "rerere", ok=(0, 1))
    git("commit", "--quiet", "-F", "-", data=message.encode())
    drop_refs()
    print(git("log", "-1", "--format=committed %h %s"))
    print("Land it with a merge commit, never squash or rebase: the next sync needs upstream's commit in the history.")
    return 0


def cmd_abort(root, m, a):
    if not merging():
        raise Stop("no merge in progress")
    if not a.yes:
        raise Stop("this drops every resolution made since 'merge'. Run it again with --yes")
    # "merge" starts only from a clean tree, so this drops nothing older.
    git("reset", "--hard", "--quiet", "HEAD")
    drop_refs()
    print(f"dropped. Still on {git('branch', '--show-current').strip()}")
    return 0


def main(argv=None):
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)

    def add(name, fn, text):
        c = sub.add_parser(name, help=text)
        c.set_defaults(fn=fn)
        return c

    c = add("status", cmd_status, "what upstream has that the fork doesn't")
    c.add_argument("--to", help="an upstream branch, tag or commit instead of its newest commit")
    c.add_argument("--limit", type=int, default=30)
    c.add_argument("--json", action="store_true")
    c = add("merge", cmd_merge, "start a merge on a sync branch")
    c.add_argument("--to", help="an upstream branch, tag or commit instead of its newest commit")
    c.add_argument("--branch", help="name of the sync branch")
    c = add("conflicts", cmd_conflicts, "what is still unresolved")
    c.add_argument("path", nargs="?", help="show what each side did to this file")
    c = add("audit", cmd_audit, "lines the result lost")
    c.add_argument("commit", nargs="?", help="a finished sync, instead of the merge in progress")
    c.add_argument("--limit", type=int, default=12)
    c.add_argument("--names", action="store_true", help="upstream's new lines that name Herdr, to read through")
    c = add("regen", cmd_regen, "rebuild the generated files")
    c.add_argument("only", nargs="*")
    add("check", cmd_check, "the fork's changes are all still there")
    c = add("finish", cmd_finish, "check, then commit the merge")
    c.add_argument("--note", action="append", default=[], metavar="'PATH: REASON'", help="why a file lost lines; repeat per file")
    c.add_argument("--dry-run", action="store_true", help="prepare and check everything and print the commit message, without committing")
    c = add("abort", cmd_abort, "drop an unfinished merge")
    c.add_argument("--yes", action="store_true")
    a = p.parse_args(argv)
    try:
        root = git("rev-parse", "--show-toplevel").strip()
        os.chdir(root)
        return a.fn(root, Manifest.load(root), a)
    except Stop as e:
        print(f"error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
