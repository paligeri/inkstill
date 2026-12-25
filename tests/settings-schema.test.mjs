import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { ROOT, loadScripts } from "./helpers.mjs";

const schema = createRequire(import.meta.url)(path.join(ROOT, "app", "settings-schema.js"));
const byKey = Object.fromEntries(schema.settings.map((s) => [s.key, s]));

test("keys are unique and every setting is described", () => {
  assert.equal(Object.keys(byKey).length, schema.settings.length);
  for (const s of schema.settings) {
    assert.ok(s.key && s.type && s.description, `${s.key} is incomplete`);
    assert.ok(s.group in schema.groups, `${s.key}: unknown group ${s.group}`);
  }
});

test("defaults are inside their ranges and lists", () => {
  for (const s of schema.settings) {
    if (s.type === "number") {
      assert.equal(typeof s.default, "number", s.key);
      if (s.min !== undefined) assert.ok(s.default >= s.min && s.default <= s.max, `${s.key}: ${s.default} not in ${s.min}..${s.max}`);
      if (s.choices) assert.ok(s.choices.includes(s.default), s.key);
    } else if (s.type === "enum") {
      assert.ok(s.values.includes(s.default), `${s.key}: '${s.default}' is not one of its values`);
    } else if (s.type === "color") {
      assert.ok((s.allowEmpty && s.default === "") || /^#[0-9a-f]{6}$/i.test(s.default), s.key);
    } else if (s.type === "boolean") {
      assert.equal(typeof s.default, "boolean", s.key);
    } else if (s.type === "string") {
      assert.ok(s.default.length <= (s.max ?? Infinity), s.key);
    }
  }
});

test("picture sizes and frame rates fit the settings", () => {
  for (const f of schema.formats) {
    assert.equal(f.size, `${f.width}x${f.height}`);
    for (const side of ["width", "height"]) assert.ok(f[side] >= byKey[side].min && f[side] <= byKey[side].max, f.size);
  }
  assert.ok(schema.fps.includes(byKey.fps.default));
});

test("languages match the page text", () => {
  const { LANGUAGES } = loadScripts("articles.js");
  assert.deepEqual(Object.keys(schema.languages).sort(), Object.keys(LANGUAGES).sort());
});

test("defaults match the engine", () => {
  const { MatchCut } = loadScripts("settings-schema.js", "articles.js", "engine.js");
  for (const [key, value] of Object.entries(MatchCut.DEFAULTS)) {
    if (key !== "text" && byKey[key]) assert.equal(byKey[key].default, value, key);
  }
});
