// Text direction for mixed Arabic/English content.
// dir="auto" uses the FIRST strong character, so "Interface هي عقد…" renders left-to-right and jumbles.
// Instead, a block is right-to-left when Arabic letters are a meaningful share of its letters.
(function (root) {
  const AR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LAT = /[A-Za-z\u00C0-\u024F]/;
  const RTL_SHARE = 0.2;

  // 'rtl' | 'ltr' | null (no letters: inherit).
  // Counts WORDS, not letters: English terms are long, so "Repository Pattern بيفصل الـ business logic" has more
  // Latin letters than Arabic ones but is an Arabic sentence. Two Arabic words (or 20% of the words) make it RTL.
  function dirFor(text) {
    let a = 0;
    let l = 0;
    for (const w of String(text || '').split(/\s+/)) {
      if (AR.test(w)) a++;
      else if (LAT.test(w)) l++;
    }
    if (!a && !l) return null;
    return a >= 2 || a / (a + l) >= RTL_SHARE ? 'rtl' : 'ltr';
  }

  // Runs of Latin words/identifiers (with the punctuation that belongs inside them), for isolating inside RTL lines.
  const START = '[A-Za-z0-9$@#_([{"\']';
  const REST = '[\\w$@#.+\\-/\\\\:>=<*&%\'"()[\\]{}]*';
  const LTR_RUN = new RegExp(`${START}${REST}(?:[ \\u00A0]+${START}${REST})*`, 'g');

  // Trim punctuation that should stay on the Arabic side of a run (trailing . , : ; ! ? and unbalanced brackets).
  function trimRun(run) {
    let r = run;
    for (;;) {
      const before = r;
      r = r.replace(/[.,:;!?،؛\s([{]+$/, ''); // sentence punctuation, or a bracket that opens Arabic text
      const opens = (r.match(/\(/g) || []).length;
      const closes = (r.match(/\)/g) || []).length;
      if (r.endsWith(')') && closes > opens) r = r.slice(0, -1);
      if (r.startsWith('(') && opens > closes) r = r.slice(1);
      if (r === before) return r;
    }
  }

  const api = { dirFor, LTR_RUN, trimRun, RTL_SHARE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Bidi = api;
})(typeof window !== 'undefined' ? window : globalThis);
