---
name: resolve-upstream-conflicts
description: Use while a merge of Herdr into Synth Mux is in progress and files are unresolved, or when a sync merged without conflicts but the code doesn't compile, a fork change disappeared, or scripts/fork.py audit or check reports problems. Decides each conflict by what upstream did and what the fork's ledger says. Not for ordinary merges between the fork's own branches.
capability: "resolve upstream merge conflicts without losing either side"
side_effect_level: local_write
approval_required: false
requires_tools: "git, python 3.11, cargo"
output_schema: "Resolved files and one reason per file that lost lines"
risk_class: high
---

# Resolve upstream conflicts

Name-only differences are already gone, so each conflict left is a decision.

## For each file

1. `python scripts/fork.py conflicts <path>`: the fork change involved and why it
   exists, the upstream commits, and a diff for each side.
2. Read the upstream commit (`git show <hash>`) when the diff doesn't explain itself.
3. Say in one sentence what upstream wanted and what the fork wanted. If you can't,
   keep reading.
4. Write a result that does both, using the table in
   [fork/README.md](../../../fork/README.md#resolving-a-conflict).
5. `git add <path>`.

Never take a whole side to get past a conflict (`--ours`, `--theirs`). Upstream's
side brings back what the fork removed; the fork's side drops upstream's fixes.

If git replayed an earlier resolution, the file has no markers but is still
listed. Check that it still fits before adding it.

## Upstream deleted or moved the file

`conflicts` names the likely new place. Compare the fork's copy with the old
upstream one (`git diff refs/fork/base refs/fork/ours -- <path>`), put only that
difference in the new place, `git rm` the old file, and update `files` and
`require` in the ledger.

## Problems without conflict markers

- **It doesn't compile.** For each missing name, `git grep -n <name>
  refs/fork/upstream`. No hits means upstream renamed or deleted it: find the
  commit with `git log -S<name> refs/fork/base..MERGE_HEAD`, then move the fork's
  use to the new name.
- **A function is defined twice.** Upstream split a file and git kept the fork's
  old copy too. If the copy equals `refs/fork/base`, delete it. If it differs, move
  the difference into upstream's.
- **`check` says a fork change is gone.** If it names a new file, update the
  ledger. Otherwise the change was lost: restore it.
- **`check` finds an old name or address.** Rename it, or list it in `fork.toml` with
  a reason. For an address, first find out when the app contacts it.
- **A test fails.** If it tests behavior the fork changed on purpose, keep the fork's
  expectation in upstream's new form. If the behavior wasn't changed on purpose, the
  merge is wrong, not the test.

## When audit lists a file

A line both sides edited shows up twice, because the result has a third version.
That is fine when the result means both. Every other line is either restored or
gets a reason someone can check later: "upstream's new parser replaces it", not
"resolved conflict".
