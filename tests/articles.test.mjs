import test from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./helpers.mjs";

const { ARTICLES, LANGUAGES } = loadScripts("articles.js");
const WITH_WORD = ["keyHeadlines", "keySentences"];
const MINIMUM = { keyHeadlines: 12, keySentences: 12, headlines: 12, sentences: 30, sections: 6, bylines: 5 };

test("every language has page text and every page text has a name", () => {
  assert.deepEqual(Object.keys(ARTICLES).sort(), Object.keys(LANGUAGES).sort());
});

for (const [code, text] of Object.entries(ARTICLES)) {
  test(`${code}: enough lines in every list`, () => {
    for (const [list, least] of Object.entries(MINIMUM)) {
      assert.ok(Array.isArray(text[list]), `${code}.${list} is missing`);
      assert.ok(text[list].length >= least, `${code}.${list} has ${text[list].length} lines, needs ${least}`);
      for (const line of text[list]) assert.ok(typeof line === "string" && line.trim(), `${code}.${list} has an empty line`);
    }
  });

  test(`${code}: {w} once in key lines and nowhere else`, () => {
    for (const list of Object.keys(MINIMUM)) {
      const expected = WITH_WORD.includes(list) ? 1 : 0;
      for (const line of text[list]) assert.equal(line.split("{w}").length - 1, expected, `${code}.${list}: ${line}`);
    }
  });
}
