# Contributing

Thank you for helping. Small fixes are as welcome as big ones. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Run it

Fork and clone, then double-click `index.html`. That is the whole setup. If you prefer a local server:

```sh
python3 -m http.server 8000     # then open http://localhost:8000
```

## Project rules

- No build step, no dependencies, no network requests.
- Everything must work from a double-clicked `index.html` (`file://`).
- The same settings always give the same pictures and sound. Use `MatchCut.random(seed)`, never `Math.random()` or the clock.
- New settings go in `settings-schema.js` with a plain description, so the command line and AI agents know them.
- Only add assets you have the right to share. Sounds must be CC0; fonts must be under the SIL OFL or similar. Record them in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Tests

Needs Node 22 or newer. No `npm install`.

```sh
npm test
```

The browser test renders a still and runs only if Chrome, Edge, Chromium or Brave is found. `INKSTILL_E2E=0` skips it; `INKSTILL_E2E=1` requires it.

## Fix a translation

This is the best first contribution. No coding needed beyond editing a text file, even on the GitHub website.

- **Page text** (what is printed on the newspaper pages): the block for your language in `articles.js`.
- **Interface** (buttons and labels): `i18n/ui.js`, one block per language. Keep the `{placeholders}` as they are; `npm test` checks every language has every key.

Rules for page text:

- Each line in `keyHeadlines` and `keySentences` contains `{w}` exactly once. No other line contains it.
- People type any word in any language, so `{w}` stands on its own: no article, case ending or particle attached. Put it after a colon or dash, or in quotation marks.
- Keep it invented and neutral. No real people, brands or news.
- Chinese, Japanese and Korean fonts hold only the characters the built-in text uses. If you add new characters, say so in your pull request so the font can be rebuilt.

## Add a language

1. In `articles.js`, copy a language block, rename it with its language code and translate every line. Keep at least 12 `keyHeadlines`, 12 `keySentences`, 12 `headlines`, 30 `sentences`, 6 `sections` and 5 `bylines`.
2. Add its own name (in its own script) to `LANGUAGES` at the bottom of `articles.js`, and to the list in `settings-schema.js`.
3. Copy the `en` block in `i18n/ui.js`, give it the new code and translate every value, including `"name"`. For a right-to-left language, also add its code to `RTL` in `index.html`.
4. A writing system that is not there yet also needs fonts in `fonts/` (with their licences) and an entry in `SCRIPTS` in `engine.js`.
5. Run `npm test` and check a still: `node cli/inkstill.mjs still --word Test --language xx --out xx.png`

## Add a sound

Use real recordings released under CC0.

1. Add the files to a style in `STYLES` in `tools/build-sounds.mjs`.
2. For a new style, also add its name to `LABELS` in `sounds.js`, to `SOUNDS` in `settings-schema.js` and to the interface strings.
3. Download and unzip the packs listed in [sounds/CREDITS.md](sounds/CREDITS.md), plus yours, into one folder. Then run (needs `ffmpeg`):

   ```sh
   node tools/build-sounds.mjs path/to/unzipped-packs
   ```

4. Add the source, author, link and licence to `sounds/CREDITS.md`, and run `npm test`.

## Pull requests

- One change per pull request.
- Say what changes and why. For anything visible, add a screenshot or still.
- Run `npm test`, and check the app from a double-clicked `index.html`.
- For a large change, open an issue first so we can agree on the direction.

By contributing you agree that your work is released under the [MIT licence](LICENSE).
