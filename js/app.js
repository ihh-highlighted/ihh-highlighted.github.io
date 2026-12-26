// app.js - the main screen and the editor.
// Every time is set by hand: a highlight without a start time is not in the video, and a wipe takes as long as the length
// says (half a second to begin with). Nothing is guessed.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id), qa = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = Popups.esc, toast = Popups.toast;
  const cv = $("cv"), ctx = cv.getContext("2d"), lyrics = $("lyrics");

  const COLORS = [
    ["#FF66B2", "Light pink"], ["#FF007F", "Hot pink"], ["#99004C", "Dark pink"], ["#FFFF80", "Light yellow"], ["#FFFF00", "Yellow"], ["#999900", "Dark yellow"],
    ["#80F8FF", "Light cyan"], ["#00F0FF", "Cyan"], ["#008899", "Dark cyan"], ["#80FFB2", "Light green"], ["#00FF66", "Green"], ["#00993D", "Dark green"],
    ["#FFB380", "Light orange"], ["#FF6600", "Orange"], ["#993D00", "Dark orange"], ["#FFFFFF", "White"], ["#A0A0A0", "Light gray"], ["#505050", "Dark gray"],
    ["#E60000", "Red"], ["#9D4EDD", "Purple"], ["#2962FF", "Blue"], ["#8B5A2B", "Brown"], ["#000000", "Black"],
  ];
  const swatches = (l, own) => l.map(([c, n]) => `<button type="button" data-c="${c}" style="--c:${c}" title="${n}" aria-label="${n}"></button>`).join("") + `<label class="own" title="Your own color" style="--c:#ff007f"><input type="color" id="${own}" value="#ff007f" aria-label="Your own color"></label>`;

  const fontsHere = Store.loadFonts().then(() => fontsUI(), (e) => console.warn("The own fonts could not be read:", e));
  let P = null; // the open project
  let tab = "lyrics", tool = "highlight", color = "#FF007F";
  let sel = null; // the highlight that is open in Timing
  let shift = 0, size = null; // moved and zoomed by hand, and not saved as a keyframe yet
  let page = null; // slides and lines: the one that is looked at, whatever the time
  let drag = null, spots = [], trial = null; // trial: a word that shows the color while it is being chosen
  let undo = [], redo = [], kfUndo = [], kfRedo = [], before = []; // before: backgrounds to go back to
  const loose = () => { shift = 0; size = null; page = null; }; // back to what the video shows at this time

  // ================= times =================
  // Shown from the start of the video part, kept as song time
  const clockText = (r, places) => {
    const c = Math.round(Math.max(0, r) * 100) / 100, m = Math.floor(c / 60);
    return m + ":" + (places === 0 ? String(Math.floor(c - m * 60)).padStart(2, "0") : (c - m * 60).toFixed(2).padStart(5, "0"));
  };
  const fmt = (t, places) => clockText(t - Player.from, places);
  const parse = (txt) => {
    const t = String(txt).trim().replace(",", ".");
    if (!/^(\d+:)?\d*\.?\d+$/.test(t)) return NaN;
    const [a, b] = t.includes(":") ? t.split(":") : [0, t];
    return +a * 60 + parseFloat(b) + Player.from;
  };
  const round = (t) => Math.round(t * 1000) / 1000;

  // ================= saving =================
  let saveT = 0, dirty = false;
  function save() {
    dirty = true;
    $("saved").textContent = "Saving";
    clearTimeout(saveT);
    saveT = setTimeout(flush, 350);
  }
  function flush() {
    clearTimeout(saveT);
    if (!P || !dirty) return;
    dirty = false;
    const ok = Store.put(P);
    $("saved").textContent = ok ? "Saved" : "Not saved";
    if (!ok) { dirty = true; toast("The storage of this browser is full. Delete an old project, then change something here to save again."); }
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    flush();
    if (Player.silent) Player.pause(); // nothing to hear, so it does not run on unseen
  });

  // ================= main screen =================
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (!isFinite(s)) return "";
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    const d = Math.floor(s / 86400);
    return d === 1 ? "yesterday" : d < 30 ? d + " days ago" : new Date(iso).toLocaleDateString();
  };
  function list() {
    const all = Store.all(), box = $("projects");
    $("mine").hidden = !all.length;
    box.innerHTML = all.map((p) => {
      const n = p.highlights.length, t = p.highlights.filter(Stage.timed).length;
      return `<article class="proj" data-id="${esc(p.id)}">
        <div class="proj-text"><h3>${esc(p.title)}</h3><p><span>${p.format === "tall" ? "9:16" : "16:9"}</span><span>${n ? t + " of " + n + " timed" : "No highlights yet"}</span><span>${ago(p.updatedAt)}</span></p></div>
        <div class="proj-act"><button type="button" class="btn main" data-open>Open</button><button type="button" class="btn icon" data-more aria-label="More for ${esc(p.title)}">${ICON.more}</button></div>
      </article>`;
    }).join("");
  }
  $("projects").addEventListener("click", async (e) => {
    const card = e.target.closest(".proj");
    if (!card) return;
    const p = Store.get(card.dataset.id);
    if (!p) return list();
    if (!e.target.closest("[data-more]")) return openProject(p);
    const d = Popups.open(`<h2 class="cut">${esc(p.title)}</h2><div class="menu">
      <button type="button" data-a="share">${ICON.send}Share with ihh_highlighted</button>
      <button type="button" data-a="file">${ICON.file}Save project file</button>
      <button type="button" data-a="name">${ICON.style}Rename</button>
      <button type="button" data-a="copy">${ICON.plus}Make a copy</button>
      <button type="button" data-a="del" class="danger">${ICON.trash}Delete</button></div>
      <div class="acts"><button type="button" class="btn" data-close>Close</button></div>`);
    d.querySelector(".menu").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-a]");
      if (!b) return;
      const a = b.dataset.a;
      if (a === "share") return Popups.share(p);
      if (a === "file") {
        b.disabled = true;
        let song = null;
        try { song = await Store.song(p.id); } catch (err) { /* without its song */ }
        const f = await Store.toFile(p, { song });
        Store.download(f, f.name);
        Popups.close();
        toast("Project file saved");
      } else if (a === "name") {
        const t = await Popups.name("Rename project", p.title, "Rename");
        if (t) { p.title = t; Store.put(p); list(); }
      } else if (a === "copy") {
        Popups.close();
        if (!(await Store.copy(p.id))) toast("No room for a copy. Delete an old project first.");
        list();
      } else if (a === "del" && (await Popups.ask("Delete this project?", p.title + " and its song are removed from this device. This cannot be undone.", "Delete", true))) {
        Store.remove(p.id);
        list();
      }
    });
  });
  $("new").addEventListener("click", async () => {
    const o = await Popups.create();
    if (!o) return;
    const p = Store.create(o.title, o.format);
    if (p) openProject(p); else toast("The storage of this browser is full. Delete an old project first.");
  });
  $("open-file").addEventListener("click", () => $("file-in").click());
  $("file-in").addEventListener("change", async () => {
    const f = $("file-in").files[0];
    $("file-in").value = "";
    if (!f) return;
    try {
      await fontsHere;
      const r = await Store.fromFile(f);
      fontsUI(); // a shared project can bring its font
      toast((r.count === 1 ? "Project opened" : r.count + " projects opened") + (r.noSong ? ", but the song did not fit. Add it again." : ""));
    } catch (e) {
      console.error(e);
      toast(e && e.message === "full" ? "The storage of this browser is full. Delete an old project first." : "That is not a project file.");
    }
    list();
  });

  // ================= opening and closing a project =================
  function openProject(p) {
    P = p; undo = []; redo = []; kfUndo = []; kfRedo = []; before = []; sel = null; drag = null; dirty = false;
    loose();
    $("title").value = p.title;
    lyrics.value = p.lyrics;
    $("saved").textContent = "Saved";
    $("home").hidden = true;
    $("editor").hidden = false;
    window.scrollTo(0, 0);
    Back.setPhoto(p.id, null);
    format();
    fillStyle();
    fontsHere.then(() => StyleKit.ensureFont(p.settings)).then(() => {
      if (P !== p) return;
      // keyframes of the first version were kept in pixels of a wide picture
      if (p.points.some((k) => k.y !== undefined)) {
        const L = Stage.measure(Object.assign({}, p, { format: "wide" }));
        p.points = p.points.map((k) => (k.y === undefined ? k : Object.assign({ time: k.time, size: k.size }, Stage.placeOf(k.y, L))));
        save();
      }
      redraw();
    });
    Player.unload();
    setTab("lyrics");
    try { history.pushState({ ed: 1 }, ""); } catch (e) { /* the back key then leaves the app */ }
    $("nosong").textContent = "Opening the project";
    Store.song(p.id).catch((e) => console.warn("The song could not be read:", e)).then((f) => { if (P === p && !Player.ready) return f ? loadSong(f, false) : goSilent(); });
    if (p.settings.bg.type === "photo") Store.photo(p.id).then((f) => f && showPhoto(p, f)).catch((e) => console.warn("The photo could not be read:", e));
  }
  function closeProject() {
    ColorPick.close();
    flush();
    Player.unload();
    Back.setPhoto(null, null);
    P = null;
    typing(false);
    $("editor").hidden = true;
    $("home").hidden = false;
    list();
  }
  $("back").addEventListener("click", () => { if (history.state && history.state.ed) history.back(); else closeProject(); });
  window.addEventListener("popstate", () => {
    Popups.close();
    if (P && !Exporter.busy) closeProject();
    else if (P) history.pushState({ ed: 1 }, ""); // a video is being made: stay here
  });
  $("title").addEventListener("input", () => { P.title = $("title").value.trim() || "Untitled"; save(); });
  $("title").addEventListener("keydown", (e) => { if (e.key === "Enter") $("title").blur(); });
  ["share", "share2"].forEach((id) => $(id).addEventListener("click", () => { flush(); Player.pause(); Popups.share(P); }));

  // ---- 16:9 or 9:16. The slides, highlights, times and keyframes belong to both; text size and side space to each one. ----
  function format() {
    const tall = P.format === "tall", full = isFull(), a = full ? 1600 : 960, b = full ? 900 : 540;
    $("work").dataset.format = P.format;
    cv.width = tall ? b : a; cv.height = tall ? a : b;
    const m = $("mk-cv");
    m.width = tall ? 270 : 480; m.height = tall ? 480 : 270;
    qa("#shape [data-v]").forEach((x) => { const on = x.dataset.v === P.format; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
  }
  $("shape").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b || b.dataset.v === P.format) return;
    P.format = b.dataset.v;
    loose();
    format();
    fillStyle();
    save();
    if (tab === "export") exportUI();
    redraw();
  });

  // ================= song and player =================
  async function loadSong(file, fresh) {
    const mine = P;
    $("nosong").textContent = "Opening the song";
    try {
      const ok = await Player.load(file, fresh ? 0 : P.trimStart, fresh ? 0 : P.trimEnd);
      if (!ok || P !== mine) return;
      if (fresh) {
        P.trimStart = Player.from; P.trimEnd = Player.to; P.videoLen = null;
        save();
        toast("Song added");
        Store.keepSong(P.id, file).catch(() => toast("There was no room to keep the song. You will have to add it again next time."));
      }
      loose();
    } catch (e) {
      console.warn(e);
      if (P !== mine) return;
      toast("This browser could not open that file as a song. Try an MP3, M4A or WAV file.");
      const old = fresh && (await Store.song(mine.id).catch(() => null)); // the song from before is still there
      if (P !== mine) return;
      if (old) await loadSong(old, false); else goSilent();
    } finally {
      if (P) redraw();
    }
  }
  // No song: the video gets a length of its own, and everything else works as usual. A project whose song is missing here
  // (videoLen is null, but a part was chosen) keeps that part, so its times still fit.
  const lastTime = (p) => Math.max(0, ...p.highlights.filter(Stage.timed).map((h) => h.startTime + (p.settings.wipe ? Stage.long(h) : 0)), ...p.points.map((k) => k.time), ...p.cues.map((c) => c.time));
  function goSilent() {
    if (P.videoLen || P.trimEnd <= P.trimStart) {
      P.videoLen = P.videoLen || Math.min(3600, Math.max(30, Math.ceil(lastTime(P) - P.trimStart) + 2));
      P.trimEnd = P.trimStart + P.videoLen;
    }
    Player.silence(P.trimStart, P.trimEnd);
    redraw();
  }
  function setLength(v) {
    P.videoLen = Math.round(Math.min(3600, Math.max(1, v)) * 100) / 100;
    P.trimEnd = P.trimStart + P.videoLen;
    Player.silence(P.trimStart, P.trimEnd);
    loose();
    save();
    redraw();
  }
  $("t-length").addEventListener("input", () => setLength(+$("t-length").value));
  qa("[data-len]").forEach((b) => b.addEventListener("click", () => setLength(Player.length + +b.dataset.len)));
  $("in-length").addEventListener("change", () => {
    const v = parse($("in-length").value) - Player.from;
    if (v > 0) return setLength(v);
    toast("Write the length like 1:30");
    $("in-length").value = clockText(Player.length);
  });
  $("in-length").addEventListener("keydown", (e) => { if (e.key === "Enter") $("in-length").blur(); });
  // The normal picker only asks for audio, so the phone shows its music. Some file apps hide songs there: then all files.
  const pickSong = () => $("song-in").click();
  $("change-song").addEventListener("click", pickSong);
  document.addEventListener("click", (e) => { if (e.target.closest("[data-song]")) pickSong(); else if (e.target.closest("[data-any]")) $("song-any").click(); });
  ["song-in", "song-any"].forEach((id) => $(id).addEventListener("change", () => {
    const f = $(id).files[0];
    $(id).value = "";
    if (f && P) loadSong(f, true);
  }));

  function playerUI() {
    const on = Player.ready, silent = Player.silent;
    $("nosong").hidden = on;
    $("controls").hidden = !on;
    $("add-line").hidden = !silent || tab !== "lyrics";
    $("trim-body").hidden = !on || silent;
    $("trim-silent").hidden = !silent;
    $("change-song").setAttribute("aria-label", silent ? "Add a song" : "Change the song");
    $("play").innerHTML = Player.playing ? ICON.pause : ICON.play;
    $("play").setAttribute("aria-label", Player.playing ? "Pause" : "Play");
    if (on) $("len").textContent = fmt(Player.to, 0);
    if (silent) {
      const n = Player.length;
      $("t-length").max = Math.max(300, Math.ceil(n)); $("t-length").value = n;
      $("v-length").textContent = clockText(n, n % 1 ? 2 : 0);
      if (document.activeElement !== $("in-length")) $("in-length").value = clockText(n, n % 1 ? 2 : 0);
    } else if (on) {
      $("song-name").textContent = Player.file.name;
      [["t-from", Player.from], ["t-to", Player.to]].forEach(([id, v]) => { $(id).max = Player.duration; $(id).value = v; });
      $("v-from").textContent = clockText(Player.from);
      $("v-to").textContent = clockText(Player.to);
    }
    clock();
    ranges();
  }
  let scrubbing = false;
  function clock() {
    const t = Player.time, txt = fmt(t);
    $("now").textContent = txt;
    if (!scrubbing) $("scrub").value = Player.length ? ((t - Player.from) / Player.length) * 1000 : 0;
    $("scrub").style.setProperty("--p", +$("scrub").value / 10 + "%");
    qa('[data-pane="timing"] .nowt').forEach((b) => (b.textContent = txt));
    if (tab === "trim") qa('[data-pane="trim"] .nowt').forEach((b) => (b.textContent = clockText(t)));
    deckUI();
  }
  $("scrub").addEventListener("input", () => { scrubbing = true; loose(); Player.seek(Player.from + (+$("scrub").value / 1000) * Player.length); });
  $("scrub").addEventListener("change", () => { scrubbing = false; clock(); });
  $("play").addEventListener("click", () => { loose(); Player.toggle(); });
  qa("[data-skip]").forEach((b) => b.addEventListener("click", () => { loose(); Player.seek(Player.time + +b.dataset.skip); }));
  function trimTo(a, b, first) {
    if (b - a < 0.5) { if (first) a = b - 0.5; else b = a + 0.5; }
    Player.trim(a, b);
    P.trimStart = Player.from; P.trimEnd = Player.to;
    save();
    redraw();
  }
  $("t-from").addEventListener("input", () => trimTo(+$("t-from").value, +$("t-to").value, true));
  $("t-to").addEventListener("input", () => trimTo(+$("t-from").value, +$("t-to").value, false));
  $("from-now").addEventListener("click", () => trimTo(Player.time, Player.to, true));
  $("to-now").addEventListener("click", () => trimTo(Player.from, Player.time, false));

  // while it plays, the picture is drawn 30 times a second (every time in full screen)
  let raf = 0, last = 0;
  function loop(ts) {
    raf = Player.playing ? requestAnimationFrame(loop) : 0;
    if (!isFull() && ts - last < 31) return;
    last = ts;
    clock();
    paint();
  }
  Player.watch(() => {
    if (!P) return;
    playerUI();
    if (tab === "export") exportUI();
    if (tab === "timing" && $("t-body").hidden === Player.ready) timingUI();
    paint();
    if (Player.playing && !raf) raf = requestAnimationFrame(loop);
  });

  // ================= drawing the preview =================
  const layout = () => Stage.layout(ctx, cv.width, cv.height, P);
  const plan = () => (P.settings.motion === "scroll" || !P.lyrics.trim() ? null : Motion.plan(P, layout()));
  function show() {
    if (Player.playing || tab === "export") return "video";
    return tab === "timing" ? "ghost" : "all";
  }
  let asked = false;
  function paint() { // several changes at once are drawn once
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      if (!P) return;
      const n = page !== null && plan() ? Math.min(page, plan().units.length - 1) : null;
      spots = Stage.draw(ctx, cv.width, cv.height, { p: P, t: Player.time, shift, size, page: n, show: show(), real: tab === "style", selected: tab === "timing" && !Player.playing ? sel : null, drag: drag || (trial && tab === "highlight" ? { ranges: [[trial.startIdx, trial.endIdx]], color, type: kind() } : null) });
      if (!P.lyrics.trim()) {
        ctx.fillStyle = P.settings.textColor;
        ctx.textAlign = "center";
        ctx.font = "bold 32px jost, sans-serif";
        ctx.globalAlpha = 0.6;
        ctx.fillText("Your lyrics show up here", cv.width / 2, cv.height / 2 + 10);
        ctx.globalAlpha = 1;
      }
    });
  }
  function redraw() { // after anything that can change the lines or the keyframes
    kfSig = "";
    playerUI();
    paint();
  }
  // A phone may throw away what is drawn on a canvas while the page is in the background. So everything is drawn again on
  // the way back: at once, and a few more times, because the graphics can take a moment to come back too.
  let woke = [];
  function wake(all) {
    if (document.hidden) return;
    woke.forEach(clearTimeout);
    const again = () => { Back.refresh(); if (P) paint(); };
    again();
    woke = [120, 500, 1500].map((ms) => setTimeout(again, ms));
    if (all) woke.push(setTimeout(() => { samples(); mineSig = null; seen = 0; if (P) fillStyle(); }, 520)); // the small pictures in Style
  }
  document.addEventListener("visibilitychange", () => wake(true));
  window.addEventListener("pageshow", (e) => { if (e.persisted) wake(true); });
  window.addEventListener("focus", () => wake(false));
  cv.addEventListener("contextrestored", () => wake(true));

  // ---- full screen: tap to play or pause ----
  const isFull = () => (document.fullscreenElement || document.webkitFullscreenElement) === $("stage");
  const leaveFull = () => (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  $("full").addEventListener("click", () => {
    const f = $("stage").requestFullscreen || $("stage").webkitRequestFullscreen;
    if (!f) { toast("This browser has no full screen."); return; }
    Promise.resolve(f.call($("stage"))).then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock(P.format === "tall" ? "portrait" : "landscape").catch(() => {}); }).catch(() => {});
  });
  $("unfull").addEventListener("click", (e) => { e.stopPropagation(); leaveFull(); });
  ["fullscreenchange", "webkitfullscreenchange"].forEach((n) => document.addEventListener(n, () => { $("unfull").hidden = !isFull(); if (P) { format(); redraw(); } }));

  // ================= keyframes, and the times of slides and lines =================
  const kfAt = (t) => P.points.findIndex((k) => Math.abs(k.time - t) < Stage.NEAR);
  function kfRemember() {
    kfUndo.push(JSON.stringify([P.points, P.cues]));
    if (kfUndo.length > 100) kfUndo.shift();
    kfRedo = [];
  }
  function kfChanged() { loose(); save(); if (tab === "export") exportUI(); redraw(); }
  function kfStep(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify([P.points, P.cues]));
    [P.points, P.cues] = JSON.parse(from.pop());
    kfChanged();
  }
  $("kf-undo").addEventListener("click", () => kfStep(kfUndo, kfRedo));
  $("kf-redo").addEventListener("click", () => kfStep(kfRedo, kfUndo));

  // The slide or line the button is about: the one that is on right now, or the next one while that has no time yet.
  function unitNow(M) {
    if (page !== null) return Math.min(page, M.units.length - 1);
    const t = Player.time, d = Motion.on(M, t), u = M.units[d], next = M.units[d + 1];
    if (!u) return 0;
    if (u.time !== null && Math.abs(u.time - t) < Stage.NEAR) return d;
    return next && next.time === null ? d + 1 : d;
  }
  const unitName = (i) => (P.settings.motion === "slides" ? "Slide " : "Line ") + (i + 1);

  let kfSig = "";
  function deckUI() {
    if (!Player.ready) return;
    const t = Player.time, M = plan(), scroll = P.settings.motion === "scroll", add = $("kf-add"), del = $("kf-del");
    let marks, here;
    $("kf-size").hidden = !scroll;
    $("kf-cue").hidden = scroll;
    $("kf-undo").disabled = !kfUndo.length;
    $("kf-redo").disabled = !kfRedo.length;
    if (scroll) {
      const i = kfAt(t), moved = Math.abs(shift) > 1 || size !== null, z = Math.round((size || Stage.viewAt(P, layout(), t).size) * 100);
      add.textContent = i < 0 ? "+ Add keyframe" : "Update keyframe";
      add.disabled = false;
      add.classList.toggle("main", moved);
      del.textContent = "Delete";
      del.hidden = i < 0;
      $("v-zoom").textContent = z + "%";
      if (document.activeElement !== $("zoom") || size === null) $("zoom").value = z;
      $("zoom").style.setProperty("--p", ((z - 40) / 260) * 100 + "%");
      $("kf-stat").textContent = moved ? "Not saved yet" : i < 0 ? "No keyframe" : "On a keyframe";
      marks = P.points.map((k) => k.time);
      here = i;
    } else {
      const n = M ? unitNow(M) : -1, u = M && M.units[n];
      add.textContent = u ? unitName(n) + " starts here" : "No lyrics yet";
      add.disabled = !u;
      add.classList.remove("main");
      del.textContent = "Clear time";
      del.hidden = !u || u.time === null;
      $("cue-text").textContent = u ? unitName(n) + ": " + u.text : "";
      $("cue-prev").disabled = !u || n < 1;
      $("cue-next").disabled = !u || n >= M.units.length - 1;
      $("kf-stat").textContent = !u ? "" : u.time !== null ? "Starts " + fmt(u.time) : n ? "No time yet" : "From the start";
      const l = M ? M.units.filter((x) => x.time !== null) : [];
      marks = l.map((x) => x.time);
      here = u ? l.indexOf(u) : -1;
    }
    // the bar is only rebuilt when something changed, so a tap on it is never lost while playing
    const sig = marks.join() + "|" + here + "|" + Player.from + "|" + Player.to;
    if (sig === kfSig) return;
    kfSig = sig;
    $("kfbar").innerHTML = marks.map((x, j) => (x < Player.from - 0.01 || x > Player.to + 0.01 ? "" : `<button type="button" class="${j === here ? "on" : ""}" data-t="${x}" style="left:${((x - Player.from) / Player.length) * 100}%" aria-label="Go to ${fmt(x)}"></button>`)).join("");
  }
  $("kfbar").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { Player.pause(); loose(); Player.seek(+b.dataset.t); } });
  $("kf-add").addEventListener("click", () => {
    const t = Player.time, M = plan();
    if (P.settings.motion !== "scroll") {
      if (!M) return;
      const n = unitNow(M), u = M.units[n], same = M.units.find((x) => x !== u && x.time !== null && Math.abs(x.time - t) < 0.05);
      if (same) { toast(unitName(same.i) + " already starts here. Move the song on a little first."); return; }
      kfRemember();
      P.cues = P.cues.filter((c) => c.at !== u.at).concat({ at: u.at, time: round(t) }).sort((a, b) => a.time - b.time);
      return kfChanged();
    }
    const L = layout(), v = Stage.viewAt(P, L, t), k = Object.assign({ time: round(t), size: Math.round((size || v.size) * 1000) / 1000 }, Stage.placeOf(v.y + shift * L.k, L)), i = kfAt(t);
    kfRemember();
    if (i >= 0) { k.time = P.points[i].time; P.points[i] = k; } else P.points.push(k);
    P.points.sort((a, b) => a.time - b.time);
    kfChanged();
  });
  $("kf-del").addEventListener("click", () => {
    const M = plan();
    if (P.settings.motion !== "scroll") {
      if (!M) return;
      const n = unitNow(M), u = M.units[n];
      kfRemember();
      P.cues = P.cues.filter((c) => c.at !== u.at);
      kfChanged();
      page = n;
      return redraw();
    }
    const i = kfAt(Player.time);
    if (i < 0) return;
    kfRemember();
    P.points.splice(i, 1);
    kfChanged();
  });
  $("zoom").addEventListener("input", () => { Player.pause(); size = +$("zoom").value / 100; deckUI(); paint(); });
  function goUnit(d) {
    const M = plan();
    if (!M) return;
    const n = Math.max(0, Math.min(M.units.length - 1, unitNow(M) + d)), u = M.units[n];
    Player.pause();
    loose();
    if (u.time !== null && Player.ready && u.time >= Player.from && u.time <= Player.to) Player.seek(u.time);
    else page = n;
    redraw();
  }
  $("cue-prev").addEventListener("click", () => goUnit(-1));
  $("cue-next").addEventListener("click", () => goUnit(1));

  // ================= highlights =================
  function remember() {
    undo.push(JSON.stringify(P.highlights));
    if (undo.length > 100) undo.shift();
    redo = [];
  }
  function changed() { // after any change of the highlights
    trial = null;
    usedUI();
    if (sel && !P.highlights.some((h) => h.id === sel)) sel = null;
    save();
    if (tab === "timing") timingUI();
    undoUI();
    paint();
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(P.highlights));
    P.highlights = JSON.parse(from.pop());
    changed();
  }
  qa("[data-do]").forEach((b) => b.addEventListener("click", () => (b.dataset.do === "undo" ? step(undo, redo) : step(redo, undo))));
  function undoUI() { qa("[data-do]").forEach((b) => (b.disabled = !(b.dataset.do === "undo" ? undo : redo).length)); $("clear-all").disabled = !P.highlights.length; }
  $("clear-all").addEventListener("click", async () => {
    if (!(await Popups.ask("Clear all highlights?", "All highlights and their times are removed. Undo brings them back.", "Clear all", true)) || !P) return;
    remember();
    P.highlights = [];
    changed();
  });

  const kind = () => (tool === "underline" ? "underline" : "highlight");
  const hits = (h, a, b, type) => h.type === type && h.startIdx < b && h.endIdx > a;
  // the parts of a word without a mark of this kind
  function free(w, type) {
    const out = [];
    let at = w.startIdx;
    P.highlights.filter((h) => hits(h, w.startIdx, w.endIdx, type)).sort((x, y) => x.startIdx - y.startIdx).forEach((h) => {
      if (h.startIdx > at) out.push([at, h.startIdx]);
      at = Math.max(at, h.endIdx);
    });
    if (at < w.endIdx) out.push([at, w.endIdx]);
    return out;
  }
  // New marks. What was there under them makes room, so two marks of a kind never lie on top of each other.
  function add(ranges, type) {
    remember();
    ranges.forEach(([a, b]) => {
      const out = [];
      P.highlights.forEach((h) => {
        if (!hits(h, a, b, type)) return out.push(h);
        if (h.startIdx < a) out.push(Object.assign({}, h, { endIdx: a }));
        if (h.endIdx > b) out.push(Object.assign({}, h, { id: h.startIdx < a ? Store.uid() : h.id, startIdx: b }));
      });
      out.push({ id: Store.uid(), type, startIdx: a, endIdx: b, color });
      P.highlights = out;
    });
    changed();
  }

  function setTool(t) {
    tool = t;
    qa("#tools [data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === t));
    $("colors").classList.toggle("off", t === "clear");
    toolHint();
  }
  function toolHint() {
    const verb = { highlight: "<b>Tap a word</b> to highlight it, or <b>drag over a part of it</b>.", underline: "<b>Tap a word</b> to underline it, or <b>drag over a part of it</b>.", clear: "<b>Tap a highlight</b> to remove it, or wipe over several." }[tool];
    $("tool-hint").innerHTML = verb + (P && P.settings.motion !== "scroll" ? " Swipe next to the words for the next " + (P.settings.motion === "slides" ? "slide." : "line.") : " Drag next to the words to scroll, pinch to zoom.");
  }
  qa("#tools [data-v]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.v)));
  $("colors").innerHTML = swatches(COLORS, "own");
  // which circle is on: one of the ready ones, or your own
  function circles(id, c) {
    let own = true;
    qa("#" + id + " [data-c]").forEach((b) => { const on = b.dataset.c.toLowerCase() === c.toLowerCase(); b.classList.toggle("on", on); if (on) own = false; });
    const l = $(id).querySelector(".own");
    l.classList.toggle("on", own);
    l.style.setProperty("--c", c);
    l.firstElementChild.value = c;
  }
  function setColor(c) {
    color = c;
    circles("colors", c);
    qa("#used [data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c === c.toLowerCase()));
    if (tool === "clear") setTool("highlight");
  }
  $("colors").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) setColor(b.dataset.c); });
  $("own").addEventListener("input", (e) => { setColor(e.target.value); tryOn(); });

  // ---- colors that are in the video already ----
  const marked = () => [...new Set(order().map((h) => h.color.toLowerCase()))];
  function usedUI() {
    const l = marked();
    $("used").innerHTML = l.map((c) => `<button type="button" data-c="${c}" style="--c:${c}" class="${c === color.toLowerCase() ? "on" : ""}" aria-label="Used in this video: ${c}"></button>`).join("");
  }
  $("used").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) setColor(b.dataset.c); });
  $("drop").addEventListener("click", () => { Player.pause(); ColorPick.fromVideo((c) => { if (c && P) setColor(c); }); });
  // While your own color is chosen, a word without a highlight shows it, next to the others. It is not a highlight yet.
  function tryOn() {
    if (tab !== "highlight" || !P) return;
    if (!trial) {
      let far = Infinity;
      spots.forEach((o) => o.rows.forEach((l) => {
        const y = l.mid * o.z + o.y;
        if (y < 0 || y > cv.height) return;
        l.words.forEach((w, i) => {
          const d = Math.abs(y - cv.height / 2) + i * 0.01;
          if (d < far && w.text.replace(/[^\p{L}\p{N}]/gu, "").length > 2 && !P.highlights.some((h) => h.startIdx < w.endIdx && h.endIdx > w.startIdx)) { far = d; trial = w; }
        });
      }));
    }
    ColorPick.note(trial ? "Shown on “" + trial.text + "” to try it. Tap a word in the video to use it." : "Tap a word in the video to use it.");
    paint();
  }
  ColorPick.setup({
    used: () => (P ? marked().concat(P.settings.textColor, P.settings.bg.type === "color" ? P.settings.bg.color : []) : []),
    at(c, x, y) { // the exact color of the highlight under the finger
      if (c !== cv || !P) return null;
      const p = at({ clientX: x, clientY: y }), m = Stage.marksAt(spots, P.highlights.filter((h) => tab === "highlight" || !Player.ready || (Stage.timed(h) && h.startTime <= Player.time)), p.x, p.y, 0);
      return m.length ? m[m.length - 1].color : null;
    },
    opened(i) { if (i.id === "own") { Player.pause(); if (tool === "clear") setTool("highlight"); tryOn(); } },
    closed() { trial = null; paint(); },
  });

  // ---- fingers on the preview: one finger marks or scrolls, two fingers zoom ----
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) * cv.width) / r.width, y: ((e.clientY - r.top) * cv.height) / r.height, k: Stage.dims(P)[0] / r.width }; };
  const fs = () => (Stage.sizes(P).size * cv.width) / Stage.dims(P)[0];
  const zoomNow = () => size || Stage.viewAt(P, layout(), Player.time).size;
  const fingers = new Map();
  let g = null; // the gesture: { mode, id, ... }
  cv.addEventListener("pointerdown", (e) => {
    if (!P || (e.button != null && e.button > 0)) return;
    fingers.set(e.pointerId, e);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
    if (fingers.size === 2 && P.settings.motion === "scroll" && !isFull() && Player.ready) {
      const [a, b] = [...fingers.values()];
      if (g && g.before) changed();
      drag = null;
      Player.pause();
      g = { mode: "pinch", far: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), z: zoomNow() };
      return paint();
    }
    if (g) return;
    if (isFull()) { loose(); Player.toggle(); return; }
    if (document.activeElement === lyrics) lyrics.blur();
    const p = at(e);
    g = { mode: "scroll", id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, k: p.k, moved: false, before: null };
    if (tab !== "highlight") return;
    if (Player.playing) { Player.pause(); g.mode = "none"; return; }
    if (tool === "clear") {
      if (Stage.marksAt(spots, P.highlights, p.x, p.y, fs()).length) { g.mode = "clear"; erase(p); }
      return;
    }
    const hit = Stage.wordAt(spots, p.x, p.y, fs());
    if (!hit) return;
    Object.assign(g, { mode: "mark", hit, word: hit.word, a: Stage.letterAt(hit, p.x) });
    g.b = g.a;
    showDrag();
  });
  function showDrag() {
    const type = kind(), gaps = free(g.word, type);
    const ranges = g.a !== g.b ? [[Math.min(g.a, g.b), Math.max(g.a, g.b)]] : gaps.length ? gaps : [[g.word.startIdx, g.word.endIdx]];
    drag = { ranges, color, type };
    paint();
  }
  function erase(p) {
    const gone = Stage.marksAt(spots, P.highlights, p.x, p.y, fs());
    if (!gone.length) return;
    if (!g.before) { remember(); g.before = true; } // one undo step for the whole wipe
    P.highlights = P.highlights.filter((h) => !gone.includes(h));
    paint();
  }
  cv.addEventListener("pointermove", (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
    if (!g) return;
    if (g.mode === "pinch") {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()];
      size = Math.min(3, Math.max(0.4, (g.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / g.far));
      deckUI();
      return paint();
    }
    if (e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) return;
    const p = at(e);
    if (g.mode === "mark") {
      // a drag stays inside the word it began on; only the sideways position counts
      const b = Stage.letterAt(g.hit, p.x);
      g.moved = true;
      if (b !== g.b) { g.b = b; showDrag(); }
    } else if (g.mode === "clear") { g.moved = true; erase(p); }
    else if (g.mode === "scroll") {
      if (!g.moved) { g.moved = true; g.y = e.clientY; }
      if (P.settings.motion !== "scroll") return;
      shift += ((e.clientY - g.y) * g.k) / zoomNow();
      g.y = e.clientY;
      deckUI();
      paint();
    }
  });
  function up(e, off) {
    fingers.delete(e.pointerId);
    if (!g) return;
    if (g.mode === "pinch") { if (!fingers.size) g = null; return; }
    if (e.pointerId !== g.id) return;
    const q = g;
    g = null;
    drag = null;
    if (off && q.mode === "mark") { paint(); return; } // the browser took the finger away
    if (q.mode === "clear") { if (q.before) changed(); }
    else if (q.mode === "mark") {
      const type = kind();
      if (q.a !== q.b) add([[Math.min(q.a, q.b), Math.max(q.a, q.b)]], type);
      else {
        const gaps = free(q.word, type);
        if (gaps.length) add(gaps, type);
        else { // all of it is marked already: a new color, the times stay
          remember();
          P.highlights = P.highlights.map((h) => (hits(h, q.word.startIdx, q.word.endIdx, type) ? Object.assign({}, h, { color }) : h));
          changed();
        }
      }
    } else if (q.mode === "scroll" && !q.moved && tab === "timing") {
      const p = at(e), m = Stage.marksAt(spots, P.highlights, p.x, p.y, fs());
      if (m.length) { Player.pause(); select(m[m.length - 1].id, true); }
    } else if (q.mode === "scroll" && q.moved && P.settings.motion !== "scroll" && !off) {
      const dx = e.clientX - q.x0, dy = e.clientY - q.y0;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 30) goUnit((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1);
    }
    paint();
  }
  cv.addEventListener("pointerup", (e) => up(e, false));
  cv.addEventListener("pointercancel", (e) => up(e, true));

  // ================= lyrics =================
  lyrics.addEventListener("input", () => {
    const from = P.lyrics, to = lyrics.value, e = TextMap.diff(from, to, lyrics.selectionStart), move = (l) => TextMap.move(l, e, to);
    P.highlights = move(P.highlights);
    [undo, redo].forEach((st) => st.forEach((s, i) => (st[i] = JSON.stringify(move(JSON.parse(s)))))); // undo must not bring back old places
    // slide times, slide starts and keyframes stay with their lines
    const seen = new Set(), starts = [0];
    P.cues = P.cues.map((c) => ({ at: TextMap.line(c.at, e, to), time: c.time })).filter((c) => c.at >= 0 && !seen.has(c.at) && seen.add(c.at));
    if (P.cuts) { P.cuts = [...new Set(P.cuts.map((c) => TextMap.line(c, e, to)).filter((c) => c >= 0))]; if (!P.cuts.length) P.cuts = null; }
    for (let i = from.indexOf("\n"); i >= 0; i = from.indexOf("\n", i + 1)) starts.push(i + 1);
    P.points.forEach((k) => {
      const n = k.line == null ? -1 : Math.floor(k.line), a = n < 0 || starts[n] === undefined ? -1 : TextMap.line(starts[n], e, to);
      if (a >= 0) k.line = to.slice(0, a).split("\n").length - 1 + (k.line - n);
    });
    kfUndo = []; kfRedo = [];
    P.lyrics = to;
    page = null;
    save();
    redraw();
  });
  // On a phone the keyboard takes half the screen, so the preview makes room while it is open. "Open" is what the screen says,
  // not whether the box is active: closing the keyboard with the back key leaves the box active.
  const vv = window.visualViewport;
  let tallest = 0, wideAt = 0;
  function typing(on) { $("editor").classList.toggle("typing", on); }
  function keyboard() {
    const h = vv ? vv.height : window.innerHeight, w = window.innerWidth;
    if (w !== wideAt) { wideAt = w; tallest = 0; } // turned around
    tallest = Math.max(tallest, h);
    typing(document.activeElement === lyrics && h < tallest - 140);
  }
  (vv || window).addEventListener("resize", keyboard);
  window.addEventListener("resize", keyboard);
  lyrics.addEventListener("focus", () => { $("editor").classList.add("inbox"); setTimeout(keyboard, 60); });
  lyrics.addEventListener("blur", () => { $("editor").classList.remove("inbox"); typing(false); });
  $("typed").addEventListener("click", () => lyrics.blur());
  lyrics.addEventListener("keydown", (e) => { if (e.key === "Escape") lyrics.blur(); });
  keyboard();

  // ================= timing =================
  const order = () => P.highlights.slice().sort((a, b) => a.startIdx - b.startIdx || (a.type < b.type ? -1 : 1));
  const word = (h) => P.lyrics.slice(h.startIdx, h.endIdx);
  const chosen = () => P.highlights.find((h) => h.id === sel) || null;
  let auto = false;
  try { auto = localStorage.getItem("ihh_next") === "1"; } catch (e) { /* not kept */ }
  $("t-auto").checked = auto;
  $("t-auto").addEventListener("change", () => { auto = $("t-auto").checked; try { localStorage.setItem("ihh_next", auto ? "1" : "0"); } catch (e) { /* not kept */ } });

  const startRow = (h, on) => `<div class="when" data-row="start"><span class="lab">Starts</span>
    <button type="button" class="btn" data-n="-0.05" aria-label="Starts a little earlier"${on ? "" : " disabled"}>−</button>
    <input type="text" inputmode="decimal" class="tin" placeholder="Not set" value="${on ? fmt(h.startTime) : ""}" aria-label="Starts at" autocomplete="off">
    <button type="button" class="btn" data-n="0.05" aria-label="Starts a little later"${on ? "" : " disabled"}>+</button>
    <button type="button" class="btn main" data-set>Set <b class="nowt">${fmt(Player.time)}</b></button></div>`;
  // how long the wipe takes, and in small letters when that makes it end
  const lengthRow = (h, on) => {
    const v = lengthOf(h), end = on ? h.startTime + v : 0;
    return `<div class="grp len" data-row="length"><span class="lab">Animation length</span><div class="when">
    <button type="button" class="btn" data-n="-0.1" aria-label="Shorter">−</button>
    <input type="text" inputmode="decimal" class="tin" value="${v.toFixed(2)} s" aria-label="Animation length in seconds" autocomplete="off">
    <button type="button" class="btn" data-n="0.1" aria-label="Longer">+</button>
    <small>${on ? "Ends at " + fmt(end) + (end > Player.to + 0.005 ? ", after the video" : "") : "Set the start to see when it ends"}</small></div>
    ${P.highlights.some((x) => lengthOf(x) !== v) ? '<button type="button" class="link start" data-a="all">Use this length for all highlights</button>' : ""}</div>`;
  };
  function timingUI() {
    const l = order(), done = l.filter(Stage.timed).length, wipe = P.settings.wipe;
    qa("#anim [data-v]").forEach((b) => b.classList.toggle("on", (b.dataset.v === "wipe") === wipe));
    const why = !l.length ? "Highlight some words first. Then set here when each one shows up." : !Player.ready ? "The song is being opened." : "";
    $("t-empty").hidden = !why;
    $("t-empty").innerHTML = why && `<p>${why}</p>` + (l.length ? "" : '<button type="button" class="btn main" id="t-go">Go to Highlight</button>');
    $("t-body").hidden = !!why;
    if (why) { if (!l.length) $("t-go").addEventListener("click", () => setTab("highlight")); return; }
    $("t-count").textContent = done + " of " + l.length + " timed";
    $("t-list").innerHTML = l.map((h, i) => {
      const on = Stage.timed(h), open = h.id === sel, time = on ? fmt(h.startTime) : "Not set";
      return `<div class="hl${open ? " open" : ""}" data-id="${h.id}">
        <button type="button" class="hl-head" aria-expanded="${open}"><i class="${h.type}" style="--c:${h.color}"></i><b>${esc(word(h))}</b><span class="${on ? "" : "off"}">${time}</span></button>
        ${open ? `<div class="hl-body">${startRow(h, on)}${wipe ? lengthRow(h, on) : ""}
          <div class="hl-row"><button type="button" class="btn" data-a="play"${on ? "" : " disabled"}>Play</button><button type="button" class="btn" data-a="clear"${on ? "" : " disabled"}>Clear time</button><button type="button" class="btn" data-a="next"${i < l.length - 1 ? "" : " disabled"}>Next</button></div></div>` : ""}
      </div>`;
    }).join("");
  }
  // opens one in the list and brings it into view, in the list and on the picture
  function select(id, fromPreview) {
    sel = id;
    timingUI();
    const h = chosen(), row = $("t-list").querySelector(".open");
    if (row) row.scrollIntoView({ block: "nearest" });
    if (h && !fromPreview && !Player.playing) {
      const L = layout(), M = plan(), line = L.lines.find((x) => h.startIdx >= x.start && h.startIdx <= x.start + (P.lyrics.indexOf("\n", x.start) < 0 ? P.lyrics.length : P.lyrics.indexOf("\n", x.start) - x.start));
      if (M && line) {
        const u = M.units.find((x) => (M.mode === "slides" ? x.slide.lines.includes(line) : x.line === line));
        if (u && !spots.some((o) => o.rows.some((r) => line.rows.includes(r)))) page = u.i;
      } else if (line) {
        const v = Stage.viewAt(P, L, Player.time), z = size || v.size, y = v.y + shift * L.k, row1 = line.rows.find((r) => h.startIdx < r.endIdx) || line.rows[0], on = (row1.mid + y - L.h / 2) * z + L.h / 2;
        if (on < L.lh || on > L.h - L.lh) shift += (L.h / 2 - row1.mid - y) / L.k;
      }
      deckUI();
    }
    paint();
  }
  const goNext = () => { const l = order(), h = l[l.findIndex((x) => x.id === sel) + 1]; if (h) select(h.id); };

  // Its own length, or the one a highlight without a time will get.
  const lengthOf = (h) => (Stage.timed(h) || h.animDuration ? Stage.long(h) : P.settings.wipeLen);
  const put = (test, f) => { remember(); P.highlights = P.highlights.map((x) => (test(x) ? Object.assign({}, x, f(x)) : x)); changed(); };
  // The length stays when the start moves, so the end moves along.
  function setStart(t) {
    const h = chosen();
    if (h) put((x) => x === h, () => ({ startTime: round(Math.min(Player.to, Math.max(Player.from, t))), animDuration: lengthOf(h) }));
  }
  function setLength1(v) {
    const h = chosen();
    if (h) put((x) => x === h, () => ({ animDuration: round(Math.min(60, Math.max(0.05, v))) }));
  }
  $("t-list").addEventListener("click", (e) => {
    const box = e.target.closest(".hl"), b = e.target.closest("button");
    if (!box || !b || b.disabled) return;
    if (b.classList.contains("hl-head")) { if (sel === box.dataset.id) { sel = null; timingUI(); paint(); } else select(box.dataset.id); return; }
    const h = chosen(), row = b.closest("[data-row]");
    if (b.dataset.n) { if (row.dataset.row === "start") setStart(h.startTime + +b.dataset.n); else setLength1(lengthOf(h) + +b.dataset.n); }
    else if (b.dataset.set !== undefined) { setStart(Player.time); if (auto) goNext(); }
    else if (b.dataset.a === "all") {
      const v = lengthOf(h);
      P.settings.wipeLen = v; // also for the ones that get their time later
      put(() => true, () => ({ animDuration: v }));
      toast("Every highlight now takes " + v.toFixed(2) + " s");
    } else if (b.dataset.a === "play") { loose(); Player.pause(); Player.seek(h.startTime - 1); Player.play(); }
    else if (b.dataset.a === "next") goNext();
    else if (b.dataset.a === "clear") {
      remember();
      P.highlights = P.highlights.map((x) => { if (x !== h) return x; const n = Object.assign({}, x); delete n.startTime; delete n.animDuration; return n; });
      changed();
    }
  });
  $("t-list").addEventListener("change", (e) => {
    const row = e.target.closest("[data-row]");
    if (!row) return;
    const txt = e.target.value.trim(), start = row.dataset.row === "start", t = start ? parse(txt) : parseFloat(txt.replace(",", "."));
    if (start ? isNaN(t) : !(t > 0)) { if (txt) toast(start ? "Write the time like 0:12.50" : "Write the length in seconds, like 0.5"); timingUI(); } else if (start) setStart(t); else setLength1(t);
  });
  $("t-list").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("tin")) e.target.blur(); });
  qa("#anim [data-v]").forEach((b) => b.addEventListener("click", () => { P.settings.wipe = b.dataset.v === "wipe"; save(); timingUI(); paint(); }));

  // ================= style =================
  qa(".acc-head").forEach((h) => {
    h.insertAdjacentHTML("beforeend", ICON.chevron);
    h.setAttribute("aria-expanded", "false");
    h.addEventListener("click", () => {
      const open = h.getAttribute("aria-expanded") !== "true";
      qa(".acc-head").forEach((x) => { const on = x === h && open; x.setAttribute("aria-expanded", on); x.nextElementSibling.hidden = !on; });
      if (open) { fillStyle(); h.parentNode.scrollIntoView({ block: "nearest" }); }
    });
  });
  function fontsUI() {
    $("fonts").innerHTML = StyleKit.fonts().map((f) => {
      const b = `<button type="button" data-f="${esc(f.value)}"><span style="font-family:${esc(f.value)};font-weight:${f.weight}">Bars</span>${esc(f.label)}</button>`;
      return f.id ? `<div>${b}<button type="button" class="off" data-x="${f.id}" aria-label="Remove ${esc(f.label)}">${ICON.close}</button></div>` : b;
    }).join("");
    if (P) fillStyle();
  }
  $("b-type").innerHTML = Back.TYPES.map(([v, n]) => `<button type="button" data-v="${v}">${n}</button>`).join("");
  $("pats").innerHTML = Back.PATTERNS.map(([v, n]) => `<button type="button" data-v="${v}"><canvas width="96" height="60"></canvas>${n}</button>`).join("");
  $("looks").innerHTML = StyleKit.HL_STYLES.map((s) => `<button type="button" data-v="${s.id}"><canvas width="144" height="80"></canvas>${s.label}</button>`).join("");
  $("modes").innerHTML = Motion.MODES.map(([v, n]) => `<button type="button" data-v="${v}"><canvas width="160" height="90"></canvas>${n}</button>`).join("");
  $("s-trans").innerHTML = Motion.TRANS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
  $("b-colors").innerHTML = swatches(Back.COLORS, "b-own");
  const samples = () => {
    qa("#looks [data-v]").forEach((b) => StyleKit.sampleHighlight(b.firstChild, b.dataset.v));
    Back.PATTERNS.forEach(([pat, n, patThick], i) => Back.draw($("pats").children[i].firstChild.getContext("2d"), 96, 60, Back.clean({ color: "#1A1A1C", pat, patC: "#FFFFFF", patBy: 90, patThick, patSize: 330 }), "", 0));
  };
  const pickOn = (q, v) => qa(q + " [data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  const nameOf = (l, v) => (l.find((x) => x[0] === v) || l[0])[1];
  const sizeKey = () => (P.format === "tall" ? ["fontSizeTall", "marginTall"] : ["fontSize", "margin"]);

  function fillStyle() {
    const s = P.settings, b = s.bg, z = Stage.sizes(P), mode = s.motion, slides = mode === "slides" || mode === "lines", font = StyleKit.fontOf(s.fontFamily);
    // what is chosen, in the closed groups
    $("sum-motion").textContent = nameOf(Motion.MODES, mode);
    $("sum-font").textContent = font.label;
    $("font-aa").style.cssText = "font-family:" + font.value + ";font-weight:" + font.weight;
    $("sum-text").textContent = z.size + " px";
    $("sum-layout").textContent = { left: "Left", center: "Center", right: "Right" }[s.textAlign] + ", " + z.margin + "%";
    $("sum-back").textContent = nameOf(Back.TYPES, b.type) + (b.pat === "none" ? "" : " + " + nameOf(Back.PATTERNS, b.pat).toLowerCase());
    $("sum-look").textContent = StyleKit.HL_STYLES.find((h) => h.id === s.hlStyle).label;
    Back.draw($("back-now").getContext("2d"), 76, 76, b, P.id, 0);
    // movement
    pickOn("#modes", mode);
    $("mode-hint").textContent = Motion.MODES.find((m) => m[0] === mode)[2];
    $("ease-row").hidden = mode !== "scroll"; $("s-ease").checked = s.ease;
    $("slide-set").hidden = $("split-set").hidden = !slides;
    $("dur-row").hidden = mode === "scroll"; $("dim-row").hidden = mode === "scroll" || mode === "slides";
    $("s-lines").value = s.slideLines; $("v-lines").textContent = s.slideLines;
    $("s-trans").value = s.slideTrans;
    $("s-dur").value = s.slideDur; $("v-dur").textContent = s.slideDur.toFixed(2) + " s";
    $("s-dim").value = s.lineDim; $("v-dim").textContent = s.lineDim ? s.lineDim + "%" : "off";
    if (slides) splits();
    // font, text, layout, highlight look
    qa("#fonts [data-f]").forEach((x) => x.classList.toggle("on", x.dataset.f === s.fontFamily));
    $("s-size").value = z.size; $("v-size").textContent = z.size;
    $("s-margin").value = z.margin; $("v-margin").textContent = z.margin + "%";
    $("s-gap").value = s.lineHeight; $("v-gap").textContent = s.lineHeight.toFixed(2);
    $("s-color").value = s.textColor;
    pickOn("#s-align", s.textAlign);
    pickOn("#looks", s.hlStyle);
    // background
    pickOn("#b-type", b.type);
    qa("[data-back]").forEach((x) => (x.hidden = x.dataset.back !== b.type));
    circles("b-colors", b.color);
    $("b-make").hidden = b.type === "photo";
    $("b-undo").disabled = !before.length;
    if (b.type === "gradient") gradientUI();
    if (b.type === "spots") spotsUI();
    const pic = Back.hasPhoto(P.id);
    $("ph-set").hidden = !pic;
    $("ph-pick").lastChild.textContent = pic ? "Choose another photo" : "Choose a photo";
    [["p-zoom", b.zoom], ["p-x", b.x], ["p-y", b.y], ["p-blur", b.blur], ["p-dim", b.dim], ["p-tint", b.tint], ["p-tint-by", b.tintBy]].forEach(([id, v]) => ($(id).value = v));
    const pc = (v) => (v ? Math.round(v) + "%" : "off");
    $("v-pz").textContent = Math.round(b.zoom * 100) + "%"; $("v-pb").textContent = b.blur || "off"; $("v-pd").textContent = pc(b.dim); $("v-pt").textContent = pc(b.tintBy);
    pickOn("#pats", b.pat);
    $("pat-set").hidden = b.pat === "none";
    $("pt-word").hidden = b.pat !== "word";
    if (document.activeElement !== $("pt-word")) $("pt-word").value = b.word;
    [["pt-c", b.patC], ["pt-by", b.patBy], ["pt-size", b.patSize], ["pt-thick", b.patThick], ["pt-a", b.patAngle], ["f-grain", b.grain], ["f-edge", b.edge], ["f-move", b.move]].forEach(([id, v]) => ($(id).value = v));
    $("v-ptb").textContent = pc(b.patBy); $("v-pts").textContent = b.patSize; $("v-pta").textContent = b.patAngle + "°";
    $("pt-thick-name").innerHTML = ({ dots: "Dot size", triangles: "Triangle size", checks: "Check size", word: "Gap" }[b.pat] || "Thickness") + " <b>" + pc(b.patThick) + "</b>";
    $("v-fg").textContent = pc(b.grain); $("v-fe").textContent = pc(b.edge); $("v-fm").textContent = pc(b.move);
    $("move-row").hidden = !Back.moves(b);
    $("b-keep").hidden = b.type === "photo";
    mineUI();
    ranges();
  }
  function style(o) { Object.assign(P.settings, o); fillStyle(); save(); redraw(); }
  // Black text would vanish on a black background: plain black or white text changes over by itself. A color of your own stays.
  const tiny = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  tiny.canvas.width = tiny.canvas.height = 48;
  const light = (r, g, b) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  function bright(bg) { // how light the picture is, 0 to 1
    Back.draw(tiny, 48, 48, bg, P.id, 0);
    const d = tiny.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += light(d[i], d[i + 1], d[i + 2]);
    return sum / (d.length / 4);
  }
  function readable(bg) {
    const c = P.settings.textColor.toLowerCase();
    if (c !== "#000000" && c !== "#ffffff") return c;
    if (bg.type === "photo" && !Back.hasPhoto(P.id)) return c;
    const l = bright(bg), black = (l + 0.05) / 0.05, white = 1.05 / (l + 0.05);
    return c === "#000000" ? (black < 3.5 && white > black ? "#ffffff" : c) : white < 2.2 && black > white ? "#000000" : c;
  }
  const back = (o) => { const bg = Object.assign({}, P.settings.bg, o); style({ bg, textColor: readable(bg) }); };
  const slider = (id, f) => $(id).addEventListener("input", () => f(+$(id).value));
  const choose = (id, f) => $(id).addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) f(b.dataset.v); });

  choose("modes", (v) => { loose(); style({ motion: v }); toolHint(); });
  $("s-ease").addEventListener("change", () => style({ ease: $("s-ease").checked }));
  slider("s-lines", (v) => { P.cuts = null; page = null; style({ slideLines: v }); });
  $("s-trans").addEventListener("change", () => style({ slideTrans: $("s-trans").value }));
  slider("s-dur", (v) => style({ slideDur: v }));
  slider("s-dim", (v) => style({ lineDim: v }));
  slider("s-size", (v) => style({ [sizeKey()[0]]: v }));
  slider("s-margin", (v) => style({ [sizeKey()[1]]: v }));
  slider("s-gap", (v) => style({ lineHeight: v }));
  $("s-color").addEventListener("input", () => style({ textColor: $("s-color").value }));
  choose("s-align", (v) => style({ textAlign: v }));
  choose("looks", (v) => style({ hlStyle: v }));
  $("fonts").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.x) {
      const id = b.dataset.x, f = StyleKit.fonts().find((x) => x.id === id);
      flush();
      const n = Store.usesFont(id).length;
      if (!(await Popups.ask("Remove this font?", f.label + " is removed from this browser." + (n ? " " + (n === 1 ? "1 project uses" : n + " projects use") + " it and will go back to " + StyleKit.fonts()[0].label + "." : ""), "Remove", true))) return;
      flush();
      await Store.removeFont(id).catch((err) => console.warn(err));
      if (P && StyleKit.ownId(P.settings.fontFamily) === id) style({ fontFamily: DEFAULT_SETTINGS.fontFamily });
      return fontsUI();
    }
    style({ fontFamily: b.dataset.f });
    StyleKit.ensureFont(P.settings).then(redraw);
    if (!StyleKit.ownId(b.dataset.f) && b.dataset.f !== DEFAULT_SETTINGS.fontFamily && !navigator.onLine) toast("This font needs the internet the first time.");
  });
  // Fonts from a file. The picker shows all files: many phones do not know what a font file is and would grey it out.
  $("font-add").addEventListener("click", () => $("font-in").click());
  $("font-in").addEventListener("change", async () => {
    const files = Array.from($("font-in").files), mineP = P;
    $("font-in").value = "";
    let last = null, said = "";
    for (const f of files) {
      try {
        const r = await Store.takeFontFile(f);
        last = r.font;
        if (!r.kept) said = "There was no room to keep the font. It works until you close the page.";
      } catch (e) {
        console.warn("Not added:", f.name, String(e));
        said = e && e.message === "zip" ? "That is a zip file. Open it in your Files app first, then choose the .ttf or .otf inside." : "“" + f.name + "” is not a font this browser can use. Try a .ttf or .otf file.";
      }
    }
    if (!last && !said) return;
    if (last && P === mineP) style({ fontFamily: last.value });
    fontsUI();
    toast(said || "Font added");
  });

  // ---- which lines are on which slide ----
  let splitSig = "";
  function splits() {
    const M = plan(), sig = M ? JSON.stringify([P.id, !!P.cuts, M.slides.map((x) => x.lines.map((l) => [l.start, l.text]))]) : "";
    $("split-count").textContent = M ? M.slides.length + (M.slides.length === 1 ? " slide" : " slides") : "No lyrics yet";
    $("split-auto").hidden = !P.cuts;
    if (sig === splitSig) return;
    splitSig = sig;
    $("splits").innerHTML = !M ? "" : M.slides.map((x, n) => `<div class="split"><div class="split-head"><button type="button" data-see="${x.lines[0].start}">Slide ${n + 1}</button>${x.k < 0.995 ? "<small>Too tall, shown smaller</small>" : ""}${n ? `<button type="button" class="link" data-join="${x.lines[0].start}">Join</button>` : ""}</div>` +
      x.lines.map((l, j) => (j ? `<button type="button" class="cut-here" data-cut="${l.start}" aria-label="New slide from: ${esc(l.text)}"><span>Split</span></button>` : "") + `<p>${esc(l.text)}</p>`).join("") + "</div>").join("");
  }
  $("splits").addEventListener("click", (e) => {
    const b = e.target.closest("button"), M = plan();
    if (!b || !M) return;
    const now = M.slides.map((x) => x.lines[0].start), d = b.dataset;
    if (d.see) { loose(); Player.pause(); page = M.units.find((u) => u.at === +d.see).i; return redraw(); }
    P.cuts = d.join ? now.filter((x) => x !== +d.join) : now.concat(+d.cut).sort((x, y) => x - y);
    page = null;
    style({});
  });
  $("split-auto").addEventListener("click", () => { P.cuts = null; page = null; style({}); });

  // the four small moving pictures, only while they are on the screen
  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let seen = 0;
  setInterval(() => {
    if (!P || tab !== "style" || document.hidden || !$("modes").offsetParent || (calm && seen)) return;
    seen = 1;
    qa("#modes [data-v]").forEach((b) => Motion.sample(b.firstChild, b.dataset.v, performance.now() / 1000));
  }, 50);

  // ---- background ----
  const jump = (o) => { before.push(JSON.stringify(P.settings.bg)); if (before.length > 30) before.shift(); back(o); }; // a big change that can be taken back
  $("b-undo").addEventListener("click", () => { if (before.length) { point = dot = 0; back(JSON.parse(before.pop())); } });
  $("b-mix").addEventListener("click", () => { point = dot = 0; jump(Back.recolor(P.settings.bg)); });
  $("b-from").addEventListener("click", () => $("b-from-in").click());
  $("b-from-in").addEventListener("change", async () => {
    const f = $("b-from-in").files[0], mineP = P;
    $("b-from-in").value = "";
    if (!f) return;
    try {
      const l = Back.colorsOf(await Store.picture(f), { color: 1, gradient: 4 }[P.settings.bg.type] || 6);
      if (P !== mineP) return;
      point = dot = 0;
      jump(Back.recolor(P.settings.bg, l));
    } catch (e) { console.warn(e); toast("That photo could not be opened. Try a JPG or PNG."); }
  });
  choose("b-type", (v) => { back({ type: v }); if (v === "photo" && !Back.hasPhoto(P.id)) Store.photo(P.id).then((f) => f && showPhoto(P, f)).catch(() => {}); });
  $("b-colors").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) back({ color: b.dataset.c }); });
  $("b-own").addEventListener("input", (e) => back({ color: e.target.value }));

  let point = 0; // the color of the gradient that is being changed
  function gradientUI() {
    const b = P.settings.bg, bar = $("g-bar"), c = bar.firstElementChild, x = c.getContext("2d"), q = b.stops[(point = Math.min(point, b.stops.length - 1))];
    Back.gradient(x, c.width, 1, { shape: "linear", angle: 90, stops: b.stops, hard: b.hard });
    qa("button", bar).forEach((h) => h.remove());
    bar.insertAdjacentHTML("beforeend", b.stops.map((s, i) => `<button type="button" data-i="${i}" class="${i === point ? "on" : ""}" style="left:${s.p}%;--c:${s.c}" aria-label="Color ${i + 1}, at ${Math.round(s.p)}%"></button>`).join(""));
    $("g-c").value = q.c; $("g-p").value = q.p; $("v-gp").textContent = Math.round(q.p) + "%";
    $("g-del").disabled = b.stops.length < 3;
    pickOn("#g-shape", b.shape);
    $("g-angle-row").hidden = b.shape === "round";
    $("g-a").value = b.angle; $("v-ga").textContent = b.angle + "°";
    $("g-t").value = b.times; $("v-gt").textContent = b.times + "×";
    $("g-hard").checked = b.hard;
    $("g-mid").hidden = b.shape === "linear"; $("g-x").value = b.cx; $("g-y").value = b.cy;
  }
  const stop = (o) => back({ stops: P.settings.bg.stops.map((s, i) => (i === point ? Object.assign({}, s, o) : s)) });
  $("g-c").addEventListener("input", () => stop({ c: $("g-c").value }));
  slider("g-p", (v) => stop({ p: v }));
  [["g-a", "angle"], ["g-t", "times"], ["g-x", "cx"], ["g-y", "cy"]].forEach(([id, k]) => slider(id, (v) => back({ [k]: v })));
  $("g-hard").addEventListener("change", () => back({ hard: $("g-hard").checked }));
  choose("g-shape", (v) => back({ shape: v }));
  $("g-flip").addEventListener("click", () => back({ stops: P.settings.bg.stops.map((s) => ({ c: s.c, p: 100 - s.p })) }));
  $("g-del").addEventListener("click", () => { const l = P.settings.bg.stops.filter((s, i) => i !== point); point = 0; back({ stops: l }); });
  let held = false;
  const along = (e) => { const r = $("g-bar").getBoundingClientRect(); return Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))); };
  $("g-bar").addEventListener("pointerdown", (e) => {
    const h = e.target.closest("[data-i]"), l = P.settings.bg.stops;
    e.preventDefault();
    if (h) { point = +h.dataset.i; gradientUI(); } else {
      if (l.length >= Back.MAX_STOPS) { toast("A gradient can have up to " + Back.MAX_STOPS + " colors."); return; }
      // the new color is the one that is there already, so nothing jumps
      const p = along(e), d = $("g-bar").firstElementChild.getContext("2d").getImageData(Math.min(319, Math.round(p * 3.2)), 0, 1, 1).data;
      point = l.length;
      back({ stops: l.concat({ c: "#" + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join(""), p }) });
    }
    held = true;
    try { $("g-bar").setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
  });
  $("g-bar").addEventListener("pointermove", (e) => { if (held) stop({ p: along(e) }); });
  ["pointerup", "pointercancel"].forEach((n) => $("g-bar").addEventListener(n, () => (held = false)));

  // ---- spots: placed with the finger on a small picture ----
  let dot = 0, moving = false; // the spot that is being changed
  function spotsUI() {
    const b = P.settings.bg, pad = $("s-pad"), c = pad.firstElementChild, tall = P.format === "tall", q = b.spots[(dot = Math.min(dot, b.spots.length - 1))];
    pad.classList.toggle("tall", tall);
    c.width = tall ? 180 : 320; c.height = tall ? 320 : 180;
    Back.draw(c.getContext("2d"), c.width, c.height, Object.assign({}, b, { pat: "none", grain: 0, edge: 0 }), P.id, 0);
    qa("button", pad).forEach((x) => x.remove());
    pad.insertAdjacentHTML("beforeend", b.spots.map((s, i) => `<button type="button" data-i="${i}" class="${i === dot ? "on" : ""}" style="left:${s.x}%;top:${s.y}%;--c:${s.c}" aria-label="Spot ${i + 1}"></button>`).join(""));
    $("sp-c").value = q.c; $("sp-r").value = q.r; $("v-sp").textContent = Math.round(q.r) + "%";
    $("sp-del").disabled = b.spots.length < 2;
    $("sp-under").value = b.under;
  }
  const spot = (o) => back({ spots: P.settings.bg.spots.map((s, i) => (i === dot ? Object.assign({}, s, o) : s)) });
  const inPad = (e) => { const r = $("s-pad").getBoundingClientRect(), f = (v) => Math.round(Math.min(100, Math.max(0, v * 100))); return { x: f((e.clientX - r.left) / r.width), y: f((e.clientY - r.top) / r.height) }; };
  $("s-pad").addEventListener("pointerdown", (e) => {
    const h = e.target.closest("[data-i]"), l = P.settings.bg.spots;
    e.preventDefault();
    if (h) { dot = +h.dataset.i; spotsUI(); ranges(); } else {
      if (l.length >= Back.MAX_SPOTS) { toast("There can be up to " + Back.MAX_SPOTS + " spots."); return; }
      dot = l.length;
      back({ spots: l.concat(Object.assign({ c: Back.recolor({ type: "color" }).color, r: 50 }, inPad(e))) });
    }
    moving = true;
    try { $("s-pad").setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
  });
  $("s-pad").addEventListener("pointermove", (e) => { if (moving) spot(inPad(e)); });
  ["pointerup", "pointercancel"].forEach((n) => $("s-pad").addEventListener(n, () => (moving = false)));
  $("sp-c").addEventListener("input", () => spot({ c: $("sp-c").value }));
  slider("sp-r", (v) => spot({ r: v }));
  $("sp-del").addEventListener("click", () => { const l = P.settings.bg.spots.filter((s, i) => i !== dot); dot = 0; back({ spots: l }); });
  $("sp-under").addEventListener("input", () => back({ under: $("sp-under").value }));

  // ---- pattern and finish, on top of any background ----
  choose("pats", (v) => {
    const bg = P.settings.bg, o = { pat: v };
    if (v !== "none" && v !== bg.pat) o.patThick = Back.PATTERNS.find((x) => x[0] === v)[2];
    if (v === "word" && !bg.word) o.word = P.title.slice(0, 24);
    // a pattern that starts out black on black would look broken
    if (bg.pat === "none" && /^#(000000|ffffff)$/i.test(bg.patC)) o.patC = bright(bg) < 0.18 ? "#ffffff" : "#000000";
    back(o);
  });
  $("pt-word").addEventListener("input", () => back({ word: $("pt-word").value }));
  $("pt-word").addEventListener("keydown", (e) => { if (e.key === "Enter") $("pt-word").blur(); });
  [["pt-c", "patC"], ["p-tint", "tint"]].forEach(([id, k]) => $(id).addEventListener("input", () => back({ [k]: $(id).value })));
  [["pt-by", "patBy"], ["pt-size", "patSize"], ["pt-thick", "patThick"], ["pt-a", "patAngle"], ["f-grain", "grain"], ["f-edge", "edge"], ["f-move", "move"], ["p-tint-by", "tintBy"]].forEach(([id, k]) => slider(id, (v) => back({ [k]: v })));

  async function showPhoto(p, blob) {
    const img = await Store.picture(blob);
    if (P !== p) return;
    Back.setPhoto(p.id, img);
    fillStyle();
    paint();
  }
  $("ph-pick").addEventListener("click", () => $("ph-in").click());
  $("ph-in").addEventListener("change", async () => {
    const f = $("ph-in").files[0], mine = P;
    $("ph-in").value = "";
    if (!f) return;
    try {
      const small = await Store.keepPhoto(mine.id, f);
      if (P !== mine) return;
      back({ type: "photo", zoom: 1, x: 50, y: 50 });
      await showPhoto(mine, small);
      if (P === mine) back({}); // the text may have to change over
    } catch (e) { console.warn(e); toast("That photo could not be opened. Try a JPG or PNG."); }
  });
  [["p-zoom", "zoom"], ["p-x", "x"], ["p-y", "y"], ["p-blur", "blur"], ["p-dim", "dim"]].forEach(([id, k]) => slider(id, (v) => back({ [k]: v })));

  // ---- own backgrounds, kept for the next projects ----
  const MINE = "ihh_backs";
  const mine = () => { try { return (JSON.parse(localStorage.getItem(MINE)) || []).map(Back.clean); } catch (e) { return []; } };
  function keepMine(l) { try { localStorage.setItem(MINE, JSON.stringify(l.slice(0, 30))); } catch (e) { toast("There was no room to keep it."); } mineUI(); }
  let mineSig = null;
  function mineUI() {
    const l = mine(), sig = JSON.stringify(l);
    $("mine").hidden = P.settings.bg.type === "photo" && !l.length;
    if (sig === mineSig) return;
    mineSig = sig;
    $("b-mine").innerHTML = l.map((b, i) => `<div><button type="button" data-i="${i}" aria-label="Use this background"><canvas width="96" height="54"></canvas></button><button type="button" class="off" data-x="${i}" aria-label="Remove it from the list">${ICON.close}</button></div>`).join("") || '<p class="hint">Save a background to use it in other projects too.</p>';
    qa("#b-mine canvas").forEach((c, i) => Back.draw(c.getContext("2d"), 96, 54, l[i], "", 0));
  }
  $("b-keep").addEventListener("click", () => {
    const b = P.settings.bg, l = mine();
    if (l.some((x) => Back.look(x) === Back.look(b))) { toast("You saved this one already."); return; }
    keepMine([b].concat(l));
  });
  $("b-mine").addEventListener("click", (e) => {
    const b = e.target.closest("button"), l = mine();
    if (!b) return;
    if (b.dataset.x) { l.splice(+b.dataset.x, 1); keepMine(l); return; }
    const now = P.settings.bg;
    point = dot = 0;
    jump(Object.assign({}, l[+b.dataset.i], { zoom: now.zoom, x: now.x, y: now.y, blur: now.blur, dim: now.dim, tint: now.tint, tintBy: now.tintBy })); // the photo stays as it is
  });

  const ranges = () => qa('input[type="range"]').forEach((r) => { const a = +r.min || 0, b = +r.max || 100; r.style.setProperty("--p", (b > a ? ((r.value - a) / (b - a)) * 100 : 0).toFixed(1) + "%"); });

  // ================= export =================
  let ex = { resolution: "1080p", fps: "30", safe: false };
  try { ex = Object.assign(ex, JSON.parse(localStorage.getItem("ihh_export"))); } catch (e) { /* first time */ }
  if (!Exporter.SIZES[ex.resolution]) ex.resolution = "1080p";
  const quiet = () => { const M = plan(); return M ? M.units.filter((u) => u.t === null) : []; }; // slides and lines without a time
  function exportUI() {
    const n = P.highlights.length, t = P.highlights.filter(Stage.timed).length, M = plan(), q = quiet();
    const row = (state, text, where, label) => `<li class="${state}">${state === "ok" ? ICON.check : ICON.alert}<span>${text}</span>${where ? `<button type="button" class="link" data-go="${where}">${label}</button>` : ""}</li>`;
    const what = P.settings.motion === "slides" ? "slides" : "lines";
    $("ready").innerHTML =
      (P.lyrics.trim() ? row("ok", "Lyrics added") : row("no", "No lyrics yet", "lyrics", "Add")) +
      (Player.file ? row("ok", "Song: " + esc(Player.file.name)) : row("ok", "No song, so the video has no sound", "song", "Add")) +
      (!n ? row("warn", "No highlights yet", "highlight", "Add") : t === n ? row("ok", n === 1 ? "The highlight has a time" : "All " + n + " highlights have a time") : row("warn", n - t + " of " + n + " highlights have no time and will not show", "timing", "Set")) +
      (!M || !q.length ? (M ? row("ok", "All " + what + " have a time") : "") : row("warn", q.length + " of " + M.units.length + " " + what + " have no time" + (M.mode === "focus" ? ", so the page skips them" : " and will not show"), "cue", "Set"));
    pickOn("#sizes", ex.resolution);
    qa("#sizes [data-v]").forEach((b) => { const d = Exporter.size(b.dataset.v, P.format); b.lastElementChild.textContent = d.width + " × " + d.height; });
    pickOn("#fps", String(ex.fps));
    $("safe").checked = !!ex.safe;
    $("logo").checked = P.mark;
    $("logo-hint").textContent = P.mark ? BRAND.logo.on : BRAND.logo.off;
    const ok = Player.ready && P.lyrics.trim();
    $("export").disabled = !ok;
    const mb = (Player.length * (Exporter.SIZES[ex.resolution].bitrate + (Player.silent ? 0 : 128000))) / 8e6;
    $("export-info").textContent = ok ? "Video of " + fmt(Player.to, 0) + ", up to about " + (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + " MB" : "Add the lyrics first.";
  }
  const keepEx = () => { try { localStorage.setItem("ihh_export", JSON.stringify(ex)); } catch (e) { /* not kept */ } exportUI(); };
  $("ready").addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (!b) return;
    const w = b.dataset.go;
    if (w === "song") return pickSong();
    if (w === "cue") { Player.pause(); loose(); page = quiet()[0].i; redraw(); toast("Play the song and tap “" + unitName(page) + " starts here” at the right moment."); return; }
    if (w === "timing") {
      const h = order().find((x) => !Stage.timed(x));
      setTab("timing");
      if (h) select(h.id);
      return;
    }
    setTab(w);
  });
  choose("sizes", (v) => { ex.resolution = v; keepEx(); });
  choose("fps", (v) => { ex.fps = v; keepEx(); });
  $("safe").addEventListener("change", () => { ex.safe = $("safe").checked; keepEx(); });
  $("logo").addEventListener("change", async () => {
    const mineP = P, on = $("logo").checked;
    if (!on) {
      $("logo").checked = true; // it stays until they really mean it
      const go = await Popups.logo();
      if (P !== mineP) return;
      if (!go) { toast(BRAND.logo.stayed); return; }
    }
    P.mark = on;
    save();
    exportUI();
    paint();
    toast(on ? BRAND.logo.back : BRAND.logo.gone);
  });

  $("export").addEventListener("click", async () => {
    if (Exporter.busy) return;
    const n = P.highlights.length, t = P.highlights.filter(Stage.timed).length;
    if (n && !t && !(await Popups.ask("No highlight has a time", "The video would show only the lyrics. Set the times in Timing first, or export it anyway.", "Export anyway"))) return;
    Player.pause();
    flush();
    // the video is made from a copy, so nothing can change half-way
    const job = JSON.parse(JSON.stringify(P)), mk = $("making"), small = $("mk-cv"), sx = small.getContext("2d");
    const t0 = performance.now();
    let drawn = 0;
    $("mk-note").textContent = "You can lock the phone or open another app. The video keeps going.";
    mk.showModal();
    $("mk-stop").disabled = false;
    try {
      await StyleKit.ensureFont(job.settings);
      const video = await Exporter.run({ resolution: ex.resolution, format: job.format, fps: ex.fps, softwareEncoder: ex.safe }, job.title, (c, w, h, time) => {
        Stage.draw(c, w, h, { p: job, t: time, show: "video" });
        const now = performance.now();
        if (now - drawn > 700 && !document.hidden) { drawn = now; sx.drawImage(c.canvas, 0, 0, small.width, small.height); } // a small look at the picture being made
      }, {
        progress(p) {
          $("mk-pct").textContent = Math.floor(p);
          $("mk-fill").style.width = p + "%";
          const gone = (performance.now() - t0) / 1000, left = p > 8 && gone > 4 ? (gone / p) * (100 - p) : 0;
          $("mk-left").textContent = left ? (left > 90 ? "about " + Math.round(left / 60) + " min left" : left > 5 ? "about " + Math.ceil(left / 5) * 5 + " s left" : "almost done") : "";
        },
        status(m) { $("mk-status").textContent = m; },
        slow() { $("mk-note").textContent = "This browser has to play the whole video once. Keep this page open and the screen on."; },
      });
      mk.close();
      if (!video) { toast("Export cancelled"); return; }
      Store.download(video.blob, video.name);
      Popups.thanks(video, job);
    } catch (e) {
      console.error(e);
      mk.close();
      Popups.open(`<h2>The video could not be made</h2><p>${esc((e && e.message) || "Something went wrong.")}</p><p>Try 720p, or turn on Safe mode. Chrome works best.</p><div class="acts"><button type="button" class="btn main" data-close>OK</button></div>`);
    }
  });
  $("mk-stop").addEventListener("click", () => { $("mk-stop").disabled = true; $("mk-status").textContent = "Stopping"; Exporter.cancel(); });
  $("making").addEventListener("cancel", (e) => e.preventDefault()); // the back key does not close it, Cancel does
  window.addEventListener("beforeunload", (e) => { if (Exporter.busy) { e.preventDefault(); e.returnValue = ""; } });

  // ================= tabs and keys =================
  function setTab(t) {
    ColorPick.close();
    tab = t;
    qa("[data-tab]").forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    qa("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== t; if (!p.hidden) p.scrollTop = 0; });
    if (t === "highlight") { toolHint(); usedUI(); }
    if (t === "timing") timingUI();
    if (t === "style") fillStyle();
    if (t === "export") exportUI();
    playerUI();
    undoUI();
    paint();
  }
  qa("[data-tab]").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));

  document.addEventListener("keydown", (e) => {
    if (!P || !Player.ready || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    const el = document.activeElement;
    if (el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && el.type === "text"))) return;
    if (e.code === "Space") { e.preventDefault(); if (el && el.blur) el.blur(); loose(); Player.toggle(); }
    else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
      if (el && el.type === "range" && el.id !== "scrub") return;
      e.preventDefault();
      loose();
      Player.seek(Player.time + (e.shiftKey ? 5 : 1) * (e.code === "ArrowLeft" ? -1 : 1));
    }
  });

  // ================= start =================
  setTool("highlight");
  setColor(color);
  fontsUI();
  list();
  window.addEventListener("storage", (e) => { if (e.key === "ihh_projects" && !P) list(); }); // changed in another tab
  if (document.fonts && document.fonts.load) document.fonts.load("bold 40px jost", "Bars").then(() => { samples(); if (P) redraw(); }, samples); else samples();
  const web = document.createElement("link"); // the other fonts come from Google Fonts
  web.rel = "stylesheet";
  web.href = StyleKit.FONTS_URL;
  web.onload = () => { if (P) StyleKit.ensureFont(P.settings).then(redraw); };
  document.head.appendChild(web);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // the one from the time when the site was at /rhymes/. It holds no projects.
    if (!location.pathname.startsWith("/rhymes/")) navigator.serviceWorker.getRegistrations().then((l) => l.forEach((r) => { if (new URL(r.scope).pathname === "/rhymes/") r.unregister(); })).catch(() => {});
  }
})();
