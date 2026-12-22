// SPDX-License-Identifier: Apache-2.0
// Generates verified TourBox Console `.tb` presets (Windows & macOS) for Synth Mux.
// Format: gzipped <TableTransfer> v1.8 XML with a 3350-byte configBytes table
// (22-byte header + 256 x 13-byte records). Left turn = up/previous, right = down/next.

import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const HEADER = Uint8Array.from([
  0x08, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

// All rotary slots in TourBox's 256-slot table keep the 0x08 rotation flag.
const ROTARY_SLOTS = new Set([4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 59]);

// Modifier bitmasks (verified against Warp Windows.tb & Warp macOS.tb).
const WIN = { NONE: 0x00, SHIFT: 0x02, ALT: 0x04, CTRL: 0x08 };
const MAC = { NONE: 0x00, CTRL: 0x01, SHIFT: 0x02, OPT: 0x04, CMD: 0x08 };

// Action constructors: [mod, kind, param, zero, code]
const key = (mod, ascii) => [mod, 0x00, 0x00, 0x00, ascii];
const special = (mod, code) => [mod, 0x01, 0x00, 0x00, code];
const wheel = (code) => [0x00, 0x02, 0x00, 0x00, code];

const SPECIAL = {
  UP: 1,
  DOWN: 2,
  LEFT: 3,
  RIGHT: 4,
  PAGE_UP: 5,
  PAGE_DOWN: 6,
  HOME: 7,
  END: 8,
};

const WHEEL = { UP: 4, DOWN: 5 };

// TourBox <shortCuts> XML code mapping for special keys.
const XML_SPECIAL = {
  [SPECIAL.UP]: 16777217,
  [SPECIAL.DOWN]: 16777218,
  [SPECIAL.LEFT]: 16777219,
  [SPECIAL.RIGHT]: 16777220,
  [SPECIAL.PAGE_UP]: 16777221,
  [SPECIAL.PAGE_DOWN]: 16777222,
  [SPECIAL.HOME]: 16777223,
  [SPECIAL.END]: 16777224,
};

export const PRESET_SPECS = {
  windows: {
    filename: "Synth Mux Windows.tb",
    presetName: "Synth Mux | Multi-Agent - Device Only",
    slots: [
      // Primary rotary controls (left = up/previous, right = down/next).
      { slot: 4, flags: 0x0a, a: special(WIN.ALT, SPECIAL.UP), b: special(WIN.ALT, SPECIAL.DOWN), descA: "Previous Agent", descB: "Next Agent" },
      { slot: 55, flags: 0x00, a: key(WIN.CTRL | WIN.SHIFT, 0x4b), descA: "Quick Picker" },
      { slot: 8, flags: 0x0a, a: special(WIN.CTRL, SPECIAL.PAGE_UP), b: special(WIN.CTRL, SPECIAL.PAGE_DOWN), descA: "Previous Tab", descB: "Next Tab" },
      { slot: 7, flags: 0x0a, a: special(WIN.CTRL | WIN.SHIFT, SPECIAL.PAGE_UP), b: special(WIN.CTRL | WIN.SHIFT, SPECIAL.PAGE_DOWN), descA: "Previous Space", descB: "Next Space" },
      { slot: 9, flags: 0x08, a: special(WIN.NONE, SPECIAL.UP), b: special(WIN.NONE, SPECIAL.DOWN), descA: "Up", descB: "Down" },
      { slot: 10, flags: 0x00, a: key(WIN.CTRL | WIN.SHIFT, 0x5a), descA: "Zoom Pane" },
      { slot: 15, flags: 0x08, a: wheel(WHEEL.UP), b: wheel(WHEEL.DOWN) },
      { slot: 56, flags: 0x00, a: special(WIN.NONE, SPECIAL.END), descA: "Jump to Bottom" },
      // Primary buttons.
      { slot: 0, flags: 0x00, a: key(WIN.NONE, 0x0d), descA: "Confirm" },
      { slot: 2, flags: 0x00, a: key(WIN.CTRL, 0x43), descA: "Interrupt" },
      { slot: 3, flags: 0x00, a: key(WIN.NONE, 0x1b), descA: "Cancel" },
      { slot: 42, flags: 0x00, a: key(WIN.NONE, 0x09), descA: "Tab" },
      { slot: 34, flags: 0x00, a: key(WIN.SHIFT, 0x09), descA: "Agent Mode" },
      { slot: 35, flags: 0x00, a: key(WIN.NONE, 0x20), descA: "Space" },
      // D-pad & Top + D-pad (pane navigation).
      { slot: 16, flags: 0x00, a: special(WIN.NONE, SPECIAL.UP), descA: "Up" },
      { slot: 17, flags: 0x00, a: special(WIN.NONE, SPECIAL.DOWN), descA: "Down" },
      { slot: 18, flags: 0x00, a: special(WIN.NONE, SPECIAL.LEFT), descA: "Left" },
      { slot: 19, flags: 0x00, a: special(WIN.NONE, SPECIAL.RIGHT), descA: "Right" },
      { slot: 43, flags: 0x00, a: key(WIN.ALT, 0x4b), descA: "Pane Up" },
      { slot: 44, flags: 0x00, a: key(WIN.ALT, 0x4a), descA: "Pane Down" },
      { slot: 45, flags: 0x00, a: key(WIN.ALT, 0x48), descA: "Pane Left" },
      { slot: 46, flags: 0x00, a: key(WIN.ALT, 0x4c), descA: "Pane Right" },
      // Side held combos (numbered answers 1-4 and Y/N without auto-Enter).
      { slot: 20, flags: 0x00, a: key(WIN.NONE, 0x31), descA: "1" },
      { slot: 23, flags: 0x00, a: key(WIN.NONE, 0x32), descA: "2" },
      { slot: 21, flags: 0x00, a: key(WIN.NONE, 0x33), descA: "3" },
      { slot: 22, flags: 0x00, a: key(WIN.NONE, 0x34), descA: "4" },
      { slot: 27, flags: 0x00, a: key(WIN.SHIFT, 0x59), descA: "Y" },
      { slot: 30, flags: 0x00, a: key(WIN.SHIFT, 0x4e), descA: "N" },
    ],
  },
  macos: {
    filename: "Synth Mux macOS.tb",
    presetName: "Synth Mux | Multi-Agent - Device Only (macOS)",
    slots: [
      { slot: 4, flags: 0x0a, a: key(MAC.CMD, 0x5b), b: key(MAC.CMD, 0x5d), descA: "Previous Agent", descB: "Next Agent" },
      { slot: 55, flags: 0x00, a: key(MAC.CMD, 0x50), descA: "Quick Picker" },
      { slot: 8, flags: 0x0a, a: key(MAC.CMD | MAC.SHIFT, 0x5b), b: key(MAC.CMD | MAC.SHIFT, 0x5d), descA: "Previous Tab", descB: "Next Tab" },
      { slot: 7, flags: 0x0a, a: key(MAC.CMD | MAC.OPT, 0x5b), b: key(MAC.CMD | MAC.OPT, 0x5d), descA: "Previous Space", descB: "Next Space" },
      { slot: 9, flags: 0x08, a: special(MAC.NONE, SPECIAL.UP), b: special(MAC.NONE, SPECIAL.DOWN), descA: "Up", descB: "Down" },
      { slot: 10, flags: 0x00, a: key(MAC.CMD | MAC.SHIFT, 0x0d), descA: "Zoom Pane" },
      { slot: 15, flags: 0x08, a: wheel(WHEEL.UP), b: wheel(WHEEL.DOWN) },
      { slot: 56, flags: 0x00, a: special(MAC.NONE, SPECIAL.END), descA: "Jump to Bottom" },
      { slot: 0, flags: 0x00, a: key(MAC.NONE, 0x0d), descA: "Confirm" },
      { slot: 2, flags: 0x00, a: key(MAC.CTRL, 0x43), descA: "Interrupt" },
      { slot: 3, flags: 0x00, a: key(MAC.NONE, 0x1b), descA: "Cancel" },
      { slot: 42, flags: 0x00, a: key(MAC.NONE, 0x09), descA: "Tab" },
      { slot: 34, flags: 0x00, a: key(MAC.SHIFT, 0x09), descA: "Agent Mode" },
      { slot: 35, flags: 0x00, a: key(MAC.NONE, 0x20), descA: "Space" },
      { slot: 16, flags: 0x00, a: special(MAC.NONE, SPECIAL.UP), descA: "Up" },
      { slot: 17, flags: 0x00, a: special(MAC.NONE, SPECIAL.DOWN), descA: "Down" },
      { slot: 18, flags: 0x00, a: special(MAC.NONE, SPECIAL.LEFT), descA: "Left" },
      { slot: 19, flags: 0x00, a: special(MAC.NONE, SPECIAL.RIGHT), descA: "Right" },
      { slot: 43, flags: 0x00, a: special(MAC.CMD | MAC.OPT, SPECIAL.UP), descA: "Pane Up" },
      { slot: 44, flags: 0x00, a: special(MAC.CMD | MAC.OPT, SPECIAL.DOWN), descA: "Pane Down" },
      { slot: 45, flags: 0x00, a: special(MAC.CMD | MAC.OPT, SPECIAL.LEFT), descA: "Pane Left" },
      { slot: 46, flags: 0x00, a: special(MAC.CMD | MAC.OPT, SPECIAL.RIGHT), descA: "Pane Right" },
      { slot: 20, flags: 0x00, a: key(MAC.NONE, 0x31), descA: "1" },
      { slot: 23, flags: 0x00, a: key(MAC.NONE, 0x32), descA: "2" },
      { slot: 21, flags: 0x00, a: key(MAC.NONE, 0x33), descA: "3" },
      { slot: 22, flags: 0x00, a: key(MAC.NONE, 0x34), descA: "4" },
      { slot: 27, flags: 0x00, a: key(MAC.SHIFT, 0x59), descA: "Y" },
      { slot: 30, flags: 0x00, a: key(MAC.SHIFT, 0x4e), descA: "N" },
    ],
  },
};

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function buildConfigBytes(slots) {
  const buf = Buffer.alloc(22 + 256 * 13);
  Buffer.from(HEADER).copy(buf, 0);
  for (let i = 0; i < 256; i++) {
    const off = 22 + i * 13;
    buf[off] = i;
    if (ROTARY_SLOTS.has(i)) buf[off + 1] = 0x08;
  }
  for (const entry of slots) {
    const off = 22 + entry.slot * 13;
    buf[off] = entry.slot;
    buf[off + 1] = entry.flags ?? (ROTARY_SLOTS.has(entry.slot) ? 0x08 : 0x00);
    buf[off + 2] = 0x00;
    if (entry.a) Buffer.from(entry.a).copy(buf, off + 3);
    if (entry.b) Buffer.from(entry.b).copy(buf, off + 8);
  }
  return buf.toString("base64");
}

function buildShortCutsXml(slots) {
  const seen = new Set();
  const entries = [];
  const add = (action, desc) => {
    if (!action || !desc) return;
    const [mod, kind, , , code] = action;
    if (kind === 2) return; // mouse wheel has no ShortDesc label
    const s = kind === 1 ? XML_SPECIAL[code] : code;
    const dedup = `${mod}:${s}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);
    entries.push(
      `    <ShortDesc>\n      <m>${mod}</m>\n      <s>${s}</s>\n      <d>${escapeXml(desc)}</d>\n    </ShortDesc>`
    );
  };
  for (const entry of slots) {
    add(entry.a, entry.descA);
    add(entry.b, entry.descB);
  }
  return entries.join("\n");
}

function buildPresetXml({ presetName, slots }) {
  const configBytes = buildConfigBytes(slots);
  const shortCuts = buildShortCutsXml(slots);
  return `<TableTransfer>
  <version>1.8</version>
  <configBytes>${configBytes}</configBytes>
  <shortCuts>
${shortCuts}
  </shortCuts>
  <macros/>
  <presetName>${escapeXml(presetName)}</presetName>
  <presetConf>
    <category>
      <TBCategory>
        <name>id821</name>
        <html>Rotating Section.html</html>
        <longDesc>NONE</longDesc>
        <items>
          <int>4</int>
          <int>55</int>
        </items>
        <foldItems>
          <int>5</int>
          <int>6</int>
          <int>7</int>
          <int>8</int>
        </foldItems>
        <fold>true</fold>
      </TBCategory>
      <TBCategory>
        <name></name>
        <shortDesc></shortDesc>
        <items>
          <int>9</int>
          <int>10</int>
        </items>
        <foldItems>
          <int>11</int>
          <int>12</int>
          <int>13</int>
          <int>14</int>
        </foldItems>
        <fold>true</fold>
      </TBCategory>
      <TBCategory>
        <name></name>
        <shortDesc></shortDesc>
        <items>
          <int>15</int>
          <int>56</int>
        </items>
        <foldItems/>
        <fold>true</fold>
      </TBCategory>
      <TBCategory>
        <name>id822</name>
        <html>Prime Four Section.html</html>
        <longDesc>NONE</longDesc>
        <items>
          <int>1</int>
          <int>2</int>
          <int>0</int>
          <int>3</int>
        </items>
        <foldItems>
          <int>33</int>
          <int>31</int>
          <int>24</int>
          <int>28</int>
          <int>32</int>
          <int>27</int>
          <int>30</int>
          <int>25</int>
          <int>29</int>
          <int>26</int>
        </foldItems>
        <fold>true</fold>
      </TBCategory>
      <TBCategory>
        <name>id823</name>
        <html>Kit Section.html</html>
        <longDesc>NONE</longDesc>
        <items>
          <int>42</int>
          <int>16</int>
          <int>17</int>
          <int>18</int>
          <int>19</int>
          <int>34</int>
          <int>35</int>
        </items>
        <foldItems>
          <int>43</int>
          <int>44</int>
          <int>45</int>
          <int>46</int>
          <int>20</int>
          <int>21</int>
          <int>22</int>
          <int>23</int>
          <int>36</int>
          <int>37</int>
          <int>57</int>
          <int>58</int>
        </foldItems>
        <fold>true</fold>
      </TBCategory>
      <TBCategory>
        <name>id3420</name>
        <html>Custom Section.html</html>
        <longDesc>NONE</longDesc>
        <items/>
        <foldItems/>
        <fold>false</fold>
      </TBCategory>
    </category>
  </presetConf>
</TableTransfer>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [platform, spec] of Object.entries(PRESET_SPECS)) {
    const xml = buildPresetXml(spec);
    const outPath = join(HERE, spec.filename);
    writeFileSync(outPath, gzipSync(Buffer.from(xml, "utf8")));
    console.log(`Generated ${platform}: ${outPath} (${xml.length} XML bytes)`);
  }
}
