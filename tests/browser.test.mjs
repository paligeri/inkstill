// End to end: a real headless browser draws a still. Runs when Chrome (or Edge,
// Chromium, Brave) is found. INKSTILL_E2E=0 skips it, INKSTILL_E2E=1 insists.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import path from "node:path";
import { ROOT, findBrowser } from "./helpers.mjs";

const browser = findBrowser();
const wanted = process.env.INKSTILL_E2E;
const skip = wanted === "0" ? "INKSTILL_E2E=0" : wanted !== "1" && !browser ? "no Chrome-like browser found" : false;

test("renders a still PNG of the asked size", { skip, timeout: 120_000 }, () => {
  const folder = mkdtempSync(path.join(tmpdir(), "inkstill-test-"));
  try {
    const out = path.join(folder, "a.png");
    const args = [path.join(ROOT, "cli/inkstill.mjs"), "still", "--word", "Hello", "--format", "360x640", "--out", out, "--json"];
    if (browser) args.push("--browser", browser);
    const run = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 110_000 });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const png = readFileSync(out);
    assert.equal(png.toString("latin1", 1, 4), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [360, 640]);
    // A page, not a blank frame: machines without a GPU once rendered black here.
    assert.ok(averageBrightness(png) > 60, "the picture is (almost) black");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

// Mean brightness (0 to 255) of an 8-bit RGB or RGBA PNG, decoded with zlib alone.
function averageBrightness(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), channels = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at), type = png.toString("latin1", at + 4, at + 8);
    if (type === "IDAT") parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * channels;
  let previous = new Uint8Array(stride), sum = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), line = new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0, b = previous[i], c = i >= channels ? previous[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      line[i] = (row[i] + guess) & 255;
      if (i % channels < 3) sum += line[i];
    }
    previous = line;
  }
  return sum / (width * height * 3);
}
