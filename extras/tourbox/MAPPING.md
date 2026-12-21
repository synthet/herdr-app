# Synth Mux | Multi-Agent - Device Only (TourBox Presets)

Preset files:
- Windows: `Synth Mux Windows.tb`
- macOS: `Synth Mux macOS.tb`

Generator & verifier:
- `node extras/tourbox/generate-presets.mjs`
- `node extras/tourbox/verify-presets.mjs`

These are pure device-only TourBox presets (no TourMenus, no macros, no URL launchers) modeled on `Warp | Multi-Agent - Device Only` and mapped to Synth Mux's shipped defaults (`defaults/keys.json` and `defaults/keys.macos.json`).

**Rotary direction convention:** Left turn = up / previous; right turn = down / next (for Knob, Side+Knob, Top+Knob, and Dial).

## Primary controls

| Physical control | Slot | Windows | macOS | Action in Synth Mux / agent TUI |
|---|---:|---|---|---|
| Knob left | 4 (A) | `Alt+Up` | `Cmd+[` | `agent.prev` (previous agent in non-collapsed groups) |
| Knob right | 4 (B) | `Alt+Down` | `Cmd+]` | `agent.next` (next agent in non-collapsed groups) |
| Knob press | 55 | `Ctrl+Shift+K` | `Cmd+P` | `mod.open:picker` (quick space/tab/agent picker) |
| Side + Knob left | 8 (A) | `Ctrl+PageUp` | `Cmd+Shift+[` | `tab.prev` |
| Side + Knob right | 8 (B) | `Ctrl+PageDown` | `Cmd+Shift+]` | `tab.next` |
| Top + Knob left | 7 (A) | `Ctrl+Shift+PageUp` | `Cmd+Alt+[` | `space.prev` |
| Top + Knob right | 7 (B) | `Ctrl+Shift+PageDown` | `Cmd+Alt+]` | `space.next` |
| Scroll up / down | 9 (A/B) | `Up` / `Down` | `Up` / `Down` | Select answers in interactive agent prompts |
| Scroll press | 10 | `Ctrl+Shift+Z` | `Cmd+Shift+Enter` | `pane.zoom` (toggle zoom on active agent pane) |
| Dial left / right | 15 (A/B) | Mouse Wheel Up / Down | Mouse Wheel Up / Down | Scroll terminal history |
| Dial press | 56 | `End` | `End` | Jump to bottom |
| D-pad Up / Down / Left / Right | 16–19 | Arrow keys | Arrow keys | Navigate choices / cursor |
| Top + D-pad Up / Down / Left / Right | 43–46 | `Alt+K` / `Alt+J` / `Alt+H` / `Alt+L` | `Cmd+Alt+Up/Down/Left/Right` | `pane.go:up/down/left/right` |
| Tall | 0 | `Enter` | `Enter` | Confirm / send response |
| Short | 3 | `Escape` | `Escape` | Cancel / close prompt or overlay |
| Top | 2 | `Ctrl+C` | `Ctrl+C` | Interrupt running agent |
| Tour | 42 | `Tab` | `Tab` | Accept / cycle |
| C1 | 34 | `Shift+Tab` | `Shift+Tab` | Cycle agent mode (Claude Code / Codex) |
| C2 | 35 | `Space` | `Space` | Toggle checkbox / multi-select answer |
| Side alone | 1 | No output | No output | Modifier key for Side combos |

## Side held (quick answers — no auto-Enter)

| Combination | Slot | Output | Use |
|---|---:|---|---|
| Side + D-up | 20 | `1` | Select option 1 |
| Side + D-right | 23 | `2` | Select option 2 |
| Side + D-down | 21 | `3` | Select option 3 |
| Side + D-left | 22 | `4` | Select option 4 |
| Side + Tall | 27 | `Shift+Y` (`Y`) | Send `Y` |
| Side + Short | 30 | `Shift+N` (`N`) | Send `N` |

## Unsupported standard slots

`Side+C1`, `Side+C2`, `Side+Tour`, and `Side+Dial` have no standard slot in TourBox's binary control table and are left unset.

## Setup in TourBox Console

1. Open **TourBox Console** and import `Synth Mux Windows.tb` (or `Synth Mux macOS.tb`).
   *(Console does not auto-reload a `.tb` file already open — re-import after any edit.)*
2. Enable **Auto-Switch** and link the preset to `synth-mux.exe` (Windows) or `Synth Mux.app` (macOS).
3. Read back the control list in TourBox Console to confirm every slot imported cleanly.
4. In Synth Mux, open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **TourBox control map** (`mod.open:tourbox`) to inspect your active non-collapsed agent queue and verify there are no `keys.json` conflicts.

## Optional `keys.json` enhancements

If you want **Knob Press** to jump straight to the next `Needs you` agent (`agent.urgent`), or **Dial** to scroll the focused terminal even when the mouse cursor is elsewhere, add these to `~/.config/synth-mux/keys.json` (and rebind those slots in TourBox Console if desired):

```json
{
  "global": {
    "ctrl-shift-u": "agent.urgent",
    "ctrl-alt-shift-pageup": { "command": "terminal.scroll", "args": { "lines": -5 } },
    "ctrl-alt-shift-pagedown": { "command": "terminal.scroll", "args": { "lines": 5 } },
    "ctrl-alt-shift-end": { "command": "terminal.scroll", "args": { "to": "bottom" } }
  }
}
```
