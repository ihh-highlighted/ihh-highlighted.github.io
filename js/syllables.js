// syllables.js - where the syllables of a word meet. This is the part of the creator's rhyme model that splits words, and only
// that part: it knows nothing about sounds or rhymes and never highlights anything.
//   1. Is a word English or Hindi (in Roman letters)? A word list knows the English ones. Words of both languages, like "main"
//      and "tune", go by the words around them.
//   2. Rules find the vowels and cut between them. For English words that are said in another way than they are written, the
//      cuts are in a list.
//   3. Words that somebody split by hand (Fix) come first, and Hindi words with the same ending follow them.
// The lists are in syllable-data.js. That file is only loaded when somebody switches the syllables on.
const Syllables = (() => {
  "use strict";
  const KEY = "ihh_syllable_fixes", V = (/\?.*$/.exec((document.currentScript || {}).src || "") || [""])[0];
  let english = null, said = null, loading = null;

  // ---- the lists ----
  // words: sorted, each one as the number of letters it shares with the word before it (A = 0, B = 1 ...) and its other letters
  function unpack(t) {
    const out = [];
    let last = "";
    for (const m of t.matchAll(/([A-Z])([a-z]+)/g)) out.push((last = last.slice(0, m[1].charCodeAt(0) - 65) + m[2]));
    return out;
  }
  function load() {
    if (english) return Promise.resolve();
    if (!loading) loading = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "js/syllable-data.js" + V;
      s.onload = () => {
        try {
          english = new Set(unpack(SYLLABLE_DATA.english).concat(SYLLABLE_DATA.slang.split(" ")));
          said = new Map(SYLLABLE_DATA.cuts.split(" ").map((x) => { const [, w, c] = /^([a-z]+)(.*)$/.exec(x); return [w, c.split("").map((n) => parseInt(n, 36))]; }));
          res();
        } catch (e) { rej(e); }
      };
      s.onerror = () => { s.remove(); rej(new Error("The word list did not load")); };
      document.head.append(s);
    }).catch((e) => { loading = english = null; throw e; });
    return loading;
  }

  // ---- English or Hindi ----
  const set = (t) => new Set(t.split(" "));
  // Hindi words that are in the English word list too
  const HINDI = set("pe main mere ka ki ke me par jab do hi to ab din dost bola jo hum bin hone re bole de ho ye ya fir ha kali ban " +
    "mile tere kare bare dare hare bhare gale chale jale pale tale bane male sale hale kale khile hile sare pare " +
    "tum tu kal sab kam tab jag mat lag bas mil dil til hat nahi mai bhai kaun bhar ek aaj ghar mar dar nar var " +
    "gal pal mal kaal kar saal sar der ter jin lo na ne se ko tha thi the hain hai kya kyun");
  // ordinary words in both languages: the rest of the line decides
  const BOTH = set("a an as at be by do go he if in is it me my no of on or so to up us we the hi hum bin jab tab kam mat mil din are main par jag " +
    "bade hue tune ache age pair rang sang gum ham man tan dam bate pane mane beech late sari dare bare hare pare tale bane male sale pale hale gale mere bas " +
    "log pal gal bar her jo ho ha ya rote tote gore dale jane");
  const MOSTLY_EN = set("a an as at by if in it my no of on or so up we i oh ok"); // of those: English unless the line is clearly Hindi
  const KEEP_E = set("the he she we be me ye re de ke se ne pe le");
  function isEnglish(w) {
    if (w.length < 3 || HINDI.has(w)) return false;
    if (english.has(w)) return true;
    if (/(?:[ts]ion(?:al)?|ight|ing|ships?|hoods?|ments?|ness)$/.test(w) && w.length > 5) return true;
    const y = w.replace(/i(?:es|ed|er|est|ly)$/, "y"); // babies, happier
    if (y !== w && english.has(y) && !HINDI.has(y)) return true;
    return [[/ing$/, ""], [/ing$/, "e"], [/ed$/, ""], [/ed$/, "e"], [/es$/, ""], [/s$/, ""], [/er$/, ""], [/er$/, "e"], [/ers$/, "e"], [/ers$/, ""]]
      .some(([a, b]) => { const s = w.replace(a, b); return s.length >= 4 && s !== w && english.has(s) && !HINDI.has(s); });
  }
  const twice = (w) => BOTH.has(w) || (HINDI.has(w) && english.has(w)); // can be either
  const part = (l) => (l.length ? l.filter((x) => x === "en").length / l.length : null); // how English these words are
  // the language of every word, line by line: "en" or "hi"
  function languages(lines) {
    const all = lines.map((line) => line.map((t) => (t.w === "i" ? "en" : BOTH.has(t.w) ? null : isEnglish(t.w) ? "en" : "hi"))), song = part(all.flat().filter(Boolean));
    return all.map((l, n) => l.map((x, i) => {
      const w = lines[n][i].w, others = part(l.filter((y, k) => y && k !== i));
      if (x === "hi" && twice(w)) return others !== null && others >= 0.75 ? "en" : "hi"; // mile: Hindi, but not between English words
      if (x) return x;
      const p = others === null ? song : others; // nothing else in the line: the whole song decides
      return (p === null ? MOSTLY_EN.has(w) : p >= (MOSTLY_EN.has(w) ? 0.34 : 0.5)) ? "en" : "hi";
    }));
  }

  // ---- the rules: one word -> the letters where a new syllable begins ----
  const VOW = "aeiou", vowel = (c) => !!c && VOW.includes(c);
  const isVowel = (w) => w.split("").map((c, i) => {
    const p = w[i - 1], n = w[i + 1];
    if (c === "u" && p === "q" && vowel(n)) return false; // queen: the u belongs to the q
    if (vowel(c)) return true;
    if (c === "y") return !vowel(n); // yaar, naya, kya: a consonant
    return c === "w" && vowel(p) && !vowel(n); // now, how
  });
  const PAIRS = set("aa ee oo ai au ei oi ou ea ie ui ay ey oy ow aw uu ii ue oa ew uy");
  const UNITS = ["chh", "qu", "bh", "ch", "dh", "gh", "jh", "kh", "ph", "sh", "th", "ck", "wh", "tch", "dg"];
  const STOPS = set("b c d f g k p t bh dh gh kh ph th ch jh");
  function vowelsOf(w) { // the vowels that are heard as one: [{ s, e, t }]
    const f = isVowel(w), out = [];
    let i = 0;
    while (i < w.length) {
      if (!f[i]) { i++; continue; }
      let j = i, k = i, igh = false;
      while (j < w.length && f[j]) j++;
      const push = (e) => { out.push({ s: k, e, t: w.slice(k, e) }); k = e; };
      while (k < j) {
        if (w.startsWith("igh", k) && !vowel(w[k + 3])) { push(k + 3); igh = true; break; } // light, night, high
        if (w[k] === "w" && k > i) { out[out.length - 1].e = ++k; continue; } // a w after a vowel is no syllable of its own
        if (w.startsWith("iew", k) && k + 3 <= j) { push(k + 3); continue; } // view
        if (k + 1 < j && w[k] === w[k + 1]) {
          let m = k + 1;
          while (m < j && w[m] === w[k]) m++;
          if (m < j && (w[m] === "i" || w[m] === "y") && w[k] === "a") m++;
          push(m);
        } else push(k + 1 < j && PAIRS.has(w.slice(k, k + 2)) ? k + 2 : k + 1);
      }
      i = igh ? k : j;
    }
    return out;
  }
  function units(s) { // consonants, with sh, th, bh ... in one piece
    const out = [];
    for (let i = 0; i < s.length; i += out[out.length - 1].length) out.push(UNITS.find((u) => s.startsWith(u, i)) || s[i]);
    return out;
  }
  function between(a, b, w) { // the cut between a vowel that ends at a and one that begins at b
    if (a >= b) return a;
    const u = units(w.slice(a, b)), n = u.length;
    if (n === 1) return u[0] === "x" ? b : a; // an x closes its syllable: lex|ic
    return b - u[n - 1].length - (STOPS.has(u[n - 2]) && (u[n - 1] === "r" || u[n - 1] === "l") ? u[n - 2].length : 0); // ma|trix
  }
  function rules(w, lang) {
    const eng = lang === "en";
    let v = vowelsOf(w);
    if (eng && v.length >= 2) { // endings that are written and not said: game, games, liked, league
      const z = v[v.length - 1], p = v[v.length - 2], gap = w.slice(p.e, z.s), rest = w.slice(z.e);
      const silent = z.t === "e" && !rest ? !KEEP_E.has(w) && !/[bcdfgkpstz]l$/.test(gap) // (but: sam|ple)
        : z.t === "ue" && !rest ? w[z.s - 1] === "g" && w !== "argue"
        : z.t === "e" && rest === "s" ? !/(?:s|x|z|c|g|ch|sh)$/.test(gap)
        : z.t === "e" && rest === "d" && !/[td]$/.test(gap);
      if (silent) v = v.slice(0, -1);
    }
    if (/(?:tion|sion)s?$/.test(w) && v.length >= 2) { // "shun"
      const i = w.search(/(?:tion|sion)s?$/);
      v = v.filter((x) => x.s < i).concat({ s: i + 1, e: i + 4 });
    }
    return (eng && said.get(w)) || v.slice(1).map((x, n) => between(v[n].e, x.s, w));
  }

  // ---- words that were split by hand: { word: { en: [cuts], hi: [cuts] } } ----
  let fixes = {}, version = 0;
  try { fixes = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* none yet */ }
  const fixed = (w, lang) => { const f = Object.prototype.hasOwnProperty.call(fixes, w) && fixes[w]; return f ? f[lang] || (!twice(w) && (f.en || f.hi)) || null : null; };
  const says = (t) => /[aeiouy]/.test(t); // every syllable needs a vowel
  // The cuts without a fix. A Hindi word that ends like a fixed one is split like it there.
  function auto(w, lang) {
    const own = rules(w, lang);
    if (w.length < 3 || (lang === "en" && (said.has(w) || isEnglish(w)))) return own;
    let like = null, same = 2; // at least three letters
    Object.keys(fixes).forEach((t) => {
      if (t === w || !fixes[t][lang]) return;
      let k = 0;
      while (k < w.length && k < t.length && w[w.length - 1 - k] === t[t.length - 1 - k]) k++;
      if (k > same) { same = k; like = t; }
    });
    if (!like) return own;
    // only whole syllables of that word are taken. One may begin with consonants that this word has others for
    const edge = like.length - same, off = w.length - like.length, at = [0, ...fixes[like][lang]];
    const take = at.filter((s, i) => s >= edge || (!/[aeiouy]/.test(like.slice(s, edge)) && (at[i + 1] || like.length) > edge));
    if (!take.length) return own;
    const cuts = take.map((s) => Math.max(0, s + off));
    if (take[0] < edge) cuts[0] = Math.min(edge + off, [0, ...own].filter((s) => s <= edge + off).pop());
    const all = [0, ...own.filter((c) => c < cuts[0]), ...cuts.filter((c) => c > 0), w.length];
    return all.slice(1, -1).filter((c, i) => c > all[i] && says(w.slice(all[i], c)));
  }
  const cutsOf = (w, lang) => fixed(w, lang) || auto(w, lang);
  function fix(w, lang, cuts) { // false: the storage is full
    const was = fixes[w];
    delete fixes[w];
    const easy = String(auto(w, lang)) === String(cuts), f = Object.assign({}, was);
    if (easy) delete f[lang]; else f[lang] = cuts.slice();
    if (!twice(w)) delete f[lang === "en" ? "hi" : "en"];
    if (Object.keys(f).length) fixes[w] = f;
    version++;
    try { localStorage.setItem(KEY, JSON.stringify(fixes)); return true; } catch (e) { return false; }
  }

  // ---- the words of a text: { w (its plain letters), raw (as it is written), start, at (where each letter is inside raw) } ----
  // What can be inside a word: every kind of apostrophe, stars, and signs nobody sees that come along when lyrics are copied.
  const MARK = /[\u0300-\u036f\u200b-\u200d\u2060\ufeff\u00ad]/, APOS = /['\u2018\u2019\u201b\u02bc\u02b9\u2032\u0060\u00b4\uff07]/, HYPHEN = /[-\u2010\u2011]/;
  const ENDING = /^(?:s|t|m|re|ve|ll|d)$/i, DIGIT = /[0-9]/;
  function letterOf(c) { // the plain letter behind a sign (é -> e), or ""
    if (c === undefined) return "";
    if (/[A-Za-z]/.test(c)) return c;
    if (c < "\u00c0" || c > "\u1eff") return "";
    const p = c.normalize("NFD")[0];
    return /[A-Za-z]/.test(p) ? p : "";
  }
  function wordsIn(line, pos) {
    const out = [], n = line.length;
    let i = 0;
    while (i < n) {
      if (!letterOf(line[i]) && !DIGIT.test(line[i])) { i++; continue; }
      let from = i, end = i, w = "", at = [], digits = false, dots = 0, apos = []; // apos: letters after an apostrophe
      while (i < n) {
        const c = line[i], l = letterOf(c);
        if (l) { w += l; at.push(i); end = ++i; continue; }
        if (DIGIT.test(c)) { digits = true; end = ++i; continue; }
        if (MARK.test(c) && w) { end = ++i; continue; }
        if (!w) break;
        if (APOS.test(c) || c === "*") { // inside a word only when more letters follow
          let j = i, ap = false;
          while (j < n && (APOS.test(line[j]) || line[j] === "*" || MARK.test(line[j]))) { if (APOS.test(line[j])) ap = true; j++; }
          if (!letterOf(line[j])) break;
          if (ap) apos.push(w.length);
          i = j;
          continue;
        }
        if (c === "." && !digits && w.length === dots + 1 && letterOf(line[i + 1]) && !letterOf(line[i + 2])) { dots++; i++; continue; } // T.E.S.T
        if (HYPHEN.test(c) && w.length === 1 && !digits && !VOW.includes(w.toLowerCase()) && letterOf(line[i + 1])) {
          if (letterOf(line[i + 1]).toLowerCase() === w.toLowerCase()) { from = end = ++i; w = ""; at = []; apos = []; continue; } // t-t-test: only the word itself
          if (letterOf(line[i + 2])) { i++; continue; } // t-shirt
        }
        break;
      }
      const sung = /[aeiouy]/i.test(w);
      if (!sung && w) while (line[i] === "*") end = ++i; // sh**
      while (apos.length && ENDING.test(w.slice(apos[apos.length - 1]))) { const k = apos.pop(); w = w.slice(0, k); at.length = k; } // don't -> don
      if (i === from) i++;
      if (!w || (digits && !sung)) continue; // 90s, mp3
      at = at.map((x) => x - from);
      at[0] = 0;
      out.push({ w: w.toLowerCase(), raw: line.slice(from, end), start: pos + from, at });
    }
    return out;
  }
  const place = (t, k) => (k <= 0 ? 0 : k >= t.w.length ? t.raw.length : t.at[k]); // where letter k is in the written word

  // All words of the lyrics with their syllables: [{ w, raw, start, at, lang, syls: [[from, to], ...] }]. Kept until something changes.
  let kept = null;
  function read(text) {
    if (!english) return [];
    if (kept && kept.text === text && kept.version === version) return kept.list;
    let pos = 0;
    const lines = text.split("\n").map((line) => { const l = wordsIn(line, pos); pos += line.length + 1; return l; }), lang = languages(lines).flat(), list = lines.flat();
    list.forEach((t, i) => {
      t.lang = lang[i];
      const e = [0, ...cutsOf(t.w, t.lang), t.w.length].map((k) => t.start + place(t, k));
      t.syls = e.slice(1).map((b, k) => [e[k], b]);
    });
    kept = { text, version, list };
    return list;
  }
  // the syllables of the word from letter a to letter b. A word without any (other letters, numbers) is one piece
  function inWord(text, a, b) {
    const l = read(text).filter((t) => t.start >= a && t.start < b).flatMap((t) => t.syls);
    return l.length ? l : [[a, b]];
  }
  // the one at letter i. What lies between two of them, like a hyphen, belongs to the nearest one
  function at(text, a, b, i) {
    const far = (y) => (i < y[0] ? y[0] - i : i >= y[1] ? i - y[1] + 1 : 0);
    return inWord(text, a, b).reduce((p, y) => (far(y) < far(p) ? y : p));
  }
  const edges = (text) => read(text).flatMap((t) => t.syls.slice(1).map((y) => y[0])); // where the dotted lines are

  return { load, read, inWord, at, edges, place, says, cutsOf, auto, fix, get ready() { return !!english; } };
})();
