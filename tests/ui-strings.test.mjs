// Every interface language has every English key, with the same {placeholders}.
import test from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./helpers.mjs";

const { UI_STRINGS, ARTICLES } = loadScripts("i18n/ui.js", "articles.js");
const placeholders = (text) => (text.match(/\{\w+\}/g) || []).sort().join(" ");

test("the interface has the same languages as the page text", () => {
  assert.deepEqual(Object.keys(UI_STRINGS).sort(), Object.keys(ARTICLES).sort());
});

for (const [code, strings] of Object.entries(UI_STRINGS)) {
  test(`interface strings: ${code}`, () => {
    for (const [key, english] of Object.entries(UI_STRINGS.en)) {
      assert.equal(typeof strings[key], "string", `${code} is missing "${key}"`);
      assert.ok(strings[key].trim(), `${code} has an empty "${key}"`);
      assert.equal(placeholders(strings[key]), placeholders(english), `${code} "${key}" changes the {placeholders}`);
    }
    for (const key of Object.keys(strings)) assert.ok(key in UI_STRINGS.en, `${code} has an unknown key "${key}"`);
  });
}
