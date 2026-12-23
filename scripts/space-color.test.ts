import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const read = (mod: string, file = "space-color.js") => readFile(new URL(`../defaults/mods/${mod}/${file}`, import.meta.url), "utf8");
const source = await read("sheet-side");

function load() {
  const store: Record<string, any> = {};
  const module = new Function("shared", "setShared", source.replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "")
    + "\nreturn { sha256, nameColor, colorByName };")((key: string) => store[key], (key: string, value: unknown) => { store[key] = value; });
  return { ...module, store };
}

test("the copies in the three mods are the same, and each mod uses its own", async () => {
  for (const mod of ["spaces", "picker"]) expect(await read(mod)).toBe(source);
  for (const [mod, file] of [["sheet-side", "spaces.js"], ["spaces", "main.js"], ["picker", "main.js"]])
    expect(await read(mod, file)).toContain("if (colorByName(");
});

test("the picker keeps the picked color of a space whose machine isn't loaded yet", async () => {
  const { colorByName, nameColor, store } = load();
  store["space.colors"] = { "vps/b": "ansi1" };
  const spaceColors = new Function("shared", "setShared", "spaces", "colorByName",
    /function spaceColors\(\) \{[\s\S]*?\n\}/.exec((await read("picker", "main.js")).replaceAll("\r", ""))![0] + "\nreturn spaceColors;")(
    (key: string) => store[key], (key: string, value: unknown) => { store[key] = value; }, () => [{ id: "a", name: "photo-lab" }], colorByName);
  expect(spaceColors()).toEqual({ "vps/b": "ansi1", a: nameColor("photo-lab") });
  expect(store["space.colors"]).toEqual({ "vps/b": "ansi1", a: nameColor("photo-lab") });
});

test("sha256 gives the standard digest", () => {
  const { sha256 } = load();
  for (const text of ["", "abc", "é фото 🖥", ...[55, 56, 63, 64, 65, 300].map((n) => "x".repeat(n))])
    expect(Buffer.from(sha256(text)).toString("hex")).toBe(createHash("sha256").update(text).digest("hex"));
});

test("a name has the color that names.py of session-names gives it", () => {
  const { nameColor } = load();
  const colors: [string, string][] = [
    ["photo-gallery", "#61aac1"],
    ["photo-lab", "#c14d68"],
    ["agent-tools", "#a656a9"],
    ["Photo-Gallery", "#61aac1"],
    ["a", "#c08baf"],
    ["name with spaces", "#9b97ce"],
    ["x".repeat(200), "#db8915"],
    ["Étude", "#00b8c4"],
    ["фото", "#cf7acd"],
    ["🖥 desk", "#8a61c4"],
  ];
  for (const [name, color] of colors) expect(nameColor(name)).toBe(color);
});

test("new and renamed spaces get the color of their name, and a picked color stays", () => {
  const { colorByName, nameColor, store } = load();
  const colors: Record<string, string> = { picked: "ansi1" };
  const spaces = [{ id: "a", name: "photo-gallery" }, { id: "vps/b", name: "photo-gallery" }, { id: "picked", name: "one" }, { id: "home", name: "~" }];
  expect(colorByName(spaces, colors)).toBe(true);
  expect(colors).toEqual({ picked: "ansi1", a: nameColor("photo-gallery"), "vps/b": nameColor("photo-gallery") });
  const names = store["space.color_names"];
  expect(colorByName(spaces, colors)).toBe(false);
  expect(store["space.color_names"]).toBe(names); // nothing is written when nothing changed

  spaces[0].name = "photo-lab";
  spaces[2].name = "two";
  expect(colorByName(spaces, colors)).toBe(true);
  expect(colors).toEqual({ picked: "ansi1", a: nameColor("photo-lab"), "vps/b": nameColor("photo-gallery") });

  colors.a = "#123456"; // picked after the space had a color from its name
  spaces[0].name = "photo-engine";
  expect(colorByName(spaces, colors)).toBe(false);
  expect(colors.a).toBe("#123456");

  delete colors["vps/b"]; // the space is gone
  colorByName(spaces.filter(({ id }) => id !== "vps/b"), colors);
  expect(Object.keys(store["space.color_names"]).sort()).toEqual(["a", "picked"]);
});
