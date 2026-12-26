// colorpick.js - the color chooser. It sits below the picture, not on top of it, so every color shows in the video while the
// finger still moves. It takes the place of the browser's own chooser for every <input type="color">: the input gets "input"
// events on the way and "change" at the end, so nothing else has to know about it.
//   ColorPick.setup({ used() -> ["#rrggbb"], at(canvas, x, y) -> color or null, opened(input), closed(input) })
//   ColorPick.fromVideo(done)   the next touch on a picture takes the color that is there: done(color), or done(null)
//   ColorPick.note(text)        a small line in the chooser
const ColorPick = (() => {
  "use strict";
  let app = {}, box = null, inp = null, old = "", h = 0, s = 0, v = 0, frame = 0, changed = false, watcher = null;
  const svg = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>";
  const DROP = svg('<path d="m13 7 4 4"/><path d="M15 9 6.5 17.5 3 21l.5-4.5L12 6"/><path d="m11.5 5.5 7 7M14.5 8.5l3-3.6a2 2 0 0 1 2.9 2.8L16.5 11"/>');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c);
  const $ = (q) => box.querySelector(q);

  // hue 0..360, strength and brightness 0..1
  function toHex() {
    const f = (n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * clamp(Math.min(k, 4 - k), 0, 1)) * 255).toString(16).padStart(2, "0"); };
    return "#" + f(5) + f(3) + f(1);
  }
  function fromHex(c) { // gray keeps the hue from before, and black the strength too, so the knobs do not jump
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), top = Math.max(r, g, b), d = top - Math.min(r, g, b);
    if (d) h = 60 * (top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4);
    if (top) s = d / top;
    v = top;
  }

  const HTML = `<div class="cp-head"><b class="cp-name"></b><span class="cp-pair"><button type="button" class="cp-old" aria-label="Back to the color from before"></button><i class="cp-new"></i></span><button type="button" class="cp-ok">Done</button></div>
    <div class="cp-sv" tabindex="0" role="slider" aria-label="Strength and brightness"><i></i></div>
    <div class="cp-hue" tabindex="0" role="slider" aria-label="Color" aria-valuemin="0" aria-valuemax="360"><i></i></div>
    <div class="cp-row"><button type="button" class="cp-drop">${DROP}From the video</button><input type="text" class="cp-hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Color code"></div>
    <div class="cp-used" role="group" aria-label="Used in this video"></div><p class="cp-note"></p>`;

  function show() {
    const c = toHex();
    box.style.setProperty("--h", h);
    box.style.setProperty("--c", c);
    $(".cp-sv i").style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%`;
    $(".cp-hue i").style.left = (h / 360) * 100 + "%";
    $(".cp-sv").setAttribute("aria-valuetext", c);
    $(".cp-hue").setAttribute("aria-valuenow", Math.round(h));
    if (document.activeElement !== $(".cp-hex")) $(".cp-hex").value = c.toUpperCase();
  }
  // the video is drawn once per picture of the screen, however fast the finger is
  function tell() {
    frame = 0;
    if (!inp) return;
    if (!inp.isConnected) return close(); // the list it was in is gone
    const c = toHex();
    if (inp.value.toLowerCase() === c) return;
    inp.value = c;
    changed = true;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function put() { show(); if (!frame) frame = requestAnimationFrame(tell); }
  function set(c) { fromHex(c); put(); }

  // a finger on the square or on the bar, or the arrow keys
  function area(el, move, key) {
    let id = null;
    const at = (e) => { const r = el.getBoundingClientRect(); move(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); put(); };
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch (err) { /* old browser */ } at(e); });
    el.addEventListener("pointermove", (e) => { if (e.pointerId === id) at(e); });
    ["pointerup", "pointercancel"].forEach((n) => el.addEventListener(n, () => { id = null; }));
    el.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      key(d[0] * (e.shiftKey ? 10 : 1), d[1] * (e.shiftKey ? 10 : 1));
      put();
    });
  }
  const nameOf = (i) => {
    const l = i.labels && i.labels[0];
    return (i.getAttribute("aria-label") || i.title || (l && l.textContent) || "Color").trim();
  };
  function used() {
    const l = [...new Set(((app.used && app.used(inp)) || []).map((c) => String(c).toLowerCase()).filter(isHex))].slice(0, 24);
    $(".cp-used").innerHTML = l.map((c) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("");
  }
  function open(i) {
    close();
    inp = i; changed = false;
    old = isHex(i.value) ? i.value.toLowerCase() : "#000000";
    h = 0; s = 0; fromHex(old);
    box = document.createElement("section");
    box.className = "cp";
    box.setAttribute("role", "dialog");
    box.innerHTML = HTML;
    $(".cp-name").textContent = nameOf(i);
    box.setAttribute("aria-label", nameOf(i));
    $(".cp-old").style.background = old;
    area($(".cp-sv"), (x, y) => { s = x; v = 1 - y; }, (x, y) => { s = clamp(s + x / 100, 0, 1); v = clamp(v + y / 100, 0, 1); });
    area($(".cp-hue"), (x) => { h = x * 360; if (!s && v) s = 1; }, (x, y) => { h = clamp(h + (x + y) * 2, 0, 360); });
    $(".cp-ok").addEventListener("click", close);
    $(".cp-old").addEventListener("click", () => set(old));
    $(".cp-drop").addEventListener("click", () => fromVideo((c) => { if (c && box) set(c); }));
    $(".cp-used").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) set(b.dataset.c); });
    const hex = $(".cp-hex");
    hex.addEventListener("input", () => { const c = "#" + hex.value.trim().replace(/^#/, ""); if (isHex(c)) set(c); });
    hex.addEventListener("blur", show);
    hex.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") hex.blur(); });
    used();
    (i.closest("dialog") || document.body).append(box);
    place();
    show();
    if (window.CloseWatcher) { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; close(); }; } // the back key of a phone
    if (app.opened) app.opened(i);
    place(); // the small line can have made it taller
  }
  function close() {
    if (!box) return;
    if (frame) { cancelAnimationFrame(frame); tell(); }
    if (!box) return;
    const i = inp, b = box, w = watcher;
    inp = box = watcher = null;
    b.remove();
    if (w) { w.onclose = null; w.destroy(); }
    if (changed && i.isConnected) i.dispatchEvent(new Event("change", { bubbles: true }));
    if (app.closed) app.closed(i);
  }
  // On a phone it is a strip at the bottom. On a wide screen it stands next to its button.
  function place() {
    if (!box) return;
    const W = window.innerWidth, H = window.innerHeight, wide = W >= 900 || (W >= 600 && W > H);
    box.classList.toggle("near", wide);
    box.style.left = box.style.top = "";
    if (!wide) return;
    const r = inp.getBoundingClientRect(), b = box.getBoundingClientRect(), below = r.bottom + 8;
    box.style.left = clamp(r.left, 8, W - b.width - 8) + "px";
    box.style.top = clamp(below + b.height + 8 <= H ? below : r.top - b.height - 8, 8, Math.max(8, H - b.height - 8)) + "px";
  }

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t || t.tagName !== "INPUT" || t.type !== "color" || t.disabled) return;
    e.preventDefault(); // not the browser's own
    if (inp === t) close(); else open(t);
  }, true);
  // a tap somewhere else closes it. On the picture it stays, so the color can be tried there.
  document.addEventListener("pointerdown", (e) => {
    if (!box || drop || box.contains(e.target) || e.target.closest("canvas")) return;
    const l = e.target.closest("label");
    if (e.target === inp || (l && l.contains(inp))) return;
    close();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && box && !watcher) { e.stopPropagation(); close(); } }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { if (drop) end(null); close(); } }); // so it is saved
  window.addEventListener("resize", place);

  // ================= a color from the video =================
  let drop = null; // { done, tip, cv, x (its picture, to read from), color, lens }
  let quiet = 0; // until then the rest of a tap is swallowed
  function fromVideo(done) {
    if (drop) end(null);
    const tip = document.createElement("div");
    tip.className = "cp-tip";
    tip.innerHTML = '<span>Touch a color in the video</span><button type="button">Cancel</button>';
    tip.lastChild.addEventListener("click", () => end(null));
    (((box && box.closest("dialog")) || document.querySelector("dialog[open]")) || document.body).append(tip);
    drop = { done, tip, cv: null, color: null, lens: null };
    document.documentElement.classList.add("cp-dropping");
  }
  function end(c) {
    const d = drop;
    drop = null;
    d.tip.remove();
    if (d.lens) d.lens.remove();
    document.documentElement.classList.remove("cp-dropping");
    d.done(c);
  }
  const pictureAt = (x, y) => document.elementsFromPoint(x, y).find((el) => el.tagName === "CANVAS" && el.clientWidth >= 120 && !(box && box.contains(el)));
  function look(e) {
    const r = drop.cv.getBoundingClientRect(), x = clamp(e.clientX, r.left, r.right - 1), y = clamp(e.clientY, r.top, r.bottom - 1);
    let c = app.at ? app.at(drop.cv, x, y) : null; // the exact color of a highlight
    if (!c) {
      const d = drop.x.getImageData(Math.floor(((x - r.left) / r.width) * drop.cv.width), Math.floor(((y - r.top) / r.height) * drop.cv.height), 1, 1).data;
      c = "#" + [d[0], d[1], d[2]].map((q) => q.toString(16).padStart(2, "0")).join("");
    }
    drop.color = c.toLowerCase();
    drop.lens.style.cssText = `left:${x}px;top:${y < 96 ? y + 70 : y - 62}px;background:${c}`; // above the finger
  }
  // While a color is taken, the picture must not notice the finger: no highlight, no scrolling.
  function hold(e) {
    if (!drop) {
      if (performance.now() < quiet && e.type !== "pointerdown" && e.type !== "touchstart" && e.type !== "mousedown" && e.target.closest && e.target.closest("canvas")) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (e.type === "pointerdown") {
      if (drop.tip.contains(e.target)) return;
      const cv = box && box.contains(e.target) ? null : pictureAt(e.clientX, e.clientY);
      if (!cv) return end(null); // a tap next to the picture: never mind
      if (drop.cv) return;
      const c = document.createElement("canvas");
      c.width = cv.width; c.height = cv.height;
      drop.x = c.getContext("2d", { willReadFrequently: true });
      drop.x.drawImage(cv, 0, 0);
      drop.cv = cv;
      drop.id = e.pointerId;
      drop.lens = document.createElement("i");
      drop.lens.className = "cp-lens";
      drop.tip.parentNode.append(drop.lens);
      look(e);
    } else if (!drop.cv) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (e.type === "pointermove" && e.pointerId === drop.id) look(e);
    if (e.type === "pointerup" || e.type === "pointercancel") {
      if (e.pointerId !== drop.id) return;
      quiet = performance.now() + 500;
      end(e.type === "pointerup" ? drop.color : null);
    }
  }
  ["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mousemove", "mouseup", "touchstart", "touchmove", "touchend", "click"].forEach((n) => window.addEventListener(n, hold, { capture: true, passive: false }));

  return { setup: (o) => { app = o; }, fromVideo, close, note: (t) => { if (box) $(".cp-note").textContent = t; }, get open() { return inp; } };
})();
