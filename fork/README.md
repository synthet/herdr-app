# Keeping the fork on top of Herdr

Synth Mux is Herdr plus a set of deliberate changes. Herdr keeps moving, so its
new commits are merged in regularly. This folder holds the rules that keep the
fork's changes through every merge, and [`scripts/fork.py`](../scripts/fork.py)
applies them.

```sh
python scripts/fork.py status      # what is new upstream, and what would conflict
python scripts/fork.py merge       # start the merge on a sync/ branch
python scripts/fork.py conflicts   # what is left, and what each side did
python scripts/fork.py regen       # rebuild the generated files
python scripts/fork.py audit       # lines the result lost from either side
python scripts/fork.py finish      # check it all, then commit the merge
```

`just fork <command>` does the same. On macOS and Linux the command may be
`python3`. It needs Python 3.11 and git 2.40 or newer.
`status` changes no files. Little and often is easier than a big merge.

Every Monday `.github/workflows/upstream.yml` runs `status`. The run fails when Herdr
has new commits, so that GitHub emails the owner; its summary shows what would conflict.

## Why not plain git merge

Most of the fork's changes are names. To git, `name = "synth-mux"` next to
upstream's new `version` line is a conflict, and a new upstream sentence that says
"Herdr" is no problem at all. Both are the wrong way round.

So `merge` translates first. It takes upstream's code as it was at the last sync
and as it is now, applies the fork's names, moved files and removed files to both,
and merges the difference between them. Lines that differ only by name match, and
new upstream text arrives renamed. Tried on 100 open Herdr pull requests, this and
the rules for removed and generated files took the files in conflict from 49 to 16.
Those 16 need a person.

The result is an ordinary git merge: `git status`, `git mergetool` and
`git diff` work, and upstream's real commit is the second parent. The marker
labels are `refs/fork/ours` and `refs/fork/upstream`; `git show
refs/fork/upstream:<path>` shows upstream's renamed version until you finish.

## The rules: fork.toml

| Section | What it says |
|---|---|
| `names` | Renames, in order. `skip`: files never renamed. `keep`: text that stays Herdr's everywhere. `allow`: lines that say Herdr on purpose. |
| `moves` | Files the fork renamed. Upstream's changes follow them. |
| `paths.ours` | The fork's version stays. |
| `paths.removed` | Gone, and staying gone. |
| `generated` | Files a command writes. They are rebuilt, never merged by hand. |
| `delta` | The ledger: each thing the fork changes, why, where, and how to tell it is still there. |

Upstream changes to `ours` and `removed` files are listed by `status` and
`merge` and recorded in the merge commit. Read them: the fork may need the same fix.

## Resolving a conflict

Run `conflicts <path>` and ask **what upstream did**, not which text to keep.

| Upstream | Do |
|---|---|
| changed lines beside the fork's | Keep both. |
| added a parameter, renamed or restructured | Upstream's shape, the fork's behavior. |
| moved the code to another file | Put the fork's change there, and update `files` in the ledger. |
| deleted what the fork changed | Delete it too, unless the fork still needs it. Say so in a note. |
| added the same thing the fork did | Take upstream's, and drop the fork's copy and its ledger entry. |
| changed something the fork removed | Keep it removed. |
| fixed a bug in code the fork replaced | Port the fix. |

`git add` each file when it is done. Resolutions are remembered on this computer
(`git rerere`) and replayed if you start again; look at them before adding.

## What git can't see

A merge without conflicts can still be wrong. `check`, the audit and the tests
look for:

- **Names.** `audit --names` lists each new upstream line that was renamed, and
  each that still says Herdr. Renaming can make a sentence false: Synth Mux has no
  Homebrew package and no download page.
- **Addresses.** A new herdr.dev address in the app fails `check` until someone
  decides whether the fork may contact it.
- **Lost lines.** `audit` compares both sides' added and deleted lines with the
  result. `finish` refuses until each file it lists is fixed or explained with
  `--note 'path: reason'`. The notes go into the commit message.
- **Lost changes.** Every `require` and `forbid` in the ledger is tested.
- **Code that no longer fits together.** Only the compiler and the tests find
  this: a type upstream renamed that the fork still uses, or a function now
  defined twice because upstream split a file.

## Landing a sync

1. Run `just check`. Some tests may fail on your computer without the sync too:
   compare with a run on the commit before it, and report only what is new.
2. Open the pull request against this repository. `gh` picks Herdr's by default,
   so name it: `gh pr create --repo synthet/herdr-app --base <branch>`.
3. **Use a merge commit. Never squash or rebase a sync.** Git finds the next
   starting point through upstream's commit. Squashing throws it away, and every
   old conflict comes back. `check` fails when that has happened. Other pull
   requests are still squashed.

If a sync was squashed, redo it: branch from the commit before it, run `merge --to
<the same upstream commit>`, and take the files from the squashed commit.

## Choices

- **Upstream is read only.** The script fetches it by address. It adds no remote,
  writes no git config and never pushes. Don't open pull requests there from here.
- **The version number is upstream's.** It says which Herdr this is based on.
- **Merge, don't rebase.** The branch is public, and a merge asks each question once.
- **Code comments keep "Herdr".** Renaming them helps nobody and adds conflicts.
- **The mod API keeps its names**, so mods made for Herdr work here.

## Tools for regen

`regen` needs [Bun](https://bun.sh) and cargo-about 0.9.3 (`cargo install
cargo-about --version 0.9.3 --locked --features cli`). If one isn't on PATH, set
`BUN` or `CARGO_ABOUT` to its full path.

## Tests

`python -B -m unittest discover -s scripts -p test_fork.py`. CI runs them, and
`check`, in `.github/workflows/fork.yml`.
