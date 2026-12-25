<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/wordmark-on-dark.svg">
    <img src="docs/images/wordmark-on-light.svg" alt="Inkstill" height="72">
  </picture>
</p>

<p align="center"><strong>Newspaper match-cut videos with one word held still, made in your browser.</strong></p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-blue"></a>
  <a href="https://github.com/paligeri/inkstill/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/paligeri/inkstill/ci.yml?branch=main&label=CI"></a>
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-brightgreen">
</p>

<p align="center"><img src="docs/demo.gif" alt="Four Inkstill videos: English, Japanese, Hungarian and Arabic pages flick past while one highlighted word stays in place" width="300"></p>

Newspaper pages flick past. One highlighted word stays perfectly still. Then the camera settles on the last page. Type a word, pick a look, export an MP4. Nothing is uploaded.

> **Photosensitivity warning:** the default video changes the whole picture 10 times a second. Flashing images can trigger seizures in people with photosensitive epilepsy. Lower **pages per second** (under 3 is the safest) if that is a concern, and warn viewers when you post.

## Quick start

1. Download this repository (**Code > Download ZIP**) or `git clone https://github.com/paligeri/inkstill.git`.
2. Double-click `index.html`.
3. Type your word and press **Export MP4**.

No install, no build step, no server. It works offline. Or use the hosted page: <https://paligeri.github.io/inkstill/>

## What you can change

| Section | Settings |
|---|---|
| **Word** | the word, your own last headline, size, position |
| **Motion** | pages per second, number of pages, rhythm (steady, faster, slower), hold on the last page, camera push |
| **Highlighter** | any colour, strength, marker / box / underline |
| **Paper** | 8 papers (newsprint, white, aged, salmon, recycled, kraft, blueprint, dark), your own paper and ink colour, folds |
| **Lens** | blur away from the word, colour fringing, dark corners, film grain |
| **Page text and layout** | 25 languages or your own text, fonts, column width, gaps, line spacing, headline size, justification, tilt |
| **Picture** | 14 sizes from 720p to 4K (9:16, 4:5, 3:4, 1:1, 4:3, 16:9, 21:9); 24, 25, 30, 50 or 60 fps |
| **Sound** | 5 real paper recordings, your own sound file, or off |
| **Export** | MP4 (H.264 + AAC) at three quality levels, the last frame as PNG, the soundtrack as WAV |

- Settings are remembered in your browser.
- Settings also work in the address, for example `index.html?word=Hello&blur=0&format=1920x1080&highlight=%23ff00aa`.
- The same settings always make the same video. Press **New pages** (or change `seed`) for a different set.

## Languages

The interface and the page text both come in 25 languages:

English, Magyar, Deutsch, Français, Español, Italiano, Português, Nederlands, Svenska, Polski, Čeština, Română, Türkçe, Bahasa Indonesia, Tiếng Việt, Ελληνικά, Русский, Українська, Български, العربية, עברית, हिन्दी, 中文（简体）, 日本語, 한국어

- **Interface:** follows your browser's language. Change it with the picker in the header, or add `?ui=hu` to the address.
- **Page text:** also follows your browser's language until you choose another.
- Arabic and Hebrew are set right to left. Chinese, Japanese and Korean break lines between characters.
- The built-in Chinese, Japanese and Korean fonts hold only the characters the built-in text uses. Other characters in your word use your computer's fonts.

The page text is invented local news written for this project. No real articles are used. Most translations were machine-written, so [corrections from native speakers](.github/CONTRIBUTING.md#fix-a-translation) are very welcome.

## Command line

For scripts and AI agents. Needs Node 22 or newer and Chrome, Edge, Chromium or Brave. No `npm install`.

```sh
node cli/inkstill.mjs render --word Hello --format 1920x1080 --fps 60 --out hello.mp4
node cli/inkstill.mjs still  --word Hello --paper aged --highlight "#ff9fcb" --out hello.png
node cli/inkstill.mjs sound  --sound rustle --out paper.wav
node cli/inkstill.mjs describe          # every setting, its range and what it does
node cli/inkstill.mjs schema --live     # the same as JSON
```

| Command | Makes |
|---|---|
| `render` | an MP4 with sound |
| `still` | a PNG of the last frame (a quick preview) |
| `sound` | the soundtrack as a 48 kHz WAV |
| `schema`, `describe` | the list of settings, as JSON or a table. `--live` asks a real page for the current lists |

| Option | Meaning |
|---|---|
| `--word`, `--headline` | the word, and your own last headline (it must contain the word) |
| `--format WxH`, `--fps N` | picture size and frame rate |
| `--quality standard\|high\|best` | encoder bit rate |
| `--language CODE` | language of the page text (default `en`) |
| `--set key=value`, `--<setting> value` | any setting, for example `--blur 25` |
| `--settings file.json` | a JSON file of settings, including your own page text |
| `--sound-file FILE` | your own sound at every page change |
| `--out FILE`, `--json` | output path, and a machine-readable result |
| `--browser PATH` | which browser to use (or set `CHROME_PATH`) |

Settings are checked before anything renders (`Unknown setting 'blurr', did you mean 'blur'?`). Exit codes: 0 done, 1 failed, 2 bad option or setting, 3 no browser. Run `npm link` in this folder to get a plain `inkstill` command.

## AI agents

Ask your agent for a video in plain words. Add the skill:

```sh
npx skills add paligeri/inkstill
```

Then say, for example, "Make a 9:16 Inkstill video with the word Hope."

- [skills/inkstill/SKILL.md](skills/inkstill/SKILL.md) teaches Claude Code, Codex and other agents to use the tool.
- [AGENTS.md](AGENTS.md) is for agents working inside this repository.

## Use it in your own page

```html
<link rel="stylesheet" href="app/fonts/fonts.css">
<script src="app/articles.js"></script>
<script src="app/engine.js"></script>
<canvas id="film"></canvas>
<script>
  const film = MatchCut.createAnimation(document.getElementById("film"), { word: "Hello", seed: 1 });
  film.prepare().then(() => film.drawAt(film.duration)); // draw any moment: drawAt(seconds)
</script>
```

`drawAt(seconds)` depends only on the settings, never on a clock, so frame-by-frame renderers get the same picture every time. For sound and MP4 export, also load `app/sound-data.js`, `app/sounds.js` and `app/export.js`, then call `VideoExport.make({ settings: { ...MatchCut.DEFAULTS, word: "Hello" } })`.

## How it works

1. **Layout** (plain JavaScript): columns, headlines and justified text, with your word at the same spot and width on every page.
2. **Print:** each page is drawn to a canvas, with the highlighter and faint text showing through from the back.
3. **Paper** (WebGL shader): paper colour, grain, folds, and the highlighter blended like ink.
4. **Lens** (WebGL shader): blur that grows away from the word, colour fringing, vignette, grain and the final push-in.
5. **Export:** the browser's own H.264 and AAC encoders (WebCodecs), joined by a small built-in MP4 writer.

| Path | What it is |
|---|---|
| `index.html` | the app: double-click it |
| `app/` | everything the app runs on: engine, page text, sounds, export, fonts, interface languages and styles |
| `cli/` | the command line, and the tool that rebuilds the sounds |
| `skills/` | the agent skill |
| `tests/` | `npm test` |
| `docs/` | demo, images, changelog, licences and credits |
| `.github/` | contributing guide, issue forms, CI and live-page jobs |

## Browser support

| Browser | Status |
|---|---|
| Chrome (desktop) | Tested |
| Edge, Brave, Chromium | Same engine as Chrome, expected to work |
| Safari | Not tested yet |
| Firefox | Not tested yet. It cannot encode AAC sound, so it saves a silent MP4 plus a separate WAV |
| Phones | Not tested yet |

On Linux, Chrome may not be able to encode AAC. The MP4 is then silent and you get the sound as WAV. Test reports are welcome.

## FAQ

**Who owns the videos I make?**
You do. The MIT licence covers the code. Videos you make with it are yours to use as you like, commercially too. No credit needed. If you add your own word, text or sound file, you are responsible for having the right to use them.

**Is anything uploaded?**
No. Everything runs on your computer. There are no accounts and no tracking.

**Why does my video have no sound?**
Your browser cannot encode AAC. Export the WAV and add it in a video editor, or use Chrome.

**Can I use my own page text?**
Yes. Use the text editor in the app, or `--settings` with a `text` object on the command line. See [AGENTS.md](AGENTS.md).

**How do I make it longer?**
Raise the number of pages, lower the speed, or raise the hold time. Length is `pages / pages per second + hold` seconds.

## Contributing

Fixing a translation is a great first contribution. See [CONTRIBUTING.md](.github/CONTRIBUTING.md). Please follow the [code of conduct](.github/CODE_OF_CONDUCT.md), and report security problems as described in [SECURITY.md](.github/SECURITY.md).

## Credits and licences

- **Code and page text:** MIT, see [LICENSE](LICENSE).
- **Fonts:** SIL Open Font License, from Google Fonts.
- **Sounds:** CC0 recordings by StarNinjas, Voltiment555 and Kenney ([credits](docs/SOUND_CREDITS.md)).
- **Details:** [THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md).
- **Name and logo:** see [TRADEMARK.md](docs/TRADEMARK.md).

Inspired by the newspaper "one word in focus" match-cut style seen across social video. Not affiliated with any newspaper or brand.
