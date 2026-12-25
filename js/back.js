// back.js - the backgrounds. Nothing here is ready-made: a background is built from
//   a base     one color, a gradient, spots of color, or your own photo
//   a pattern  on top of any base: dots, lines, waves, or a word of your own
//   a finish   grain, dark edges, slow movement
// Everything is drawn from numbers, so the preview and the video are the same picture.
const Back = (() => {
  const COLORS = [
    ["#FFFFFF", "White"], ["#E6E6E6", "Light grey"], ["#9B9B9B", "Grey"], ["#3C3C3C", "Dark grey"], ["#000000", "Black"], ["#E53935", "Red"],
    ["#FB8C00", "Orange"], ["#FDD835", "Yellow"], ["#43A047", "Green"], ["#00897B", "Teal"], ["#1E88E5", "Blue"], ["#16215B", "Navy"],
    ["#8E24AA", "Purple"], ["#EC407A", "Pink"], ["#6D4C41", "Brown"], ["#EFE3CB", "Beige"],
  ];
  const TYPES = [["color", "Color"], ["gradient", "Gradient"], ["spots", "Spots"], ["photo", "Photo"]];
  // [id, label, thickness to begin with]
  const PATTERNS = [
    ["none", "None", 50], ["dots", "Dots", 30], ["lines", "Lines", 50], ["grid", "Grid", 6], ["checks", "Checks", 50], ["zigzag", "Zigzag", 20],
    ["waves", "Waves", 16], ["circles", "Circles", 6], ["plus", "Plus", 14], ["triangles", "Triangles", 60], ["word", "Your word", 70],
  ];
  const MAX_STOPS = 6, MAX_SPOTS = 8;
  // Every kind keeps its own settings, so switching between them loses nothing.
  const DEFAULT = {
    type: "color", color: "#FFFFFF",
    shape: "linear", angle: 180, times: 1, hard: false, cx: 50, cy: 50, stops: [{ c: "#FFFFFF", p: 0 }, { c: "#8C8C8C", p: 100 }], // angle: 180 = from top to bottom
    under: "#17181B", spots: [{ c: "#D9DADD", x: 18, y: 22, r: 60 }, { c: "#6B6E76", x: 80, y: 34, r: 70 }, { c: "#9A9CA3", x: 46, y: 96, r: 60 }],
    zoom: 1, x: 50, y: 50, blur: 0, dim: 0, tint: "#FF007F", tintBy: 0,
    pat: "none", patC: "#000000", patSize: 80, patThick: 30, patBy: 15, patAngle: 0, word: "",
    grain: 0, edge: 0, move: 0,
  };
  const hex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
  const one = (l, v, d) => (l.includes(v) ? v : d);
  function clean(b) { // also for files from other people
    const D = DEFAULT, o = Object.assign({}, D, b && typeof b === "object" ? b : null), out = {};
    const num = (v, lo, hi, d) => (v !== null && v !== "" && isFinite(v) ? Math.min(hi, Math.max(lo, +v)) : d);
    const list = (l, max, f, d) => { const r = (Array.isArray(l) ? l : []).filter((q) => q && hex(q.c)).slice(0, max).map(f); return r.length >= d[1] ? r : d[0].map((q) => Object.assign({}, q)); };
    [["times", 1, 16], ["angle", 0, 360], ["cx", 0, 100], ["cy", 0, 100], ["zoom", 1, 4], ["x", 0, 100], ["y", 0, 100], ["blur", 0, 60], ["dim", 0, 90], ["tintBy", 0, 100],
      ["patSize", 16, 400], ["patThick", 2, 100], ["patBy", 2, 100], ["patAngle", 0, 360], ["grain", 0, 100], ["edge", 0, 100], ["move", 0, 100]].forEach(([k, lo, hi]) => (out[k] = num(o[k], lo, hi, D[k])));
    ["color", "under", "tint", "patC"].forEach((k) => (out[k] = hex(o[k]) ? o[k] : D[k]));
    out.type = one(TYPES.map((x) => x[0]), o.type, D.type);
    out.shape = one(["linear", "round", "sweep"], o.shape, D.shape);
    out.pat = one(PATTERNS.map((x) => x[0]), o.pat, D.pat);
    out.times = Math.round(out.times);
    out.hard = o.hard === true;
    out.stops = list(o.stops, MAX_STOPS, (q) => ({ c: q.c, p: num(q.p, 0, 100, 0) }), [D.stops, 2]);
    out.spots = list(o.spots, MAX_SPOTS, (q) => ({ c: q.c, x: num(q.x, 0, 100, 50), y: num(q.y, 0, 100, 50), r: num(q.r, 10, 150, 60) }), [D.spots, 1]);
    out.word = [...String(o.word || "")].slice(0, 24).join("");
    return out;
  }
  // only what can be seen, to tell whether two backgrounds are the same picture
  const USES = { color: ["color"], gradient: ["shape", "angle", "times", "hard", "cx", "cy", "stops"], spots: ["under", "spots"], photo: ["zoom", "x", "y", "blur", "dim", "tintBy", "tint"] };
  const look = (b) => JSON.stringify(["type"].concat(USES[b.type], "pat", b.pat === "none" ? [] : ["patC", "patSize", "patThick", "patBy", "patAngle"].concat(b.pat === "word" ? "word" : []), "grain", "edge", moves(b) ? "move" : []).map((k) => b[k]));
  const moves = (b) => b.type !== "color" || b.pat !== "none";
  const plain = (b) => b.type === "color" && b.pat === "none" && !b.grain && !b.edge;

  // ---- gradients ----
  // The colors along the way as [place 0..1, color]. Repeated soft gradients turn around each time, so no edge shows.
  // Sharp ones become bands: with repeats that gives stripes, rings or rays.
  function ramp(b) {
    const l = b.stops.slice().sort((p, q) => p.p - q.p).map((q) => [q.p / 100, q.c]), n = b.times || 1, out = [];
    const soft = !b.hard, parts = b.shape === "sweep" && soft ? n * 2 : n;
    for (let i = 0; i < parts; i++) {
      const at = (p) => (i + p) / parts;
      if (soft) (i % 2 ? l.map(([p, c]) => [1 - p, c]).reverse() : l).forEach(([p, c]) => out.push([at(p), c]));
      else l.forEach(([p, c], k) => out.push([at(k ? (l[k - 1][0] + p) / 2 : 0), c], [at(k < l.length - 1 ? (p + l[k + 1][0]) / 2 : 1), c])); // each color reaches half-way to the next one
    }
    return out;
  }
  const rgb = (c) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  function colorAt(l, f) {
    let a = l[0], b = l[l.length - 1];
    for (let i = 0; i < l.length; i++) { if (l[i][0] <= f) a = l[i]; else { b = l[i]; break; } }
    if (f <= l[0][0]) b = l[0];
    const k = b[0] > a[0] ? Math.min(1, (f - a[0]) / (b[0] - a[0])) : 0, p = rgb(a[1]), q = rgb(b[1]);
    return "rgb(" + p.map((v, i) => Math.round(v + (q[i] - v) * k)).join() + ")";
  }
  function gradient(ctx, w, h, b, t) {
    const l = ramp(b), go = (t || 0) * (b.move || 0) * 0.004; // radians
    const cx = (w * (b.cx == null ? 50 : b.cx)) / 100, cy = (h * (b.cy == null ? 50 : b.cy)) / 100, a = ((b.angle || 0) * Math.PI) / 180 + (b.shape === "round" ? 0 : go);
    const far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
    let g;
    if (b.shape === "round") {
      // a moving one circles around its middle
      const m = go ? Math.min(w, h) * 0.16 : 0, x = cx + Math.cos(go * 1.6) * m - m, y = cy + Math.sin(go * 1.6) * m;
      g = ctx.createRadialGradient(x, y, 0, x, y, far + m * 2);
    } else if (b.shape === "sweep") {
      if (!ctx.createConicGradient) { // older browsers: thin slices
        for (let i = 0; i < 720; i++) {
          const s = a - Math.PI / 2 + (i * Math.PI) / 360;
          ctx.fillStyle = colorAt(l, (i + 0.5) / 720);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, far + 2, s, s + 0.0125);
          ctx.fill();
        }
        return;
      }
      g = ctx.createConicGradient(a - Math.PI / 2, cx, cy);
    } else {
      const dx = Math.sin(a), dy = -Math.cos(a), len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
      g = ctx.createLinearGradient(w / 2 - dx * len, h / 2 - dy * len, w / 2 + dx * len, h / 2 + dy * len);
    }
    l.forEach(([p, c]) => g.addColorStop(Math.min(1, Math.max(0, p)), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // ---- spots of color that melt into each other ----
  const FADE = [[0, 1], [0.2, 0.9], [0.4, 0.66], [0.6, 0.36], [0.8, 0.11], [1, 0]];
  function spots(ctx, w, h, b, t) {
    ctx.fillStyle = b.under;
    ctx.fillRect(0, 0, w, h);
    const go = (t || 0) * b.move * 0.006;
    b.spots.forEach((q, i) => {
      const r = (((w + h) / 2) * q.r) / 100, x = (w * q.x) / 100 + (go ? w * 0.13 * (Math.sin(go + i * 2.1) - Math.sin(i * 2.1)) : 0), y = (h * q.y) / 100 + (go ? h * 0.13 * (Math.cos(go * 0.83 + i * 1.7) - Math.cos(i * 1.7)) : 0);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r), c = rgb(q.c).join();
      FADE.forEach(([p, a]) => g.addColorStop(p, "rgba(" + c + "," + a + ")"));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }

  // ---- photo ----
  function fillPhoto(ctx, w, h, b, img) {
    const iw = img.width, ih = img.height, blur = (b.blur * Math.min(w, h)) / 1080, scale = Math.max(w / iw, h / ih) * b.zoom, dw = iw * scale, dh = ih * scale, x = ((w - dw) * b.x) / 100, y = ((h - dh) * b.y) / 100;
    if (blur < 0.5) ctx.drawImage(img, x, y, dw, dh);
    else if ("filter" in ctx) { // drawn a little larger, so the blur has no see-through edge
      const m = blur * 3;
      ctx.filter = "blur(" + blur + "px)";
      ctx.drawImage(img, x - m, y - m, dw + m * 2, dh + m * 2);
      ctx.filter = "none";
    } else { // Safari: small and back again
      const c = document.createElement("canvas"), r = Math.max(2, blur * 0.9);
      c.width = Math.max(4, Math.round(w / r)); c.height = Math.max(4, Math.round(h / r));
      const q = c.getContext("2d");
      q.imageSmoothingQuality = "high";
      q.drawImage(img, x / r, y / r, dw / r, dh / r);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(c, 0, 0, w, h);
    }
    if (b.tintBy) { // the photo in one color; a grey makes it black and white
      ctx.globalCompositeOperation = "color";
      ctx.globalAlpha = b.tintBy / 100;
      ctx.fillStyle = b.tint;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    if (b.dim) { ctx.fillStyle = "rgba(0,0,0," + b.dim / 100 + ")"; ctx.fillRect(0, 0, w, h); }
  }

  // ---- patterns: one small tile, repeated ----
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const kept = (max) => { const m = new Map(), get = (key, make) => { let v = m.get(key); if (!v) { v = make(); if (m.size >= max) m.delete(m.keys().next().value); m.set(key, v); } return v; }; get.forget = () => m.clear(); return get; };
  // a phone can empty pictures that are kept in memory while the page is in the background: they are made again
  function refresh() { still.forget(); tileOf.forget(); noise = small = null; }
  const tileOf = kept(24);
  const FIVE = [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]; // the middle and the corners: a staggered pattern
  function tile(b, px) { // px: the size of one repeat on the canvas
    const th = b.patThick / 100;
    if (b.pat === "word") {
      const word = b.word.trim() || "ihh", f = Math.max(2, px * 0.9), font = "bold " + f + "px jost, sans-serif", probe = canvas(1, 1).getContext("2d");
      probe.font = font;
      const w = Math.max(4, probe.measureText(word).width + f * (0.15 + th)), h = f * (1.02 + th * 0.9), c = canvas(w, h * 2), x = c.getContext("2d");
      x.scale(c.width / w, c.height / (h * 2));
      x.font = font; x.textBaseline = "middle"; x.fillStyle = b.patC;
      x.fillText(word, f * 0.05, h * 0.5);
      [-0.5, 0.5].forEach((d) => x.fillText(word, f * 0.05 + w * d, h * 1.5)); // every second row is moved half a word
      return { c, w, h: h * 2 };
    }
    const c = canvas(Math.max(2, px), Math.max(2, px)), x = c.getContext("2d"), s = c.width, lw = Math.max(s * th, 0.6);
    x.fillStyle = x.strokeStyle = b.patC;
    if (b.pat === "dots") FIVE.forEach(([u, v]) => { x.beginPath(); x.arc(u * s, v * s, s * 0.45 * Math.max(0.08, th), 0, 7); x.fill(); });
    else if (b.pat === "lines") x.fillRect(0, (s - lw) / 2, s, lw);
    else if (b.pat === "grid") { x.fillRect(0, (s - lw) / 2, s, lw); x.fillRect((s - lw) / 2, 0, lw, (s - lw) / 2); x.fillRect((s - lw) / 2, (s + lw) / 2, lw, (s - lw) / 2); }
    else if (b.pat === "checks") { const q = s * Math.min(1, th), d = (s / 2 - q) / 2; [[0, 0], [0.5, 0.5]].forEach(([u, v]) => [-1, 0, 1].forEach((i) => [-1, 0, 1].forEach((j) => { if (q <= s / 2 || (!i && !j)) x.fillRect((u + i) * s + d, (v + j) * s + d, q, q); }))); }
    else if (b.pat === "zigzag" || b.pat === "waves") {
      x.lineWidth = lw;
      for (let i = -1; i <= 1; i++) {
        x.beginPath();
        for (let k = -8; k <= 40; k++) {
          const u = k / 32, y = b.pat === "waves" ? Math.sin(u * Math.PI * 2) * 0.16 : (Math.abs(((u % 1) + 1) % 1 - 0.5) - 0.25) * 0.9;
          x[k === -8 ? "moveTo" : "lineTo"](u * s, (0.5 + y + i) * s);
        }
        x.stroke();
      }
    } else if (b.pat === "circles") { x.lineWidth = lw * 0.6; FIVE.forEach(([u, v]) => { x.beginPath(); x.arc(u * s, v * s, s * 0.5, 0, 7); x.stroke(); }); }
    else if (b.pat === "plus") { const a = s * 0.22, d = Math.min(a * 2, lw * 0.6); FIVE.forEach(([u, v]) => { x.fillRect(u * s - a, v * s - d / 2, a * 2, d); x.fillRect(u * s - d / 2, v * s - a, d, a - d / 2); x.fillRect(u * s - d / 2, v * s + d / 2, d, a - d / 2); }); }
    else if (b.pat === "triangles") { const a = s * 0.5 * Math.max(0.1, th); FIVE.forEach(([u, v]) => { x.beginPath(); x.moveTo(u * s, v * s - a * 0.55); x.lineTo(u * s + a / 2, v * s + a * 0.35); x.lineTo(u * s - a / 2, v * s + a * 0.35); x.fill(); }); }
    return { c, w: px, h: px };
  }
  const turned = (w, h, angle, dx, dy, zx, zy) => new DOMMatrix().translate(w / 2, h / 2).rotate(angle).translate(dx, dy).scale(zx, zy);
  function pattern(ctx, w, h, b, t) {
    const k = Math.min(w, h) / 1080, px = Math.max(2, b.patSize * k), look = [b.pat, b.patC, px, b.patThick, b.pat === "word" ? b.word : ""].join("|"), T = tileOf(look, () => tile(b, px));
    const go = (t || 0) * b.move * 1.6 * k;
    // it moves along its own direction: lines and waves sideways would not be seen, so they also move across
    const dx = go % T.w, dy = b.pat === "word" ? 0 : go % T.h;
    const fill = (x, W, H, dx, dy, ox, oy) => { // W x H: the size to fill, ox and oy: where the picture begins in it
      const p = x.createPattern(T.c, "repeat");
      p.setTransform(turned(w + ox * 2, h + oy * 2, b.patAngle, -T.w / 2 + dx, -T.h / 2 + dy, T.w / T.c.width, T.h / T.c.height));
      x.fillStyle = p;
      x.fillRect(0, 0, W, H);
    };
    ctx.globalAlpha = b.patBy / 100;
    const a = (b.patAngle * Math.PI) / 180, X = (u, v) => u * Math.cos(a) - v * Math.sin(a), Y = (u, v) => u * Math.sin(a) + v * Math.cos(a);
    const xs = [0, X(T.w, 0), X(0, T.h), X(T.w, T.h)], ys = [0, Y(T.w, 0), Y(0, T.h), Y(T.w, T.h)], l = Math.max(...xs), u = Math.max(...ys), W = Math.ceil(w + l - Math.min(...xs)), H = Math.ceil(h + u - Math.min(...ys));
    if (go && b.patAngle % 360 && W * H < w * h * 2.6) { // turning it is slow: done once, a little larger, then only shifted
      const c = still(["pattern", w, h, b.patAngle, look].join("|"), () => { const c = canvas(W, H); fill(c.getContext("2d"), W, H, 0, 0, l, u); return c; });
      ctx.drawImage(c, X(dx, dy) - l, Y(dx, dy) - u);
    } else fill(ctx, w, h, dx, dy, 0, 0);
    ctx.globalAlpha = 1;
  }

  // ---- finish ----
  let noise = null;
  function finish(ctx, w, h, b) {
    if (b.edge) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) / 2);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.55, "rgba(0,0,0," + (b.edge * 0.32) / 100 + ")"); g.addColorStop(1, "rgba(0,0,0," + (b.edge * 0.95) / 100 + ")");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (b.grain) {
      if (!noise) {
        noise = canvas(256, 256);
        const x = noise.getContext("2d"), d = x.createImageData(256, 256);
        let s = 7;
        for (let i = 0; i < d.data.length; i += 4) { s = (Math.imul(s, 1664525) + 1013904223) | 0; const v = (s >>> 16) & 511; d.data[i] = d.data[i + 1] = d.data[i + 2] = v & 256 ? 255 : 0; d.data[i + 3] = v & 255; }
        x.putImageData(d, 0, 0);
      }
      const p = ctx.createPattern(noise, "repeat"), z = Math.max(0.5, (Math.min(w, h) / 1080) * 1.7);
      p.setTransform(new DOMMatrix().scale(z, z));
      ctx.globalAlpha = b.grain * 0.0042;
      ctx.fillStyle = p;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  // ---- all of it ----
  // The photo of the project that is open. Finished still pictures are remembered: a blurred photo is slow to draw.
  let photo = { id: null, img: null, n: 0 };
  const still = kept(6);
  function setPhoto(id, img) { photo = { id, img, n: photo.n + 1 }; }
  const hasPhoto = (id) => photo.id === id && !!photo.img;
  let small = null;
  // Soft colors have no detail: drawn small and made larger they look the same, many times faster.
  function soft(ctx, w, h, by, fn) {
    if (!small) small = canvas(1, 1).getContext("2d", { alpha: false });
    const W = Math.ceil(w / by), H = Math.ceil(h / by);
    if (small.canvas.width !== W || small.canvas.height !== H) { small.canvas.width = W; small.canvas.height = H; }
    fn(small, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    ctx.drawImage(small.canvas, 0.5, 0.5, W - 1, H - 1, 0, 0, w, h);
  }
  function paint(ctx, w, h, b, id, t) {
    const fast = t && w * h > 6e4;
    if (b.type === "gradient") { if (fast && !b.hard && b.times < 5) soft(ctx, w, h, 4, (x, W, H) => gradient(x, W, H, b, t)); else gradient(ctx, w, h, b, t); }
    else if (b.type === "spots") { if (fast) soft(ctx, w, h, 5, (x, W, H) => spots(x, W, H, b, t)); else spots(ctx, w, h, b, t); }
    else if (b.type === "photo" && hasPhoto(id)) {
      const make = (W, H) => { const c = canvas(W, H); fillPhoto(c.getContext("2d", { alpha: false }), W, H, b, photo.img); return c; };
      if (!t || !b.move) ctx.drawImage(make(w, h), 0, 0);
      else { // it comes a little closer and goes back again
        const W = Math.round(w * 1.12), H = Math.round(h * 1.12), c = still(["photo", W, H, photo.n, look(b)].join("|"), () => make(W, H)), go = t * b.move * 0.005;
        const z = 1.07 - 0.05 * Math.cos(go), dw = w * z, dh = h * z;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(c, (w - dw) * (0.5 + 0.4 * Math.sin(go * 0.7)), (h - dh) * (0.5 + 0.4 * Math.sin(go * 0.53)), dw, dh);
      }
    } else { ctx.fillStyle = b.type === "photo" ? "#17171a" : b.color; ctx.fillRect(0, 0, w, h); }
    if (b.pat !== "none") pattern(ctx, w, h, b, t);
    if (!b.grain && !b.edge) return;
    if (!fast) finish(ctx, w, h, b);
    else ctx.drawImage(still(["finish", w, h, b.grain, b.edge].join("|"), () => { const c = canvas(w, h); finish(c.getContext("2d"), w, h, b); return c; }), 0, 0); // it never moves: drawn once
  }
  // t: the time in the song. Only a background that moves cares about it.
  function draw(ctx, w, h, b, id, t) {
    const live = b.move && moves(b) ? Math.max(0, t || 0) : 0;
    if (live || plain(b) || w * h < 60000) return paint(ctx, w, h, b, id, live);
    ctx.drawImage(still([w, h, b.type === "photo" ? id + photo.n : "", look(b)].join("|"), () => { const c = canvas(w, h); paint(c.getContext("2d", { alpha: false }), w, h, b, id, 0); return c; }), 0, 0);
  }

  // ---- help with finding colors ----
  const hsl = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return "#" + f(0) + f(8) + f(4); };
  const any = (a, b) => a + Math.random() * (b - a), pick = (l) => l[Math.floor(Math.random() * l.length)];
  function someColors(n) { // colors that go together
    const h = any(0, 360), step = pick([[0, 25, 50, 75], [0, 180, 30, 210], [0, 120, 240, 60], [0, 40, 200, 220]]), [s, lo, hi] = pick([[0.75, 0.1, 0.5], [0.6, 0.62, 0.9], [0.85, 0.4, 0.62], [0.35, 0.12, 0.7], [0.06, 0.06, 0.9]]);
    return Array.from({ length: n }, (_, i) => hsl((h + step[i % 4] + any(-8, 8) + 360) % 360, s, n > 1 ? lo + ((hi - lo) * i) / (n - 1) : any(lo, hi)));
  }
  // The colors of a picture that stand out, dark to light
  function colorsOf(img, max) {
    const c = canvas(48, 48), x = c.getContext("2d", { willReadFrequently: true }), bins = new Map();
    x.drawImage(img, 0, 0, 48, 48);
    const d = x.getImageData(0, 0, 48, 48).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const k = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5), q = bins.get(k) || [0, 0, 0, 0];
      q[0]++; q[1] += d[i]; q[2] += d[i + 1]; q[3] += d[i + 2];
      bins.set(k, q);
    }
    const all = [...bins.values()].map(([n, r, g, b]) => { const v = [r / n, g / n, b / n], hi = Math.max(...v), lo = Math.min(...v); return { v, n, w: n * (1 + (2.5 * (hi - lo)) / 255) }; }).sort((a, b) => b.w - a.w), out = [];
    all.forEach((q) => { if (out.length < max && out.every((o) => Math.hypot(...o.v.map((v, i) => v - q.v[i])) > 58)) out.push(q); });
    return out.sort((a, b) => a.v[0] * 0.3 + a.v[1] * 0.59 + a.v[2] * 0.11 - (b.v[0] * 0.3 + b.v[1] * 0.59 + b.v[2] * 0.11)).map((q) => "#" + q.v.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""));
  }
  // The same kind of background with these colors. Without a list: new colors and a new shape.
  function recolor(b, list) {
    const l = (list && list.length ? list : someColors(b.type === "color" ? 1 : b.type === "gradient" ? pick([2, 2, 3, 3, 4]) : pick([4, 5, 6]))).slice(), n = l.length;
    if (b.type === "color") return { color: list ? list[Math.floor(n / 2)] : l[0] };
    if (b.type === "gradient") {
      const c = n > 1 ? l : [l[0], "#ffffff"], hard = list ? b.hard : Math.random() < 0.3;
      const o = { stops: c.map((q, i) => ({ c: q, p: Math.round(hard ? ((i + 0.5) * 100) / c.length : (i * 100) / (c.length - 1)) })) }; // sharp: all bands as wide
      if (list) return o;
      const shape = pick(["linear", "linear", "round", "sweep"]);
      return Object.assign(o, { shape, hard, times: hard ? pick([1, 3, 5, 8, 12]) : pick([1, 1, 1, 2, 3]), angle: pick([0, 45, 90, 120, 135, 180, 225, 300]), cx: Math.round(any(20, 80)), cy: Math.round(any(20, 80)) });
    }
    const under = l.shift(), many = l.length ? l : [under];
    return { under, spots: many.map((c, i) => { const a = (i / many.length) * Math.PI * 2 + (list ? 0.6 : any(0, 1.2)); return { c, x: Math.round(50 + Math.cos(a) * any(24, 48)), y: Math.round(50 + Math.sin(a) * any(24, 48)), r: Math.round(any(45, 85)) }; }) };
  }

  return { COLORS, TYPES, PATTERNS, MAX_STOPS, MAX_SPOTS, DEFAULT, clean, look, moves, plain, gradient, draw, refresh, setPhoto, hasPhoto, colorsOf, recolor };
})();
