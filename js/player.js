// player.js - plays the song. It is decoded once and every jump starts at the exact sample, and the clock is the sound
// hardware's own, so what you hear and the times you set never drift apart.
const Player = (() => {
  let ctx = null, buffer = null, source = null, at = 0, since = 0, playing = false, timer = 0, token = 0;
  let from = 0, to = 0; // the part of the song that is used
  const watchers = [];
  const tell = () => watchers.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  function context() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }
  function stopSource() {
    if (!source) return;
    try { source.stop(); } catch (e) { /* had not started */ }
    source.disconnect();
    source = null;
  }
  function start(t) {
    stopSource();
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    at = t; since = ctx.currentTime;
    source.start(0, t);
  }
  const time = () => (!buffer ? 0 : Math.min(buffer.duration, Math.max(0, at + (playing ? ctx.currentTime - since : 0))));

  function halt(t) {
    playing = false;
    stopSource();
    clearInterval(timer);
    at = t;
  }
  function play() {
    if (!buffer || playing) return;
    if (context().state === "suspended") ctx.resume();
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
    if (!buffer) return;
    t = Math.min(to, Math.max(from, t));
    if (playing) start(t); else at = t;
    tell();
  }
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
    buffer = null; from = to = 0;
    api.file = null;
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
    file: null, load, unload, play, pause, seek, trim,
    toggle: () => (playing ? pause() : play()),
    watch: (f) => watchers.push(f),
    get time() { return time(); },
    get playing() { return playing; },
    get ready() { return !!buffer; },
    get buffer() { return buffer; },
    get from() { return from; },
    get to() { return to; },
    get length() { return Math.max(0, to - from); },
    get duration() { return buffer ? buffer.duration : 0; },
  };
  return api;
})();
