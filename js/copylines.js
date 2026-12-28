// copylines.js - copy lines of the lyrics together with their highlights, for a hook that comes back.
//   1. What to copy: tap lines, or the name of a part for the whole part. Also from another project.
//   2. Where to: the same words that are in the lyrics already take the highlights with one tap, or the lines are pasted as
//      new lines. The times can come along: then the first highlight starts where the song is now.
// What was copied stays for other projects too. Copying and pasting inside the lyrics box takes the highlights along as well.
const CopyLines = (() => {
  const KEY = "ihh_clip", esc = Popups.esc, many = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  let H = null, box = null, from = null, picked = new Set(), times = false; // from: the project that is copied from
  // clip: { text, marks: [{ s, e, type, color, fx, t, len }] }, places counted from its start, t from the first time in it
  let clip = null;
  try { clip = JSON.parse(localStorage.getItem(KEY)); if (!clip || typeof clip.text !== "string" || !Array.isArray(clip.marks)) clip = null; } catch (e) { clip = null; }

  const linesOf = (text) => { let pos = 0; return text.split("\n").map((t, i) => { const l = { i, t, start: pos, end: pos + t.length }; pos += t.length + 1; return l; }); };
  const marksIn = (p, l) => p.highlights.filter((h) => h.endIdx > l.start && h.startIdx < l.end).map((h) => Object.assign({}, h, { s: Math.max(0, h.startIdx - l.start), e: Math.min(l.end, h.endIdx) - l.start }));
  // the parts of the lyrics: everything between two empty lines. "[Chorus]" on top is its name
  function partsOf(lines) {
    const out = [];
    let now = null;
    lines.forEach((l) => { if (!l.t.trim()) { now = null; return; } if (!now) out.push((now = { lines: [] })); now.lines.push(l); });
    out.forEach((p, i) => { const m = /^\s*[[(](.{1,40}?)[\])]\s*:?\s*$/.exec(p.lines[0].t); p.name = m ? m[1] : "Part " + (i + 1); });
    return out;
  }
  // a line with its colors
  function paint(l, marks) {
    const cuts = new Set([0, l.t.length]);
    marks.forEach((m) => { cuts.add(m.s); cuts.add(m.e); });
    const c = [...cuts].sort((a, b) => a - b);
    let out = "";
    for (let i = 0; i < c.length - 1; i++) {
      const on = (type) => marks.filter((m) => m.type === type && m.s <= c[i] && m.e >= c[i + 1]).pop(), h = on("highlight"), u = on("underline"), t = esc(l.t.slice(c[i], c[i + 1]));
      out += h || u ? `<i style="${h ? `background:${h.color};color:${StyleKit.textOn(h.color)};` : ""}${u ? `box-shadow:0 3px 0 ${u.color}` : ""}">${t}</i>` : t;
    }
    return out || "&nbsp;";
  }

  // ---- the same words somewhere else ----
  // the words of a line: where they begin and end without the punctuation around them, and their plain letters
  function wordsOf(t) {
    const out = [], re = /[\p{L}\p{N}](?:\S*[\p{L}\p{N}\p{M}])?/gu;
    let m;
    while ((m = re.exec(t))) out.push({ s: m.index, e: m.index + m[0].length, w: m[0].toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "") });
    return out;
  }
  // the marks of a line, on the same words of another line (which can have other punctuation)
  function carry(marks, a, b) {
    return marks.map((m) => {
      const s = a.findIndex((w) => m.s < w.e), e = a.length - 1 - a.slice().reverse().findIndex((w) => m.e > w.s);
      if (s < 0 || e >= a.length || e < s) return null;
      const at = (w, k, x) => (k <= w.s ? x.s : k >= w.e ? x.e : Math.min(x.e, x.s + k - w.s));
      return Object.assign({}, m, { s: at(a[s], m.s, b[s]), e: at(a[e], m.e, b[e]) });
    }).filter((m) => m && m.e > m.s);
  }
  const key = (t) => wordsOf(t).map((w) => w.w).join(" ");
  const sig = (m) => m.map((x) => [x.s, x.e, x.type, String(x.color).toUpperCase()].join()).sort().join("|");
  const slim = (m) => ({ s: m.s, e: m.e, type: m.type, color: m.color, fx: m.fx, t: m.t, len: m.len });
  // lines without any highlight that say the same as a line with highlights: [{ at, len, marks }]
  function repeats(p) {
    const done = new Map(), out = [], lines = linesOf(p.lyrics);
    lines.forEach((l) => { l.marks = marksIn(p, l); l.key = key(l.t); if (l.marks.length && l.key.includes(" ") && (!done.has(l.key) || done.get(l.key).marks.length < l.marks.length)) done.set(l.key, l); });
    lines.forEach((l) => { const o = !l.marks.length && done.get(l.key); if (o) out.push({ at: l.start, len: l.t.length, marks: carry(o.marks, wordsOf(o.t), wordsOf(l.t)).map(slim).map((m) => Object.assign(m, { t: undefined, len: undefined })) }); });
    return out;
  }
  // the same for what was copied: lines of the open project with these words that do not look like it yet
  function matches(p) {
    if (!clip || !clip.marks.length) return [];
    const own = linesOf(clip.text).map((l) => Object.assign(l, { key: key(l.t), marks: clip.marks.filter((m) => m.e > l.start && m.s < l.end).map((m) => Object.assign({}, m, { s: Math.max(0, m.s - l.start), e: Math.min(l.end, m.e) - l.start })) })).filter((l) => l.marks.length && l.key.includes(" "));
    const out = [];
    linesOf(p.lyrics).forEach((l) => {
      const k = key(l.t), o = own.filter((x) => x.key === k).sort((x, y) => y.marks.length - x.marks.length)[0];
      if (!o) return;
      const marks = carry(o.marks, wordsOf(o.t), wordsOf(l.t));
      if (sig(marks) !== sig(marksIn(p, l))) out.push({ at: l.start, len: l.t.length, marks: marks.map(slim).map((m) => Object.assign(m, { t: undefined, len: undefined })) });
    });
    return out;
  }

  function take(p, ranges) { // copies [[a, b]] of the lyrics of p
    let text = "";
    const marks = [];
    ranges.forEach(([a, b], n) => {
      if (n) text += "\n";
      const at = text.length;
      p.highlights.filter((h) => h.endIdx > a && h.startIdx < b).sort((x, y) => x.startIdx - y.startIdx).forEach((h) => marks.push({ s: at + Math.max(a, h.startIdx) - a, e: at + Math.min(b, h.endIdx) - a, type: h.type, color: h.color, fx: h.fx, t: Stage.timed(h) ? h.startTime : undefined, len: Stage.timed(h) ? Stage.long(h) : undefined }));
      text += p.lyrics.slice(a, b);
    });
    const first = Math.min(...marks.filter((m) => m.t !== undefined).map((m) => m.t));
    marks.forEach((m) => { if (m.t !== undefined) m.t = Timing.r3(m.t - first); });
    clip = { text, marks };
    try { localStorage.setItem(KEY, JSON.stringify(clip)); } catch (e) { /* kept until the page closes */ }
    return clip;
  }

  // ---- the screen ----
  function screen(title, hint, body, foot) {
    if (!box) {
      box = document.createElement("dialog");
      box.className = "cl";
      document.body.append(box);
      box.addEventListener("click", tap);
      box.addEventListener("change", (e) => {
        if (e.target.id === "cl-from") { from = e.target.value ? Store.get(e.target.value) : H.project(); picked = new Set(); step1(); }
        if (e.target.id === "cl-times") times = e.target.checked;
      });
      box.addEventListener("close", () => H.closed());
    }
    box.innerHTML = `<div class="cl-head"><h2>${title}</h2><button type="button" class="icon x" data-do2="close" aria-label="Close">${ICON.close}</button><p class="hint">${hint}</p></div><div class="cl-body">${body}</div>${foot ? `<div class="cl-foot">${foot}</div>` : ""}`;
    if (!box.open) box.showModal();
  }
  const close = () => { if (box && box.open) box.close(); };

  function step1() {
    const L = linesOf(from.lyrics), parts = partsOf(L), others = Store.all().filter((q) => q.id !== H.project().id && q.lyrics.trim());
    const top = others.length ? `<label class="pick side"><span class="lab">From</span><select id="cl-from"><option value="">This project</option>${others.map((q) => `<option value="${esc(q.id)}"${q.id === from.id ? " selected" : ""}>${esc(q.title)}</option>`).join("")}</select></label>` : "";
    screen("Copy with highlights", "Tap the lines you want, or the name of a part for all of it.", top + (parts.map((p, n) => {
      const marks = p.lines.reduce((v, l) => v + marksIn(from, l).length, 0);
      return `<section class="cl-part"><button type="button" class="cl-name" data-part="${n}"><i></i><b>${esc(p.name)}</b><small>${many(p.lines.length, "line")}, ${many(marks, "highlight")}</small></button>${p.lines.map((l) => `<button type="button" class="cl-line" data-line="${l.i}" aria-pressed="false"><i></i><span>${paint(l, marksIn(from, l))}</span></button>`).join("")}</section>`;
    }).join("") || '<p class="hint">This project has no lyrics yet.</p>'), `<span id="cl-count"></span><button type="button" class="btn main" data-do2="copy">Copy</button>`);
    box.parts = parts;
    marked();
  }
  function marked() {
    const L = linesOf(from.lyrics), n = picked.size;
    box.querySelectorAll("[data-line]").forEach((b) => { const on = picked.has(+b.dataset.line); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    box.querySelectorAll("[data-part]").forEach((b) => { const l = box.parts[+b.dataset.part].lines, k = l.filter((x) => picked.has(x.i)).length; b.classList.toggle("on", k === l.length); b.classList.toggle("some", k > 0 && k < l.length); });
    box.querySelector("#cl-count").textContent = n ? many(n, "line") + ", " + many([...picked].reduce((v, i) => v + marksIn(from, L[i]).length, 0), "highlight") : "Nothing chosen yet";
    box.querySelector('[data-do2="copy"]').disabled = !n;
  }

  function step2() {
    const p = H.project(), L = linesOf(p.lyrics), parts = partsOf(L), same = matches(p), n = clip.text.split("\n").length, timed = clip.marks.some((m) => m.t !== undefined);
    const slot = (at, big) => `<button type="button" class="cl-slot${big ? " big" : ""}" data-at="${at}"><span>${big ? "Paste here" : "+"}</span></button>`;
    const first = parts[0] ? parts[0].lines[0].start : 0;
    screen("Paste " + many(n, "line"), "With " + many(clip.marks.length, "highlight") + ". Choose where they go.",
      (same.length ? `<div class="cl-same"><p><b>${same.length === 1 ? "One line has" : same.length + " lines have"} the same words.</b> They can get these highlights without pasting anything.</p><button type="button" class="btn main" data-do2="same">Highlight ${same.length === 1 ? "it" : "them"} the same way</button></div>` : "") +
      (timed && H.ready() ? `<label class="switch"><input type="checkbox" role="switch" id="cl-times"${times ? " checked" : ""}><span>Take the times along<small>For pasted lines. The first highlight starts where the song is now: ${H.now()}.</small></span></label>` : "") +
      `<div class="cl-list">${slot(first, true)}${parts.map((q) => `<section class="cl-part">${q.lines.map((l, j) => (j ? slot(q.lines[j - 1].end) : "") + `<p class="cl-line${same.some((x) => x.at === l.start) ? " same" : ""}"><span>${paint(l, marksIn(p, l))}</span></p>`).join("")}</section>` + slot(q.lines[q.lines.length - 1].end, true)).join("")}</div>`, "");
  }

  function tap(e) {
    if (e.target === box) return close();
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset, a = d.do2;
    if (a === "close") return close();
    if (d.line) { const i = +d.line; if (picked.has(i)) picked.delete(i); else picked.add(i); return marked(); }
    if (d.part) { const l = box.parts[+d.part].lines, all = l.every((x) => picked.has(x.i)); l.forEach((x) => (all ? picked.delete(x.i) : picked.add(x.i))); return marked(); }
    if (a === "copy") {
      const L = linesOf(from.lyrics), c = take(from, [...picked].sort((x, y) => x - y).map((i) => [L[i].start, L[i].end]));
      try { navigator.clipboard.writeText(c.text).catch(() => {}); } catch (err) { /* it is kept here */ }
      if (!H.project().lyrics.trim()) return paste(0); // nothing here yet: no place to choose
      step2();
      box.querySelector(".cl-body").scrollTop = 0;
      return;
    }
    if (a === "same") {
      const l = matches(H.project());
      H.putMarks(l);
      close();
      Popups.toast(many(l.length, "line") + " highlighted. Undo is in Highlight.");
      return;
    }
    if (d.at) paste(+d.at);
  }
  function paste(at) {
    const p = H.project(), n = clip.text.split("\n").length, empty = !p.lyrics.trim(), r = H.insert(at, clip.text, clip.marks, times && H.ready() && clip.marks.some((m) => m.t !== undefined), empty);
    close();
    Popups.toast("Pasted " + many(n, "line") + " with " + many(clip.marks.length, "highlight") + (r.missed ? ". " + many(r.missed, "time") + " did not fit and " + (r.missed === 1 ? "is" : "are") + " still to be set" : ""), r.back);
  }

  function open() {
    from = H.project();
    if (!from.lyrics.trim() && !Store.all().some((q) => q.id !== from.id && q.lyrics.trim())) { Popups.toast("Add lyrics first."); return; }
    if (!from.lyrics.trim()) from = Store.all().find((q) => q.id !== from.id && q.lyrics.trim());
    const [a, b] = H.chosen(); // what is selected in the lyrics box
    picked = new Set(b > a ? linesOf(from.lyrics).filter((l) => l.t.trim() && l.end > a && l.start < b).map((l) => l.i) : []);
    step1();
  }
  return {
    setup(h) { H = h; }, open, openPaste: () => { if (clip) step2(); }, repeats, take, close,
    get clip() { return clip; },
    get lines() { return clip ? clip.text.split("\n").length : 0; },
  };
})();
