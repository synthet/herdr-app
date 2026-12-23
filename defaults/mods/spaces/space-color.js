// Synth Mux: a space's color comes from its name, so it is the same on every computer. The copies of this file in sheet-side,
// spaces and picker are identical, because a mod can import only its own files. scripts/space-color.test.ts checks that.

import { setShared, shared } from "herdr";

const K = [];
for (let n = 2; K.length < 64; n++) {
  let prime = true;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) prime = false;
  if (prime) K.push(n);
}
const fraction = (x) => Math.floor((x - Math.floor(x)) * 2 ** 32) | 0;
const START = K.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
const ROUND = K.map((p) => fraction(Math.cbrt(p)));

/** SHA-256 of a text as UTF-8, as 32 numbers from 0 to 255. */
export function sha256(text) {
  const bytes = [];
  for (const part of encodeURIComponent(text.replace(/\p{Cs}/gu, "?")).match(/%..|[^%]/g) ?? [])
    bytes.push(part.length === 3 ? parseInt(part.slice(1), 16) : part.charCodeAt(0));
  const bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let shift = 56; shift >= 0; shift -= 8) bytes.push(Math.floor(bits / 2 ** shift) % 256);
  const hash = [...START];
  const turn = (x, n) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < bytes.length; at += 64) {
    const w = [];
    for (let i = 0; i < 64; i++) {
      if (i < 16) {
        w[i] = (bytes[at + i * 4] << 24) | (bytes[at + i * 4 + 1] << 16) | (bytes[at + i * 4 + 2] << 8) | bytes[at + i * 4 + 3];
        continue;
      }
      const s0 = turn(w[i - 15], 7) ^ turn(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = turn(w[i - 2], 17) ^ turn(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + w[i]) | 0;
      const t2 = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [a, b, c, d, e, f, g, h] = [(t1 + t2) | 0, a, b, c, (d + t1) | 0, e, f, g];
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => { hash[i] = (hash[i] + value) | 0; });
  }
  return hash.flatMap((value) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 255));
}

/** The color of a name. names.py of the session-names skill has the same formula: change both, or neither. */
export function nameColor(name) {
  const digest = sha256(`173 ${name.toLowerCase()}`);
  const hue = ((((digest[0] * 256 + digest[1]) * 256 + digest[2]) * 256 + digest[3]) % 360) * Math.PI / 180;
  const light = [0.58, 0.7][digest[4] % 2]; // both can be told from a white and from a dark background
  const chroma = [0.08, 0.15][digest[5] % 2];
  const a = chroma * Math.cos(hue), b = chroma * Math.sin(hue); // Oklab, where equal steps look equally large
  const [l, m, s] = [[0.3963377774, 0.2158037573], [-0.1055613458, -0.0638541728], [-0.0894841775, -1.2914855480]]
    .map(([p, q]) => (light + p * a + q * b) ** 3);
  return "#" + [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((x) => Math.min(1, Math.max(0, x)))
    .map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))
    .map((x) => Math.round(255 * x).toString(16).padStart(2, "0")).join("");
}

/** Gives new and renamed spaces the color of their name, in `colors`. A color picked by hand stays. True when one changed. */
export function colorByName(spaces, colors) {
  const known = shared("space.color_names") ?? {}; // the name each space had when it was last seen
  const names = Object.fromEntries(Object.entries(known).filter(([id]) => colors[id]));
  let changed = false;
  let renamed = Object.keys(names).length !== Object.keys(known).length;
  for (const { id, name } of spaces) {
    if (!name || name === "~" || (names[id] === name && colors[id])) continue;
    if (!colors[id] || (names[id] && colors[id] === nameColor(names[id]))) {
      changed ||= colors[id] !== nameColor(name);
      colors[id] = nameColor(name);
    }
    names[id] = name;
    renamed = true;
  }
  if (renamed) setShared("space.color_names", names);
  return changed;
}
