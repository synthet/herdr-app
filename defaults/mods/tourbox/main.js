// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
// TourBox Elite Plus control map, live agent queue summary, and keys.json conflict checker.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, closeOverlay, keys, props, run, theme, window as win } from "herdr";

const CONTROLS = [
  {
    section: "Navigation (non-collapsed groups)",
    rows: [
      { control: "Knob Left / Right", win: ["alt-up", "alt-down"], mac: ["cmd-[", "cmd-]"], actions: ["agent.prev", "agent.next"], desc: "Previous / next agent in open groups" },
      { control: "Knob Press", win: ["ctrl-shift-k"], mac: ["cmd-p"], actions: ["mod.open:picker"], desc: "Quick space / tab / agent picker" },
      { control: "Side + Knob L / R", win: ["ctrl-pageup", "ctrl-pagedown"], mac: ["cmd-shift-[", "cmd-shift-]"], actions: ["tab.prev", "tab.next"], desc: "Previous / next tab" },
      { control: "Top + Knob L / R", win: ["ctrl-shift-pageup", "ctrl-shift-pagedown"], mac: ["cmd-alt-[", "cmd-alt-]"], actions: ["space.prev", "space.next"], desc: "Previous / next space" },
      { control: "Top + D-pad", win: ["alt-k", "alt-j", "alt-h", "alt-l"], mac: ["cmd-alt-up", "cmd-alt-down", "cmd-alt-left", "cmd-alt-right"], actions: ["pane.go:up", "pane.go:down", "pane.go:left", "pane.go:right"], desc: "Focus split pane up / down / left / right" },
      { control: "Scroll Press", win: ["ctrl-shift-z"], mac: ["cmd-shift-enter"], actions: ["pane.zoom"], desc: "Toggle zoom on active pane" },
    ],
  },
  {
    section: "Select answers & send responses",
    rows: [
      { control: "Scroll Up / Down", keysLabel: "Up / Down", desc: "Move through interactive agent choices" },
      { control: "D-pad", keysLabel: "Arrow keys", desc: "Navigate options or move cursor" },
      { control: "Tall", keysLabel: "Enter", desc: "Confirm / send response" },
      { control: "Short", keysLabel: "Esc", desc: "Cancel / close prompt or overlay" },
      { control: "Top", keysLabel: "Ctrl+C", desc: "Interrupt running agent" },
      { control: "Tour", keysLabel: "Tab", desc: "Accept suggestion / cycle field" },
      { control: "C1", keysLabel: "Shift+Tab", desc: "Cycle agent mode (Claude Code / Codex)" },
      { control: "C2", keysLabel: "Space", desc: "Toggle checkbox / multi-select choice" },
    ],
  },
  {
    section: "Side held (quick answers, no auto-Enter)",
    rows: [
      { control: "Side + D-pad U / R / D / L", keysLabel: "1 / 2 / 3 / 4", desc: "Pick numbered answer 1 to 4" },
      { control: "Side + Tall / Short", keysLabel: "Shift+Y / Shift+N", desc: "Send uppercase Y / N" },
    ],
  },
  {
    section: "Terminal scroll",
    rows: [
      { control: "Dial Left / Right", keysLabel: "Wheel Up / Down", desc: "Scroll terminal output up / down" },
      { control: "Dial Press", keysLabel: "End", desc: "Jump to bottom" },
    ],
  },
];

function normalizeKey(k) {
  return (k ?? "").trim().toLowerCase();
}

function formatKey(k, mac) {
  const map = mac
    ? { cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧", pageup: "PgUp", pagedown: "PgDn", enter: "↵", up: "↑", down: "↓", left: "←", right: "→" }
    : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", pageup: "PgUp", pagedown: "PgDn", enter: "Enter", up: "↑", down: "↓", left: "←", right: "→" };
  return k.split("-").map((part) => map[part] ?? part.toUpperCase()).join(mac ? "" : "+");
}

function findConflicts(allKeys, mac) {
  const globalMap = new Map();
  for (const entry of allKeys) {
    if (entry.section === "global") globalMap.set(normalizeKey(entry.keys), entry.action);
  }
  const issues = [];
  for (const group of CONTROLS) {
    for (const row of group.rows) {
      const expectedKeys = mac ? row.mac : row.win;
      if (!expectedKeys || !row.actions) continue;
      for (let i = 0; i < expectedKeys.length; i++) {
        const key = normalizeKey(expectedKeys[i]);
        const expectedAction = row.actions[i];
        const actual = globalMap.get(key);
        if (actual !== expectedAction) {
          issues.push({
            control: row.control,
            key: formatKey(key, mac),
            expected: expectedAction,
            actual: actual ?? "unbound",
          });
        }
      }
    }
  }
  return issues;
}

export default class TourBox extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  pill(t, label, color, count) {
    return h_flex()
      .px(8)
      .h(22)
      .gap(6)
      .rounded(6)
      .items_center()
      .bg(color + "22")
      .text_size(11.5)
      .text_color(color)
      .child(div().font_medium().child(label))
      .child(div().font_semibold().child(String(count)));
  }

  render() {
    const t = theme();
    const platform = win()?.platform ?? "windows";
    const mac = platform === "macos";
    const allAgents = agents();
    const counts = { blocked: 0, done: 0, working: 0, idle: 0 };
    for (const a of allAgents) counts[a.status] = (counts[a.status] ?? 0) + 1;
    const conflicts = findConflicts(keys(), mac);
    const presetFile = mac ? "extras/tourbox/Synth Mux macOS.tb" : "extras/tourbox/Synth Mux Windows.tb";
    const targetApp = mac ? "Synth Mux.app" : "synth-mux.exe";
    const hasUrgent = counts.blocked > 0 || counts.done > 0;

    return v_flex()
      .id("tourbox-overlay")
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") closeOverlay(props().overlay);
      })
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(13)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .gap(10)
          .child(
            v_flex()
              .gap(2)
              .child(
                h_flex()
                  .items_center()
                  .gap(8)
                  .child(div().text_size(15).font_semibold().child("TourBox Control Map"))
                  .child(
                    div()
                      .px(7)
                      .py(2)
                      .rounded(5)
                      .bg(t.raised)
                      .text_size(11)
                      .text_color(t.muted)
                      .child(mac ? "macOS" : platform === "linux" ? "Linux" : "Windows"),
                  ),
              )
              .child(div().text_size(11.5).text_color(t.dim).child("Knob L/R cycles only non-collapsed sidebar agent groups.")),
          )
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .when(hasUrgent, (el) =>
                el.child(
                  div()
                    .id("tb-urgent")
                    .px(10)
                    .h(26)
                    .flex()
                    .items_center()
                    .rounded(6)
                    .bg(t.blocked + "26")
                    .text_color(t.blocked)
                    .text_size(11.5)
                    .font_semibold()
                    .cursor_pointer()
                    .hover((s) => s.bg(t.blocked + "3d"))
                    .on_click(() => {
                      closeOverlay(props().overlay);
                      run("agent.urgent");
                    })
                    .child("Jump to urgent"),
                ),
              )
              .child(
                div()
                  .id("tb-close")
                  .px(9)
                  .h(26)
                  .flex()
                  .items_center()
                  .rounded(6)
                  .bg(t.raised)
                  .text_color(t.muted)
                  .text_size(11.5)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click(() => closeOverlay(props().overlay))
                  .child("Esc"),
              ),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .gap(6)
          .items_center()
          .child(this.pill(t, "Needs you", t.blocked, counts.blocked))
          .child(this.pill(t, "Done", t.done, counts.done))
          .child(this.pill(t, "Working", t.working, counts.working))
          .child(this.pill(t, "Idle", t.idle ?? t.dim, counts.idle)),
      )
      .child(
        v_flex()
          .flex_none()
          .px(10)
          .py(7)
          .rounded(7)
          .border_1()
          .border_color(conflicts.length ? t.blocked + "66" : t.border)
          .bg(conflicts.length ? t.blocked + "14" : t.surface)
          .gap(3)
          .when(conflicts.length === 0, (el) =>
            el.child(
              h_flex()
                .items_center()
                .justify_between()
                .child(div().text_size(12).text_color(t.done).font_medium().child("Preset shortcuts match keys.json"))
                .child(div().text_size(11).text_color(t.dim).child(`Auto-Switch: ${targetApp}`)),
            ),
          )
          .when(conflicts.length > 0, (el) =>
            el
              .child(
                div()
                  .text_size(12)
                  .font_semibold()
                  .text_color(t.blocked)
                  .child(`${conflicts.length} keys.json mismatch${conflicts.length === 1 ? "" : "es"} with the TourBox preset:`),
              )
              .children(
                conflicts.slice(0, 4).map((c) =>
                  div()
                    .text_size(11.5)
                    .text_color(t.muted)
                    .child(`${c.control} (${c.key}): expected ${c.expected}, keys.json has ${c.actual}`),
                ),
              ),
          ),
      )
      .child(
        v_flex()
          .id("tb-sections")
          .flex_1()
          .min_h(0)
          .gap(12)
          .overflow_y_scrollbar()
          .mode("hover")
          .children(
            CONTROLS.map((group) =>
              v_flex()
                .gap(4)
                .child(div().text_size(11).font_semibold().text_color(t.dim).child(group.section))
                .children(
                  group.rows.map((row) => {
                    const ks = row.keysLabel ?? (mac ? row.mac : row.win).map((k) => formatKey(k, mac)).join(" / ");
                    return h_flex()
                      .px(8)
                      .py(5)
                      .rounded(6)
                      .bg(t.surface)
                      .items_center()
                      .gap(10)
                      .child(div().w(165).flex_none().font_medium().text_size(12).text_color(t.foreground).child(row.control))
                      .child(div().w(140).flex_none().text_size(11.5).text_color(t.accent).truncate().child(ks))
                      .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.muted).truncate().child(row.desc));
                  }),
                ),
            ),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .pt(6)
          .border_t(1)
          .border_color(t.border)
          .items_center()
          .justify_between()
          .text_size(11)
          .text_color(t.dim)
          .child(`Preset file: ${presetFile}`)
          .child("Import in TourBox Console & bind Auto-Switch"),
      );
  }
}
