// styles.js - fonts and highlight looks (backgrounds: back.js). The "random" bits are seeded, so the preview and the exported
// video are the same picture.
const StyleKit = (() => {
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function parseHex(c) {
    let h = String(c || "#000000").replace("#", "");
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    const n = parseInt(h, 16);
    if (isNaN(n)) return [0, 0, 0];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(c, a) {
    const [r, g, b] = parseHex(c);
    return `rgba(${r},${g},${b},${a})`;
  }
  // amt -1..0 darkens, 0..1 lightens
  function shade(c, amt) {
    const [r, g, b] = parseHex(c);
    const f = (v) => Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt);
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---- fonts ----
  // weight: what the canvas asks for. Display fonts have one weight; asking for bold would smear them.
  const FONTS = [
    { label: "Jost", value: "jost, serif", weight: "bold" },
    { label: "Anton", value: "'Anton', Impact, sans-serif", weight: "normal" },
    { label: "Bebas Neue", value: "'Bebas Neue', Impact, sans-serif", weight: "normal" },
    { label: "Oswald", value: "'Oswald', sans-serif", weight: "700" },
    { label: "Archivo Black", value: "'Archivo Black', sans-serif", weight: "normal" },
    { label: "Montserrat", value: "'Montserrat', sans-serif", weight: "800" },
    { label: "Poppins", value: "'Poppins', sans-serif", weight: "700" },
    { label: "Playfair", value: "'Playfair Display', serif", weight: "800" },
    { label: "Marker", value: "'Permanent Marker', cursive", weight: "normal" },
    { label: "Typewriter", value: "'Special Elite', monospace", weight: "normal" },
  ];
  const FONTS_URL = "https://fonts.googleapis.com/css2?" +
    ["Anton", "Bebas+Neue", "Oswald:wght@700", "Archivo+Black", "Montserrat:wght@800", "Poppins:wght@700", "Playfair+Display:wght@800", "Permanent+Marker", "Special+Elite"]
      .map((f) => "family=" + f).join("&") + "&display=swap";

  // Fonts from the visitor's own files (kept by store.js). The name comes from what is inside the file, so the same font is
  // the same font on every device. The creator's editor uses the same names.
  const own = [], OWN = /^'cf_[a-z0-9]{4,40}', sans-serif$/;
  let changes = 0; // goes up when a font arrives: text has other widths then
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => changes++);
  const fontsAt = () => changes;
  const fonts = () => FONTS.concat(own);
  const isFont = (family) => FONTS.some((f) => f.value === family) || OWN.test(family); // may still be on its way
  const ownId = (family) => (OWN.test(family) ? family.slice(4, family.indexOf("'", 1)) : null);
  const fontOf = (family) => fonts().find((f) => f.value === family) || { label: "Font not found", value: family, weight: "normal" };
  async function addFont(id, name, buf) { // throws when it is not a font
    const old = own.find((f) => f.id === id);
    if (old) return old;
    const face = new FontFace("cf_" + id, buf);
    await face.load();
    document.fonts.add(face);
    const f = { id, label: name, value: "'cf_" + id + "', sans-serif", weight: "normal", face };
    own.push(f);
    changes++;
    return f;
  }
  function dropFont(id) {
    const i = own.findIndex((f) => f.id === id);
    if (i < 0) return;
    document.fonts.delete(own[i].face);
    own.splice(i, 1);
    changes++;
  }

  const fontString = (s, px) => fontOf(s.fontFamily).weight + " " + px + "px " + s.fontFamily;
  // resolves once the font can be drawn on a canvas
  function ensureFont(s) {
    return document.fonts && document.fonts.load ? Promise.all([document.fonts.load(fontString(s, 40), "Aa"), document.fonts.load('600 40px "Jost UI"')]).catch(() => {}) : Promise.resolve();
  }

  // ---- highlights and underlines ----
  let solid = 1; // how see-through the slide is that is being drawn
  const HL_STYLES = [
    ["solid", "Solid"], ["marker", "Marker"], ["glass", "Glass"], ["doodle", "Doodle"], ["pill", "Pill"], ["gradient", "Fade over"], ["outline", "Outline"], ["neon", "Neon"],
    ["low", "Half"], ["brush", "Brush"], ["block", "3D block"], ["tape", "Tape"], ["stripes", "Stripes"], ["dots", "Dots"], ["circle", "Circled"], ["corners", "Corners"], ["soft", "Soft"],
  ].map(([id, label]) => ({ id, label }));

  // Real highlighter pen: translucent, slightly uneven edges, chisel-tip ends
  function markerShape(ctx, x1, x2, y, h, color, rand) {
    const j = h * 0.045;
    const rj = () => (rand() - 0.5) * 2 * j;
    const sl = h * 0.14;
    const w = x2 - x1;
    const steps = Math.max(2, Math.round(w / (h * 0.7)));

    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.86 * solid;
    ctx.beginPath();
    ctx.moveTo(x1 + sl * 0.6, y + rj());
    for (let i = 1; i <= steps; i++) ctx.lineTo(x1 + (w * i) / steps - (i === steps ? sl * 0.2 : 0), y + rj());
    ctx.quadraticCurveTo(x2 + h * 0.1, y + h / 2, x2 - sl * 0.4, y + h + rj());
    for (let i = steps - 1; i >= 0; i--) ctx.lineTo(x1 + (w * i) / steps + sl * 0.2, y + h + rj());
    ctx.quadraticCurveTo(x1 - h * 0.1, y + h / 2, x1 + sl * 0.6, y + rj());
    ctx.closePath();
    ctx.fill();

    // ink pooling along the edges + a darker streak where strokes overlap
    ctx.globalAlpha = 0.22 * solid;
    ctx.lineWidth = Math.max(1, h * 0.04);
    ctx.strokeStyle = shade(color, -0.35);
    ctx.stroke();
    ctx.globalAlpha = 0.28 * solid;
    ctx.fillStyle = shade(color, -0.2);
    ctx.fillRect(x1 + h * 0.08, y + h * (0.3 + rand() * 0.2), Math.max(1, w - h * 0.16), h * 0.1);
    ctx.restore();
  }

  function glassShape(ctx, x1, x2, y, h, color, radiusScale) {
    const w = x2 - x1;
    const r = h * (radiusScale || 0.3);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = h * 0.2;
    ctx.shadowOffsetY = h * 0.06;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, rgba(color, 0.95));
    g.addColorStop(1, rgba(color, 0.62));
    ctx.fillStyle = g;
    roundRectPath(ctx, x1, y, w, h, r);
    ctx.fill();
    ctx.shadowColor = "transparent";

    ctx.save();
    roundRectPath(ctx, x1, y, w, h, r);
    ctx.clip();
    const gloss = ctx.createLinearGradient(0, y, 0, y + h * 0.55);
    gloss.addColorStop(0, "rgba(255,255,255,0.6)");
    gloss.addColorStop(1, "rgba(255,255,255,0.04)");
    ctx.fillStyle = gloss;
    ctx.fillRect(x1, y, w, h * 0.55);
    const bottom = ctx.createLinearGradient(0, y + h * 0.75, 0, y + h);
    bottom.addColorStop(0, "rgba(255,255,255,0)");
    bottom.addColorStop(1, "rgba(255,255,255,0.22)");
    ctx.fillStyle = bottom;
    ctx.fillRect(x1, y + h * 0.75, w, h * 0.25);
    ctx.restore();

    ctx.lineWidth = Math.max(1.2, h * 0.03);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    roundRectPath(ctx, x1, y, w, h, r);
    ctx.stroke();
    ctx.restore();
  }

  // Hand-coloured scribble + wobbly pen outline
  function doodleBox(ctx, x1, x2, y, h, color, rand) {
    const j = () => (rand() - 0.5) * h * 0.07;
    const pad = h * 0.05;
    const L = x1 + pad;
    const R = x2 - pad;
    const T = y + pad;
    const B = y + h - pad;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;

    ctx.globalAlpha = 0.4 * solid;
    ctx.lineWidth = Math.max(2, h * 0.09);
    const step = Math.max(8, h * 0.42);
    ctx.beginPath();
    ctx.moveTo(L + j(), B + j());
    for (let x = L; x < R; x += step) {
      ctx.lineTo(Math.min(R, x + step * 0.6) + j(), T + j());
      ctx.lineTo(Math.min(R, x + step) + j(), B + j());
    }
    ctx.stroke();

    ctx.globalAlpha = solid;
    ctx.lineWidth = Math.max(2, h * 0.05);
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      ctx.moveTo(L + j(), T + j());
      ctx.quadraticCurveTo((L + R) / 2, T + j() * 3, R + j(), T + j());
      ctx.quadraticCurveTo(R + j() * 2, (T + B) / 2, R + j(), B + j());
      ctx.quadraticCurveTo((L + R) / 2, B + j() * 3, L + j(), B + j());
      ctx.quadraticCurveTo(L + j() * 2, (T + B) / 2, L + j(), T + h * 0.08 + j());
      ctx.stroke();
    }
    ctx.restore();
  }

  function doodleUnderline(ctx, x1, x2, yc, h, color, rand) {
    const amp = Math.max(2.5, h * 1.1);
    const wl = Math.max(14, h * 3.2);
    const ph = rand() * Math.PI * 2;
    const ph2 = rand() * Math.PI * 2;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = (pass === 0 ? 1 : 0.5) * solid;
      ctx.lineWidth = Math.max(2, h * (pass === 0 ? 0.9 : 0.4));
      ctx.beginPath();
      for (let x = x1; x <= x2 + 1; x += 3) {
        const m = 0.85 + 0.25 * Math.sin((x - x1) * 0.043 + ph2);
        const yy = yc + (pass ? amp * 0.5 : 0) + Math.sin(((x - x1) / wl) * Math.PI * 2 + ph + pass * 1.3) * amp * m;
        if (x === x1) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // a shape that is only there as its shadow: for the glow and the shadow under any look
  function shadowOf(ctx, color, blur, dy, path) {
    const m = ctx.getTransform(), k = Math.hypot(m.a, m.b), far = ctx.canvas.width * 2 + 4000;
    ctx.save();
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e - far, m.f);
    ctx.shadowColor = color; ctx.shadowBlur = blur * k; ctx.shadowOffsetX = far; ctx.shadowOffsetY = dy * k;
    ctx.fillStyle = "#000000";
    path();
    ctx.fill();
    ctx.restore();
  }

  // The other looks. r: the round corners in pixels, u: it is an underline
  const LOOKS = {
    pill(ctx, x, y, w, h, c) { ctx.fillStyle = c; roundRectPath(ctx, x, y, w, h, h / 2); ctx.fill(); },
    gradient(ctx, x, y, w, h, c, r) {
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, rgba(c, 1)); g.addColorStop(0.55, rgba(c, 0.86)); g.addColorStop(1, rgba(c, 0.14));
      ctx.fillStyle = g; roundRectPath(ctx, x, y, w, h, r); ctx.fill();
    },
    outline(ctx, x, y, w, h, c, r, rand, u) {
      const t = u ? h * 0.42 : h * 0.075;
      ctx.strokeStyle = c; ctx.lineWidth = t; ctx.fillStyle = c;
      if (u) { ctx.fillRect(x, y - t * 0.2, w, t); ctx.fillRect(x, y + h, w, t); return; }
      ctx.globalAlpha = solid * 0.16; roundRectPath(ctx, x, y, w, h, r); ctx.fill();
      ctx.globalAlpha = solid; roundRectPath(ctx, x + t / 2, y + t / 2, Math.max(1, w - t), h - t, Math.max(0, r - t / 2)); ctx.stroke();
    },
    neon(ctx, x, y, w, h, c, r, rand, u) {
      const t = u ? h * 0.8 : h * 0.07, q = u ? h / 2 : Math.max(r, h * 0.16), path = () => (u ? roundRectPath(ctx, x, y, w, h, q) : roundRectPath(ctx, x + t / 2, y + t / 2, Math.max(1, w - t), h - t, q));
      const glow = u ? h * 3 : h * 0.34;
      ctx.globalAlpha = solid * (u ? 0.8 : 0.42);
      shadowOf(ctx, c, glow, 0, path);
      ctx.globalAlpha = solid * 0.2; ctx.fillStyle = c; path(); ctx.fill();
      ctx.globalAlpha = solid;
      if (u) { ctx.fillStyle = shade(c, 0.35); path(); ctx.fill(); return; }
      ctx.lineWidth = t; ctx.strokeStyle = c; path(); ctx.stroke();
      ctx.lineWidth = t * 0.4; ctx.strokeStyle = shade(c, 0.75); path(); ctx.stroke();
    },
    low(ctx, x, y, w, h, c, r, rand, u) { ctx.fillStyle = c; roundRectPath(ctx, x, u ? y - h * 0.6 : y + h * 0.56, w, u ? h * 2 : h * 0.44, u ? 0 : r * 0.44); ctx.fill(); },
    brush(ctx, x, y, w, h, c, r, rand) {
      const n = Math.max(5, Math.min(12, Math.round(h / 5))), t = h / n;
      ctx.lineCap = "round"; ctx.strokeStyle = c;
      for (let i = 0; i < n; i++) {
        const yy = y + t * (i + 0.5), side = Math.sin((Math.PI * (i + 0.5)) / n), a = x + (1 - side) * h * 0.18 + (rand() - 0.5) * h * 0.22, b = x + w - (1 - side) * h * 0.14 + (rand() - 0.35) * h * 0.26;
        ctx.globalAlpha = solid * (0.8 + rand() * 0.2); ctx.lineWidth = t * (1.1 + rand() * 0.5);
        ctx.beginPath(); ctx.moveTo(a, yy); ctx.quadraticCurveTo((a + b) / 2, yy + (rand() - 0.5) * t * 1.4, Math.max(a + 1, b), yy + (rand() - 0.5) * t * 0.6); ctx.stroke();
      }
    },
    block(ctx, x, y, w, h, c, r, rand, u) {
      const d = u ? h * 0.7 : h * 0.12;
      ctx.fillStyle = shade(c, -0.45); for (let i = 3; i >= 1; i--) { roundRectPath(ctx, x + (d * i) / 3, y + (d * i) / 3, w, h, r); ctx.fill(); }
      ctx.fillStyle = c; roundRectPath(ctx, x, y, w, h, r); ctx.fill();
    },
    tape(ctx, x, y, w, h, c, r, rand, u) {
      const n = u ? 2 : 6, d = u ? h * 0.3 : h * 0.07, hh = u ? h * 1.8 : h, y0 = u ? y - h * 0.4 : y;
      ctx.beginPath(); ctx.moveTo(x, y0);
      for (let i = 0; i <= n; i++) ctx.lineTo(x + w + (i % 2 ? d : -d * 0.3), y0 + (hh * i) / n);
      for (let i = n; i >= 0; i--) ctx.lineTo(x + (i % 2 ? -d : d * 0.3), y0 + (hh * i) / n);
      ctx.closePath(); ctx.fillStyle = c; ctx.globalAlpha = solid * 0.78; ctx.fill();
      ctx.clip(); ctx.globalAlpha = solid * 0.2; ctx.fillStyle = "#ffffff"; ctx.fillRect(x - d, y0, w + d * 2, hh * 0.18); ctx.fillStyle = "#000000"; ctx.globalAlpha = solid * 0.1; ctx.fillRect(x - d, y0 + hh * 0.86, w + d * 2, hh * 0.14);
    },
    stripes(ctx, x, y, w, h, c, r, rand, u) {
      if (u) { ctx.fillStyle = c; for (let p = x; p < x + w; p += h * 3.2) ctx.fillRect(p, y, Math.min(h * 2, x + w - p), h); return; }
      roundRectPath(ctx, x, y, w, h, r); ctx.clip();
      ctx.globalAlpha = solid * 0.45; ctx.fillStyle = c; ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = solid; ctx.strokeStyle = c; const s = h * 0.24; ctx.lineWidth = s * 0.52;
      ctx.beginPath(); for (let p = x - h; p < x + w + s; p += s) { ctx.moveTo(p, y + h + 1); ctx.lineTo(p + h, y - 1); } ctx.stroke();
    },
    dots(ctx, x, y, w, h, c, r, rand, u) {
      ctx.fillStyle = c; ctx.beginPath();
      if (u) { for (let p = x + h * 0.8; p < x + w; p += h * 2.4) { ctx.moveTo(p + h * 0.8, y + h / 2); ctx.arc(p, y + h / 2, h * 0.8, 0, 7); } ctx.fill(); return; }
      ctx.save(); roundRectPath(ctx, x, y, w, h, r); ctx.clip();
      ctx.globalAlpha = solid * 0.3; ctx.fillRect(x, y, w, h); ctx.globalAlpha = solid; ctx.beginPath();
      const s = h * 0.19; for (let j = 0; j * s * 0.87 < h + s; j++) for (let p = x + (j % 2 ? s / 2 : 0); p < x + w + s; p += s) { ctx.moveTo(p + s * 0.4, y + j * s * 0.87); ctx.arc(p, y + j * s * 0.87, s * 0.4, 0, 7); }
      ctx.fill(); ctx.restore();
    },
    circle(ctx, x, y, w, h, c, r, rand, u) {
      ctx.strokeStyle = c; ctx.lineCap = "round";
      if (u) { ctx.lineWidth = h; ctx.beginPath(); ctx.moveTo(x, y + h); ctx.quadraticCurveTo(x + w * 0.5, y - h * 1.6, x + w, y + h * 0.4); ctx.quadraticCurveTo(x + w * 0.55, y + h * 0.2, x + w * 0.22, y + h * 2.2); ctx.stroke(); return; }
      ctx.lineWidth = Math.max(2, h * 0.07);
      const rx = w / 2 + h * 0.13, ry = h * 0.6, cx = x + w / 2, cy = y + h / 2, a0 = -2.3 + rand() * 0.4;
      for (let k = 0; k < 2; k++) {
        ctx.globalAlpha = solid * (k ? 0.65 : 1);
        ctx.beginPath(); ctx.ellipse(cx + (rand() - 0.5) * h * 0.08, cy + (rand() - 0.5) * h * 0.07, rx * (1 + (rand() - 0.5) * 0.04), ry * (1 + (rand() - 0.5) * 0.1), (rand() - 0.5) * 0.05, a0, a0 + Math.PI * (k ? 1.86 : 2.06)); ctx.stroke();
      }
    },
    corners(ctx, x, y, w, h, c, r, rand, u) {
      const t = u ? h : h * 0.085, k = Math.min(w * 0.4, h * 0.3);
      ctx.fillStyle = c;
      if (u) { ctx.fillRect(x, y, w, h); ctx.fillRect(x, y - h * 1.6, h, h * 2); ctx.fillRect(x + w - h, y - h * 1.6, h, h * 2); return; }
      ctx.globalAlpha = solid * 0.18; ctx.fillRect(x, y, w, h); ctx.globalAlpha = solid;
      [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([px, py, sx, sy]) => { ctx.fillRect(px, py, k * sx, t * sy); ctx.fillRect(px, py, t * sx, k * sy); });
    },
    soft(ctx, x, y, w, h, c, r, rand, u) {
      const s = u ? h : h * 0.12;
      shadowOf(ctx, c, s * 2.6, 0, () => roundRectPath(ctx, x + s * 0.4, y + s * 0.4, Math.max(1, w - s * 0.8), h - s * 0.8, Math.max(r, s)));
      ctx.globalAlpha = solid * 0.5; ctx.fillStyle = c; roundRectPath(ctx, x + s, y + s * 0.9, Math.max(1, w - s * 2), Math.max(1, h - s * 1.8), Math.max(r, s)); ctx.fill();
    },
  };

  // The sliders of Style > Highlight and underline, as numbers for a letter size. null = nothing was changed
  function extras(s, fs) {
    if (s.hlTall === 100 && !s.hlShift && !s.hlPad && !s.hlRound && !s.hlGlow && !s.hlShadow && !s.hlEdge && !s.hlSlant && s.ulThick === 100 && !s.ulShift) return null;
    return { tall: s.hlTall / 100, shift: s.hlShift / 100, pad: (s.hlPad / 100) * fs, round: s.hlRound / 100, glow: s.hlGlow / 100, shadow: s.hlShadow / 100, edge: s.hlEdge / 100, edgeColor: s.hlEdgeColor, slant: s.hlSlant, thick: s.ulThick / 100, ulShift: s.ulShift / 100 };
  }
  // how far something is drawn outside its box, so no animation cuts it off
  const reach = (o, h, style) => (o ? o.pad + h * (0.9 * o.glow + 0.35 * o.shadow + 0.1 * o.edge + Math.abs(o.slant) * 0.01 + Math.max(0, o.tall - 1) / 2) : 0) + ({ neon: 0.5, circle: 0.25, soft: 0.3, block: 0.14, brush: 0.18, tape: 0.08 }[style] || 0) * h;
  // where a mark is: the box of the letters x1 .. x2 with the sliders on it
  function boxOf(type, x1, x2, line, o) {
    const isU = type === "underline";
    let top = isU ? line.underlineTop : line.highlightTop, h = isU ? line.underlineHeight : line.highlightHeight;
    if (o) {
      if (isU) { const t = Math.max(1, h * o.thick); top += (h - t) / 2 + o.ulShift * line.highlightHeight; h = t; } else { const t = h * o.tall; top += (h - t) / 2 + o.shift * h; h = t; }
      x1 -= o.pad; x2 += o.pad;
    }
    return { x1, x2, top, h };
  }

  // line = layout line (needs highlightTop/Height, underlineTop/Height). o = extras()
  function drawAnnotation(ctx, type, color, x1, x2, line, style, seed, o) {
    if (x2 - x1 <= 0) return;
    const isU = type === "underline", box = boxOf(type, x1, x2, line, o), top = box.top, h = box.h;
    x1 = box.x1; x2 = box.x2;
    const w = x2 - x1, round = o ? (o.round * h) / 2 : 0;
    const rand = mulberry32((seed | 0) + 17);

    solid = ctx.globalAlpha;
    ctx.save();
    if (o) {
      if (o.slant && !isU) ctx.transform(1, 0, -Math.tan((o.slant * Math.PI) / 180), 1, Math.tan((o.slant * Math.PI) / 180) * (top + h / 2), 0);
      const big = isU ? line.highlightHeight * 0.3 : h;
      // i: how much smaller
      const path = (i) => {
        const y = style === "low" && !isU ? top + h * 0.56 : top, hh = style === "low" && !isU ? h * 0.44 : h;
        if (style === "circle" && !isU) { ctx.beginPath(); ctx.ellipse(x1 + w / 2, top + h / 2, w / 2 + h * 0.13 - i, h * 0.6 - i, 0, 0, Math.PI * 2); } else roundRectPath(ctx, x1 + i, y + i, Math.max(0.5, w - i * 2), Math.max(0.5, hh - i * 2), style === "pill" ? h / 2 : style === "glass" ? h * 0.3 : round);
      };
      ctx.save();
      // under a look that can be seen through there is no shadow, only around it
      if (solid < 0.99 || !["solid", "pill", "block", "low"].includes(style)) { path(style === "solid" || style === "pill" ? 0.6 : 0); const far = line.highlightHeight * 6; ctx.rect(x1 - far, top - far, w + far * 2, h + far * 2); ctx.clip("evenodd"); }
      if (o.shadow) { ctx.globalAlpha = solid * Math.min(1, 0.35 + o.shadow * 0.5); shadowOf(ctx, "#000000", big * 0.3 * o.shadow, big * 0.16 * o.shadow, () => path(0)); }
      if (o.glow) { ctx.globalAlpha = solid; for (let i = 0; i < (o.glow > 0.5 ? 2 : 1); i++) shadowOf(ctx, color, big * 0.95 * o.glow, 0, () => path(0)); }
      ctx.restore();
    }
    switch (style) {
      case "marker": {
        const th = isU ? h * 2.4 : h;
        const y0 = isU ? top + h / 2 - th / 2 : top;
        markerShape(ctx, x1, x2, y0, th, color, rand);
        break;
      }
      case "glass": {
        const th = isU ? h * 2.1 : h;
        const y0 = isU ? top + h / 2 - th / 2 : top;
        glassShape(ctx, x1, x2, y0, th, color, isU ? 0.5 : o && o.round ? o.round / 2 : 0.3);
        break;
      }
      case "doodle":
        if (isU) doodleUnderline(ctx, x1, x2, top + h / 2, h, color, rand);
        else doodleBox(ctx, x1, x2, top, h, color, rand);
        break;
      default:
        if (LOOKS[style]) { ctx.save(); LOOKS[style](ctx, x1, top, w, h, color, round, rand, isU); ctx.restore(); break; }
        ctx.fillStyle = color;
        if (round) { roundRectPath(ctx, x1, top, w, h, round); ctx.fill(); } else ctx.fillRect(x1, top, w, h);
    }
    if (o && o.edge && !isU) {
      const t = h * 0.14 * o.edge;
      ctx.globalAlpha = solid; ctx.strokeStyle = o.edgeColor; ctx.lineWidth = t;
      if (style === "pill" || round) { roundRectPath(ctx, x1, top, w, h, style === "pill" ? h / 2 : round); ctx.stroke(); } else ctx.strokeRect(x1, top, w, h);
    }
    ctx.restore();
  }
  // black or white, whatever can be read on this color
  const textOn = (c) => { const [r, g, b] = parseHex(c); return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? "#000000" : "#ffffff"; };

  // small sample pictures for the Style tab
  function sampleHighlight(cv, id) {
    const ctx = cv.getContext("2d"), w = cv.width, h = cv.height, fs = h * 0.5, base = h * 0.66;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.font = "bold " + fs + "px jost, sans-serif";
    ctx.textAlign = "left";
    const tw = ctx.measureText("Bars").width, x = (w - tw) / 2;
    drawAnnotation(ctx, "highlight", "#ff007f", x - 3, x + tw + 3, { highlightTop: base - fs * 0.78, highlightHeight: fs * 0.9, underlineTop: base + 3, underlineHeight: 3 }, id, 7);
    ctx.fillStyle = "#000000";
    ctx.fillText("Bars", x, base);
  }
  // the small moving pictures of the animations. t: seconds
  function sampleAnim(cv, id, t) {
    const ctx = cv.getContext("2d"), w = cv.width, h = cv.height, fs = h * 0.52, base = h * 0.66, u = Math.min(1, Math.max(0, ((t % 1.9) - 0.25) / 0.75));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#17171a";
    ctx.fillRect(0, 0, w, h);
    ctx.font = "bold " + fs + "px jost, sans-serif";
    ctx.textAlign = "left";
    const say = w < h * 1.3 ? "Aa" : "Bars", tw = ctx.measureText(say).width, x = (w - tw) / 2, line = { highlightTop: base - fs * 0.78, highlightHeight: fs * 0.94, underlineTop: base + 3, underlineHeight: 3 };
    const b = { x1: x - 3, x2: x + tw + 3, mid: base - fs * 0.3, top: line.highlightTop, bottom: line.highlightTop + line.highlightHeight, lh: fs * 1.3, out: 0, edges: [0, 0.27, 0.52, 0.72, 1].map((k) => x + tw * k + (k === 1 ? 3 : 0)), color: "#ff2d8d", seed: 5 };
    if (id === "none" ? t % 1.9 > 0.5 : u > 0) Anims.run(ctx, id, id === "none" ? 1 : u, b, () => drawAnnotation(ctx, "highlight", "#ff2d8d", b.x1, b.x2, line, "solid", 7));
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(say, x, base);
  }

  return { FONTS_URL, HL_STYLES, fonts, fontsAt, isFont, ownId, fontOf, addFont, dropFont, fontString, ensureFont, drawAnnotation, extras, reach, boxOf, textOn, sampleHighlight, sampleAnim };
})();
