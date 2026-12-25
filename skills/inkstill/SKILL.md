---
name: inkstill
description: Make newspaper "one word in focus" match-cut videos (MP4), stills (PNG) or paper sounds (WAV) with the Inkstill command line. Use when someone asks for a match-cut, newspaper, highlighted-word or word-in-focus video or title card, for TikTok, Reels, Shorts or YouTube, in any of 25 page-text languages.
---

# Inkstill

Newspaper pages flick past while one highlighted word stays still. Everything
renders on this computer; nothing is uploaded.

## Install

Needs Node 22+ and Chrome, Edge, Chromium or Brave. No `npm install`.

```sh
git clone --depth 1 https://github.com/paligeri/inkstill.git
cd inkstill
node cli/inkstill.mjs --help
```

If you are already inside the Inkstill repository, skip this. Run the commands
below from its folder.

To add or update this skill itself: `npx skills add paligeri/inkstill`.

## Workflow

1. Read the settings: `node cli/inkstill.mjs schema --live` (JSON) or
   `node cli/inkstill.mjs describe` (table). Do not guess setting names.
2. Preview with a still (fast): `node cli/inkstill.mjs still --word Hope --out hope.png`
3. Look at the PNG and adjust.
4. Render: `node cli/inkstill.mjs render --word Hope --out hope.mp4 --json`

## Commands

```sh
# Vertical video for phones (the default size is 1080x1920)
node cli/inkstill.mjs render --word Now --fps 60 --quality high --out now.mp4

# Wide, aged paper, pink highlighter
node cli/inkstill.mjs render --word Archive --format 1920x1080 --paper aged --highlight "#ff9fcb" --out archive.mp4

# Page text in another language
node cli/inkstill.mjs render --word Szabadság --language hu --out szabadsag.mp4

# Your own last headline (it must contain the word)
node cli/inkstill.mjs render --word Hope --headline "Against all odds, a new Hope" --out hope.mp4

# Any setting; repeat --set as needed
node cli/inkstill.mjs render --word Calm --set pagesPerSecond=3 --set blur=8 --set sound=page --out calm.mp4

# Soundtrack only
node cli/inkstill.mjs sound --sound rustle --out paper.wav
```

`--settings file.json` takes a JSON object of settings. It is the only way to
pass custom page text:

```json
{ "word": "Sziget", "paper": "kraft", "format": "1920x1080",
  "text": { "language": "en",
    "keyHeadlines": ["A summer of {w}"], "keySentences": ["Everyone walked to {w}."],
    "headlines": ["News"], "sentences": ["One sentence."], "sections": ["Local"], "bylines": ["Staff"] } }
```

## Reading the result

- `--json` prints `ok`, `out`, `bytes`, `duration`, `frames`, the settings used
  and `timings`. Errors print `{ "ok": false, "error", "hints", "exitCode" }`.
- Exit codes: 0 done, 1 failed, 2 bad option or setting (nothing rendered),
  3 no browser (pass `--browser PATH` or set `CHROME_PATH`).
- A `note` about sound means this browser cannot encode AAC: the MP4 is silent.
  Make the sound with `sound` and join them with a video tool.

## Good to know

- Same settings and `seed` give the same video. Try `--seed 2` for other pages.
- Length is `cuts / pagesPerSecond + hold` seconds.
- Fast flicker can affect people with photosensitive epilepsy. The default is
  10 pages a second; tell the user, and lower `pagesPerSecond` if asked.
- Videos belong to the person who made them.
