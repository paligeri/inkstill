// Newspaper pages flick past while one word stays in focus.
//
//   const film = MatchCut.createAnimation(canvas, { word: "Word", seed: 1 })
//   await film.prepare()     // loads the fonts and draws every page once
//   film.drawAt(1.25)        // shows the picture at 1.25 seconds
//   film.duration            // length in seconds
//   film.set({ blur: 8 })    // changes settings; call prepare() again afterwards
//
// For a single still page:
//   await MatchCut.ready("Word")
//   MatchCut.drawPage(canvas, { word: "Word", seed: 1, width: 1080, height: 1920 })
//
// Every setting is listed in DEFAULTS below. The same settings always give the
// same pictures. A page has three stages:
//   1. layout  - decide where every word on the page goes (plain JavaScript)
//   2. paper   - turn that into ink on creased paper     (WebGL shader)
//   3. lens    - blur everything away from the word      (WebGL shader)
(() => {
  "use strict";

  const SERIFS = ["STIX Two Text", "Old Standard TT", "Libre Caslon Text", "Newsreader"];
  const SANS = "Libre Franklin";
  const FONTS = [...SERIFS, SANS];
  const KEY = "\u0001"; // stands in for your word until it is drawn

  // Writing systems the page text can be in. The letters of the text decide
  // which one (see scriptOf). Each brings fonts that have its letters, loaded
  // from fonts/<css>.css the first time they are needed, and may change how
  // lines are set: rtl = right to left, cjk = lines break between characters,
  // cjk "body" = only article text does, headlines break between words;
  // lead = more line spacing for taller letters.
  const SCRIPTS = {
    latin: { serifs: SERIFS, sans: SANS },
    vietnamese: { css: "vietnamese", serifs: ["STIX Two Text", "Old Standard TT", "Newsreader"], sans: SANS },
    cyrillic: { css: "cyrillic", serifs: ["STIX Two Text", "Old Standard TT"], sans: SANS },
    greek: { css: "greek", serifs: ["STIX Two Text", "Noto Serif"], sans: "Noto Sans" },
    arabic: { css: "arabic", serifs: ["Noto Naskh Arabic"], sans: "Noto Kufi Arabic", rtl: true, lead: 1.3 },
    hebrew: { css: "hebrew", serifs: ["Frank Ruhl Libre"], sans: "Heebo", rtl: true, lead: 1.08 },
    devanagari: { css: "devanagari", serifs: ["Noto Serif Devanagari"], sans: "Mukta", lead: 1.25 },
    chinese: { css: "chinese", serifs: ["Noto Serif SC"], sans: "Noto Sans SC", cjk: true, lead: 1.2 },
    japanese: { css: "japanese", serifs: ["Noto Serif JP"], sans: "Noto Sans JP", cjk: true, lead: 1.2 },
    korean: { css: "korean", serifs: ["Noto Serif KR"], sans: "Noto Sans KR", cjk: "body", lead: 1.15 },
  };
  // engine.js's own address, so fonts/ is found next to it from any page.
  const HOME = document.currentScript?.src || location.href;

  const DEFAULTS = {
    // Word and output
    word: "Newspaper",
    headline: "",          // your own last headline, with your word in it
    seed: 1,               // which set of pages; change it for different pages
    width: 1080, height: 1920,
    wordSize: 78,          // in pixels on a 1080-pixel picture (scales with resolution)
    focusX: 0.5, focusY: 0.45, // where the word sits, 0-1 from the top left

    // Page text and layout
    text: null,            // { language, keyHeadlines, keySentences, headlines, sentences, sections, bylines, fonts? }; null = English
    bodyFont: "mixed",     // "mixed" or one of FONTS
    headlineFont: "mixed",
    columnWidth: 15,       // in letters' widths (ems) of body text
    gutter: 1.5,           // space between columns, in ems
    lineSpacing: 1.29,
    headlineSize: 2.95,    // the headline with your word, compared with body text
    headlineShare: 0.5,    // 0-1: how many pages have your word in a headline
    justify: true,
    tilt: 2.4,             // most a page can be turned, in degrees

    // Paper
    paper: "newsprint",    // a name from PAPERS, or any colour like "#e6e2d8"
    ink: "",               // empty = the paper's own ink colour
    folds: 1,              // 0 = flat, 3 = very creased
    highlight: "#ffe11a",
    highlightStrength: 1,  // 0-1
    highlightStyle: "marker", // "marker", "box" or "underline"

    // Lens
    blur: 15,              // 0-40
    fringe: 1,             // colour edges away from the word, 0-4
    vignette: 0.3,         // darker corners, 0-1
    grain: 0.03,           // film grain, 0-0.12

    // Timing
    fps: 30,
    cuts: 24,              // pages that flick past before the last one
    pagesPerSecond: 10,
    rhythm: "steady",      // "steady", "faster" (speeds up) or "slower"
    hold: 1.2,             // seconds the last page stays
    push: 0.02,            // how far the camera moves in on the last page (0.02 = 2%)

    // Sound (used by sounds.js)
    sound: "flick",
    volume: 0.8,
  };

  const PAPERS = {
    newsprint: { colors: ["#e6e2d8", "#e4ddce", "#e7e4de", "#dfd9cb"], ink: "#161414" },
    white:     { colors: ["#f3f2ee", "#f0f0ee"], ink: "#131313" },
    aged:      { colors: ["#dfcda6", "#d9c69c", "#e3d3b0"], ink: "#2a2118" },
    salmon:    { colors: ["#f4d2ba", "#f2cdb6"], ink: "#1d1615" },
    recycled:  { colors: ["#cfccc4", "#c9c7c0", "#d3d0c8"], ink: "#1a1a1c" },
    kraft:     { colors: ["#c8a57c", "#c19f76"], ink: "#2b1d12" },
    blueprint: { colors: ["#1f4f8f", "#21528f"], ink: "#e9f1ff" },
    dark:      { colors: ["#1e1d1b", "#22211e"], ink: "#e8e3d6" },
  };

  // Things that change only the lens or the timing, so pages need not be made again.
  const LIVE = ["blur", "fringe", "vignette", "grain", "sound", "volume", "fps", "pagesPerSecond", "rhythm", "hold", "push"];

  // ---------- Repeatable randomness ----------

  function random(seed) {
    let a = 2166136261;
    for (const c of String(seed)) a = Math.imul(a ^ c.codePointAt(0), 16777619);
    const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 4; i++) next();
    return {
      next,
      range: (min, max) => min + next() * (max - min),
      pick: (list) => list[Math.floor(next() * list.length)],
      chance: (p) => next() < p,
    };
  }

  // Deals items in random order, repeats only once all have been used, and
  // never deals the same item twice in a row.
  function deck(rng, list) {
    let left = [], last;
    return () => {
      if (!left.length) left = list.length > 1 ? list.filter((item) => item !== last) : [...list];
      last = left.splice(Math.floor(rng.next() * left.length), 1)[0];
      return last;
    };
  }

  // ---------- Text ----------

  // The page text, with anything missing or unusable taken from English.
  function textFrom(text) {
    const english = window.ARTICLES.en, own = text || english;
    const lines = (key, needsWord) => {
      const list = (Array.isArray(own[key]) ? own[key] : [])
        .map((line) => String(line).trim())
        .filter((line) => line && (!needsWord || line.includes("{w}")));
      return list.length ? list : english[key];
    };
    const out = {
      language: own.language || "en",
      keyHeadlines: lines("keyHeadlines", true), keySentences: lines("keySentences", true),
      headlines: lines("headlines"), sentences: lines("sentences"),
      sections: lines("sections"), bylines: lines("bylines"),
    };
    out.script = scriptOf(out, own.fonts);
    return out;
  }

  // Which writing system the text is in: the one most of its letters belong
  // to, if that is at least a fifth of them. Japanese mixes Chinese characters
  // with kana, so any kana makes it Japanese. A text may name its own fonts:
  // fonts: { serifs: [...], sans: "..." }.
  function scriptOf(text, fonts) {
    const all = [...text.keyHeadlines, ...text.keySentences, ...text.headlines, ...text.sentences].join(" ");
    const count = (pattern) => (all.match(pattern) || []).length;
    const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu), han = count(/\p{Script=Han}/gu);
    const counts = {
      cyrillic: count(/\p{Script=Cyrillic}/gu), greek: count(/\p{Script=Greek}/gu),
      arabic: count(/\p{Script=Arabic}/gu), hebrew: count(/\p{Script=Hebrew}/gu),
      devanagari: count(/\p{Script=Devanagari}/gu), korean: count(/\p{Script=Hangul}/gu),
      japanese: kana ? kana + han : 0, chinese: kana ? 0 : han,
    };
    const letters = count(/\p{L}/gu);
    let name = "latin", most = letters * 0.2;
    for (const [key, n] of Object.entries(counts)) if (n > most) [name, most] = [key, n];
    // Vietnamese is Latin with many extra accents that most fonts lack.
    if (name === "latin" && count(/[đơư\u1ea0-\u1ef9]/giu) > letters * 0.02) name = "vietnamese";
    const script = { name, ...SCRIPTS[name] };
    if (fonts && Array.isArray(fonts.serifs) && fonts.serifs.length) {
      script.serifs = fonts.serifs.map(String);
      if (fonts.sans) script.sans = String(fonts.sans);
      script.own = true;
    }
    return script;
  }

  // Finds your word in a headline: as a whole word, then with an ending added,
  // then anywhere (for languages written without spaces).
  function findWord(headline, word) {
    const text = headline.trim().replace(/\s+/g, " ");
    const safe = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!safe) return null;
    const edge = "[\\p{L}\\p{N}]";
    const m = new RegExp(`(?<!${edge})${safe}(?!${edge})`, "iu").exec(text)
      || new RegExp(`(?<!${edge})${safe}`, "iu").exec(text)
      || new RegExp(safe, "u").exec(text);
    return m && { text: m[0], before: text.slice(0, m.index), after: text.slice(m.index + m[0].length) };
  }

  // ---------- 1. Layout ----------

  const measurer = document.createElement("canvas").getContext("2d");
  // style.fallback lists more fonts, for letters the first one does not have.
  const fontOf = (style) => `${style.weight || 400} ${style.size}px "${style.family}"${style.fallback || ""}, serif`;
  function widthOf(text, style) {
    measurer.font = fontOf(style);
    return measurer.measureText(text).width;
  }

  // Splits a long English word before a common ending, so lines need fewer wide gaps.
  function hyphenate(word) {
    const m = /^([a-z]*[aeiouy][a-z]+?)(tion|ment|ness|ing|ble|ter|der|ly)([.,]?)$/i.exec(word);
    return m && m[1].length > 2 ? [m[1] + "-", m[2] + m[3]] : null;
  }

  // Chinese, Japanese and Korean newspapers break lines between any two
  // characters, but never just before a closing mark or just after an opening
  // one. A run of other letters (a Latin word, a number) stays whole.
  const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef\u2014\u2026\u2018\u2019\u201c\u201d]/u;
  const NO_START = "、。，．：；！？）］｝」』】〕〉》”’・ー…‥—ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ々ゝゞヽヾ%),.:;!?]}";
  const NO_END = "（［｛「『【〔〈《“‘([{";
  const WIDE_STOPS = "。，、．：；！？）」』】〕〉》"; // these have room of their own, so no space follows

  // The pieces a line can break between. gap: a space comes before it.
  function tokens(text, cjk) {
    if (!cjk) return text.split(" ").map((token) => ({ text: token, gap: true }));
    const out = [];
    let gap = false;
    for (const c of text) {
      if (c === " ") { gap = true; continue; }
      const last = out.at(-1), other = c !== "\n" && c !== KEY && !CJK.test(c);
      if (gap && last && WIDE_STOPS.includes(last.text.at(-1))) gap = false;
      if (last && last.text !== "\n" && c !== "\n" && !gap
        && (NO_START.includes(c) || NO_END.includes(last.text.at(-1)) || (other && last.other))) {
        last.text += c;
        last.other = other;
      } else out.push({ text: c, gap, other });
      gap = false;
    }
    return out;
  }
  const joinTokens = (list) => list.map((token, i) => (i && token.gap ? " " : "") + token.text).join("");

  // Which way a piece of text runs: R(ight to left), L(eft to right) or N(either, like digits).
  const direction = (text) => (/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? "R" : /\p{L}/u.test(text) ? "L" : "N");

  // Breaks text into lines. Returns print items, the height used, the position
  // of your word if it was in the text, and how far the lines reach left and right.
  function setText(text, x, y, width, style, word) {
    const space = widthOf(" ", style);
    const show = (token) => token.replace(KEY, word);
    const queue = tokens(text, style.cjk);
    const lines = [];
    let line = [], used = style.indent || 0;
    while (queue.length) {
      const token = queue.shift();
      if (token.text === "\n") {
        lines.push({ line, used });
        line = [];
        used = 0;
        continue;
      }
      const w = widthOf(show(token.text), style);
      const gap = line.length && token.gap ? space : 0;
      if (!line.length || used + gap + w <= width) {
        line.push({ token: token.text, w, gap: token.gap });
        used += gap + w;
        continue;
      }
      const parts = style.justify && style.hyphens && !token.text.includes(KEY) && hyphenate(token.text);
      if (parts && used + space + widthOf(parts[0], style) <= width) {
        line.push({ token: parts[0], w: widthOf(parts[0], style), gap: true });
        used += space + line.at(-1).w;
        queue.unshift({ text: parts[1], gap: true });
      } else queue.unshift(token);
      lines.push({ line, used });
      line = [];
      used = 0;
    }
    if (line.length) lines.push({ line, used, last: true });

    const items = [];
    let hit = null, loosest = 1; // widest word gap, compared with a normal space
    let left = Infinity, right = -Infinity;
    lines.forEach(({ line, used, last }, i) => {
      const base = y + i * style.lead + style.size * 0.8;
      // A justified line shares the room left over between its pieces.
      const extra = style.justify && !last && line.length > 1 ? (width - used) / (line.length - 1) : 0;
      const gap = space + extra;
      loosest = Math.max(loosest, gap / space);
      let cx = x + (i === 0 ? style.indent || 0 : 0);
      if (style.center) cx += (width - used) / 2;
      let from = cx, to = cx + used;
      const placed = line.map(({ token, w }, j) => {
        const at = cx;
        cx += w + (line[j + 1]?.gap === false ? extra : gap);
        return { token, w, x: at };
      });
      if (style.rtl) {
        // Right to left: the same line mirrored. A run of left-to-right words
        // (a Latin phrase, say) keeps its own order in the place it takes.
        const flip = (at, w) => 2 * x + width - at - w;
        [from, to] = [flip(to, 0), flip(from, 0)];
        for (const p of placed) p.x = flip(p.x, p.w);
        for (let j = 0; j < placed.length; j++) {
          if (direction(show(placed[j].token)) !== "L") continue;
          let end = j;
          for (let k = j + 1; k < placed.length && direction(show(placed[k].token)) !== "R"; k++) {
            if (direction(show(placed[k].token)) === "L") end = k;
          }
          const run = placed.slice(j, end + 1);
          const gaps = run.slice(1).map((p, n) => run[n].x - p.x - p.w);
          let at = run.at(-1).x;
          run.forEach((p, n) => { p.x = at; at += p.w + (gaps[n] || 0); });
          j = end;
        }
      }
      left = Math.min(left, from);
      right = Math.max(right, to);
      for (const { token, x: at } of placed) {
        items.push({ text: show(token), x: at, y: base, style });
        const k = token.indexOf(KEY);
        if (k >= 0) {
          // Right to left, what follows your word is drawn to its left.
          const before = style.rtl ? token.slice(k + 1) : token.slice(0, k);
          hit = { x: at + widthOf(before, style), y: base, w: widthOf(word, style), size: style.size };
        }
      }
    });
    return { items, height: lines.length * style.lead, hit, loosest, left, right };
  }

  // kind is "article" (word inside the text), "headline", or "final" (a centred
  // headline that fits in the picture). serif and line are picked if left out.
  function layoutPage(rng, o, unit, reach, scaleFor, { kind, serif, line }) {
    const { word, width } = o, text = o.text, script = text.script;
    const withKey = (s) => s.replace("{w}", KEY).replaceAll("{w}", word);
    const vary = (value, spread) => value * rng.range(1 - spread, 1 + spread);
    const isSans = (family) => family === SANS || family === script.sans;
    const headFamily = o.headlineFont !== "mixed" ? o.headlineFont
      : rng.chance(0.25) ? script.sans : rng.chance(0.6) ? serif : rng.pick(script.serifs);
    const size = (kind === "article" ? rng.range(56, 66) : rng.range(27, 31)) * unit;
    const tall = script.lead || 1; // some scripts need more room between lines
    const lead = size * vary(o.lineSpacing, 0.04) * tall;
    let colW = size * vary(o.columnWidth, kind === "article" ? 0.08 : 0.06);
    const gutter = size * o.gutter;

    // How a font is set in this script: after the chosen font come one with
    // the script's letters, then a Latin one for a word typed in Latin letters.
    const look = (family, sans) => script.name === "latin" && !script.own ? { family } : {
      family, rtl: script.rtl, cjk: script.cjk === true,
      fallback: [...new Set([sans ? script.sans : script.serifs[0], sans ? SANS : SERIFS[0]])]
        .filter((f) => f !== family).map((f) => `, "${f}"`).join(""),
    };
    // A long phrase stays on one line, so it gets a wider column.
    if (kind === "article") colW = Math.max(colW, widthOf(word + ",", { ...look(serif), size }) + size);

    const body = { ...look(serif), cjk: !!script.cjk, size, lead, justify: o.justify, hyphens: text.language === "en", indent: size * 1.1 };
    const small = { ...look(script.sans, true), size: size * 0.62, lead: size * 1.1 * tall };
    const heading = (scale) => ({
      ...look(headFamily, isSans(headFamily)), weight: isSans(headFamily) ? 800 : 700,
      size: size * scale, lead: size * scale * 1.1 * tall,
    });

    const nextSentence = deck(rng, text.sentences);
    const nextHeadline = deck(rng, text.headlines);
    const items = [];
    const rule = (x, y, w, h) => items.push({ rule: true, x, y, w, h });
    const hair = Math.max(1, 1.6 * unit);

    const paragraph = () => Array.from({ length: 2 + Math.floor(rng.next() * 3) }, nextSentence).join(" ");

    // One smaller story: headline, sometimes a byline, then a few paragraphs.
    function story(x, y, w) {
      const out = [], top = y;
      const add = (text, style) => {
        const block = setText(text, x, y, w, style, word);
        out.push(...block.items);
        y += block.height;
      };
      out.push({ rule: true, x, y, w, h: hair });
      y += size * 0.7;
      add(nextHeadline(), heading(rng.range(1.4, 1.8)));
      y += size * 0.35;
      if (rng.chance(0.5)) { add(rng.pick(text.bylines), small); y += size * 0.3; }
      for (let i = 2 + Math.floor(rng.next() * 2); i > 0; i--) add(paragraph(), body);
      y += size * 0.8;
      return { items: out, height: y - top };
    }

    const place = (block, dy = 0) => {
      for (const it of block.items) items.push({ ...it, y: it.y + dy });
    };
    function fillDown(x, y, bottom, w = colW, startWithText = false) {
      if (startWithText) {
        for (let i = 0; i < 3 && y < bottom; i++) {
          const p = setText(paragraph(), x, y, w, body, word);
          place(p);
          y += p.height;
        }
        y += size * 0.8;
      }
      while (y < bottom) {
        const s = story(x, y, w);
        place(s);
        y += s.height;
      }
    }
    function fillUp(x, y, top) {
      while (y > top) {
        const s = story(x, 0, colW);
        y -= s.height;
        place(s, y);
      }
    }

    // The story with your word starts at 0,0. Everything else is built around it.
    let hit, storyW = colW, y = 0;
    if (kind === "article") {
      // Try a few paragraphs and keep the one with the most even spacing.
      let key = null;
      for (let i = 0; i < 8; i++) {
        const lines = [withKey(line || rng.pick(text.keySentences)), nextSentence(), nextSentence()];
        if (rng.chance(0.6)) lines.unshift(nextSentence());
        const attempt = setText(lines.join(" "), 0, 0, colW, body, word);
        if (!key || attempt.loosest < key.loosest) key = attempt;
      }
      place(key);
      hit = key.hit;
      let up = 0;
      for (let i = 0; i < 2; i++) {
        const p = setText(paragraph(), 0, 0, colW, body, word);
        up -= p.height;
        place(p, up);
      }
      up -= size * 0.35;
      const head = setText(nextHeadline(), 0, 0, colW, heading(rng.range(1.5, 1.8)), word);
      up -= head.height;
      place(head, up);
      rule(0, up - size * 0.6, colW, hair);
      fillUp(0, up - size * 1.2, hit.y - reach);
      fillDown(0, key.height, hit.y + reach, colW, true);
    } else {
      const center = kind === "final";
      storyW = colW * 2 + gutter;
      rule(0, 0, storyW, hair * 3);
      y = size * 0.7;
      const kicker = setText(rng.pick(text.sections), 0, y, storyW, { ...small, center }, word);
      place(kicker);
      y += kicker.height + size * 0.2;
      const own = center && line && findWord(line, word);
      const capitals = !own && rng.chance(0.2);
      const upper = (s) => { // in the text's own language: Turkish i becomes İ, Greek capitals lose their accents
        try { return s.toLocaleUpperCase(text.language); } catch { return s.toLocaleUpperCase(); }
      };
      const shown = own ? own.text : capitals ? upper(word) : word;
      let style = { ...heading(vary(o.headlineSize, 0.08)), center };
      const room = (storyW * 0.97) / widthOf(shown + ":", style); // a long phrase gets a smaller headline
      if (room < 1) style = { ...style, size: style.size * room, lead: style.lead * room };
      const setTitle = (title, w = storyW) =>
        setText(capitals ? upper(title) : title, (storyW - w) / 2, y, w, style, shown);
      let head;
      if (center) {
        // The whole headline has to stay in the picture, with your word in the middle of it.
        const zoom = scaleFor({ w: widthOf(shown, style) });
        const w = Math.min(storyW, (width * 0.9) / zoom);
        const fits = ({ hit, left, right }) => { // room on each side of the word, wherever it sits
          const middle = hit.x + hit.w / 2;
          return (middle - left) * zoom <= width * o.focusX * 0.93 && (right - middle) * zoom <= width * (1 - o.focusX) * 0.93;
        };
        const nextTitle = deck(rng, text.keyHeadlines);
        const titles = own ? [own.before + KEY + own.after] : text.keyHeadlines.map(() => withKey(nextTitle()));
        head = titles.map((title) => setTitle(title, w)).find(fits);
        if (!head) { // give your word a line of its own
          const parts = tokens(titles[0], style.cjk), i = parts.findIndex((part) => part.text.includes(KEY));
          const rows = [joinTokens(parts.slice(0, i)), parts[i].text, joinTokens(parts.slice(i + 1))];
          head = setTitle(rows.filter(Boolean).join(" \n "), w);
        }
      } else head = setTitle(withKey(line || rng.pick(text.keyHeadlines)));
      place(head);
      hit = head.hit;
      y += head.height + size * 0.5;
      rule(0, y, storyW, hair);
      y += size * 0.45;
      const by = setText(rng.pick(text.bylines), 0, y, storyW, { ...small, center }, word);
      place(by);
      y += by.height + size * 0.35;
      for (const x of [0, colW + gutter]) {
        fillDown(x, y, hit.y + reach, colW, true);
        fillUp(x, -size * 0.8, hit.y - reach);
      }
      rule(colW + gutter / 2, y, hair, reach);
      rule(colW + gutter / 2, -size - reach, hair, reach);
    }

    // Neighbouring columns, out past the edges of the picture.
    const step = colW + gutter;
    const middle = hit.x + hit.w / 2;
    const column = (x) => fillDown(x, hit.y - reach - rng.range(0, size * 20), hit.y + reach);
    for (let x = storyW + gutter; x < middle + reach; x += step) {
      column(x);
      rule(x - gutter / 2, hit.y - reach, hair, reach * 2);
    }
    for (let x = -step; x + colW > middle - reach; x -= step) {
      column(x);
      rule(x + colW + gutter / 2, hit.y - reach, hair, reach * 2);
    }
    return { items, hit };
  }

  // The highlighter shape around your word, as a path on ctx.
  function markShape(ctx, rng, hit, style) {
    const s = hit.size;
    if (style === "box") {
      const pad = s * 0.1;
      ctx.rect(hit.x - pad, hit.y - s * 0.8, hit.w + pad * 2, s * 1.02);
      return;
    }
    // Marker or underline: one quick stroke with uneven edges and slanted ends.
    const under = style === "underline";
    const left = hit.x - s * rng.range(0.12, 0.2), right = hit.x + hit.w + s * rng.range(0.12, 0.2);
    const top = under ? hit.y + s * 0.03 : hit.y - s * 0.84;
    const bottom = under ? hit.y + s * 0.33 : hit.y + s * 0.27;
    const slope = s * rng.range(-0.05, 0.05), slant = s * rng.range(0.04, 0.12) * (under ? 0.4 : 1);
    const phase = rng.range(0, 9), depth = under ? 0.4 : 1;
    const wobble = (t, k) => depth * s * (0.035 * Math.sin(t * 4 + phase * k) + 0.014 * Math.sin(t * 11 + phase * 2 * k));
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      ctx.lineTo(left + slant + (right - left) * t, top + slope * (t - 0.5) + wobble(t, 1));
    }
    ctx.quadraticCurveTo(right + slant * 1.6, (top + bottom) / 2, right - slant * 0.4, bottom);
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      ctx.lineTo(left - slant * 0.4 + (right - left) * t, bottom + slope * (t - 0.5) + wobble(t, 1.7));
    }
    ctx.quadraticCurveTo(left - slant * 0.9, (top + bottom) / 2, left + slant, top);
  }

  // Paints the layout into one image with three separate channels:
  // red = ink, green = highlighter, blue = print showing through from the back.
  function paintPrint(canvas, rng, page, focus, scale, tilt, reach, markStyle) {
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "lighter";

    const { hit, items } = page;
    const cx = hit.x + hit.w / 2, cy = hit.y - hit.size * 0.3;
    const print = (color, shift = 0) => {
      ctx.fillStyle = color;
      for (const it of items) {
        if (!it.rule && Math.abs(it.y - cy - shift) > reach) continue;
        if (it.rule) { ctx.fillRect(it.x, it.y, it.w, it.h); continue; }
        ctx.font = fontOf(it.style);
        // Right-to-left text still starts at it.x on the left; the direction
        // only puts its letters and punctuation in the right order.
        ctx.direction = it.style.rtl ? "rtl" : "ltr";
        ctx.textAlign = "left";
        ctx.fillText(it.text, it.x, it.y);
      }
    };

    ctx.translate(focus.x, focus.y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    print("#f00");

    ctx.beginPath();
    markShape(ctx, rng, hit, markStyle);
    ctx.fillStyle = "#0f0";
    ctx.fill();

    // The other side of the sheet, seen faintly in mirror writing.
    ctx.translate(cx, cy);
    ctx.scale(-1, 1);
    ctx.translate(-cx, -cy - reach * 0.4);
    print("#00f", reach * 0.4);
  }

  // ---------- 2 + 3. Shaders ----------

  const VERTEX = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const NOISE = `#version 300 es
  precision highp float;
  uniform float seed;
  out vec4 color;
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0; a *= 0.5; }
    return v;
  }`;

  const PAPER = NOISE + `
  uniform sampler2D print;
  uniform vec2 size, focus, bend;
  uniform float unit;              // 1.0 = one pixel in a 1080 px wide picture
  uniform vec3 paperColor, markColor, inkColor;
  uniform float markAmount;
  uniform vec4 folds[10];          // direction x, y, offset, strength
  uniform vec2 light;

  void main() {
    vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
    vec2 d = (p - focus) / (1080.0 * unit);
    vec2 n = p / unit + seed * 71.0; // noise coordinates

    // The sheet is not perfectly flat. The bend is zero at the word, so it stays put.
    vec2 q = p + unit * 1080.0 * (d * dot(bend, d) + vec2(0.0, bend.x * 0.5) * d.x * d.x);
    q += unit * 0.9 * (vec2(noise(n * 0.35), noise(n * 0.35 + 50.0)) - 0.5); // ink bleeding into fibres
    vec3 layers = texture(print, vec2(q.x, size.y - q.y) / size).rgb;

    // Surface slope from soft waves plus a few sharp folds.
    vec2 slope = vec2(0.0);
    float e = 0.02, crack = 0.0;
    vec2 w = d * 1.7 + seed;
    float h = fbm(w);
    slope += (vec2(fbm(w + vec2(e, 0)), fbm(w + vec2(0, e))) - h) / e * 0.055;
    for (int i = 0; i < 10; i++) {
      vec4 f = folds[i];
      float along = dot(d, vec2(-f.y, f.x));
      float wander = 0.05 * (fbm(vec2(along * 3.0, float(i) * 9.0 + seed)) - 0.5)
                   + 0.012 * (noise(vec2(along * 24.0, float(i) * 5.0 + seed)) - 0.5);
      float dist = dot(d, f.xy) - f.z + wander;
      float fade = smoothstep(0.42, 0.62, noise(vec2(along * 2.2 + float(i) * 13.0, seed + 3.0)));
      float near = exp(-abs(dist) * 9.0);
      slope += f.xy * f.w * fade * near * tanh(clamp(dist * 260.0, -10.0, 10.0)); // clamped: software GPUs turn tanh of a big number into NaN
      crack += abs(f.w) * fade * exp(-dist * dist * 160000.0) * (0.4 + noise(n * 0.4));
    }
    float shade = 1.0 + dot(slope, light);

    // Newsprint: cloudy pulp, fine grain, a few dark and pale fibres.
    float cloud = fbm(n * 0.012) - 0.5, grain = noise(n * 0.9) - 0.5, fine = hash(floor(n * 1.2)) - 0.5;
    vec2 fibre = mat2(0.8, 0.6, -0.6, 0.8) * n;
    float specks = smoothstep(0.86, 0.95, noise(fibre * vec2(0.09, 0.5))) - smoothstep(0.88, 0.96, noise(fibre.yx * vec2(0.07, 0.45) + 90.0));
    vec3 paper = paperColor * (1.0 + 0.07 * cloud + 0.035 * grain + 0.03 * fine - 0.035 * specks);
    paper *= mix(vec3(1.0), vec3(1.0, 0.985, 0.95), clamp(cloud * 2.0 + 0.5, 0.0, 1.0));
    paper = mix(paper, inkColor, 0.055 * layers.b);

    // Highlighter, streaky along the stroke. On light paper it tints like ink
    // soaking in; on dark paper it has to sit on top.
    float bright = smoothstep(0.3, 0.6, dot(paperColor, vec3(0.3, 0.59, 0.11)));
    float mark = layers.g * (0.7 + 0.24 * noise(vec2(q.x * 0.01, q.y * 0.22) / unit) + 0.12 * grain + 0.2 * cloud);
    float rim = layers.g * (1.0 - textureLod(print, vec2(q.x, size.y - q.y) / size, 4.0).g); // ink pools at the edge
    float m = clamp(mark + rim * 0.5, 0.0, 1.0) * markAmount;
    vec3 marked = mix(mix(paper, markColor, 0.9), paper * markColor, bright);
    paper = mix(paper, marked, m);

    // Ink: slightly uneven, never fully solid, worn away on the folds.
    float ink = smoothstep(0.18, 0.82, layers.r + (noise(n * 0.8) - 0.5) * 0.22);
    ink *= 0.87 + 0.1 * noise(n * 0.25) - 0.12 * smoothstep(0.75, 1.0, noise(n * 0.7 + 30.0));
    ink *= 1.0 - clamp(crack * 3.0, 0.0, 0.65);
    vec3 inkHere = mix(inkColor, vec3(0.08), m * (1.0 - bright)); // dark letters on a mark over dark paper
    vec3 c = mix(paper, inkHere, ink);

    c *= shade;
    c += crack * 0.14;
    color = vec4(c, 1.0);
  }`;

  const LENS = NOISE + `
  uniform sampler2D page;
  uniform vec2 size, pageSize, focus, light;
  uniform float unit, margin, blur, zoom, grain, grainAmount, fringeAmount, vignette;

  void main() {
    vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
    vec2 d = (p - focus) / (1080.0 * unit);
    vec2 at = focus + (p - focus) / zoom + margin; // the same spot on the sheet of paper
    float away = length(d * vec2(0.62, 1.25));          // sharp zone is wider than it is tall
    float radius = blur * unit * smoothstep(0.09, 0.68, away);
    float fringe = 1.6 * unit * fringeAmount * smoothstep(0.15, 0.7, away); // colour edges, like a real lens
    vec2 out_ = away > 0.0 ? normalize(d) * fringe : vec2(0.0);

    vec3 sum = vec3(0.0);
    const int TAPS = 72;
    float lod = max(0.0, log2(radius * 0.3 + 0.001));
    for (int i = 0; i < TAPS; i++) {
      float r = sqrt((float(i) + 0.5) / float(TAPS)), a = float(i) * 2.399963;
      vec2 s = at + r * radius * vec2(cos(a), sin(a));
      vec2 uvR = (s + out_) / pageSize, uvG = s / pageSize, uvB = (s - out_) / pageSize;
      sum += vec3(textureLod(page, vec2(uvR.x, 1.0 - uvR.y), lod).r,
                  textureLod(page, vec2(uvG.x, 1.0 - uvG.y), lod).g,
                  textureLod(page, vec2(uvB.x, 1.0 - uvB.y), lod).b);
    }
    vec3 c = sum / float(TAPS);

    // Desk-lamp light from one side, darker corners, then film grain.
    vec2 v = (p / size - 0.5);
    c *= 1.0 + 0.16 * dot(v, -normalize(light));
    c *= 1.0 - vignette * smoothstep(0.3, 1.1, length(d * vec2(0.95, 0.8)));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.3);
    c *= 1.05;
    c += grainAmount * (hash(gl_FragCoord.xy + grain * 91.0) + hash(gl_FragCoord.yx + grain * 37.0) - 1.0);
    color = vec4(c, 1.0);
  }`;

  function createRenderer(canvas) {
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error("This browser does not support WebGL 2.");

    const program = (fragment) => {
      const prog = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(prog, shader);
      }
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      return prog;
    };
    const texture = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const paper = program(PAPER), lens = program(LENS);
    const printTex = texture(), frame = gl.createFramebuffer();

    function run(prog, tex, width, height, uniforms) {
      gl.useProgram(prog);
      gl.viewport(0, 0, width, height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [name, value] of Object.entries(uniforms)) {
        const at = gl.getUniformLocation(prog, name);
        if (typeof value === "number") gl.uniform1f(at, value);
        else if (name === "folds") gl.uniform4fv(at, value);
        else gl[`uniform${value.length}fv`](at, value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    return {
      // Makes one sheet of paper and keeps it on the graphics card.
      makeSheet(print, width, height, uniforms) {
        gl.bindTexture(gl.TEXTURE_2D, printTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print);
        gl.generateMipmap(gl.TEXTURE_2D);

        const sheet = texture();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet, 0);
        run(paper, printTex, width, height, uniforms);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, sheet);
        gl.generateMipmap(gl.TEXTURE_2D);
        return sheet;
      },
      // Photographs a sheet through the lens, onto the canvas.
      show: (sheet, uniforms) => run(lens, sheet, canvas.width, canvas.height, uniforms),
      remove: (sheet) => gl.deleteTexture(sheet),
    };
  }

  // ---------- Public ----------

  const renderers = new WeakMap();
  const printCanvas = document.createElement("canvas");
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value);

  // The fonts for other scripts are in their own stylesheets, added to the
  // page the first time a text needs them, so English pages stay light.
  const sheets = {};
  function loadSheet(name) {
    if (!name) return Promise.resolve();
    return (sheets[name] ||= new Promise((done) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = new URL(`fonts/${name}.css`, HOME).href;
      link.onload = link.onerror = () => done(); // if it is missing, the computer's own fonts are used
      (document.head || document.documentElement).append(link);
    }));
  }

  // Fonts must be loaded before the first page is measured. Pass the page
  // text as well when it is not English, so the fonts for its letters load.
  function ready(word = "", text = null) {
    const { script } = textFrom(text);
    const sample = "Aa" + word + word.toLocaleUpperCase();
    const families = [...new Set([...FONTS, ...script.serifs, script.sans])];
    return loadSheet(script.css).then(() => Promise.all(families.flatMap((family) =>
      [400, family === SANS || family === script.sans ? 800 : 700].map((weight) => document.fonts.load(`${weight} 40px "${family}"`, sample)))));
  }

  function rendererFor(canvas) {
    if (!renderers.has(canvas)) renderers.set(canvas, createRenderer(canvas));
    return renderers.get(canvas);
  }

  // Lays out and prints one page. Returns show(lens, zoom, grain), which draws it.
  function makePage(canvas, options) {
    const o = { ...options, word: options.word.trim() || DEFAULTS.word, text: textFrom(options.text) };
    const { seed, width, height } = o;
    const rng = random(seed);
    const kind = options.kind || (rng.chance(o.headlineShare) ? "headline" : "article");
    const serif = options.serif || (o.bodyFont !== "mixed" ? o.bodyFont : rng.pick(o.text.script.serifs));
    const unit = Math.min(width, height) / 1080;

    // Work on a slightly larger sheet so even the strongest blur never runs out of page.
    const margin = Math.ceil(52 * unit);
    const pageW = width + margin * 2, pageH = height + margin * 2;
    const reach = Math.hypot(pageW, pageH) * 0.62;

    // How much to enlarge or shrink the page: to a fixed word width if there is one, or so long words fit.
    const scaleFor = (hit) => (o.wordWidth ? o.wordWidth / hit.w : Math.min(1, (width * 0.74) / hit.w));
    const layout = (far) => layoutPage(random(`${seed}/layout`), o, unit, far, scaleFor, { kind, serif, line: options.line });
    let page = layout(reach * 1.4); // extra for the back side
    const scale = scaleFor(page.hit);
    if (scale < 0.75) page = layout((reach * 1.4) / scale); // a shrunken page shows more of its surroundings
    const tilt = rng.range(-1, 1) * o.tilt * (kind === "final" ? 0.5 : 1) * Math.PI / 180;
    const sharpness = 1.5; // print is drawn larger than needed, then scaled down
    printCanvas.width = Math.round(pageW * sharpness);
    printCanvas.height = Math.round(pageH * sharpness);
    const focus = [width * o.focusX, height * o.focusY];
    const pageFocus = focus.map((v) => v + margin);
    paintPrint(printCanvas, rng, page,
      { x: pageFocus[0] * sharpness, y: pageFocus[1] * sharpness }, scale * sharpness, tilt, reach / scale, o.highlightStyle);

    const angle = rng.range(0, Math.PI * 2), light = [Math.cos(angle), Math.sin(angle)];
    const folds = [];
    for (let i = 0; i < 10; i++) {
      const a = rng.range(0, Math.PI);
      folds.push(Math.cos(a), Math.sin(a), rng.range(-0.85, 0.85), rng.range(0.03, 0.12) * (rng.chance(0.5) ? 1 : -1) * o.folds);
    }

    const paper = PAPERS[o.paper] || { colors: [isColor(o.paper) ? o.paper : PAPERS.newsprint.colors[0]] };
    const paperColor = rng.pick(paper.colors);
    const ink = isColor(o.ink) ? o.ink : paper.ink
      || (rgb(paperColor).reduce((a, b) => a + b) > 1.2 ? "#161414" : "#e8e3d6"); // own paper colour: dark or light ink
    const renderer = rendererFor(canvas);
    const noiseSeed = rng.range(0, 100);
    const sheet = renderer.makeSheet(printCanvas, pageW, pageH, {
      seed: noiseSeed, unit, light, folds,
      size: [pageW, pageH], focus: pageFocus,
      bend: [rng.range(-0.05, 0.05), rng.range(-0.05, 0.05)],
      paperColor: rgb(paperColor), inkColor: rgb(ink),
      markColor: rgb(isColor(o.highlight) ? o.highlight : DEFAULTS.highlight), markAmount: o.highlightStrength,
    });
    return {
      bytes: pageW * pageH * 4 * 1.34,
      show(lens, zoom = 1, grain = 0) {
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        renderer.show(sheet, {
          unit, light, margin, focus, zoom,
          blur: Math.min(40, Math.max(0, lens.blur)), fringeAmount: lens.fringe, vignette: lens.vignette, grainAmount: lens.grain,
          size: [width, height], pageSize: [pageW, pageH], grain: noiseSeed + grain,
        });
      },
      remove: () => renderer.remove(sheet),
    };
  }

  function drawPage(canvas, options = {}) {
    const settings = { ...DEFAULTS, ...options };
    const page = makePage(canvas, settings);
    page.show(settings);
    page.remove();
  }

  const MEMORY = 400e6; // bytes of graphics memory for finished pages
  const same = (a, b) => (a && typeof a === "object" ? JSON.stringify(a) === JSON.stringify(b) : a === b);

  // The whole effect. drawAt(time) depends on nothing but the settings and the
  // time, so it can be played, scrubbed or rendered frame by frame.
  function createAnimation(canvas, options = {}) {
    const settings = { ...DEFAULTS };
    const pages = new Map(); // finished pages, oldest first
    let plan, wordWidth, holdFrom, frames, pageOfFrame, used = 0, run = 0;

    function drop(i) {
      if (!pages.has(i)) return;
      used -= pages.get(i).bytes;
      pages.get(i).remove();
      pages.delete(i);
    }
    const clear = () => [...pages.keys()].forEach(drop);

    // Works out which page shows on which frame.
    function time() {
      const { fps, cuts, pagesPerSecond, hold, rhythm } = settings;
      const fast = cuts / Math.max(0.1, pagesPerSecond); // seconds of flicking pages
      holdFrom = Math.max(1, Math.round(fast * fps));
      frames = holdFrom + Math.max(1, Math.round(hold * fps));
      // "faster" starts with long pages and ends with short ones (4 times shorter); "slower" the other way round.
      const ease = (x) => (rhythm === "faster" ? 1.6 * x - 0.6 * x * x : rhythm === "slower" ? 0.4 * x + 0.6 * x * x : x);
      pageOfFrame = new Int32Array(holdFrom);
      for (let i = 0; i < cuts; i++) pageOfFrame.fill(i, Math.round(ease(i / cuts) * holdFrom));
    }

    function set(changes) {
      const changed = Object.keys(changes).filter((key) => key in DEFAULTS && changes[key] !== undefined && !same(changes[key], settings[key]));
      for (const key of changed) settings[key] = changes[key];
      settings.cuts = Math.max(1, Math.round(settings.cuts));
      time();
      if (plan && changed.every((key) => LIVE.includes(key) || key === "headline")) {
        if (changed.includes("headline")) { // only the last page needs making again
          run++;
          plan[settings.cuts].line = settings.headline;
          drop(settings.cuts);
        }
        return;
      }

      run++; // stops a prepare() that is still busy with the old settings
      clear();
      wordWidth = 0;
      // Decide what is on each page up front, so neighbours always differ.
      const { seed, cuts, headline, headlineShare, bodyFont } = settings, text = textFrom(settings.text);
      const rng = random(`${seed}/plan`);
      const nextSerif = bodyFont !== "mixed" ? () => bodyFont : deck(rng, text.script.serifs);
      const nextLine = { article: deck(rng, text.keySentences), headline: deck(rng, text.keyHeadlines) };
      plan = Array.from({ length: cuts + 1 }, (_, i) => {
        const kind = i === cuts ? "final" : i === cuts - 1 || !rng.chance(headlineShare) ? "article" : "headline";
        return { seed: `${seed}/${i}`, kind, serif: nextSerif(), line: kind === "final" ? headline : nextLine[kind]() };
      });
    }
    set(options);

    // The word is equally wide on every page, so only the paper around it seems to move.
    function measureWord() {
      const { word, width, height, wordSize } = settings, { serifs } = textFrom(settings.text).script;
      const style = { family: serifs[0], weight: 700, size: wordSize * Math.min(width, height) / 1080 };
      if (serifs[0] !== SERIFS[0]) style.fallback = `, "${SERIFS[0]}"`; // for a word in Latin letters
      return Math.max(4, Math.min(width * 0.92, widthOf(word.trim() || DEFAULTS.word, style)));
    }

    function pageAt(i) {
      if (!pages.has(i)) {
        wordWidth ||= measureWord(); // the fonts are loaded by now
        const page = makePage(canvas, { ...settings, ...plan[i], wordWidth });
        for (const old of pages.keys()) {
          if (used + page.bytes <= MEMORY) break;
          drop(old);
        }
        pages.set(i, page);
        used += page.bytes;
      }
      return pages.get(i);
    }

    function drawAt(seconds) {
      const frame = Math.min(frames - 1, Math.max(0, Math.floor(seconds * settings.fps + 1e-4)));
      if (frame < holdFrom) return pageAt(pageOfFrame[frame]).show(settings);
      // Last page: a slow push towards the word that eases to a stop.
      const t = (frame - holdFrom) / Math.max(1, frames - 1 - holdFrom);
      pageAt(settings.cuts).show(settings, 1 + settings.push * (1 - (1 - t) ** 2), frame - holdFrom);
    }

    // Loads the fonts for every letter the pages can use.
    function loadFonts() {
      const { word, headline } = settings, text = textFrom(settings.text);
      const all = ["keyHeadlines", "keySentences", "headlines", "sentences", "sections", "bylines"].flatMap((key) => text[key]);
      return ready(word + headline + all.join(""), settings.text);
    }

    // Draws every page once so playback is smooth. The last page comes first,
    // so there is something to look at. Resolves to false if the pages changed
    // or the film was closed meanwhile.
    async function prepare(onProgress = () => {}) {
      const mine = ++run, { cuts } = settings;
      await loadFonts();
      for (let i = 0; i <= cuts && mine === run; i++) {
        const next = (cuts + i) % (cuts + 1);
        if (pages.has(next)) continue;
        pageAt(next);
        onProgress(i + 1, cuts + 1);
        await new Promise((done) => setTimeout(done));
      }
      return mine === run;
    }

    return {
      settings, set, prepare, drawAt, loadFonts,
      get frames() { return frames; },
      get duration() { return frames / settings.fps; },
      // The moments a new page appears, in seconds. The last one is the final page.
      get cutTimes() {
        const times = [];
        pageOfFrame.forEach((page, frame) => { if (!frame || page !== pageOfFrame[frame - 1]) times.push(frame / settings.fps); });
        return [...times, holdFrom / settings.fps];
      },
      close() { run++; clear(); },
    };
  }

  window.MatchCut = { DEFAULTS, PAPERS, FONTS, SCRIPTS, ready, drawPage, createAnimation, findWord, random, scriptOf: (text) => textFrom(text).script };
})();
