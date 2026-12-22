// SPDX-License-Identifier: Apache-2.0
// Decodes and verifies Synth Mux TourBox `.tb` presets against the binary control table spec.

import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRESET_SPECS } from "./generate-presets.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

const STANDARD_SLOTS = new Set([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29,
  30, 31, 32, 33, 34, 35, 36, 37, 42, 43, 44, 45, 46, 55, 56, 57, 58,
]);

const SLOT_NAMES = {
  0: "Tall", 1: "Side", 2: "Top", 3: "Short", 4: "Knob",
  5: "Tall+Knob", 6: "Short+Knob", 7: "Top+Knob", 8: "Side+Knob",
  9: "Scroll", 10: "Scroll press", 11: "Tall+Scroll", 12: "Short+Scroll",
  13: "Top+Scroll", 14: "Side+Scroll", 15: "Dial",
  16: "D-up", 17: "D-down", 18: "D-left", 19: "D-right",
  20: "Side+D-up", 21: "Side+D-down", 22: "Side+D-left", 23: "Side+D-right",
  27: "Side+Tall", 30: "Side+Short", 34: "C1", 35: "C2", 42: "Tour",
  43: "Top+D-up", 44: "Top+D-down", 45: "Top+D-left", 46: "Top+D-right",
  55: "Knob press", 56: "Dial press", 59: "Slot59",
};

const SPECIAL_NAMES = {
  1: "Up", 2: "Down", 3: "Left", 4: "Right",
  5: "PageUp", 6: "PageDown", 7: "Home", 8: "End",
};

const KEY_NAMES = {
  0x09: "Tab", 0x0d: "Enter", 0x1b: "Esc", 0x20: "Space",
};

function formatAction(bytes, platform) {
  const [mod, kind, param, zero, code] = bytes;
  if (mod === 0 && kind === 0 && param === 0 && zero === 0 && code === 0) return "-";
  if (kind === 2) return code === 4 ? "WheelUp" : code === 5 ? "WheelDown" : `Wheel(${code})`;
  const mods = [];
  if (platform === "macos") {
    if (mod & 0x08) mods.push("Cmd");
    if (mod & 0x01) mods.push("Ctrl");
    if (mod & 0x04) mods.push("Opt");
    if (mod & 0x02) mods.push("Shift");
  } else {
    if (mod & 0x08) mods.push("Ctrl");
    if (mod & 0x04) mods.push("Alt");
    if (mod & 0x02) mods.push("Shift");
  }
  const keyName = kind === 1
    ? (SPECIAL_NAMES[code] ?? `Special(${code})`)
    : (KEY_NAMES[code] ?? String.fromCharCode(code));
  return [...mods, keyName].join("+");
}

function assert(cond, message) {
  if (!cond) throw new Error(`Preset verification failed: ${message}`);
}

for (const [platform, spec] of Object.entries(PRESET_SPECS)) {
  const filePath = join(HERE, spec.filename);
  const xml = gunzipSync(readFileSync(filePath)).toString("utf8");

  assert(!/<TourMenu/i.test(xml), `${spec.filename} must not contain <TourMenu>`);
  assert(!/<Macro>/i.test(xml), `${spec.filename} must not contain <Macro>`);
  assert(!/openurl|warp:\/\//i.test(xml), `${spec.filename} must not contain URL macros`);

  const match = xml.match(/<configBytes>([^<]+)<\/configBytes>/);
  assert(match, `${spec.filename} missing <configBytes>`);
  const bytes = Buffer.from(match[1].trim(), "base64");
  assert(bytes.length === 3350, `${spec.filename} configBytes expected 3350 bytes, got ${bytes.length}`);

  const expectedBySlot = new Map(spec.slots.map((s) => [s.slot, s]));
  console.log(`\n=== ${spec.filename} (${spec.presetName}) ===`);

  for (let i = 0; i < 256; i++) {
    const off = 22 + i * 13;
    const rec = bytes.subarray(off, off + 13);
    assert(rec[0] === i, `${spec.filename} record ${i} index byte was ${rec[0]}`);
    const a = [...rec.subarray(3, 8)];
    const b = [...rec.subarray(8, 13)];
    const hasAction = a.some((v) => v !== 0) || b.some((v) => v !== 0);

    if (hasAction) {
      assert(STANDARD_SLOTS.has(i), `${spec.filename} uses non-standard slot ${i}`);
    }

    const expected = expectedBySlot.get(i);
    if (expected) {
      assert(rec[1] === expected.flags, `${spec.filename} slot ${i} flags mismatch`);
      assert(rec[2] === 0, `${spec.filename} slot ${i} byte[2] must be 0`);
      const expA = expected.a ?? [0, 0, 0, 0, 0];
      const expB = expected.b ?? [0, 0, 0, 0, 0];
      assert(a.every((v, idx) => v === expA[idx]), `${spec.filename} slot ${i} action A mismatch`);
      assert(b.every((v, idx) => v === expB[idx]), `${spec.filename} slot ${i} action B mismatch`);
      const name = (SLOT_NAMES[i] ?? `Slot${i}`).padEnd(13);
      console.log(`  Slot ${String(i).padStart(2)} (${name}) flags=0x${rec[1].toString(16).padStart(2, "0")} | A: ${formatAction(a, platform).padEnd(16)} | B: ${formatAction(b, platform)}`);
    } else {
      assert(!hasAction, `${spec.filename} unexpected action on slot ${i}`);
    }
  }
}

console.log("\nAll TourBox presets verified OK.");
