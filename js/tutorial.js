// tutorial.js - the tutorial: sections with slides, each with a small moving picture, a title and a few sentences.
//   Tutorial.open()                 all sections, from the button on the main screen
//   Tutorial.open([keys], key, n)   some of them, from the ? in a tab. key, n: the section and the slide it begins with
//   Tutorial.first(key)             the short one that opens by itself the first time
//
// A picture is a little stage of 320 x 180. Everything on it has a name, and only moves, scales, fades or grows:
//   moves = { name: [start values, [from second, to second, { new values }], ...] }
//   x y: moved by, s sx sy: size, o: opacity, r: turned, w h: width and height, on: 1 = switched on, num: a number that counts
const Tutorial = (() => {
  "use strict";
  const PINK = "#ff2d8d", YELLOW = "#ffe500", BLUE = "#35d6ff", GREEN = "#2fe08a";
  const esc = Popups.esc;

  // ---- what stands on the stage ----
  const el = (n, cls, x, y, w, h, inner) => `<div data-a="${n}" class="${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${inner || ""}</div>`;
  const letters = (t) => t.split("").map((c) => `<i>${c === " " ? "&nbsp;" : c}</i>`).join("");
  const txt = (n, t, y, size, o) => { const q = Object.assign({ x: 0, w: 320, cls: "" }, o); return `<p data-a="${n}" class="tx ${q.cls}" style="left:${q.x}px;top:${y}px;width:${q.w}px;font-size:${size}px">${letters(t)}</p>`; };
  const bar = (n, of, a, b, c, cls) => `<u data-a="${n}" data-of="${of},${a},${b}" class="${cls || ""}" style="--c:${c}"></u>`; // a highlight on the letters a .. b of a text
  const cut = (n, of, a) => `<s data-a="${n}" data-of="${of},${a},${a}"></s>`; // a dotted line in front of letter a
  const video = (x, y, w, h, inner) => el("v", "vi", x, y, w, h, inner);
  const full = video(10, 10, 300, 160);
  const btn = (n, t, x, y, w, h, main) => el(n, "bt" + (main ? " main" : ""), x, y, w, h || 34, t);
  const dot = (n, c, x, y) => el(n, "do", x, y, 24, 24, `<em style="background:${c}"></em>`);
  const sw = (x, y, t) => el("sw", "sw", x, y, 40, 23) + el("swt", "la", x + 50, y, 230, 23, t);
  const lines = (n, x, y, l, gap, cls) => l.map((w, i) => el(n + i, "ln " + (cls || ""), x, y + i * gap, w, 9)).join("");
  const wave = (n, x, y, w, h) => { let out = ""; const k = Math.floor(w / 6); for (let i = 0; i < k; i++) { const v = 0.22 + 0.78 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43 + 1)); out += `<b style="left:${i * 6}px;height:${Math.round(v * 100)}%"></b>`; } return el(n, "wa", x, y, w, h, out); };
  const block = (n, t, c, x, y, w) => el(n, "bl", x, y, w, 30, `<em style="background:${c}">${t}</em>`);

  // ---- how it moves ----
  const tap = (t, x, y) => [[t - 0.65, t - 0.15, { x, y, o: 1 }], [t - 0.12, t, { s: 0.82 }], [t + 0.12, t + 0.26, { s: 1 }]]; // the finger goes there and taps at second t
  const away = (t) => [[t, t + 0.25, { o: 0 }]];
  const push = (t) => [[t - 0.06, t + 0.04, { s: 0.94 }], [t + 0.12, t + 0.26, { s: 1 }]]; // a button that is tapped
  const pick = (t, v) => [[t, t + 0.01, { on: v === undefined ? 1 : v }]];
  const come = (t, from) => [Object.assign({ o: 0 }, from || { s: 0.6 }), [t, t + 0.32, { o: 1, s: 1, x: 0, y: 0 }]]; // comes in
  const wipe = (t, d) => [{ sx: 0 }, [t, t + (d || 0.3), { sx: 1 }]];
  const each = (n, k, f) => Object.fromEntries(Array.from({ length: k }, (_, i) => [n + i, f(i)]));
  const H0 = { x: 250, y: 176, o: 0 }; // where the finger comes from

  const NIGHT = "So bright tonight"; // bright: 3-9, tonight: 10-17, night: 12-17
  const top3 = txt("a", "Stay with me", 22, 23, { cls: "left", x: 30, w: 270 }) + txt("b", "all night long", 54, 23, { cls: "left", x: 30, w: 270 });

  const SECTIONS = [
    {
      key: "start", name: "Lyrics and song", icon: "lyrics", about: "The first steps of a new project",
      slides: [
        { title: "Add the lyrics", text: "Open <b>Lyrics</b> and paste them, or write them yourself. Every line there is a line in the video. Leave one line empty where a new part begins.",
          html: el("box", "pa", 12, 16, 140, 148, "<small>Lyrics</small>") + lines("l", 26, 50, [104, 84, 112, 72], 25) + video(168, 46, 140, 80) + lines("k", 182, 62, [84, 66, 90, 58], 14, "ink"), long: 4.6,
          m: () => Object.assign(each("l", 4, (i) => come(0.4 + i * 0.5, { x: -16 })), each("k", 4, (i) => come(0.7 + i * 0.5, { y: 8 }))) },
        { title: "Add the song", text: "Tap the <b>music button</b> under the video and choose a file, like MP3, M4A or WAV. No song? That works too. Then the video has no sound.",
          html: el("mu", "bt ic", 136, 18, 48, 48, ICON.music) + wave("w", 20, 92, 280, 62), long: 4.4,
          m: () => ({ hand: [H0, ...tap(1.1, 162, 48), ...away(1.6)], mu: [{}, ...push(1.1)], w: [{ sy: 0, o: 0 }, [1.3, 1.8, { sy: 1, o: 1 }]] }) },
        { title: "Wide or vertical", text: "At the top you choose <b>16:9</b> for YouTube, or <b>9:16</b> for Shorts, Reels and TikTok. You can switch at any time. Your highlights and times stay.",
          html: el("f", "vi", 70, 14, 180, 101, '<b style="top:24%;width:62%"></b><b style="top:45%;width:48%"></b><b style="top:66%;width:70%"></b>') + btn("p", "16:9", 92, 134, 64) + btn("q", "9:16", 164, 134, 64), long: 5.4,
          m: () => ({ hand: [H0, ...tap(1.3, 196, 152), ...tap(3.5, 124, 152), ...away(4)], f: [{}, [1.45, 2, { w: 64, h: 114, x: 58, y: -6 }], [3.65, 4.2, { w: 180, h: 101, x: 0, y: 0 }]], p: [{ on: 1 }, ...pick(1.3, 0), ...pick(3.5)], q: [{}, ...pick(1.3), ...pick(3.5, 0)] }) },
        { title: "It saves by itself", text: "Your projects stay in this browser, on your device. For a safe copy, go to the start page, tap the <b>three dots</b> of a project and choose <b>Save project file</b>.",
          html: el("c", "pa", 40, 24, 240, 54, "<strong>My song</strong>") + el("d", "bt ic", 234, 33, 36, 36, ICON.more) + el("fi", "icn", 138, 92, 44, 44, ICON.file) + el("ok", "icn good", 184, 108, 30, 30, ICON.check), long: 4.4,
          m: () => ({ hand: [H0, ...tap(1.1, 252, 54), ...away(1.6)], d: [{}, ...push(1.1)], fi: [{ o: 0, y: -50, s: 0.5 }, [1.4, 2, { o: 1, y: 8, s: 1 }]], ok: come(2.2) }) },
      ],
    },
    {
      key: "highlight", name: "Highlight", icon: "marker", about: "Words, parts of words and colors",
      slides: [
        { title: "Tap a word", text: "Choose a color, then <b>tap a word</b> in the video. It gets the color when you lift your finger.",
          html: full + bar("b", "a", 3, 9, PINK) + txt("a", NIGHT, 42, 32) + dot("c0", BLUE, 106, 128) + dot("c1", PINK, 148, 128) + dot("c2", YELLOW, 190, 128), long: 4.6,
          m: (q) => ({ hand: [H0, ...tap(1, 160, 142), ...tap(2.2, q.x("a", 6), q.y("a")), ...away(2.7)], c1: [{}, ...pick(1)], b: [{ o: 0 }, [2.3, 2.45, { o: 1 }]] }) },
        { title: "Only a part of a word", text: "Put your finger <b>below the word</b>, not on it, and drag sideways. The letters above your finger get the color.",
          html: full + bar("b", "a", 12, 17, PINK) + txt("a", NIGHT, 46, 32), long: 4.4,
          m: (q) => ({ hand: [H0, [0.3, 0.8, { x: q.x("a", 12.5), y: q.y("a") + 30, o: 1 }], [0.9, 1, { s: 0.86 }], [1.2, 2.4, { x: q.x("a", 16.5) }], [2.6, 2.75, { s: 1 }], ...away(2.9)], b: wipe(1.05, 1.35) }) },
        { title: "One color for each sound", text: "Words that rhyme get the same color. One word can have more than one color, so you can show the rhymes inside it too.",
          html: full + bar("p0", "a", 6, 10, PINK) + bar("p1", "b", 2, 6, PINK) + bar("y0", "a", 13, 15, YELLOW) + bar("y1", "b", 13, 15, YELLOW) + txt("a", "Late night flow", 34, 32) + txt("b", "bright and slow", 90, 32), long: 4.6,
          m: () => ({ p0: wipe(0.5), p1: wipe(1), y0: wipe(1.9), y1: wipe(2.4) }) },
        { title: "Change it or remove it", text: "Tap a highlight with <b>another color</b> to change it. To remove it, choose <b>Clear</b> and tap it. <b>Underline</b> works like Highlight. Undo is at the bottom.",
          html: full + bar("b", "a", 0, 7, PINK) + bar("c", "a", 0, 7, BLUE) + txt("a", "tonight", 34, 42) + dot("d", BLUE, 96, 130) + el("x", "bt ink", 150, 126, 76, 32, "Clear"), long: 5.8,
          m: (q) => ({ hand: [H0, ...tap(0.9, 108, 144), ...tap(1.9, q.x("a", 3), q.y("a")), ...tap(3.2, 188, 144), ...tap(4.2, q.x("a", 4), q.y("a")), ...away(4.6)], d: [{}, ...pick(0.9), ...pick(3.2, 0)], x: [{}, ...pick(3.2)], c: [{ o: 0 }, [2, 2.15, { o: 1 }], [4.25, 4.5, { o: 0 }]], b: [{}, [2.1, 2.15, { o: 0 }]] }) },
        { title: "Small words", text: "Pinch with <b>two fingers</b> to zoom in, and drag up or down to scroll. When the lyrics are on slides, swipe to get to the next one.",
          html: video(10, 10, 300, 160, el("g", "gr", 0, 0, 300, 160, bar("b", "a", 3, 9, PINK) + txt("a", NIGHT, 42, 17, { w: 300 }) + txt("b2", "stay with me", 66, 17, { w: 300 }) + txt("c", "all night long", 90, 17, { w: 300 }))) + el("f0", "fi", 138, 78, 24, 24) + el("f1", "fi", 158, 78, 24, 24), long: 4.6,
          m: () => ({ g: [{}, [0.9, 2, { s: 1.75 }], [2.5, 3.4, { y: -32 }]], f0: [{ o: 0 }, [0.4, 0.7, { o: 1 }], [0.9, 2, { x: -66, y: 34 }], [2.05, 2.3, { o: 0 }]], f1: [{ o: 0 }, [0.4, 0.7, { o: 1 }], [0.9, 2, { x: 66, y: -34 }], [2.05, 2.3, { o: 0 }]], hand: [{ x: 210, y: 130, o: 0 }, [2.15, 2.45, { o: 1 }], [2.5, 3.4, { y: 76 }], ...away(3.6)] }) },
      ],
    },
    {
      key: "syllables", name: "Syllables", icon: "scissors", about: "Let the app split the words for you",
      slides: [
        { title: "Let it split the words", text: "Switch on <b>Split words into syllables</b> in Highlight. <b>Dotted lines</b> show where the syllables of a word meet. They are not in your video.",
          html: video(10, 10, 300, 108) + txt("a", "happy hesitation", 36, 33) + cut("k0", "a", 3) + cut("k1", "a", 8) + cut("k2", "a", 10) + cut("k3", "a", 12) + sw(40, 137, "Split words into syllables"), long: 4.6,
          m: () => Object.assign({ hand: [H0, ...tap(1.1, 62, 148), ...away(1.5)], sw: [{}, ...pick(1.1)] }, each("k", 4, (i) => [{ o: 0, sy: 0.2 }, [1.4 + i * 0.18, 1.7 + i * 0.18, { o: 1, sy: 1 }]])) },
        { title: "Tap a syllable", text: "Now <b>one tap takes one syllable</b>. There is no dragging here. The word you tapped also shows below the switch in big pieces, and you can tap those too.",
          html: full + bar("b", "a", 10, 12, PINK) + bar("c", "a", 3, 5, BLUE) + txt("a", "happy hesitation", 60, 33) + cut("k0", "a", 3) + cut("k1", "a", 8) + cut("k2", "a", 10) + cut("k3", "a", 12), long: 4.6,
          m: (q) => ({ hand: [H0, ...tap(1.1, q.x("a", 11), q.y("a")), ...tap(2.5, q.x("a", 4), q.y("a")), ...away(3)], b: [{ o: 0 }, [1.2, 1.35, { o: 1 }]], c: [{ o: 0 }, [2.6, 2.75, { o: 1 }]] }) },
        { title: "Is a word split wrong?", text: "Tap the word and press <b>Fix</b>. Then tap <b>between two letters</b> to split there, or tap a gap to join the two sides. It is right in all your projects from then on.",
          html: video(10, 10, 300, 108) + txt("a", "happy", 32, 44) + cut("k0", "a", 2) + cut("k1", "a", 3) + btn("f", "Fix", 128, 130, 64, 34), long: 5.4,
          m: (q) => ({ hand: [H0, ...tap(1.1, 162, 150), ...tap(2.6, q.x("a", 3), q.y("a")), ...away(3.1)], f: [{}, ...push(1.1), ...pick(1.1), ...pick(3.2, 0)], k0: [{}, [2.65, 2.9, { o: 0, sy: 0.2 }]], k1: [{ o: 0, sy: 0.2 }, [2.65, 2.9, { o: 1, sy: 1.15 }], [3, 3.2, { sy: 1 }]] }) },
      ],
    },
    {
      key: "copy", name: "Copy with highlights", icon: "copy", about: "For a hook that comes back",
      slides: [
        { title: "The hook comes back", text: "You highlight it only once. <b>Copy with highlights</b> gives the same lines the same colors. The button is in Lyrics and in Highlight.",
          html: full + bar("p", "a", 2, 4, YELLOW) + bar("q", "a", 15, 20, PINK) + bar("p2", "b", 2, 4, YELLOW) + bar("q2", "b", 15, 20, PINK) + txt("a", "Stay with me tonight", 24, 24) + lines("l", 44, 76, [150, 190], 20, "ink") + txt("b", "Stay with me tonight", 118, 24), long: 4.4,
          m: () => ({ p2: [{ o: 0, y: -94 }, [1, 1.1, { o: 1 }], [1.1, 1.9, { y: 0 }]], q2: [{ o: 0, y: -94 }, [1.15, 1.25, { o: 1 }], [1.25, 2.05, { y: 0 }]] }) },
        { title: "Choose the lines", text: "Tap the lines you want, or the <b>name of a part</b> for all of it. Then tap <b>Copy</b>. You can also copy from another project.",
          html: el("r0", "cr", 24, 14, 272, 32, "<i></i><b></b>") + el("r1", "cr", 24, 50, 272, 32, '<i></i><b style="width:130px"></b>') + el("r2", "cr", 24, 86, 272, 32, '<i></i><b style="width:90px"></b>') + btn("c", "Copy", 196, 130, 100, 36, 1), long: 5,
          m: () => ({ hand: [H0, ...tap(1, 120, 32), ...tap(1.9, 130, 68), ...tap(3, 246, 150), ...away(3.5)], r0: [{}, ...pick(1)], r1: [{}, ...pick(1.9)], c: [{}, ...push(3)] }) },
        { title: "Choose where they go", text: "Are the same words in the lyrics already? One tap gives them the highlights. Or tap a place between two lines to <b>paste them there</b> as new lines.",
          html: full + lines("u", 40, 32, [170, 130], 20, "ink") + el("sl", "sl", 30, 76, 260, 20, "<span>+</span>") + bar("p", "a", 0, 4, YELLOW) + txt("a", "Stay with me", 76, 24) + lines("d", 40, 112, [150, 190], 20, "ink"), long: 4.6,
          m: () => ({ hand: [H0, ...tap(1.1, 160, 86), ...away(1.6)], sl: [{}, [1.15, 1.35, { o: 0 }]], a: [{ o: 0, s: 0.8 }, [1.4, 1.8, { o: 1, s: 1 }]], p: [{ o: 0 }, [1.7, 1.9, { o: 1 }]], d0: [{ y: -8 }, [1.3, 1.6, { y: 6 }]], d1: [{ y: -8 }, [1.3, 1.6, { y: 6 }]] }) },
        { title: "It tells you, too", text: "When a line comes back without highlights, a note shows up in Highlight. Tap <b>Same colors</b> and it is done.",
          html: video(10, 10, 300, 92) + bar("p", "a", 2, 4, YELLOW) + bar("q", "a", 15, 20, PINK) + txt("a", "Stay with me tonight", 40, 27) + el("no", "pa", 10, 116, 300, 50, "<small>One line comes back</small>") + btn("s", "Same colors", 176, 124, 124, 34, 1), long: 4.6,
          m: () => ({ no: come(0.4, { y: 20 }), s: [{ o: 0 }, [0.5, 0.8, { o: 1 }], ...push(1.7)], hand: [H0, ...tap(1.7, 240, 144), ...away(2.2)], p: wipe(1.9), q: wipe(2.05) }) },
      ],
    },
    {
      key: "timing", name: "Timing", icon: "clock", about: "When every highlight and line comes",
      slides: [
        { title: "Tap along", text: "Press play. When you hear the highlight that is shown, <b>tap the big button</b>. The next one comes up by itself, so you go through the whole song like this.",
          html: video(10, 8, 300, 62) + bar("b", "a", 3, 9, PINK) + bar("c", "a", 12, 17, YELLOW) + txt("a", NIGHT, 22, 28) + wave("w", 20, 80, 280, 30) + el("ph", "ph", 20, 76, 2, 38) + btn("g", "Tap when you hear it", 20, 126, 280, 40, 1), long: 4.8,
          m: () => ({ ph: [{}, [0.2, 4.2, { x: 270 }]], hand: [{ x: 200, y: 176, o: 0 }, ...tap(1.4, 180, 148), ...tap(2.9, 180, 148), ...away(3.5)], g: [{}, ...push(1.4), ...push(2.9)], b: wipe(1.45), c: wipe(2.95) }) },
        { title: "Hold it for long words", text: "<b>Hold the button</b> for as long as the word lasts. The color takes just as long to come in. A short tap gives the normal length.",
          html: video(10, 8, 300, 62) + bar("b", "a", 10, 17, PINK) + txt("a", NIGHT, 22, 28) + block("k", "", PINK, 60, 82, 200) + btn("g", "Tap when you hear it", 20, 126, 280, 40, 1), long: 4.6,
          m: () => ({ hand: [{ x: 200, y: 176, o: 0 }, [0.5, 0.95, { x: 180, y: 148, o: 1 }], [1, 1.1, { s: 0.82 }], [2.9, 3.05, { s: 1 }], ...away(3.2)], g: [{}, [1, 1.1, { s: 0.95 }], [2.9, 3.05, { s: 1 }]], b: wipe(1.1, 1.8), k: wipe(1.1, 1.8) }) },
        { title: "Correct a time", text: "Tap a highlight in the list. <b>− and +</b> move it in small steps, or type the time. <b>Set</b> takes the time where the song is right now.",
          html: el("r", "pa", 16, 20, 288, 124, "<strong>tonight</strong>") + btn("mi", "−", 34, 82, 38, 38) + ["0:12.50", "0:12.55", "0:12.60", "0:14.00"].map((v, i) => el("n" + i, "nu", 80, 82, 82, 38, v)).join("") + btn("pl", "+", 170, 82, 38, 38) + btn("se", "Set", 216, 82, 72, 38, 1), long: 5.2,
          m: () => ({ hand: [H0, ...tap(1.1, 190, 102), ...tap(1.8, 190, 102), ...tap(3.3, 254, 102), ...away(3.8)], pl: [{}, ...push(1.1), ...push(1.8)], se: [{}, ...push(3.3)], n0: [{}, ...away(1.1).map(([a]) => [a, a + 0.01, { o: 0 }])], n1: [{ o: 0 }, [1.1, 1.11, { o: 1 }], [1.8, 1.81, { o: 0 }]], n2: [{ o: 0 }, [1.8, 1.81, { o: 1 }], [3.3, 3.31, { o: 0 }]], n3: [{ o: 0 }, [3.3, 3.31, { o: 1 }]] }) },
        { title: "Advanced: the timeline", text: "Here every highlight is a block above the sound. <b>Drag the middle</b> to move it, <b>pull an end</b> to change its length. Tap an empty place to put the next one there.",
          html: el("la", "pa", 10, 30, 300, 52) + block("p", "So", BLUE, 22, 41, 52) + block("q", "bright", PINK, 92, 41, 60) + block("s", "night", YELLOW, 236, 41, 56) + wave("w", 14, 96, 292, 48) + el("ph", "ph", 159, 22, 2, 130), long: 5.4,
          m: () => ({ hand: [H0, [0.4, 0.9, { x: 122, y: 60, o: 1 }], [1, 1.1, { s: 0.84 }], [1.2, 1.9, { x: 158 }], [2, 2.1, { s: 1 }], [2.3, 2.7, { x: 188 }], [2.8, 2.9, { s: 0.84 }], [3, 3.8, { x: 226 }], [3.9, 4, { s: 1 }], ...away(4.1)], q: [{}, [1.2, 1.9, { x: 36 }], [3, 3.8, { w: 98 }]] }) },
        { title: "No times at all", text: "Want to see all highlights the whole time? Switch on <b>All highlights from the start</b>. Every highlight counts as 0 seconds then, and there is nothing to set.",
          html: video(10, 10, 300, 108) + bar("b0", "a", 6, 10, PINK) + bar("b1", "b", 2, 6, PINK) + bar("b2", "a", 13, 15, YELLOW) + bar("b3", "b", 13, 15, YELLOW) + txt("a", "Late night flow", 22, 28) + txt("b", "bright and slow", 64, 28) + sw(40, 137, "All highlights from the start"), long: 4.2,
          m: () => Object.assign({ hand: [H0, ...tap(1.2, 62, 148), ...away(1.7)], sw: [{}, ...pick(1.2)] }, each("b", 4, () => [{ o: 0 }, [1.3, 1.6, { o: 1 }]])) },
        { title: "Lines and slides", text: "With <b>Slides</b>, <b>Line by line</b> or <b>Focus</b> (in Style), a switch on top changes between <b>Highlights</b> and <b>Lines</b>. The lines get their times the same way. Highlights without a time come in with their line.",
          html: btn("h", "Highlights", 60, 8, 104, 28) + btn("l", "Lines", 168, 8, 92, 28) + video(40, 44, 240, 76) + bar("b0", "x0", 0, 4, YELLOW) + bar("b1", "x1", 4, 9, PINK) + txt("x0", "Stay with me", 50, 19, { cls: "left", x: 58, w: 200 }) + txt("x1", "all night long", 72, 19, { cls: "left", x: 58, w: 200 }) + txt("x2", "till it is over", 94, 19, { cls: "left", x: 58, w: 200 }) + btn("g", "Tap when you hear it", 40, 130, 240, 38, 1), long: 5.4,
          m: () => ({ h: [{ on: 1 }, ...pick(0.8, 0)], l: [{}, ...pick(0.8)], hand: [{ x: 250, y: 90, o: 0 }, ...tap(0.8, 214, 26), ...tap(1.9, 170, 150), ...tap(2.8, 170, 150), ...tap(3.7, 170, 150), ...away(4.2)], g: [{}, ...push(1.9), ...push(2.8), ...push(3.7)], x0: come(1.95, { y: 8 }), b0: come(1.95, { y: 8 }), x1: come(2.85, { y: 8 }), b1: come(2.85, { y: 8 }), x2: come(3.75, { y: 8 }) }) },
        { title: "Everything a little earlier", text: "Is all of it too late or too early? <b>Move all times</b> shifts everything together. Is the rap too fast to tap along? The <b>1×</b> button plays the song slower while you set the times.",
          html: el("la", "pa", 10, 20, 300, 52) + block("p", "", BLUE, 50, 31, 46) + block("q", "", PINK, 120, 31, 66) + block("s", "", YELLOW, 216, 31, 50) + el("t", "la", 24, 112, 130, 30, "Move all times") + btn("mi", "−", 174, 106, 40, 38) + btn("pl", "+", 246, 106, 40, 38), long: 4.6,
          m: () => { const go = [{}, [1.1, 1.3, { x: -10 }], [1.8, 2, { x: -20 }], [2.5, 2.7, { x: -30 }]]; return { hand: [H0, ...tap(1.1, 196, 126), ...tap(1.8, 196, 126), ...tap(2.5, 196, 126), ...away(3)], mi: [{}, ...push(1.1), ...push(1.8), ...push(2.5)], p: go, q: go, s: go }; } },
      ],
    },
    {
      key: "trim", name: "Trim", icon: "scissors", about: "Only a part of the song",
      slides: [
        { title: "Only a part of the song", text: "Move <b>Video starts at</b> and <b>Video ends at</b>. What is outside of them is not in the video. Your times stay on the right words.",
          html: wave("w", 20, 46, 280, 64) + el("m0", "ma", 20, 38, 1, 80) + el("m1", "ma", 300, 38, 1, 80) + el("h0", "ph big", 18, 32, 5, 92) + el("h1", "ph big", 297, 32, 5, 92), long: 5,
          m: () => ({ hand: [{ x: 21, y: 176, o: 0 }, [0.3, 0.7, { y: 128, o: 1 }], [0.9, 1.9, { x: 91 }], [2, 2.5, { x: 299 }], [2.7, 3.7, { x: 239 }], ...away(3.9)], h0: [{}, [0.9, 1.9, { x: 70 }]], m0: [{ w: 0 }, [0.9, 1.9, { w: 71 }]], h1: [{}, [2.7, 3.7, { x: -60 }]], m1: [{ w: 0 }, [2.7, 3.7, { w: 60, x: -60 }]] }) },
        { title: "Exactly where you hear it", text: "Play the song and stop at the right moment. Then press <b>Start at</b> or <b>End at</b>: the video starts or ends exactly there.",
          html: wave("w", 20, 24, 280, 60) + el("m0", "ma", 20, 18, 1, 72) + el("ph", "ph", 20, 14, 2, 80) + btn("s", "Start at 0:24", 84, 116, 152, 40, 1), long: 4.8,
          m: () => ({ ph: [{}, [0.3, 1.8, { x: 92 }]], hand: [H0, ...tap(2.5, 170, 138), ...away(3)], s: [{}, ...push(2.5)], m0: [{ w: 0 }, [2.6, 3, { w: 92 }]] }) },
        { title: "No song?", text: "Without a song you choose here <b>how long the video is</b>. You can add a song later. Your highlights and their times stay.",
          html: video(100, 16, 120, 68, '<b style="top:28%;width:60%"></b><b style="top:54%;width:44%"></b>') + ["0:30", "1:00", "1:30"].map((v, i) => el("n" + i, "nu", 120, 94, 80, 26, v)).join("") + el("tr", "tr", 40, 144, 240, 4) + el("fl", "tr full", 40, 144, 60, 4) + el("kn", "kn", 90, 136, 20, 20), long: 4.6,
          m: () => ({ hand: [{ x: 100, y: 178, o: 0 }, [0.3, 0.7, { y: 148, o: 1 }], [0.9, 2.4, { x: 220 }], ...away(2.8)], kn: [{}, [0.9, 2.4, { x: 120 }]], fl: [{}, [0.9, 2.4, { w: 180 }]], n0: [{}, [1.45, 1.46, { o: 0 }]], n1: [{ o: 0 }, [1.45, 1.46, { o: 1 }], [1.95, 1.96, { o: 0 }]], n2: [{ o: 0 }, [1.95, 1.96, { o: 1 }]] }) },
      ],
    },
    {
      key: "style", name: "Style", icon: "palette", about: "Looks, animations, fonts and background",
      slides: [
        { title: "The look of the highlights", text: "Open <b>Highlight and underline</b> and choose one: solid, marker, outline, neon and more. Opacity, round corners, height, glow and shadow are there too.",
          html: full + bar("b0", "a", 0, 7, PINK) + bar("b1", "a", 0, 7, PINK, "pill") + bar("b2", "a", 0, 7, PINK, "line") + bar("b3", "a", 0, 7, PINK, "low") + txt("a", "tonight", 56, 48), long: 5.2,
          m: () => each("b", 4, (i) => [{ o: i ? 0 : 1, s: i ? 0.9 : 1 }].concat(i ? [[0.2 + i * 1.1, 0.5 + i * 1.1, { o: 1, s: 1 }]] : [], i < 3 ? [[1.3 + i * 1.1, 1.5 + i * 1.1, { o: 0 }]] : [])) },
        { title: "How they come in", text: "In <b>Highlight animation</b> you choose how the color shows up: wipe, pop, fade and many more. It takes as long as you set in Timing.",
          html: full + bar("b", "a", 0, 4, PINK) + bar("c", "d", 0, 3, YELLOW) + bar("e", "f", 0, 4, BLUE) + txt("a", "Wipe", 66, 34, { x: 14, w: 104 }) + txt("d", "Pop", 66, 34, { x: 114, w: 92 }) + txt("f", "Fade", 66, 34, { x: 204, w: 104 }), long: 4.6,
          m: () => ({ b: wipe(0.5, 0.6), c: [{ s: 0 }, [1.5, 1.75, { s: 1.15 }], [1.75, 1.9, { s: 1 }]], e: [{ o: 0 }, [2.4, 3.1, { o: 1 }]] }) },
        { title: "The words on them", text: "<b>Words on a highlight</b> can change their color, and the word can jump, grow or shake when its highlight comes.",
          html: full + el("g", "gr", 0, 0, 320, 180, bar("b", "a", 0, 7, PINK) + txt("a", "tonight", 56, 48)), long: 3.6,
          m: () => ({ b: wipe(0.8, 0.4), a: [{}, ...pick(1)], g: [{}, [0.8, 1, { y: -14 }], [1, 1.25, { y: 0 }], [1.25, 1.4, { y: -4 }], [1.4, 1.55, { y: 0 }]] }) },
        { title: "Font and text", text: "Choose a <b>font</b> or add your own file. In <b>Text</b> and <b>Layout</b> you set the size, color, outline, line gap and if it stands left, in the middle or right.",
          html: full + txt("a", "tonight", 58, 42) + txt("b", "tonight", 58, 42, { cls: "serif" }) + txt("c", "tonight", 58, 42, { cls: "mono" }), long: 5.4,
          m: () => ({ a: [{}, [1, 1.25, { o: 0 }]], b: [{ o: 0 }, [1.1, 1.35, { o: 1 }], [2.2, 2.45, { o: 0 }]], c: [{ o: 0 }, [2.3, 2.55, { o: 1 }], [3.2, 4, { s: 1.45 }]] }) },
        { title: "Background", text: "One color, a gradient, soft spots of color or your own <b>photo</b>. On top you can add a pattern, some grain or dark edges. “Surprise me” mixes one for you.",
          html: full + el("g0", "vi g0", 10, 10, 300, 160) + el("g1", "vi g1", 10, 10, 300, 160) + el("g2", "vi g2", 10, 10, 300, 160) + txt("a", "tonight", 58, 46) + txt("b", "tonight", 58, 46, { cls: "white" }), long: 5.4,
          m: () => ({ a: [{}, [1, 1.3, { o: 0 }]], b: [{ o: 0 }, [1, 1.3, { o: 1 }]], g0: [{ o: 0 }, [1, 1.3, { o: 1 }]], g1: [{ o: 0 }, [2.2, 2.6, { o: 1 }]], g2: [{ o: 0 }, [3.4, 3.8, { o: 1 }]] }) },
        { title: "Keep your style", text: "Save the whole look in <b>My styles</b>. In your next video you get it back with one tap.",
          html: el("t", "vi g1", 90, 12, 140, 78, "<strong>tonight</strong>") + el("s0", "slt", 46, 118, 68, 40) + el("s1", "slt", 126, 118, 68, 40) + el("s2", "slt", 206, 118, 68, 40) + el("k", "vi g1", 90, 12, 140, 78, "<strong>tonight</strong>") + el("st", "icn", 222, 6, 28, 28, ICON.star), long: 4.2,
          m: () => ({ st: [{ o: 0, s: 0.4 }, [0.6, 0.9, { o: 1, s: 1.2 }], [0.9, 1, { s: 1 }]], k: [{}, [1.3, 2.1, { s: 0.486, y: 87 }]] }) },
      ],
    },
    {
      key: "slides", name: "Slides and movement", icon: "motion", about: "How the lyrics move in the video",
      slides: [
        { title: "Scroll", text: "One long page. Drag the lyrics to a place, go to a time in the song and tap <b>Add keyframe</b>. Between two keyframes the page moves by itself.",
          html: video(10, 8, 300, 106, el("g", "gr", 0, 0, 300, 220, lines("l", 30, 22, [170, 130, 190, 150, 180, 120, 160, 140], 24, "ink"))) + el("tr", "tr", 20, 128, 280, 4) + el("k0", "ke", 15, 124, 12, 12) + el("k1", "ke", 225, 124, 12, 12) + el("ph", "ph", 20, 120, 2, 20) + btn("a", "+ Add keyframe", 84, 146, 152, 28), long: 6,
          m: () => ({ hand: [H0, [0.3, 0.8, { x: 240, y: 90, o: 1 }], [1, 1.7, { y: 36 }], ...tap(2.5, 176, 160), ...away(2.9)], g: [{}, [1, 1.7, { y: -72 }], [3.2, 3.5, { y: 0 }], [3.7, 5.4, { y: -72 }]], ph: [{ x: 210 }, [3.2, 3.5, { x: 0 }], [3.7, 5.4, { x: 210 }]], a: [{}, ...push(2.5)], k1: [{ o: 0, s: 0 }, [2.55, 2.8, { o: 1, s: 1 }]] }) },
        { title: "Slides", text: "The lyrics stand still, <b>a few lines at a time</b>. Then the next ones take their place. You choose how the change looks: rise, fade, push, zoom or cut.",
          html: video(10, 10, 300, 160, lines("a", 50, 46, [180, 140, 196], 26, "ink") + lines("b", 50, 46, [150, 190, 130], 26, "ink")), long: 4.4,
          m: () => Object.assign(each("a", 3, (i) => [{}, [1.3 + i * 0.08, 1.6 + i * 0.08, { o: 0, y: -16 }]]), each("b", 3, (i) => [{ o: 0, y: 20 }, [1.6 + i * 0.1, 2 + i * 0.1, { o: 1, y: 0 }]])) },
        { title: "Line by line", text: "A slide fills up <b>one line at a time</b>, and the lines that are over get a little darker. Good for showing each line when it is rapped.",
          html: video(10, 10, 300, 160, lines("a", 50, 34, [180, 140, 196, 150], 26, "ink")), long: 5,
          m: () => each("a", 4, (i) => [{ o: 0, y: 12 }, [0.4 + i * 0.9, 0.75 + i * 0.9, { o: 1, y: 0 }]].concat(i < 3 ? [[1.3 + i * 0.9, 1.65 + i * 0.9, { o: 0.45 }]] : [])) },
        { title: "Focus", text: "The line that is on moves to the <b>middle</b> and stays bright. The ones around it are dimmed.",
          html: video(10, 10, 300, 160, el("g", "gr", 0, 0, 300, 260, lines("a", 50, 76, [180, 140, 196, 150], 30, "ink"))), long: 4.8,
          m: () => Object.assign({ g: [{}, [1, 1.45, { y: -30 }], [2.2, 2.65, { y: -60 }], [3.4, 3.85, { y: -90 }]] }, each("a", 4, (i) => [{ o: i ? 0.3 : 1 }].concat(i ? [[1 + (i - 1) * 1.2, 1.45 + (i - 1) * 1.2, { o: 1 }]] : [], i < 3 ? [[1 + i * 1.2, 1.45 + i * 1.2, { o: 0.3 }]] : []))) },
        { title: "What is on a slide", text: "Choose <b>how many lines</b> fit on a slide. Want to do it yourself? Open the slides and tap <b>New slide from here</b> between two lines, or join two slides.",
          html: el("s", "vi", 60, 12, 200, 156) + el("s2", "vi", 60, 96, 200, 72) + lines("a", 84, 34, [130, 100], 24, "ink") + el("cu", "sl ink", 70, 78, 180, 22, "<span>New slide from here</span>") + lines("b", 84, 116, [120, 140], 24, "ink"), long: 4.8,
          m: () => ({ hand: [H0, ...tap(1.4, 166, 90), ...away(1.9)], cu: [{}, ...push(1.4), [1.5, 1.7, { o: 0 }]], s: [{}, [1.6, 1.61, { h: 84 }], [1.61, 2, { h: 70 }]], s2: [{ o: 0 }, [1.6, 1.61, { o: 1 }], [1.61, 2, { y: 4 }]], b0: [{}, [1.61, 2, { y: 4 }]], b1: [{}, [1.61, 2, { y: 4 }]] }) },
        { title: "When they come", text: "Tap <b>Set the times</b>. In Timing every slide or line gets its moment, with the same buttons and the same timeline as the highlights.",
          html: video(70, 8, 180, 92, lines("a", 28, 24, [110, 84], 24, "ink") + lines("b", 28, 24, [90, 120], 24, "ink") + lines("c", 28, 24, [124, 70], 24, "ink")) + wave("w", 20, 122, 280, 40) + el("k1", "ke", 104, 106, 12, 12) + el("k2", "ke", 204, 106, 12, 12) + el("ph", "ph", 20, 112, 2, 56), long: 5,
          m: () => { const sl = (n, a, b) => each(n, 2, () => [{ o: a ? 0 : 1, y: a ? 14 : 0 }].concat(a ? [[a, a + 0.35, { o: 1, y: 0 }]] : [], b ? [[b - 0.05, b + 0.2, { o: 0, y: -12 }]] : [])); return Object.assign({ ph: [{}, [0.2, 4.4, { x: 276 }]], k1: [{}, [1.55, 1.7, { s: 1.5 }], [1.7, 1.9, { s: 1 }]], k2: [{}, [3, 3.15, { s: 1.5 }], [3.15, 3.35, { s: 1 }]] }, sl("a", 0, 1.6), sl("b", 1.7, 3.05), sl("c", 3.15, 0)); } },
      ],
    },
    {
      key: "export", name: "Export", icon: "down", about: "Make the video and post it",
      slides: [
        { title: "Look at the list first", text: "It shows what is there and what is still missing. Tap the link next to a line to go right to it.",
          html: ["Lyrics added", "Song added", "Highlights have a time"].map((t, i) => el("r" + i, "rw", 40, 22 + i * 46, 240, 38, t) + el("k" + i, "icn good", 244, 26 + i * 46, 30, 30, ICON.check)).join("") + el("l", "lk", 232, 114, 44, 38, "Set"), long: 4.8,
          m: () => ({ k0: come(0.5), k1: come(0.9), k2: come(2.6), l: [{}, [2.3, 2.5, { o: 0 }]], hand: [H0, ...tap(2, 254, 136), ...away(2.4)] }) },
        { title: "Quality", text: "<b>1080p</b> looks best. 720p and 480p are faster to make and smaller. <b>60 frames</b> per second move smoother, but take longer.",
          html: ["480p", "720p", "1080p"].map((t, i) => btn("q" + i, t, 22 + i * 94, 40, 88, 60)).join("") + btn("f0", "30", 92, 122, 64, 32) + btn("f1", "60", 164, 122, 64, 32), long: 4.6,
          m: () => ({ q1: [{ on: 1 }, ...pick(1.2, 0)], q2: [{}, ...push(1.2), ...pick(1.2)], f0: [{ on: 1 }, ...pick(2.4, 0)], f1: [{}, ...push(2.4), ...pick(2.4)], hand: [H0, ...tap(1.2, 260, 74), ...tap(2.4, 200, 142), ...away(2.9)] }) },
        { title: "Make the video", text: "Tap <b>Export video</b> and wait for the bar. The finished video is saved in your <b>downloads</b>. Chrome works best. If the video has a green flash, switch on Safe mode.",
          html: video(100, 12, 120, 68, '<b style="top:28%;width:60%"></b><b style="top:54%;width:44%"></b>') + el("pc", "nu", 110, 86, 100, 32, "0%") + el("tr", "tr fat", 40, 130, 240, 8) + el("fl", "tr fat full", 40, 130, 1, 8) + el("fi", "icn good", 140, 142, 36, 36, ICON.down), long: 4.8,
          m: () => ({ pc: [{ num: 0 }, [0.4, 2.8, { num: 100 }]], fl: [{ w: 0 }, [0.4, 2.8, { w: 240 }]], fi: [{ o: 0, y: -14 }, [3, 3.3, { o: 1, y: 0 }], [3.3, 3.6, { y: 4 }], [3.6, 3.9, { y: 0 }]] }) },
        { title: "The logo", text: "The small <b>ihh_highlighted</b> logo helps other people find this free tool. It would be nice if you keep it, but you can switch it off here.",
          html: video(40, 8, 240, 124, '<b style="top:26%;width:60%"></b><b style="top:44%;width:44%"></b>') + el("lo", "lo", 176, 104, 96, 20, "ihh_<b>highlighted</b>") + sw(40, 146, "ihh_highlighted logo"), long: 4.8,
          m: () => ({ sw: [{ on: 1 }, ...pick(1.3, 0), ...pick(3, 1)], lo: [{}, [1.4, 1.7, { o: 0, s: 0.8 }], [3.1, 3.4, { o: 1, s: 1 }]], hand: [H0, ...tap(1.3, 62, 158), ...tap(3, 62, 158), ...away(3.5)] }) },
        { title: "Want it on my channel?", text: "Tap <b>Share with ihh_highlighted</b> and send me your project. I may upload it on my channel, with credits to you.",
          html: el("c", "pa", 24, 58, 96, 62, "<strong>My song</strong>") + el("se", "icn", 142, 70, 38, 38, ICON.send) + el("ch", "pa", 200, 58, 96, 62, '<span class="wm"><span>ihh_<b>highlighted</b></span></span>') + el("h", "icn good", 232, 22, 32, 32, ICON.check), long: 4.2,
          m: () => ({ c: [{}, [0.8, 1.7, { x: 176, s: 0.3 }], [1.6, 1.75, { o: 0 }]], se: [{ o: 0.4 }, [0.7, 1, { o: 1, x: 8 }], [1.4, 1.8, { o: 0.4, x: 0 }]], ch: [{}, [1.6, 1.8, { s: 1.12 }], [1.8, 2, { s: 1 }]], h: come(2) }) },
      ],
    },
  ];
  const of = (k) => SECTIONS.find((s) => s.key === k);

  // ---- the stage ----
  const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let run = 0; // the picture that is moving now
  function show(box, S) {
    const my = ++run, inn = document.createElement("div");
    inn.className = "tu-in";
    inn.innerHTML = S.html + `<div data-a="hand" class="ha">${ICON.hand}</div>`;
    box.replaceChildren(inn);
    const A = {};
    inn.querySelectorAll("[data-a]").forEach((e) => (A[e.dataset.a] = { e, l: [] }));
    const spot = (n, i) => { const p = A[n].e, l = p.querySelectorAll("i"), k = Math.floor(i), at = (j) => (j < l.length ? l[j].offsetLeft : l[l.length - 1].offsetLeft + l[l.length - 1].offsetWidth); return p.offsetLeft + at(k) + (i % 1 ? (at(k + 1) - at(k)) * (i % 1) : 0); };
    const q = { x: (n, i) => spot(n, i), y: (n) => A[n].e.offsetTop + A[n].e.offsetHeight * 0.56 };
    function place() { // highlights and dotted lines go where the letters are. Done again when the font is there
      inn.querySelectorAll("[data-of]").forEach((e) => {
        const [n, a, b] = e.dataset.of.split(","), p = A[n].e, h = p.offsetHeight, x = spot(n, +a);
        e.style.left = x + "px"; e.style.top = p.offsetTop + h * 0.13 + "px"; e.style.height = h * 0.74 + "px";
        if (e.tagName === "U") e.style.width = spot(n, +b) - x + "px";
      });
      const m = S.m(q);
      Object.keys(A).forEach((n) => { const l = (A[n].l = m[n] || [n === "hand" ? { o: 0 } : {}]); if (l[0].sx !== undefined) A[n].e.style.transformOrigin = "0 50%"; }); // what grows, grows to the right
    }
    place();
    if (document.fonts && document.fonts.load) document.fonts.load("bold 30px jost").then(() => { if (my === run) place(); }, () => {});
    function draw(t) {
      Object.values(A).forEach(({ e, l }) => {
        const v = Object.assign({ x: 0, y: 0, s: 1, sx: 1, sy: 1, o: 1, r: 0 }, l[0]);
        for (let i = 1; i < l.length && t > l[i][0]; i++) { const [a, b, to] = l[i], k = ease((t - a) / (b - a)); for (const n in to) { const was = v[n] === undefined ? (n === "w" ? parseFloat(e.style.width) : n === "h" ? parseFloat(e.style.height) : 0) : v[n]; v[n] = was + (to[n] - was) * k; } }
        e.style.transform = `translate(${v.x}px,${v.y}px) rotate(${v.r}deg) scale(${v.s * v.sx},${v.s * v.sy})`;
        e.style.opacity = v.o;
        if (v.w !== undefined) e.style.width = v.w + "px";
        if (v.h !== undefined) e.style.height = v.h + "px";
        if (v.num !== undefined) e.textContent = Math.round(v.num) + "%";
        e.classList.toggle("on", v.on > 0.5);
      });
      inn.style.opacity = calm ? 1 : ease(t / 0.3) - ease((t - S.long + 0.35) / 0.35);
    }
    // sizes that change start from what the stage says, not from where the last round ended
    Object.values(A).forEach((a) => { const w = parseFloat(a.e.style.width), h = parseFloat(a.e.style.height); a.size = [w, h]; });
    const begin = () => Object.values(A).forEach(({ e, l, size }) => { if (l.some((m) => (Array.isArray(m) ? m[2] : m).w !== undefined)) e.style.width = size[0] + "px"; if (l.some((m) => (Array.isArray(m) ? m[2] : m).h !== undefined)) e.style.height = size[1] + "px"; });
    const t0 = performance.now();
    let wide = 0;
    (function frame() {
      if (my !== run || !inn.isConnected || !box.closest("dialog").open) return;
      if (box.clientWidth !== wide) { wide = box.clientWidth; inn.style.transform = `scale(${wide / 320})`; }
      begin();
      draw(calm ? S.long - 0.6 : ((performance.now() - t0) / 1000) % S.long);
      if (!calm) requestAnimationFrame(frame); else setTimeout(frame, 400);
    })();
  }

  // ---- the window ----
  function view(list, s, n, o) { // list: the sections, s: which one, n: which slide. o.all: with the list of all sections, o.short: only the first n slides
    const X = '<button type="button" class="icon x" data-close aria-label="Close">' + ICON.close + "</button>";
    const d = Popups.open(`${X}<div class="tu-head">${o.all ? `<button type="button" class="link" data-t="all">All topics</button>` : ""}<div class="tu-parts"></div></div>
      <div class="tu-bar"></div><div class="tu-pic" aria-hidden="true"></div>
      <div class="tu-text" aria-live="polite"><h2></h2><p></p></div>
      <div class="acts"><button type="button" class="btn" data-t="back">Back</button><button type="button" class="btn main" data-t="next"></button></div>`, () => { run++; d.classList.remove("tu"); document.removeEventListener("keydown", keys); });
    d.classList.add("tu");
    const of = (i) => (o.short ? list[i].slides.slice(0, o.short) : list[i].slides), $ = (q) => d.querySelector(q);
    function draw() {
      const S = list[s], l = of(s), x = l[n], last = n === l.length - 1;
      $(".tu-parts").innerHTML = list.length > 1 && !o.all ? list.map((p, i) => `<button type="button" data-p="${i}" class="${i === s ? "on" : ""}">${esc(p.name)}</button>`).join("") : `<span class="lab">${esc(S.name)}</span>`;
      $(".tu-bar").innerHTML = l.map((_, i) => `<button type="button" data-n="${i}" class="${i <= n ? "on" : ""}" aria-label="${i + 1} of ${l.length}"></button>`).join("");
      $(".tu-bar").hidden = l.length < 2;
      $(".tu-text h2").textContent = x.title;
      $(".tu-text p").innerHTML = x.text;
      $('[data-t="back"]').disabled = !n && !s;
      $('[data-t="next"]').textContent = !last ? "Next" : s < list.length - 1 ? "Next: " + list[s + 1].name : o.all ? "Done" : "Got it";
      show($(".tu-pic"), x);
    }
    function go(k) {
      if (k > 0) { if (n < of(s).length - 1) n++; else if (s < list.length - 1) { s++; n = 0; } else return Popups.close(); }
      else if (n) n--; else if (s) { s--; n = of(s).length - 1; } else return;
      draw();
    }
    const keys = (e) => { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
    document.addEventListener("keydown", keys);
    $(".tu-head").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.t) return topics(); s = +b.dataset.p; n = 0; draw(); });
    $(".tu-bar").addEventListener("click", (e) => { const b = e.target.closest("[data-n]"); if (b) { n = +b.dataset.n; draw(); } });
    $(".acts").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) go(b.dataset.t === "next" ? 1 : -1); });
    let x0 = null; // swipe to the next one
    $(".tu-pic").addEventListener("pointerdown", (e) => { x0 = e.clientX; });
    $(".tu-pic").addEventListener("pointerup", (e) => { const dx = x0 === null ? 0 : e.clientX - x0; x0 = null; if (Math.abs(dx) > 36) go(dx < 0 ? 1 : -1); });
    draw();
  }
  function topics() {
    const d = Popups.open(`<button type="button" class="icon x" data-close aria-label="Close">${ICON.close}</button><h2>Tutorial</h2><p class="hint">Go through all of it, or choose what you want to know.</p>
      <div class="tu-list">${SECTIONS.map((s, i) => `<button type="button" data-i="${i}">${ICON[s.icon]}<span><b>${esc(s.name)}</b><small>${esc(s.about)}</small></span><em>${s.slides.length}</em></button>`).join("")}</div>
      <div class="acts"><button type="button" class="btn main" data-i="0">Start</button></div>`);
    d.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => view(SECTIONS, +b.dataset.i, 0, { all: true })));
  }
  return {
    SECTIONS,
    open(keys, key, n) { if (!keys) return topics(); const l = keys.map(of); view(l, Math.max(0, keys.indexOf(key)), n || 0, {}); },
    first(key) { view([of(key)], 0, 0, { short: key === "highlight" ? 2 : 3 }); },
  };
})();
