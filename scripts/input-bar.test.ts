// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0

// What the Warp-style layout's input bar sends, keeps and recalls.
import { expect, test } from "bun:test";

const source = (await Bun.file(new URL("../defaults/mods/warp-like/main.js", import.meta.url)).text())
  .replaceAll("\r\n", "\n").replace(/^import .*$/gm, "").replace("export default class", "return class");

type Result = { code: number; stdout: string; stderr: string };

function bar(options: { result?: Result; focus?: unknown } = {}) {
  const calls: string[][] = [], notes: any[] = [], ran: unknown[] = [];
  let value = "", during: (() => void) | undefined;
  const input = { on() {}, focus() {}, value: () => value, set_value: (next: string) => { value = next; } };
  const values: Record<string, unknown> = {
    View: class {}, ScrollHandle: {}, InputState: { new: () => input }, props: () => ({ part: "input" }), checking: () => true,
    focused: () => "focus" in options ? options.focus : { pane: "p1", terminal: "t1", shown: null },
    panes: () => [{ pane: "p1" }], run: (...args: unknown[]) => ran.push(args), notify: (note: unknown) => notes.push(note),
    hc: async (args: string[]) => { calls.push(args); during?.(); return options.result ?? { code: 0, stdout: "", stderr: "" }; },
  };
  const Bar = new Function(...Object.keys(values), source)(...Object.values(values));
  const view = new Bar();
  const tasks: Promise<void>[] = [];
  const cx = { notify() {}, stop_propagation() {}, spawn: (task: (cx: unknown) => Promise<void>) => tasks.push(task(cx)) };
  view.init(null, cx);
  return {
    calls, notes, ran, value: () => value,
    type: (text: string) => { value = text; view.text = text; },
    whileSending: (fn: () => void) => { during = fn; },
    send: async () => { view.send(cx); await Promise.all(tasks); },
    key: (key: string) => view.key({ key }, cx),
  };
}

test("a line goes to the focused terminal as it was typed, then the bar is empty", async () => {
  const b = bar();
  b.type("--help 'a b'; echo $HOME");
  await b.send();
  expect(b.calls).toEqual([["send", "t1", "--", "--help 'a b'; echo $HOME"]]);
  expect(b.value()).toBe("");
});

test("a terminal shown in place of the pane's own gets the line", async () => {
  const b = bar({ focus: { pane: "p1", terminal: "t1", shown: "vps/t9" } });
  b.type("ls");
  await b.send();
  expect(b.calls[0][1]).toBe("vps/t9");
});

test("a refused line stays in the bar and says why", async () => {
  const b = bar({ result: { code: 1, stdout: "", stderr: "t1 is blocked\n" } });
  b.type("yes");
  await b.send();
  expect(b.value()).toBe("yes");
  expect(b.notes).toEqual([{ title: "Nothing was sent", body: "t1 is blocked", level: "warning" }]);
});

test("nothing is sent without text or a terminal, or twice at once", async () => {
  const empty = bar();
  empty.type("   ");
  await empty.send();
  const nowhere = bar({ focus: { pane: "p1", terminal: null, shown: null } });
  nowhere.type("ls");
  await nowhere.send();
  expect([...empty.calls, ...nowhere.calls]).toEqual([]);
  const twice = bar();
  twice.type("make");
  await Promise.all([twice.send(), twice.send()]);
  expect(twice.calls.length).toBe(1);
});

test("text typed while a line is on its way is kept", async () => {
  const b = bar();
  b.type("one");
  b.whileSending(() => b.type("two"));
  await b.send();
  expect(b.value()).toBe("two");
});

test("up and down go through the sent lines, and Esc returns to the pane", async () => {
  const b = bar();
  for (const text of ["one", "two", "two"]) { b.type(text); await b.send(); }
  b.key("up"); expect(b.value()).toBe("two");
  b.key("up"); expect(b.value()).toBe("one");
  b.key("up"); expect(b.value()).toBe("one");
  b.key("down"); b.key("down"); expect(b.value()).toBe("");
  b.key("escape");
  expect(b.ran).toEqual([["pane.focus", { pane: "p1" }]]);
});
