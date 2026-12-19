<!-- Derived from Herdr. Modified by the Synth Mux project in 2026. -->
# Contributing

Synth Mux is an independent fork of Herdr. Please don't report Synth Mux problems to the Herdr project.
A bug that also happens in Herdr itself belongs in [its repository](https://github.com/herdrdev/herdr-app).

If what you want can be done with a mod or a layout, build it: see [layouts and mods](docs/mods.md).

## Code contributions

Open a pull request on [this repository](https://github.com/synthet/herdr-app). Keep it small and focused.

See [build from source](README.md#build-from-source) for setup. Run `just build` and `just check` (or `cargo test --locked`). On Linux, test UI changes with `scripts/sandbox up`, `scripts/sandbox shot` and `scripts/sandbox down`; it uses its own app home, core and display. Don't test against someone else's running app or core.

Keep OS-specific code only where the OS really differs. Keep small quirks near their use; put larger differences behind one small module per concern. Test Windows and macOS changes on those systems.

The mod API (`gpui-kit.d.ts` and `defaults/herdr.d.ts`) is locked in `api/` and `api/released/`, so mods made for Herdr keep working. After adding to it, run `just api-update` so the additions appear in your PR diff; breaking changes fail CI.

Files taken from Herdr keep their notices. Add `Derived from Herdr. Modified by the Synth Mux project in <year>.` to the top of one when you first change it, or list it in [UPSTREAM.md](UPSTREAM.md) if its format has no comments.

A change that makes Synth Mux differ from Herdr also gets an entry in `fork/fork.toml`, so that merging new Herdr commits can't lose it. See [keeping the fork on top of Herdr](fork/README.md).

When dependencies or bundled assets change, update their licenses and run `just notices`. See [licenses](licenses/README.md).
