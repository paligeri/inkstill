# Sound credits

Every paper sound in this project comes from real recordings released under
CC0 1.0 (public domain dedication, https://creativecommons.org/publicdomain/zero/1.0/).
No credit is required, but these people made the sounds, so thank you.

| Source | Author | Link | Licence |
| --- | --- | --- | --- |
| 10 Book Page Flips | StarNinjas | https://opengameart.org/content/10-book-page-flips | CC0 |
| Book Flip Sounds | Voltiment555 | https://opengameart.org/content/book-flip-sounds | CC0 |
| RPG Audio | Kenney (Kenney Vleugels, kenney.nl) | https://kenney.nl/assets/rpg-audio | CC0 (see `kenney-License.txt`) |

Archived copies of each page, showing the CC0 licence at the time the sounds were taken (December 2026):

- 10 Book Page Flips: https://web.archive.org/web/20261128225901/https://opengameart.org/content/10-book-page-flips
- Book Flip Sounds: https://web.archive.org/web/20261128194925/https://opengameart.org/content/book-flip-sounds
- RPG Audio: https://web.archive.org/web/20261220191322/https://kenney.nl/assets/rpg-audio

## Which files are used, and where

Style names are the keys in `PaperSounds.STYLES` (`app/sounds.js`).

| Style | Label | Recordings |
| --- | --- | --- |
| `flick` | Crisp flick | Kenney `bookFlip2`, `bookFlip3`; StarNinjas `book_flip.1`, `.2`, `.3`, `.9` |
| `page` | Soft book page | Voltiment555 `BookFlip1`, `2`, `4`, `6`, `8`, `9`, `10` |
| `turn` | Full page turn | StarNinjas `book_flip.4`, `.5`, `.6`, `.7`, `.8`, `.10` |
| `rustle` | Page rustle | Voltiment555 `BookFlip5`, `11`, `12`, `13` |
| `thud` | Heavy book | Kenney `bookPlace1`, `bookPlace2`, `bookPlace3`, `bookClose`, `bookOpen` |

Not used: Voltiment555 `BookFlip3` (very slow, almost no transient) and `BookFlip7`
(21 seconds of many flips), Kenney `bookFlip1` (a quiet lead-in followed by a second,
clipped event), and the Kenney cloth sounds (they are not paper).

## How they were processed

`cli/build-sounds.mjs` does all of this and rebuilds `app/sound-data.js` from the unzipped packs.

Each recording was cut to a short window around its loudest moment (the page landing),
with a 4 ms fade-in and a 70 to 120 ms fade-out. The window is 0.3 to 0.55 s long.
Each was then converted to mono, DC offset removed, scaled so variants within a
style match in loudness, resampled to 32 kHz and stored as 16-bit PCM, base64 encoded,
in `sound-data.js`. At play time `sounds.js` picks a variant for each page change,
shifts its pitch by up to 4 percent, varies its level by up to 2 dB and resamples to 48 kHz.
The recordings are otherwise unaltered, with no effects, and are not an endorsement by the authors.
