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
  let sel = null, what = null; // Timing: the highlight or line that is open, and what gets its times there ("highlights" or "lines", null: not chosen yet)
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
        <div class="proj-text"><h3>${esc(p.title)}</h3><p><span>${p.format === "tall" ? "9:16" : "16:9"}</span><span>${!n ? "No highlights yet" : Stage.still(p) ? n + (n === 1 ? " highlight" : " highlights") : t + " of " + n + " timed"}</span><span>${ago(p.updatedAt)}</span></p></div>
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
  $("tutorial").addEventListener("click", () => Tutorial.open());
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
    tappedAt = null; fixing = false;
    P = p; undo = []; redo = []; kfUndo = []; kfRedo = []; before = []; sel = aim = what = null; lastAt = -1; moved = hold = null; asItems = itemsOf = null; stylesBefore = []; drag = null; dirty = false;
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
    if (!kept("ihh_howto")) { keep("ihh_howto", "1"); Tutorial.first("highlight"); } // once. The ? in Highlight shows it again
    $("nosong").textContent = "Opening the project";
    Store.song(p.id).catch((e) => console.warn("The song could not be read:", e)).then((f) => { if (P === p && !Player.ready) return f ? loadSong(f, false) : goSilent(); });
    if (p.settings.bg.type === "photo") Store.photo(p.id).then((f) => f && showPhoto(p, f)).catch((e) => console.warn("The photo could not be read:", e));
  }
  function closeProject() {
    ColorPick.close();
    flush();
    Player.unload();
    Player.speed(1);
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
    CopyLines.close();
    if (P && !Exporter.busy) closeProject();
    else if (P) history.pushState({ ed: 1 }, ""); // a video is being made: stay here
  });
  $("title").addEventListener("input", () => { P.title = $("title").value.trim() || "Untitled"; save(); });
  $("title").addEventListener("keydown", (e) => { if (e.key === "Enter") $("title").blur(); });
  // every tab has a ? with the lessons about it
  qa("[data-help]").forEach((b) => b.addEventListener("click", () => {
    Player.pause();
    const moving = $("editor").querySelector('[data-acc="motion"] .acc-head').getAttribute("aria-expanded") === "true";
    Tutorial.open(...{
      lyrics: [["start", "copy"]], highlight: [["highlight", "syllables", "copy"], bySyl() ? "syllables" : null], timing: [["timing"], null, ofLines() ? 5 : 0],
      trim: [["trim"], null, Player.silent ? 2 : 0], style: [["style", "slides"], moving ? "slides" : null], export: [["export"]],
    }[tab]);
  }));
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
  const lastTime = (p) => Math.max(0, ...p.highlights.filter(Stage.timed).map((h) => h.startTime + (p.settings.wipe ? Stage.long(h) : 0)), ...p.points.map((k) => k.time), ...p.cues.map((c) => c.time + (c.len || 0)));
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
    $("trim-hint").textContent = silent ? "How long is the video?" : "Which part of the song is in the video?";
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
    if (tab === "timing") { padUI(); if (adv()) Timeline.draw(); }
    if (tab === "trim") qa('[data-pane="trim"] .nowt').forEach((b) => (b.textContent = clockText(t)));
    deckUI();
  }
  $("scrub").addEventListener("input", () => { scrubbing = true; loose(); const t = Player.from + (+$("scrub").value / 1000) * Player.length; if (tab === "timing" && !Player.playing) Player.scrub(t); else Player.seek(t); });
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
    if (hold) grow();
    if (!isFull() && ts - last < 31) { if (adv()) Timeline.draw(); return; }
    last = ts;
    clock();
    paint();
  }
  Player.watch(() => {
    if (!P) return;
    if (!Player.playing && hold && hold.playing) padUp(); // the song ended under the finger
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
    if (Player.playing || tab === "export" || (tab === "timing" && (ofLines() || P.allStart))) return "video";
    return tab === "timing" ? "ghost" : "all";
  }
  let asked = false;
  function paint() { // several changes at once are drawn once
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      if (!P) return;
      const n = page !== null && plan() ? Math.min(page, plan().units.length - 1) : null, u = demoU(), w = swapNow();
      spots = Stage.draw(ctx, cv.width, cv.height, { p: P, t: Player.time, shift, size, page: n, show: show(), demo: u, real: tab === "style", swap: w, selected: tab === "timing" && !Player.playing ? chosen() : null, cuts: bySyl() && !Player.playing && !isFull() ? Syllables.edges(P.lyrics) : null, drag: drag || (trial && tab === "highlight" ? { ranges: [[trial.startIdx, trial.endIdx]], color, type: kind() } : null) });
      if (!P.lyrics.trim()) {
        ctx.fillStyle = P.settings.textColor;
        ctx.textAlign = "center";
        ctx.font = "bold 32px jost, sans-serif";
        ctx.globalAlpha = 0.6;
        ctx.fillText("Your lyrics show up here", cv.width / 2, cv.height / 2 + 10);
        ctx.globalAlpha = 1;
      }
      if (u !== null || w) paint();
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
    if (all) woke.push(setTimeout(() => { samples(); mineSig = savedSig = null; seen = 0; if (P && adv()) Timeline.draw(); if (P) fillStyle(); }, 520)); // the small pictures in Style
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
  function kfChanged() { loose(); save(); if (tab === "export") exportUI(); if (tab === "timing") timingUI(); undoUI(); redraw(); }
  function kfStep(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify([P.points, P.cues]));
    [P.points, P.cues] = JSON.parse(from.pop());
    kfChanged();
  }
  $("kf-undo").addEventListener("click", () => kfStep(kfUndo, kfRedo));
  $("kf-redo").addEventListener("click", () => kfStep(kfRedo, kfUndo));

  // the slide or line that is looked at, or else the one that is on right now
  const unitNow = (M) => (page !== null ? Math.min(page, M.units.length - 1) : Math.max(0, Motion.on(M, Player.time)));
  const unitName = (i) => (P.settings.motion === "slides" ? "Slide " : "Line ") + (i + 1);

  let kfSig = "";
  function deckUI() {
    if (!Player.ready) return;
    const t = Player.time, M = plan(), scroll = P.settings.motion === "scroll", add = $("kf-add"), del = $("kf-del");
    let marks, here;
    $("kf-size").hidden = !scroll;
    $("kf-cue").hidden = scroll;
    $("deck").classList.toggle("nokf", !scroll && tab === "timing"); // Timing has the same arrows
    $("kf-undo").hidden = $("kf-redo").hidden = !scroll;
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
      add.textContent = P.settings.motion === "slides" ? "Set the slide times" : "Set the line times";
      add.disabled = !u;
      add.classList.remove("main");
      del.hidden = true;
      $("cue-text").textContent = u ? unitName(n) + " of " + M.units.length + ": " + u.text : "";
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
    const t = Player.time;
    if (P.settings.motion !== "scroll") return timeLines();
    const L = layout(), v = Stage.viewAt(P, L, t), k = Object.assign({ time: round(t), size: Math.round((size || v.size) * 1000) / 1000 }, Stage.placeOf(v.y + shift * L.k, L)), i = kfAt(t);
    kfRemember();
    if (i >= 0) { k.time = P.points[i].time; P.points[i] = k; } else P.points.push(k);
    P.points.sort((a, b) => a.time - b.time);
    kfChanged();
  });
  $("kf-del").addEventListener("click", () => {
    const i = kfAt(Player.time);
    if (i < 0) return;
    kfRemember();
    P.points.splice(i, 1);
    kfChanged();
  });
  function timeLines(first) { // goes to Timing, to the times of the slides or lines. first: the one to begin with
    what = "lines";
    setTab("timing");
    if (first) { aim = "u" + first.at; timingUI(); page = first.i; redraw(); }
  }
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
    sylUI();
    if (sel && !items().some((h) => h.id === sel)) sel = null;
    save();
    if (tab === "timing") timingUI();
    if (tab === "highlight") copyUI();
    undoUI();
    paint();
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(P.highlights));
    P.highlights = JSON.parse(from.pop());
    changed();
  }
  const steps = () => (ofLines() ? [kfUndo, kfRedo, kfStep] : [undo, redo, step]); // the times of lines go back together with the keyframes
  qa("[data-do]").forEach((b) => b.addEventListener("click", () => { const [u, r, go] = steps(); if (b.dataset.do === "undo") go(u, r); else go(r, u); }));
  function undoUI() { const [u, r] = steps(); qa("[data-do]").forEach((b) => (b.disabled = !(b.dataset.do === "undo" ? u : r).length)); $("clear-all").disabled = !P.highlights.length; }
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
  // the marks without what they have between a and b. Only a comma or a quote that is left over is no mark
  function without(a, b, type) {
    const out = [], real = (from, to) => /[\p{L}\p{N}]/u.test(P.lyrics.slice(from, to));
    P.highlights.forEach((h) => {
      if (!hits(h, a, b, type)) return out.push(h);
      const left = h.startIdx < a && real(h.startIdx, a);
      if (left) out.push(Object.assign({}, h, { endIdx: a }));
      if (h.endIdx > b && real(b, h.endIdx)) out.push(Object.assign({}, h, { id: left ? Store.uid() : h.id, startIdx: b }));
    });
    return out;
  }
  // New marks. What was there under them makes room, so two marks of a kind never lie on top of each other.
  function add(ranges, type) {
    remember();
    ranges.forEach(([a, b]) => { P.highlights = without(a, b, type).concat({ id: Store.uid(), type, startIdx: a, endIdx: b, color }); });
    changed();
  }

  function setTool(t) {
    tool = t;
    qa("#tools [data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === t));
    $("colors").classList.toggle("off", t === "clear");
    toolHint();
    if (P) { sylUI(); paint(); }
  }
  function toolHint() {
    const part = " For a part of it, <b>drag below the word</b>.", way = tool === "clear" ? "next to the words" : "up or down";
    const verb = bySyl() ? "<b>Tap a syllable</b> to " + (tool === "underline" ? "underline" : "highlight") + " it. The dotted lines show where they meet." : { highlight: "<b>Tap a word</b> to highlight it." + part, underline: "<b>Tap a word</b> to underline it." + part, clear: "<b>Tap a highlight</b> to remove it, or wipe over several." }[tool];
    $("tool-hint").innerHTML = verb + (P && P.settings.motion !== "scroll" ? " Swipe " + way + " for the next " + (P.settings.motion === "slides" ? "slide." : "line.") : " Drag " + way + " to scroll, pinch to zoom.");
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
  const marked = () => [...new Set(sorted(P.highlights).map((h) => h.color.toLowerCase()))];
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
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) * cv.width) / r.width, y: ((e.clientY - r.top) * cv.height) / r.height, k: Stage.dims(P)[0] / r.width, px: cv.width / r.width }; };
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
    // A tap or a drag? That is not known yet, so nothing is shown until the finger moves or is lifted.
    const tap = Stage.wordAt(spots, p.x, p.y, fs(), 20 * p.px, false), hit = bySyl() ? null : Stage.wordAt(spots, p.x, p.y, fs(), 26 * p.px, true);
    if (!tap && !hit) return;
    Object.assign(g, { mode: "mark", hit });
    if (tap) Object.assign(g, { word: tap.word, letter: Stage.letterAt(tap, p.x) });
    if (hit) g.a = g.b = Stage.letterAt(hit, p.x);
  });
  const dragged = (q) => [Math.min(q.a, q.b), Math.max(q.a, q.b) + 1]; // from the letter that was touched first to the one the finger is at, both included
  function showDrag() {
    drag = { ranges: [dragged(g)], color, type: kind() };
    paint();
  }
  // a tap on a letter: the part of the word it is in gets the color, up to the marks next to it
  function tapped(w, i) {
    const type = kind(), old = P.highlights.filter((h) => hits(h, i, i + 1, type));
    if (old.length) recolor(old); else add(free(w, type).filter(([a, b]) => a <= i && i < b), type);
  }
  const ofColor = (h) => h.color.toLowerCase() === color.toLowerCase();
  function recolor(old) { // marked already: a new color, the times stay
    if (old.every(ofColor)) return;
    remember();
    P.highlights = P.highlights.map((h) => (old.includes(h) ? Object.assign({}, h, { color }) : h));
    changed();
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
    if (g.mode === "mark" && !g.moved) {
      const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
      if (dy > 16 && dy > dx * 2) g.mode = "scroll"; // straight up or down is never a part of a word
      else if (dx < 8) return;
      else if (!g.hit) { // sideways, but there is nothing to drag
        g.mode = bySyl() ? "scroll" : "none";
        if (!bySyl()) toast("Drag below the word, not on it");
        else if (P.settings.motion === "scroll") toast("No need to drag. Just tap a syllable.");
      }
    }
    if (g.mode === "mark") {
      // a drag stays inside the word it began on; only the sideways position counts
      const b = Stage.letterAt(g.hit, p.x);
      if (!g.moved || b !== g.b) { g.moved = true; g.b = b; showDrag(); }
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
      if (q.moved) add([dragged(q)], kind());
      else if (!q.word) { /* below a word, and not moved */ }
      else if (bySyl()) tapSyllable(q.word, q.letter); else tapped(q.word, q.letter);
    } else if (q.mode === "scroll" && !q.moved && tab === "timing") {
      const p = at(e), m = ofLines() ? [] : Stage.marksAt(spots, P.highlights, p.x, p.y, fs()), on = ofLines() && Stage.wordAt(spots, p.x, p.y, fs(), 20 * p.px, false);
      if (on) { const M = plan(), u = M && M.units.find((x) => (M.mode === "slides" ? x.slide.lines : [x.line]).some((l) => l.rows.includes(on.line))); Player.pause(); if (u) select("u" + u.at, true); }
      if (m.length) { const h = m[m.length - 1]; Player.pause(); if (mode === "advanced" && !Stage.timed(h)) { aim = h.id; sel = null; timingUI(); } else select(h.id, true); }
    } else if (q.mode === "scroll" && q.moved && P.settings.motion !== "scroll" && !off) {
      const dx = e.clientX - q.x0, dy = e.clientY - q.y0;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 30) goUnit((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1);
    }
    paint();
  }
  cv.addEventListener("pointerup", (e) => up(e, false));
  cv.addEventListener("pointercancel", (e) => up(e, true));
  // when a tap opened a pop-up, the click that follows it must not land in there and close it again
  cv.addEventListener("touchend", (e) => { if (e.cancelable && document.querySelector("dialog[open]")) e.preventDefault(); });

  // ================= syllables =================
  // syllables.js splits the words. While that is on, a tap takes one syllable and nothing is dragged.
  let split = false, tappedAt = null, fixing = false; // tappedAt: the letter that was tapped last, fixing: the next tap chooses the word to fix
  const bySyl = () => split && Syllables.ready && tab === "highlight" && tool !== "clear";
  async function setSplit(on, byHand) {
    $("syl-on").checked = on;
    if (on && !Syllables.ready) {
      $("syl-note").textContent = "Loading the word list";
      try { await Syllables.load(); } catch (e) { console.warn(e); toast("The word list did not load. Check your internet and try again."); $("syl-on").checked = false; }
      $("syl-note").textContent = $("syl-note").dataset.text;
    }
    split = $("syl-on").checked;
    fixing = false;
    if (byHand) keep("ihh_syllables", split ? "1" : "0");
    if (!P) return;
    if (split && byHand && tool === "clear") setTool("highlight");
    toolHint(); sylUI(); paint();
    if (split && byHand && !kept("ihh_howsyl")) { keep("ihh_howsyl", "1"); Tutorial.first("syllables"); } // once, like the first lesson
  }
  $("syl-note").dataset.text = $("syl-note").textContent;
  $("syl-on").addEventListener("change", () => setSplit($("syl-on").checked, true));

  const around = (i) => { let a = i, b = i; while (a > 0 && !/\s/.test(P.lyrics[a - 1])) a--; while (b < P.lyrics.length && !/\s/.test(P.lyrics[b])) b++; return [a, b]; };
  function tapSyllable(w, i) {
    tappedAt = i;
    if (fixing) { fixing = false; sylUI(); return fixWord(i); }
    take(Syllables.at(P.lyrics, w.startIdx, w.endIdx, i));
    sylUI();
  }
  function take([a, b]) { // one syllable gets the color
    const type = kind(), l = P.highlights.filter((h) => hits(h, a, b, type)), same = l.filter((h) => h.startIdx === a && h.endIdx === b);
    if (same.length) recolor(same);
    else if (!l.some((h) => h.startIdx <= a && h.endIdx >= b && ofColor(h))) add([[a, b]], type);
  }
  // Under the switch: the word that was tapped last, in pieces that can be tapped too (they are bigger than in the video), and Fix.
  function sylUI() {
    $("syl-row").hidden = !split || tool === "clear";
    $("syl-note").hidden = split; // on a phone the colors need the room
    $("color-lab").hidden = !$("syl-row").hidden;
    if ($("syl-row").hidden) return;
    const w = !fixing && tappedAt !== null && /\S/.test(P.lyrics[tappedAt] || "") ? around(tappedAt) : null, type = kind();
    $("syl-word").innerHTML = !w ? '<span class="hint">' + (fixing ? "Now tap the word that is split wrong." : "Tap a syllable in the video.") + "</span>"
      : Syllables.inWord(P.lyrics, w[0], w[1]).map(([a, b]) => {
        const h = P.highlights.find((x) => x.type === type && x.startIdx <= a && x.endIdx >= b);
        return `<button type="button" data-a="${a}" data-b="${b}" aria-pressed="${!!h}"${h ? ` style="background:${h.color};color:${StyleKit.textOn(h.color)}"` : ""}>${esc(P.lyrics.slice(a, b))}</button>`;
      }).join("");
    $("syl-fix").classList.toggle("main", fixing);
  }
  $("syl-word").addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const r = [+b.dataset.a, +b.dataset.b], type = kind();
    Player.pause();
    if (!P.highlights.some((h) => h.type === type && h.startIdx <= r[0] && h.endIdx >= r[1] && ofColor(h))) return take(r);
    remember(); // it has this color already: off again
    P.highlights = without(r[0], r[1], type);
    changed();
  });
  $("syl-fix").addEventListener("click", () => {
    Player.pause();
    if (!fixing && tappedAt !== null && /\S/.test(P.lyrics[tappedAt] || "")) return fixWord(tappedAt);
    fixing = !fixing;
    sylUI();
  });

  // A word that is split wrong: a tap between two letters splits there, a tap on a gap joins the two sides. It is kept for all projects.
  function fixWord(i) {
    const text = P.lyrics, [from, to] = around(i), here = Syllables.read(text).filter((t) => t.start >= from && t.start < to), t = here.find((x) => i >= x.start && i < x.start + x.raw.length) || here[0];
    if (!t) { toast("Only words in English letters are split."); return; }
    const w = t.w, now = Syllables.cutsOf(w, t.lang), auto = Syllables.auto(w, t.lang), a = text.lastIndexOf("\n", t.start - 1) + 1, line = text.slice(a).split("\n")[0];
    let cuts = now.slice();
    const d = Popups.open(`<h2>Fix the syllables</h2><p class="fix-line">${esc(line.slice(0, t.start - a))}<b>${esc(t.raw)}</b>${esc(line.slice(t.start - a + t.raw.length))}</p>
      <div class="fix-word" id="fix-word"></div><p class="hint" id="fix-hint" role="status"></p>
      <div class="acts"><button type="button" class="btn" id="fix-auto">Automatic</button><button type="button" class="btn main" id="fix-save">Save</button></div>
      <button type="button" class="link center" data-close>Cancel</button>`);
    const box = d.querySelector("#fix-word"), hint = (m) => (d.querySelector("#fix-hint").textContent = m || "Tap between two letters to split there. Tap a gap to join the two sides.");
    const draw = () => {
      const e = [0, ...cuts, w.length];
      box.innerHTML = e.slice(1).map((b, n) => "<span>" + Array.from({ length: b - e[n] }, (_, k) => `<i data-i="${e[n] + k}">${esc(t.raw.slice(Syllables.place(t, e[n] + k), Syllables.place(t, e[n] + k + 1)))}</i>`).join("") + "</span>").join("");
      box.style.fontSize = Math.max(20, Math.min(54, (box.clientWidth - 24 - cuts.length * 14) / (Math.max(3, t.raw.length) * 0.66))) + "px";
      d.querySelector("#fix-auto").disabled = String(cuts) === String(auto);
      d.querySelector("#fix-save").disabled = String(cuts) === String(now);
    };
    box.addEventListener("click", (e) => { // the gap that is nearest to the finger
      let c = 0, far = Infinity;
      const l = [...box.querySelectorAll("i")];
      l.forEach((el, k) => { const x = k && Math.abs(e.clientX - (el.getBoundingClientRect().left + l[k - 1].getBoundingClientRect().right) / 2); if (k && x < far) { far = x; c = k; } });
      if (!c) return;
      hint();
      if (cuts.includes(c)) cuts = cuts.filter((x) => x !== c);
      else {
        const next = cuts.concat(c).sort((x, y) => x - y), n = next.indexOf(c), says = (x, y) => Syllables.says(w.slice(x, y));
        // every piece needs a vowel. Without one, the gap next to it moves here instead: kah|aani -> ka|haani
        if (!says(next[n - 1] || 0, c)) { if (!n) return hint("Every syllable needs a vowel."); next.splice(n - 1, 1); }
        else if (!says(c, next[n + 1] || w.length)) { if (n === next.length - 1) return hint("Every syllable needs a vowel."); next.splice(n + 1, 1); }
        cuts = next;
      }
      draw();
    });
    d.querySelector("#fix-auto").addEventListener("click", () => { cuts = auto.slice(); hint(); draw(); });
    d.querySelector("#fix-save").addEventListener("click", () => {
      const was = Syllables.read(text), ok = Syllables.fix(w, t.lang, cuts), moved = refit(was, t, i);
      Popups.close();
      if (moved) changed(); else { sylUI(); paint(); }
      toast(ok ? "“" + t.raw + "” is split this way in all your projects now" : "The storage of this browser is full, so this is not kept for next time.");
    });
    hint();
    draw();
  }
  // Highlights that were exactly one old syllable of this word get the new ones. The one that was tapped gets only the syllable under the finger.
  function refit(was, t, i) {
    const now = Syllables.read(P.lyrics), out = [], seen = new Set();
    let n = 0;
    const said = (y) => y[0] + Math.max(0, P.lyrics.slice(y[0], y[1]).toLowerCase().search(/[aeiou]|y(?![aeiou])/)); // the vowel of a syllable
    P.highlights.forEach((h) => {
      const k = was.findIndex((x) => x.w === t.w && x.lang === t.lang && x.syls.some((y) => y[0] === h.startIdx && y[1] === h.endIdx)), l = k < 0 ? [] : now[k].syls;
      let to = [[h.startIdx, h.endIdx]];
      if (k >= 0 && !l.some((y) => y[0] === h.startIdx && y[1] === h.endIdx)) {
        const tap = was[k].start === t.start && i >= h.startIdx && i < h.endIdx && l.find((y) => i >= y[0] && i < y[1]), both = (y) => Math.min(y[1], h.endIdx) - Math.max(y[0], h.startIdx);
        to = tap ? [tap] : l.filter((y) => said(y) >= h.startIdx && said(y) < h.endIdx);
        if (!to.length) to = [l.slice().sort((x, y) => both(y) - both(x))[0]];
        n++;
      }
      to.forEach(([a, b], m) => {
        const key = [h.type, a, b].join();
        if (seen.has(key)) return;
        seen.add(key);
        const c = Object.assign({}, h, { startIdx: a, endIdx: b });
        out.push(m ? Object.assign(noTime(c), { id: Store.uid() }) : c);
      });
    });
    if (n) { remember(); P.highlights = out; }
    return n;
  }

  // ================= lyrics =================
  function newText(to, cursor) { // -> what changed
    tappedAt = null;
    const from = P.lyrics, e = TextMap.diff(from, to, cursor), move = (l) => TextMap.move(l, e, to);
    P.highlights = move(P.highlights);
    [undo, redo].forEach((st) => st.forEach((s, i) => (st[i] = JSON.stringify(move(JSON.parse(s)))))); // undo must not bring back old places
    // slide times, slide starts and keyframes stay with their lines
    const seen = new Set(), starts = [0];
    P.cues = P.cues.map((c) => Object.assign({}, c, { at: TextMap.line(c.at, e, to) })).filter((c) => c.at >= 0 && !seen.has(c.at) && seen.add(c.at));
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
    return e;
  }
  lyrics.addEventListener("input", (ev) => {
    const e = newText(lyrics.value, lyrics.selectionStart), c = CopyLines.clip;
    // pasted text that was copied here brings its highlights along
    const at = c && c.marks.length && ev.inputType === "insertFromPaste" ? e.newEnd - c.text.length : -1;
    if (at >= 0 && at <= e.start && P.lyrics.slice(at, e.newEnd) === c.text) putMarks([{ at, len: c.text.length, marks: c.marks }]);
    copyUI();
  });
  ["copy", "cut"].forEach((n) => lyrics.addEventListener(n, () => { const a = lyrics.selectionStart, b = lyrics.selectionEnd; if (b > a) { CopyLines.take(P, [[a, b]]); setTimeout(copyUI, 0); } }));

  // ---- copying lines with their highlights: copylines.js has the screen for it ----
  // Puts copied highlights on the text that is there: [{ at, len, marks }]. What was highlighted there makes way. One undo step.
  // from: the song time where the first one starts, when the times come along. -> how many times did not fit
  function putMarks(places, from) {
    remember();
    let list = P.highlights, missed = 0;
    places.forEach((q) => {
      list = list.filter((h) => h.endIdx <= q.at || h.startIdx >= q.at + q.len);
      q.marks.forEach((m) => {
        const h = { id: Store.uid(), type: m.type === "underline" ? "underline" : "highlight", startIdx: q.at + m.s, endIdx: q.at + m.e, color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#FF007F" };
        if (Anims.has(m.fx)) h.fx = m.fx;
        if (from != null && m.t != null) {
          const f = Timing.fit(list, from + m.t, m.len || P.settings.wipeLen, Player.from, Player.to);
          if (f && Math.abs(f.start - from - m.t) < 0.006) { h.startTime = f.start; h.animDuration = f.len; } else missed++;
        }
        list = list.concat(h);
      });
    });
    P.highlights = list;
    changed();
    return missed;
  }
  CopyLines.setup({
    project: () => P, ready: () => Player.ready, now: () => fmt(Player.time), putMarks,
    chosen: () => (tab === "lyrics" ? [lyrics.selectionStart, lyrics.selectionEnd] : [0, 0]),
    closed: () => copyUI(),
    insert(at, text, marks, timed, empty) {
      const mineP = P, was = JSON.stringify([P.lyrics, P.highlights, P.cues, P.cuts, P.points]), old = P.lyrics, first = empty || !old.slice(0, at).trim();
      const base = first ? 0 : at, rest = empty ? "" : old, ins = first ? text + (rest ? "\n" : "") : "\n" + text, next = rest.slice(0, base) + ins + rest.slice(base);
      newText(next, base + ins.length);
      lyrics.value = next;
      const missed = putMarks([{ at: first ? 0 : at + 1, len: text.length, marks }], timed ? Player.time : null);
      const h = P.highlights.find((x) => x.startIdx >= (first ? 0 : at + 1));
      if (h) { lookAt(h); paint(); }
      copyUI();
      return { missed, back() {
        if (P !== mineP || P.lyrics !== next) { toast("The lyrics changed since then, so this cannot be undone."); return; }
        [P.lyrics, P.highlights, P.cues, P.cuts, P.points] = JSON.parse(was);
        lyrics.value = P.lyrics;
        undo = []; redo = []; kfUndo = []; kfRedo = [];
        loose(); changed(); redraw(); copyUI();
      } };
    },
  });
  let noAgain = null; // the project where the note about lines that come back was closed
  function copyUI() {
    if (!P) return;
    const n = CopyLines.lines, same = tab === "highlight" && noAgain !== P.id ? CopyLines.repeats(P).length : 0;
    qa("[data-paste]").forEach((b) => { b.hidden = !n; b.querySelector("span").textContent = "Paste " + n + (n === 1 ? " line" : " lines"); });
    $("again").hidden = !same;
    $("again").querySelector("b").textContent = same === 1 ? "One line comes back without highlights" : same + " lines come back without highlights";
  }
  qa("[data-copy]").forEach((b) => b.addEventListener("click", () => { Player.pause(); CopyLines.open(); }));
  qa("[data-paste]").forEach((b) => b.addEventListener("click", () => { Player.pause(); CopyLines.openPaste(); }));
  $("again-no").addEventListener("click", () => { noAgain = P.id; copyUI(); });
  $("again-go").addEventListener("click", () => { const l = CopyLines.repeats(P); putMarks(l); toast(l.length === 1 ? "One more line highlighted" : l.length + " more lines highlighted"); });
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
  // Two things get their times here, with the same buttons, list and timeline: the highlights, and the slides or lines of the
  // lyrics when those do not scroll. A line is written like a highlight then, so everything below works for both (`items`).
  const ofLines = () => tab === "timing" && what === "lines";
  const noun = (n) => (!ofLines() ? "highlight" : P.settings.motion === "slides" ? "slide" : "line") + (n === 1 ? "" : "s");
  let asItems = null, itemsOf = null;
  function items() {
    const M = ofLines() ? plan() : null;
    if (!ofLines()) return P.highlights;
    if (M !== itemsOf || !asItems) {
      itemsOf = M;
      asItems = !M ? [] : M.units.map((u) => {
        const end = P.lyrics.indexOf("\n", u.at), h = { id: "u" + u.at, unit: u, type: "highlight", color: "#E4E4E8", startIdx: u.at, endIdx: end < 0 ? P.lyrics.length : end };
        return u.time === null ? h : Object.assign(h, { startTime: u.time, animDuration: u.len });
      });
    }
    return asItems;
  }
  function setItems(l) {
    if (!ofLines()) { P.highlights = l; return; }
    const here = new Set(l.map((x) => x.startIdx)); // the times of lines that do not count in this movement are kept
    P.cues = P.cues.filter((c) => !here.has(c.at)).concat(l.filter(Stage.timed).map((x) => ({ at: x.startIdx, time: x.startTime, len: round(Stage.long(x)) }))).sort((a, b) => a.time - b.time);
  }
  const undoPoint = () => (ofLines() ? kfRemember() : remember());
  const sorted = (l) => l.slice().sort((a, b) => a.startIdx - b.startIdx || (a.type < b.type ? -1 : 1));
  const order = () => sorted(items());
  const word = (h) => P.lyrics.slice(h.startIdx, h.endIdx);
  const chosen = () => items().find((h) => h.id === sel) || null;
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let auto = kept("ihh_next") === "1", mode = kept("ihh_timing") === "advanced" ? "advanced" : "simple";
  $("t-auto").checked = auto;
  $("t-auto").addEventListener("change", () => { auto = $("t-auto").checked; keep("ihh_next", auto ? "1" : "0"); });
  const adv = () => tab === "timing" && mode === "advanced";
  // The keyframes make room for the times of the highlights, unless they are wanted here too.
  $("t-kf").addEventListener("change", () => { $("editor").classList.toggle("kfopen", $("t-kf").checked); });

  const startRow = (h, on) => `<div class="when" data-row="start"><span class="lab">Starts</span>
    <button type="button" class="btn" data-n="-0.05" aria-label="Starts a little earlier"${on ? "" : " disabled"}>−</button>
    <input type="text" inputmode="decimal" class="tin" placeholder="Not set" value="${on ? fmt(h.startTime) : ""}" aria-label="Starts at" autocomplete="off">
    <button type="button" class="btn" data-n="0.05" aria-label="Starts a little later"${on ? "" : " disabled"}>+</button>
    <button type="button" class="btn main" data-set>Set <b class="nowt">${fmt(Player.time)}</b></button></div>`;
  // how long the animation takes, and in small letters when that makes it end
  const lengthRow = (h, on) => {
    const v = lengthOf(h), end = on ? h.startTime + v : 0;
    return `<div class="grp len" data-row="length"><span class="lab">${h.unit ? "Takes this long to come in" : "Animation length"}</span><div class="when">
    <button type="button" class="btn" data-n="-0.1" aria-label="Shorter">−</button>
    <input type="text" inputmode="decimal" class="tin" value="${v.toFixed(2)} s" aria-label="Length in seconds" autocomplete="off">
    <button type="button" class="btn" data-n="0.1" aria-label="Longer">+</button>
    <small>${on ? "Ends at " + fmt(end) + (end > Player.to + 0.005 ? ", after the video" : "") : "Set the start to see when it ends"}</small></div>
    ${items().some((x) => lengthOf(x) !== v) ? '<button type="button" class="link start" data-a="all">Use this length for all ${noun()}</button>' : ""}</div>`;
  };
  const fxOptions = (h) => `<option value="">Same as all: ${Anims.nameOf(P.settings.anim)}</option>` + Anims.LIST.map(([v, n]) => `<option value="${v}"${h.fx === v ? " selected" : ""}>${n}</option>`).join("");
  const usesLength = (h) => h.unit ? Stage.timed(h) : (h.fx || P.settings.anim) !== "none" || P.settings.after !== "stay";

  const noTimes = () => P.highlights.length && Stage.still(P); // no highlight needs a time
  function timingUI() {
    const move = P.settings.motion, n = P.highlights.length, some = P.highlights.filter(Stage.timed).length;
    if (move === "scroll") what = "highlights"; else if (!what) what = noTimes() || !n ? "lines" : "highlights";
    const lines = ofLines(), l = order(), done = l.filter(Stage.timed).length, big = mode === "advanced";
    // on top: highlights or lines, and "from the start"
    $("t-what").hidden = move === "scroll";
    $("t-what").lastElementChild.textContent = move === "slides" ? "Slides" : "Lines";
    pickOn("#t-what", what);
    $("t-zero-row").hidden = lines || !n;
    $("t-zero-row").parentNode.classList.toggle("two", move !== "scroll");
    $("t-zero").checked = P.allStart;
    $("t-zero-note").textContent = move === "lines" ? "0 seconds for each, they come with their line" : "0 seconds for each, so they are always there";
    const note = !n ? "" : lines ? (move !== "lines" ? "" : noTimes() ? "The highlights come in with their line." : some + " of " + n + (n === 1 ? " highlight has its" : " highlights have their") + ' own time. <button type="button" class="link" id="t-with">Let all come with their line</button>')
      : P.allStart ? "Nothing to set here. Switch it off to give every highlight its own time." : move === "lines" && !some ? "Without any times, highlights come in with their line." : "";
    $("t-note").hidden = !note;
    $("t-note").innerHTML = note;
    if (!lines && P.allStart && n) { $("t-empty").hidden = $("t-body").hidden = true; settle(); return; }
    const why = !l.length ? (lines ? "Add the lyrics first. Then set here when each part comes in." : "Highlight some words first. Then set here when each one shows up.") : !Player.ready ? "The song is being opened." : "";
    $("t-empty").hidden = !why;
    $("t-empty").innerHTML = why && `<p>${why}</p>` + (l.length ? "" : `<button type="button" class="btn main" id="t-go">Go to ${lines ? "Lyrics" : "Highlight"}</button>`);
    $("t-body").hidden = !!why;
    settle();
    if (why) { if (!l.length) $("t-go").addEventListener("click", () => setTab(lines ? "lyrics" : "highlight")); return; }
    pickOn("#t-mode", mode);
    pickOn("#t-anims", P.settings.anim);
    $("t-speed").textContent = Player.rate + "×";
    $("t-adv").hidden = !big;
    $("t-list").hidden = $("t-auto-row").hidden = big;
    $("t-clear").hidden = !done;
    $("t-kf-row").hidden = move !== "scroll";
    $("t-anim").hidden = lines; // that strip is about highlights
    if (lines) $("t-strip").hidden = true; else $("t-strip").hidden = $("t-anim").getAttribute("aria-expanded") !== "true";
    nextUI();
    blockUI();
    if (big) {
      const n = Timing.overlaps(items());
      $("t-fix").hidden = !n;
      $("t-fix").firstElementChild.textContent = (n === 1 ? "Two " : "Some ") + noun() + " overlap.";
      Timeline.draw();
      return;
    }
    const soon = nextUp();
    let latest = -1;
    $("t-list").innerHTML = l.map((h, i) => {
      const on = Stage.timed(h), open = h.id === sel, time = on ? fmt(h.startTime) : lines && !i ? "From the start" : "Not set", early = lines && on && h.startTime < latest - 0.005;
      if (on) latest = Math.max(latest, h.startTime);
      return `<div class="hl${open ? " open" : ""}${soon && soon.id === h.id ? " soon" : ""}" data-id="${h.id}">
        <button type="button" class="hl-head" aria-expanded="${open}">${lines ? `<em>${i + 1}</em>` : `<i class="${h.type}" style="--c:${h.color}"></i>`}<b>${esc(word(h))}</b><span class="${on ? "" : "off"}">${time}</span></button>
        ${open ? `<div class="hl-body">${startRow(h, on)}${early ? '<small class="early">This is earlier than the one above it.</small>' : ""}${usesLength(h) ? lengthRow(h, on) : ""}
          ${lines ? "" : `<label class="pick side"><span class="lab">Animation</span><select data-fx>${fxOptions(h)}</select></label>`}
          <div class="hl-row"><button type="button" class="btn" data-a="play"${on ? "" : " disabled"}>Play</button><button type="button" class="btn" data-a="clear"${on ? "" : " disabled"}>Clear time</button><button type="button" class="btn" data-a="next"${i < l.length - 1 ? "" : " disabled"}>Next</button></div></div>` : ""}
      </div>`;
    }).join("");
  }
  // brings the words of a highlight into the picture
  function lookAt(h) {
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
  // opens one in the list and brings it into view, in the list and on the picture
  function select(id, fromPreview) {
    sel = id;
    timingUI();
    const h = chosen(), row = $("t-list").querySelector(".open");
    if (row && mode === "simple") row.scrollIntoView({ block: "nearest" });
    if (h && mode === "advanced" && Stage.timed(h) && fromPreview) Timeline.glide(h.startTime);
    if (h && !fromPreview && !Player.playing) lookAt(h);
    paint();
  }
  const goNext = () => { const l = order(), h = l[l.findIndex((x) => x.id === sel) + 1]; if (h) select(h.id); };

  // Its own length, or the one a highlight without a time will get.
  const newLength = () => (ofLines() ? P.settings.slideDur : P.settings.wipeLen);
  const lengthOf = (h) => (Stage.timed(h) || h.animDuration ? Stage.long(h) : newLength());
  const put = (test, f) => { undoPoint(); setItems(items().map((x) => (test(x) ? Object.assign({}, x, f(x)) : x))); changed(); };
  const noTime = (x) => { const n = Object.assign({}, x); delete n.startTime; delete n.animDuration; return n; };
  // The length stays when the start moves, so the end moves along.
  function setStart(t) {
    const h = chosen();
    if (h) put((x) => x === h, () => ({ startTime: round(Math.min(Player.to, Math.max(Player.from, t))), animDuration: lengthOf(h) }));
  }
  function setLength1(v) {
    const h = chosen();
    if (h) put((x) => x === h, () => ({ animDuration: round(Math.min(60, Math.max(0.05, v))) }));
  }
  function lengthForAll(v) {
    undoPoint();
    if (ofLines()) P.settings.slideDur = v; else P.settings.wipeLen = v; // also for the ones that get their time later
    setItems(items().map((x) => Object.assign({}, x, { animDuration: v })));
    if (mode === "advanced") setItems(Timing.untangle(items()));
    changed();
    toast("Every " + noun(1) + " now takes " + v.toFixed(2) + " s" + (mode === "advanced" && items().some((h) => Stage.timed(h) && h.animDuration < v - 0.002) ? ", or less where the next one is close" : ""));
  }
  function listen(h) { loose(); Player.pause(); Player.seek(h.startTime - 1); Player.play(); }
  $("t-list").addEventListener("click", (e) => {
    const box = e.target.closest(".hl"), b = e.target.closest("button");
    if (!box || !b || b.disabled) return;
    if (b.classList.contains("hl-head")) { if (sel === box.dataset.id) { sel = null; timingUI(); paint(); } else select(box.dataset.id); return; }
    const h = chosen(), row = b.closest("[data-row]");
    if (b.dataset.n) { if (row.dataset.row === "start") setStart(h.startTime + +b.dataset.n); else setLength1(lengthOf(h) + +b.dataset.n); }
    else if (b.dataset.set !== undefined) { setStart(Player.heard); if (auto) goNext(); }
    else if (b.dataset.a === "all") lengthForAll(lengthOf(h));
    else if (b.dataset.a === "play") listen(h);
    else if (b.dataset.a === "next") goNext();
    else if (b.dataset.a === "clear") { undoPoint(); setItems(items().map((x) => (x === h ? noTime(x) : x))); changed(); }
  });
  function typedTime(txt, start) { // what was typed as a start or a length. null: it is not a time
    const t = start ? parse(txt) : parseFloat(txt.replace(",", "."));
    if (start ? !isNaN(t) : t > 0) return t;
    if (txt) toast(start ? "Write the time like 0:12.50" : "Write the length in seconds, like 0.5");
    return null;
  }
  $("t-list").addEventListener("change", (e) => {
    if (e.target.dataset.fx !== undefined) return ownFx(e.target.value);
    const row = e.target.closest("[data-row]");
    if (!row) return;
    const start = row.dataset.row === "start", t = typedTime(e.target.value.trim(), start);
    if (t === null) timingUI(); else if (start) setStart(t); else setLength1(t);
  });
  $("t-body").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("tin")) e.target.blur(); });
  function ownFx(v) {
    const h = chosen();
    if (!h) return;
    remember();
    P.highlights = P.highlights.map((x) => { if (x !== h) return x; const n = Object.assign({}, x); if (v) n.fx = v; else delete n.fx; return n; });
    changed();
    demo();
  }

  // ---- the next highlight: the Place button, tapped or held while the song plays ----
  let aim = null, lastAt = -1; // chosen by hand with the arrows; or the first one after the one that was placed last
  // the first line is there from the start, so it does not have to get a time
  const waiting = () => { const l = order(); return l.filter((h, i) => !Stage.timed(h) && (i || !h.unit || h.id === aim || !l.some(Stage.timed))); };
  function nextUp() {
    if (!P) return null;
    const l = waiting();
    return l.find((h) => h.id === aim) || l.find((h) => h.startIdx >= lastAt) || l[0] || null;
  }
  // the line of a highlight with the highlight in its color
  function inLine(h) {
    if (h.unit) return "<b>" + esc(word(h)) + "</b>";
    const a = P.lyrics.lastIndexOf("\n", h.startIdx - 1) + 1, b = P.lyrics.indexOf("\n", h.endIdx), end = b < 0 ? P.lyrics.length : b;
    let from = a;
    if (h.startIdx - a > 16) { from = P.lyrics.indexOf(" ", h.startIdx - 16) + 1; if (from <= a || from > h.startIdx) from = h.startIdx; }
    const c = h.type === "underline" ? `border-bottom:3px solid ${h.color}` : `background:${h.color};color:${StyleKit.textOn(h.color)}`;
    return (from > a ? "… " : "") + esc(P.lyrics.slice(from, h.startIdx)) + `<b style="${c}">${esc(word(h))}</b>` + esc(P.lyrics.slice(h.endIdx, end));
  }
  function nextUI() {
    const h = nextUp(), l = waiting(), n = items().length;
    $("n-count").textContent = h ? "Next, " + (n - l.length) + " of " + n + " done" : n === 1 ? "The " + noun(1) + " has a time" : "All " + n + " " + noun() + " have a time";
    $("n-line").innerHTML = h ? inLine(h) : "Tap a " + (mode === "advanced" ? "block" : ofLines() ? noun(1) : "word") + " to change it.";
    $("n-prev").disabled = $("n-next").disabled = l.length < 2;
    $("n-pad").disabled = !h;
    $("t-next").classList.toggle("done", !h);
    padUI();
  }
  const keys = window.matchMedia("(hover: hover) and (pointer: fine)").matches ? " On a keyboard: F." : "";
  function padUI() {
    const t = Player.playing ? "Tap when you hear it" : "Place at " + fmt(Player.time);
    if ($("n-pad").textContent !== t) $("n-pad").textContent = t;
    const hint = Player.playing ? (ofLines() ? "One tap when each " + noun(1) + " begins. Hold it and it comes in slower." : "Hold it for as long as the word lasts.") + keys : mode === "advanced" ? "Or tap the top row where it should go." : "Press play and tap along, one tap for each " + noun(1) + "." + keys;
    if ($("n-hint").textContent !== hint) $("n-hint").textContent = hint;
  }
  const skipTo = (d) => { const l = waiting(), i = l.indexOf(nextUp()); if (i < 0) return; aim = l[(i + d + l.length) % l.length].id; timingUI(); if (!Player.playing) { lookAt(nextUp()); paint(); } const s = $("t-list").querySelector(".soon"); if (s && mode === "simple") s.scrollIntoView({ block: "nearest" }); };
  $("n-prev").addEventListener("click", () => skipTo(-1));
  $("n-next").addEventListener("click", () => skipTo(1));

  // Gives the next highlight a place. tapped: along with the song, so the one before makes room. -> its id
  function place(t, tapped) {
    const h = nextUp(), len = newLength();
    if (!h) { toast("All " + noun() + " have a time already."); return null; }
    let list = items(), f = Timing.fit(list, t, len, Player.from, Player.to);
    if (!f && tapped) {
      const k = Timing.blocks(list).filter((q) => q.a <= t && q.b > t).pop();
      if (k && t - k.a >= Timing.MIN) { list = list.map((x) => (x === k.h ? Object.assign({}, x, { animDuration: round(t - k.a) }) : x)); f = Timing.fit(list, t, len, Player.from, Player.to); }
      else if (k) f = Timing.fit(list, k.b, len, Player.from, Player.to);
    }
    if (!f) { toast("There is no room here. Move the line to a free place, or make a block shorter."); return null; }
    undoPoint();
    setItems(list.map((x) => (x.id === h.id ? Object.assign({}, x, { startTime: f.start, animDuration: f.len }) : x)));
    lastAt = h.startIdx; aim = null;
    sel = mode === "advanced" && !Player.playing ? h.id : null;
    changed();
    const s = mode === "simple" && $("t-list").querySelector(".soon");
    if (s) s.scrollIntoView({ block: "nearest" });
    return h.id;
  }
  let hold = null; // the block that grows while the button is held: { id, at }
  function padDown() {
    if (hold || !P || !Player.ready || $("t-body").hidden) return;
    const playing = Player.playing, id = place(Player.heard, true);
    if (!id) return;
    $("n-pad").classList.add("held");
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* no motor */ }
    hold = { id, at: performance.now(), playing };
  }
  function grow() { // called with every picture while the song plays
    if (!hold || performance.now() - hold.at < 240) return;
    const h = items().find((x) => x.id === hold.id);
    if (!h || Player.heard < h.startTime) return;
    const len = round(Math.min(Timing.limits(items(), h, Player.from, Player.to).hi, Math.max(h.startTime + Timing.MIN, Player.heard)) - h.startTime);
    hold.grew = true;
    setItems(items().map((x) => (x === h ? Object.assign({}, x, { animDuration: len }) : x)));
  }
  function padUp() {
    if (!hold) return;
    const q = hold;
    hold = null;
    $("n-pad").classList.remove("held");
    if (q.grew) { changed(); return; }
    const h = P && items().find((x) => x.id === q.id);
    if (h && !q.playing && !Player.playing && adv()) Timeline.glide(Math.min(Player.to, h.startTime + Stage.long(h))); // so the next one can follow at once
  }
  $("n-pad").addEventListener("pointerdown", (e) => { if (e.button > 0) return; e.preventDefault(); try { $("n-pad").setPointerCapture(e.pointerId); } catch (err) { /* old browser */ } padDown(); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => $("n-pad").addEventListener(n, padUp));
  $("n-pad").addEventListener("contextmenu", (e) => e.preventDefault());
  $("n-pad").addEventListener("click", (e) => { if (e.detail === 0) { padDown(); padUp(); } }); // from a keyboard or a screen reader

  // ---- the block that was tapped ----
  function blockUI() {
    const h = mode === "advanced" ? chosen() : null, on = h && Stage.timed(h);
    $("t-sel").hidden = !on;
    if (!on) return;
    $("b-fx").parentNode.hidden = !!h.unit;
    $("b-dot").className = h.type; $("b-dot").style.setProperty("--c", h.color);
    $("b-word").textContent = word(h);
    $("b-fx").innerHTML = fxOptions(h);
    blockNums(h);
  }
  function blockNums(h) {
    if (document.activeElement !== $("b-start")) $("b-start").value = fmt(h.startTime);
    if (document.activeElement !== $("b-len")) $("b-len").value = Stage.long(h).toFixed(2) + " s";
  }
  // a new start and length for the chosen block, as far as there is room
  function setBlock(start, len) {
    const h = chosen();
    if (!h) return;
    const s = Timing.move(items().map((x) => (x === h ? Object.assign({}, x, { animDuration: len }) : x)), Object.assign({}, h, { animDuration: len }), start, Player.from, Player.to);
    if (s === null) { toast("There is no room for that."); blockUI(); return; }
    put((x) => x === h, () => ({ startTime: s, animDuration: round(len) }));
  }
  function setEnds(a, b) { // the ends of the chosen block, without touching the others
    const h = chosen(), l = Timing.limits(items(), h, Player.from, Player.to), s = Math.max(l.lo, a), e = Math.min(l.hi, b);
    if (e - s < Timing.MIN - 0.001) { toast("There is no room for that."); blockUI(); return; }
    put((x) => x === h, () => ({ startTime: round(s), animDuration: round(e - s) }));
  }
  $("t-sel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-s]"), h = chosen();
    if (!b || !h) return;
    const s = b.dataset.s, len = Stage.long(h), end = h.startTime + len, t = Player.time;
    if (s === "play") listen(h);
    else if (s === "close") select(null);
    else if (s === "clear") { undoPoint(); setItems(items().map((x) => (x === h ? noTime(x) : x))); aim = h.id; sel = null; changed(); }
    else if (s === "start") setBlock(h.startTime + +b.dataset.n, len);
    else if (s === "len") setEnds(h.startTime, end + +b.dataset.n);
    else if (s === "here") { if (t < end - Timing.MIN && t >= Timing.limits(items(), h, Player.from, Player.to).lo - 0.002) setEnds(t, end); else setBlock(t, len); }
    else if (s === "end") { if (t <= h.startTime + Timing.MIN) { toast("Move the line to the right of its start first."); return; } setEnds(h.startTime, t); }
    else if (s === "fill") { const n = Timing.blocks(items(), h.id).find((q) => q.a >= end - 0.003); if (!n) { toast("There is no " + noun(1) + " after this one yet."); return; } setEnds(h.startTime, n.a); }
    else if (s === "all") lengthForAll(round(len));
  });
  $("b-start").addEventListener("change", () => { const t = typedTime($("b-start").value.trim(), true), h = chosen(); $("b-start").blur(); if (t === null || !h) blockUI(); else setBlock(t, Stage.long(h)); });
  $("b-len").addEventListener("change", () => { const t = typedTime($("b-len").value.trim(), false), h = chosen(); $("b-len").blur(); if (t === null || !h) blockUI(); else setEnds(h.startTime, h.startTime + t); });
  $("b-fx").addEventListener("change", () => ownFx($("b-fx").value));

  // ---- the timeline ----
  Timeline.setup($("tl"), {
    list: () => (P ? items() : []),
    blocks: () => (P ? Timing.blocks(items()) : []),
    selected: () => sel,
    next: nextUp,
    length: newLength,
    holding: () => !!hold,
    word,
    marks: () => { if (P && ofLines()) return noTimes() ? [] : P.highlights.filter(Stage.timed).map((h) => h.startTime); const M = P && plan(); return M ? M.units.filter((u) => u.time !== null).map((u) => u.time) : P ? P.points.map((k) => k.time) : []; },
    select: (id) => select(id),
    place(t) { if (nextUp()) place(t, false); else { toast("All " + noun() + " have a time already."); sel = null; timingUI(); } },
    change(id, start, len, fresh) {
      if (fresh) undoPoint();
      setItems(items().map((x) => (x.id === id ? Object.assign({}, x, { startTime: start, animDuration: len }) : x)));
      const h = chosen();
      if (h) blockNums(h);
      paint();
    },
    done: () => changed(),
  });
  $("tl-in").addEventListener("click", () => Timeline.zoom(1.5));
  $("tl-out").addEventListener("click", () => Timeline.zoom(1 / 1.5));
  $("t-fix").querySelector("button").addEventListener("click", () => { undoPoint(); setItems(Timing.untangle(items())); changed(); toast("Every " + noun(1) + " now ends before the next one starts"); });
  // where the timeline is: in Timing, or on wide screens under the picture, where there is more room for it
  const roomy = window.matchMedia("(min-width: 900px), (min-width: 600px) and (orientation: landscape)");
  function settle() {
    const on = adv() && !$("t-body").hidden, wide = on && roomy.matches, home = wide ? $("controls") : $("t-body");
    $("editor").classList.toggle("adv", on);
    $("editor").classList.toggle("intime", tab === "timing");
    if ($("t-adv").parentNode !== home) { if (wide) home.append($("t-adv")); else home.insertBefore($("t-adv"), $("t-next")); }
    if (wide || !on) $("t-adv").hidden = !on;
  }
  (roomy.addEventListener ? roomy.addEventListener.bind(roomy, "change") : roomy.addListener.bind(roomy))(() => { if (P) { settle(); Timeline.draw(); } });

  $("t-mode").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"), v = b && b.dataset.v; if (!v || v === mode) return; mode = v; keep("ihh_timing", v); sel = null; timingUI(); playerUI(); paint(); if (v === "advanced" && !kept("ihh_tour")) { keep("ihh_tour", "1"); tour(); } });
  function tour() {
    Popups.open(`<h2>The timeline</h2><ul class="tour"><li><b>Drag it</b> to move through the song. You hear where you are.</li><li><b>Tap the top row</b> to put the next highlight there. Or press play and tap the big button along with the song.</li><li><b>Pull the ends</b> of a block to make it shorter or longer. Drag the middle to move it. Tap another block to choose it.</li><li>A block is as long as the animation of its highlight. Pinch with two fingers to zoom.</li></ul><div class="acts"><button type="button" class="btn main" data-close>Got it</button></div>`);
  }
  // ---- highlights or lines, and highlights that need no time ----
  function setWhat(v) { if (hold) padUp(); what = v; sel = aim = null; lastAt = -1; loose(); timingUI(); undoUI(); redraw(); }
  $("t-what").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b && b.dataset.v !== what) setWhat(b.dataset.v); });
  function setStill(on) { P.allStart = on; sel = null; save(); timingUI(); redraw(); }
  $("t-zero").addEventListener("change", () => { setStill($("t-zero").checked); toast(P.allStart ? (P.settings.motion === "lines" ? "Every highlight comes in with its line" : "Every highlight is there from the start") : P.highlights.some(Stage.timed) ? "Your own times are back" : "Now give every highlight its time"); });
  $("t-note").addEventListener("click", (e) => { if (e.target.closest("#t-with")) setStill(true); });

  const SPEEDS = [1, 0.75, 0.5];
  $("t-speed").addEventListener("click", () => { Player.speed(SPEEDS[(SPEEDS.indexOf(Player.rate) + 1) % SPEEDS.length]); $("t-speed").textContent = Player.rate + "×"; toast(Player.rate === 1 ? "Normal speed" : "Slower, only while you set the times"); });
  $("t-anim").addEventListener("click", () => { const on = $("t-strip").hidden; $("t-strip").hidden = !on; $("t-anim").setAttribute("aria-expanded", on); $("t-anim").classList.toggle("main", on); if (on) { const b = $("t-anims").querySelector(".on"); if (b) $("t-anims").scrollLeft = b.offsetLeft - 60; } });
  $("t-more").addEventListener("click", () => { setTab("style"); openGroup("anim"); });
  qa("[data-all]").forEach((b) => b.addEventListener("click", () => {
    const d = +b.dataset.all, l = Timing.blocks(items());
    if (!l.length) return;
    if (l[0].a + d < Player.from - 0.001) { toast("The first " + noun(1) + " is at the start already."); return; }
    const going = moved && moved.list === items(), total = (going ? moved.by : 0) + d; // several taps are one step back
    if (!going) undoPoint();
    setItems(items().map((x) => (Stage.timed(x) ? Object.assign({}, x, { startTime: round(Math.max(0, x.startTime + d)) }) : x)));
    changed();
    moved = { list: items(), by: total };
    $("t-moved").textContent = (total > 0 ? "+" : total < 0 ? "−" : "") + Math.abs(total).toFixed(2) + " s";
  }));
  let moved = null; // how far all times were moved by the buttons, as long as nothing else changed
  $("t-clear").addEventListener("click", async () => {
    if (!(await Popups.ask("Clear all times?", "The " + noun() + " stay, only their times are removed. Undo brings them back.", "Clear times", true)) || !P) return;
    undoPoint();
    setItems(items().map(noTime));
    sel = aim = null; lastAt = -1;
    changed();
  });

  // ---- an animation is shown in the picture right after it was chosen ----
  let demoAt = 0;
  function demo() { demoAt = performance.now(); if (P) paint(); }
  const demoU = () => { const u = (performance.now() - demoAt) / 850; return demoAt && u < 1.12 && !Player.playing ? Math.min(1, u) : null; };
  const setAnim = (v) => { style({ anim: v, wipe: v !== "none" }); if (tab === "timing") timingUI(); demo(); };

  // ================= style =================
  function openGroup(name) {
    const h = $("editor").querySelector('[data-acc="' + name + '"] .acc-head');
    if (h.getAttribute("aria-expanded") !== "true") h.click();
    h.parentNode.scrollIntoView({ block: "start" });
  }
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
  $("anims").innerHTML = $("t-anims").innerHTML = Anims.LIST.map(([v, n]) => `<button type="button" data-v="${v}"><canvas width="132" height="74"></canvas>${n}</button>`).join("");
  $("a-ease").innerHTML = Anims.EASES.map(([v, n]) => `<button type="button" data-v="${v}">${n}</button>`).join("");
  $("w-fx").innerHTML = Anims.WORDS.map(([v, n]) => `<button type="button" data-v="${v}">${n}</button>`).join("");
  $("modes").innerHTML = Motion.MODES.map(([v, n, what]) => `<button type="button" data-v="${v}"><canvas width="160" height="90"></canvas><b>${n}</b><small>${what}</small></button>`).join("");
  $("s-trans").innerHTML = Motion.TRANS.map(([v, n]) => `<button type="button" data-v="${v}"><canvas width="132" height="74"></canvas>${n}</button>`).join("");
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
    $("sum-look").textContent = StyleKit.HL_STYLES.find((h) => h.id === s.hlStyle).label + (s.hlOpacity < 100 ? ", " + Math.round(s.hlOpacity) + "%" : "");
    $("sum-anim").textContent = Anims.nameOf(s.anim) + { stay: "", dim: ", then dims", leave: ", then leaves" }[s.after];
    $("sum-words").textContent = { same: "Same color", auto: "Black or white", own: "Own color" }[s.textOn] + (s.wordFx === "none" ? "" : " + " + nameOf(Anims.WORDS, s.wordFx).toLowerCase());
    highlightUI(s);
    Back.draw($("back-now").getContext("2d"), 76, 76, b, P.id, 0);
    // movement
    pickOn("#modes", mode);
    $("scroll-set").hidden = mode !== "scroll"; $("s-ease").checked = s.ease;
    $("slide-set").hidden = mode === "scroll"; $("stp-lines").hidden = $("s-trans").hidden = !slides;
    $("dim-row").hidden = mode === "slides";
    $("v-lines").textContent = P.cuts ? "By hand" : s.slideLines + (s.slideLines === 1 ? " line" : " lines");
    $("lines-less").disabled = s.slideLines <= 1; $("lines-more").disabled = s.slideLines >= 12;
    pickOn("#s-trans", s.slideTrans);
    const M = plan(), each = mode === "slides" ? "slide" : "line", all = M ? M.units.length : 0, set = M ? M.units.filter((u) => u.t !== null).length : 0;
    $("change-name").textContent = mode === "focus" ? "Going to the next line" : "How the next slide comes";
    $("when-name").textContent = "When each " + each + " comes";
    $("when-text").textContent = !all ? "Add the lyrics first." : set === all ? "All of them have a time. You can change them in Timing." : set + " of " + all + " " + each + "s have a time. The others are not in the video yet.";
    $("when-go").lastElementChild.textContent = set === all && all ? "Change the times" : "Set the times"; $("when-go").disabled = !all;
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
  // ---- highlights, their animation and the words on them: every control with data-set changes the setting of that name ----
  const PC = (v) => Math.round(v) + "%", OFF = (v) => (v ? PC(v) : "off"), SIGN = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v)) + (v ? "%" : "");
  const SHOWN = { hlOpacity: PC, hlRound: OFF, hlTall: PC, hlPad: OFF, hlShift: (v) => SIGN(-v), hlSlant: (v) => (v ? Math.round(v) + "°" : "off"), hlGlow: OFF, hlShadow: OFF, hlEdge: OFF, ulThick: PC, ulShift: (v) => SIGN(-v), animPart: (v) => (v < 100 ? PC(v) + " of the length" : "the whole length"), afterWait: (v) => (v ? (+v).toFixed(1) + " s" : "not at all"), afterDim: PC, wordBy: PC, textRest: PC, letterGap: SIGN, textEdge: OFF, textShadow: OFF };
  const GROUPS = {
    looks: ["hlStyle", "hlOpacity", "hlRound", "hlTall", "hlPad", "hlShift", "hlSlant", "hlGlow", "hlShadow", "hlEdge", "hlEdgeColor", "hlBlend", "ulThick", "ulShift"],
    anim: ["animEase", "animPart", "after", "afterWait", "afterDim"], words: ["textOn", "textOnColor", "wordFx", "wordBy", "textRest"],
    text: ["letterGap", "textCase", "textEdge", "textEdgeColor", "textShadow", "textShadowColor"],
  };
  function highlightUI(s) {
    qa("[data-set]").forEach((i) => { const k = i.dataset.set; if (document.activeElement !== i || i.type === "range") i.value = s[k]; if (SHOWN[k]) $("v-" + k).textContent = SHOWN[k](s[k]); });
    pickOn("#looks", s.hlStyle); pickOn("#anims", s.anim); pickOn("#a-ease", s.animEase); pickOn("#a-after", s.after); pickOn("#w-on", s.textOn); pickOn("#w-fx", s.wordFx); pickOn("#s-case", s.textCase);
    $("after-set").hidden = s.after === "stay"; $("after-dim").hidden = s.after !== "dim";
    $("w-color").hidden = s.textOn !== "own"; $("w-by").hidden = s.wordFx === "none";
    qa("[data-reset]").forEach((b) => (b.hidden = GROUPS[b.dataset.reset].every((k) => s[k] === DEFAULT_SETTINGS[k])));
    // the look of the closed group: a word with everything that is set
    const c = $("look-now"), x = c.getContext("2d"), o = StyleKit.extras(s, 34), line = { highlightTop: 24, highlightHeight: 30, underlineTop: 57, underlineHeight: 3 };
    x.globalAlpha = 1; x.fillStyle = "#17171a"; x.fillRect(0, 0, 76, 76); x.globalAlpha = s.hlOpacity / 100;
    StyleKit.drawAnnotation(x, "highlight", "#ff2d8d", 12, 64, line, s.hlStyle, 7, o);
    x.globalAlpha = 1; x.fillStyle = s.textOn === "own" ? s.textOnColor : s.textOn === "auto" ? StyleKit.textOn("#ff2d8d") : "#ffffff"; x.font = "bold 30px jost, sans-serif"; x.textAlign = "center"; x.fillText("Aa", 38, 50);
    savedUI();
  }
  $("editor").addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.set;
    if (!k || !P) return;
    style({ [k]: e.target.type === "range" ? +e.target.value : e.target.value });
    if (k === "animPart" || k === "wordBy") demo();
  });
  qa("[data-reset]").forEach((b) => b.addEventListener("click", () => style(Object.fromEntries(GROUPS[b.dataset.reset].map((k) => [k, DEFAULT_SETTINGS[k]])))));

  // ---- my styles: the whole look, kept for the next projects ----
  const STYLES = "ihh_styles", NOT_STYLE = ["motion", "ease", "slideLines", "slideTrans", "slideDur", "lineDim", "wipeLen"];
  let stylesBefore = [], savedSig = null;
  const styles = () => { try { return (JSON.parse(localStorage.getItem(STYLES)) || []).filter((q) => q && q.s).slice(0, 40); } catch (e) { return []; } };
  const lookOf = (s) => { const o = {}; STYLE_KEYS.forEach((k) => { if (!NOT_STYLE.includes(k)) o[k] = s[k]; }); if (o.bg.type === "photo") delete o.bg; return JSON.parse(JSON.stringify(o)); };
  function savedUI() {
    const l = styles(), sig = JSON.stringify(l) + StyleKit.fontsAt();
    $("sum-saved").textContent = l.length ? l.length + " saved" : "None yet";
    $("st-undo").disabled = !stylesBefore.length;
    if (sig === savedSig || !$("st-list").offsetParent) return;
    savedSig = sig;
    $("st-list").innerHTML = l.map((q, i) => `<div><button type="button" data-i="${i}"><canvas width="240" height="135"></canvas><span>${esc(q.name)}</span></button><button type="button" class="off" data-x="${i}" aria-label="Remove ${esc(q.name)}">${ICON.close}</button></div>`).join("");
    qa("#st-list canvas").forEach((c, i) => {
      const p = Store.clean({ id: "sample", lyrics: "Rhymes on\nthe beat", mark: false, settings: Object.assign({}, l[i].s, { fontSize: 190, margin: 8, motion: "scroll" }), highlights: [{ startIdx: 0, endIdx: 6, color: "#FF2D8D" }, { startIdx: 14, endIdx: 18, color: "#FFE600" }] });
      StyleKit.ensureFont(p.settings).then(() => Stage.draw(c.getContext("2d"), 240, 135, { p, t: 0, show: "all" }));
    });
  }
  const useStyle = (o) => { const p = Store.clean(Object.assign({}, P, { settings: Object.assign({}, P.settings, o) })); P.settings = p.settings; style({}); StyleKit.ensureFont(P.settings).then(redraw); demo(); };
  $("st-keep").addEventListener("click", async () => {
    const l = styles(), s = lookOf(P.settings), t = await Popups.name("Save this style", "Style " + (l.length + 1), "Save");
    if (!t || !P) return;
    try { localStorage.setItem(STYLES, JSON.stringify([{ name: t.slice(0, 40), s }].concat(l).slice(0, 40))); toast("Style saved. It is here in every project."); } catch (e) { toast("There was no room to keep it."); }
    fillStyle();
  });
  $("st-list").addEventListener("click", async (e) => {
    const b = e.target.closest("button"), l = styles();
    if (!b) return;
    if (b.dataset.x) {
      if (!(await Popups.ask("Remove this style?", l[+b.dataset.x].name + " is removed from your styles. Your videos stay as they are.", "Remove", true))) return;
      l.splice(+b.dataset.x, 1); keep(STYLES, JSON.stringify(l)); if (P) fillStyle();
      return;
    }
    stylesBefore.push(JSON.stringify(lookOf(P.settings)));
    useStyle(l[+b.dataset.i].s);
    toast("Style used");
  });
  $("st-undo").addEventListener("click", () => { if (stylesBefore.length) useStyle(JSON.parse(stylesBefore.pop())); });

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

  // The change to the next slide or line is shown in the picture right after something about it was chosen.
  let swapped = 0, swapI = 0;
  function swap() { const M = plan(); if (!M || Player.playing) return; swapI = unitNow(M); swapped = performance.now(); paint(); }
  function swapNow() { // -> { i, sec } while that goes on
    const M = swapped && tab === "style" && !Player.playing ? plan() : null, sec = (performance.now() - swapped) / 1000;
    if (M && sec < Motion.demoLong(M, Math.min(swapI, M.units.length - 1), P.settings)) return { i: Math.min(swapI, M.units.length - 1), sec };
    swapped = 0;
    return null;
  }
  choose("modes", (v) => { loose(); what = null; style({ motion: v }); toolHint(); swap(); });
  $("s-ease").addEventListener("change", () => style({ ease: $("s-ease").checked }));
  const perSlide = (d) => { P.cuts = null; page = null; style({ slideLines: Math.min(12, Math.max(1, P.settings.slideLines + d)) }); };
  $("lines-less").addEventListener("click", () => perSlide(-1));
  $("lines-more").addEventListener("click", () => perSlide(1));
  choose("s-trans", (v) => { style({ slideTrans: v }); swap(); });
  let pulling = false;
  slider("s-dur", (v) => { // for all of them, also the ones that have a time. None goes on into the next one
    if (!pulling) { pulling = true; kfRemember(); }
    P.cues = P.cues.map((c, i, l) => Object.assign({}, c, { len: round(Math.max(0.05, Math.min(v, i + 1 < l.length ? l[i + 1].time - c.time : v))) }));
    style({ slideDur: v });
  });
  $("s-dur").addEventListener("change", () => { pulling = false; swap(); });
  slider("s-dim", (v) => style({ lineDim: v }));
  $("s-dim").addEventListener("change", swap);
  $("when-go").addEventListener("click", () => timeLines());
  slider("s-size", (v) => style({ [sizeKey()[0]]: v }));
  slider("s-margin", (v) => style({ [sizeKey()[1]]: v }));
  slider("s-gap", (v) => style({ lineHeight: v }));
  $("s-color").addEventListener("input", () => style({ textColor: $("s-color").value }));
  choose("s-align", (v) => style({ textAlign: v }));
  choose("looks", (v) => style({ hlStyle: v }));
  choose("anims", setAnim);
  choose("t-anims", setAnim);
  choose("a-ease", (v) => { style({ animEase: v }); demo(); });
  choose("a-after", (v) => style({ after: v }));
  choose("w-on", (v) => style({ textOn: v }));
  choose("w-fx", (v) => { style({ wordFx: v }); demo(); });
  choose("s-case", (v) => style({ textCase: v }));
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
  let splitSig = "", splitOpen = false;
  $("split-open").addEventListener("click", () => { splitOpen = !splitOpen; splits(); });
  function splits() {
    const M = plan(), sig = M ? JSON.stringify([P.id, !!P.cuts, M.slides.map((x) => x.lines.map((l) => [l.start, l.text]))]) : "";
    $("split-count").textContent = M ? "makes " + M.slides.length + (M.slides.length === 1 ? " slide" : " slides") : "No lyrics yet";
    $("split-auto").hidden = !P.cuts;
    $("split-set").hidden = !splitOpen || !M;
    $("split-open").hidden = !M;
    $("split-open").textContent = splitOpen ? "Close the slides" : "See the slides, or split them yourself";
    $("split-open").setAttribute("aria-expanded", splitOpen);
    if (sig === splitSig) return;
    splitSig = sig;
    $("splits").innerHTML = !M ? "" : M.slides.map((x, n) => (n ? `<button type="button" class="join" data-join="${x.lines[0].start}">Join slide ${n} and ${n + 1}</button>` : "") + `<div class="split"><button type="button" class="split-head" data-see="${x.lines[0].start}"><b>Slide ${n + 1}</b>${x.k < 0.995 ? "<small>Too tall, shown smaller</small>" : ""}</button>` +
      x.lines.map((l, j) => (j ? `<button type="button" class="cut-here" data-cut="${l.start}" aria-label="New slide from: ${esc(l.text)}"><span>${ICON.scissors}New slide from here</span></button>` : "") + `<p>${esc(l.text)}</p>`).join("") + "</div>").join("");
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
    if (!P || document.hidden || (tab !== "style" && tab !== "timing") || (calm && seen > 2)) return;
    const now = calm ? 1.2 : performance.now() / 1000;
    if (tab === "style" && $("modes").offsetParent) { seen++; qa("#modes [data-v]").forEach((b) => Motion.sample(b.firstChild, b.dataset.v, now)); if (!$("s-trans").hidden) qa("#s-trans [data-v]").forEach((b) => Motion.sampleChange(b.firstChild, b.dataset.v, now)); }
    if (tab === "style") StyleKit.sampleAnim($("anim-now"), P.settings.anim, now);
    const box = $(tab === "style" ? "anims" : "t-anims");
    if (!box.offsetParent) return;
    seen++;
    const r = $("work").getBoundingClientRect();
    qa("button", box).forEach((b, i) => { const q = b.getBoundingClientRect(); if (q.bottom > r.top && q.top < r.bottom && q.right > 0 && q.left < window.innerWidth) StyleKit.sampleAnim(b.firstChild, b.dataset.v, now + (i % 5) * 0.11); });
  }, 40);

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
    $("b-minebox").hidden = P.settings.bg.type === "photo" && !l.length;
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
      (!n ? row("warn", "No highlights yet", "highlight", "Add") : Stage.still(P) ? row("ok", P.settings.motion === "lines" ? "The highlights come in with their line" : "All highlights are there from the start") : t === n ? row("ok", n === 1 ? "The highlight has a time" : "All " + n + " highlights have a time") : row("warn", n - t + " of " + n + " highlights have no time and will not show", "timing", "Set")) +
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
    if (w === "cue") { Player.pause(); return timeLines(quiet()[0]); }
    if (w === "timing") {
      const h = sorted(P.highlights).find((x) => !Stage.timed(x));
      what = "highlights";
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
    if (n && !t && !Stage.still(P) && !(await Popups.ask("No highlight has a time", "The video would show only the lyrics. Set the times in Timing first, or export it anyway.", "Export anyway"))) return;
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
    if (t === "highlight") { toolHint(); usedUI(); sylUI(); if (kept("ihh_syllables") === "1" && !split) setSplit(true, false); }
    if (t === "timing") timingUI(); else { settle(); hold = null; if (Player.rate !== 1) Player.speed(1); }
    if (t === "highlight" || t === "lyrics") copyUI();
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
    if (tab === "timing" && (e.code === "KeyF" || e.code === "KeyJ" || (e.code === "Enter" && (!el || el.tagName !== "BUTTON")))) { e.preventDefault(); if (!e.repeat) padDown(); return; }
    if (adv() && sel && (e.code === "Delete" || e.code === "Backspace")) { e.preventDefault(); $("t-sel").querySelector('[data-s="clear"]').click(); return; }
    if (e.code === "Space") { e.preventDefault(); if (el && el.blur) el.blur(); loose(); Player.toggle(); }
    else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
      if (el && el.type === "range" && el.id !== "scrub") return;
      e.preventDefault();
      loose();
      Player.seek(Player.time + (e.shiftKey ? 5 : 1) * (e.code === "ArrowLeft" ? -1 : 1));
    }
  });

  document.addEventListener("keyup", (e) => { if (["KeyF", "KeyJ", "Enter"].includes(e.code)) padUp(); });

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
