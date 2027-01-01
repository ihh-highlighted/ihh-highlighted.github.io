// motion.js - how the lyrics move in the video (Style > Lyrics movement).
//   scroll   one long page that moves between the keyframes
//   slides   the lyrics stand still, one block after another
//   lines    a slide fills up line by line
//   focus    the page glides to the line that is on, the others are dimmed
// In the last three every slide or line gets its time by hand in Timing, like a highlight: at that moment it starts to come in,
// and `len` seconds later it is there. Without a time it is not shown (the very first one is there from the start).
const Motion = (() => {
  const MODES = [
    ["scroll", "Scroll", "One long page that you move"],
    ["slides", "Slides", "A few lines at a time"],
    ["lines", "Line by line", "Slides that fill up, one line at a time"],
    ["focus", "Focus", "Only the line that is on is bright"],
  ];
  const TRANS = [["rise", "Lines rise in"], ["fade", "Fade"], ["push", "Push sideways"], ["up", "Push up"], ["zoom", "Zoom"], ["cut", "Cut"]];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const out3 = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const in2 = (x) => { x = clamp(x, 0, 1); return x * x; };
  const inOut = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

  // where each slide starts (positions in `lines`). An empty line always starts a new one.
  function autoCuts(lines, per) {
    const cuts = [];
    let k = 0;
    while (k < lines.length) {
      while (k < lines.length && lines[k].blank) k++;
      if (k >= lines.length) break;
      let e = k, rows = 0;
      while (e < lines.length && !lines[e].blank) rows += lines[e++].rows.length;
      const share = rows / Math.ceil(rows / per), first = cuts.length; // shared evenly: never a last slide with one lost line
      let done = 0, here = 0;
      cuts.push(k);
      for (let j = k; j < e; j++) {
        const r = lines[j].rows.length;
        if (here > 0 && (here + r > per || done + r / 2 > share * (cuts.length - first))) { cuts.push(j); here = 0; }
        here += r; done += r;
      }
      k = e;
    }
    return cuts;
  }

  // The whole song as slides and as units: the things that get a time (a slide, or a line). L = the layout from stage.js
  function plan(p, L) {
    const s = p.settings, mode = s.motion, lines = L.lines, real = lines.filter((l) => !l.blank);
    if (mode === "scroll" || !real.length) return null;
    const sig = JSON.stringify([mode, s.slideLines, s.slideDur, p.cuts, p.cues, p.trimStart]);
    if (L.plan && L.planSig === sig) return L.plan;
    const box = L.h * 0.86, per = clamp(Math.min(s.slideLines, Math.floor(box / L.lh)), 1, 12);
    let cuts = autoCuts(lines, per);
    if (p.cuts) {
      const at = new Set(p.cuts), hand = [];
      lines.forEach((l, i) => { if (!l.blank && at.has(l.start)) hand.push(i); });
      const first = lines.indexOf(real[0]);
      cuts = hand[0] === first ? hand : [first].concat(hand);
    }
    const cue = new Map(p.cues.map((c) => [c.at, c]));
    const slides = cuts.map((c, n) => {
      const part = lines.slice(c, n + 1 < cuts.length ? cuts[n + 1] : lines.length);
      while (part[part.length - 1].blank) part.pop();
      const top = part[0].top, bottom = part[part.length - 1].bottom;
      return { n, at: c, lines: part.filter((l) => !l.blank), mid: (top + bottom) / 2, k: Math.min(1, box / (bottom - top)) };
    });
    const units = mode === "slides"
      ? slides.map((x) => ({ at: x.lines[0].start, text: x.lines[0].text, slide: x, line: x.lines[0] }))
      : real.map((l) => ({ at: l.start, text: l.text, slide: slides.find((x) => x.lines.includes(l)), line: l }));
    units.forEach((u, i) => { const c = cue.get(u.at); u.i = i; u.time = c ? c.time : null; u.len = (c && c.len) || s.slideDur; });
    const P = Object.assign(when(mode, slides, units, (u) => {
      if (u.time === null) return { t: u.i ? null : START, len: 0.001 };
      return u.time <= (p.trimStart || 0) + 0.001 ? { t: u.time - 1, len: 0.001 } : { t: u.time, len: u.len }; // from before the video starts: it is there already
    }), { lines, real });
    L.plan = P; L.planSig = sig;
    return P;
  }
  const START = -1e9;
  // What comes when. f(unit) -> { t: when it starts to come in (null: never), len: how long that takes }
  function when(mode, slides, units, f) {
    const S = slides.map((x) => Object.assign({}, x)), U = units.map((u) => Object.assign({}, u, { slide: S[u.slide.n] }, f(u)));
    let order = U;
    if (mode === "lines") { // a slide comes with its first line
      S.forEach((x) => { const a = U.filter((q) => q.slide === x && q.t !== null).sort((c, d) => c.t - d.t)[0]; x.t = a ? a.t : null; x.len = a ? a.len : 0; });
      order = S;
    }
    order = order.filter((x) => x.t !== null).sort((a, b) => a.t - b.t);
    order.forEach((x, i) => { const next = order.slice(i + 1).find((q) => q.t > x.t); x.dur = Math.min(x.len, next ? Math.max(0.05, next.t - x.t) : 60); }); // the next one does not wait
    return { mode, slides: S, units: U, order };
  }

  // The change to the next slide or line, to show it in the preview while the movement is chosen. i: the unit that is looked at,
  // sec: since it began. null: it is over, or there is nothing to change to.
  const demoOf = (M, i, s) => {
    const n = M.units.length, a = i + 1 < n ? i : i - 1, d = s.slideDur, now = { t: START, len: 0.001 }, no = { t: null, len: 0 };
    if (a < 0) return null;
    if (M.mode === "slides") return { long: 0.9 + d, f: (u) => (u.i === a ? now : u.i === a + 1 ? { t: 0.3, len: d } : no) };
    if (M.mode === "focus") return { long: 1.8 + 2 * d, f: (u) => (u.i === a ? now : u.i <= a + 2 && u.i > a ? { t: 0.3 + (u.i - a - 1) * (d + 0.5), len: d } : no) };
    const A = M.units[i].slide, B = M.slides[A.n + 1] || null, list = M.units.filter((u) => u.slide === (B || A)), gap = Math.max(0.45, d);
    return { long: 0.9 + d + list.length * gap, f: (u) => (u.slide === A && B ? now : u.slide === (B || A) ? { t: 0.3 + list.indexOf(u) * gap, len: d } : no) };
  };
  function demo(M, i, sec, s, L) {
    const d = demoOf(M, i, s);
    return d && sec < d.long ? pose(Object.assign(when(M.mode, M.slides, M.units, d.f), { lines: M.lines, real: M.real }), sec, s, L, {}) : null;
  }

  // the unit that is on at time t (-1 = nothing yet)
  function on(P, t) {
    let best = -1, at = -Infinity;
    P.units.forEach((u) => { if (u.t !== null && u.t <= t + 0.001 && u.t >= at) { at = u.t; best = u.i; } });
    return best;
  }

  // What is on the picture at time t: [{ mid, k, x, y, items: [{ line, a, dx, dy }] }]
  // o: { page: show this unit whatever the time, whole: everything of a slide at once (while editing) }
  function pose(P, t, s, L, o) {
    const W = L.w, H = L.h, lh = L.lh, all = (x) => [{ mid: x.mid, k: x.k, x: 0, y: 0, items: x.lines.map((line) => ({ line, a: 1, dx: 0, dy: 0 })) }];
    if (P.mode === "focus") {
      const R = P.order;
      let mid = P.real[0].y, n = -1;
      if (o.page != null) mid = P.units[o.page].line.y;
      else {
        while (n + 1 < R.length && t >= R[n + 1].t) n++;
        if (n >= 0) { const a = n ? R[n - 1].line.y : P.real[0].y; mid = a + (R[n].line.y - a) * inOut((t - R[n].t) / R[n].dur); }
      }
      const dim = o.page != null || o.whole ? 0 : s.lineDim / 100;
      return [{ mid, k: 1, x: 0, y: 0, items: P.real.map((line) => {
        let lit = 0;
        if (n >= 0) { const p = smooth((t - R[n].t) / R[n].dur); lit = line === R[n].line ? p : n && line === R[n - 1].line ? 1 - p : 0; } else lit = line === P.real[0] ? 1 : 0;
        return { line, a: 1 - dim * (1 - lit), dx: 0, dy: 0 };
      }) }];
    }
    if (o.page != null) return all(P.units[o.page].slide);
    const R = P.order, slideOf = (x) => x.slide || x;
    let n = -1;
    while (n + 1 < R.length && t >= R[n + 1].t) n++;
    if (o.whole) { const u = on(P, t); return all(u < 0 ? P.slides[0] : P.units[u].slide); }
    if (n < 0) return [];

    const S = slideOf(R[n]), p = clamp((t - R[n].t) / R[n].dur, 0, 1), O = n ? slideOf(R[n - 1]) : null, tr = s.slideTrans, groups = [];
    const items = (G, fn) => {
      const shown = P.mode === "slides" ? null : P.units.filter((u) => u.slide === G);
      const last = shown && shown.filter((u) => u.t !== null && u.t <= t + 0.001).sort((a, b) => a.t - b.t).pop();
      return G.lines.map((line, j) => {
        const it = { line, a: 1, dx: 0, dy: 0 };
        if (shown) {
          const u = shown.find((q) => q.line === line);
          if (u.t === null) it.a = 0;
          else if (u.t > G.t + 0.001) { const r = clamp((t - u.t) / u.len, 0, 1); it.a = smooth(r); it.dy = (1 - out3(r)) * lh * 0.35; }
          if (last && last !== u && u.t !== null && u.t < last.t) it.a *= 1 - (s.lineDim / 100) * smooth((t - last.t) / last.len);
        }
        if (fn) fn(it, j, G.lines.length);
        return it;
      }).filter((it) => it.a > 0.004);
    };
    const g = (G, place, fn) => { if (G) groups.push(Object.assign({ mid: G.mid, k: G.k, x: 0, y: 0, items: items(G, fn) }, place)); };
    if (p >= 1) { g(S, {}); return groups; }
    if (tr === "cut") { g(O, {}); return groups; }
    if (tr === "push" || tr === "up") {
      const e = inOut(p);
      g(O, tr === "push" ? { x: -W * e } : { y: -H * e });
      g(S, tr === "push" ? { x: W * (1 - e) } : { y: H * (1 - e) });
    } else if (tr === "zoom") {
      const e1 = smooth(p / 0.6), e2 = out3((p - 0.25) / 0.75);
      if (O) g(O, { k: O.k * (1 + 0.1 * in2(p / 0.6)) }, (it) => { it.a *= 1 - e1; });
      g(S, { k: S.k * (0.9 + 0.1 * e2) }, (it) => { it.a *= smooth((p - 0.25) / 0.6); });
    } else if (tr === "fade") {
      g(O, {}, (it) => { it.a *= 1 - smooth(p / 0.55); });
      g(S, {}, (it) => { it.a *= smooth((p - 0.4) / 0.6); });
    } else { // line after line, out at the top and in from below
      const step = (j, c) => (c > 1 ? (0.32 * j) / (c - 1) : 0);
      g(O, {}, (it, j, c) => { const q = clamp((p - step(j, c) * 0.5) / 0.42, 0, 1); it.a *= 1 - smooth(q); it.dy -= in2(q) * lh * 0.55; });
      g(S, {}, (it, j, c) => { const q = clamp((p - 0.28 - step(j, c)) / 0.4, 0, 1); it.a *= smooth(q); it.dy += (1 - out3(q)) * lh * 0.7; });
    }
    return groups;
  }

  // small moving pictures for the buttons
  function sample(cv, mode, t) {
    const x = cv.getContext("2d"), W = cv.width, H = cv.height, wd = [118, 92, 106, 80, 112, 96, 120, 84];
    const bar = (y, w, a) => { x.globalAlpha = clamp(a, 0, 1); x.fillStyle = "#fff"; x.fillRect(18, y, w, 8); x.globalAlpha = 1; };
    x.fillStyle = "#17171a";
    x.fillRect(0, 0, W, H);
    const u = (t / 0.9) % 8, k = Math.floor(u), f = u - k;
    if (mode === "scroll" || mode === "focus") {
      const pos = mode === "scroll" ? u : k + inOut((f - 0.6) / 0.4);
      for (let i = -3; i < 12; i++) bar(H / 2 - 4 + (i - pos) * 17, wd[((i % 8) + 8) % 8], mode === "focus" ? 0.28 + 0.72 * clamp(1 - Math.abs(i - pos), 0, 1) : 0.8);
    } else {
      const b = Math.floor(k / 4) * 4, r = k - b, p = smooth((u - b) / 0.35);
      for (let i = 0; i < 4; i++) bar(16 + i * 17, wd[b + i], mode === "slides" ? 0.8 * p : i < r ? 0.8 : i === r ? 0.8 * smooth(f / 0.35) : 0);
    }
  }

  // the same for the changes between slides: three small slides, moved by the real thing
  const FAKE = (() => {
    const wd = [96, 70, 84, 64, 92, 78], slides = [0, 1, 2].map((n) => ({ n, k: 1, mid: 0, lines: [0, 1, 2].map((j) => ({ y: (j - 1) * 17, w: wd[(n % 2) * 3 + j] })) }));
    return when("slides", slides, slides.map((x, i) => ({ i, slide: x })), (u) => (u.i ? { t: u.i * 1.2 - 0.6, len: 0.55 } : { t: START, len: 0.001 }));
  })();
  function sampleChange(cv, tr, t) {
    const x = cv.getContext("2d"), W = cv.width, H = cv.height;
    x.globalAlpha = 1; x.fillStyle = "#17171a"; x.fillRect(0, 0, W, H); x.fillStyle = "#fff";
    pose(FAKE, t % 2.4, { slideTrans: tr, lineDim: 0 }, { w: W, h: H, lh: 17 }, {}).forEach((G) => G.items.forEach((it) => { x.globalAlpha = 0.85 * it.a; x.fillRect(W / 2 + G.x + (-48 + it.dx) * G.k, H / 2 + G.y + (it.line.y + it.dy) * G.k - 4, it.line.w * G.k, 8 * G.k); }));
    x.globalAlpha = 1;
  }

  return { MODES, TRANS, plan, on, pose, demo, demoLong: (M, i, s) => { const d = demoOf(M, i, s); return d ? d.long : 0; }, sample, sampleChange };
})();
