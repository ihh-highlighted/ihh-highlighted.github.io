// exporter.js - makes the video file, on this device. Nothing is uploaded.
// Normal way: every picture is drawn and encoded one by one (WebCodecs), with the song as AAC sound, into an MP4.
// If a device cannot do that, the video is recorded in real time instead.

// ---------------------------------------------------------------------
// SimpleMp4: tiny built-in MP4 writer (H.264 video + optional AAC audio).
// Writes a normal "fast-start" MP4: header with the real duration first,
// constant frame rate, interleaved samples. No external library needed.
// ---------------------------------------------------------------------
const SimpleMp4 = (() => {
  const te = new TextEncoder();
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const u16 = (n) => [(n >>> 8) & 255, n & 255];

  function concat(parts) {
    let len = 0;
    const arrs = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
    arrs.forEach((a) => (len += a.length));
    const out = new Uint8Array(len);
    let o = 0;
    arrs.forEach((a) => {
      out.set(a, o);
      o += a.length;
    });
    return out;
  }
  function box(type, parts) {
    const body = concat(parts);
    const out = new Uint8Array(8 + body.length);
    new DataView(out.buffer).setUint32(0, out.length);
    out.set(te.encode(type), 4);
    out.set(body, 8);
    return out;
  }
  function fullBox(type, version, flags, parts) {
    return box(type, [[version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts]);
  }
  function u32list(list) {
    const out = new Uint8Array(list.length * 4);
    const dv = new DataView(out.buffer);
    for (let i = 0; i < list.length; i++) dv.setUint32(i * 4, list[i] >>> 0);
    return out;
  }
  const MATRIX = [].concat(u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000));

  function rle(values) {
    const out = [];
    for (let i = 0; i < values.length; ) {
      let j = i;
      while (j < values.length && values[j] === values[i]) j++;
      out.push([j - i, values[i]]);
      i = j;
    }
    return out;
  }

  function descLen(n) {
    return n < 128 ? [n] : [0x80 | (n >> 7), n & 127];
  }
  function esds(asc, channels) {
    const dsi = [0x05, ...descLen(asc.length), ...asc];
    const dcd = [0x04, ...descLen(13 + dsi.length), 0x40, 0x15, 0, 0, 0, ...u32(0), ...u32(0), ...dsi];
    const slc = [0x06, 0x01, 0x02];
    const es = [0x03, ...descLen(3 + dcd.length + slc.length), 0, 0, 0, ...dcd, ...slc];
    return fullBox('esds', 0, 0, [es]);
  }

  class Track {
    constructor(kind, timescale) {
      this.kind = kind;
      this.timescale = timescale;
      this.samples = []; // {data, dur, key, time(sec)}
      this.description = null;
      this.sampleRate = 0;
      this.channels = 0;
    }
    get durationTicks() {
      return this.samples.reduce((a, s) => a + s.dur, 0);
    }
  }

  class Writer {
    constructor(opts) {
      this.width = opts.width;
      this.height = opts.height;
      this.fps = opts.fps;
      this.video = new Track('video', 90000);
      this.audio = null;
      this._vTs = []; // video timestamps (us), turned into durations at finalize
    }

    setVideoDescription(description) {
      if (description && !this.video.description) this.video.description = description;
    }

    addVideo(data, isKey, timestampUs, description) {
      if (description && !this.video.description) this.video.description = description;
      this.video.samples.push({ data, dur: 0, key: !!isKey, time: timestampUs / 1e6 });
      this._vTs.push(timestampUs);
    }

    addAudio(data, timestampUs, durationUs, cfg) {
      if (!this.audio) {
        this.audio = new Track('audio', cfg.sampleRate);
        this.audio.sampleRate = cfg.sampleRate;
        this.audio.channels = cfg.channels;
        this.audio.description = cfg.description;
      }
      const dur = Math.max(1, Math.round((durationUs * cfg.sampleRate) / 1e6));
      this.audio.samples.push({ data, dur, key: true, time: timestampUs / 1e6 });
    }

    hasVideo() {
      return this.video.samples.length > 0 && !!this.video.description;
    }

    // Encoders may emit B-frames: frames come out in DECODE order but each chunk's
    // timestamp is its DISPLAY time, so the timestamps are not increasing. A plain
    // "next timestamp - this timestamp" then gives wrong / negative durations, and
    // strict decoders (Instagram, editors) show a frozen first frame and green blocks.
    // Fix: decode times (DTS) = the display times sorted, which always increase;
    // the difference (display - decode) goes in a 'ctts' box, and an edit list
    // makes the video start exactly at 0.
    _videoDurations() {
      const pts = this._vTs.map((t) => Math.round((t * 90000) / 1e6)); // display time, decode order
      const n = pts.length;
      const dts = pts.slice().sort((a, b) => a - b);
      const samples = this.video.samples;

      let reordered = false;
      let minOff = 0;
      const off = pts.map((p, i) => {
        const o = p - dts[i];
        if (o !== 0) reordered = true;
        if (o < minOff) minOff = o;
        return o;
      });
      this.video.ctsShift = reordered ? -minOff : 0; // keep every offset >= 0
      this.video.cts = reordered ? off.map((o) => o + this.video.ctsShift) : null;
      if (reordered) console.info('Encoder used B-frames: writing reorder info (ctts/elst).');

      for (let i = 0; i < n; i++) {
        samples[i].dur = i + 1 < n ? Math.max(1, dts[i + 1] - dts[i]) : (i > 0 ? samples[i - 1].dur : Math.round(90000 / this.fps));
        samples[i].time = dts[i] / 90000; // interleave by decode time
      }
    }

    _stbl(track, offsets) {
      const n = track.samples.length;
      let entry;
      if (track.kind === 'video') {
        const avcC = box('avcC', [new Uint8Array(track.description)]);
        entry = box('avc1', [
          [0, 0, 0, 0, 0, 0, 0, 1], // reserved + data_reference_index
          [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // pre_defined / reserved
          u16(this.width), u16(this.height),
          u32(0x00480000), u32(0x00480000), u32(0), u16(1),
          new Array(32).fill(0), // compressor name
          u16(0x0018), u16(0xffff),
          avcC,
        ]);
      } else {
        entry = box('mp4a', [
          [0, 0, 0, 0, 0, 0, 0, 1],
          [0, 0, 0, 0, 0, 0, 0, 0], // version, revision, vendor
          u16(track.channels), u16(16), u16(0), u16(0),
          u32(track.sampleRate * 65536 > 0xffffffff ? 0 : track.sampleRate * 65536),
          esds(new Uint8Array(track.description), track.channels),
        ]);
      }
      const stsd = fullBox('stsd', 0, 0, [u32(1), entry]);

      const runs = rle(track.samples.map((s) => s.dur));
      const sttsParts = [u32(runs.length)];
      runs.forEach(([c, d]) => sttsParts.push(u32(c), u32(d)));
      const stts = fullBox('stts', 0, 0, sttsParts);

      const parts = [stsd, stts];
      if (track.kind === 'video' && track.cts) {
        const cr = rle(track.cts);
        const cParts = [u32(cr.length)];
        cr.forEach(([c, o]) => cParts.push(u32(c), u32(o)));
        parts.push(fullBox('ctts', 0, 0, cParts));
      }
      if (track.kind === 'video') {
        const keys = [];
        track.samples.forEach((s, i) => s.key && keys.push(i + 1));
        parts.push(fullBox('stss', 0, 0, [u32(keys.length), u32list(keys)]));
      }
      parts.push(fullBox('stsc', 0, 0, [u32(1), u32(1), u32(1), u32(1)])); // one sample per chunk
      parts.push(fullBox('stsz', 0, 0, [u32(0), u32(n), u32list(track.samples.map((s) => s.data.length))]));
      parts.push(fullBox('stco', 0, 0, [u32(n), u32list(offsets)]));
      return box('stbl', parts);
    }

    _trak(track, id, offsets) {
      const durMovie = Math.round((track.durationTicks / track.timescale) * 1000);
      const isVideo = track.kind === 'video';
      const tkhd = fullBox('tkhd', 0, 3, [
        u32(0), u32(0), u32(id), u32(0), u32(durMovie),
        [0, 0, 0, 0, 0, 0, 0, 0],
        u16(0), u16(0), u16(isVideo ? 0 : 0x0100), u16(0),
        MATRIX,
        u32(isVideo ? this.width * 65536 : 0), u32(isVideo ? this.height * 65536 : 0),
      ]);
      const mdhd = fullBox('mdhd', 0, 0, [u32(0), u32(0), u32(track.timescale), u32(track.durationTicks), u16(0x55c4), u16(0)]);
      const hdlr = fullBox('hdlr', 0, 0, [
        u32(0), te.encode(isVideo ? 'vide' : 'soun'), u32(0), u32(0), u32(0),
        te.encode(isVideo ? 'VideoHandler\0' : 'SoundHandler\0'),
      ]);
      const mediaHeader = isVideo
        ? fullBox('vmhd', 0, 1, [u16(0), u16(0), u16(0), u16(0)])
        : fullBox('smhd', 0, 0, [u16(0), u16(0)]);
      const dinf = box('dinf', [fullBox('dref', 0, 0, [u32(1), fullBox('url ', 0, 1, [])])]);
      const minf = box('minf', [mediaHeader, dinf, this._stbl(track, offsets)]);
      const mdia = box('mdia', [mdhd, hdlr, minf]);
      if (isVideo && track.ctsShift > 0) {
        const elst = fullBox('elst', 0, 0, [u32(1), u32(durMovie), u32(track.ctsShift), u16(1), u16(0)]);
        return box('trak', [tkhd, box('edts', [elst]), mdia]);
      }
      return box('trak', [tkhd, mdia]);
    }

    _moov(offsetsV, offsetsA) {
      const vDur = Math.round((this.video.durationTicks / this.video.timescale) * 1000);
      const aDur = this.audio ? Math.round((this.audio.durationTicks / this.audio.timescale) * 1000) : 0;
      const mvhd = fullBox('mvhd', 0, 0, [
        u32(0), u32(0), u32(1000), u32(Math.max(vDur, aDur)),
        u32(0x00010000), u16(0x0100), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        MATRIX,
        new Array(24).fill(0),
        u32(this.audio ? 3 : 2),
      ]);
      const traks = [this._trak(this.video, 1, offsetsV)];
      if (this.audio) traks.push(this._trak(this.audio, 2, offsetsA));
      return box('moov', [mvhd, ...traks]);
    }

    // Returns a Blob containing the finished .mp4
    finalize() {
      if (!this.hasVideo()) throw new Error('No video was encoded.');
      this._videoDurations();

      const ftyp = box('ftyp', [te.encode('isom'), u32(512), te.encode('isom'), te.encode('iso2'), te.encode('avc1'), te.encode('mp41')]);

      // interleave video/audio samples by time so editors can stream the file
      const order = [];
      this.video.samples.forEach((s, i) => order.push({ t: s.time, tr: 0, i }));
      if (this.audio) this.audio.samples.forEach((s, i) => order.push({ t: s.time, tr: 1, i }));
      order.sort((a, b) => a.t - b.t || a.tr - b.tr);

      const zeroV = new Array(this.video.samples.length).fill(0);
      const zeroA = this.audio ? new Array(this.audio.samples.length).fill(0) : [];
      const moovSize = this._moov(zeroV, zeroA).length; // sizes don't depend on offset values

      let pos = ftyp.length + moovSize + 8;
      const offV = new Array(this.video.samples.length);
      const offA = this.audio ? new Array(this.audio.samples.length) : [];
      const dataParts = [];
      order.forEach((o) => {
        const smp = o.tr === 0 ? this.video.samples[o.i] : this.audio.samples[o.i];
        (o.tr === 0 ? offV : offA)[o.i] = pos;
        pos += smp.data.length;
        dataParts.push(smp.data);
      });

      const moov = this._moov(offV, offA);
      const mdatHeader = new Uint8Array(8);
      new DataView(mdatHeader.buffer).setUint32(0, pos - (ftyp.length + moov.length));
      mdatHeader.set(te.encode('mdat'), 4);

      return new Blob([ftyp, moov, mdatHeader, ...dataParts], { type: 'video/mp4' });
    }
  }

  return { Writer };
})();

// ---------------------------------------------------------------------
// BgKeeper: keeps an export running when the phone is locked or you switch
// to another app.
//   - Browsers freeze or heavily slow down pages that are hidden, but not
//     pages that are playing sound. While an export runs, a very quiet, very
//     low hum (inaudible on phone speakers) plays in a loop, with a media
//     notification that shows the progress.
//   - Waits run on a tiny worker clock: worker timers are not slowed down the
//     way page timers are when the page is hidden.
//   - The screen is kept awake (wake lock), re-taken when you come back.
//   - When an export finishes while the app is hidden: a notification (if you
//     allowed them) and a short vibration.
// ---------------------------------------------------------------------
const BgKeeper = (() => {
  let refs = 0;
  let audio = null;
  let audioUrl = null;
  let wake = null;
  let worker = null;
  let seq = 0;
  const waiting = new Map();
  let lastLabel = "";
  let lastPct = -1;

  // 2 s of a 40 Hz tone at about -56 dBFS: loud enough for the browser to count the page
  // as "playing sound", far too quiet and too low to hear on a phone speaker.
  function humUrl() {
    if (audioUrl) return audioUrl;
    const sr = 8000, secs = 2, n = sr * secs;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 40 * i) / sr) * 52), true);
    audioUrl = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
    return audioUrl;
  }

  function getWorker() {
    if (worker !== null) return worker;
    try {
      const src = "var t={};onmessage=function(e){var d=e.data;t[d.id]=setTimeout(function(){delete t[d.id];postMessage(d.id);},d.ms);};";
      const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      worker = new Worker(url);
      worker.onmessage = (e) => {
        const r = waiting.get(e.data);
        if (r) { waiting.delete(e.data); r(); }
      };
      worker.onerror = () => { worker = false; waiting.forEach((r) => r()); waiting.clear(); };
    } catch (e) {
      worker = false;
    }
    return worker;
  }

  // a sleep that keeps its pace while the page is hidden
  function sleep(ms) {
    const wk = getWorker();
    if (!wk) return new Promise((r) => setTimeout(r, ms));
    return new Promise((r) => {
      const id = ++seq;
      waiting.set(id, r);
      wk.postMessage({ id, ms: Math.max(0, ms | 0) });
    });
  }

  // give the page a moment to repaint / handle input (not slowed down when hidden)
  const chan = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
  const yq = [];
  if (chan) chan.port1.onmessage = () => { const r = yq.shift(); if (r) r(); };
  function yieldNow() {
    if (!chan) return new Promise((r) => setTimeout(r, 0));
    return new Promise((r) => { yq.push(r); chan.port2.postMessage(0); });
  }

  async function takeWake() {
    try { if (navigator.wakeLock && !document.hidden && !wake) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) { wake = null; }
  }

  function onVisible() {
    if (!refs || document.hidden) return;
    takeWake();
    if (audio && audio.paused) audio.play().catch(() => {});
  }

  function setMedia(label) {
    try {
      if (!("mediaSession" in navigator)) return;
      navigator.mediaSession.metadata = new MediaMetadata({ title: label || "Exporting video…", artist: BRAND.name, album: "Export" });
      navigator.mediaSession.playbackState = "playing";
      // pressing pause in the notification must not stop the export: just keep the hum going
      ["pause", "stop"].forEach((a) => { try { navigator.mediaSession.setActionHandler(a, () => { if (audio) audio.play().catch(() => {}); }); } catch (e) {} });
    } catch (e) { /* optional */ }
  }

  function start(label) {
    refs++;
    if (refs > 1) return;
    lastPct = -1;
    lastLabel = label || "Exporting video";
    getWorker();
    try {
      if (!audio) {
        audio = new Audio();
        audio.loop = true;
        audio.preload = "auto";
        audio.setAttribute("playsinline", "");
      }
      audio.src = humUrl();
      audio.volume = 1;
      const p = audio.play();
      if (p && p.catch) p.catch(() => { /* not allowed yet: the wake lock still helps */ });
    } catch (e) { /* no audio element */ }
    setMedia(lastLabel + "…");
    takeWake();
    document.addEventListener("visibilitychange", onVisible);
    try {
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    } catch (e) { /* optional */ }
  }

  function progress(pct) {
    if (!refs) return;
    const p = Math.floor(pct);
    if (p === lastPct || p % 2) return;
    lastPct = p;
    setMedia(lastLabel + " · " + p + "%");
  }

  function stop() {
    if (!refs) return;
    refs--;
    if (refs > 0) return;
    document.removeEventListener("visibilitychange", onVisible);
    try { if (audio) { audio.pause(); audio.removeAttribute("src"); audio.load(); } } catch (e) {}
    try { if (wake) wake.release(); } catch (e) {}
    wake = null;
    try { if ("mediaSession" in navigator) { navigator.mediaSession.playbackState = "none"; navigator.mediaSession.metadata = null; } } catch (e) {}
  }

  async function notify(title, body) {
    if (!document.hidden) return;
    try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) {}
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
      const opts = { body, icon: "assets/icon-192.png", tag: "ihh-export" };
      if (reg && reg.showNotification) await reg.showNotification(title, opts);
      else new Notification(title, opts);
    } catch (e) { /* optional */ }
  }

  return { start, stop, progress, sleep, yieldNow, notify, get active() { return refs > 0; } };
})();

const Exporter = {
  SIZES: {
    '1080p': { width: 1920, height: 1080, bitrate: 8_000_000 },
    '720p': { width: 1280, height: 720, bitrate: 5_000_000 },
    '480p': { width: 854, height: 480, bitrate: 2_500_000 },
  },
  busy: false,
  cancelled: false,
  audioNote: '',

  // width and height for a format: "wide" (16:9) or "tall" (9:16)
  size(resolution, format) {
    const d = this.SIZES[resolution] || this.SIZES['1080p'];
    return format === 'tall' ? { width: d.height, height: d.width, bitrate: d.bitrate } : d;
  },
  // options: { resolution, format, fps, softwareEncoder }, render(ctx, w, h, songTime), hooks: { progress(0..100), status(text) }
  // -> { blob, name }, or null when it was cancelled
  async run(options, title, render, hooks) {
    if (this.busy) return null;
    this.busy = true;
    this.cancelled = false;
    const fps = parseInt(options.fps, 10) || 30;
    const status = (m) => { if (!this.cancelled) hooks.status(m); };
    const progress = (p) => { if (this.cancelled) return; BgKeeper.progress(p); hooks.progress(p); };
    const name = (ext) => Store.safeName(title) + ' - ' + BRAND.name + '.' + ext;
    BgKeeper.start('Exporting video'); // keeps going while the phone is locked
    try {
      progress(0);
      status('Getting ready');
      await this._sleep(30); // let the screen show it
      let blob, ext = 'mp4';
      try {
        if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') throw Object.assign(new Error('no fast encoder'), { fallback: true });
        blob = await this._fast(options, render, progress, status, fps);
      } catch (e) {
        if (!e || !e.fallback) throw e;
        console.warn('Fast export not possible here:', e.message);
        status('Recording in real time');
        if (hooks.slow) hooks.slow();
        blob = await this._record(options, render, progress, fps);
        ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
      }
      progress(100);
      BgKeeper.notify('Your video is ready', name(ext));
      return { blob, name: name(ext) };
    } catch (e) {
      if (this.cancelled || (e && e.message === '__cancelled__')) return null;
      BgKeeper.notify('Export failed', (e && e.message) || '');
      throw e;
    } finally {
      this.busy = false;
      BgKeeper.stop();
    }
  },
  cancel() { this.cancelled = true; },

  // waits that keep their pace when the page is hidden (see BgKeeper)
  _sleep(ms) {
    return ms <= 0 ? BgKeeper.yieldNow() : BgKeeper.sleep(ms);
  },

  // Promise.race with a timeout
  _withTimeout(promise, ms, label) {
    let t;
    const timeout = new Promise((_, rej) => {
      t = setTimeout(() => rej(new Error(label + ' timed out')), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
  },

  // Find a video encoder config that REALLY produces output on this device
  // (some phones say "supported" and then never deliver a single frame).
  async findWorkingVideoConfig(width, height, fps, bitrate, preferSoftware) {
    const codecs = ['avc1.64002A', 'avc1.640028', 'avc1.4D0028', 'avc1.42E028', 'avc1.42E01F'];
    // The software encoder writes a very standard stream (clean IDR start, no
    // intra-refresh / open-GOP tricks), which strict decoders such as Instagram's
    // or editors' are happier with. It is slower, so it is opt-in.
    // The video chip is asked for by name first; then the browser's own choice, then software.
    const accels = preferSoftware ? ['prefer-software', 'no-preference'] : ['prefer-hardware', 'no-preference', 'prefer-software'];
    let stalls = 0;
    for (const accel of accels) {
      for (const codec of codecs) {
        const cfg = {
          codec, width, height, bitrate, framerate: fps,
          hardwareAcceleration: accel,
          avc: { format: 'avc' },
        };
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (!sup.supported) continue;
          const r = await this._probeVideoConfig(cfg);
          if (r === 'ok') return cfg;
          // a video chip encoder that hangs is dropped, and the other choices are tried as before (not counted)
          if (r === 'stall' && accel === 'prefer-hardware') break;
          if (r === 'stall' && ++stalls >= 2) return null; // encoder just hangs: stop wasting time
        } catch (e) { /* try the next one */ }
      }
    }
    return null;
  },

  // returns 'ok' | 'fail' | 'stall'
  async _probeVideoConfig(cfg) {
    let enc = null;
    try {
      let outputs = 0;
      let failed = false;
      enc = new VideoEncoder({
        output: () => { outputs++; },
        error: () => { failed = true; }
      });
      enc.configure(cfg);
      const c = document.createElement('canvas');
      c.width = cfg.width;
      c.height = cfg.height;
      const x = c.getContext('2d');
      for (let i = 0; i < 3; i++) {
        x.fillStyle = i % 2 ? '#222' : '#ddd';
        x.fillRect(0, 0, c.width, c.height);
        const f = new VideoFrame(c, { timestamp: i * 33333, duration: 33333 });
        enc.encode(f, { keyFrame: i === 0 });
        f.close();
      }
      try {
        await this._withTimeout(enc.flush(), 2500, 'encoder probe');
      } catch (e) {
        return failed ? 'fail' : 'stall';
      }
      return !failed && outputs > 0 ? 'ok' : 'fail';
    } catch (e) {
      return 'fail';
    } finally {
      try { if (enc && enc.state !== 'closed') enc.close(); } catch (e) {}
    }
  },

  async pickAudioConfig(sampleRate, channels) {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
    const cfg = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, bitrate: 128000 };
    try {
      const res = await AudioEncoder.isConfigSupported(cfg);
      return res.supported ? cfg : null;
    } catch (e) { return null; }
  },

  // The used part of the song as a function: fill(o, n, planar) writes samples o..o+n (channel c at c*n + i).
  _sound(timeInfo, buf) {
    const sr = buf.sampleRate, channels = Math.max(1, Math.min(2, buf.numberOfChannels)), data = [];
    for (let c = 0; c < channels; c++) data.push(buf.getChannelData(c));
    const first = Math.floor(timeInfo.start * sr), last = Math.min(buf.length, first + Math.round(timeInfo.duration * sr));
    return { sr, channels, total: Math.max(0, last - first), fill(o, n, planar) { for (let c = 0; c < channels; c++) planar.set(data[c].subarray(first + o, first + o + n), c * n); } };
  },

  // Encodes the sound into the MP4. Tries twice with a fresh encoder; on failure the file simply has no
  // sound (this.audioNote says why) and the video still finishes. Returns true when the sound is in.
  async _encodeAudioTrack(mp4, src, audioCfg, onFraction) {
    const CHUNK = 4096;
    const codecCfg = { sampleRate: src.sr, channels: src.channels };
    const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    for (let attempt = 0; attempt < 2; attempt++) {
      let enc = null;
      let encErr = null;
      mp4.audio = null;
      try {
        enc = new AudioEncoder({
          output: (chunk, meta) => {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            let desc = meta && meta.decoderConfig && meta.decoderConfig.description;
            if (desc) desc = new Uint8Array(desc.buffer ? desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength) : desc);
            if (!mp4.audio && !desc) {
              // build the 2-byte AAC-LC AudioSpecificConfig ourselves
              const idx = Math.max(0, rates.indexOf(codecCfg.sampleRate));
              desc = new Uint8Array([(2 << 3) | (idx >> 1), ((idx & 1) << 7) | (codecCfg.channels << 3)]);
            }
            mp4.addAudio(data, chunk.timestamp, chunk.duration || Math.round((1024 / codecCfg.sampleRate) * 1e6), { ...codecCfg, description: desc });
          },
          error: (e) => { encErr = e || new Error('audio encoder error'); }
        });
        enc.configure(audioCfg);
        for (let o = 0, k = 0; o < src.total; o += CHUNK, k++) {
          if (this.cancelled) throw new Error('__cancelled__');
          if (encErr) throw encErr;
          const n = Math.min(CHUNK, src.total - o);
          const planar = new Float32Array(n * src.channels);
          src.fill(o, n, planar);
          const ad = new AudioData({
            format: 'f32-planar', sampleRate: src.sr, numberOfFrames: n, numberOfChannels: src.channels,
            timestamp: Math.round((o / src.sr) * 1e6), data: planar
          });
          enc.encode(ad);
          ad.close();
          const w0 = performance.now();
          while (enc.encodeQueueSize > 20) {
            if (encErr) throw encErr;
            if (performance.now() - w0 > 8000) throw new Error('audio encoder stalled');
            await this._sleep(4);
          }
          if (k % 64 === 0) {
            if (onFraction) onFraction(o / src.total);
            await this._sleep(0);
          }
        }
        await this._withTimeout(enc.flush(), 30000, 'audio flush');
        if (encErr) throw encErr;
        if (!mp4.audio) throw new Error('the encoder produced no sound');
        if (onFraction) onFraction(1);
        this.audioNote = '';
        return true;
      } catch (e) {
        if (e && e.message === '__cancelled__') throw e;
        console.warn('Audio encoding failed (attempt ' + (attempt + 1) + '):', e);
        mp4.audio = null;
        this.audioNote = 'The sound could not be encoded (' + ((e && e.message) || e || 'unknown error') + '), so the video has no sound.';
      } finally {
        try { if (enc && enc.state !== 'closed') enc.close(); } catch (e) {}
      }
    }
    return false;
  },

  // Throws {fallback:true} when the encoder can't be used at all.
  // If the encoder dies part-way (Android takes the hardware encoder away from apps in the
  // background, or it errors), a fresh encoder picks up from the last keyframe that was kept,
  // so a long export never has to start over and never drops to the real-time recorder.
  async _fast(options, renderFunction, onProgress, status, fps) {
    const fallback = (msg) => { const e = new Error(msg); e.fallback = true; return e; };

    const dims = this.size(options.resolution, options.format);
    const bitrate = dims.bitrate, timeInfo = { start: Player.from, duration: Math.max(0.1, Player.length) };

    const videoCfg = await this.findWorkingVideoConfig(dims.width, dims.height, fps, bitrate, !!options.softwareEncoder);
    if (!videoCfg) throw fallback('No working H.264 encoder found');

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d', { alpha: false });

    const mp4 = new SimpleMp4.Writer({ width: dims.width, height: dims.height, fps });

    // WARM-UP: the first frames out of a (hardware) H.264 encoder are the ones
    // most likely to be odd (rate control still settling, first-frame quirks),
    // which strict decoders show as a green flash on the first frame. So a few
    // throw-away copies of frame 0 go in first, their output is discarded, and
    // the real video starts with a fresh keyframe once the encoder is settled.
    const WARMUP = 4;
    const frameDurUs = 1e6 / fps;
    const warmUs = Math.round(WARMUP * frameDurUs);

    let encoderError = null;
    let lastOutputAt = performance.now();
    let videoOutputs = 0;
    let generation = 0;
    let descMismatch = false;
    const sameBytes = (a, b) => {
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    };

    const makeEncoder = () => {
      const gen = ++generation;
      encoderError = null;
      const enc = new VideoEncoder({
        output: (chunk, meta) => {
          if (gen !== generation) return; // late output of an encoder we already replaced
          lastOutputAt = performance.now();
          videoOutputs++;
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const desc = meta && meta.decoderConfig && meta.decoderConfig.description;
          const descBytes = desc ? new Uint8Array(desc.buffer ? desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength) : desc) : null;
          if (descBytes && mp4.video.description && !sameBytes(new Uint8Array(mp4.video.description), descBytes)) {
            descMismatch = descBytes; // a replacement encoder with different settings: start the picture again
            return;
          }
          mp4.setVideoDescription(descBytes); // keep the avcC even from discarded warm-up output
          if (chunk.timestamp < warmUs) return; // warm-up frame: discard
          mp4.addVideo(data, chunk.type === 'key', chunk.timestamp - warmUs, null);
        },
        error: (e) => { if (gen === generation) encoderError = e || new Error('encoder error'); }
      });
      enc.configure(videoCfg);
      return enc;
    };

    let videoEncoder = makeEncoder();
    try {
      // ---- AUDIO FIRST ----
      // The sound is encoded before the picture, so a problem shows up straight away (and is reported)
      // instead of after minutes of video, and the encoder is fresh instead of idle for the whole export.
      this.audioNote = '';
      if (Player.buffer) { // without a song the video simply has no sound
        const src = this._sound(timeInfo, Player.buffer);
        const audioCfg = await this.pickAudioConfig(src.sr, src.channels);
        // no AAC encoder here (Linux, Firefox, older iPhones): the recorder can still put the sound in
        if (!audioCfg) throw fallback('This device has no AAC sound encoder');
        status('Preparing the sound');
        if (!(await this._encodeAudioTrack(mp4, src, audioCfg, (f) => onProgress(f * 5)))) throw fallback(this.audioNote);
      }

      const label = 'Drawing your video';
      status(label);

      // ---- VIDEO: deterministic frame loop ----
      const totalFrames = Math.max(1, Math.round(timeInfo.duration * fps));
      const keyEvery = fps * 2;
      let recoveries = 0;
      let forceKeyAt = -1;
      let lastTick = performance.now();

      // the encoder died: drop everything after the last kept keyframe and go on from there
      const recover = async (why) => {
        if (++recoveries > 6) throw fallback('Encoder kept failing: ' + why);
        console.warn('Video encoder failed (' + why + '), continuing with a fresh one.');
        status('Encoder restarted, carrying on');
        try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
        await this._sleep(150);
        const s = mp4.video.samples;
        let k = s.length - 1;
        while (k >= 0 && !s[k].key) k--;
        let resumeN = WARMUP; // nothing usable yet: start the real frames again
        if (k >= 0) {
          resumeN = Math.round((mp4._vTs[k] + warmUs) / frameDurUs);
          s.length = k;
          mp4._vTs.length = k;
        } else {
          s.length = 0;
          mp4._vTs.length = 0;
        }
        videoEncoder = makeEncoder();
        lastOutputAt = performance.now();
        forceKeyAt = resumeN;
        setTimeout(() => status(label), 1500);
        return resumeN;
      };

      // n counts every submitted frame; i is the real frame index (negative = warm-up)
      for (let n = 0; n < totalFrames + WARMUP; n++) {
        if (this.cancelled) throw new Error('__cancelled__');
        if (descMismatch) {
          // the replacement encoder writes a different stream header: the picture starts over
          mp4.video.description = descMismatch;
          descMismatch = false;
          mp4.video.samples.length = 0;
          mp4._vTs.length = 0;
          try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
          videoEncoder = makeEncoder();
          n = 0;
          forceKeyAt = 0;
        }
        if (encoderError) {
          if (videoOutputs === 0) throw fallback('Encoder error: ' + (encoderError.message || encoderError));
          n = await recover(String(encoderError.message || encoderError));
        }
        const i = n - WARMUP;

        // the page was frozen for a while (phone locked without background audio): don't call that a stall
        const nowT = performance.now();
        if (nowT - lastTick > 2500) { lastOutputAt = nowT; }
        lastTick = nowT;

        // a 2D canvas can lose its pixels while the app is in the background: wait until it is back
        if (ctx.isContextLost && ctx.isContextLost()) {
          let waited = 0;
          while (ctx.isContextLost() && !this.cancelled) { await this._sleep(250); waited += 250; if (waited > 600000) throw new Error('The drawing surface was lost.'); }
          lastOutputAt = performance.now();
          Back.refresh();
        }

        const t = timeInfo.start + Math.max(i, 0) / fps;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, dims.width, dims.height);
        renderFunction(ctx, dims.width, dims.height, t);

        const frame = new VideoFrame(canvas, {
          timestamp: Math.round(n * frameDurUs),
          duration: Math.round(frameDurUs)
        });
        // keyframes: the very first frame, the first REAL frame, every 2 s, and the first frame after a restart
        const isKey = n === 0 || i === 0 || (i > 0 && i % keyEvery === 0) || n === forceKeyAt;
        try {
          videoEncoder.encode(frame, { keyFrame: isKey });
        } catch (e) {
          encoderError = encoderError || e;
        } finally {
          frame.close();
        }
        if (encoderError) { n--; continue; } // handled at the top of the loop

        // Backpressure (phones run out of memory otherwise) + stall detection
        let waitStart = performance.now();
        let stalled = false;
        while (videoEncoder.encodeQueueSize > 6) {
          if (this.cancelled) throw new Error('__cancelled__');
          if (encoderError) break;
          const now = performance.now();
          if (now - lastTick > 2500) { waitStart = now; lastOutputAt = now; } // frozen, not stalled
          lastTick = now;
          if (now - Math.max(waitStart, lastOutputAt) > 12000) { stalled = true; break; }
          await this._sleep(4);
        }
        if (stalled) {
          if (videoOutputs === 0) throw fallback('Encoder stalled');
          encoderError = new Error('encoder stalled');
        }
        if (encoderError) { n--; continue; }

        if (i > 0 && i % 3 === 0) {
          onProgress(5 + (i / totalFrames) * 93);
          await this._sleep(0); // let the UI repaint
        }
        // very first frames must produce output soon, or this encoder is broken
        if (n === 12 + WARMUP && videoOutputs === 0) {
          await this._sleep(3000);
          if (videoOutputs === 0) throw fallback('Encoder produced no output');
        }
      }
      let flushed = false;
      for (let tries = 0; tries < 3 && !flushed; tries++) {
        try {
          await this._withTimeout(videoEncoder.flush(), 30000, 'video flush');
          if (encoderError) throw encoderError;
          flushed = true;
        } catch (e) {
          if (this.cancelled) throw new Error('__cancelled__');
          // the encoder died at the very end: redo the tail from the last keyframe
          let n = await recover('flush: ' + ((e && e.message) || e));
          for (; n < totalFrames + WARMUP; n++) {
            if (this.cancelled) throw new Error('__cancelled__');
            const i = n - WARMUP;
            const t = timeInfo.start + Math.max(i, 0) / fps;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, dims.width, dims.height);
            renderFunction(ctx, dims.width, dims.height, t);
            const frame = new VideoFrame(canvas, { timestamp: Math.round(n * frameDurUs), duration: Math.round(frameDurUs) });
            videoEncoder.encode(frame, { keyFrame: n === forceKeyAt || (i > 0 && i % keyEvery === 0) });
            frame.close();
            while (videoEncoder.encodeQueueSize > 6) await this._sleep(4);
          }
        }
      }
      if (!flushed) throw fallback('Encoder flush failed');

      const file = mp4.finalize();
      return file;
    } finally {
      try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
    }
  },

  // The other way: play the song and record the picture in real time.
  _record(options, render, progress, fps) {
    return new Promise((resolve, reject) => {
      const dims = this.size(options.resolution, options.format), from = Player.from, seconds = Math.max(0.1, Player.length);
      const canvas = document.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!canvas.captureStream || typeof MediaRecorder === 'undefined') { reject(new Error('This browser cannot make videos. Try Chrome.')); return; }
      const stream = canvas.captureStream(fps);
      const song = Player.buffer, actx = song && new (window.AudioContext || window.webkitAudioContext)(), node = song && actx.createBufferSource();
      if (song) {
        const dest = actx.createMediaStreamDestination();
        node.buffer = song;
        node.connect(dest);
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
      const quit = () => { if (actx) actx.close(); }, now = () => (actx ? actx.currentTime : performance.now() / 1000);
      const type = this.getSupportedMimeType(!!song), chunks = [];
      let rec, stopped = false;
      try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: dims.bitrate }); } catch (e) { quit(); reject(new Error('This browser cannot record the video. Try Chrome.')); return; }
      const stop = () => { if (stopped) return; stopped = true; try { rec.stop(); } catch (e) { reject(e); return; } setTimeout(() => reject(new Error('The browser did not finish the video. Try Chrome.')), 30000); }; // no effect once the video is there
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = (e) => reject(e.error || new Error('The recording stopped.'));
      rec.onstop = async () => {
        quit();
        if (this.cancelled) { reject(new Error('__cancelled__')); return; }
        const plain = type.split(';')[0], blob = new Blob(chunks, { type: plain });
        resolve(plain.includes('webm') ? await this.patchWebmDuration(blob, seconds * 1000) : blob);
      };
      const begin = () => {
        rec.start(1000);
        if (node) node.start(0, from, seconds);
        const t0 = now();
        const step = () => {
          if (stopped) return;
          if (this.cancelled) { stop(); return; }
          try {
            const t = now() - t0;
            render(ctx, dims.width, dims.height, from + Math.min(t, seconds));
            progress(Math.min(99, (t / seconds) * 100));
            if (t >= seconds) { stop(); return; }
          } catch (e) { stopped = true; try { rec.onstop = null; rec.stop(); } catch (err) {} quit(); reject(e); return; }
          if (document.hidden) BgKeeper.sleep(1000 / fps).then(step); // animation frames stop while the page is hidden
          else requestAnimationFrame(step);
        };
        step();
      };
      Promise.resolve(actx && actx.resume()).then(begin, begin);
    });
  },

  // Get mobile editor-friendly MIME type (Prefers MP4 for Alight Motion / VN Editor)
  getSupportedMimeType(withAudio) {
    const types = [
      ...(withAudio ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus'] : []),
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=h264',
      'video/mp4',
      'video/webm;codecs=h264',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return 'video/webm';
  },

  // --- EBML DURATION HEADER PATCHER FOR WEBM ---
  async patchWebmDuration(blob, durationMs) {
    try {
      const buffer = await blob.arrayBuffer();
      const view = new DataView(buffer);

      // Search for Segment Info Box (0x1549A966)
      let infoPos = -1;
      for (let i = 0; i < view.byteLength - 4; i++) {
        if (view.getUint32(i) === 0x1549A966) {
          infoPos = i;
          break;
        }
      }

      if (infoPos === -1) return blob;

      // Search for Duration tag (0x4489)
      let durationPos = -1;
      for (let i = infoPos; i < Math.min(view.byteLength - 4, infoPos + 150); i++) {
        if (view.getUint16(i) === 0x4489) {
          durationPos = i;
          break;
        }
      }

      if (durationPos !== -1) {
        const patchedBuffer = buffer.slice(0);
        const patchedView = new DataView(patchedBuffer);
        const dataSize = patchedView.getUint8(durationPos + 2);

        if (dataSize === 8) {
          patchedView.setFloat64(durationPos + 3, durationMs, false);
          return new Blob([patchedBuffer], { type: blob.type });
        } else if (dataSize === 4) {
          patchedView.setFloat32(durationPos + 3, durationMs, false);
          return new Blob([patchedBuffer], { type: blob.type });
        }
      }
    } catch (err) {
      console.warn('Duration header patching skipped:', err);
    }
    return blob;
  },

};
