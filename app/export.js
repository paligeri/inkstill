// Turns the animation into an MP4 video inside the browser: no upload, no
// server, no library. The browser's own encoder (WebCodecs) compresses the
// pictures to H.264 and the sound to AAC; the small writer below packs them
// into an .mp4 file.
//
//   const { mp4, wav, note } = await VideoExport.make({ settings, quality: "high", onProgress })
//
// Browsers that cannot encode AAC (Firefox, for now) get a silent MP4 and the
// sound as a separate WAV file.
(() => {
  "use strict";

  // ---------- Bytes ----------

  const u8 = (n) => Uint8Array.of(n);
  const u16 = (n) => Uint8Array.of(n >> 8, n);
  const u24 = (n) => Uint8Array.of(n >> 16, n >> 8, n);
  const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
  const i32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n); return b; };
  const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const zeros = (n) => new Uint8Array(n);

  function join(parts) {
    const flat = parts.flat(Infinity).filter(Boolean);
    const out = new Uint8Array(flat.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const p of flat) { out.set(p, at); at += p.length; }
    return out;
  }

  // An MP4 file is a tree of "boxes": 4 bytes of size, 4 letters of type, then contents.
  const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), ascii(type), body]); };
  const fullBox = (type, version, flags, ...parts) => box(type, u8(version), u24(flags), ...parts);
  const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32);

  // Run-length lists: [[count, value], ...]
  function runs(values) {
    const out = [];
    for (const v of values) {
      if (out.length && out.at(-1)[1] === v) out.at(-1)[0]++;
      else out.push([1, v]);
    }
    return out;
  }

  // One track: video or sound. samples = [{ size, duration, offset?, key? }] in decode order.
  function trak({ id, video, timescale, samples, chunkOffset, movieDuration, entry, width = 0, height = 0 }) {
    const duration = samples.reduce((sum, s) => sum + s.duration, 0);
    const stts = runs(samples.map((s) => s.duration));
    const offsets = samples.map((s) => s.offset || 0);
    const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
    const stbl = box("stbl",
      fullBox("stsd", 0, 0, u32(1), entry),
      fullBox("stts", 0, 0, u32(stts.length), stts.map(([n, d]) => [u32(n), u32(d)])),
      offsets.some(Boolean) && fullBox("ctts", 1, 0, u32(runs(offsets).length), runs(offsets).map(([n, o]) => [u32(n), i32(o)])),
      video && keys.length < samples.length && fullBox("stss", 0, 0, u32(keys.length), keys.map(u32)),
      fullBox("stsc", 0, 0, u32(1), u32(1), u32(samples.length), u32(1)),
      fullBox("stsz", 0, 0, u32(0), u32(samples.length), samples.map((s) => u32(s.size))),
      fullBox("stco", 0, 0, u32(1), u32(chunkOffset)));
    return box("trak",
      fullBox("tkhd", 0, 3, u32(0), u32(0), u32(id), u32(0), u32(movieDuration), zeros(8),
        u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), MATRIX, u32(width * 0x10000), u32(height * 0x10000)),
      // The sound encoder pads the end a little; this edit list cuts it to the video's length.
      !video && box("edts", fullBox("elst", 0, 0, u32(1), u32(movieDuration), u32(0), u16(1), u16(0))),
      box("mdia",
        fullBox("mdhd", 0, 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0)),
        fullBox("hdlr", 0, 0, u32(0), ascii(video ? "vide" : "soun"), zeros(12), ascii(video ? "VideoHandler\0" : "SoundHandler\0")),
        box("minf",
          video ? fullBox("vmhd", 0, 1, zeros(8)) : fullBox("smhd", 0, 0, zeros(4)),
          box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1))),
          stbl)));
  }

  // MPEG-4 descriptors, used inside the sound track's description.
  const descriptor = (tag, ...parts) => { const body = join(parts); return join([u8(tag), Uint8Array.of(0x80, 0x80, 0x80, body.length), body]); };

  // Packs encoded pictures and sound into one .mp4 file, with the index at the front
  // so it can start playing before it has fully loaded.
  function writeMp4({ width, height, fps, video, videoConfig, audio, audioConfig, bitrate }) {
    const VIDEO_SCALE = 90000, AUDIO_SCALE = 48000;
    const tick = Math.round(VIDEO_SCALE / fps);
    const videoSamples = video.map((chunk, i) => ({
      size: chunk.data.length, duration: tick, key: chunk.key,
      offset: Math.round((chunk.timestamp * VIDEO_SCALE) / 1e6) - i * tick, // differs from 0 only if frames were reordered
    }));
    const audioSamples = (audio || []).map((chunk) => ({ size: chunk.data.length, duration: Math.round((chunk.duration * AUDIO_SCALE) / 1e6) || 1024 }));
    const movieDuration = Math.round((video.length / fps) * 1000);

    const avc1 = box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000),
      u32(0), u16(1), zeros(32), u16(0x18), u16(0xffff), box("avcC", new Uint8Array(videoConfig.description)));
    const asc = audioConfig?.description ? new Uint8Array(audioConfig.description) : Uint8Array.of(0x11, 0x90); // AAC-LC, 48 kHz, stereo
    const mp4a = box("mp4a", zeros(6), u16(1), zeros(8), u16(2), u16(16), u16(0), u16(0), u32(AUDIO_SCALE * 0x10000),
      fullBox("esds", 0, 0, descriptor(3, u16(0), u8(0),
        descriptor(4, u8(0x40), u8(0x15), u24(0), u32(bitrate), u32(bitrate), descriptor(5, asc)),
        descriptor(6, u8(2)))));

    const ftyp = box("ftyp", ascii("isom"), u32(512), ascii("isom"), ascii("iso2"), ascii("avc1"), ascii("mp41"));
    const videoBytes = video.reduce((sum, c) => sum + c.data.length, 0);
    const moov = (start) => box("moov",
      fullBox("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(movieDuration), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(audio ? 3 : 2)),
      trak({ id: 1, video: true, timescale: VIDEO_SCALE, samples: videoSamples, chunkOffset: start, movieDuration, entry: avc1, width, height }),
      audio && trak({ id: 2, video: false, timescale: AUDIO_SCALE, samples: audioSamples, chunkOffset: start + videoBytes, movieDuration, entry: mp4a }));
    const start = ftyp.length + moov(0).length + 8; // the index is the same size whatever the offsets
    const media = [...video, ...(audio || [])].map((c) => c.data);
    const mdatSize = 8 + media.reduce((sum, d) => sum + d.length, 0);
    return new Blob([ftyp, moov(start), u32(mdatSize), ascii("mdat"), ...media], { type: "video/mp4" });
  }

  // ---------- WAV ----------

  function writeWav(channels, rate) {
    const n = channels[0].length, data = new DataView(new ArrayBuffer(44 + n * 4));
    const text = (at, s) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); data.setUint32(4, 36 + n * 4, true); text(8, "WAVEfmt ");
    data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true);
    data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true);
    text(36, "data"); data.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 2; c++) data.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, channels[c][i])) * 32767, true);
    }
    return new Blob([data], { type: "audio/wav" });
  }

  // ---------- Encoding ----------

  // H.264 levels: the smallest one that allows this size and frame rate.
  // [level, most 16×16 blocks per picture, most blocks per second]
  const LEVELS = [[0x28, 8192, 245760], [0x2a, 8704, 522240], [0x32, 22080, 589824], [0x33, 36864, 983040], [0x34, 36864, 2073600]];
  const QUALITY = { standard: 0.08, high: 0.15, best: 0.28 }; // bits per pixel per frame

  // What a quality setting means in bits per second.
  const bitrateOf = (width, height, fps, quality) => Math.round(width * height * fps * (QUALITY[quality] || QUALITY.high));

  async function videoConfig(width, height, fps, quality) {
    const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
    const bitrate = bitrateOf(width, height, fps, quality);
    for (const [level, size, rate] of LEVELS) {
      if (blocks > size || blocks * fps > rate) continue;
      for (const profile of ["6400", "4d00", "4200"]) { // high, main, baseline
        const config = { codec: `avc1.${profile}${level.toString(16)}`, width, height, framerate: fps, bitrate, avc: { format: "avc" }, latencyMode: "quality" };
        if ((await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) return config;
      }
    }
    throw new Error(`This browser cannot make ${width} × ${height} video at ${fps} frames per second.`);
  }

  const AUDIO = { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 };
  const canAac = async () => typeof AudioEncoder !== "undefined" && !!(await AudioEncoder.isConfigSupported(AUDIO).catch(() => ({}))).supported;

  async function encodeAudio(channels) {
    const chunks = [];
    let config, failure;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig) config = meta.decoderConfig;
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ data, duration: chunk.duration, timestamp: chunk.timestamp });
      },
      error: (e) => { failure = e; },
    });
    encoder.configure(AUDIO);
    const step = 4800;
    for (let at = 0; at < channels[0].length; at += step) {
      const n = Math.min(step, channels[0].length - at), planar = new Float32Array(n * 2);
      planar.set(channels[0].subarray(at, at + n), 0);
      planar.set(channels[1].subarray(at, at + n), n);
      const data = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / 48000) * 1e6), data: planar });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
    encoder.close();
    if (failure) throw failure;
    return { chunks, config };
  }

  const supported = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

  // Runs work(film, canvas) on a film of its own, then gives its graphics memory back.
  async function withFilm(settings, work) {
    const canvas = document.createElement("canvas");
    const film = MatchCut.createAnimation(canvas, settings);
    try {
      await film.loadFonts();
      return await work(film, canvas);
    } finally {
      film.close();
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }

  // Renders every frame at full size, encodes it, and returns the files.
  async function make({ settings, quality = "high", sample = null, onProgress = () => {}, signal }) {
    if (!supported()) throw new Error("This browser cannot make videos. Try a recent Chrome, Edge or Safari.");
    const { width, height, fps } = settings;
    return withFilm(settings, async (film, canvas) => {
      const config = await videoConfig(width, height, fps, quality);
      const video = [];
      let decoderConfig, failure;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (meta?.decoderConfig) decoderConfig = meta.decoderConfig;
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          video.push({ data, key: chunk.type === "key", timestamp: chunk.timestamp });
        },
        error: (e) => { failure = e; },
      });
      encoder.configure(config);

      for (let f = 0; f < film.frames; f++) {
        if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
        if (failure) throw failure;
        film.drawAt(f / fps);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
        encoder.encode(frame, { keyFrame: f % fps === 0 }); // a key frame every second makes the video easy to scrub
        frame.close();
        while (encoder.encodeQueueSize > 3) await new Promise((done) => setTimeout(done, 1));
        onProgress((f + 1) / film.frames);
      }
      await encoder.flush();
      encoder.close();
      if (failure) throw failure;

      const channels = PaperSounds.make(film.cutTimes, film.duration, { ...settings, sample });
      let audio = null, audioConfig = null, wav = null, note = "";
      if (channels && (await canAac())) ({ chunks: audio, config: audioConfig } = await encodeAudio(channels));
      else if (channels) {
        wav = writeWav(channels, PaperSounds.RATE);
        note = "This browser cannot put sound into MP4 files, so the sound comes as a separate WAV file.";
      }
      const mp4 = writeMp4({ width, height, fps, video, videoConfig: decoderConfig, audio, audioConfig, bitrate: AUDIO.bitrate });
      return { mp4, wav, note };
    });
  }

  // The last frame as a full-size PNG picture.
  function still(settings) {
    return withFilm(settings, (film, canvas) => {
      film.drawAt(film.duration);
      return new Promise((done) => canvas.toBlob(done, "image/png"));
    });
  }

  window.VideoExport = { supported, make, still, writeWav, canAac, QUALITY, AUDIO, bitrateOf };
})();
