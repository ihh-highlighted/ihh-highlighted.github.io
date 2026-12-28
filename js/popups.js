// popups.js - every pop-up: questions, "your video is ready" and sharing a project with ihh_highlighted.
const Popups = (() => {
  const dlg = document.getElementById("dlg"), toastEl = document.getElementById("toast");
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let toastT = 0, done = null;

  // back: a way to take it back, as a button in the message
  function toast(text, back) {
    (document.querySelector("dialog[open]") || document.body).append(toastEl); // a pop-up covers everything outside it
    toastEl.textContent = text;
    toastEl.classList.toggle("tap", !!back);
    if (back) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = "Undo";
      b.addEventListener("click", () => { toastEl.classList.remove("on", "tap"); back(); });
      toastEl.append(b);
    }
    toastEl.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove("on", "tap"), back ? 9000 : Math.max(2600, text.length * 60));
  }
  // Shows html in the pop-up. onClose is told when it goes away, however that happens.
  function open(html, onClose) {
    const before = done;
    done = onClose || null;
    dlg.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    if (before) before(); // one pop-up takes the place of another
    return dlg;
  }
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener("close", () => { if (dlg.open) return; const f = done; done = null; if (f) f(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) close(); }); // a tap next to it closes it too
  const on = (sel, f) => dlg.querySelector(sel).addEventListener("click", f);
  const X = '<button type="button" class="icon x" data-close aria-label="Close">' + ICON.close + "</button>";

  function ask(title, text, yes, danger) {
    return new Promise((res) => {
      let ok = false;
      open(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn ${danger ? "danger" : "main"}" id="d-yes">${esc(yes)}</button></div>`, () => res(ok));
      on("#d-yes", () => { ok = true; close(); });
    });
  }
  function name(title, value, yes) {
    return new Promise((res) => {
      let out = null;
      open(`<h2>${esc(title)}</h2><form method="dialog"><input type="text" class="field" id="d-name" maxlength="120" placeholder="Song name - artist" value="${esc(value)}" autocomplete="off" aria-label="Project name"><div class="acts"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn main">${esc(yes)}</button></div></form>`, () => res(out));
      const i = dlg.querySelector("#d-name");
      i.focus(); i.select();
      dlg.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); out = i.value.trim() || "Untitled"; close(); });
    });
  }

  // a new project: its name and its shape
  function create() {
    return new Promise((res) => {
      let out = null, format = "wide";
      open(`<h2>New project</h2><form method="dialog"><input type="text" class="field" id="d-name" maxlength="120" placeholder="Song name - artist" autocomplete="off" aria-label="Project name">
        <div class="shapes" id="d-shape"><button type="button" data-v="wide" class="on"><i class="wide"></i><b>16:9</b><small>YouTube</small></button><button type="button" data-v="tall"><i class="tall"></i><b>9:16</b><small>Shorts, Reels</small></button></div>
        <p class="hint">You can switch between them at any time.</p>
        <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn main">Create</button></div></form>`, () => res(out));
      const i = dlg.querySelector("#d-name");
      i.focus();
      on("#d-shape", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; format = b.dataset.v; dlg.querySelectorAll("#d-shape [data-v]").forEach((x) => x.classList.toggle("on", x === b)); });
      dlg.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); out = { title: i.value.trim() || "Untitled", format }; close(); });
    });
  }

  // Somebody wants the logo off. They can, but not without looking it in the eyes. -> true = take it off
  async function logo() {
    for (let n = 0; n < BRAND.logo.asks.length; n++) {
      const q = BRAND.logo.asks[n];
      const go = await new Promise((res) => {
        let yes = false;
        open(`<div class="sad s${n}" aria-hidden="true">${WORDMARK}<i></i><i></i></div><h2>${esc(q.title)}</h2><p>${esc(q.text)}</p>
          <div class="acts col"><button type="button" class="btn main" data-close>${esc(q.stay)}</button><button type="button" class="btn quiet" id="d-go">${esc(q.go)}</button></div>`, () => res(yes));
        on("#d-go", () => { yes = true; close(); });
      });
      if (!go) return false;
    }
    return true;
  }

  const social = (mail) =>
    `<a class="soc" href="${BRAND.instagram.url}" target="_blank" rel="noopener">${ICON.instagram}<span><b>Instagram</b>${BRAND.instagram.label}</span></a>` +
    `<a class="soc" href="${BRAND.youtube.url}" target="_blank" rel="noopener">${ICON.youtube}<span><b>YouTube</b>${BRAND.youtube.label}</span></a>` +
    (mail ? `<a class="soc" href="mailto:${BRAND.email}">${ICON.mail}<span><b>Email</b>${BRAND.email}</span></a>` : "");

  // after an export
  function thanks(video, project) {
    open(`${X}<span class="wm" translate="no">ihh_<b>highlighted</b></span>
      <h2>${esc(BRAND.support.title)}</h2>
      <p class="saved-as">${ICON.check}<span>Saved as ${esc(video.name)}</span></p>
      <p>${esc(project.mark ? BRAND.support.text : BRAND.logo.after)}</p>
      <div class="social">
        <a class="btn main" href="${BRAND.instagram.url}" target="_blank" rel="noopener">${ICON.instagram}Follow on Instagram</a>
        <a class="btn main" href="${BRAND.youtube.url}" target="_blank" rel="noopener">${ICON.youtube}Subscribe on YouTube</a>
      </div>
      <div class="acts"><button type="button" class="btn" id="d-again">Save again</button><button type="button" class="btn" id="d-share">Send me your project</button></div>`);
    on("#d-again", () => Store.download(video.blob, video.name));
    on("#d-share", () => share(project));
  }

  // ---- sharing a project with the creator: thank you + the rules, then email or Instagram ----
  const MAX_MAIL = 17e6; // Gmail takes 25 MB, and a file grows by a third inside an email
  const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + " KB" : (n / 1e6).toFixed(1) + " MB");
  // The song as a file that a share menu accepts: with a proper ending and type. null = the menu would refuse it.
  const SOUND = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm" };
  const ENDS = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/ogg": "ogg", "audio/flac": "flac", "audio/x-flac": "flac" };
  function songFile(song) {
    let name = Store.safeName(song.name), end = (/\.([a-z0-9]+)$/i.exec(name) || ["", ""])[1].toLowerCase();
    if (!SOUND[end]) { end = ENDS[song.type]; if (!end) return null; name += "." + end; }
    return new File([song], name, { type: SOUND[end] });
  }
  const canShare = (files) => { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files })); } catch (e) { return false; } };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } };

  async function share(p) {
    if (!p.lyrics.trim()) { toast("Add some lyrics first, then share it."); return; }
    let me = "";
    try { me = localStorage.getItem("ihh_credit") || ""; } catch (e) { /* not kept */ }
    open(`${X}<span class="wm" translate="no">ihh_<b>highlighted</b></span>
      <h2>${esc(BRAND.sharing.title)}</h2>
      <p>${esc(BRAND.sharing.text)}</p>
      <ul class="rules">${BRAND.sharing.rules.map((r) => "<li>" + esc(r) + "</li>").join("")}</ul>
      <label class="lab" for="d-me">Your name or @ for the credits</label>
      <input type="text" class="field" id="d-me" maxlength="60" value="${esc(me)}" placeholder="@yourname" autocomplete="nickname">
      <div class="acts"><button type="button" class="btn" data-close>Not now</button><button type="button" class="btn main" id="d-ok">I agree, continue</button></div>`);
    on("#d-ok", () => {
      me = dlg.querySelector("#d-me").value.trim();
      if (!me) { const i = dlg.querySelector("#d-me"); i.focus(); toast("Add your name so I can credit you."); return; }
      try { localStorage.setItem("ihh_credit", me); } catch (e) { /* not kept */ }
      how(p, me);
    });
  }

  async function how(p, me) {
    let song = null;
    try { song = await Store.song(p.id); } catch (e) { /* no song kept */ }
    let withSong = !!song, way = "mail";
    const probe = (ext, type) => new File(["{}"], "a." + ext, { type }), ends = canShare([probe("json", "application/json")]) ? "json" : "txt"; // most browsers refuse .json
    const loose = song && songFile(song), pair = !!loose && canShare([probe("txt", "text/plain"), loose]);
    // The files are made before a button is pressed: a phone only opens its share menu straight after a tap.
    //   menu: for the share menu. By email the song goes next to the project. For Drive it is one file, so one link is enough.
    //   save: the project to save by hand
    // The song is also inside the project unless the email would get too big, so a project opens complete.
    let files = null, turn = 0;
    const make = async () => {
      const mine = ++turn, mail = way === "mail";
      files = null;
      draw();
      const build = (ext, inside) => Store.toFile(p, { ext, credit: me, song: inside ? song : null });
      const base = (await build(ends, false)).size, n = song ? song.size : 0, fits = (more) => withSong && (!mail || base + more <= MAX_MAIL);
      const next = mail && pair && fits(n), inside = fits(n * 1.34 + (next ? n : 0)), saved = fits(n * 1.34);
      const f = { menu: [await build(ends, inside)].concat(next ? loose : []), save: await build("json", saved), next, inside };
      if (mine !== turn) return;
      files = f;
      draw();
    };
    const subject = "Project: " + p.title;
    const body = `Hi ihh_highlighted,\n\nHere is my project "${p.title}".\nCredit me as: ${me}\n\nYou may upload it on your YouTube channel with credits. I know that no revenue is shared.\n`;

    open(`${X}<h2>Send me your project</h2>
      <p>The project file has your lyrics, highlights and times. It is not the video.</p>
      ${song ? `<label class="row spread switch"><span><span class="lab">Send the song too</span><small>${esc(song.name)}, ${size(song.size)}. ${esc(BRAND.sharing.song)}</small></span><input type="checkbox" id="d-song" role="switch" checked></label>` : `<p class="hint">${esc(BRAND.sharing.noSong)}</p>`}
      <div class="seg" id="d-way"><button type="button" data-v="mail" class="on">Email</button><button type="button" data-v="insta">Instagram</button></div>
      <div id="d-steps"></div>
      <p class="hint" id="d-state" role="status"></p>`);
    const steps = dlg.querySelector("#d-steps"), stateEl = dlg.querySelector("#d-state");
    function state() {
      if (!steps.isConnected) return;
      steps.querySelectorAll("[data-file]").forEach((b) => (b.disabled = !files));
      const f = files;
      stateEl.textContent = !f ? "Getting the files ready"
        : "Ready: project (" + size(f.menu[0].size) + ")" + (f.next ? " and " + loose.name + " (" + size(loose.size) + ")" : f.inside ? " with the song inside" : withSong ? ". " + BRAND.sharing.tooBig : "");
    }
    function draw() {
      const canMenu = canShare([probe("txt", "text/plain")]), mp3 = withSong || !song; // an email by hand cannot take files along: it asks for the song
      steps.innerHTML = way === "mail"
        ? `<ol class="steps">
            <li>${canMenu ? "My address is copied when you tap the button" : "My address"}: <button type="button" class="link" id="s-copy">${BRAND.email}</button></li>
            ${canMenu ? "<li>Pick Gmail, paste the address in “To” and send.</li>" : "<li>Save the file. An email to me opens, just add the file to it and send." + (mp3 ? " If you can, add the MP3 too. It is not a must." : "") + "</li>"}
          </ol>
          ${canMenu ? '<button type="button" class="btn main wide" data-file id="s-menu">' + ICON.send + (files && files.next ? "Share project and song" : "Share the project") + "</button>" : ""}
          <button type="button" class="btn wide${canMenu ? "" : " main"}" data-file id="s-mail">${ICON.mail}Save the file and write the email</button>`
        : `<p>Instagram does not accept project files, so send me a link to it.</p>
          <ol class="steps">
            <li>${canMenu ? "Share the project to Google Drive" : "Save the file and upload it to Google Drive"}. Set it to “Anyone with the link” and copy the link.</li>
            <li>Open my DMs, paste the link and tell me your name for the credits.</li>
          </ol>
          <button type="button" class="btn wide" data-file id="${canMenu ? "s-menu" : "s-save"}">${ICON.file}${canMenu ? "Share to Drive" : "Save the project file"}</button>
          <a class="btn main wide" href="${BRAND.instagram.dm}" target="_blank" rel="noopener">${ICON.instagram}Open my Instagram DMs</a>
          <a class="link center" href="${BRAND.instagram.url}" target="_blank" rel="noopener">Not opening? Go to ${BRAND.instagram.label}</a>`;
      const q = (id) => steps.querySelector(id);
      if (q("#s-copy")) q("#s-copy").addEventListener("click", async () => toast((await copy(BRAND.email)) ? "Address copied" : "Press and hold the address to copy it"));
      if (q("#s-menu")) q("#s-menu").addEventListener("click", async () => {
        const f = files.menu;
        if (way === "mail") copy(BRAND.email);
        try {
          await navigator.share(way === "mail" ? { files: f, title: subject, text: body } : { files: f });
          if (way === "mail") sent();
        } catch (e) { if (!e || e.name !== "AbortError") toast("The share menu did not open. Use the other button."); }
      });
      if (q("#s-mail")) q("#s-mail").addEventListener("click", () => {
        Store.download(files.save, files.save.name);
        toast("File saved. Add it to the email.");
        setTimeout(() => { location.href = "mailto:" + BRAND.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body + "\n(Please add the file: " + files.save.name + (mp3 ? "\nIf you can, add the MP3 of the song too. It is not a must." : "") + ")\n"); }, 700);
      });
      if (q("#s-save")) q("#s-save").addEventListener("click", () => { Store.download(files.save, files.save.name); toast("File saved"); });
      state();
    }
    dlg.querySelector("#d-way").addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b) return;
      way = b.dataset.v;
      dlg.querySelectorAll("#d-way [data-v]").forEach((x) => x.classList.toggle("on", x === b));
      make().catch(failed);
    });
    const sw = dlg.querySelector("#d-song");
    if (sw) sw.addEventListener("change", () => { withSong = sw.checked; make().catch(failed); });
    const failed = (e) => { console.error(e); toast("The file could not be made. Try it without the song."); };
    make().catch(failed);
  }

  function sent() {
    open(`${X}<span class="wm" translate="no">ihh_<b>highlighted</b></span><h2>Thank you!</h2>
      <p>I will look at every project I get. Follow me to see if yours goes up.</p>
      <div class="social">${social(false)}</div>`);
  }

  // icons and links that are written in the page as data-icon / data-social
  document.querySelectorAll("[data-icon]").forEach((b) => b.insertAdjacentHTML("afterbegin", ICON[b.dataset.icon]));
  document.querySelectorAll("[data-social]").forEach((b) => (b.innerHTML = social(true)));

  return { toast, open, close, ask, name, create, logo, thanks, share, esc };
})();
