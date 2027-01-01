// timeline.js - the times of the highlights as blocks: the rules (Timing) and the timeline of the advanced mode (Timeline).
//
// Timing: a block goes from the start of a highlight to its start + length. Two blocks never lie on top of each other.
// Everything here takes the list of highlights and gives back a new place, it changes nothing by itself.
const Timing = (() => {
  const MIN = 0.05, NEAR = 0.003; // the shortest block; times are rounded to 0.001 s
  const blocks = (list, but) => list.filter((h) => Stage.timed(h) && h.id !== but).map((h) => ({ h, a: h.startTime, b: h.startTime + Stage.long(h) })).sort((x, y) => x.a - y.a || x.h.startIdx - y.h.startIdx);
  const r3 = (v) => Math.round(v * 1000) / 1000;

  // the free space around t, or null when a block is there
  function room(bl, t, from, to) {
    let a = from, b = to;
    for (const k of bl) {
      if (k.a >= t - NEAR) { b = Math.min(b, Math.max(t, k.a)); break; }
      if (k.b > t + NEAR) return null;
      a = Math.max(a, k.b);
    }
    return b - a >= MIN - NEAR ? { a, b } : null;
  }
  // A place for a new block that starts at t: { start, len }, or null. It is made shorter when the next one is close, and in a
  // very small gap it takes all of it.
  function fit(list, t, len, from, to, but) {
    const r = room(blocks(list, but), t, from, to);
    if (!r) return null;
    let a = Math.max(r.a, Math.min(t, r.b)), b = Math.min(a + len, r.b);
    if (b - a < Math.min(len, 0.12)) { a = Math.max(r.a, r.b - len); b = Math.min(a + len, r.b); }
    return b - a >= MIN - NEAR ? { start: r3(a), len: r3(b - a) } : null;
  }
  // the block that is moved to s: the nearest place where it fits
  function move(list, h, s, from, to) {
    const len = Stage.long(h), bl = blocks(list, h.id);
    let best = null, at = from;
    const slot = (a, b) => { if (b - a < len - NEAR) return; const p = Math.min(Math.max(s, a), Math.max(a, b - len)); if (best === null || Math.abs(p - s) < Math.abs(best - s)) best = p; };
    bl.forEach((k) => { if (k.a > at) slot(at, k.a); at = Math.max(at, k.b); });
    slot(at, Math.max(to, at + len > to && !bl.length ? at + len : to));
    return best === null ? null : r3(best);
  }
  // how far the ends of a block can go
  function limits(list, h, from, to) {
    const a = h.startTime, b = a + Stage.long(h);
    let lo = Math.min(from, a), hi = Math.max(to, b);
    if (a >= from) lo = from;
    if (b <= to) hi = to;
    blocks(list, h.id).forEach((k) => { if (k.a < a || (k.a === a && k.h.startIdx < h.startIdx)) lo = Math.max(lo, Math.min(k.b, a)); else hi = Math.min(hi, Math.max(k.a, b)); });
    return { lo, hi };
  }
  function overlaps(list) {
    let end = -1, n = 0;
    blocks(list).forEach((k) => { if (k.a < end - NEAR) n++; end = Math.max(end, k.b); });
    return n;
  }
  // Takes overlaps out: a block ends where the next one starts. Blocks that start together share the time one after another.
  function untangle(list) {
    const bl = blocks(list), now = new Map();
    for (let i = 0; i < bl.length; ) {
      let j = i;
      while (j < bl.length && bl[j].a - bl[i].a < 0.02) j++;
      const n = j - i, next = j < bl.length ? bl[j].a : Infinity, each = Math.min((next - bl[i].a) / n, Infinity);
      let at = bl[i].a;
      for (; i < j; i++) { const len = Math.max(0.01, Math.min(bl[i].b - bl[i].a, each)); now.set(bl[i].h.id, { startTime: r3(at), animDuration: r3(len) }); at += len; }
    }
    return list.map((h) => (now.has(h.id) ? Object.assign({}, h, now.get(h.id)) : h));
  }
  return { MIN, blocks, fit, move, limits, overlaps, untangle, room, r3 };
})();

// Timeline: the highlights on top, the sound below, and a line in the middle that stands still: where the song is. The rest
// moves under it. It draws and listens to the fingers; what happens to the project is decided in app.js (H, the hooks).
const Timeline = (() => {
  let cv = null, x = null, H = null, W = 0, tall = 0, dpr = 1, pps = 110; // pps: pixels per second
  const RULER = 20, GAP = 7, REACH = 24; // REACH: how far from its end a block can be grabbed
  let LANE = 62, WAVE = 62, HEIGHT = 0;
  function sizes() { const h0 = window.innerHeight, low = h0 < 720, flat = h0 < 480; LANE = flat ? 40 : low ? 52 : 62; WAVE = flat ? 32 : low ? 44 : 62; const h = RULER + LANE + GAP + WAVE + 4; if (h !== HEIGHT) { HEIGHT = h; cv.style.height = h + "px"; } }
  const Z = [14, 700];

  // ---- the sound as a picture: the loudest moment of every 1/200 s ----
  const PER = 200;
  let peaks = null, of = null;
  function listen() {
    const b = Player.buffer;
    if (b === of) return;
    of = b; peaks = null;
    if (!b) return;
    const n = Math.ceil(b.duration * PER), step = b.sampleRate / PER, l = b.getChannelData(0), r = b.numberOfChannels > 1 ? b.getChannelData(1) : l, out = new Float32Array(n), jump = Math.max(1, Math.floor(step / 48));
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = Math.floor(i * step), e = Math.min(l.length, Math.floor((i + 1) * step)); j < e; j += jump) { const v = Math.abs(l[j] + r[j]); if (v > m) m = v; }
      out[i] = m;
    }
    const top = Float32Array.from(out).sort()[Math.floor(n * 0.985)] || 1;
    for (let i = 0; i < n; i++) out[i] = Math.pow(Math.min(1, out[i] / top), 1.25);
    peaks = out;
  }

  const xOf = (t) => W / 2 + (t - Player.time) * pps, tOf = (px) => Player.time + (px - W / 2) / pps;
  const clip = (t, px) => { if (x.measureText(t).width <= px) return t; while (t.length > 1 && x.measureText(t + "…").width > px) t = t.slice(0, -1); return t.length > 1 || x.measureText(t).width <= px ? t + (t.length > 1 ? "…" : "") : ""; };
  function box(a, y, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(a + r, y); x.arcTo(a + w, y, a + w, y + h, r); x.arcTo(a + w, y + h, a, y + h, r); x.arcTo(a, y + h, a, y, r); x.arcTo(a, y, a + w, y, r); x.closePath(); }

  // Old projects can have overlaps: those blocks share the height, so every one can be reached.
  function rows(bl) {
    const ends = [];
    bl.forEach((k) => { let i = ends.findIndex((e) => k.a >= e - 0.003); if (i < 0) i = Math.min(ends.length, 2); ends[i] = Math.max(ends[i] || 0, k.b); k.row = i; });
    const n = Math.max(1, ends.length);
    bl.forEach((k) => { k.y = RULER + 3 + (k.row * (LANE - 6)) / n; k.hh = (LANE - 6) / n - (n > 1 ? 2 : 0); });
    return bl;
  }
  let shownBlocks = [];

  function draw() {
    if (!cv || !H || !cv.offsetParent) return;
    sizes();
    const w = cv.clientWidth, d = Math.min(3, window.devicePixelRatio || 1);
    if (w !== W || d !== dpr || cv.height !== Math.round(HEIGHT * d)) { W = w; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(HEIGHT * d); }
    listen();
    const now = Player.time, from = Player.from, to = Player.to, t0 = tOf(0), t1 = tOf(W), sel = H.selected(), next = H.next();
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = "#0c0c0d"; x.fillRect(0, 0, W, HEIGHT);
    // the two layers
    const a = Math.max(0, xOf(from)), b = Math.min(W, xOf(to));
    x.fillStyle = "#1a1a1c"; if (b > a) { x.fillRect(a, RULER, b - a, LANE); x.fillStyle = "#141416"; x.fillRect(a, RULER + LANE + GAP, b - a, WAVE); }
    // seconds
    const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pps >= 58) || 300, small = step >= 1 ? step / (step === 15 || step === 30 || step === 60 ? 3 : step === 2 ? 4 : 5) : step / 5;
    x.font = "500 10.5px system-ui, Roboto, sans-serif"; x.textAlign = "left"; x.textBaseline = "alphabetic";
    for (let i = Math.max(0, Math.floor((t0 - from) / small)); from + i * small <= Math.min(t1, to) + 0.001; i++) {
      const t = i * small, px = xOf(from + t), big = Math.abs(t / step - Math.round(t / step)) < 0.001;
      x.fillStyle = big ? "#6a6a70" : "#36363a"; x.fillRect(Math.round(px), big ? 6 : 13, 1, RULER - (big ? 6 : 13));
      if (big) { x.fillStyle = "#a8a8ae"; const m = Math.floor(t / 60 + 0.0001), s = t - m * 60; x.fillText(m + ":" + (step < 1 ? s.toFixed(step < 0.5 ? 2 : 1).padStart(step < 0.5 ? 5 : 4, "0") : String(Math.round(s)).padStart(2, "0")), px + 4, 13); }
    }
    // the sound
    const yw = RULER + LANE + GAP + WAVE / 2;
    if (peaks) {
      const bar = 3, first = Math.ceil((Math.max(t0, from) * pps) / bar), last = Math.floor((Math.min(t1, to) * pps) / bar);
      for (let i = first; i <= last; i++) { // bars belong to the song, not to the screen, so they do not shimmer
        const t = (i * bar) / pps, p0 = Math.floor(t * PER), p1 = Math.max(p0 + 1, Math.ceil(((i + 1) * bar * PER) / pps));
        let m = 0;
        for (let p = p0; p < p1 && p < peaks.length; p++) if (peaks[p] > m) m = peaks[p];
        const hh = Math.max(1.5, m * (WAVE - 10));
        x.fillStyle = t < now ? "#c4c4ca" : "#5f5f66"; x.fillRect(xOf(t), yw - hh / 2, 2, hh);
      }
    } else { x.fillStyle = "#36363a"; if (b > a) x.fillRect(a, yw, b - a, 1); x.fillStyle = "#8e8e94"; x.textAlign = "center"; x.fillText("No song", W / 2, yw - 8); }
    // where slides and lines start
    x.fillStyle = "#8e8e94"; H.marks().forEach((t) => { if (t < t0 || t > t1) return; const px = xOf(t); x.save(); x.translate(px, RULER + LANE + GAP / 2); x.rotate(Math.PI / 4); x.fillRect(-2.5, -2.5, 5, 5); x.restore(); });
    // the blocks
    shownBlocks = rows(H.blocks());
    x.textBaseline = "middle"; x.textAlign = "left";
    // A slide or line has its words next to its block, in the room up to the next one: a line is much longer than it takes to come in
    const tail = (k) => { const next = shownBlocks.filter((q) => q !== k && q.a >= k.b - 0.003).reduce((v, q) => Math.min(v, q.a), to); return xOf(next); };
    const paint = (k) => {
      const l = xOf(k.a), r = xOf(k.b), ww = Math.max(2, r - l), on = k.h.id === sel, live = now >= k.a && now < k.b;
      if ((k.h.unit ? tail(k) : r) < -30 || l > W + 30) return;
      box(l + 0.5, k.y, Math.max(2, ww - 1), k.hh, 5);
      x.globalAlpha = on || live || !sel ? 1 : 0.82; x.fillStyle = k.h.color; x.fill();
      if (k.h.type === "underline") { x.save(); x.clip(); x.fillStyle = "#1a1a1c"; x.globalAlpha = 0.72; x.fillRect(l, k.y, ww, k.hh - 7); x.restore(); }
      x.lineWidth = 1; x.strokeStyle = "rgba(255,255,255,0.35)"; x.stroke();
      x.globalAlpha = 1;
      x.font = "600 13px system-ui, Roboto, sans-serif";
      if (k.h.unit) {
        const e = tail(k), lo = Math.max(r + (on ? 18 : 7), 5), txt = e - lo > 30 ? clip(H.word(k.h), e - lo - 6) : "";
        x.globalAlpha = 0.16; x.fillStyle = "#ffffff"; x.fillRect(r, k.y + k.hh - 2, Math.max(0, e - r - 2), 2); x.globalAlpha = 1;
        if (txt) { x.fillStyle = live || on || (now >= k.a && xOf(now) < e) ? "#ffffff" : "#c8c8cc"; x.fillText(txt, lo, k.y + k.hh / 2); }
      }
      const lo = Math.max(l + 7, 5), px = r - lo - 6, txt = !k.h.unit && px > 9 ? clip(H.word(k.h), px) : "";
      if (txt) { x.fillStyle = k.h.type === "underline" ? "#ffffff" : StyleKit.textOn(k.h.color); x.fillText(txt, lo, k.y + k.hh / 2); }
      if (on) {
        x.lineWidth = 2; x.strokeStyle = "#ffffff"; box(l, k.y - 1, ww, k.hh + 2, 6); x.stroke();
        [[l, -1], [r, 1]].forEach(([p, s]) => { x.fillStyle = "#ffffff"; box(s < 0 ? p - 12 : p, k.y + k.hh / 2 - 19, 12, 38, 4); x.fill(); x.fillStyle = "#000000"; x.fillRect(p + s * 6 - 2, k.y + k.hh / 2 - 7, 1.2, 14); x.fillRect(p + s * 6 + 1, k.y + k.hh / 2 - 7, 1.2, 14); });
      }
    };
    shownBlocks.forEach((k) => { if (k.h.id !== sel) paint(k); });
    // the next one, faint, where the Place button would put it
    if (next && !g && !H.holding()) {
      const f = Timing.fit(H.list(), now, H.length(), from, to);
      if (f && Math.abs(f.start - now) < 0.06) {
        const l = xOf(f.start), ww = f.len * pps;
        x.save(); x.setLineDash([4, 4]); x.lineWidth = 1.5; x.strokeStyle = next.color; box(l + 1, RULER + 4, Math.max(4, ww - 2), LANE - 8, 5); x.stroke(); x.globalAlpha = 0.2; x.fillStyle = next.color; x.fill(); x.restore();
        x.font = "600 13px system-ui, Roboto, sans-serif"; const s = clip(H.word(next), ww - 13); if (s) { x.fillStyle = "#c8c8cc"; x.fillText(s, l + 8, RULER + LANE / 2); }
      }
    }
    shownBlocks.forEach((k) => { if (k.h.id === sel) paint(k); });
    // outside the part of the song that is used
    x.fillStyle = "rgba(0,0,0,0.6)"; if (a > 0) x.fillRect(0, RULER, a, HEIGHT); if (b < W) x.fillRect(b, RULER, W - b, HEIGHT);
    // the line
    const c = Math.round(W / 2);
    x.fillStyle = "#000000"; x.fillRect(c - 2.5, 4, 5, HEIGHT - 4);
    x.fillStyle = "#ffffff"; x.fillRect(c - 1, 4, 2, HEIGHT - 4); x.beginPath(); x.moveTo(c - 7, 0); x.lineTo(c + 7, 0); x.lineTo(c + 7, 7); x.lineTo(c, 14); x.lineTo(c - 7, 7); x.closePath(); x.fill(); x.lineWidth = 1.5; x.strokeStyle = "#000000"; x.stroke();
  }

  // ---- fingers ----
  const fingers = new Map();
  let g = null, raf = 0;
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const inLane = (py) => py >= RULER - 4 && py <= RULER + LANE + 3;
  const blockAt = (px, py) => {
    const hit = shownBlocks.filter((k) => px >= xOf(k.a) && px <= xOf(k.b) && py >= k.y - 6 && py <= k.y + k.hh + 6);
    if (hit.length) return hit.find((k) => k.h.id === H.selected()) || hit[hit.length - 1];
    // very short ones are hard to hit
    let best = null, far = 9;
    shownBlocks.forEach((k) => { const l = xOf(k.a), r = xOf(k.b), d = px < l ? l - px : px - r; if (r - l < 18 && d < far && py >= k.y - 6 && py <= k.y + k.hh + 6) { far = d; best = k; } });
    return best;
  };
  function handleAt(px, py) {
    const k = inLane(py) && shownBlocks.find((q) => q.h.id === H.selected());
    if (!k) return null;
    const l = xOf(k.a), r = xOf(k.b), inn = Math.min(10, (r - l) / 4);
    if (px >= l - REACH && px <= l + inn) return { mode: "left", k };
    if (px <= r + REACH && px >= r - inn) return { mode: "right", k };
    return px > l && px < r ? { mode: "move", k } : null;
  }
  const buzz = () => { try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) { /* no motor */ } };
  // sticks to the line in the middle and to the ends of other blocks
  function snap(t, id) {
    let best = t, far = 7 / pps;
    [Player.time].concat(...shownBlocks.filter((k) => k.h.id !== id).map((k) => [k.a, k.b])).forEach((q) => { const d = Math.abs(q - t); if (d < far) { far = d; best = q; } });
    return best;
  }
  function change() { // a block follows the finger
    const h = H.list().find((q) => q.id === g.id);
    if (!h) return;
    const from = Player.from, to = Player.to, t = tOf(g.x) - g.off, was = g.last;
    let start = h.startTime, len = Stage.long(h);
    if (g.mode === "move") {
      const s0 = snap(t, h.id), e0 = snap(t + len, h.id), s = Math.abs(s0 - t) > 1e-9 ? s0 : e0 - len, p = Timing.move(H.list(), h, s, from, to);
      if (p === null) return;
      start = p;
    } else {
      const l = Timing.limits(H.list(), h, from, to), end = start + len;
      if (g.mode === "left") { start = Timing.r3(Math.min(end - Timing.MIN, Math.max(l.lo, snap(t, h.id)))); len = Timing.r3(end - start); } else len = Timing.r3(Math.max(Timing.MIN, Math.min(l.hi, snap(t, h.id)) - start));
    }
    const key = start + "|" + len;
    if (key === was) return;
    if (g.mode !== "move" && was && (Math.abs((g.mode === "left" ? start : start + len) - Player.time) < 0.0005 && !g.stuck)) { buzz(); g.stuck = true; } else if (g.stuck && Math.abs((g.mode === "left" ? start : start + len) - Player.time) > 0.01) g.stuck = false;
    g.last = key;
    H.change(h.id, start, len, g.fresh);
    g.fresh = false;
  }
  // a block that is held at the side of the screen pulls the timeline along
  function edge() {
    raf = 0;
    if (!g || !["move", "left", "right"].includes(g.mode)) return;
    const zone = 34, v = g.x < zone ? g.x - zone : g.x > W - zone ? g.x - (W - zone) : 0;
    if (v && g.moved) { const t = Player.time + ((v / zone) * 5.5) / pps; Player.seek(t); change(); draw(); }
    raf = requestAnimationFrame(edge);
  }
  function glide(t) { // a tap on the sound: the timeline goes there quickly, but not at once
    const a = Player.time, t0 = performance.now(), my = (glide.n = (glide.n || 0) + 1);
    const go = (now) => { if (glide.n !== my || Player.playing) return; const q = Math.min(1, (now - t0) / 170), e = 1 - Math.pow(1 - q, 3); Player.seek(a + (t - a) * e); if (q < 1) requestAnimationFrame(go); };
    if (Player.playing) Player.seek(t); else requestAnimationFrame(go);
  }
  function down(e) {
    if (e.button > 0) return;
    e.preventDefault();
    glide.n = (glide.n || 0) + 1;
    fingers.set(e.pointerId, at(e));
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    if (fingers.size === 2) {
      const [p, q] = [...fingers.values()];
      if (g && g.moved && ["move", "left", "right"].includes(g.mode)) H.done();
      g = { mode: "pinch", far: Math.max(24, Math.abs(p[0] - q[0])), pps, go: g ? g.go : false };
      return;
    }
    if (g) return;
    const [px, py] = at(e), k = handleAt(px, py);
    g = { mode: k ? k.mode : "scroll", id: k ? k.k.h.id : null, finger: e.pointerId, x: px, x0: px, y0: py, moved: false, fresh: true, go: false };
    if (k) { const t = tOf(px); g.off = t - (k.mode === "right" ? k.k.b : k.k.a); }
  }
  function moveIt(e) {
    if (!fingers.has(e.pointerId) || !g) return;
    fingers.set(e.pointerId, at(e));
    if (g.mode === "pinch") {
      if (fingers.size < 2) return;
      const [p, q] = [...fingers.values()];
      zoom(g.pps * (Math.max(24, Math.abs(p[0] - q[0])) / g.far));
      return;
    }
    if (e.pointerId !== g.finger) return;
    const [px] = at(e);
    if (!g.moved) {
      if (Math.abs(px - g.x0) < 5) return;
      g.moved = true;
      if (Player.playing) { Player.pause(); g.go = true; }
      g.t0 = Player.time; g.x0 = px;
      if (g.mode !== "scroll" && !raf) raf = requestAnimationFrame(edge);
    }
    g.x = px;
    if (g.mode === "scroll") Player.scrub(g.t0 - (px - g.x0) / pps); else { change(); draw(); }
  }
  function up(e, off) {
    fingers.delete(e.pointerId);
    if (!g) return;
    if (g.mode === "pinch") { if (!fingers.size) { const go = g.go; g = null; if (go) Player.play(); draw(); } return; }
    if (e.pointerId !== g.finger) return;
    const q = g;
    g = null;
    if (q.moved) { if (q.mode !== "scroll" && !q.fresh) H.done(); if (q.go) Player.play(); draw(); return; }
    if (off) return draw();
    const k = inLane(q.y0) ? blockAt(q.x0, q.y0) : null;
    if (k) H.select(k.h.id === H.selected() ? null : k.h.id);
    else if (inLane(q.y0)) { H.place(tOf(q.x0)); buzz(); } else glide(Math.min(Player.to, Math.max(Player.from, tOf(q.x0))));
    draw();
  }
  function zoom(v) { pps = Math.min(Z[1], Math.max(Z[0], v)); try { localStorage.setItem("ihh_zoom", String(Math.round(pps))); } catch (e) { /* not kept */ } draw(); }

  function setup(canvas, hooks) {
    cv = canvas; x = cv.getContext("2d"); H = hooks;
    const z = +(function () { try { return localStorage.getItem("ihh_zoom"); } catch (e) { return 0; } })();
    if (z >= Z[0] && z <= Z[1]) pps = z;
    sizes();
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", moveIt);
    cv.addEventListener("pointerup", (e) => up(e, false));
    cv.addEventListener("pointercancel", (e) => up(e, true));
    cv.addEventListener("wheel", (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoom(pps * Math.exp(-e.deltaY * 0.004)); else Player.scrub(Player.time + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / pps); }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(() => draw()).observe(cv);
  }
  return { setup, draw, zoom: (k) => zoom(pps * k), glide, get busy() { return !!g && g.moved && g.mode !== "scroll" && g.mode !== "pinch"; }, get scale() { return pps; } };
})();
