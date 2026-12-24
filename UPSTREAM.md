# Upstream

Synth Mux is an independent fork of [Herdr](https://github.com/herdrdev/herdr-app).

| | |
|---|---|
| Upstream repository | https://github.com/herdrdev/herdr-app |
| Upstream commit | `11ca88ff7f968cf7bb6503b9707893ebb7b53bef` (21 commits after `v0.1.21`) |
| Ghostty submodule | `291fd050b9e9c293c8adb6a140742649b7e42d3a` |
| Upstream license | Apache-2.0, see [LICENSE](LICENSE) |

Modified files say so at the top. These formats have no place for comments, are
generated, or are read whole by a program, so they are listed here instead:
`Cargo.lock`, `bun.lock`, `package.json`, `licenses/inventory.json`,
`THIRD-PARTY-NOTICES`, `docs/commands.md`, `src/SKILL.md`, `api/herdr.d.ts`,
`defaults/herdr.d.ts`, `defaults/frame/welcome/herdr.png`,
`distribution/macos/dmg/background.png` and `background@2x.png`.

## What this fork changes

- Name, icon, command, app folder, shortcut, installer identity and settings
  folder, so it installs and runs beside Herdr.
- No feedback form, and a setting that turns off Herdr services.
- No app updates from Herdr's release server and no usage data sent to it. The
  app has no server of its own yet; `SYNTH_MUX_RELEASES_URL` and
  `SYNTH_MUX_TELEMETRY_URL` name one.
- The Herdr 98 layout, its mod, theme, fonts and art are removed.
- A new space gets its color from its name, so the same repository has the same
  color on every computer. A renamed space follows its new name. A color picked
  in the space's menu stays, and so does the color a space had before this change.
- New layouts: Zed style (`zed-like`) and Warp style (`warp-like`). They are
  written for this fork and contain no code, logos or files from Zed or Warp.
  Synth Mux is not affiliated with either.
- The [Windows startup cookbook](docs/windows-core-startup.md) and optional
  priority repair help keep terminals at Normal priority on scheduled starts.

## What stays Herdr's, on purpose

- **herdr-core.** The app still runs on [herdr-core](https://github.com/herdrdev/herdr-core)
  (`hc`), an unmodified separate program. Installing or updating it from the app
  downloads it from the Herdr project.
- **The shared session.** Both apps keep spaces and tabs in the same herdr-core
  document (`herdr-app`) and use the same `herdr.*` terminal labels. Synth Mux
  and Herdr therefore show the same spaces, and a change in one shows in the
  other. Set `HC_SESSION` to run one of them on a session of its own.
- **The mod API.** Mods import from `"herdr"`, and its declarations keep their
  names, so mods and layouts made for Herdr work here.
- **Release notes that came from upstream** in [CHANGELOG.md](CHANGELOG.md) are Herdr's.

## Taking upstream changes

`python scripts/fork.py status` shows what is new in Herdr. [fork/README.md](fork/README.md)
explains how it is merged and how conflicts are settled. The fork's changes are listed, with
the reason for each, in [fork/fork.toml](fork/fork.toml). `fork.py finish` updates the table above.
