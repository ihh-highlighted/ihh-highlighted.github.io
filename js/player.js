// player.js - plays the song. It is decoded once and every jump starts at the exact sample, and the clock is the sound
// hardware's own, so what you hear and the times you set never drift apart.
// Without a song it is a silent clock with a length of its own, so everything can be timed and played all the same.
const Player = (() => {
  let ctx = null, buffer = null, source = null, at = 0, since = 0, playing = false, timer = 0, token = 0;
  let from = 0, to = 0; // the part of the song that is used
  let rate = 1; // the speed while the times are being set. Slower also sounds lower
  let still = 0; // no song: where the silent clock ends, in seconds (0 = there is a song, or nothing is open)
  const watchers = [];
  const tell = () => watchers.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  function context() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }
  const clock = () => (buffer ? ctx.currentTime : performance.now() / 1000), end = () => (buffer ? buffer.duration : still);
  function stopSource() {
    if (!source) return;
    try { source.stop(); } catch (e) { /* had not started */ }
    source.disconnect();
    source = null;
  }
  function start(t) {
    stopSource();
    at = t; since = clock();
    if (!buffer) return;
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(ctx.destination);
    source.start(0, t);
  }
  const time = () => Math.min(end(), Math.max(0, at + (playing ? (clock() - since) * rate : 0)));

  function halt(t) {
    playing = false;
    stopSource();
    clearInterval(timer);
    at = t;
  }
  function play() {
    if (!end() || playing) return;
    if (buffer && context().state === "suspended") ctx.resume();
    let t = time();
    if (t < from || t >= to - 0.01) t = from;
    playing = true;
    start(t);
    timer = setInterval(() => { if (time() >= to - 0.002) { halt(from); tell(); } }, 25);
    tell();
  }
  function pause() {
    if (!playing) return;
    halt(time());
    tell();
  }
  function seek(t) {
    if (!end()) return;
    t = Math.min(to, Math.max(from, t));
    if (playing) start(t); else at = t;
    tell();
  }
  function speed(v) {
    const t = time();
    rate = v;
    if (playing) start(t);
    tell();
  }
  // Goes to t and lets a short piece of the song sound there: while a finger moves the timeline.
  let bit = 0;
  function scrub(t) {
    if (!end()) return;
    if (playing) halt(time());
    at = Math.min(to, Math.max(from, t));
    if (buffer) {
      if (context().state === "suspended") ctx.resume();
      const now = ctx.currentTime, d = 0.12;
      if (now - bit > 0.05 && at < to - 0.02) {
        const s = ctx.createBufferSource(), g = ctx.createGain();
        bit = now;
        g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.9, now + 0.015); g.gain.setValueAtTime(0.9, now + d - 0.045); g.gain.linearRampToValueAtTime(0, now + d);
        s.buffer = buffer; s.connect(g); g.connect(ctx.destination);
        s.start(now, at, d + 0.02);
        s.onended = () => g.disconnect();
      }
    }
    tell();
  }
  // What is being heard right now: a phone needs a moment to get the sound out, with Bluetooth a long one.
  const heard = () => {
    if (!playing || !buffer) return time();
    const late = Math.min(0.4, Math.max(0, ctx.outputLatency || ctx.baseLatency || 0));
    return Math.max(from, time() - late * rate);
  };
  function trim(a, b) {
    if (!buffer) return;
    const d = buffer.duration;
    from = Math.min(Math.max(0, a), Math.max(0, d - 0.5));
    to = Math.min(d, Math.max(from + 0.5, b));
    const t = time();
    if (t < from || t > to) seek(from); else tell();
  }
  function unload() {
    token++;
    halt(0);
    buffer = null; from = to = still = 0;
    api.file = null;
    tell();
  }
  // no song: the video goes from a to b. The place on the timeline stays when it still fits.
  function silence(a, b) {
    const t = still ? time() : a;
    token++;
    halt(Math.min(b, Math.max(a, t)));
    buffer = null; api.file = null;
    from = a; to = still = b;
    tell();
  }
  // a, b: the saved start and end (0, 0 = the whole song)
  async function load(file, a, b) {
    unload();
    const mine = token, data = await file.arrayBuffer();
    const buf = await new Promise((res, rej) => { const p = context().decodeAudioData(data, res, rej); if (p && p.catch) p.catch(rej); });
    if (mine !== token) return false; // another song or project was opened meanwhile
    buffer = buf;
    api.file = file;
    const d = buf.duration;
    to = b > 0 && b <= d + 0.05 ? Math.min(b, d) : d;
    from = a > 0 && a < to - 0.4 ? a : 0;
    at = from;
    tell();
    return true;
  }

  const api = {
    file: null, load, unload, silence, play, pause, seek, trim, scrub, speed,
    toggle: () => (playing ? pause() : play()),
    watch: (f) => watchers.push(f),
    get time() { return time(); },
    get heard() { return heard(); },
    get rate() { return rate; },
    get playing() { return playing; },
    get ready() { return end() > 0; }, // it can play
    get silent() { return !buffer && still > 0; }, // but there is no song
    get buffer() { return buffer; },
    get from() { return from; },
    get to() { return to; },
    get length() { return Math.max(0, to - from); },
    get duration() { return end(); },
  };
  return api;
})();
