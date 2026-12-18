// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
// The Zed-style layout's parts, named by the block's props: title, tabs, pane and status.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { agents, home, keys, layout, openOverlay, panes, props, run, spaces, theme, window as win } from "herdr";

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

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

function statusMark(t, status, size = 7) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
  if (status === "blocked" || status === "done") return div().size(size).flex_none().rounded_full().bg(t[status]);
  return null;
}

const shortcut = (keys) => keys.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("+");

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

export default class ZedLike extends View {
  init() {
    this.part = props()?.part ?? "title";
    this.hovered = null;
    this.pressed = null;
    if (this.part === "tabs") this.scroll = ScrollHandle.new();
  }

  hover(id) {
    return (on, cx) => {
      if (!on && this.hovered !== id) return;
      this.hovered = on ? id : null;
      cx.notify();
    };
  }

  icon(t, id, path, name, action, on = false) {
    return div().id(id).size(22).flex_none().flex().items_center().justify_center().rounded(4)
      .text_color(on ? t.accent : t.muted).hover((s) => s.bg(t.hover)).cursor_pointer()
      .accessibility_label(name).tooltip(name).on_mouse_down("left", stop).on_click(action)
      .child(svg(path).size(14));
  }

  title(t) {
    const space = spaces().find((s) => s.active);
    const item = (id, text, color, name, action) => h_flex().id(id).h(22).px(6).min_w(0).items_center().rounded(4)
      .text_color(color).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip(name)
      .on_mouse_down("left", stop).on_click(action).child(div().min_w(0).max_w(260).truncate().child(text));
    const picker = () => run("mod.open", { name: "picker" });
    const buttons = captions(t, 34);
    return h_flex().size_full().pl(8 + lights()).gap(2).items_center().bg(t.chrome).border_b(1).border_color(t.border).text_size(12.5)
      .when(Boolean(space?.machine), (el) => el.child(item("zd-machine", space.machine, t.accent, "Machines", () => run("app.settings", { section: "machines" }))))
      .child(item("zd-space", space?.name ?? "Open a space", t.foreground, "Go to a space, tab or agent", picker))
      .when(Boolean(space?.branch), (el) => el.child(item("zd-branch", space.branch, t.muted, "Worktrees", () => run("mod.open", { name: "worktree" }))))
      .child(div().flex_1())
      .child(this.icon(t, "zd-palette", "mods/workspace-chrome/search.svg", "Commands", () => run("app.palette")))
      .child(this.icon(t, "zd-settings", "mods/workspace-chrome/settings.svg", "Settings", () => run("app.settings")).mr(8))
      .when(Boolean(buttons), (el) => el.child(buttons));
  }

  tabs(t) {
    const space = spaces().find((s) => s.active);
    const shown = space?.tabs ?? [], all = panes();
    const at = shown.findIndex((tab) => tab.active);
    const now = `${shown[at]?.id}|${at}`;
    if (now !== this.at) { this.at = now; if (at >= 0) this.scroll.scroll_to_item(at); }
    const tab = (c, i) => {
      const pane = lead(all, c), name = label(c, pane), over = this.hovered === c.id;
      const mark = statusMark(t, c.status);
      return h_flex().id(`zd-tab-${c.id}`).h_full().pl(10).pr(6).gap(7).flex_none().items_center().border_r(1).border_color(t.border)
        .bg(c.active ? t.background : t.chrome).when(!c.active, (el) => el.border_b(1))
        .text_color(c.active ? t.foreground : t.muted).cursor_pointer().tooltip(folder(pane?.cwd) || name)
        .on_hover(this.hover(c.id))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from && from !== c.id && shown.some((other) => other.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); tabMenu(c.id, space.id); })
        .child(glyph(pane?.program, 14, c.active ? t.foreground : t.muted))
        .child(div().max_w(200).truncate().child(name))
        .when(Boolean(mark), (el) => el.child(mark))
        // Always takes its room, so a tab keeps its width under the pointer.
        .child(div().id(`zd-close-${c.id}`).size(16).flex_none().flex().items_center().justify_center().rounded(3)
          .opacity(over || c.active ? 1 : 0).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .accessibility_label("Close tab").tooltip("Close tab").on_mouse_down("left", stop)
          .on_mouse_up("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); })
          .child(svg("mods/pane/close.svg").size(11)));
    };
    return h_flex().id("zd-tabs").size_full().min_w(0).bg(t.chrome).text_size(12.5)
      .on_window_mouse_move((e) => { if (e.pressed_button !== "left") this.pressed = null; })
      .child(h_flex().id("zd-tab-scroll").flex_initial().min_w(0).h_full().overflow_x_scroll().track_scroll(this.scroll).children(shown.map(tab)))
      .child(h_flex().flex_1().h_full().px(6).gap(2).items_center().justify_end().border_b(1).border_color(t.border)
        .child(this.icon(t, "zd-new", "mods/workspace-chrome/plus.svg", "New tab", newMenu))
        .child(this.icon(t, "zd-split", "mods/pane/split-right.svg", "Split right", () => run("pane.split", { direction: "right" })))
        .child(this.icon(t, "zd-zoom", "mods/pane/zoom.svg", "Zoom pane", () => run("pane.zoom"))));
  }

  // Breadcrumbs over each pane, as an editor's toolbar.
  pane(t) {
    const p = panes().find((other) => other.pane === props()?.pane);
    if (!p) return div();
    const pane = p.pane, mark = statusMark(t, p.status);
    const crumbs = folder(p.cwd).split("/").filter(Boolean).slice(-4).join(" › ");
    const name = p.name || (p.program?.agent && clean(p.title)) || p.program?.name || p.title || "Terminal";
    const button = (id, icon, name, command, args) => div().id(`${id}-${pane}`).p(3).flex_none().rounded(4).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).accessibility_label(name).tooltip(name)
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); }).child(svg(`mods/pane/${icon}.svg`).size(13));
    return h_flex().id(`zd-pane-${pane}`).size_full().px(12).gap(6).items_center().bg(p.program_background ?? t.background).text_size(12)
      .on_hover(this.hover(pane)).on_click(() => run("pane.focus", { pane }))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().overflow_hidden()
        // The path gives way first, so a narrow pane still says what runs in it.
        .when(Boolean(crumbs), (el) => el.child(div().min_w(0).truncate().text_color(t.muted).child(`${crumbs} ›`)))
        .child(div().flex_none().max_w(220).truncate().text_color(t.foreground).child(name)))
      .when(Boolean(p.branch), (el) => el.child(div().flex_none().max_w(160).truncate().text_color(t.dim).child(p.branch)))
      .when(Boolean(mark), (el) => el.child(mark))
      .when(this.hovered === pane, (el) => el
        .child(button("zd-right", "split-right", "Split right", "pane.split", { direction: "right", pane }))
        .child(button("zd-down", "split-down", "Split down", "pane.split", { direction: "down", pane }))
        .child(button("zd-full", p.zoomed ? "unzoom" : "zoom", p.zoomed ? "Show all panes" : "Zoom pane", "pane.zoom", { pane }))
        .child(button("zd-end", "close", "Close pane", "pane.close", { pane })));
  }

  status(t) {
    const root = layout();
    const sidebar = find(root, "sidebar"), panel = find(root, "panel"), body = find(root, "panel-body");
    const space = spaces().find((s) => s.active), list = agents();
    const count = (status) => list.filter((a) => a.status === status).length;
    const key = keys().find((k) => k.section === "global" && k.action === "app.palette")?.keys;
    const open = (child) => {
      if (panel && !panel.hidden && body?.active === child) return run("layout.hide", { id: "panel" });
      run("layout.select", { stack: "panel-body", child });
      run("layout.show", { id: "panel" });
    };
    const on = (child) => Boolean(panel && !panel.hidden && body?.active === child);
    const needs = count("blocked"), working = count("working");
    const agentText = !list.length ? "No agents" : [needs && `${needs} ${needs === 1 ? "needs" : "need"} you`, working && `${working} working`].filter(Boolean).join(" · ") || `${list.length} idle`;
    return h_flex().size_full().px(6).gap(4).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.5).text_color(t.muted)
      .child(this.icon(t, "zd-left", "mods/workspace-chrome/panel-left.svg", "Spaces and agents", () => run("layout.toggle", { id: "sidebar" }), Boolean(sidebar && !sidebar.hidden)))
      .child(h_flex().id("zd-agents").h(20).px(6).gap(6).items_center().rounded(4).text_color(needs ? t.blocked : t.muted).hover((s) => s.bg(t.hover)).cursor_pointer()
        .tooltip("Next agent").on_click(() => run("agent.next")).child(agentText))
      .child(div().flex_1())
      .child(div().id("zd-hint").px(6).text_color(t.dim).cursor_pointer().on_click(() => run("app.palette")).child(key ? `${shortcut(key)}  commands` : "commands"))
      .child(div().max_w(180).truncate().px(6).child(space?.machine ?? "This computer"))
      .child(this.icon(t, "zd-files", "mods/workspace-chrome/files.svg", "Files", () => open("files"), on("files")))
      .child(this.icon(t, "zd-changes", "mods/workspace-chrome/git-branch.svg", "Changes", () => open("changes"), on("changes")));
  }

  render() {
    const t = theme();
    switch (this.part) {
      case "tabs": return this.tabs(t);
      case "pane": return this.pane(t);
      case "status": return this.status(t);
      default: return this.title(t);
    }
  }
}
