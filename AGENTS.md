# Inkstill for AI agents

Two parts: [making videos](#using-the-video-maker) with the command line, and
[working on the code](#working-on-the-code).

## Using the video maker

This project makes the newspaper "one word in focus" match-cut video: pages
flick past while one highlighted word stays put. You do not need the web page.
The command `node cli/inkstill.mjs` makes the same MP4, PNG or WAV files from
the terminal. (After `npm link` in this folder it is also available as `inkstill`.)

Needs Node 22 or newer and an installed Chrome, Edge, Chromium or Brave
(use `--browser PATH` or `CHROME_PATH` if it is not found). Firefox cannot be
used: it cannot encode AAC sound. No npm install is needed.

### 1. Discover the settings

```sh
node cli/inkstill.mjs schema --live      # JSON: every setting, type, range, default, effect
node cli/inkstill.mjs describe           # the same as a readable table
```

Read the schema before choosing values. Each entry has `key`, `group`, `type`,
`default`, `min`/`max`/`step` or `values`, a `unit` and a one-sentence
`description` of what changes in the picture or sound. `--live` asks a real
page for the current sounds, languages, fonts and papers, so use it when
choosing those; without it the list is the built-in one and may be older.
The schema also lists picture sizes (`formats`) and `fps` choices.

### 2. Make something

```sh
node cli/inkstill.mjs render --word Hello --out hello.mp4     # MP4 with sound
node cli/inkstill.mjs still  --word Hello --out hello.png     # PNG of the last frame (cheap preview)
node cli/inkstill.mjs sound  --sound rustle --out paper.wav   # soundtrack only
```

Choosing settings, in any mix (later ones win: settings file, then flags, then `--set`):

- `--word`, `--headline`, `--format 1920x1080`, `--fps 60`, `--quality high`, `--language hu`
- `--set key=value`, repeatable, for any setting, or `--key value` (`--blur 25`)
- `--settings file.json`, a JSON object of settings (the only way to pass custom page `text`)
- `--browser PATH` picks the browser; `--help` lists every option
- `--sound-file my.wav` plays your own sound at every page change (implies `sound=own`)
- `--json` prints one JSON object: `ok`, `out`, `bytes`, `duration`, `frames`,
  every setting used, and `timings` in milliseconds. Errors come as
  `{ ok: false, error, hints, exitCode }`.

Exit codes: 0 done, 1 failed, 2 bad option or setting (nothing was rendered), 3 no browser.

Mistakes are caught first, with a suggestion: `unknown setting 'blurr', did you
mean 'blur'?`, `'blur': 99 is outside 0 to 40`. Fix the value and run again.

Tip: check the look with `still` (about a second) before spending 10 to 60
seconds on `render`. A still is the final page, which is also what the video
ends on.

### 3. Recipes

Aged paper with a pink highlighter:

```sh
node cli/inkstill.mjs render --word Archive --paper aged --highlight "#ff9fcb" --folds 2 --out archive.mp4
```

Hungarian page text (codes come from `describe --live`):

```sh
node cli/inkstill.mjs render --word Szabadság --language hu --out szabadsag.mp4
```

Vertical 9:16 for TikTok at 60 fps:

```sh
node cli/inkstill.mjs render --word Now --format 1080x1920 --fps 60 --quality high --out tiktok.mp4
```

Your own headline on the last page (it must contain the word):

```sh
node cli/inkstill.mjs render --word Hope --headline "Against all odds, a new Hope" --out hope.mp4
```

Fast, dramatic, very blurry, speeding up:

```sh
node cli/inkstill.mjs render --word Breaking --pagesPerSecond 20 --rhythm faster --blur 30 --sound turn --out breaking.mp4
```

Custom page text and many options from a file:

```json
{ "word": "Sziget", "paper": "kraft", "blur": 8, "format": "1920x1080",
  "text": { "language": "hu",
    "keyHeadlines": ["A {w} nyara"], "keySentences": ["Mindenki a {w} felé indult."],
    "headlines": ["Hírek"], "sentences": ["Egy mondat."], "sections": ["Hazai"], "bylines": ["Szerző"] } }
```

```sh
node cli/inkstill.mjs render --settings sziget.json --out sziget.mp4
```

### 4. Good to know

- Same settings give the same pictures and sound. `seed` picks a different
  set of pages: try `--seed 2`, `--seed 3` for alternatives. The MP4 bytes can
  differ slightly between runs because the video encoder is not bit-exact, but
  the picture does not (the PNG from `still` is byte-identical).
- `wordSize` is relative to a 1080-pixel picture and scales with the resolution.
- `focusX` / `focusY` are 0.1 to 0.9 from the left / top. Keep the word away
  from the edges if it is large.
- Longer video: raise `cuts`, lower `pagesPerSecond`, raise `hold`. Length is
  `cuts / pagesPerSecond + hold` seconds.
- Without a graphics card (servers, containers, CI) Chrome draws in software: the result looks the same but takes a few seconds per frame, so start with a small `--format` and few `--cuts`.
- 4K at 30 fps takes about 15 seconds and makes a file of about 30 MB (best quality).
- `--language` sets the page text only, and defaults to `en` on the command
  line. The web app follows the browser's language instead, both for its
  interface (`?ui=hu` to override) and for the page text.
- Everything runs locally in a headless browser started with a throwaway
  profile that is deleted afterwards. Nothing is uploaded.
- If the browser cannot encode AAC, the MP4 is silent and the CLI says so;
  use `sound` to get the WAV and mux it with ffmpeg.

## Working on the code

| Path | What it is |
|---|---|
| `index.html` | the app (opens the files in `app/`) |
| `app/engine.js` | layout and WebGL rendering (`window.MatchCut`) |
| `app/articles.js` | page text (`window.ARTICLES`, `window.LANGUAGES`) |
| `app/i18n/ui.js` | the interface in every language |
| `app/sounds.js`, `app/sound-data.js` | paper sounds (`window.PaperSounds`) |
| `app/export.js` | MP4, PNG, WAV (`window.VideoExport`) |
| `app/settings-schema.js` | every setting, for the browser and Node |
| `app/fonts/`, `app/style/` | embedded fonts with their licences; interface colours and icons |
| `app/render.html`, `cli/inkstill.mjs` | the command line |
| `cli/build-sounds.mjs` | rebuilds `app/sound-data.js` |
| `tests/` | `node:test` tests |
| `skills/inkstill/SKILL.md` | the agent skill |
| `docs/` | demo, images, changelog, licences and credits |
| `.github/` | contributing guide, issue forms, CI and live-page jobs |

Rules:

- **No build step and no dependencies.** Plain scripts, no modules in the
  browser files, no packages in `package.json`.
- **Must work from `file://`.** Double-clicking `index.html` has to work, so no
  `fetch` of local files, no ES modules in the page, no CDN links.
- **No network.** Nothing is uploaded or downloaded at run time.
- **Deterministic.** The picture and sound depend only on settings and time.
  Use `MatchCut.random(seed)`, never `Math.random()` or the clock.
- A new setting goes in `app/settings-schema.js` with a plain description, and its
  default must match the engine's.

Run the tests (no `npm install` needed):

```sh
npm test                  # browser tests run too if Chrome is found
INKSTILL_E2E=0 npm test   # skip the browser tests
```

Check a visual change with `node cli/inkstill.mjs still --word Hello --out /tmp/a.png`.
More in [CONTRIBUTING.md](.github/CONTRIBUTING.md).
