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
    const key = ctx.font + "\u0000" + str;
    let w = widths.get(key);
    if (w === undefined) {
      if (widths.size > 20000) widths.clear();
      w = ctx.measureText(str).width;
      widths.set(key, w);
    }
    return w;
  }

  // Middle of the first line: lyrics that fit on one screen sit in the centre, longer ones start near the top.
  function firstLine(n, lh, h) {
    return n * lh <= h * 0.92 ? h / 2 - ((n - 1) * lh) / 2 : h * 0.1 + lh / 2;
  }

  // The lyrics as rows (what fits side by side) and lines (as written), before any movement.
  const kept = [];
  function layout(ctx, w, h, p) {
    if (fontsAt !== StyleKit.fontsAt()) { fontsAt = StyleKit.fontsAt(); widths.clear(); }
    const s = p.settings, z = sizes(p), key = [w, h, s.fontFamily, z.size, z.margin, s.textAlign, s.lineHeight, fontsAt].join("|");
    const old = kept.find((q) => q.key === key && q.text === p.lyrics);
    if (old) return old.L;
    const k = w / dims(p)[0], fs = z.size * k, left = w * (z.margin / 100), room = w - left * 2, rows = [], lines = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = StyleKit.fontString(s, fs);
    let pos = 0;
    p.lyrics.split("\n").forEach((raw, n) => {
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
  // How much of a highlight is there at time t: 0 .. 1. Only the times set by hand count.
  function shown(h, s, t) {
    if (!timed(h) || t < h.startTime) return 0;
    return s.wipe ? Math.min(1, (t - h.startTime) / long(h)) : 1;
  }
  function mark(ctx, rows, a, b, color, type, style, part) {
    for (const l of rows) {
      if (b <= l.startIdx || a >= l.endIdx) continue;
      for (const w of l.words) {
        const x = Math.max(a, w.startIdx), y = Math.min(b, w.endIdx);
        if (x >= y) continue;
        const x1 = Math.round(l.xs[x - l.startIdx]), x2 = Math.round(l.xs[y - l.startIdx]), seed = a * 977 + x * 31 + y;
        if (part < 1) {
          const pad = l.height * 0.2; // some looks bleed a little to the left
          ctx.save();
          ctx.beginPath();
          ctx.rect(x1 - pad, l.mid - l.height * 1.5, pad + (x2 - x1) * part, l.height * 3);
          ctx.clip();
        }
        StyleKit.drawAnnotation(ctx, type, color, x1, x2, l, style, seed);
        if (part < 1) ctx.restore();
      }
    }
  }
  function outline(ctx, rows, h, k) {
    rows.forEach((l) => l.words.forEach((w) => {
      const a = Math.max(h.startIdx, w.startIdx), b = Math.min(h.endIdx, w.endIdx);
      if (a >= b) return;
      const under = h.type === "underline", x1 = l.xs[a - l.startIdx] - 8 * k, x2 = l.xs[b - l.startIdx] + 8 * k;
      const top = (under ? l.underlineTop - 8 * k : l.highlightTop) - 6 * k, bottom = (under ? l.underlineTop + l.underlineHeight + 8 * k : l.highlightBottom) + 6 * k;
      ctx.save();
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
  // slide or line whatever the time), show, selected, drag }
  //   real: with show "all", the lines still come in and dim as in the video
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
      const L = layout(ctx, w, h, p), sel = v.selected && p.highlights.find((m) => m.id === v.selected);
      const piece = (rows, z, x, y, a) => {
        ctx.setTransform(z, 0, 0, z, x, y);
        ctx.globalAlpha = a;
        p.highlights.forEach((m) => {
          const part = v.show === "all" ? 1 : shown(m, s, v.t);
          if (v.show === "ghost" && part < 1) {
            ctx.globalAlpha = 0.28 * a;
            mark(ctx, rows, m.startIdx, m.endIdx, m.color, m.type, "solid", 1);
            ctx.globalAlpha = a;
          }
          if (part > 0) mark(ctx, rows, m.startIdx, m.endIdx, m.color, m.type, s.hlStyle, part);
        });
        if (v.drag) v.drag.ranges.forEach(([b, e]) => mark(ctx, rows, b, e, v.drag.color, v.drag.type, s.hlStyle, 1));
        ctx.font = StyleKit.fontString(s, L.fs);
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = s.textColor;
        rows.forEach((l) => l.words.forEach((q) => ctx.fillText(q.text, Math.round(l.xs[q.startIdx - l.startIdx]), l.base)));
        if (sel) outline(ctx, rows, sel, L.k / z);
        if (a > 0.3) spots.push({ rows, z, x, y });
      };
      const plan = Motion.plan(p, L);
      if (!plan) {
        const at = viewAt(p, L, v.t), z = v.size || at.size, y = at.y + (v.shift || 0) * L.k;
        const oy = (h / 2) * (1 - z) + y * z, near = L.rows.filter((l) => l.mid * z + oy > -L.lh * z * 2 && l.mid * z + oy < h + L.lh * z * 2);
        piece(near, z, L.anchor * (1 - z), z === 1 ? Math.round(oy) : oy, 1);
      } else {
        Motion.pose(plan, v.t, s, L, { page: v.page, whole: v.show === "all" && !v.real }).forEach((G) => G.items.forEach((it) => {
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
  function wordAt(spots, x, y, fs) {
    let best = null, far = Infinity;
    spots.forEach((o) => {
      const [a, b] = inside(o, x, y);
      o.rows.forEach((l) => {
        if (b < l.highlightTop - fs * 0.2 || b > l.highlightBottom + fs * 0.2) return;
        l.words.forEach((w) => {
          const p = l.xs[w.startIdx - l.startIdx], q = l.xs[w.endIdx - l.startIdx];
          if (a < p - fs * 0.25 || a > q + fs * 0.25) return;
          const d = Math.abs(a - (p + q) / 2);
          if (d < far) { far = d; best = { spot: o, line: l, word: w }; }
        });
      });
    });
    return best;
  }
  // nearest letter edge inside one word
  function letterAt(hit, x) {
    const a = inside(hit.spot, x, 0)[0], l = hit.line;
    let best = hit.word.startIdx, far = Infinity;
    for (let i = hit.word.startIdx; i <= hit.word.endIdx; i++) { const d = Math.abs(a - l.xs[i - l.startIdx]); if (d < far) { far = d; best = i; } }
    return best;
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

  return { NEAR, dims, sizes, draw, layout, measure, viewAt, yOf, placeOf, outsideShift, timed, long, wordAt, letterAt, marksAt };
})();
