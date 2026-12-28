// anims.js - how a highlight comes in. An animation takes as long as the length of its highlight (the block in Timing), or a
// part of it (Style > Highlight animation). `u` is how far it is: 0 .. 1. At 1 nothing is changed, so a highlight always ends
// up exactly as its look was drawn.
const Anims = (() => {
  // [id, name, kind]   kind: "clip" shows more and more of it, "move" fades, moves or scales it
  const LIST = [
    ["none", "At once", ""], ["wipe", "Wipe", "clip"], ["fade", "Fade", "move"], ["pop", "Pop", "move"], ["slide", "Slide in", "move"], ["letters", "Letters", "clip"],
    ["stamp", "Stamp", "move"], ["bounce", "Bounce", "move"], ["rise", "Rise", "move"], ["fall", "Fall", "move"], ["slideR", "Slide back", "move"], ["zoom", "Zoom out", "move"],
    ["stretch", "Stretch", "move"], ["flip", "Flip open", "move"], ["swing", "Swing", "move"], ["shake", "Shake", "move"], ["back", "Wipe left", "clip"], ["open", "Open", "clip"],
    ["meet", "Meet", "clip"], ["up", "Fill up", "clip"], ["down", "Pour down", "clip"], ["circle", "Circle", "clip"], ["blinds", "Blinds", "clip"], ["pixels", "Pixels", "clip"],
    ["trace", "Trace", "move"], ["flash", "Flash", "move"], ["flicker", "Flicker", "move"], ["glow", "Glow", "move"],
  ];
  const EASES = [["even", "Even"], ["soft", "Soft"], ["fast", "Fast start"], ["late", "Fast end"]];
  // what the word itself does when its highlight comes
  const WORDS = [["none", "Nothing"], ["jump", "Jump"], ["pulse", "Grow"], ["shake", "Shake"], ["tilt", "Tilt"], ["drop", "Dip"]];
  const kind = Object.fromEntries(LIST.map((l) => [l[0], l[2]]));
  const has = (id) => kind[id] !== undefined;
  const nameOf = (id) => (LIST.find((l) => l[0] === id) || LIST[0])[1];

  const lim = (v) => Math.max(0, Math.min(1, v));
  const out3 = (x) => 1 - Math.pow(1 - lim(x), 3);
  const backOut = (x) => { x = lim(x) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
  const elastic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(2, -8 * x) * Math.cos(x * 14));
  const bounceOut = (x) => {
    const n = 7.5625, d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
    if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
    return n * (x -= 2.625 / d) * x + 0.984375;
  };
  const ease = (id, u) => (id === "soft" ? u * u * (3 - 2 * u) : id === "fast" ? out3(u) : id === "late" ? u * u * u : u);
  const FLICKER = [0, 1, 0.1, 0, 0.7, 0.15, 1, 0.25, 0.8, 1, 0.5, 1];

  // Draws something (`draw`) while it comes in. b: { x1, x2, mid, top, bottom, lh (height of a line), out (how far the look
  // reaches out of its box), edges (where the letters begin and end), color, seed }. words: true = the letters on top of the
  // highlight are drawn, they appear with it but stay in their place.
  function run(ctx, id, u, b, draw, words) {
    if (u <= 0) return;
    if (u >= 1 || id === "none") return draw();
    const w = b.x2 - b.x1, h = b.bottom - b.top, cx = (b.x1 + b.x2) / 2, cy = (b.top + b.bottom) / 2, out = b.out || 0, pad = b.lh * 0.2 + out, a0 = ctx.globalAlpha;
    const y0 = b.mid - b.lh * 1.5, tall = b.lh * 3; // a clip that only cuts sideways
    const about = (x, y, sx, sy, turn) => { ctx.translate(x, y); if (turn) ctx.rotate(turn); ctx.scale(Math.max(0.001, sx), Math.max(0.001, sy)); ctx.translate(-x, -y); };
    ctx.save();
    ctx.beginPath();
    if (kind[id] === "clip") {
      switch (id) {
        case "back": ctx.rect(b.x2 + out - (w + out) * u, y0, (w + out) * u + pad, tall); break;
        case "open": ctx.rect(cx - (w / 2 + pad) * u, y0, (w + pad * 2) * u, tall); break;
        case "meet": ctx.rect(b.x1 - pad, y0, (w / 2 + pad) * u, tall); ctx.rect(b.x2 + pad - (w / 2 + pad) * u, y0, (w / 2 + pad) * u, tall); break;
        case "up": ctx.rect(b.x1 - pad, b.bottom + out + 1 - (h + out * 2 + 2) * u, w + pad * 2, (h + out * 2 + 2) * u + b.lh * 0.4); break;
        case "down": ctx.rect(b.x1 - pad, b.top - out - b.lh * 0.4, w + pad * 2, b.lh * 0.4 + (h + out * 2) * u); break;
        case "circle": ctx.arc(cx, cy, Math.hypot(w / 2 + pad, h / 2 + pad) * u, 0, Math.PI * 2); break;
        case "letters": { const e = b.edges, k = Math.min(e.length - 1, Math.floor(u * (e.length - 1)) + 1); ctx.rect(b.x1 - pad, y0, pad + e[k] - b.x1, tall); break; }
        case "blinds": { const n = Math.max(3, Math.round(w / (h * 0.45))), s = (w + pad * 2) / n; for (let i = 0; i < n; i++) ctx.rect(b.x1 - pad + i * s, y0, s * u + 0.5, tall); break; }
        case "pixels": {
          const s = Math.max(4, h / 5), nx = Math.ceil((w + pad * 2) / s), ny = Math.ceil((h + pad * 2) / s);
          let r = (b.seed | 0) + 11;
          for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
            r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
            if ((r >> 8) % 1000 < u * 1000) ctx.rect(b.x1 - pad + i * s, b.top - pad + j * s, s + 0.4, s + 0.4);
          }
          break;
        }
        default: ctx.rect(b.x1 - pad, y0, pad + (w + out) * u, tall); // wipe
      }
      ctx.clip();
      draw();
      ctx.restore();
      return;
    }
    if (words) { ctx.globalAlpha = a0 * (id === "trace" ? lim((u - 0.55) / 0.45) : lim(u * 1.6)); draw(); ctx.restore(); return; }
    const from = h * 1.7;
    switch (id) {
      case "fade": ctx.globalAlpha = a0 * u; break;
      case "pop": ctx.globalAlpha = a0 * lim(u * 5); { const s = backOut(u); about(cx, cy, s, s); } break;
      case "slide": ctx.globalAlpha = a0 * lim(u * 2); ctx.translate(-from * (1 - out3(u)), 0); break;
      case "slideR": ctx.globalAlpha = a0 * lim(u * 2); ctx.translate(from * (1 - out3(u)), 0); break;
      case "rise": ctx.globalAlpha = a0 * lim(u * 2); ctx.translate(0, h * 0.9 * (1 - out3(u))); break;
      case "fall": ctx.globalAlpha = a0 * lim(u * 2); ctx.translate(0, -h * 0.9 * (1 - out3(u))); break;
      case "bounce": ctx.globalAlpha = a0 * lim(u * 6); ctx.translate(0, -h * 1.5 * (1 - bounceOut(u))); break;
      case "zoom": ctx.globalAlpha = a0 * lim(u * 1.4); { const s = 1 + 1.3 * (1 - out3(u)); about(cx, cy, s, s); } break;
      case "stamp": { const q = lim(u / 0.5), s = u < 0.5 ? 2.2 - 1.3 * q * q : 0.9 + 0.1 * out3((u - 0.5) / 0.5); ctx.globalAlpha = a0 * lim(u * 3); about(cx, cy, s, s, u < 0.5 ? -0.12 * (1 - q) : 0); break; }
      case "stretch": about(b.x1, cy, backOut(u), 1); break;
      case "flip": about(cx, cy, 1, backOut(u)); break;
      case "swing": ctx.globalAlpha = a0 * lim(u * 6); about(b.x1, b.top, 1, 1, 0.55 * (1 - elastic(u))); break;
      case "shake": ctx.globalAlpha = a0 * lim(u * 8); ctx.translate(Math.sin(u * 38) * (1 - u) * h * 0.24, Math.cos(u * 31) * (1 - u) * h * 0.08); break;
      case "flicker": ctx.globalAlpha = a0 * FLICKER[Math.floor(u * FLICKER.length)]; break;
      case "glow": ctx.globalAlpha = a0 * lim(u * 2); ctx.shadowColor = b.color; ctx.shadowBlur = h * 1.3 * (1 - u) * scaleOf(ctx); break;
      case "trace": { // a pen goes around it, then it fills
        const len = 2 * (w + h), q = lim(u / 0.65);
        ctx.strokeStyle = b.color; ctx.lineWidth = Math.max(1.5, h * 0.07); ctx.setLineDash([len * q, len]);
        ctx.strokeRect(b.x1, b.top, w, h);
        ctx.setLineDash([]);
        ctx.globalAlpha = a0 * lim((u - 0.55) / 0.45);
        break;
      }
    }
    if (ctx.globalAlpha > 0.003) draw();
    if (id === "flash") { ctx.globalAlpha = a0 * (1 - u) * (1 - u); ctx.fillStyle = "#ffffff"; ctx.shadowColor = "#ffffff"; ctx.shadowBlur = h * 0.6 * (1 - u) * scaleOf(ctx); ctx.fillRect(b.x1 - out, b.top - out, w + out * 2, h + out * 2); }
    ctx.restore();
  }
  // a blur is always counted in canvas pixels, whatever the zoom
  const scaleOf = (ctx) => { const m = ctx.getTransform(); return Math.hypot(m.a, m.b); };

  // the word that jumps when its highlight comes. q: 0 .. 1 -> [move x, move y, size, turn], in letter heights
  function wordPose(id, q, by) {
    if (q <= 0 || q >= 1) return null;
    const s = Math.sin(Math.PI * out3(q)) * by;
    return id === "jump" ? [0, -0.26 * s, 1, 0] : id === "drop" ? [0, 0.2 * s, 1, 0] : id === "pulse" ? [0, 0, 1 + 0.2 * s, 0] : id === "tilt" ? [0, 0, 1 + 0.04 * s, -0.09 * s] : id === "shake" ? [Math.sin(q * 34) * (1 - q) * 0.12 * by, 0, 1, 0] : null;
  }

  return { LIST, EASES, WORDS, has, nameOf, ease, run, wordPose, scaleOf };
})();
