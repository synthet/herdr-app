<!-- Derived from Herdr. Modified by the Synth Mux project in 2026. -->
# Security and privacy

## Mods have your access

A mod is trusted JavaScript running inside Synth Mux. It can run programs with your environment, fetch URLs and read files.
The built-in file API limits writes to the app home, but a mod can run a program to write elsewhere. That is not a security boundary.
Mods can also run programs on connected machines.

There is no permission prompt for each program or network request. Read a mod before installing it, and treat it like a shell script you would run yourself.
Layouts can load mods. Check those references too.

## What stays on disk

The default app home is `~/.config/synth-mux`, including on macOS and Windows (under your user home).
`XDG_CONFIG_HOME` changes the config root. `SYNTH_MUX_HOME` selects an app home directly and takes precedence.

This folder holds your settings, keys, layouts, mods, generated agent guide and API types.
It also holds mod data, shared state, window positions, this screen's focus and zoom, update notes and cached media, and telemetry while enabled.
Mods may store sensitive data here. Synth Mux does not encrypt this folder.
The [installed guide's file map](../defaults/AGENTS.md#the-files) explains the files.

Spaces, tabs and splits are stored in each machine's core document, not in the app home.
Terminals and their output belong to [herdr-core](https://github.com/herdrdev/herdr-core).
Removing the app home does not stop the core or erase its data.

The app exposes a local control socket in its home so agents can inspect and drive the window.
Treat access to that home as access to the window and its commands.
Remote connections use SSH through the core.

## Updates and signing

Synth Mux has no release server yet, so it does not check for, download or install app updates. It never uses Herdr's app releases.
Core updates run through herdr-core's own updater, and only when you choose to update it. Set `SYNTH_MUX_NO_UPDATE=1` to disable in-app updates.

`SYNTH_MUX_RELEASES_URL` names a release server of your own. The app then checks it, downloads an update, and checks its SHA-256 checksum against the release manifest before unpacking it.
A checksum from the same service detects a damaged download; it is not an independent signature on the manifest.
The app does not verify a separate cryptographic signature on update manifests.

Builds you make yourself are unsigned, or ad hoc signed on macOS.

## Telemetry

Synth Mux sends no usage data. It has no usage-data server and never uses Herdr's.
While the setting is on, the app keeps daily counts on your computer: app and core versions, OS and architecture, bucketed usage time and counts, known agent names, built-in layout names, mod counts, app command names, and fixed event counters.
Terminal text, prompts, file contents, folder paths and free-text names are not included.

Turn it off in **Settings → Privacy**. That page also lets you inspect the counts.
Or set this field in your existing `settings.json`:

```json
{
  "telemetry": false
}
```

Turning it off deletes the local counts and install ID.
For one run, set `DO_NOT_TRACK=1` or `SYNTH_MUX_TELEMETRY=0`. CI environments disable collection too.
Reports leave your computer only if you set `SYNTH_MUX_TELEMETRY_URL` to a server of your own.

## Herdr services off

To stop everything the app itself sends to herdr.dev, turn off **Connect to Herdr services** in **Settings → Privacy**.
Or set this field in your existing `settings.json`:

```json
{
  "herdr_services": false
}
```

The app contacts herdr.dev only to install or update herdr-core when you ask. While this is off, it does not do that either.
Usage counts are off and their local data is deleted.
Mods, links you open and SSH connections keep their own network access. Read a mod before you install it.

[Back to Synth Mux](../README.md)
