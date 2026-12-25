#!/usr/bin/env node
// Makes the "one word in focus" newspaper videos from the command line.
//
//   node cli/inkstill.mjs render --word Hello --out hello.mp4
//
// It opens app/render.html in a headless Chrome / Edge / Chromium / Brave and drives
// it over the DevTools protocol, so the video is made by exactly the same code
// as in the app. Needs Node 22 or newer; no npm packages.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NAME = "inkstill"; // the one place to rename the tool
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = createRequire(import.meta.url)(path.join(ROOT, "app", "settings-schema.js"));

class Failure extends Error {
  constructor(message, { code = 1, hints = [] } = {}) { super(message); this.code = code; this.hints = hints; }
}
const usage = (message, hints) => new Failure(message, { code: 2, hints });

// ---------- Command line ----------

const HELP = `${NAME}: make "one word in focus" newspaper videos without clicking through menus.

Usage
  ${NAME} render [options]     make an MP4 (default file: ${NAME}-<word>-<seed>.mp4)
  ${NAME} still  [options]     save the last frame as a PNG
  ${NAME} sound  [options]     save the soundtrack as a 48 kHz stereo WAV
  ${NAME} schema [--live]      print every setting as JSON (for AI agents)
  ${NAME} describe [--live]    print every setting as a readable table

Options
  --word TEXT          the word in focus            --headline TEXT   your own last headline (contains the word)
  --format WxH         e.g. 1920x1080, 1080x1920    --fps N           24, 25, 30, 50 or 60
  --quality NAME       standard | high | best       --language CODE   page text language (see: ${NAME} describe)
  --set key=value      any setting, repeatable      --settings FILE   a JSON file of settings
  --sound-file FILE    your own sound for every page change (sets sound=own)
  --out FILE           output path                  --json            machine-readable result on stdout
  --browser PATH       Chrome/Edge/Chromium/Brave   (or set CHROME_PATH)
  --live               (schema, describe) ask the page for the current sounds, languages, fonts, papers
  --<setting> VALUE    every setting also works as its own flag, e.g. --blur 25 --paper aged

Settings are checked before anything is rendered. Exit codes: 0 done, 1 failed, 2 bad usage or setting, 3 no browser.
Same settings (and seed) always give the same video. Full list: ${NAME} describe`;

// Flags that are not settings. Every other --flag is a setting (--word, --format, --blur ...).
const OPTIONS = new Set(["out", "json", "browser", "live", "settings", "sound-file", "set", "help"]);
const BOOLEAN_FLAGS = new Set(["json", "live", "help"]);

function parseArgs(argv) {
  const out = { command: null, flags: {}, sets: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      if (out.command) throw usage(`Unexpected argument '${arg}'.`, [`Options start with --. Try: ${NAME} --help`]);
      out.command = arg;
      continue;
    }
    let [name, value] = arg.slice(2).split(/=(.*)/s, 2);
    if (BOOLEAN_FLAGS.has(name)) { out.flags[name] = value === undefined ? true : value !== "false"; continue; }
    if (value === undefined) {
      value = argv[++i];
      if (value === undefined) throw usage(`--${name} needs a value.`);
    }
    if (name === "set") out.sets.push(value);
    else out.flags[name] = value;
  }
  return out;
}

// ---------- Checking settings ----------

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}
function closest(word, list) {
  const w = String(word).toLowerCase();
  return list
    .map((item) => [item, distance(w, String(item).toLowerCase())])
    .filter(([item, d]) => d <= Math.max(2, Math.floor(String(item).length / 3)) || String(item).toLowerCase().includes(w))
    .sort((a, b) => a[1] - b[1]).slice(0, 3).map(([item]) => item);
}

const HEX = /^#[0-9a-f]{6}$/i;
const isNumber = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v));

// Checks one value against its definition. Returns the cleaned value or throws.
function check(def, raw, live) {
  const { key } = def, bad = (why, hints) => usage(`Invalid value for '${key}': ${why}`, hints);
  switch (def.type) {
    case "number": {
      if (!isNumber(raw)) throw bad(`'${raw}' is not a number.`);
      const v = Number(raw);
      if (def.choices && !def.choices.includes(v)) throw bad(`${v} is not one of ${def.choices.join(", ")}.`, [`Use one of: ${def.choices.join(", ")}`]);
      if (def.integer && !Number.isInteger(v)) throw bad(`${v} must be a whole number.`);
      if (def.min !== undefined && (v < def.min || v > def.max)) throw bad(`${v} is outside ${def.min} to ${def.max}.`, [`Allowed range: ${def.min} to ${def.max}${def.unit ? ` (${def.unit})` : ""}. ${def.description}`]);
      return v;
    }
    case "boolean": {
      if (typeof raw === "boolean") return raw;
      if (/^(true|1|yes|on)$/i.test(raw)) return true;
      if (/^(false|0|no|off)$/i.test(raw)) return false;
      throw bad(`'${raw}' is not true or false.`);
    }
    case "color": {
      if (def.allowEmpty && raw === "") return "";
      if (!HEX.test(raw)) throw bad(`'${raw}' is not a #rrggbb hex colour.`, ["Example: #ff9fcb"]);
      return String(raw).toLowerCase();
    }
    case "enum": {
      if (def.live && !live) return raw; // checked again once the page has told us the real list
      if (def.values.includes(raw)) return raw;
      if (def.free === "color" && HEX.test(raw)) return String(raw).toLowerCase();
      const near = closest(raw, def.values);
      throw bad(`'${raw}' is not allowed.`, [near.length ? `Did you mean '${near[0]}'?` : "", `Allowed: ${def.values.join(", ")}${def.free ? " or a #rrggbb colour" : ""}`].filter(Boolean));
    }
    case "object": {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("expected an object of text lists. Give it in a --settings file.");
      return raw;
    }
    default: {
      const v = String(raw);
      if (def.max && v.length > def.max) throw bad(`longer than ${def.max} characters.`);
      return v;
    }
  }
}

// Checks every entry of { key: value }; width/height come from "format".
function validate(entries, defs, live) {
  const byKey = new Map(defs.settings.map((d) => [d.key, d]));
  const clean = {};
  for (const [key, raw] of Object.entries(entries)) {
    if (key === "format") {
      const m = /^(\d+)x(\d+)$/i.exec(String(raw));
      if (!m) throw usage(`Invalid value for 'format': '${raw}' is not WIDTHxHEIGHT.`, ["Example: 1920x1080", `Common sizes: ${defs.formats.map((f) => f.size).join(", ")}`]);
      clean.width = check(byKey.get("width"), m[1], live);
      clean.height = check(byKey.get("height"), m[2], live);
      continue;
    }
    const def = byKey.get(key);
    if (!def) {
      const near = closest(key, [...byKey.keys(), "format"]);
      throw usage(`Unknown setting '${key}'${near.length ? `, did you mean '${near[0]}'?` : "."}`, [`List every setting: ${NAME} describe`]);
    }
    clean[key] = check(def, raw, live);
  }
  if (clean.headline && clean.word !== undefined && !clean.headline.toLowerCase().includes(clean.word.toLowerCase())) {
    throw usage(`The headline '${clean.headline}' must contain the word '${clean.word}'.`);
  }
  return clean;
}

// Collects settings from file, flags and --set, later ones winning.
function gather({ flags, sets }) {
  const entries = {};
  if (flags.settings) {
    let file;
    try { file = JSON.parse(readFileSync(flags.settings, "utf8")); }
    catch (e) { throw usage(`Cannot read settings file '${flags.settings}': ${e.message}`); }
    Object.assign(entries, file);
  }
  for (const [name, value] of Object.entries(flags)) if (!OPTIONS.has(name)) entries[name] = value;
  for (const pair of sets) {
    const at = pair.indexOf("=");
    if (at < 1) throw usage(`--set needs key=value, got '${pair}'.`, ["Example: --set blur=25"]);
    entries[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return entries;
}

// ---------- Browser ----------

function findBrowser(given) {
  const want = given || process.env.CHROME_PATH;
  if (want) {
    if (existsSync(want)) return want;
    throw new Failure(`Browser not found at '${want}'.`, { code: 3 });
  }
  const env = process.env, list = [];
  if (process.platform === "darwin") {
    for (const app of ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser", "Google Chrome Canary"]) {
      list.push(`/Applications/${app}.app/Contents/MacOS/${app}`, path.join(env.HOME || "", `Applications/${app}.app/Contents/MacOS/${app}`));
    }
  } else if (process.platform === "win32") {
    for (const base of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean)) {
      list.push(path.join(base, "Google/Chrome/Application/chrome.exe"), path.join(base, "Microsoft/Edge/Application/msedge.exe"),
        path.join(base, "BraveSoftware/Brave-Browser/Application/brave.exe"), path.join(base, "Chromium/Application/chrome.exe"));
    }
  } else {
    for (const dir of (env.PATH || "").split(":")) {
      for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]) list.push(path.join(dir, bin));
    }
  }
  const found = list.find((p) => existsSync(p));
  if (!found) throw new Failure("No Chrome, Edge, Chromium or Brave found.", { code: 3, hints: ["Install one, or pass --browser PATH (or set CHROME_PATH)."] });
  return found;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Starts the browser on render.html with a throwaway profile; returns a small DevTools client.
async function openPage(browserPath) {
  const profile = mkdtempSync(path.join(tmpdir(), `${NAME}-`));
  const fixed = Number(process.env.INKSTILL_PORT || process.env.ONE_WORD_PORT) || 0; // 0 lets the system pick a free port (ONE_WORD_PORT is the old name)
  const child = spawn(browserPath, [
    "--headless=new", `--remote-debugging-port=${fixed}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--mute-audio",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    pathToFileURL(path.join(ROOT, "app", "render.html")).href,
  ], { stdio: "ignore" });
  let exited = false;
  child.on("exit", () => { exited = true; });
  // Waits for the browser to quit first, or it would write its profile files again after we delete them.
  const close = async () => {
    if (!exited) {
      child.kill();
      await new Promise((done) => { child.once("exit", done); setTimeout(done, 3000); });
    }
    // On Linux, Chrome's helper processes can still write for a moment after it quits.
    // Keep trying for a few seconds; a leftover folder in the temp directory must not fail a finished render.
    for (let attempt = 0; attempt < 30; attempt++) {
      try { rmSync(profile, { recursive: true, force: true }); return; } catch { await sleep(100); }
    }
  };
  const onSignal = () => close().finally(() => process.exit(130));
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    let port = fixed;
    for (let i = 0; i < 100 && !port; i++) {
      if (exited) throw new Failure("The browser quit right after starting.", { hints: ["Try another browser with --browser PATH."] });
      try { port = Number(readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(100); }
    }
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* not listening yet */ }
      if (!target) await sleep(100);
    }
    if (!target) throw new Failure("Could not connect to the browser.");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Failure("Could not connect to the browser.")); });
    let id = 0;
    const waiting = new Map(), problems = [];
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
      else if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    };
    ws.onclose = () => { for (const done of waiting.values()) done({ error: { message: "The browser closed unexpectedly." } }); };
    const send = (method, params = {}) => new Promise((done) => { waiting.set(++id, done); ws.send(JSON.stringify({ id, method, params })); });
    // Runs JavaScript in the page and returns its (JSON) result.
    const run = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Failure(r.error.message);
      const bad = r.result.exceptionDetails;
      if (bad) throw new Failure((bad.exception?.description || bad.text).split("\n")[0].replace(/^Error: /, ""));
      return r.result.result.value;
    };
    await send("Runtime.enable");
    for (let i = 0; i < 150; i++) {
      if (await run("typeof window.Inkstill === 'object'").catch(() => false)) return { run, close, problems };
      await sleep(100);
    }
    throw new Failure("render.html did not load.", { hints: problems.slice(0, 2) });
  } catch (e) { await close(); throw e; }
}

// Copies the file the page kept into a real file, in pieces so 4K videos fit.
async function fetchFile(page, size, file) {
  const STEP = 3 * 1024 * 1024; // a multiple of 3, so every piece is whole base64
  const parts = [];
  for (let at = 0; at < size; at += STEP) parts.push(Buffer.from(await page.run(`Inkstill.chunk(${at}, ${STEP})`), "base64"));
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  writeFileSync(file, Buffer.concat(parts));
}

// ---------- Commands ----------

// The static schema with the page's real sounds, languages, fonts, papers and defaults put in.
function mergeLive(live) {
  const lists = { sounds: live.sounds, languages: Object.keys(live.languages), fonts: ["mixed", ...live.fonts], papers: live.papers };
  const merged = structuredClone(schema);
  for (const def of merged.settings) {
    if (def.live) def.values = lists[def.live];
    if (def.key in live.defaults && def.key !== "text") def.default = live.defaults[def.key];
  }
  merged.languages = live.languages;
  merged.capabilities = { canEncodeVideo: live.canEncodeVideo, canEncodeAac: live.canEncodeAac };
  return merged;
}

async function withPage(flags, work) {
  const page = await openPage(findBrowser(flags.browser));
  try { return await work(page); } finally { await page.close(); }
}
const liveSchema = (flags) => withPage(flags, async (page) => mergeLive(await page.run("Inkstill.describe()")));

function table(defs) {
  const lines = [];
  for (const [group, title] of Object.entries(defs.groups)) {
    lines.push(`\n${title.toUpperCase()}`);
    for (const d of defs.settings.filter((s) => s.group === group)) {
      const range = d.choices ? `one of ${d.choices.join(", ")}` : d.min !== undefined ? `${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ""}`
        : d.values ? `${d.values.join(" | ")}${d.free ? " | #rrggbb" : ""}` : d.type === "color" ? "#rrggbb" : d.type;
      lines.push(`  ${d.key.padEnd(18)} default ${JSON.stringify(d.default)}  [${range}]`, `  ${"".padEnd(18)} ${d.description}`);
    }
  }
  lines.push("\nPICTURE SIZES (--format)", `  ${defs.formats.map((f) => `${f.size}${f.label ? ` ${f.label}` : ""}`).join(", ")}`);
  lines.push("\nLANGUAGES (--language)", `  ${Object.entries(defs.languages).map(([c, n]) => `${c} ${n}`).join(", ")}`);
  return lines.join("\n");
}

async function makeFile(command, { flags, sets }) {
  const started = performance.now(), timings = {};
  const entries = gather({ flags, sets });
  const sampleFile = flags["sound-file"];
  if (sampleFile) {
    if (!existsSync(sampleFile)) throw usage(`Sound file '${sampleFile}' does not exist.`);
    if (entries.sound === undefined) entries.sound = "own";
  }
  // quality and language are not engine settings, so they travel apart from the rest.
  const { quality: asked, language, ...rest } = entries, quality = asked ?? "high";
  const checkExtras = (defs, live) => validate({ quality, ...(language ? { language } : {}) }, defs, live);
  checkExtras(schema, false);
  let settings = validate(rest, schema, false);
  if (settings.sound === "own" && !sampleFile) throw usage("sound=own needs a file.", ["Pass --sound-file path/to/sound.wav"]);
  if (sampleFile && settings.sound !== "own") throw usage(`--sound-file only works with sound=own, but sound is '${settings.sound}'.`);

  const extension = { render: "mp4", still: "png", sound: "wav" }[command];
  const word = settings.word ?? schema.settings.find((s) => s.key === "word").default;
  const seed = settings.seed ?? 1;
  const out = path.resolve(flags.out || `${NAME}-${word.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${seed}.${extension}`);

  if (!flags.json) console.error(`${command}: starting a headless browser...`);
  return withPage(flags, async (page) => {
    timings.startMs = Math.round(performance.now() - started);
    const live = await page.run("Inkstill.describe()");
    // Now the real lists are known: check sounds, languages, fonts and papers.
    const real = mergeLive(live);
    settings = validate(rest, real, true);
    checkExtras(real, true);
    if (command === "render" && !live.canEncodeVideo) throw new Failure("This browser cannot encode video.", { hints: ["Use a recent Chrome, Edge or Brave."] });

    const job = { settings, language, quality };
    if (sampleFile) job.sound = readFileSync(sampleFile).toString("base64");
    const t = performance.now();
    const made = await page.run(`Inkstill.${command}(${JSON.stringify(job)})`);
    timings.renderMs = Math.round(performance.now() - t);
    const t2 = performance.now();
    await fetchFile(page, made.bytes, out);
    timings.transferMs = Math.round(performance.now() - t2);
    timings.totalMs = Math.round(performance.now() - started);

    const { text: _text, ...used } = { ...live.defaults, ...settings }; // the page text is too long to echo
    used.language = language || "en";
    used.quality = quality;
    const result = { ok: true, command, out, bytes: made.bytes, settings: used, timings };
    if (made.duration !== undefined) Object.assign(result, { duration: made.duration });
    if (made.frames) result.frames = made.frames;
    if (made.note) result.note = made.note;
    return result;
  });
}

// ---------- Main ----------

function report(result, json) {
  if (json) return console.log(JSON.stringify(result, null, 2));
  const mb = (result.bytes / 1e6).toFixed(2);
  const length = result.duration ? `, ${result.duration.toFixed(2)} s` : "";
  const frames = result.frames ? `, ${result.frames} frames` : "";
  console.log(`${result.out}  (${mb} MB${length}${frames}, ${(result.timings.totalMs / 1000).toFixed(1)} s)`);
  if (result.note) console.error(`Note: ${result.note}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const json = !!args.flags.json;
  if (!args.command || args.flags.help || args.command === "help") return console.log(HELP);
  switch (args.command) {
    case "schema": {
      const defs = args.flags.live ? await liveSchema(args.flags) : schema;
      return console.log(JSON.stringify(defs, null, 2));
    }
    case "describe": {
      const defs = args.flags.live ? await liveSchema(args.flags) : schema;
      return console.log(json ? JSON.stringify(defs, null, 2) : table(defs));
    }
    case "render": case "still": case "sound": {
      return report(await makeFile(args.command, args), json);
    }
    default:
      throw usage(`Unknown command '${args.command}'.`, [`Commands: render, still, sound, schema, describe. Try: ${NAME} --help`]);
  }
}

main().catch((e) => {
  const failure = e instanceof Failure ? e : new Failure(e?.message || String(e));
  if (process.argv.includes("--json")) console.log(JSON.stringify({ ok: false, error: failure.message, hints: failure.hints, exitCode: failure.code }, null, 2));
  else console.error(`Error: ${failure.message}${failure.hints.map((h) => `\n  ${h}`).join("")}`);
  process.exit(failure.code);
});
