// textmap.js - keeps every highlight on the words it belongs to while the lyrics are edited.
// Highlights are stored as letter positions, so when the text changes each position is moved to match.
const TextMap = (() => {
  // What changed between two texts. The cursor settles repeated letters (typing "a" in "aaa").
  function diff(oldT, newT, cursor) {
    const oldLen = oldT.length, newLen = newT.length;
    let start = 0, oldEnd = 0, newEnd = 0, found = false;
    if (typeof cursor === "number" && cursor >= 0 && cursor <= newLen) {
      const oe = oldLen - (newLen - cursor);
      if (oe >= 0 && oe <= oldLen && oldT.slice(oe) === newT.slice(cursor)) {
        const max = Math.min(oe, cursor);
        while (start < max && oldT[start] === newT[start]) start++;
        oldEnd = oe; newEnd = cursor; found = true;
      }
    }
    if (!found) {
      const min = Math.min(oldLen, newLen);
      start = 0;
      while (start < min && oldT[start] === newT[start]) start++;
      let tail = 0;
      while (tail < min - start && oldT[oldLen - 1 - tail] === newT[newLen - 1 - tail]) tail++;
      oldEnd = oldLen - tail; newEnd = newLen - tail;
    }
    return { start, oldEnd, newEnd, delta: newLen - oldLen, inserted: newT.slice(start, newEnd), oldText: oldT };
  }

  const space = /\s/;
  function map(pos, e, side) { // side: 1 sticks to the right of an insertion, -1 to the left
    if (pos < e.start) return pos;
    if (pos > e.oldEnd) return pos + e.delta;
    if (e.start === e.oldEnd) return side > 0 ? pos + e.delta : pos;
    if (pos === e.start) return e.start;
    if (pos === e.oldEnd) return e.newEnd;
    return side > 0 ? e.newEnd : e.start;
  }
  // a letter typed right next to a highlighted word joins it, so the word stays highlighted
  function mapStart(pos, e) {
    if (e.start === e.oldEnd && pos === e.start) {
      const joins = e.inserted && !space.test(e.inserted) && pos < e.oldText.length && !space.test(e.oldText[pos]);
      return joins ? pos : pos + e.delta;
    }
    return map(pos, e, 1);
  }
  function mapEnd(pos, e) {
    if (e.start === e.oldEnd && pos === e.start) {
      const joins = e.inserted && !space.test(e.inserted) && pos > 0 && !space.test(e.oldText[pos - 1]);
      return joins ? pos + e.delta : pos;
    }
    return map(pos, e, -1);
  }

  // the word pieces inside [a, b)
  function segments(text, a, b) {
    const out = [], end = Math.min(b, text.length);
    let i = Math.max(0, a);
    while (i < end) {
      while (i < end && space.test(text[i])) i++;
      let j = i;
      while (j < end && !space.test(text[j])) j++;
      if (j > i) out.push([i, j]);
      i = j;
    }
    return out;
  }

  // the highlights after an edit; one that now covers a space is split into its words
  function move(list, e, newText) {
    const out = [];
    list.forEach((h) => {
      const a = Math.max(0, mapStart(h.startIdx, e)), b = Math.min(newText.length, mapEnd(h.endIdx, e));
      segments(newText, a, b).forEach(([x, y], i) => out.push(Object.assign({}, h, { id: i ? h.id + "_" + i : h.id, startIdx: x, endIdx: y })));
    });
    return out;
  }
  // where the line that holds position `at` starts now, or -1 when that line is gone or empty
  function line(at, e, newText) {
    if (at > e.start && at < e.oldEnd && e.newEnd === e.start) return -1; // it was inside something that was deleted
    const p = Math.min(newText.length, mapStart(at, e)), a = newText.lastIndexOf("\n", p - 1) + 1, b = newText.indexOf("\n", a);
    return newText.slice(a, b < 0 ? newText.length : b).trim() ? a : -1;
  }
  return { diff, move, line, segments };
})();
