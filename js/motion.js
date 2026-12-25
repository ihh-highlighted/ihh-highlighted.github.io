// motion.js - how the lyrics move in the video (Style > Lyrics movement).
//   scroll   one long page that moves between the keyframes
//   slides   the lyrics stand still, one block after another
//   lines    a slide fills up line by line
//   focus    the page glides to the line that is on, the others are dimmed
// In the last three every slide or line gets its time by hand: at that moment it is there. Without a time it is not
// shown (the very first one is there from the start).
const Motion = (() => {
  const MODES = [
    ["scroll", "Scroll", "One long page. It moves and zooms between the keyframes you set."],
    ["slides", "Slides", "The lyrics stand still, one block after another. You set when each slide starts."],
    ["lines", "Line by line", "Slides that fill up one line at a time. You set when each line comes in."],
    ["focus", "Focus", "The line that is on stays in the middle, the others are dimmed. You set when each line is on."],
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
    const sig = JSON.stringify([mode, s.slideLines, s.slideDur, p.cuts, p.cues]);
    if (L.plan && L.planSig === sig) return L.plan;
    const box = L.h * 0.86, per = clamp(Math.min(s.slideLines, Math.floor(box / L.lh)), 1, 12);
    let cuts = autoCuts(lines, per);
    if (p.cuts) {
      const at = new Set(p.cuts), hand = [];
      lines.forEach((l, i) => { if (!l.blank && at.has(l.start)) hand.push(i); });
      const first = lines.indexOf(real[0]);
      cuts = hand[0] === first ? hand : [first].concat(hand);
    }
    const time = new Map(p.cues.map((c) => [c.at, c.time]));
    const slides = cuts.map((c, n) => {
      const part = lines.slice(c, n + 1 < cuts.length ? cuts[n + 1] : lines.length);
      while (part[part.length - 1].blank) part.pop();
      const top = part[0].top, bottom = part[part.length - 1].bottom;
      return { n, at: c, lines: part.filter((l) => !l.blank), mid: (top + bottom) / 2, k: Math.min(1, box / (bottom - top)) };
    });
    const units = mode === "slides"
      ? slides.map((x) => ({ at: x.lines[0].start, text: x.lines[0].text, slide: x, line: x.lines[0] }))
      : real.map((l) => ({ at: l.start, text: l.text, slide: slides.find((x) => x.lines.includes(l)), line: l }));
    units.forEach((u, i) => { u.i = i; u.time = time.has(u.at) ? time.get(u.at) : null; u.t = u.time !== null ? u.time : i ? null : -1e9; });

    // what comes when. The change into something is over at its time, so it starts a little earlier.
    const order = (list) => {
      const o = list.filter((x) => x.t !== null).sort((a, b) => a.t - b.t);
      o.forEach((x, i) => { x.dur = clamp(s.slideDur, 0.05, i ? Math.max(0.05, x.t - o[i - 1].t) : 9); x.from = x.t - x.dur; });
      return o;
    };
    const P = { mode, slides, units, lines, real };
    if (mode === "lines") {
      slides.forEach((x) => {
        const u = units.filter((q) => q.slide === x && q.t !== null);
        x.t = u.length ? Math.min(...u.map((q) => q.t)) : null;
      });
      P.order = order(slides);
    } else P.order = order(units);
    L.plan = P; L.planSig = sig;
    return P;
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
        while (n + 1 < R.length && t >= R[n + 1].from) n++;
        if (n >= 0) { const a = n ? R[n - 1].line.y : P.real[0].y; mid = a + (R[n].line.y - a) * inOut((t - R[n].from) / R[n].dur); }
      }
      const dim = o.page != null || o.whole ? 0 : s.lineDim / 100;
      return [{ mid, k: 1, x: 0, y: 0, items: P.real.map((line) => {
        let lit = 0;
        if (n >= 0) { const p = smooth((t - R[n].from) / R[n].dur); lit = line === R[n].line ? p : n && line === R[n - 1].line ? 1 - p : 0; } else lit = line === P.real[0] ? 1 : 0;
        return { line, a: 1 - dim * (1 - lit), dx: 0, dy: 0 };
      }) }];
    }
    if (o.page != null) return all(P.units[o.page].slide);
    const R = P.order, slideOf = (x) => x.slide || x;
    let n = -1;
    while (n + 1 < R.length && t >= R[n + 1].from) n++;
    if (o.whole) { const u = on(P, t); return all(u < 0 ? P.slides[0] : P.units[u].slide); }
    if (n < 0) return [];

    const S = slideOf(R[n]), p = R[n].t < -1e8 ? 1 : clamp((t - R[n].from) / R[n].dur, 0, 1), O = n ? slideOf(R[n - 1]) : null, tr = s.slideTrans, groups = [];
    const items = (G, fn) => {
      const shown = P.mode === "slides" ? null : P.units.filter((u) => u.slide === G);
      const last = shown && shown.filter((u) => u.t !== null && u.t <= t + 0.001).sort((a, b) => a.t - b.t).pop();
      return G.lines.map((line, j) => {
        const it = { line, a: 1, dx: 0, dy: 0 };
        if (shown) {
          const u = shown.find((q) => q.line === line);
          if (u.t === null) it.a = 0;
          else if (u.t > G.t + 0.001) { const r = clamp((t - (u.t - 0.35)) / 0.35, 0, 1); it.a = smooth(r); it.dy = (1 - out3(r)) * lh * 0.35; }
          if (last && last !== u && u.t !== null && u.t < last.t) it.a *= 1 - (s.lineDim / 100) * smooth((t - last.t + 0.35) / 0.35);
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

  return { MODES, TRANS, plan, on, pose, sample };
})();
