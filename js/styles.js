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
  const HL_STYLES = [{ id: "solid", label: "Solid" }, { id: "marker", label: "Marker" }, { id: "glass", label: "Glass" }, { id: "doodle", label: "Doodle" }];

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

  // line = layout line (needs highlightTop/Height, underlineTop/Height)
  function drawAnnotation(ctx, type, color, x1, x2, line, style, seed) {
    const w = x2 - x1;
    if (w <= 0) return;
    const isU = type === "underline";
    const top = isU ? line.underlineTop : line.highlightTop;
    const h = isU ? line.underlineHeight : line.highlightHeight;
    const rand = mulberry32((seed | 0) + 17);

    solid = ctx.globalAlpha;
    ctx.save();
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
        glassShape(ctx, x1, x2, y0, th, color, isU ? 0.5 : 0.3);
        break;
      }
      case "doodle":
        if (isU) doodleUnderline(ctx, x1, x2, top + h / 2, h, color, rand);
        else doodleBox(ctx, x1, x2, top, h, color, rand);
        break;
      default:
        ctx.fillStyle = color;
        ctx.fillRect(x1, top, w, h);
    }
    ctx.restore();
  }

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

  return { FONTS_URL, HL_STYLES, fonts, fontsAt, isFont, ownId, fontOf, addFont, dropFont, fontString, ensureFont, drawAnnotation, sampleHighlight };
})();
