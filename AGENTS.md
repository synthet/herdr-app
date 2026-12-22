<!-- Derived from Herdr. Modified by the Synth Mux project in 2026. -->
# Synth Mux

The Synth Mux desktop app (`synth-mux`): a native GPUI client of
[herdr-core](https://github.com/herdrdev/herdr-core). It is an independent fork
of Herdr (`herdr-app`), which Can (`ogulcancelik`) maintains. `synthet` maintains
this fork: "the maintainer" below, and "Can" in a script or test message, mean
`synthet`. `UPSTREAM.md` lists what differs and which Herdr names stay on purpose.

If AGENTS.local.md exists, read it too: the maintainer's local rules.

## Compatibility

Preserve compatibility with released versions and installed user data.
Discuss breaking changes and removal of compatibility code with the maintainer
before changing documented behavior.

The mod API (`gpui-kit.d.ts` and `defaults/herdr.d.ts`) is locked in `api/` and
`api/released/`. After adding to it, run `just api-update` so the new
declarations show up in the PR diff; a breaking change fails the TypeScript
compatibility check and needs the maintainer's OK (`just api-bless`) before landing. Before
tagging a release, run `just api-bless` so shipped additions advance the
`api/released/` compatibility floor (`just pre-release` fails if `api/released/`
is behind `api/`).

## Before you grow the app's core: ask the maintainer

The app's core (the model, machine layout documents, commands, and shared mod APIs)
stays small; everything else is mods. Before adding anything to it, answer
these three, then discuss with the maintainer and wait for their go:

1. Does the app itself act on it (it changes what the app does, not only
   how something looks)?
2. Can only the app see it (e.g. a change that happens while no mod is
   watching)?
3. Can mods not do it correctly, even with care?

If all three are no, it belongs in mods (their shared storage, their own
code), even at the price of some repetition. herdr-core is Herdr's own program
and this fork uses it unmodified, so don't plan on changes there.

`synth-mux --skill` prints the window manual in `src/SKILL.md`.
Keep it current when changing agent-facing behavior.

## The guide users' agents read

`defaults/AGENTS.md` is written into every user's `~/.config/synth-mux` on
every start: it's how their agents learn what the app can do. A change to
what users or agents can do (a command, a setting, a layout or mod
feature, a file) updates it in the same commit. `cargo test` checks that it
names every command and settings.json key; the rest is on you. Keep it a
map with rules and short examples: the `.d.ts` files are generated and are
the full API.

## What ships in the box

`defaults/` is built into the app: mods, `layouts/*.json`, `keys.json`
(Linux, Windows) and `keys.macos.json` (Mac). Shipped layouts and mods are
replaced on start; edited versions are moved to personal copies. Layout
clicks are kept separately. `keys.json` is installed when missing; files matching
an earlier shipped original byte-for-byte are upgraded to the current defaults.
Edited keys files are never replaced. Keep release originals in
`src/keys/shipped/` when changing defaults.

## Platform differences

Gate per OS only where the OS really behaves differently. A one-line
`cfg!(windows)` next to the quirk is fine, with a comment saying why; anything
bigger goes behind one small module per concern rather than `#[cfg]` spread
through shared code. Give the quirk a test on its platform and keep the other
platforms' behavior unchanged (and tested). Windows and macOS changes are
checked on those systems, not only by cross-compiling.

## Building and testing

`just build`, `just test` (what CI runs, on Linux), `just check` (the tests).
`just install` builds and installs the desktop app using the platform installer.
On Windows it updates `%LOCALAPPDATA%\Programs\synth-mux` and the Start menu;
quit and reopen Synth Mux to use the new build. Windows recipes use PowerShell by default;
`just --shell pwsh --shell-arg -Command <recipe>` uses pwsh.

Never run a bare `target/*/synth-mux` (no arguments) on a machine where you
also use the app without `SYNTH_MUX_HOME` pointing at a scratch home: it
opens a second window on your real setup. Subcommands and `--help` only
talk.

`synth-mux check` writes `gpui-kit.d.ts` and `jsconfig.json` into the mod folder
it loads, and the build packs every file under `defaults/mods` into the app. To
check a shipped mod, check a copy of it, or delete those two files before
building; `git status` shows any that are left.

On Linux, test UI changes in the sandbox: `scripts/sandbox up`, then `do
<command> [json]`, `status`, `shot` (screenshot), `move|click|drag`
(pointer input, window px), `type`, `key <keysym> [Control_L ...]`, `hc
...`, `restart`, `down`. It has its own core, home and a headless display
(Weston + Xwayland) under `/var/tmp/synth-mux-sandbox`, so nothing pops up
on your screen. Never fake input on a real display. Run `scripts/sandbox
down` when done.

## Upstream

`herdrdev/herdr-app` is read only: never push or open a pull request there, and
pass `--repo synthet/herdr-app` to every `gh` command, which defaults to it.
Merge its commits with `scripts/fork.py`, never a plain `git merge`. Read
`fork/README.md` first; the skills `sync-upstream`, `resolve-upstream-conflicts`
and `fork-change` in `.claude/skills/` give the steps. Anything that makes this
fork differ from Herdr gets an entry in `fork/fork.toml`, in the same commit.

## Contributing

Work on a branch and open a pull request to `master`. CI must pass.
Only the maintainer merges, or an agent the maintainer has authorized to. Merges
are squashed, except upstream syncs, which need a merge commit. Commit messages: lowercase conventional
commits, single line, no AI co-author lines. Only the maintainer releases (a `v*` tag, after `just api-bless` and `just pre-release`).

CHANGELOG.md: every release gets a `## [x.y.z] - YYYY-MM-DD` section
(`### New` / `### Fixed`), written at release time from the commits since the
last tag; Synth Mux shows it as the update notes. One line per change, in user
words (what a person notices, not code), with the issue or PR number and
`thanks @name` for contributors. Leave out internal changes and fixes for bugs
that never shipped.

Add `<!-- spotlight -->` below a version heading to open What's New once
when users update to it (including skipped versions). Use `<!-- spotlight macos -->`
or a space-separated list such as `<!-- spotlight macos linux -->` to open it
only on those platforms: `macos`, `linux`, `windows`. Other platforms keep the
normal corner update note and can still read the full notes manually. Without
platforms, a spotlight applies everywhere. Keep the marker in CHANGELOG.md:
the release uploads the file unchanged to `releases.herdr.dev/app/<v>/changelog.md`,
and `scripts/notes-media.ts check <v>` checks images without rewriting notes.

Put `<!-- only windows -->` on the line immediately after an item to show
that item and its media only on Windows. Put media below the marker. The
marker accepts the same platform list as `spotlight`. This applies both to
What’s New and to the notes under Settings → Updates.

Never stop, signal, or restart someone else's app or core. Use an isolated
app home and core session for testing.
