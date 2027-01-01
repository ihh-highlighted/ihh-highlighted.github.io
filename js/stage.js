// stage.js - draws the video picture: background, lyrics, highlights and the ihh_highlighted mark. The preview and the
// export use the same function, so the video looks exactly like the preview.
// A project is wide (16:9, sizes meant for 1920 x 1080) or tall (9:16, for 1080 x 1920). Everything is scaled to the canvas.
const Stage = (() => {
  const dims = (p) => (p.format === "tall" ? [1080, 1920] : [1920, 1080]);
  // text size and side space are kept for each format, so switching never spoils the other one
  const sizes = (p) => (p.format === "tall" ? { size: p.settings.fontSizeTall, margin: p.settings.marginTall } : { size: p.settings.fontSize, margin: p.settings.margin });

  // Text widths are asked for thousands of times, so they are remembered until a font arrives.
  const widths = new Map();
  let fontsAt = 0;
  function width(ctx, str) {
    const key = ctx.font + (ctx.letterSpacing || "") + "\u0000" + str;
    let w = widths.get(key);
    if (w === undefined) {
      if (widths.size > 20000) widths.clear();
      w = ctx.measureText(str).width;
      widths.set(key, w);
    }
    return w;
  }

  // space between the letters, where the browser can do it
  const gap = (ctx, s, fs) => { ctx.letterSpacing = s.letterGap ? ((s.letterGap / 100) * fs).toFixed(2) + "px" : "0px"; };
  // All big or all small letters. Every letter stays one letter, or the highlights would move.
  function cased(t, how) {
    if (how === "as") return t;
    let out = "";
    for (const c of t.split("")) { const d = how === "upper" ? c.toUpperCase() : c.toLowerCase(); out += d.length === 1 ? d : c; }
    return out;
  }

  // Middle of the first line: lyrics that fit on one screen sit in the centre, longer ones start near the top.
  function firstLine(n, lh, h) {
    return n * lh <= h * 0.92 ? h / 2 - ((n - 1) * lh) / 2 : h * 0.1 + lh / 2;
  }

  // The lyrics as rows (what fits side by side) and lines (as written), before any movement.
  const kept = [];
  function layout(ctx, w, h, p) {
    if (fontsAt !== StyleKit.fontsAt()) { fontsAt = StyleKit.fontsAt(); widths.clear(); }
    const s = p.settings, z = sizes(p), key = [w, h, s.fontFamily, z.size, z.margin, s.textAlign, s.lineHeight, s.letterGap, s.textCase, fontsAt].join("|");
    const old = kept.find((q) => q.key === key && q.text === p.lyrics);
    if (old) return old.L;
    const k = w / dims(p)[0], fs = z.size * k, left = w * (z.margin / 100), room = w - left * 2, rows = [], lines = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = StyleKit.fontString(s, fs);
    gap(ctx, s, fs);
    let pos = 0;
    cased(p.lyrics, s.textCase).split("\n").forEach((raw, n) => {
      let line = "", from = pos;
      const a = rows.length;
      raw.split(" ").forEach((word) => {
        const longer = line ? line + " " + word : word;
        if (line && width(ctx, longer) > room) {
          rows.push({ text: line, startIdx: from });
          from += line.length + 1;
          line = word;
        } else line = longer;
      });
      rows.push({ text: line, startIdx: from });
      lines.push({ n, start: pos, text: raw.trim(), blank: !raw.trim(), a, b: rows.length });
      pos += raw.length + 1;
    });
    const lh = fs * s.lineHeight, first = firstLine(rows.length, lh, h);
    const done = rows.map((r, i) => {
      const mid = Math.round(first + i * lh), base = Math.round(mid + fs * 0.35), total = width(ctx, r.text);
      let x = s.textAlign === "left" ? left : s.textAlign === "right" ? w - left - total : (w - total) / 2;
      const xs = [x];
      for (const c of r.text.split("")) xs.push((x += width(ctx, c)));
      const top = Math.round(base - fs * 0.78), bottom = Math.round(base + fs * 0.08), words = [];
      let at = r.startIdx;
      r.text.split(" ").forEach((word) => { if (word) words.push({ text: word, startIdx: at, endIdx: at + word.length }); at += word.length + 1; });
      return {
        text: r.text, startIdx: r.startIdx, endIdx: r.startIdx + r.text.length, mid, base, height: lh, xs, words,
        highlightTop: top, highlightHeight: bottom - top, highlightBottom: bottom,
        underlineTop: base + Math.round(fs * 0.11), underlineHeight: Math.max(2, Math.round(fs * 0.07)),
      };
    });
    lines.forEach((l) => {
      l.rows = done.slice(l.a, l.b);
      l.top = first + (l.a - 0.5) * lh; l.bottom = first + (l.b - 0.5) * lh; l.y = (l.top + l.bottom) / 2;
    });
    ctx.letterSpacing = "0px";
    const L = { rows: done, lines, first, lh, fs, k, w, h, anchor: s.textAlign === "left" ? left : s.textAlign === "right" ? w - left : w / 2 };
    kept.unshift({ key, text: p.lyrics, L });
    kept.length = Math.min(kept.length, 5);
    return L;
  }
  const spare = document.createElement("canvas").getContext("2d");
  const measure = (p) => layout(spare, dims(p)[0], dims(p)[1], p); // in full size

  // ---- keyframes: where the page is and how big, at a time ----
  // A place is kept as the lyric line in the middle of the picture (`line`, 12.5 = half-way line 12), or as how far the page is
  // pushed down from its start (`down`, part of the height). So it still fits after a new text size or in the other format.
  const NEAR = 0.12; // seconds: "the same keyframe" tolerance
  function yOf(q, L) {
    if (q.line == null) return (q.down || 0) * L.h;
    const n = Math.floor(q.line), l = L.lines[n], end = L.lines[L.lines.length - 1];
    const y = l ? l.top + (q.line - n) * (l.bottom - l.top) : end.bottom + (q.line - L.lines.length) * L.lh;
    return Math.min(0, L.h / 2 - y);
  }
  function placeOf(y, L) {
    if (y > -3 * L.k) return { down: y < 3 * L.k ? 0 : Math.round((y / L.h) * 1e5) / 1e5 };
    const m = L.h / 2 - y, n = L.lines.findIndex((l) => m < l.bottom), l = L.lines[n];
    const v = l ? n + Math.max(0, (m - l.top) / (l.bottom - l.top)) : L.lines.length + (m - L.lines[L.lines.length - 1].bottom) / L.lh;
    return { line: Math.round(v * 1e5) / 1e5 };
  }
  function points(p) { // without a keyframe at the start, the page starts at the top in its normal size
    const l = p.points.slice().sort((a, b) => a.time - b.time), t0 = p.trimStart || 0;
    if (!l.some((q) => q.time <= t0 + NEAR)) l.unshift({ time: t0, down: 0, size: 1 });
    return l;
  }
  function viewAt(p, L, t) {
    const l = points(p), full = (q) => ({ y: yOf(q, L), size: q.size || 1 });
    if (t <= l[0].time) return full(l[0]);
    for (let i = 0; i < l.length - 1; i++) {
      if (t > l[i + 1].time) continue;
      const a = full(l[i]), b = full(l[i + 1]);
      let f = (t - l[i].time) / Math.max(0.001, l[i + 1].time - l[i].time);
      if (p.settings.ease) f = f * f * (3 - 2 * f);
      return { y: a.y + (b.y - a.y) * f, size: a.size + (b.size - a.size) * f };
    }
    return full(l[l.length - 1]);
  }
  // the creator's own editor counts places from the middle of the whole text: the difference
  function outsideShift(L) {
    const n = L.rows.length;
    return n ? firstLine(n, L.lh, L.h) - L.h / 2 + ((n - 1) * L.lh) / 2 : 0;
  }

  // ---- highlights ----
  const timed = (h) => typeof h.startTime === "number";
  const long = (h) => h.animDuration || DEFAULT_SETTINGS.wipeLen; // how long its wipe takes, in seconds
  const animOf = (h, s) => h.fx || s.anim;
  // How far a highlight is at time t: { u: 0 .. 1 while it comes in, a: how visible it is }. Only the times set by hand count.
  const GONE = { u: 0, a: 0 }, THERE = { u: 1, a: 1 };
  function shown(h, s, t) {
    if (!timed(h) || t < h.startTime) return GONE;
    const len = long(h), u = animOf(h, s) === "none" ? 1 : Math.min(1, (t - h.startTime) / ((len * s.animPart) / 100));
    if (s.after === "stay") return u < 1 ? { u: Anims.ease(s.animEase, u), a: 1 } : THERE;
    const off = Math.min(1, Math.max(0, (t - h.startTime - len - s.afterWait) / 0.4)), a = s.after === "leave" ? 1 - off : 1 - off * (1 - s.afterDim / 100);
    return a > 0.003 ? { u: Anims.ease(s.animEase, u), a } : GONE;
  }
  // Highlights that need no time: all of them when the project says "from the start". Line by line also when none of them has a
  // time, then each one comes in with its line.
  const still = (p) => !!p.allStart || (p.settings.motion === "lines" && !p.highlights.some(timed));
  // Every piece of a highlight: its letters inside one word. f(row, word, x1, x2, seed, first letter, end)
  function pieces(rows, a, b, f) {
    for (const l of rows) {
      if (b <= l.startIdx || a >= l.endIdx) continue;
      for (const w of l.words) {
        const x = Math.max(a, w.startIdx), y = Math.min(b, w.endIdx);
        if (x < y) f(l, w, Math.round(l.xs[x - l.startIdx]), Math.round(l.xs[y - l.startIdx]), a * 977 + x * 31 + y, x, y);
      }
    }
  }
  // what an animation has to know about the box of a piece
  const boxFor = (l, type, x1, x2, x, y, o, style, color, seed) => {
    const q = StyleKit.boxOf(type, x1, x2, l, o);
    return { x1, x2, mid: l.mid, lh: l.height, top: q.top, bottom: q.top + q.h, out: StyleKit.reach(o, l.highlightHeight, style), edges: l.xs.slice(x - l.startIdx, y - l.startIdx + 1), color, seed };
  };
  // o: the style sliders (StyleKit.extras), id: the animation, moves: words that jump right now
  function mark(ctx, rows, a, b, color, type, style, u, id, o, moves) {
    pieces(rows, a, b, (l, w, x1, x2, seed, x, y) => {
      const m = moves && moves.get(w.startIdx), draw = () => StyleKit.drawAnnotation(ctx, type, color, x1, x2, l, style, seed, o);
      if (m) { ctx.save(); jump(ctx, l, w, m); }
      if (u < 1) Anims.run(ctx, id, u, boxFor(l, type, x1, x2, x, y, o, style, color, seed), draw); else draw();
      if (m) ctx.restore();
    });
  }
  // a word that jumps, grows, ...: everything on it moves along
  function jump(ctx, l, w, m) {
    const fs = l.highlightHeight / 0.86, cx = (l.xs[w.startIdx - l.startIdx] + l.xs[w.endIdx - l.startIdx]) / 2;
    ctx.translate(cx + m[0] * fs, l.mid + m[1] * fs);
    if (m[3]) ctx.rotate(m[3]);
    ctx.scale(m[2], m[2]);
    ctx.translate(-cx, -l.mid);
  }
  function jumping(p, t) {
    const s = p.settings, out = new Map();
    p.highlights.forEach((h) => {
      if (!timed(h) || t < h.startTime) return;
      const pose = Anims.wordPose(s.wordFx, (t - h.startTime) / Math.min(0.55, Math.max(0.22, long(h))), s.wordBy / 100);
      if (pose) { let a = h.startIdx; while (a > 0 && !/\s/.test(p.lyrics[a - 1])) a--; out.set(a, pose); }
    });
    return out.size ? out : null;
  }
  function demoMoves(p, u) {
    const pose = Anims.wordPose(p.settings.wordFx, u, p.settings.wordBy / 100), out = new Map();
    if (pose) p.highlights.forEach((h) => { let a = h.startIdx; while (a > 0 && !/\s/.test(p.lyrics[a - 1])) a--; out.set(a, pose); });
    return out.size ? out : null;
  }
  // The letters. marks: [{ h, u, a }], the highlights that are there right now
  function letters(ctx, rows, s, L, marks, moves, o) {
    const fs = L.fs, a = ctx.globalAlpha, edge = (s.textEdge / 100) * fs * 0.22, on = s.textOn !== "same";
    ctx.font = StyleKit.fontString(s, fs);
    gap(ctx, s, fs);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const plain = !edge && !s.textShadow && !moves && s.textRest === 100 && !(on && marks.length);
    const one = (l, q) => ctx.fillText(q.text, Math.round(l.xs[q.startIdx - l.startIdx]), l.base);
    ctx.fillStyle = s.textColor;
    if (plain) { rows.forEach((l) => l.words.forEach((q) => one(l, q))); ctx.letterSpacing = "0px"; return; }
    rows.forEach((l) => l.words.forEach((q) => {
      const mine = marks.filter((m) => m.u > 0 && m.h.startIdx < q.endIdx && m.h.endIdx > q.startIdx), m = moves && moves.get(q.startIdx), x = Math.round(l.xs[q.startIdx - l.startIdx]);
      ctx.save();
      ctx.lineJoin = "round";
      if (m) jump(ctx, l, q, m);
      ctx.globalAlpha = a * (s.textRest / 100 + (1 - s.textRest / 100) * mine.reduce((v, k) => Math.max(v, Math.min(1, k.u) * k.a), 0));
      if (s.textShadow) {
        const k = s.textShadow / 100, z = Anims.scaleOf(ctx), dark = s.textShadowColor === "#000000";
        ctx.save();
        ctx.shadowColor = s.textShadowColor; ctx.shadowBlur = fs * 0.5 * k * z; ctx.shadowOffsetY = dark ? fs * 0.07 * k * z : 0;
        if (edge) { ctx.strokeStyle = s.textEdgeColor; ctx.lineWidth = edge; ctx.strokeText(q.text, x, l.base); } else { ctx.fillStyle = s.textColor; one(l, q); if (!dark) one(l, q); }
        ctx.restore();
      }
      if (edge) { ctx.strokeStyle = s.textEdgeColor; ctx.lineWidth = edge; ctx.strokeText(q.text, x, l.base); }
      const top = on ? mine.filter((k) => k.h.type === "highlight") : [];
      const span = (k) => [l.xs[Math.max(k.h.startIdx, q.startIdx) - l.startIdx], l.xs[Math.min(k.h.endIdx, q.endIdx) - l.startIdx]];
      const still = top.filter((k) => k.u >= 1 && k.a >= 1); // these letters are never drawn in the old color, so no edge of it is left
      ctx.fillStyle = s.textColor;
      if (still.length) {
        ctx.save();
        ctx.beginPath();
        let at = x - fs;
        still.map(span).sort((c, d) => c[0] - d[0]).forEach(([c, d]) => { if (c > at && c > x + 1) ctx.rect(at, l.mid - l.height * 2, c - at, l.height * 4); at = Math.max(at, d); });
        if (at < l.xs[q.endIdx - l.startIdx] - 1) ctx.rect(at, l.mid - l.height * 2, l.xs[q.endIdx - l.startIdx] + fs - at, l.height * 4);
        ctx.clip();
        one(l, q);
        ctx.restore();
      } else one(l, q);
      top.forEach((k) => {
        const [c, d] = span(k), color = s.textOn === "own" ? s.textOnColor : StyleKit.textOn(k.h.color), first = k.h.startIdx <= q.startIdx, last = k.h.endIdx >= q.endIdx;
        const draw = () => { ctx.save(); ctx.beginPath(); ctx.rect(first ? c - fs : c, l.mid - l.height * 2, (last ? d + fs : d) - (first ? c - fs : c), l.height * 4); ctx.clip(); ctx.fillStyle = color; one(l, q); ctx.restore(); };
        const was = ctx.globalAlpha, i = Math.max(k.h.startIdx, q.startIdx), j = Math.min(k.h.endIdx, q.endIdx);
        ctx.globalAlpha = was * k.a;
        if (k.u >= 1) draw(); else Anims.run(ctx, animOf(k.h, s), k.u, boxFor(l, "highlight", c, d, i, j, o, s.hlStyle, k.h.color, k.h.startIdx * 977 + i * 31 + j), draw, true);
        ctx.globalAlpha = was;
      });
      ctx.restore();
    }));
    ctx.letterSpacing = "0px";
  }
  // Dotted lines where the syllables of a word meet, only in the editor. Dark and light take turns, so they can be seen on every color.
  //   at: the letters in front of which there is one
  function dotted(ctx, rows, at) {
    rows.forEach((l) => {
      const fs = l.highlightHeight / 0.86, w = Math.max(1.5, fs * 0.055), step = fs * 0.1, top = l.highlightTop - fs * 0.08, n = Math.round((l.highlightHeight + fs * 0.2) / step);
      at.forEach((i) => {
        if (i <= l.startIdx || i >= l.endIdx) return;
        const x = l.xs[i - l.startIdx] - w / 2;
        for (let k = 0; k < n; k++) { ctx.fillStyle = k % 2 ? "#ffffff" : "#000000"; ctx.fillRect(x, top + k * step, w, step); }
      });
    });
  }
  const BLEND = { multiply: "multiply", screen: "screen", overlay: "overlay", difference: "difference" };
  // h: a highlight, or a whole line (h.unit)
  function outline(ctx, rows, h, k) {
    rows.forEach((l) => (h.unit ? (l.words.length ? [{ startIdx: l.startIdx, endIdx: l.endIdx }] : []) : l.words).forEach((w) => {
      const a = Math.max(h.startIdx, w.startIdx), b = Math.min(h.endIdx, w.endIdx);
      if (a >= b) return;
      const under = h.type === "underline", x1 = l.xs[a - l.startIdx] - 8 * k, x2 = l.xs[b - l.startIdx] + 8 * k;
      const top = (under ? l.underlineTop - 8 * k : l.highlightTop) - 6 * k, bottom = (under ? l.underlineTop + l.underlineHeight + 8 * k : l.highlightBottom) + 6 * k;
      ctx.save();
      ctx.globalAlpha = 1; // also on a dimmed line
      [["#000000", 10], ["#ffffff", 5]].forEach(([c, lw]) => { ctx.strokeStyle = c; ctx.lineWidth = Math.max(2, lw * k); ctx.strokeRect(x1, top, x2 - x1, bottom - top); });
      ctx.restore();
    }));
  }

  // the watermark: the logo, drawn with the same numbers as .wm in app.css, on a black box. In the corner of a wide video, at the
  // top of a tall one (the buttons of Shorts and Reels cover the rest)
  function brand(ctx, w, h) {
    const tall = h > w, k = w / (tall ? 1080 : 1920), fs = 25 * k, a = "ihh_", b = "highlighted";
    ctx.save();
    ctx.font = "600 " + fs + 'px "Jost UI", jost, sans-serif';
    ctx.letterSpacing = -0.02 * fs + "px";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width, in1 = 0.14 * fs, box = 1.16 * fs, padX = 10 * k, padY = 6.5 * k, bh = box + padY * 2, bw = wa + wb + in1 * 2 + padX * 2;
    const x = tall ? (w - bw) / 2 : w - bw - 34 * k, y = tall ? 92 * k : h - bh - 30 * k, base = y + padY + 0.9 * fs;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = "#000000";
    ctx.fillRect(x, y, bw, bh);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + padX + wa, y + padY, wb + in1 * 2, box);
    ctx.fillText(a, x + padX, base);
    ctx.fillStyle = "#000000";
    ctx.fillText(b, x + padX + wa + in1, base);
    ctx.restore();
  }

  // Draws one picture. v: { p (project), t (song time), shift, size (moved or zoomed by hand and not saved yet), page (show this
  // slide or line whatever the time), show, selected (the highlight or line with a frame around it), drag }
  //   swap: { i, sec } the change from slide or line i to the next one, to show how it moves (Motion.demo)
  //   real: with show "all", the lines still come in and dim as in the video
  //   cuts: letters with a dotted line in front of them, see dotted
  //   demo: 0 .. 1, every highlight that far into its animation (to show a new animation right after it was chosen)
  //   show "video": as in the video   "all": every highlight, whatever its time   "ghost": as in the video, the others faint
  // Returns the pieces that were drawn, so taps can be matched to words: [{ rows, z, x, y }], on the canvas at row * z + x|y.
  function draw(ctx, w, h, v) {
    const p = v.p, s = p.settings;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowColor = "transparent";
    Back.draw(ctx, w, h, s.bg, p.id, v.t);
    const spots = [];
    if (p.lyrics.trim()) {
      const L = layout(ctx, w, h, p), sel = v.selected || null, free = p.allStart || (v.show !== "ghost" && still(p));
      const marks = p.highlights.map((m) => Object.assign({ h: m }, v.demo != null ? { u: animOf(m, s) === "none" ? (v.demo > 0.15 ? 1 : 0) : Anims.ease(s.animEase, v.demo), a: 1 } : v.show === "all" || free ? THERE : shown(m, s, v.t)));
      const moves = s.wordFx === "none" ? null : v.demo != null ? demoMoves(p, v.demo) : v.show === "all" || free ? null : jumping(p, v.t);
      const piece = (rows, z, x, y, a) => {
        ctx.setTransform(z, 0, 0, z, x, y);
        ctx.globalAlpha = a;
        const o = StyleKit.extras(s, L.fs), a1 = (a * s.hlOpacity) / 100;
        marks.forEach((k) => {
          const m = k.h;
          if (v.show === "ghost" && (k.u < 1 || k.a < 1)) {
            ctx.globalAlpha = 0.28 * a;
            mark(ctx, rows, m.startIdx, m.endIdx, m.color, m.type, "solid", 1);
          }
          if (k.u <= 0) return;
          ctx.globalAlpha = a1 * k.a;
          if (BLEND[s.hlBlend]) ctx.globalCompositeOperation = BLEND[s.hlBlend];
          mark(ctx, rows, m.startIdx, m.endIdx, m.color, m.type, s.hlStyle, k.u, animOf(m, s), o, moves);
          ctx.globalCompositeOperation = "source-over";
        });
        ctx.globalAlpha = a1;
        if (v.drag) v.drag.ranges.forEach(([b, e]) => mark(ctx, rows, b, e, v.drag.color, v.drag.type, s.hlStyle, 1, "none", o));
        ctx.globalAlpha = a;
        letters(ctx, rows, s, L, v.drag ? marks.concat(v.drag.ranges.map(([b, e]) => ({ h: { startIdx: b, endIdx: e, color: v.drag.color, type: v.drag.type }, u: 1, a: 1 }))) : marks, moves, o);
        if (v.cuts) dotted(ctx, rows, v.cuts);
        if (sel) outline(ctx, rows, sel, L.k / z);
        if (a > 0.3) spots.push({ rows, z, x, y });
      };
      const plan = Motion.plan(p, L);
      if (!plan) {
        const at = viewAt(p, L, v.t), z = v.size || at.size, y = at.y + (v.shift || 0) * L.k;
        const oy = (h / 2) * (1 - z) + y * z, near = L.rows.filter((l) => l.mid * z + oy > -L.lh * z * 2 && l.mid * z + oy < h + L.lh * z * 2);
        piece(near, z, L.anchor * (1 - z), z === 1 ? Math.round(oy) : oy, 1);
      } else {
        ((v.swap && Motion.demo(plan, v.swap.i, v.swap.sec, s, L)) || Motion.pose(plan, v.t, s, L, { page: v.page, whole: v.show === "all" && !v.real })).forEach((G) => G.items.forEach((it) => {
          const y = h / 2 + G.y + (it.dy - G.mid) * G.k;
          if (it.line.bottom * G.k + y < 0 || it.line.top * G.k + y > h) return;
          piece(it.line.rows, G.k, L.anchor * (1 - G.k) + G.x + it.dx * G.k, G.k === 1 && it.dy === 0 && !G.y ? Math.round(y) : y, it.a);
        }));
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (p.mark) brand(ctx, w, h);
    return spots;
  }

  // ---- what is under a finger (x, y in canvas pixels) ----
  const inside = (o, x, y) => [(x - o.x) / o.z, (y - o.y) / o.z];
  // The word a finger means.
  //   reach: how far below a word still counts, in canvas pixels
  //   drag: always the word above the finger, never the one it is on. The lines can be close together, and then a finger that goes
  //   along below a word is on the next line already. For a tap it is the word itself, or the one above when it is between two lines.
  function wordAt(spots, x, y, fs, reach, drag) {
    let best = null, least = Infinity;
    spots.forEach((o) => {
      const [a, b] = inside(o, x, y);
      o.rows.forEach((l) => {
        const under = b - l.highlightBottom, far = Math.max(drag ? l.height : fs, reach / o.z);
        if (under > far || b < (drag ? l.highlightBottom - fs * 0.15 : l.highlightTop - fs * 0.2)) return;
        const dy = Math.max(0, under);
        l.words.forEach((w) => {
          const dx = Math.max(0, l.xs[w.startIdx - l.startIdx] - a, a - l.xs[w.endIdx - l.startIdx]), d = dy * 1000 + dx;
          if (dx <= fs * 0.25 && d < least) { least = d; best = { spot: o, line: l, word: w }; }
        });
      });
    });
    return best;
  }
  // the letter of that word above the finger. Next to the word it is the first or the last one
  function letterAt(hit, x) {
    const a = inside(hit.spot, x, 0)[0], l = hit.line;
    let i = hit.word.startIdx;
    while (i < hit.word.endIdx - 1 && a >= l.xs[i + 1 - l.startIdx]) i++;
    return i;
  }
  function marksAt(spots, marks, x, y, fs) {
    return marks.filter((m) => spots.some((o) => {
      const [a, b] = inside(o, x, y);
      return o.rows.some((l) => {
        if (b < l.highlightTop - fs * 0.15 || b > l.underlineTop + l.underlineHeight + fs * 0.15) return false;
        return l.words.some((w) => {
          const p = Math.max(m.startIdx, w.startIdx), q = Math.min(m.endIdx, w.endIdx);
          return p < q && a >= l.xs[p - l.startIdx] - fs * 0.12 && a <= l.xs[q - l.startIdx] + fs * 0.12;
        });
      });
    }));
  }

  return { NEAR, dims, sizes, draw, layout, measure, viewAt, yOf, placeOf, outsideShift, timed, still, long, wordAt, letterAt, marksAt };
})();
