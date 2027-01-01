// store.js - everything that is kept: projects (localStorage), their songs (IndexedDB) and project files.
// Nothing is sent anywhere. A project leaves the device only when somebody shares its file.
const DEFAULT_SETTINGS = {
  fontFamily: "jost, serif",
  fontSize: 68, fontSizeTall: 60, // 16:9 and 9:16
  margin: 7, marginTall: 7, // left and right, in % of the width
  textColor: "#000000",
  textAlign: "left",
  lineHeight: 1.4,
  bg: Back.DEFAULT,
  textEdge: 0, textEdgeColor: "#ffffff", textShadow: 0, textShadowColor: "#000000", letterGap: 0, textCase: "as",
  textRest: 100, // how visible the words without a highlight are, in %
  textOn: "same", textOnColor: "#ffffff", // the letters on a highlight: "same", "auto" (black or white) or "own"
  wordFx: "none", wordBy: 100, // what a word does when its highlight comes, see anims.js
  hlStyle: "solid",
  hlOpacity: 100, hlRound: 0, hlTall: 100, hlPad: 0, hlShift: 0, hlSlant: 0, hlGlow: 0, hlShadow: 0, hlEdge: 0, hlEdgeColor: "#ffffff", hlBlend: "normal",
  ulThick: 100, ulShift: 0,
  anim: "wipe", // how a highlight comes in, see anims.js. "none": it is there at once
  wipe: true, // anim is not "none". Kept for project files: the creator's own editor and older versions of this one read it
  animEase: "even", animPart: 100, // the animation takes this much of the length of its highlight, in %
  after: "stay", afterWait: 1, afterDim: 30, // when a highlight is over: "stay", "dim" (to afterDim %) or "leave", after afterWait seconds
  wipeLen: 0.5, // the length a highlight begins with, in seconds
  motion: "scroll", // see motion.js
  ease: false, // keyframes: false = one steady speed, true = starts and stops softly
  slideLines: 4, slideTrans: "rise", slideDur: 0.5, lineDim: 45,
};

const STYLE_KEYS = Object.keys(DEFAULT_SETTINGS); // everything a saved style holds
const Store = (() => {
  const KEY = "ihh_projects", DB = "ihh-highlighted", SONGS = "songs";
  const uid = () => "ihh_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const num = (v, a, b, d) => (typeof v === "number" && isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);

  // ---- projects ----
  function all() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return []; }
    if (!raw) return [];
    try {
      const l = JSON.parse(raw);
      if (!Array.isArray(l)) throw new Error("not a list");
      return l.map(clean).filter(Boolean);
    } catch (e) {
      console.error("Could not read the projects:", e);
      try { localStorage.setItem(KEY + "_damaged", raw); } catch (err) { /* no room */ } // never lose work over a bad read
      return [];
    }
  }
  const get = (id) => all().find((p) => p.id === id) || null;
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { console.error("Could not save:", e); return false; }
  }
  // saves one project (a new one goes on top). false = the storage is full
  function put(p) {
    const list = all(), i = list.findIndex((q) => q.id === p.id);
    p.updatedAt = new Date().toISOString();
    if (i < 0) list.unshift(p); else list[i] = p;
    return write(list);
  }
  function create(title, format) {
    const p = clean({ title, format, lyrics: "" });
    return put(p) ? p : null;
  }
  async function copy(id) {
    const from = get(id);
    if (!from) return null;
    const p = clean(Object.assign({}, from, { id: null, title: from.title + " (copy)" }));
    if (!put(p)) return null;
    try {
      const s = await song(id), b = await photo(id);
      if (s) await keepSong(p.id, s);
      if (b) await keepPhoto(p.id, b);
    } catch (e) { /* the copy works without them */ }
    return p;
  }
  function remove(id) {
    write(all().filter((p) => p.id !== id));
    run("readwrite", (s) => { s.delete(id + PHOTO); return s.delete(id); }).catch(() => {});
  }

  // the simple settings: [smallest, largest], [the words that are allowed], or a color
  const RANGES = { textEdge: [0, 100], textShadow: [0, 100], letterGap: [-5, 40], textRest: [5, 100], wordBy: [20, 250], hlOpacity: [5, 100], hlRound: [0, 100], hlTall: [20, 160], hlPad: [0, 40], hlShift: [-60, 60], hlSlant: [-30, 30], hlGlow: [0, 100], hlShadow: [0, 100], hlEdge: [0, 100], ulThick: [30, 400], ulShift: [-90, 40], animPart: [10, 100], afterWait: [0, 20], afterDim: [5, 90] };
  const WORDS = { textCase: ["as", "upper", "lower"], textOn: ["same", "auto", "own"], hlBlend: ["normal", "multiply", "screen", "overlay", "difference"], after: ["stay", "dim", "leave"] };
  const HEXES = ["textEdgeColor", "textShadowColor", "textOnColor", "hlEdgeColor"];
  // How the highlights come in. Projects from before this could be chosen: "wipe" was on or off.
  function animOf(old) {
    if (Anims.has(old.anim)) return old.anim;
    if (typeof old.wipe === "boolean") return old.wipe ? "wipe" : "none";
    return old.hlAnim ? (old.hlAnim === "wipe" ? "wipe" : "none") : DEFAULT_SETTINGS.anim;
  }

  // A project with every value checked. Also used for files from other people, so nothing unknown gets in.
  function clean(p) {
    if (!p || typeof p !== "object") return null;
    const lyrics = String(p.lyrics || "").replace(/\r\n?/g, "\n"), s = Object.assign({}, DEFAULT_SETTINGS, p.settings), d = DEFAULT_SETTINGS;
    const old = Object.assign({}, p.settings), one = (l, v, dflt) => (l.some((x) => x[0] === v) ? v : dflt);
    const settings = {
      fontFamily: StyleKit.isFont(s.fontFamily) ? s.fontFamily : d.fontFamily,
      fontSize: num(+s.fontSize, 20, 200, d.fontSize), fontSizeTall: num(+s.fontSizeTall, 20, 200, d.fontSizeTall),
      margin: num(+(s.marginLeftPercent != null ? s.marginLeftPercent : s.margin), 0, 40, d.margin), marginTall: num(+s.marginTall, 0, 40, d.marginTall),
      textColor: hex(s.textColor, d.textColor),
      textAlign: ["left", "center", "right"].includes(s.textAlign) ? s.textAlign : d.textAlign,
      lineHeight: num(+s.lineHeight, 0.9, 2.6, d.lineHeight),
      bg: Back.clean(old.bg || outsideBack(old)),
      hlStyle: StyleKit.HL_STYLES.some((h) => h.id === s.hlStyle) ? s.hlStyle : d.hlStyle,
      anim: animOf(old), wipe: animOf(old) !== "none",
      animEase: one(Anims.EASES, s.animEase, d.animEase), wordFx: one(Anims.WORDS, s.wordFx, d.wordFx),
      wipeLen: num(+s.wipeLen, 0.05, 60, d.wipeLen),
      motion: one(Motion.MODES, ({ reveal: "lines", follow: "focus" })[s.motion] || s.motion, d.motion),
      ease: !!s.ease,
      slideLines: Math.round(num(+s.slideLines, 1, 12, d.slideLines)), slideTrans: one(Motion.TRANS, s.slideTrans, d.slideTrans),
      slideDur: num(+s.slideDur, 0.1, 2, d.slideDur), lineDim: num(+s.lineDim, 0, 90, d.lineDim),
    };
    Object.keys(RANGES).forEach((k) => (settings[k] = num(+s[k], RANGES[k][0], RANGES[k][1], d[k])));
    Object.keys(WORDS).forEach((k) => (settings[k] = WORDS[k].includes(s[k]) ? s[k] : d[k]));
    HEXES.forEach((k) => (settings[k] = hex(s[k], d[k])));
    const highlights = [];
    (Array.isArray(p.highlights) ? p.highlights : []).forEach((h) => {
      if (!h || typeof h !== "object") return;
      const a = Math.round(num(h.startIdx, 0, lyrics.length, -1)), b = Math.round(num(h.endIdx, 0, lyrics.length, -1));
      TextMap.segments(lyrics, a, b).forEach(([x, y]) => {
        const o = { id: uid(), type: h.type === "underline" ? "underline" : "highlight", startIdx: x, endIdx: y, color: hex(h.color, "#FF007F") };
        const own = h.was === undefined ? [h.startTime, h.animDuration] : h.was || []; // was: see outside
        const at = num(own[0], 0, 36000, null), len = num(own[1], 0.01, 600, null);
        if (at !== null) { o.startTime = at; if (len !== null) o.animDuration = len; }
        if (Anims.has(h.fx)) o.fx = h.fx; // an animation of its own
        highlights.push(o);
      });
    });
    // keyframes: { time, size, line | down }, see stage.js (y: from the first version, changed when the project is opened)
    const points = (Array.isArray(p.points) ? p.points : [])
      .filter((k) => k && isFinite(k.time) && (isFinite(k.line) || isFinite(k.down) || isFinite(k.y)))
      .map((k) => Object.assign({ time: Math.max(0, +k.time), size: num(+k.size, 0.3, 4, 1) }, isFinite(k.line) && k.line !== null ? { line: num(+k.line, 0, 1e5, 0) } : isFinite(k.down) && k.down !== null ? { down: num(+k.down, 0, 5, 0) } : { y: +k.y }))
      .sort((a, b) => a.time - b.time);
    // the times of slides and lines, and where slides start: kept at the first letter of a lyric line
    const starts = new Set([0]);
    for (let i = lyrics.indexOf("\n"); i >= 0; i = lyrics.indexOf("\n", i + 1)) starts.add(i + 1);
    const cuts = Array.isArray(p.cuts) ? p.cuts.filter((c) => starts.has(c)) : [], cues = [];
    (Array.isArray(p.cues) ? p.cues : []).forEach((c) => { if (c && starts.has(c.at) && num(c.time, 0, 36000, null) !== null && !cues.some((q) => q.at === c.at)) cues.push({ at: c.at, time: c.time, len: num(c.len, 0.01, 60, null) }); });
    // Before 2027 the time of a slide or line was when it had come in. Now it is when it starts to, like for a highlight, and `len`
    // is how long it takes. This moves the old ones, so the video stays the same.
    cues.sort((a, b) => a.time - b.time);
    const there = cues.map((c) => c.time), begin = num(p.trimStart, 0, 36000, 0);
    cues.forEach((c, i) => {
      if (c.len !== null) return;
      const top = !c.at || cuts.includes(c.at) || !lyrics.slice(lyrics.lastIndexOf("\n", c.at - 2) + 1, c.at).trim(); // the first line of a slide took longer than the others
      const len = Math.max(0.05, Math.min(settings.motion === "lines" && !top ? 0.35 : settings.slideDur, i ? there[i] - there[i - 1] : 9));
      c.len = Math.round(len * 1000) / 1000;
      if (c.time > begin) c.time = Math.round(Math.max(0, c.time - len) * 1000) / 1000;
    });
    const now = new Date().toISOString();
    return {
      id: typeof p.id === "string" && /^[\w-]{3,60}$/.test(p.id) ? p.id : uid(),
      title: String(p.title || "Untitled").slice(0, 120),
      format: p.format === "tall" ? "tall" : "wide",
      mark: p.mark !== false, // the ihh_highlighted mark in the video
      allStart: p.allStart === true, // every highlight is there from the first picture on. Their own times are kept for later
      lyrics, settings, highlights, points, cues, cuts: cuts.length ? cuts : null,
      trimStart: num(p.trimStart, 0, 36000, 0),
      trimEnd: num(p.trimEnd, 0, 36000, 0),
      videoLen: num(p.videoLen, 1, 3600, null), // the length that was chosen while there is no song, else null
      createdAt: p.createdAt || now,
      updatedAt: p.updatedAt || now,
    };
  }

  // the background of a project that was made in the creator's own editor
  function outsideBack(s) {
    if (/^#/.test(s.bgColor)) return { color: s.bgColor };
    if (s.bgColor === "genius-gradient") return { type: "gradient", stops: [["#333639", 0], ["#a8abaf", 20], ["#e8eaed", 50], ["#a8abaf", 80], ["#333639", 100]].map(([c, p]) => ({ c, p })) };
    return s.bgColor === "image" ? { type: "photo", blur: s.bgImageEffect && s.bgImageEffect !== "plain" ? s.bgBlur : 0 } : null;
  }

  // ---- songs: the file itself, kept inside the browser so it is there next time ----
  function openDB() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error("no database"));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(SONGS);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function run(mode, fn) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(SONGS, mode), q = fn(tx.objectStore(SONGS));
      tx.oncomplete = () => { db.close(); res(q.result); };
      tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
    });
  }
  async function keepSong(id, file) {
    const buf = await file.arrayBuffer();
    await run("readwrite", (s) => s.put({ name: file.name || "song", type: file.type || "", buf }, id));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // only a wish. Not waited for: Firefox asks the visitor first
  }
  async function song(id) {
    const r = await run("readonly", (s) => s.get(id));
    return r && r.buf ? new File([r.buf], r.name || "song", { type: r.type || "" }) : null;
  }

  // the background photo, made smaller first: it never has to be larger than the video
  const PHOTO = ".photo";
  async function keepPhoto(id, file) {
    const img = await picture(file), k = Math.min(1, 2200 / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const small = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88)), buf = await small.arrayBuffer();
    await run("readwrite", (s) => s.put({ name: "photo.jpg", type: "image/jpeg", buf }, id + PHOTO));
    return small;
  }
  const photo = (id) => song(id + PHOTO);
  function picture(blob) {
    return new Promise((res, rej) => {
      const i = new Image(), u = URL.createObjectURL(blob);
      i.onload = () => { URL.revokeObjectURL(u); res(i); };
      i.onerror = () => { URL.revokeObjectURL(u); rej(new Error("not a picture")); };
      i.src = u;
    });
  }

  // ---- the visitor's own fonts, for all projects ----
  const FONT = "font.";
  const isFontFile = (buf) => ["\u0000\u0001\u0000\u0000", "OTTO", "true", "wOFF", "wOF2"].includes(String.fromCharCode(...new Uint8Array(buf, 0, Math.min(4, buf.byteLength))));
  function sum(buf) { // a short name made from everything in the file
    const d = new Uint8Array(buf);
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < d.length; i++) { a = Math.imul(a ^ d[i], 2654435761); b = Math.imul(b ^ d[i], 1597334677); }
    return "f" + (a >>> 0).toString(36) + (b >>> 0).toString(36) + d.length.toString(36);
  }
  // -> { font, kept }. Throws "zip" or "not a font"; kept is false when there was no room to keep it.
  async function takeFont(name, buf) {
    const head = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(2, buf.byteLength)));
    if (!isFontFile(buf)) throw new Error(head === "PK" ? "zip" : "not a font");
    const id = sum(buf), label = (String(name || "").replace(/\.(ttf|otf|woff2?)$/i, "").replace(/\s*\(\d+\)$/, "").replace(/[-_]+/g, " ").trim() || "My font").slice(0, 40);
    const font = await StyleKit.addFont(id, label, buf.slice(0));
    try { await run("readwrite", (s) => s.put({ id, name: font.label, buf }, FONT + id)); return { font, kept: true }; } catch (e) { return { font, kept: false }; }
  }
  async function takeFontFile(file) {
    if (!isFontFile(await file.slice(0, 4).arrayBuffer()) && file.size > 3e7) throw new Error("not a font"); // a film picked by mistake is not read
    return takeFont(file.name, await file.arrayBuffer());
  }
  async function loadFonts() {
    const l = await run("readonly", (s) => s.getAll(IDBKeyRange.bound(FONT, FONT + "\uffff")));
    for (const f of l) { try { await StyleKit.addFont(f.id, f.name, f.buf.slice(0)); } catch (e) { console.warn("A font could not be loaded:", f.name, e); } }
  }
  // Projects that use it go back to the first font. -> how many there were
  const usesFont = (id) => all().filter((p) => StyleKit.ownId(p.settings.fontFamily) === id);
  async function removeFont(id) {
    const l = all();
    l.forEach((p) => { if (StyleKit.ownId(p.settings.fontFamily) === id) p.settings.fontFamily = DEFAULT_SETTINGS.fontFamily; });
    write(l);
    StyleKit.dropFont(id);
    await run("readwrite", (s) => s.delete(FONT + id));
  }

  // ---- project files ----
  // The file is written the way the creator's own editor keeps its backups ("rsBackup"), so a shared project opens there
  // with its song, its highlights and their times.
  const PROJ = "genius_rhymes_projects", SONG_DB = "rhyme-studio-songs", FONT_DB = "rhyme-studio";
  const base64 = (blob) => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(",")[1] || ""); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });
  const unbase64 = (t) => { const s = atob(t), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
  const safeName = (t) => String(t || "project").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "project";

  const dataUrl = (type, data) => "data:" + type + ";base64," + data;
  async function outside(p, credit) {
    const s = p.settings, wide = Object.assign({}, p, { format: "wide" }), L = Stage.measure(wide), shift = Stage.outsideShift(L);
    const free = Stage.still(p), line = (at) => L.lines.find((l) => l.start === at), pic = s.bg.type === "photo" ? await photo(p.id).catch(() => null) : null;
    let bgColor = s.bg.color, bgImage = "";
    if (!Back.plain(s.bg)) { // the other editor does not know these: it gets the finished picture
      const c = document.createElement("canvas");
      c.width = 1280; c.height = 720;
      if (pic && !Back.hasPhoto(p.id)) Back.setPhoto(p.id, await picture(pic));
      Back.draw(c.getContext("2d"), 1280, 720, s.bg, p.id, 0);
      bgColor = "image"; bgImage = c.toDataURL("image/jpeg", 0.9);
    }
    return {
      id: p.id, title: p.title, lyrics: p.lyrics, format: p.format, mark: p.mark, madeWith: BRAND.name, credit: credit || "",
      settings: Object.assign({}, s, {
        hlStyle: ["marker", "glass", "doodle"].includes(s.hlStyle) ? s.hlStyle : "solid", bgColor, bgImage, bgImageEffect: "plain", marginLeftPercent: s.margin, marginRightPercent: s.margin, textStyle: "flat",
        hlAnim: s.wipe ? "wipe" : "none", hlAnimBy: "length", hlAnimLen: s.wipeLen, hlSmooth: false, motion: ({ lines: "reveal", focus: "follow" })[s.motion] || s.motion, lineDim: s.motion === "slides" ? 0 : s.lineDim,
      }),
      allStart: !!p.allStart,
      // Highlights that need no time are written with 0 seconds, so they are there in the other editor too. was: their own time
      highlights: p.highlights.map((h) => Object.assign({}, h, { anim: (h.fx || s.anim) !== "none" ? "wipe" : "none", timestamp: h.startTime || 0 }, Stage.timed(h) ? { animDuration: Stage.long(h) } : null, free ? { anim: "none", timestamp: 0, startTime: 0, animDuration: 0.01, was: Stage.timed(h) ? [h.startTime, Stage.long(h)] : null } : null)),
      keyframes: (p.points.some((k) => k.time <= p.trimStart + Stage.NEAR) ? [] : [{ time: p.trimStart, down: 0 }]).concat(p.points).map((k, i) => ({ id: "kf_" + i, time: k.time, scrollY: (Stage.yOf(k, L) + shift) })),
      slides: p.cuts ? { cuts: p.cuts.map(line).filter(Boolean).map((l) => ({ i: l.n, text: l.text })) } : null,
      wordTimings: (s.motion === "scroll" ? [] : p.cues).reduce((o, c) => Object.assign(o, { [c.at]: c.time + (c.len || 0) }), {}), // there it is when it has come in
      own: s, points: p.points, cues: p.cues, cuts: p.cuts, photo: pic ? dataUrl("image/jpeg", await base64(pic)) : "",
      trimStart: p.trimStart, trimEnd: p.trimEnd, videoLen: p.videoLen, createdAt: p.createdAt, updatedAt: p.updatedAt,
    };
  }
  // ext: "json", or "txt" for the share menu of a phone (browsers refuse to share .json files; the content is the same)
  async function toFile(p, o) {
    const parts = ['{"rsBackup":1,"madeWith":' + JSON.stringify(BRAND.name) + ',"made":' + JSON.stringify(new Date().toISOString()) +
      ',"keys":{"' + PROJ + '":' + JSON.stringify(JSON.stringify([await outside(p, o.credit)])) + '},"dbs":['];
    const id = StyleKit.ownId(p.settings.fontFamily), font = id && (await run("readonly", (s) => s.get(FONT + id)).catch(() => null));
    if (font) { // the lyric font travels along
      parts.push('{"name":"' + FONT_DB + '","store":"fonts","rows":[[' + JSON.stringify(id) + ',{"id":' + JSON.stringify(id) + ',"name":' + JSON.stringify(font.name) + ',"buffer":{"$buf":"');
      parts.push(await base64(new Blob([font.buf])));
      parts.push('"}}]]}' + (o.song ? "," : ""));
    }
    if (o.song) {
      parts.push('{"name":"' + SONG_DB + '","store":"songs","rows":[[' + JSON.stringify(p.id) + ',{"name":' + JSON.stringify(o.song.name) + ',"type":' + JSON.stringify(o.song.type) + ',"buf":{"$buf":"');
      parts.push(await base64(o.song));
      parts.push('"}}]]}');
    }
    parts.push("]}");
    const ext = o.ext || "json";
    return new File(parts, safeName(p.title) + " - " + BRAND.name + "." + ext, { type: ext === "txt" ? "text/plain" : "application/json" });
  }
  // -> how many projects came in. Throws when it is not a project file.
  async function fromFile(file) {
    const o = JSON.parse(await file.text());
    const songs = {}, fonts = {};
    let list = [];
    if (o && o.rsBackup === 1 && o.keys) {
      list = JSON.parse(o.keys[PROJ] || "[]");
      (Array.isArray(o.dbs) ? o.dbs : []).forEach((d) => { const to = d && { songs, fonts }[d.store]; if (to) (d.rows || []).forEach((r) => { to[r[0]] = r[1]; }); });
    } else if (o && typeof o.lyrics === "string") list = [o];
    if (!Array.isArray(list) || !list.length) throw new Error("no project inside");
    let n = 0, noSong = false;
    for (const raw of list) {
      const p = clean(Object.assign({}, raw, { id: null, createdAt: null }, raw && raw.own ? { settings: raw.own } : null));
      if (!p) continue;
      const id = StyleKit.ownId(p.settings.fontFamily), font = id && fonts[id];
      if (id) { // its own font: from the file, or it is here already
        let f = StyleKit.fonts().find((x) => x.id === id);
        try { if (font) f = (await takeFont(font.name, unbase64(font.buffer.$buf))).font; } catch (e) { console.warn("The font was left out:", e); }
        p.settings.fontFamily = f ? f.value : DEFAULT_SETTINGS.fontFamily;
      }
      if (!Array.isArray(raw.points) && Array.isArray(raw.keyframes)) { // made in the other editor: its places count from the middle
        const L = Stage.measure(p), shift = Stage.outsideShift(L);
        p.points = raw.keyframes.filter((k) => k && isFinite(k.time) && isFinite(k.scrollY)).map((k) => Object.assign({ time: Math.max(0, +k.time), size: 1 }, Stage.placeOf(k.scrollY - shift, L))).sort((a, b) => a.time - b.time);
      }
      const pic = /^data:image\/(jpeg|png|webp);base64,/.exec(raw.photo || (raw.settings && (!raw.settings.bg || raw.settings.bg.type === "photo") && raw.settings.bgImage) || "");
      if (!put(p)) throw new Error("full");
      n++;
      const s = songs[raw.id];
      if (pic) {
        try { await keepPhoto(p.id, new Blob([unbase64(pic.input.slice(pic[0].length))], { type: "image/" + pic[1] })); } catch (e) { console.warn("The background photo was left out:", e); }
      }
      if (s && s.buf && typeof s.buf.$buf === "string") {
        try { await keepSong(p.id, new File([unbase64(s.buf.$buf)], String(s.name || "song"), { type: String(s.type || "") })); } catch (e) { noSong = true; }
      }
    }
    if (!n) throw new Error("no project inside");
    return { count: n, noSong };
  }
  function download(blob, name) {
    const a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }

  return { all, get, put, create, clean, copy, remove, song, keepSong, photo, keepPhoto, picture, takeFontFile, loadFonts, usesFont, removeFont, toFile, fromFile, download, safeName, uid };
})();
