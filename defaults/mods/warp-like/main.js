// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
// The Warp-style layout's parts, named by the block's props: bar, tabs, pane and input.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { checking, focused, hc, home, layoutOptions, nextCommand, notify, openOverlay, panes, props, run, spaces, theme, window as win } from "herdr";

const stop = (_e, cx) => cx.stop_propagation();

// Drops a leading status glyph from a live title, keeps a bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();

function folder(cwd) {
  if (!cwd) return "";
  const path = cwd.replaceAll("\\", "/"), h = (home() ?? "").replaceAll("\\", "/");
  return path === h ? "~" : h && path.startsWith(h + "/") ? "~" + path.slice(h.length) : path;
}

// The pane a tab speaks for: the focused one, else its agent, else the first.
function lead(all, tab) {
  const mine = all.filter((p) => p.tab === tab.id);
  return mine.find((p) => p.focused) ?? mine.find((p) => p.program?.agent) ?? mine[0];
}

// A name someone gave stays; else an agent's live title, else the program.
function label(tab, pane) {
  if (tab.named) return tab.name;
  const program = pane?.program?.name;
  if (pane?.program?.agent) {
    const live = clean(pane.title);
    if (live && live !== pane.terminal && !/^[~/]|^[A-Za-z]:[\\/]/.test(pane.title ?? "")) return live;
  }
  return program ?? "Terminal";
}

function glyph(program, size, color) {
  if (!program?.icon) return svg("mods/workspace-chrome/terminal.svg").size(size).flex_none().text_color(color);
  return program.tint ? svg(program.icon).size(size).flex_none().text_color(color) : image(program.icon).w(size).h(size).flex_none();
}


function statusMark(t, status, size = 7) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
  if (status === "blocked" || status === "done") return div().size(size).flex_none().rounded_full().bg(t[status]);
  return null;
}

const tabMenu = (id, space) => openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id, space } } });
const newMenu = () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });

// Only where the system draws no buttons of its own.
function captions(t, height) {
  const w = win();
  if (!w?.buttons) return null;
  const button = (id, icon, name, command, danger) => div().id(id).w(40).h(height).flex_none().flex().items_center().justify_center()
    .text_color(t.muted).hover((s) => s.bg(danger ? t.blocked : t.hover).text_color(t.foreground))
    .accessibility_label(name).tooltip(name).on_mouse_down("left", stop).on_click(() => run(command))
    .child(svg(`mods/tabs/win-${icon}.svg`).size(15));
  return h_flex().flex_none().h_full().items_center()
    .child(button("caption-min", "min", "Minimize", "window.minimize"))
    .child(button("caption-max", w.maximized ? "restore" : "max", w.maximized ? "Restore" : "Maximize", "window.maximize"))
    .child(button("caption-close", "close", "Close window", "window.close", true));
}

// macOS keeps its buttons over the layout (the layout's traffic_lights).
const lights = () => { const w = win(); return w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen ? 74 : 0; };

export default class WarpLike extends View {
  init(_props, cx) {
    this.part = props()?.part ?? "bar";
    this.hovered = null;
    this.pressed = null;
    if (this.part === "bar" || this.part === "tabs") this.scroll = ScrollHandle.new();
    if (this.part !== "input") return;
    this.sent = []; // This window's lines, in memory only: they can hold secrets.
    this.at = 0;
    this.typing = false;
    this.input = InputState.new();
    this.text = "";
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); cx.notify(); });
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.send(cx));
    if (checking()) return;
    cx.spawn(async () => { for (;;) if (await nextCommand() === "focus") this.input.focus(); });
  }

  hover(id) {
    return (on, cx) => {
      if (!on && this.hovered !== id) return;
      this.hovered = on ? id : null;
      cx.notify();
    };
  }

  icon(t, id, path, name, action) {
    return div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().accessibility_label(name).tooltip(name)
      .on_mouse_down("left", stop).on_click(action).child(svg(path).size(15));
  }

  close(t, id) {
    return div().id(`wp-close-${id}`).size(18).flex_none().flex().items_center().justify_center().rounded(4)
      .opacity(this.hovered === id ? 1 : 0).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label("Close tab").tooltip("Close tab").on_mouse_down("left", stop).on_mouse_up("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id }); }).child(svg("mods/pane/close.svg").size(12));
  }

  // Select, rename (double-click), move (drag onto another) and the tab menu.
  tabActions(el, c, i, space) {
    return el.cursor_pointer().on_hover(this.hover(c.id))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
      .on_mouse_up("left", () => {
        const from = this.pressed; this.pressed = null;
        if (from && from !== c.id && space.tabs.some((other) => other.id === from)) run("tab.move", { id: from, index: i + 1 });
        else run("tab.select", { id: c.id });
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); tabMenu(c.id, space.id); });
  }

  reveal(tabs) {
    const at = tabs.findIndex((tab) => tab.active), now = `${tabs[at]?.id}|${at}`;
    if (now === this.revealed) return;
    this.revealed = now;
    if (at >= 0) this.scroll.scroll_to_item(at);
  }

  bar(t) {
    const space = spaces().find((s) => s.active), shown = space?.tabs ?? [], all = panes();
    const side = layoutOptions().tabs === "side";
    const buttons = captions(t, 42);
    this.reveal(shown);
    const tab = (c, i) => {
      const pane = lead(all, c), mark = statusMark(t, c.status);
      return this.tabActions(h_flex().id(`wp-tab-${c.id}`), c, i, space).h(30).w(190).min_w(90).flex_shrink(1).pl(10).pr(5).gap(8).items_center().rounded(7)
        .border_1().border_color(c.active ? t.border : "#00000000").when(c.active, (el) => el.bg(t.raised))
        .when(!c.active, (el) => el.hover((s) => s.bg(t.hover))).text_color(c.active ? t.foreground : t.muted)
        .tooltip(folder(pane?.cwd) || label(c, pane))
        .child(glyph(pane?.program, 14, c.active ? t.foreground : t.muted))
        .child(div().flex_1().min_w(0).truncate().child(label(c, pane)))
        .when(Boolean(mark), (el) => el.child(mark)).child(this.close(t, c.id));
    };
    return h_flex().size_full().min_w(0).pl(8 + lights()).gap(6).items_center().bg(t.chrome).text_size(12.5)
      .on_window_mouse_move((e) => { if (e.pressed_button !== "left") this.pressed = null; })
      .child(h_flex().id("wp-space").h(28).px(9).gap(7).flex_none().items_center().rounded(7).text_color(t.foreground)
        .hover((s) => s.bg(t.hover)).cursor_pointer().tooltip("Go to a space, tab or agent").on_mouse_down("left", stop)
        .on_click(() => run("mod.open", { name: "picker" }))
        .child(svg("mods/workspace-chrome/layers.svg").size(14).text_color(t.accent))
        .child(div().max_w(170).truncate().font_medium().child(space?.name ?? "Spaces"))
        .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).text_color(t.dim)))
      .when(!side, (el) => el
        .child(h_flex().id("wp-tab-scroll").flex_initial().min_w(0).h_full().gap(4).items_center().overflow_x_scroll().track_scroll(this.scroll).children(shown.map(tab)))
        .child(this.icon(t, "wp-new", "mods/workspace-chrome/plus.svg", "New tab", newMenu)))
      .child(div().flex_1())
      .child(this.icon(t, "wp-palette", "mods/workspace-chrome/search.svg", "Commands", () => run("app.palette")))
      .child(this.icon(t, "wp-settings", "mods/workspace-chrome/settings.svg", "Settings", () => run("app.settings")).mr(buttons ? 0 : 8))
      .when(Boolean(buttons), (el) => el.child(buttons));
  }

  // Vertical tabs of every space: what runs, where, and whether it needs you.
  tabs(t) {
    const all = panes(), list = spaces();
    const active = list.find((s) => s.active);
    const row = (c, i, space) => {
      const pane = lead(all, c), on = c.active && space.active, mark = statusMark(t, c.status, 8);
      const where = [folder(pane?.cwd), pane?.branch].filter(Boolean).join(" · ");
      return this.tabActions(h_flex().id(`wp-row-${c.id}`), c, i, space).w_full().h(48).flex_none().pl(10).pr(6).gap(10).items_center().rounded(8)
        .border_1().border_color(on ? t.border : "#00000000").when(on, (el) => el.bg(t.raised)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .child(div().size(26).flex_none().flex().items_center().justify_center().rounded(13).bg(pane?.program?.tile ?? t.hover)
          .child(glyph(pane?.program, 14, pane?.program?.color ?? t.foreground)))
        .child(v_flex().flex_1().min_w(0)
          .child(div().w_full().truncate().text_color(on ? t.foreground : t.muted).child(label(c, pane)))
          .when(Boolean(where), (el) => el.child(div().w_full().truncate().text_size(11).text_color(t.dim).child(where))))
        .when(Boolean(mark), (el) => el.child(mark)).child(this.close(t, c.id));
    };
    const rows = list.flatMap((space) => [
      h_flex().id(`wp-head-${space.id}`).w_full().h(28).flex_none().px(10).gap(6).items_center().rounded(6).text_size(11.5).font_medium()
        .text_color(space === active ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground)).cursor_pointer()
        .on_click(() => run("space.select", { id: space.id }))
        .child(div().flex_1().min_w(0).truncate().child(space.machine ? `${space.name} · ${space.machine}` : space.name)),
      ...space.tabs.map((c, i) => row(c, i, space)),
    ]);
    return v_flex().size_full().min_h(0).px(8).pb(8).gap(4).bg(t.chrome).text_size(12.5)
      .on_window_mouse_move((e) => { if (e.pressed_button !== "left") this.pressed = null; })
      .child(h_flex().h(32).flex_none().pl(10).items_center().justify_between().text_size(11.5).text_color(t.dim).child("Tabs")
        .child(this.icon(t, "wp-new-row", "mods/workspace-chrome/plus.svg", "New tab", newMenu)))
      .child(v_flex().id("wp-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll).children(rows));
  }

  pane(t) {
    const p = panes().find((other) => other.pane === props()?.pane);
    if (!p) return div();
    const pane = p.pane, mark = statusMark(t, p.status);
    const name = p.name || (p.program?.agent && clean(p.title)) || p.program?.name || p.title || "Terminal";
    const button = (id, icon, name, command, args) => div().id(`${id}-${pane}`).p(4).flex_none().rounded(5).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).accessibility_label(name).tooltip(name)
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); }).child(svg(`mods/pane/${icon}.svg`).size(13));
    const over = this.hovered === pane;
    // The title stays centred: both sides take the same room.
    const sideWidth = 92;
    return h_flex().id(`wp-pane-${pane}`).size_full().px(8).items_center().bg(p.program_background ?? t.background).text_size(11.5)
      .on_hover(this.hover(pane)).on_click(() => run("pane.focus", { pane }))
      .child(h_flex().w(sideWidth).flex_none().items_center().when(Boolean(mark), (el) => el.child(mark)))
      .child(div().flex_1().min_w(0).flex().justify_center().child(div().min_w(0).truncate().text_color(p.focused ? t.muted : t.dim).child(name)))
      .child(h_flex().w(sideWidth).flex_none().justify_end().items_center().when(over, (el) => el
        .child(button("wp-right", "split-right", "Split right", "pane.split", { direction: "right", pane }))
        .child(button("wp-down", "split-down", "Split down", "pane.split", { direction: "down", pane }))
        .child(button("wp-full", p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Show all panes" : "Zoom pane", "pane.zoom", { pane }))
        .child(button("wp-end", "close", "Close pane", "pane.close", { pane }))));
  }

  // The terminal that gets the line: the one shown in the focused pane.
  target() {
    const f = focused();
    const terminal = f?.shown ?? f?.terminal ?? null;
    return terminal ? { terminal, pane: panes().find((p) => p.pane === f.pane) ?? null } : null;
  }

  send(cx) {
    const text = this.input.value(), to = this.target()?.terminal;
    if (!text.trim() || !to || this.sending) return;
    this.sending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const r = await hc(["send", to, "--", text]);
        if (r.code !== 0) error = (r.stderr || r.stdout).trim() || "herdr-core refused it.";
      } catch (e) { error = String(e?.message ?? e); }
      this.sending = false;
      if (error) notify({ title: "Nothing was sent", body: error, level: "warning" });
      else {
        if (this.sent.at(-1) !== text) this.sent.push(text);
        if (this.sent.length > 100) this.sent.shift();
        this.at = this.sent.length;
        // Keep what was typed while the line was on its way.
        if (this.input.value() === text) this.fill("");
      }
      cx.notify();
    });
  }

  fill(text) {
    this.text = text;
    this.input.set_value(text);
  }

  key(e, cx) {
    if (e.key === "escape") {
      const pane = focused()?.pane;
      if (pane) run("pane.focus", { pane });
    } else if ((e.key === "up" || e.key === "down") && this.sent.length) {
      this.at = Math.max(0, Math.min(this.sent.length, this.at + (e.key === "up" ? -1 : 1)));
      this.fill(this.sent[this.at] ?? "");
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  line(t) {
    const to = this.target(), p = to?.pane;
    const agent = p?.program?.agent ? p.program.name : null;
    const chip = (icon, text, color = t.muted) => h_flex().h(22).px(8).gap(6).min_w(0).items_center().rounded(6).border_1().border_color(t.border)
      .text_size(11.5).text_color(color).child(svg(`mods/workspace-chrome/${icon}.svg`).size(12).flex_none()).child(div().min_w(0).max_w(340).truncate().child(text));
    const machine = to?.terminal?.includes("/") ? to.terminal.split("/")[0] : null;
    const hint = !to ? "Focus a terminal to type to it" : agent ? `Message ${agent}` : "Run a command";
    return v_flex().id("wp-input").size_full().justify_center().px(14).gap(8).rounded(9).bg(t.background).border_1().border_color(this.typing ? t.accent : t.border)
      .on_key_down((e, cx) => this.key(e, cx)).on_mouse_down("left", () => this.input.focus())
      .child(h_flex().w_full().gap(6).items_center()
        .when(Boolean(machine), (el) => el.child(chip("server", machine)))
        .when(Boolean(p?.cwd), (el) => el.child(chip("folder", folder(p.cwd), t.accent)))
        .when(Boolean(p?.branch), (el) => el.child(chip("git-branch", p.branch, t.done)))
        .when(Boolean(agent), (el) => el.child(chip("terminal", agent))))
      .child(h_flex().w_full().h(26).gap(10).items_center().text_size(13.5)
        .child(svg("mods/workspace-chrome/chevron-right.svg").size(14).flex_none().text_color(this.typing ? t.accent : t.dim))
        // The hint follows the focused terminal, which an input's own placeholder can't.
        .child(div().relative().flex_1().min_w(0).h_full()
          .when(!this.text, (el) => el.child(h_flex().absolute().top(0).left(0).size_full().items_center().text_color(t.dim).child(hint)))
          .child(Input.new(this.input).size_full().text_size(13.5).text_color(t.foreground)))
        .when(Boolean(this.sending), (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().text_color(t.working).spin(900))));
  }

  render() {
    const t = theme();
    switch (this.part) {
      case "tabs": return this.tabs(t);
      case "pane": return this.pane(t);
      case "input": return this.line(t);
      default: return this.bar(t);
    }
  }
}
