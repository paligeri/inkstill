// Paper sounds, from real recordings (all CC0, see docs/SOUND_CREDITS.md).
//
//   const [left, right] = PaperSounds.make(film.cutTimes, film.duration, { sound: "flick", seed: 1, volume: 0.8 })
//
// Returns two channels of 48 kHz audio with a page sound at every page change,
// or null for no sound. The same settings always give the same sound, so a
// video can be rebuilt exactly. sound: "own" plays your own recording (sample:
// { channels: [Float32Array, ...], rate }, see decode) at every change instead.
//
// The recordings live in sound-data.js as raw 16-bit audio. They are decoded
// here by hand, not by the browser, so every browser gives identical samples.
(() => {
  "use strict";

  const RATE = 48000;

  // Names for the groups in sound-data.js. A group missing from the data is left out.
  const LABELS = {
    flick: "Crisp flick",
    page: "Soft book page",
    turn: "Full page turn",
    rustle: "Page rustle",
    thud: "Heavy book",
  };
  const DATA = window.SOUND_DATA || { rate: RATE, styles: {} };
  const STYLES = {};
  for (const key of Object.keys(LABELS)) if (DATA.styles[key]?.length) STYLES[key] = { label: LABELS[key] };

  // Base64 -> 16-bit little-endian numbers -> floats from -1 to 1. Done once per recording.
  const decoded = {};
  function variants(key) {
    return (decoded[key] ??= DATA.styles[key].map(({ anchor, pcm }) => {
      const text = atob(pcm), samples = new Float32Array(text.length >> 1);
      for (let i = 0; i < samples.length; i++) {
        const v = text.charCodeAt(2 * i) | (text.charCodeAt(2 * i + 1) << 8);
        samples[i] = (v > 32767 ? v - 65536 : v) / 32768;
      }
      return { anchor, samples };
    }));
  }

  // Smooth curve through four neighbouring samples; sounds cleaner than a straight line when changing pitch.
  function cubic(s, x) {
    const j = Math.floor(x), f = x - j;
    const a = s[j - 1] || 0, b = s[j] || 0, c = s[j + 1] || 0, d = s[j + 2] || 0;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  // Adds one recording so that its landing moment sits on `at` (seconds).
  function addRecording(out, at, { anchor, samples }, rate, pitch, level) {
    const step = (rate / RATE) * pitch;
    const first = Math.round(at * RATE) - Math.round(anchor / step);
    const count = Math.floor((samples.length - 1) / step);
    for (let i = Math.max(0, -first); i < count; i++) {
      if (first + i >= out.length) break;
      out[first + i] += level * cubic(samples, i * step);
    }
  }

  // Your own recording at every page change, slightly different in pitch and loudness each time.
  function addSample(out, at, sample, rng, strength) {
    const source = sample.channels[0], other = sample.channels[1] || source;
    const pitch = rng.range(0.94, 1.06), step = (sample.rate / RATE) * pitch, level = strength * rng.range(0.8, 1.1);
    const start = Math.round(at * RATE), length = Math.min(source.length, sample.rate) / step;
    for (let i = 0; i < length; i++) {
      const x = i * step, j = Math.floor(x), f = x - j;
      const value = ((source[j] + (source[j + 1] - source[j] || 0) * f) + (other[j] + (other[j + 1] - other[j] || 0) * f)) / 2;
      if (start + i < out.length && start + i >= 0) out[start + i] += level * (value || 0);
    }
  }

  function make(cutTimes, duration, { sound = "flick", seed = 1, volume = 0.8, sample = null } = {}) {
    const length = Math.ceil(duration * RATE);
    if ((!STYLES[sound] && sound !== "own") || (sound === "own" && !sample) || volume <= 0) return null;
    const rng = MatchCut.random(`${seed}/${sound}/sound`);
    const mono = new Float32Array(length);
    const clips = sound === "own" ? null : variants(sound);
    let previous = -1;

    cutTimes.forEach((time, i) => {
      const last = i === cutTimes.length - 1;
      if (!clips) return addSample(mono, time, sample, rng, last ? 1.45 : i === 0 ? 1.1 : 1);
      // Any recording except the one just used, so no two page changes sound the same.
      const pick = clips.length > 1 ? (previous + 1 + Math.floor(rng.next() * (clips.length - 1))) % clips.length : 0;
      previous = pick;
      const pitch = rng.range(0.96, 1.04), level = 10 ** (rng.range(-2, 2) / 20) * (last ? 1.3 : 1);
      addRecording(mono, time, clips[pick], DATA.rate, pitch, level);
    });

    // A small room: a few quiet echoes, different on each side, for width.
    const left = new Float32Array(length), right = new Float32Array(length);
    const echoes = [[0.0071, 0.2, 0.0113, 0.17], [0.0167, 0.12, 0.0139, 0.13], [0.0263, 0.07, 0.0311, 0.06]];
    let soft = 0;
    for (let i = 0; i < length; i++) {
      soft += (mono[i] - soft) * 0.35; // echoes are duller than the sound itself
      left[i] += mono[i];
      right[i] += mono[i];
      for (const [dl, gl, dr, gr] of echoes) {
        const l = i + Math.round(dl * RATE), r = i + Math.round(dr * RATE);
        if (l < length) left[l] += soft * gl;
        if (r < length) right[r] += soft * gr;
      }
    }

    // Quiet down only if many pages pile up, round off any peaks (never above 0.9), and fade the very end.
    let peak = 1e-9;
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    const gain = clips ? Math.min(1, 1.2 / peak) : 0.9 / peak * 1.1, fade = Math.round(0.02 * RATE), loud = Math.min(1, volume);
    for (const channel of [left, right]) {
      for (let i = 0; i < length; i++) {
        const end = Math.min(1, (length - i) / fade);
        channel[i] = (clips ? 0.9 * Math.tanh((channel[i] * gain) / 0.9) : Math.tanh(channel[i] * gain) * 0.8) * end * loud;
      }
    }
    return [left, right];
  }

  // Your own recording, from the bytes of any sound file the browser can read, in the shape make() takes.
  async function decode(bytes) {
    const decoded = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes);
    return { rate: decoded.sampleRate, channels: Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)) };
  }

  window.PaperSounds = { RATE, STYLES, make, decode };
})();
