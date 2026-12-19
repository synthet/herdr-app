---
name: sync-upstream
description: Use when bringing new Herdr commits into Synth Mux, or checking how far behind the fork is. Triggers include 'sync upstream', 'merge upstream', 'backmerge Herdr', 'update from Herdr', 'what's new in Herdr', 'are we behind', a new Herdr release, and a failing fork check in CI. Runs scripts/fork.py from status to a committed merge. For the conflicts themselves it uses resolve-upstream-conflicts. Not for writing a new fork change (fork-change).
capability: "merge upstream Herdr and keep the fork changes"
side_effect_level: local_write
approval_required: true
requires_tools: "git, python 3.11, cargo, bun"
output_schema: "A merge commit on a sync/ branch and a report"
risk_class: high
---

# Sync with upstream

Read [fork/README.md](../../../fork/README.md) first. It has the rules and the
reasons; this is the order of work.

## Steps

1. `python scripts/fork.py status`. Tell the user how many commits, which files
   conflict and what won't be taken. If they only asked what is new, stop here.
2. Start from a clean tree on the fork's main branch, and run
   `python scripts/fork.py merge`. It makes a `sync/` branch. Use `--to <tag or
   commit>` for a release or a smaller step; with many conflicts, smaller is better.
   If a submodule moved, run the command it prints.
3. Resolve with the `resolve-upstream-conflicts` skill until
   `python scripts/fork.py conflicts` finds none.
4. `python scripts/fork.py audit --names`. Read every line. Fix what renaming made
   false (a download address, a package name), and decide on each that still says Herdr.
5. Read the "not taken from upstream" list. Port a fix the fork needs too.
6. `cargo check --locked --tests -p synth-mux`, then
   `python scripts/fork.py regen`. Never edit a generated file by hand.
7. `python scripts/fork.py check` and `audit`. Fix, or collect a reason for each file.
8. Run the tests (`just check`). Compare failures with a run on the commit before
   the sync. Fix new ones before you go on.
9. `python scripts/fork.py finish --note 'path: reason'`, one note per file. It
   updates `UPSTREAM.md`, adds missing change notices and commits.
10. Report: range, conflicts and how each was settled, what wasn't taken, tests
    run and their results, and anything not checked.

## Stop and ask

- Upstream's change and a fork change want opposite behavior, and the ledger's
  `why` doesn't settle it.
- Upstream now does something the ledger forbids: usage data, a new herdr.dev
  address, app updates from Herdr.
- Before pushing, opening a pull request or merging, unless the user already said so.
- Before `abort --yes`: it drops every resolution.

## Never

- Push to `herdrdev/*` or open a pull request there. Always pass
  `--repo synthet/herdr-app` to `gh`: its default is Herdr's repository.
- Squash or rebase a sync. Land it with a merge commit.
- `git remote add` or `git config`. The script fetches by address.
- Change `fork.toml` only to silence a failure. Change it when the fork's decision changed.
