# SPDX-License-Identifier: Apache-2.0
"""Tests for fork.py, on small throwaway repositories."""
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fork  # noqa: E402

MANIFEST = '''
[upstream]
url = "{url}"
branch = "master"
submodules = ["dep"]

[names]
skip = ["UPSTREAM.md", "fork/**"]
keep = ['herdrdev/herdr-app', 'Herdr Cloud', 'Derived from Herdr']
[[names.rule]]
from = 'HERDR_APP_'
to = "SYNTH_MUX_"
[[names.rule]]
from = 'herdr-app'
to = "synth-mux"
[[names.rule]]
from = '\\bHerdr\\b'
to = "Synth Mux"
comments = false
[names.allow]
"README.md" = ['independent of Herdr']

[moves]
"icon.svg" = "synth.svg"

[paths]
ours = ["POLICY.md"]
removed = ["win98/**"]

[[generated]]
path = "made.txt"
also = ["made-too.txt"]
start = "ours"
run = ["python", "-c", "import pathlib; [pathlib.Path(p).write_text('made again') for p in ('made.txt', 'made-too.txt')]"]

[[delta]]
id = "quiet"
why = "The fork sends nothing."
files = ["main.rs"]
require = [{{ file = "main.rs", text = "send_nothing" }}]
forbid = [{{ paths = ["*.rs"], pattern = 'https://api\\.herdr\\.dev' }}]
'''

CARGO = '[package]\nname = "herdr-app"\nversion = "0.1.0"\n'
MAIN = "// Herdr starts here.\nfn main() {\n    open(\"Herdr\");\n    send_report();\n    wait_for_exit();\n}\n"
NOTICE = "Derived from Herdr. Modified by the Synth Mux project in 2026."


class ForkTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="fork-test-", ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        self.up, self.repo = Path(tmp.name, "up"), Path(tmp.name, "repo")
        env = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
               "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}
        patch = mock.patch.dict(os.environ, env)
        patch.start()
        self.addCleanup(patch.stop)
        self.addCleanup(os.chdir, os.getcwd())
        self.up.mkdir()
        self.git("init", "-q", "-b", "master", at=self.up)
        self.upstream({"Cargo.toml": CARGO, "main.rs": MAIN, "README.md": "# Herdr\n\nRun herdr-app.\n\nMore text here.\n",
                       "icon.svg": "<old/>\n", "POLICY.md": "Mail Herdr.\n", "win98/a.js": "let start = 1;\n",
                       "made.txt": "made 1\n", "notes.js": "first line\nsecond line\nthird line\n"}, "start")
        self.git("clone", "-q", str(self.up), str(self.repo), at=self.up.parent)
        os.chdir(self.repo)
        base = self.git("rev-parse", "HEAD")
        self.git("mv", "icon.svg", "synth.svg")
        self.git("rm", "-qr", "win98")
        self.put({"Cargo.toml": f"# {NOTICE}\n" + CARGO.replace("herdr-app", "synth-mux"),
                  "main.rs": f"// {NOTICE}\n" + MAIN.replace('"Herdr"', '"Synth Mux"').replace("send_report", "send_nothing"),
                  "README.md": f"<!-- {NOTICE} -->\n# Synth Mux\n\nRun synth-mux. It is independent of Herdr.\n\nMore text here.\n",
                  "POLICY.md": f"<!-- {NOTICE} -->\nMail us.\n", "made.txt": "made 1 for the fork\n",
                  "UPSTREAM.md": f"# Upstream\n\n| Upstream commit | `{base}` |\n\nListed: `made.txt`.\n",
                  "fork/fork.toml": MANIFEST.format(url=self.up.as_posix())})
        self.git("add", "-A")
        self.git("commit", "-qm", "the fork")

    def git(self, *args, at=None):
        run = subprocess.run(["git", *args], cwd=at or self.repo, capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(run.returncode, 0, run.stderr)
        return run.stdout.strip()

    def put(self, files, at=None):
        for name, text in files.items():
            path = (at or self.repo) / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(text.encode("utf-8"))

    def upstream(self, files, message, gone=()):
        self.put(files, self.up)
        for g in gone:
            (self.up / g).unlink()
        self.git("add", "-A", at=self.up)
        self.git("commit", "-qm", message, at=self.up)
        return self.git("rev-parse", "HEAD", at=self.up)

    def run_fork(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = fork.main(list(args))
        return code, out.getvalue()

    def read(self, name):
        return (self.repo / name).read_bytes().decode("utf-8")

    def test_names_beside_an_upstream_change_do_not_conflict(self):
        # The fork renamed the line above the version, which every release changes.
        tip = self.upstream({"Cargo.toml": CARGO.replace("0.1.0", "0.2.0"), "README.md": "# Herdr\n\nRun herdr-app now.\n\nMore text here.\n"}, "0.2.0")
        config = (self.repo / ".git/config").read_bytes()
        code, out = self.run_fork("merge")
        self.assertEqual(code, 0, out)
        self.assertEqual(self.read("Cargo.toml"), f'# {NOTICE}\n[package]\nname = "synth-mux"\nversion = "0.2.0"\n')
        # The README line was changed by both: a real conflict, and only there.
        self.assertEqual(list(fork.unmerged()), ["README.md"])
        self.put({"README.md": f"<!-- {NOTICE} -->\n# Synth Mux\n\nRun synth-mux now. It is independent of Herdr.\n\nMore text here.\n"})
        self.git("add", "README.md")
        code, out = self.run_fork("finish", "--note", "README.md: one line with both changes")
        self.assertEqual(code, 0, out)
        self.assertEqual(self.git("rev-parse", "HEAD^2"), tip)
        self.assertIn(tip, self.read("UPSTREAM.md"))
        self.assertIn("one line with both changes", self.git("log", "-1", "--format=%B"))
        self.assertTrue(self.git("branch", "--show-current").startswith("sync/upstream-"))
        self.assertEqual((self.repo / ".git/config").read_bytes(), config)
        self.assertEqual(self.git("for-each-ref", "refs/fork"), "")

    def test_the_next_sync_starts_where_the_last_one_ended(self):
        self.upstream({"notes.js": "first line\nsecond line\nthird line\nfourth line\n"}, "one")
        self.assertEqual(self.run_fork("merge")[0], 0)
        self.assertEqual(self.run_fork("finish")[0], 0)
        self.upstream({"other.js": "another file\n"}, "two")
        code, out = self.run_fork("status")
        self.assertEqual(code, 0)
        self.assertIn("1 new commits", out)
        self.assertIn("0 conflicts", out)
        self.assertEqual(self.run_fork("merge")[0], 0)
        self.assertEqual(self.run_fork("finish")[0], 0)
        self.assertIn("nothing new upstream", self.run_fork("status")[1])
        self.assertEqual(self.run_fork("check")[0], 0)

    def test_new_upstream_text_is_renamed_and_listed(self):
        self.upstream({"new.js": "// Herdr keeps this comment\nsay('Open Herdr');\nenv('HERDR_APP_HOME');\nsay('Herdr Cloud');\n"
                                 "link('github.com/herdrdev/herdr-app');\nenv('HERDR_OTHER');\n"}, "new file")
        code, out = self.run_fork("merge")
        self.assertEqual(code, 0)
        self.assertIn("2 new upstream lines were renamed and 1 still say Herdr", out)
        self.assertEqual(self.read("new.js"), "// Herdr keeps this comment\nsay('Open Synth Mux');\nenv('SYNTH_MUX_HOME');\nsay('Herdr Cloud');\n"
                                              "link('github.com/herdrdev/herdr-app');\nenv('HERDR_OTHER');\n")
        names = self.run_fork("audit", "--names")[1]
        self.assertIn("Open Synth Mux", names)
        self.assertIn("HERDR_OTHER", names)
        code, out = self.run_fork("finish")
        self.assertEqual(code, 0, out)
        # Renaming made it a changed file, so it got the notice.
        self.assertIn(fork.NOTICE, self.read("new.js"))

    def test_moved_removed_and_kept_files(self):
        self.upstream({"icon.svg": "<new/>\n", "win98/a.js": "let start = 2;\n", "win98/b.js": "let more = 1;\n",
                       "POLICY.md": "Write to Herdr.\n", "made.txt": "made 2\n"}, "several")
        code, out = self.run_fork("merge")
        self.assertEqual(code, 0, out)
        self.assertEqual(fork.unmerged(), {})
        self.assertEqual(self.read("synth.svg"), "<new/>\n")
        self.assertFalse((self.repo / "icon.svg").exists())
        self.assertFalse((self.repo / "win98").exists())
        self.assertIn("Mail us.", self.read("POLICY.md"))
        self.assertEqual(self.read("made.txt"), "made 1 for the fork\n")
        for said in ("win98/a.js: removed here", "win98/b.js: removed here", "POLICY.md: fork's version kept", "to regenerate: made.txt"):
            self.assertIn(said, out)
        self.assertEqual(self.run_fork("finish")[0], 0)
        self.assertIn("win98/a.js: removed here", self.git("log", "-1", "--format=%B"))

    def conflict(self):
        self.upstream({"main.rs": MAIN.replace("send_report();", "send_report(now());")}, "send a time")
        self.assertEqual(self.run_fork("merge")[0], 0)
        self.assertEqual(list(fork.unmerged()), ["main.rs"])
        self.assertIn("UU main.rs", self.git("status", "--porcelain"))

    def resolve(self, line):
        self.put({"main.rs": f"// {NOTICE}\n" + MAIN.replace('"Herdr"', '"Synth Mux"').replace("    send_report();\n", line)})
        self.git("add", "main.rs")

    def test_a_conflict_names_the_fork_change_and_both_sides(self):
        self.conflict()
        code, out = self.run_fork("conflicts", "main.rs")
        self.assertEqual(code, 1)
        for said in ("both changed it", "quiet: The fork sends nothing.", "send a time", "send_report(now());", "send_nothing();"):
            self.assertIn(said, out)
        self.assertIn("not resolved yet", self.run_fork("finish")[1])
        # Looking at upstream in the middle of a merge leaves it alone.
        self.assertEqual(self.run_fork("status")[0], 0)
        self.assertIn("send_report(now());", self.git("show", "refs/fork/upstream:main.rs"))
        self.assertEqual(list(fork.unmerged()), ["main.rs"])

    def test_a_long_line_is_shown_where_it_differs(self):
        line = "a" * 300 + " fork part " + "b" * 300
        shown = fork.differs(line, ["a" * 300 + " other", "zzz"])
        self.assertIn("fork part", shown)
        self.assertLess(len(shown), 160)
        self.assertEqual(fork.differs("short one", []), "short one")

    def test_finish_refuses_a_resolution_that_loses_lines(self):
        self.conflict()
        self.resolve("    send_nothing();\n")
        code, out = self.run_fork("finish")
        self.assertEqual(code, 1)
        self.assertIn("upstream lines lost: 1", out)
        self.assertEqual(self.run_fork("finish", "--note", "main.rs")[0], 2)
        self.assertEqual(self.run_fork("finish", "--note", "main.rs: nothing is sent, so it needs no time")[0], 0)
        # The same question can be asked of a sync that is already committed.
        self.assertIn("send_report(now());", self.run_fork("audit", "HEAD")[1])

    def test_finish_refuses_to_lose_a_fork_change(self):
        self.conflict()
        self.resolve("    send_report(now());\n")
        code, out = self.run_fork("finish", "--note", "main.rs: took upstream")
        self.assertEqual(code, 1)
        self.assertIn("quiet: main.rs no longer has: send_nothing", out)

    def test_finish_refuses_conflict_markers_and_loose_changes(self):
        self.conflict()
        self.git("add", "main.rs")
        self.assertIn("main.rs: has conflict markers", self.run_fork("finish")[1])
        self.put({"notes.js": "not added\n"})
        self.assertIn("changed but not added: ", self.run_fork("finish")[1])

    def test_a_submodule_cannot_go_back_to_the_old_commit(self):
        def dep(at, commit):
            self.git("update-index", "--add", "--cacheinfo", f"160000,{commit},dep", at=at)

        old, new = "1" * 40, "2" * 40
        dep(self.up, old)
        self.git("commit", "-qm", "add dep", at=self.up)
        self.assertEqual(self.run_fork("merge")[0], 0)
        self.assertEqual(self.run_fork("finish")[0], 0)
        dep(self.up, new)
        self.git("commit", "-qm", "bump dep", at=self.up)
        self.assertEqual(self.run_fork("merge")[0], 0)
        dep(self.repo, old)  # what git add does while the checkout is still the old one
        code, out = self.run_fork("finish")
        self.assertEqual(code, 2)
        self.assertIn("dep is at 11111111, upstream has 22222222", out)
        dep(self.repo, new)
        self.assertEqual(self.run_fork("finish")[0], 0)

    def test_regen_adds_every_file_the_command_writes(self):
        self.upstream({"made.txt": "made 2\n", "made-too.txt": "made 2\n"}, "made again")
        out = self.run_fork("merge")[1]
        self.assertIn("to regenerate: made.txt, made-too.txt", out)
        with mock.patch.dict(os.environ, {"PYTHON": sys.executable}):
            self.assertEqual(self.run_fork("regen")[0], 0)
        self.assertEqual(self.git("show", ":made-too.txt"), "made again")
        self.assertEqual(self.git("diff", "--name-only"), "")

    def test_upstream_deleting_a_file_the_fork_changed_is_a_conflict(self):
        self.upstream({"app/main.rs": "fn elsewhere() {}\n"}, "split main", gone=["main.rs"])
        self.run_fork("merge")
        self.assertIn("upstream deleted or moved it, the fork changed it", self.run_fork("conflicts")[1])

    def test_merge_needs_a_clean_tree_and_abort_restores_it(self):
        self.upstream({"main.rs": MAIN.replace("send_report();", "send_report(now());"), "extra.js": "more here\n"}, "change")
        self.put({"notes.js": "mine\n"})
        self.assertIn("uncommitted changes", self.run_fork("merge")[1])
        self.git("checkout", "--", "notes.js")
        before = self.git("rev-parse", "HEAD^{tree}")
        self.put({"untracked.txt": "mine\n"})
        self.run_fork("merge")
        self.assertEqual(self.run_fork("abort")[0], 2)
        self.assertEqual(self.run_fork("abort", "--yes")[0], 0)
        self.assertEqual(self.git("status", "--porcelain"), "?? untracked.txt")
        self.assertEqual(self.git("write-tree"), before)
        self.assertIsNone(fork.merging())

    def test_check_finds_what_a_clean_merge_can_bring_in(self):
        self.put({"POLICY.md": "Mail us, no notice.\n", "win98/a.js": "back again\n", "notes.js": "run('herdr-app');\n",
                  "call.rs": 'get("https://api.herdr.dev/x");\n'})
        self.git("add", "-A")
        code, out = self.run_fork("check")
        self.assertEqual(code, 1)
        for said in ("POLICY.md: changed from upstream without a notice", "win98/a.js: removed from the fork",
                     "notes.js:1: old name", "call.rs:1: quiet"):
            self.assertIn(said, out)

    def test_check_notices_a_squashed_sync(self):
        self.upstream({"notes.js": "first line\nsecond line\nthird line\nfourth line\n"}, "one")
        self.run_fork("merge")
        self.run_fork("finish")
        self.git("checkout", "-q", "master")
        self.git("merge", "-q", "--squash", "@{-1}")
        self.git("commit", "-qm", "squashed")
        self.assertIn("the sync was squashed or rebased", self.run_fork("check")[1])

    def test_lost_lines_ignores_indentation_and_order(self):
        base, ours = b"one thing\ntwo things\n", b"one thing\n  two things\nfork thing\n"
        theirs = b"one thing\ntwo things\nupstream thing\n"
        done = b"one thing\n    upstream thing\n  fork thing\ntwo things\n"
        self.assertFalse(any(fork.lost_lines(base, ours, theirs, done).values()))
        self.assertEqual(fork.lost_lines(base, ours, theirs, ours)["upstream lines lost"], Counter(["upstream thing"]))
        self.assertEqual(fork.lost_lines(base, b"one thing\n", base, base)["fork deletions undone"], Counter(["two things"]))


if __name__ == "__main__":
    unittest.main()
