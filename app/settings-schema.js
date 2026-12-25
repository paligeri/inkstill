// Every setting of the video, described for programs and AI agents. The app's
// panel takes its ranges, steps, lists, defaults and picture sizes from here
// too, so there is one place to change them.
//
// Works as a plain browser script (window.SETTINGS_SCHEMA) and in Node
// (require / import). Nothing here draws anything: it only says what each
// setting is, what values are allowed, and what changes in the picture or
// the sound. Values that other files own (sound names, languages, fonts,
// paper names) are listed here as a starting point and are replaced by the
// real ones when the page is running ("schema --live").
(() => {
  "use strict";

  const PAPERS = ["newsprint", "white", "aged", "salmon", "recycled", "kraft", "blueprint", "dark"];
  const FONTS = ["STIX Two Text", "Old Standard TT", "Libre Caslon Text", "Newsreader", "Libre Franklin"];
  const SOUNDS = ["flick", "page", "turn", "rustle", "thud", "own", "off"];
  const LANGUAGES = {"en": "English", "hu": "Magyar", "de": "Deutsch", "fr": "Français", "es": "Español", "it": "Italiano", "pt": "Português", "nl": "Nederlands", "sv": "Svenska", "pl": "Polski", "cs": "Čeština", "ro": "Română", "tr": "Türkçe", "id": "Bahasa Indonesia", "vi": "Tiếng Việt", "el": "Ελληνικά", "ru": "Русский", "uk": "Українська", "bg": "Български", "ar": "العربية", "he": "עברית", "hi": "हिन्दी", "zh": "中文（简体）", "ja": "日本語", "ko": "한국어"};

  // [shape, [[width, height, label]]], offered in the app's "Shape and size" list.
  const FORMATS = [
    ["Vertical 9:16", [[720, 1280, "HD"], [1080, 1920, "Full HD"], [1440, 2560, "2K"], [2160, 3840, "4K"]]],
    ["Portrait 4:5", [[1080, 1350, ""]]],
    ["Portrait 3:4", [[1080, 1440, ""]]],
    ["Square 1:1", [[1080, 1080, ""], [2160, 2160, "4K"]]],
    ["Classic 4:3", [[1440, 1080, ""]]],
    ["Wide 16:9", [[1280, 720, "HD"], [1920, 1080, "Full HD"], [2560, 1440, "2K"], [3840, 2160, "4K"]]],
    ["Ultrawide 21:9", [[2560, 1080, ""]]],
  ].flatMap(([shape, sizes]) => sizes.map(([width, height, label]) => ({ shape, width, height, label, size: `${width}x${height}` })));

  const FPS = [24, 25, 30, 50, 60];

  // type: string | number | boolean | enum | color | object
  // "free" on an enum means any hex colour is accepted as well as the names.
  const SETTINGS = [
    // Word and output
    { key: "word", group: "word", type: "string", default: "Newspaper", max: 40,
      description: "The one word that stays in focus on every page. It is printed in bold and highlighted; everything around it changes." },
    { key: "headline", group: "word", type: "string", default: "", max: 90,
      description: "Your own headline for the last page; it must contain the word. Empty means one is picked for you from the language's headlines." },
    { key: "seed", group: "word", type: "number", integer: true, default: 1, min: 0, max: 999999,
      description: "Which set of pages is shown. Same seed and settings give the identical video; change it for different pages, tilts and creases." },
    { key: "wordSize", group: "word", type: "number", default: 78, min: 10, max: 400, step: 1, unit: "px at 1080 px",
      description: "How big the focus word is. Measured on a 1080-pixel picture and scaled with the resolution; 400 fills most of the width." },
    { key: "focusX", group: "word", type: "number", default: 0.5, min: 0.1, max: 0.9, step: 0.01,
      description: "Where the word sits across the picture: 0.1 is near the left edge, 0.5 the centre, 0.9 near the right edge." },
    { key: "focusY", group: "word", type: "number", default: 0.45, min: 0.1, max: 0.9, step: 0.01,
      description: "Where the word sits up and down: 0.1 is near the top, 0.5 the middle, 0.9 near the bottom." },

    // Page text and layout
    { key: "language", group: "text", type: "enum", default: "en", values: Object.keys(LANGUAGES), live: "languages", virtual: true,
      description: "Language of the invented newspaper text on the pages (headlines, sentences, section names, bylines). The word itself is whatever you set." },
    { key: "text", group: "text", type: "object", default: null, cliSettingsFileOnly: true,
      description: "Your own page text instead of a language: { language, keyHeadlines, keySentences, headlines, sentences, sections, bylines }, each a list of lines. Lines in keyHeadlines and keySentences must contain {w}, where the word goes. Only through --settings file.json." },
    { key: "bodyFont", group: "text", type: "enum", default: "mixed", values: ["mixed", ...FONTS], live: "fonts",
      description: "Typeface of the small article text. 'mixed' uses a different serif on each page." },
    { key: "headlineFont", group: "text", type: "enum", default: "mixed", values: ["mixed", ...FONTS], live: "fonts",
      description: "Typeface of the big headlines. 'mixed' uses a different serif on each page." },
    { key: "columnWidth", group: "text", type: "number", default: 15, min: 6, max: 30, step: 0.5, unit: "em",
      description: "Width of a text column. Small values give many thin columns, large values give a few wide ones." },
    { key: "gutter", group: "text", type: "number", default: 1.5, min: 0.3, max: 5, step: 0.1, unit: "em",
      description: "Empty space between text columns." },
    { key: "lineSpacing", group: "text", type: "number", default: 1.29, min: 0.9, max: 2.2, step: 0.01, unit: "x",
      description: "Space between lines of text. 1 is tight, 2 is airy." },
    { key: "headlineSize", group: "text", type: "number", default: 2.95, min: 1.2, max: 5, step: 0.05, unit: "x body text",
      description: "Size of the headline that contains your word, compared with body text." },
    { key: "headlineShare", group: "text", type: "number", default: 0.5, min: 0, max: 1, step: 0.05,
      description: "Share of pages that show the word in a headline; the rest show it inside an article sentence. 0 = never in a headline, 1 = always." },
    { key: "justify", group: "text", type: "boolean", default: true,
      description: "true gives a straight right edge on text columns (newspaper style); false leaves it ragged." },
    { key: "tilt", group: "text", type: "number", default: 2.4, min: 0, max: 15, step: 0.1, unit: "degrees",
      description: "Most a page can be turned from level. 0 = every page straight, 15 = pages scattered at angles." },

    // Paper
    { key: "paper", group: "paper", type: "enum", free: "color", default: "newsprint", values: PAPERS, live: "papers",
      description: "Paper style by name, or any hex colour such as '#e6e2d8'. Each named paper has its own tint and matching ink colour." },
    { key: "ink", group: "paper", type: "color", default: "", allowEmpty: true,
      description: "Colour of the printed text as a hex colour. Empty uses the paper's own ink colour." },
    { key: "folds", group: "paper", type: "number", default: 1, min: 0, max: 3, step: 0.05,
      description: "How creased the paper is. 0 = flat and clean, 3 = heavily creased." },
    { key: "highlight", group: "paper", type: "color", default: "#ffe11a",
      description: "Highlighter colour on the word, as a #rrggbb hex colour (yellow #ffe11a, pink #ff9fcb, green #b5f23d)." },
    { key: "highlightStrength", group: "paper", type: "number", default: 1, min: 0, max: 1, step: 0.01,
      description: "How opaque the highlighter is. 0 = invisible, 1 = solid." },
    { key: "highlightStyle", group: "paper", type: "enum", default: "marker", values: ["marker", "box", "underline"],
      description: "Shape of the highlight: 'marker' is a swipe behind the word, 'box' an outlined box, 'underline' a line below." },

    // Lens
    { key: "blur", group: "lens", type: "number", default: 15, min: 0, max: 40, step: 0.5,
      description: "How soft the page gets away from the word. 0 = sharp everywhere, 40 = only the word is readable." },
    { key: "fringe", group: "lens", type: "number", default: 1, min: 0, max: 4, step: 0.05,
      description: "Red and blue colour edges (lens fringing) away from the word. 0 = none, 4 = strong." },
    { key: "vignette", group: "lens", type: "number", default: 0.3, min: 0, max: 1, step: 0.01,
      description: "Darkening of the picture corners. 0 = none, 1 = very dark corners." },
    { key: "grain", group: "lens", type: "number", default: 0.03, min: 0, max: 0.12, step: 0.002,
      description: "Film grain noise over the picture. 0 = clean, 0.12 = very noisy." },

    // Timing
    { key: "fps", group: "timing", type: "number", default: 30, choices: FPS, unit: "frames per second",
      description: "Frames per second of the video: 24 cinematic, 30 standard, 60 smoothest. Higher makes longer renders and bigger files." },
    { key: "cuts", group: "timing", type: "number", integer: true, default: 24, min: 3, max: 80, step: 1,
      description: "Number of pages that flick past before the final page. With pagesPerSecond this sets how long the flicking lasts." },
    { key: "pagesPerSecond", group: "timing", type: "number", default: 10, min: 2, max: 30, step: 0.5, unit: "pages/s",
      description: "Speed of the flicking. 2 is a slow shuffle, 30 a blur of pages." },
    { key: "rhythm", group: "timing", type: "enum", default: "steady", values: ["steady", "faster", "slower"],
      description: "Pace over time: 'steady' constant, 'faster' speeds up towards the last page, 'slower' slows down into it." },
    { key: "hold", group: "timing", type: "number", default: 1.2, min: 0.2, max: 6, step: 0.1, unit: "seconds",
      description: "How long the final page stays on screen, with the word sharp and the camera pushing in." },
    { key: "push", group: "timing", type: "number", default: 0.02, min: 0, max: 0.1, step: 0.005,
      description: "How far the camera moves in on the last page, as a fraction (0.02 = 2%). 0 = no movement." },

    // Picture
    { key: "width", group: "picture", type: "number", integer: true, default: 1080, min: 240, max: 7680, step: 1, unit: "px",
      description: "Video width in pixels. Prefer the 'format' option (e.g. 1920x1080) which sets width and height together." },
    { key: "height", group: "picture", type: "number", integer: true, default: 1920, min: 240, max: 7680, step: 1, unit: "px",
      description: "Video height in pixels. The default 1080x1920 is vertical 9:16 for phones." },

    // Sound
    { key: "sound", group: "sound", type: "enum", default: "flick", values: SOUNDS, live: "sounds",
      description: "Paper sound played at every page change. 'off' is silent; 'own' plays the file given with --sound-file." },
    { key: "volume", group: "sound", type: "number", default: 0.8, min: 0, max: 1, step: 0.01,
      description: "Loudness of the sound. 0 = silent, 1 = full." },

    // Export (not part of the picture)
    { key: "quality", group: "export", type: "enum", default: "high", values: ["standard", "high", "best"], virtual: true,
      description: "H.264 bit rate: standard = 0.08 bits per pixel per frame (smallest file), high = 0.15, best = 0.28 (sharpest fine print and grain, largest file)." },
  ];

  const GROUPS = {
    word: "The focus word and where it sits",
    text: "The invented newspaper text and layout",
    paper: "Paper, ink and highlighter",
    lens: "Blur, colour fringing, vignette and grain",
    timing: "Speed, rhythm and length",
    picture: "Size of the video",
    sound: "Paper sound",
    export: "Encoding",
  };

  const schema = {
    name: "inkstill settings",
    version: 1,
    groups: GROUPS,
    settings: SETTINGS,
    formats: FORMATS,
    fps: FPS,
    languages: LANGUAGES,
    notes: [
      "Settings not given keep their default. The same settings always give the same video.",
      "format (WIDTHxHEIGHT) is a shortcut for width and height; use one of the sizes in 'formats' or any size.",
    ],
  };

  if (typeof module !== "undefined" && module.exports) module.exports = schema;
  else window.SETTINGS_SCHEMA = schema;
})();
