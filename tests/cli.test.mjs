// The command line checks settings before it starts a browser, so none is needed here.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

function cli(...args) {
  // A browser path that does not exist: anything that got as far as the browser would exit 3.
  const run = spawnSync(process.execPath, [path.join(ROOT, "cli/inkstill.mjs"), ...args], {
    encoding: "utf8", env: { ...process.env, CHROME_PATH: path.join(ROOT, "no-such-browser") },
  });
  return { code: run.status, out: run.stdout, err: run.stderr };
}
const fails = (args, pattern) => {
  const { code, out } = cli(...args, "--json");
  const result = JSON.parse(out);
  assert.equal(code, 2, result.error);
  assert.equal(result.ok, false);
  assert.match(`${result.error} ${result.hints.join(" ")}`, pattern);
};

test("an unknown setting gets a suggestion", () => fails(["render", "--blurr", "3"], /did you mean 'blur'/));
test("a number out of range is refused", () => fails(["still", "--blur", "99"], /outside/));
test("a bad colour is refused", () => fails(["still", "--highlight", "pink"], /hex/));
test("the headline must contain the word", () => fails(["render", "--word", "Hope", "--headline", "Nothing here"], /must contain/));
test("an unknown command is refused", () => fails(["dance"], /Unknown command/));

test("no browser gives exit code 3", () => {
  assert.equal(cli("still", "--word", "Hello").code, 3);
});

test("schema prints JSON and help works", () => {
  const { code, out } = cli("schema");
  assert.equal(code, 0);
  assert.ok(JSON.parse(out).settings.some((s) => s.key === "word"));
  assert.equal(cli("--help").code, 0);
});
