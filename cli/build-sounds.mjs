#!/usr/bin/env node
// Rebuilds sound-data.js from the original CC0 recordings (see docs/SOUND_CREDITS.md).
//
// You only need this to change or add recordings. Download and unzip the three
// packs into one folder, then run:
//
//   node cli/build-sounds.mjs path/to/unzipped-packs
//
// Needs Node 22+ and ffmpeg (on PATH, or set FFMPEG=/path/to/ffmpeg).
// Each recording is decoded to mono, cut around the moment the page lands,
// faded, levelled, and stored as 16-bit PCM at 32 kHz. sounds.js decodes that
// itself, so every browser plays exactly the same samples.

import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 48000; // working rate
const STORE = 32000; // stored rate: keeps the 7-8 kHz brightness of the flicks
const FFMPEG = process.env.FFMPEG || "ffmpeg";

// Which recordings make each style. pre/post: seconds kept before and after the
// landing; fade: fade-out in milliseconds.
const kenney = (n) => `${n}.ogg`; // Kenney, "RPG Audio"
const star = (n) => `book_flip.${n}.ogg`; // StarNinjas, "10 Book Page Flips"
const volt = (n) => `BookFlip${n}.wav`; // Voltiment555, "Book Flip Sounds"
const STYLES = {
  flick: { pre: 0.05, post: 0.25, fade: 70, files: [kenney("bookFlip2"), kenney("bookFlip3"), star(1), star(2), star(3), star(9)] },
  page: { pre: 0.08, post: 0.42, fade: 100, files: [volt(1), volt(2), volt(4), volt(6), volt(8), volt(9), volt(10)] },
  turn: { pre: 0.2, post: 0.35, fade: 100, files: [star(4), star(5), star(6), star(7), star(8), star(10)] },
  rustle: { pre: 0.03, post: 0.5, fade: 120, files: [volt(5), volt(11), volt(12), volt(13)] },
  thud: { pre: 0.03, post: 0.3, fade: 80, files: [kenney("bookPlace1"), kenney("bookPlace2"), kenney("bookPlace3"), kenney("bookClose"), kenney("bookOpen")] },
};
const LABEL = (file) => (file.startsWith("book_flip") ? "starninjas-" : file.startsWith("BookFlip") ? "voltiment-" : "kenney-") + file.replace(/\.(ogg|wav)$/, "");

const folder = process.argv[2];
if (!folder) {
  console.error("Usage: node cli/build-sounds.mjs path/to/unzipped-packs");
  process.exit(2);
}

// Find every file by name anywhere under the folder.
const found = new Map();
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== "__MACOSX") walk(full); } else found.set(entry.name, full);
  }
})(folder);

const decode = (file) => {
  const bytes = execFileSync(FFMPEG, ["-v", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
};

// The landing: the loudest 6 ms stretch in the first two seconds.
function landing(x) {
  const frame = 288, end = Math.min(x.length, 2 * RATE);
  let best = 0, at = 0;
  for (let i = 0; i + frame <= end; i += 48) {
    let sum = 0;
    for (let k = 0; k < frame; k++) sum += x[i + k] ** 2;
    if (sum > best) { best = sum; at = i; }
  }
  return at + frame / 2;
}

function cut(x, mark, { pre, post, fade }) {
  const from = Math.max(0, mark - Math.round(pre * RATE)), to = Math.min(x.length, mark + Math.round(post * RATE));
  const y = x.slice(from, to);
  let mean = 0;
  for (const v of y) mean += v;
  mean /= y.length;
  for (let i = 0; i < y.length; i++) y[i] -= mean; // remove any DC offset
  const fadeIn = Math.round(0.004 * RATE), fadeOut = Math.round(fade / 1000 * RATE);
  for (let i = 0; i < fadeIn && i < y.length; i++) y[i] *= i / fadeIn; // 4 ms fade-in avoids a click
  for (let i = 0; i < fadeOut; i++) { const k = y.length - 1 - i; if (k >= 0) y[k] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fadeOut); }
  let peak = 0, sum = 0;
  for (const v of y) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  const gain = Math.min(0.85 / peak, 0.09 / Math.sqrt(sum / y.length)); // similar loudness, no clipping
  for (let i = 0; i < y.length; i++) y[i] *= gain;
  return { y, mark: mark - from };
}

// 48 kHz float to 32 kHz 16-bit, with ffmpeg's resampler.
const store = (y) => execFileSync(FFMPEG, ["-v", "error", "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-ar", String(STORE), "-f", "s16le", "-"],
  { input: Buffer.from(y.buffer), maxBuffer: 1 << 28 });

let js = "// Real paper recordings (CC0, see docs/SOUND_CREDITS.md), trimmed, mono, 16-bit PCM at 32 kHz, stored as base64.\n"
  + "// Made by cli/build-sounds.mjs; sounds.js decodes them without any browser audio decoder so results are identical everywhere.\n"
  + "// anchor = the sample where the page lands, which is lined up with the page change.\n"
  + "window.SOUND_DATA = {\n  rate: 32000,\n  styles: {\n";
for (const [style, spec] of Object.entries(STYLES)) {
  js += `    ${style}: [\n`;
  for (const file of spec.files) {
    if (!found.has(file)) { console.error(`Missing recording: ${file}. Unzip all three packs listed in docs/SOUND_CREDITS.md into ${folder}.`); process.exit(1); }
    const x = decode(found.get(file));
    const { y, mark } = cut(x, landing(x), spec);
    js += `      { anchor: ${Math.round(mark / RATE * STORE)}, pcm: "${store(y).toString("base64")}" }, // ${LABEL(file)}\n`;
  }
  js += "    ],\n";
}
js += "  },\n};\n";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "app", "sound-data.js");
writeFileSync(out, js);
console.log(`Wrote ${out} (${(js.length / 1024).toFixed(0)} KB)`);
