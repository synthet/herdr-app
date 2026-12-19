---
name: fork-change
description: Use when adding, changing or dropping something that makes Synth Mux differ from Herdr: new behavior in an upstream file, a rename, a removed feature, a new layout or mod, or a fix that Herdr may also make. Shapes the change so later syncs stay small, and records it in fork/fork.toml. Not for merging upstream (sync-upstream).
capability: "make a fork change that survives upstream merges"
side_effect_level: local_write
approval_required: false
requires_tools: "git, python 3.11"
output_schema: "The change, its ledger entry and a passing fork check"
risk_class: medium
---

# Make a fork change

Every line changed in an upstream file can conflict in every later sync. A new file
never does.

## Choose the smallest footprint

1. A mod, layout or setting that needs no upstream file.
2. A new file, with one call to it from upstream's code.
3. A small edit in place.
4. Rewriting upstream's code: last choice.

When you edit an upstream file:

- Put the fork's line on its own line. Don't add it into a long one or reflow the text.
- Add at the end of a list or beside the related item, not at the top where
  upstream adds too.
- Don't move, reformat or tidy the code around it.
- Use Herdr's name in comments. Use Synth Mux where people read it.
- Remove a feature at its entry points when you can. Remove whole files rather than
  parts of them.

## Record it

In `fork/fork.toml`:

- A `[[delta]]` with `id`, `why` (the decision, for whoever resolves a conflict in a
  year), `files`, and at least one `require` or `forbid`. Pick text that disappears if
  the change is lost: a function name, not a comment.
- A renamed thing: `names.rule`. A moved file: `moves`. Removed files:
  `paths.removed`, with a `forbid` for what referred to them.

Dropping a fork change means deleting its entry too.

Add the notice to an upstream file you change for the first time (see
[CONTRIBUTING.md](../../../CONTRIBUTING.md)), and describe what people will notice in
`UPSTREAM.md`.

## Prove it

1. `python scripts/fork.py check` passes.
2. Undo the change in the working tree for a moment and see `check` fail. An entry
   that can't fail protects nothing.
3. `python scripts/fork.py status` shows no new conflicts.
4. Add a test for the behavior. The ledger only finds missing text.
