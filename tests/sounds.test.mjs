import test from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./helpers.mjs";

const { PaperSounds } = loadScripts("settings-schema.js", "articles.js", "engine.js", "sound-data.js", "sounds.js");
const duration = 1.5;
const cuts = [0, 0.1, 0.2, 0.3, 0.6];
const sample = { rate: 44100, channels: [Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 5))] };
const styles = [...Object.keys(PaperSounds.STYLES), "own"];
const make = (sound, seed = 1) => PaperSounds.make(cuts, duration, { sound, seed, volume: 1, sample });
const bytes = (channel) => Buffer.from(channel.buffer, channel.byteOffset, channel.byteLength);

test("there are five recorded styles", () => {
  assert.equal(Object.keys(PaperSounds.STYLES).length, 5);
});

for (const sound of styles) {
  test(`${sound}: right length, sane peak, same every time`, () => {
    const out = make(sound);
    assert.equal(out.length, 2);
    let peak = 0;
    for (const channel of out) {
      assert.equal(channel.length, Math.ceil(duration * PaperSounds.RATE));
      for (const v of channel) {
        assert.ok(Number.isFinite(v), "not a finite number");
        peak = Math.max(peak, Math.abs(v));
      }
    }
    assert.ok(peak > 0.01 && peak <= 0.9 + 1e-6, `peak ${peak}`);
    const again = make(sound);
    assert.ok(out.every((channel, i) => bytes(channel).equals(bytes(again[i]))), "differs between runs");
  });
}

test("off, silent and missing sounds give nothing", () => {
  assert.equal(make("off"), null);
  assert.equal(PaperSounds.make(cuts, duration, { sound: "flick", volume: 0 }), null);
  assert.equal(PaperSounds.make(cuts, duration, { sound: "own" }), null);
});
