// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from "bun:test";
import { checkExample, checkMarkdown, commandPage, type Reference } from "./docs";

const ref: Reference = {
  help: "Usage:\n  synth-mux status\n  synth-mux ls\n  synth-mux do <command> [args]\n  synth-mux commands\n  synth-mux --skill\n  synth-mux --version\n",
  commands: [{ name: "pane.split", about: "Split a pane.", args: [{ name: "direction", required: true }] }],
};

describe("CLI examples", () => {
  test("validates commands and named arguments without executing examples", () => {
    for (const source of ["synth-mux", "synth-mux ls", "synth-mux --help", "synth-mux --skill", "synth-mux do pane.split --direction right", `synth-mux do pane.split '{"direction":"right"}'`]) {
      expect(checkExample(source, ref)).toEqual([]);
    }
    expect(checkExample("synth-mux wat", ref)).toEqual(["unknown command or flag: wat"]);
    expect(checkExample("synth-mux ls && synth-mux wat", ref)).toEqual(["unknown command or flag: wat"]);
    expect(checkExample("synth-mux --wat", ref)).toHaveLength(1);
    expect(checkExample("synth-mux ls --wat", ref)).toHaveLength(1);
    expect(checkExample("synth-mux do pane.wat", ref)).toHaveLength(1);
    expect(checkExample("synth-mux do pane.split --wat right", ref)).toHaveLength(1);
    expect(checkExample("synth-mux do pane.split --direction=right", ref)).toContain("unknown flag for do: --direction=right");
    expect(checkExample("synth-mux do pane.split --direction='right'", ref)).toContain("unknown flag for do: --direction=right");
    expect(checkExample('synth-mux ls "--wat"', ref)).toEqual(["unknown flag for ls: --wat"]);
    expect(checkExample('synth-mux do pane.split "--wat" right', ref)).toEqual(["unknown flag for do: --wat"]);
    expect(checkExample('synth-mux do pane.split "--direction" "right"', ref)).toEqual([]);
    expect(checkExample("synth-mux do pane.split --direction", ref)).toEqual(["missing value for --direction"]);
  });

  test("ignores flags inside quotes and comments, and other programs", () => {
    expect(checkExample(`synth-mux do pane.split --direction '--not-a-flag' # --comment`, ref)).toEqual([]);
    expect(checkExample("curl --not-our-flag https://example.org", ref)).toEqual([]);
    expect(checkExample("synth-mux ls | other --not-our-flag", ref)).toEqual([]);
    expect(checkExample("synth-mux do pane.split --direction synth-mux", ref)).toEqual([]);
  });

  test("reports inline and fenced examples with file and line", () => {
    expect(checkMarkdown("README.md", "Text `synth-mux wat`.\n\n```sh\nsynth-mux ls --wat\n```", ref)).toEqual([
      "README.md:1: unknown command or flag: wat",
      "README.md:4: unknown flag for ls: --wat",
    ]);
    expect(checkMarkdown("docs/example.md", "~~~sh\nsynth-mux do pane.split \\\n  --wat right\n~~~", ref)).toEqual(["docs/example.md:2: unknown flag for do: --wat"]);
    expect(checkMarkdown("README.md", "Plain prose synth-mux wat is not code.", ref)).toEqual([]);
  });
});

test("command reference comes from the catalog", () => {
  const page = commandPage(ref.commands);
  expect(page).toContain("## `pane.split`");
  expect(page).toContain("| `direction` | yes |");
  expect(page).toContain("Split a pane.");
  expect(checkMarkdown("docs/commands.md", page, ref)).toEqual([]);
});

