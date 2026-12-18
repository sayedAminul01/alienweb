/* AlienWeb text engine — live, private text tools that run in the browser. */
(() => {
  'use strict';
  const { h, ic, $$ } = AT;
  const btn = (label, icon, onclick, cls = 'btn') => h('button', { class: cls, type: 'button', html: (icon ? ic(icon) + ' ' : '') + AT.esc(label), onclick });
  const seg = g => (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter(undefined, { granularity: g }) : null;
  const WS = seg('word'), SS = seg('sentence'), GS = seg('grapheme');
  const words = t => WS ? [...WS.segment(t)].filter(s => s.isWordLike).map(s => s.segment) : (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []);
  const sentences = t => (SS ? [...SS.segment(t)].map(s => s.segment.trim()) : t.split(/(?<=[.!?。！？])\s+/)).filter(s => /[\p{L}\p{N}]/u.test(s));
  const graphemes = t => GS ? [...GS.segment(t)].length : [...t].length;
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const STOP = new Set(('a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves may might must shall one two us get got like make made many much said say says it\'s i\'m don\'t can\'t won\'t de la le el en et les des du un une der die das und ist von zu que los las por con para se al lo').split(' '));
  const timeFmt = min => { const s = Math.round(min * 60); return s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min ${s % 60 ? (s % 60) + ' sec' : ''}`.trim(); };

  /** Standard text-in / text-out layout with live updates. */
  function io(root, { ph = 'Type or paste your text here…', fields, run, out = true, rows = 12, sample, outName = 'result.txt', before, after, outLabel = 'Result' }) {
    root.replaceChildren();
    const inp = h('textarea', { class: 'inp', rows, placeholder: ph, spellcheck: 'false', 'aria-label': 'Input text', style: { minHeight: '220px' } });
    const file = h('input', { type: 'file', accept: '.txt,.md,.csv,.tsv,.json,.xml,.html,.htm,.log,.srt,.vtt,.js,.css,.yml,.yaml,.ini,text/*', hidden: true });
    const cnt = h('span', { class: 'muted grow', style: { textAlign: 'right', fontSize: '13px' } });
    const bar = h('div', { class: 'row', style: { marginBottom: '8px' } },
      btn('Paste', 'clipboard-paste', async () => { try { inp.value = await navigator.clipboard.readText(); upd(); } catch { AT.toast('Press Ctrl+V (⌘V) to paste', 'err'); inp.focus(); } }, 'btn btn-s'),
      btn('Open file', 'folder-open', () => file.click(), 'btn btn-s'), sample ? btn('Sample', 'sparkles', () => { inp.value = sample; upd(); }, 'btn btn-s') : null,
      btn('Clear', 'x', () => { inp.value = ''; upd(); inp.focus(); }, 'btn btn-s'), cnt, file);
    const load = async f => { if (!f) return; if (f.size > 25e6) return AT.toast('That file is too large (max 25 MB).', 'err'); inp.value = await f.text(); upd(); };
    file.addEventListener('change', () => { load(file.files[0]); file.value = ''; });
    inp.addEventListener('dragover', e => e.preventDefault());
    inp.addEventListener('drop', e => { const f = e.dataTransfer.files?.[0]; if (f) { e.preventDefault(); load(f); } });
    const f = fields ? AT.fields(typeof fields === 'function' ? fields() : fields, () => upd()) : null;
    const res = h('div'), info = h('span', { class: 'muted', style: { fontSize: '13px' } });
    const outTa = out ? h('textarea', { class: 'inp', rows, readonly: true, 'aria-label': outLabel, style: { minHeight: '220px' } }) : null;
    const left = h('div', null, bar, inp);
    if (out) {
      const right = h('div', null, h('div', { class: 'row', style: { marginBottom: '8px', minHeight: '36px' } }, h('b', null, outLabel), info), outTa,
        h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy', 'copy', () => AT.copy(outTa.value), 'btn btn-p'), btn('Download', 'download', () => { AT.download(new Blob([outTa.value], { type: 'text/plain;charset=utf-8' }), outName); AT.track(); }, 'btn'),
          btn('Use as input', 'corner-left-up', () => { inp.value = outTa.value; upd(); }, 'btn btn-g')));
      root.append(before || '', f ? f.el : '', h('div', { class: 'two' }, left, right), res, after || '');
    } else root.append(before || '', f ? f.el : '', left, res, after || '');
    let t0;
    const upd = AT.debounce(() => {
      const t = inp.value; cnt.textContent = t ? `${AT.fmt(words(t).length, 0)} words · ${AT.fmt(t.length, 0)} chars` : '';
      try { const r = run(t, f ? f.get() : {}, { res, inp, f }); if (out) outTa.value = typeof r === 'string' ? r : (r?.out ?? ''); info.textContent = r?.info || ''; }
      catch (e) { if (out) outTa.value = ''; info.textContent = '⚠ ' + (e.message || e); }
      clearTimeout(t0); t0 = setTimeout(() => { if (t.trim()) AT.track(); }, 3000);
    }, 120);
    inp.addEventListener('input', upd);
    upd();
    return { inp, outTa, f, upd, res, root };
  }

  // ================================================================ WORD COUNTER
  AT.tool('word-counter', root => {
    const stats = h('div', { class: 'stats' }), limits = h('div'), kw = h('div');
    const ignore = h('input', { type: 'checkbox', checked: true });
    const LIMITS = [['X / Twitter post', 280], ['SEO title', 60], ['Meta description', 160], ['Instagram caption', 2200], ['YouTube title', 100], ['SMS message', 160]];
    const api = io(root, {
      out: false, ph: 'Start typing or paste your text — statistics update live.', rows: 14,
      sample: 'Writing clearly is a superpower. Short sentences help readers. Strong verbs carry meaning.\n\nA good word counter does more than count words: it shows reading time, sentence length and the keywords you repeat most. Use it to hit essay limits, tune SEO titles and keep social posts within their character limits.',
      after: h('div', null, limits, h('div', { class: 'row', style: { margin: '18px 0 8px' } }, h('b', null, 'Top keywords'), h('label', { class: 'check', style: { marginLeft: 'auto' } }, ignore, 'Ignore common words')), kw),
      run(t) {
        const ws = words(t), lw = ws.map(w => w.toLowerCase()), chars = graphemes(t), ns = graphemes(t.replace(/\s+/g, '')), sn = sentences(t).length, paras = t.split(/\n\s*\n/).filter(p => p.trim()).length;
        const letters = ws.reduce((a, w) => a + w.length, 0), uniq = new Set(lw).size;
        const S = [['Words', ws.length, 1], ['Characters', chars, 1], ['Without spaces', ns], ['Sentences', sn], ['Paragraphs', paras], ['Reading time', timeFmt(ws.length / 238)], ['Speaking time', timeFmt(ws.length / 130)], ['Unique words', uniq], ['Avg. word length', ws.length ? (letters / ws.length).toFixed(1) : 0], ['Words / sentence', sn ? (ws.length / sn).toFixed(1) : 0]];
        stats.replaceChildren(...S.map(([l, v, hl]) => h('div', { class: 'stat' + (hl ? ' hl' : '') }, h('b', null, typeof v === 'number' ? AT.fmt(v, 0) : v), h('span', null, l))));
        limits.replaceChildren(h('p', { class: 'lbl', style: { margin: '14px 0 8px' } }, 'Length limits'), h('div', { class: 'stats', style: { margin: 0 } }, ...LIMITS.map(([l, n]) => { const p = chars / n, col = p > 1 ? 'var(--err)' : p > 0.9 ? '#f59e0b' : 'var(--ok)'; return h('div', { class: 'stat' }, h('span', null, l), h('div', { style: { fontWeight: 700, fontSize: '15px' } }, `${AT.fmt(chars, 0)} / ${n}`), h('div', { class: 'meter' }, h('span', { style: { width: Math.min(100, p * 100) + '%', background: col } }))); })));
        const freq = new Map(); for (const w of lw) { if (w.length < 2 || /^\d+$/.test(w) || (ignore.checked && STOP.has(w))) continue; freq.set(w, (freq.get(w) || 0) + 1); }
        const big = new Map(); for (let i = 0; i < lw.length - 1; i++) { const a = lw[i], b = lw[i + 1]; if (STOP.has(a) || STOP.has(b) || a.length < 2 || b.length < 2) continue; const k = a + ' ' + b; big.set(k, (big.get(k) || 0) + 1); }
        const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 12), topB = [...big].filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 8);
        const table = (rows, head) => h('div', { class: 'tblwrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, head), h('th', null, 'Count'), h('th', null, 'Density'))), h('tbody', null, ...rows.map(([w, c]) => h('tr', null, h('td', null, w), h('td', { class: 'num' }, c), h('td', { class: 'num' }, (c / Math.max(1, ws.length) * 100).toFixed(1) + '%'))))));
        kw.replaceChildren(top.length ? h('div', { class: 'two' }, table(top, 'Keyword'), topB.length ? table(topB, 'Phrase') : h('p', { class: 'muted' }, 'Repeated two-word phrases will appear here.')) : h('p', { class: 'muted' }, 'Keywords appear once you add some text.'));
      },
    });
    api.root.insertBefore(stats, api.root.firstChild);
    ignore.addEventListener('change', api.upd);
  });

  // ================================================================ DIFF
  AT.tool('text-diff-checker', async root => {
    root.replaceChildren(h('div', { class: 'skel' }, h('span', { class: 'spin' }), 'Loading…'));
    try { await AT.load('diff'); } catch (e) { root.replaceChildren(); return AT.showError(root, e); }
    root.replaceChildren();
    const a = h('textarea', { class: 'inp', rows: 10, placeholder: 'Paste the original text', 'aria-label': 'Original text' }), b = h('textarea', { class: 'inp', rows: 10, placeholder: 'Paste the changed text', 'aria-label': 'Changed text' });
    const f = AT.fields([
      { n: 'mode', t: 'seg', l: 'Compare by', v: 'words', o: [['words', 'Words'], ['lines', 'Lines'], ['chars', 'Characters']] },
      { n: 'view', t: 'seg', l: 'View', v: 'split', o: [['split', 'Side by side'], ['inline', 'Inline']] },
      { n: 'ci', t: 'check', l: 'Ignore case', v: false }, { n: 'ws', t: 'check', l: 'Ignore whitespace', v: true },
    ], () => upd());
    const stats = h('div', { class: 'row', style: { margin: '12px 0' } }), out = h('div');
    root.append(h('div', { class: 'two' }, h('div', null, h('b', null, 'Original'), a), h('div', null, h('b', null, 'Changed'), b)),
      h('div', { class: 'row', style: { margin: '8px 0' } }, btn('Swap', 'arrow-left-right', () => { [a.value, b.value] = [b.value, a.value]; upd(); }, 'btn btn-s'), btn('Clear', 'x', () => { a.value = b.value = ''; upd(); }, 'btn btn-s')), f.el, stats, out);
    const upd = AT.debounce(() => {
      const o = f.get(); let A = a.value, B = b.value; stats.replaceChildren(); out.replaceChildren();
      if (!A && !B) return out.append(h('p', { class: 'muted' }, 'Paste two texts to see the differences highlighted.'));
      if (o.mode === 'chars' && A.length + B.length > 60000) { o.mode = 'words'; stats.append(h('span', { class: 'muted' }, 'Texts are long — compared by words for speed.')); }
      const D = window.Diff, opt = { ignoreCase: o.ci };
      const parts = o.mode === 'lines' ? D.diffLines(A, B, { ...opt, ignoreWhitespace: o.ws }) : o.mode === 'chars' ? D.diffChars(A, B, opt) : (o.ws ? D.diffWords(A, B, opt) : D.diffWordsWithSpace(A, B, opt));
      const unit = o.mode === 'lines' ? 'line' : o.mode === 'chars' ? 'char' : 'word';
      const count = p => o.mode === 'lines' ? (p.count || p.value.split('\n').filter(Boolean).length) : o.mode === 'chars' ? p.value.length : (p.value.match(/\S+/g) || []).length;
      let add = 0, del = 0; for (const p of parts) { if (p.added) add += count(p); else if (p.removed) del += count(p); }
      if (!add && !del) { stats.append(h('div', { class: 'okmsg', html: ic('circle-check') + ' The texts are identical.' })); }
      else stats.append(h('span', { class: 'chip', style: { color: '#15803d' } }, `+${AT.fmt(add, 0)} ${unit}${add === 1 ? '' : 's'} added`), h('span', { class: 'chip', style: { color: '#b91c1c' } }, `−${AT.fmt(del, 0)} ${unit}${del === 1 ? '' : 's'} removed`));
      const span = (p, side) => p.added ? (side === 'L' ? null : h('ins', { class: 'add' }, p.value)) : p.removed ? (side === 'R' ? null : h('del', { class: 'del' }, p.value)) : document.createTextNode(p.value);
      if (o.view === 'inline') out.append(h('div', { class: 'diffbox' }, ...parts.map(p => span(p))));
      else out.append(h('div', { class: 'cmp' }, h('div', { class: 'diffbox' }, ...parts.map(p => span(p, 'L'))), h('div', { class: 'diffbox' }, ...parts.map(p => span(p, 'R')))));
      AT.track();
    }, 250);
    a.addEventListener('input', upd); b.addEventListener('input', upd); upd();
  });

  // ================================================================ SUMMARIZER
  function summarize(text, n) {
    const sents = sentences(text); if (sents.length <= n) return { pick: sents, tf: new Map() };
    const sw = sents.map(s => words(s.toLowerCase()).filter(w => !STOP.has(w) && w.length > 2 && !/^\d+$/.test(w)));
    const tf = new Map(); for (const ws of sw) for (const w of new Set(ws)) tf.set(w, (tf.get(w) || 0) + 1);
    const max = Math.max(1, ...tf.values());
    const scored = sents.map((s, i) => { const ws = sw[i]; if (ws.length < 3) return { i, s, sc: 0 }; let sc = ws.reduce((a, w) => a + tf.get(w) / max, 0) / Math.pow(ws.length, 0.55); if (i === 0) sc *= 1.3; else if (i < 3) sc *= 1.1; if (/\?$/.test(s)) sc *= 0.8; return { i, s, sc }; });
    return { pick: scored.sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.s), tf };
  }
  AT.tool('text-summarizer', root => {
    const keys = h('div', { class: 'row', style: { marginTop: '12px' } });
    io(root, {
      ph: 'Paste an article, essay or report (works best with 10+ sentences of English text).', outLabel: 'Summary', outName: 'summary.txt',
      fields: [{ n: 'len', t: 'seg', l: 'Summary length', v: '0.3', o: [['0.15', 'Short'], ['0.3', 'Medium'], ['0.5', 'Long'], ['n', 'Exact']] }, { n: 'n', t: 'number', l: 'Number of sentences', v: 5, min: 1, max: 200, show: v => v.len === 'n' },
        { n: 'fmt', t: 'seg', l: 'Format', v: 'para', o: [['para', 'Paragraph'], ['bullets', 'Bullet points']] }],
      after: keys,
      run(t, o) {
        keys.replaceChildren(); if (!t.trim()) return '';
        const total = sentences(t).length, n = o.len === 'n' ? Math.max(1, Math.round(o.n)) : Math.max(1, Math.round(total * +o.len));
        const { pick, tf } = summarize(t, n), out = o.fmt === 'bullets' ? pick.map(s => '• ' + s).join('\n') : pick.join(' ');
        const top = [...tf].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
        if (top.length) keys.append(h('b', null, 'Key topics:'), ...top.map(w => h('span', { class: 'chip' }, w)));
        const w0 = words(t).length, w1 = words(out).length;
        return { out, info: `${pick.length} of ${total} sentences · ${AT.fmt(w1, 0)} words (−${w0 ? Math.round((1 - w1 / w0) * 100) : 0}%)` };
      },
    });
  });

  // ================================================================ CASE CONVERTER
  const SMALL = new Set('a an and as at but by en for if in nor of on or per the to v vs via'.split(' '));
  const cap = w => w.replace(/\p{L}/u, c => c.toUpperCase());
  const parts = t => t.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const perLine = fn => t => t.split('\n').map(fn).join('\n');
  const CASES = {
    upper: ['UPPERCASE', t => t.toUpperCase()], lower: ['lowercase', t => t.toLowerCase()],
    title: ['Title Case', perLine(line => { const ps = line.split(/(\s+)/), idx = ps.map((p, i) => /\S/.test(p) ? i : -1).filter(i => i >= 0), first = idx[0], last = idx[idx.length - 1]; return ps.map((p, i) => { if (!/\S/.test(p)) return p; const lw = p.toLowerCase(); return i !== first && i !== last && SMALL.has(lw.replace(/[^\p{L}]/gu, '')) ? lw : lw.split('-').map(cap).join('-'); }).join(''); })],
    sentence: ['Sentence case', t => t.toLowerCase().replace(/(^\s*|[.!?…]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/(^|\s)i(?=['’\s.,!?]|$)/g, '$1I')],
    capital: ['Capitalize Each Word', t => t.toLowerCase().replace(/(^|[\s\-(["'/])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())],
    alt: ['aLtErNaTiNg', t => { let i = 0; return t.replace(/\p{L}/gu, c => (i++ % 2 ? c.toUpperCase() : c.toLowerCase())); }],
    inverse: ['InVeRsE', t => t.replace(/\p{L}/gu, c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())],
    camel: ['camelCase', perLine(l => parts(l).map((w, i) => i ? cap(w.toLowerCase()) : w.toLowerCase()).join(''))],
    pascal: ['PascalCase', perLine(l => parts(l).map(w => cap(w.toLowerCase())).join(''))],
    snake: ['snake_case', perLine(l => parts(l).map(w => w.toLowerCase()).join('_'))],
    constant: ['CONSTANT_CASE', perLine(l => parts(l).map(w => w.toUpperCase()).join('_'))],
    kebab: ['kebab-case', perLine(l => parts(l).map(w => w.toLowerCase()).join('-'))],
    dot: ['dot.case', perLine(l => parts(l).map(w => w.toLowerCase()).join('.'))],
  };
  AT.tool('case-converter', root => {
    let cur = 'title';
    const pick = h('div', { class: 'chips', style: { margin: '0 0 14px' }, role: 'group', 'aria-label': 'Choose a case' });
    for (const [k, [l]] of Object.entries(CASES)) pick.append(h('button', { type: 'button', class: 'chip' + (k === cur ? ' on' : ''), onclick: e => { cur = k; $$('.chip', pick).forEach(c => c.classList.toggle('on', c === e.currentTarget)); api.upd(); } }, l));
    const api = io(root, { before: pick, sample: 'the quick brown fox jumps over the lazy dog. a story about AlienWeb and free online tools', outName: 'converted.txt', run: t => CASES[cur][1](t) });
  });

  // ================================================================ DUPLICATES / SORT
  AT.tool('remove-duplicate-lines', root => io(root, {
    ph: 'Paste a list — one item per line', sample: 'apple\nbanana\nApple\ncherry\nbanana\n\ndate\ncherry ', outName: 'unique-lines.txt',
    fields: [
      { n: 'mode', t: 'seg', l: 'Output', v: 'dedupe', o: [['dedupe', 'Remove duplicates'], ['dups', 'Only duplicates'], ['uniq', 'Only unique lines']], w: 1 },
      { n: 'keep', t: 'seg', l: 'Keep', v: 'first', o: [['first', 'First occurrence'], ['last', 'Last occurrence']], show: v => v.mode === 'dedupe' },
      { n: 'cs', t: 'check', l: 'Case sensitive', v: false }, { n: 'trim', t: 'check', l: 'Trim spaces', v: true }, { n: 'empty', t: 'check', l: 'Remove empty lines', v: true },
    ],
    run(t, o) {
      if (!t) return '';
      const lines = t.split(/\r?\n/), key = l => { let k = o.trim ? l.trim() : l; return o.cs ? k : k.toLowerCase(); }, counts = new Map();
      for (const l of lines) { const k = key(l); counts.set(k, (counts.get(k) || 0) + 1); }
      let out;
      if (o.mode === 'dedupe') { const seen = new Set(), arr = o.keep === 'last' ? [...lines].reverse() : lines; out = arr.filter(l => { const k = key(l); if (o.empty && !k.trim()) return false; if (seen.has(k)) return false; seen.add(k); return true; }); if (o.keep === 'last') out.reverse(); }
      else if (o.mode === 'dups') { const seen = new Set(); out = lines.filter(l => { const k = key(l); if (!k.trim() || counts.get(k) < 2 || seen.has(k)) return false; seen.add(k); return true; }); }
      else out = lines.filter(l => { const k = key(l); return k.trim() && counts.get(k) === 1; });
      if (o.trim) out = out.map(l => l.trim());
      return { out: out.join('\n'), info: `${AT.fmt(lines.length, 0)} → ${AT.fmt(out.length, 0)} lines (${AT.fmt(lines.length - out.length, 0)} removed)` };
    },
  }));
  const shuffle = a => { const r = new Uint32Array(a.length); crypto.getRandomValues(r); for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  AT.tool('sort-text-lines', root => {
    const api = io(root, {
      ph: 'Paste lines to sort — one item per line', sample: 'Banana\napple\nCherry 12\ncherry 2\n10 kiwis\n2 kiwis\nDate', outName: 'sorted.txt',
      fields: [
        { n: 'mode', t: 'select', l: 'Sort', v: 'az', o: [['az', 'A → Z'], ['za', 'Z → A'], ['num', 'Numbers: low → high'], ['numd', 'Numbers: high → low'], ['len', 'Length: short → long'], ['lend', 'Length: long → short'], ['rev', 'Reverse current order'], ['shuffle', 'Shuffle randomly']] },
        { n: 'natural', t: 'check', l: 'Natural order (2 before 10)', v: true }, { n: 'ci', t: 'check', l: 'Ignore case', v: true },
        { n: 'trim', t: 'check', l: 'Trim spaces', v: true }, { n: 'empty', t: 'check', l: 'Remove empty lines', v: true }, { n: 'uniq', t: 'check', l: 'Remove duplicates', v: false },
      ],
      run(t, o) {
        if (!t) return '';
        let lines = t.split(/\r?\n/); if (o.trim) lines = lines.map(l => l.trim()); if (o.empty) lines = lines.filter(l => l.trim());
        if (o.uniq) { const s = new Set(); lines = lines.filter(l => { const k = o.ci ? l.toLowerCase() : l; if (s.has(k)) return false; s.add(k); return true; }); }
        const col = new Intl.Collator(undefined, { numeric: o.natural, sensitivity: o.ci ? 'base' : 'variant' }).compare;
        const num = l => { const m = l.match(/-?\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : null; };
        const byNum = d => (a, b) => { const x = num(a), y = num(b); if (x === null && y === null) return col(a, b); if (x === null) return 1; if (y === null) return -1; return (x - y) * d || col(a, b); };
        const S = { az: col, za: (a, b) => col(b, a), num: byNum(1), numd: byNum(-1), len: (a, b) => a.length - b.length || col(a, b), lend: (a, b) => b.length - a.length || col(a, b) };
        if (S[o.mode]) lines.sort(S[o.mode]); else if (o.mode === 'rev') lines.reverse(); else shuffle(lines);
        return { out: lines.join('\n'), info: `${AT.fmt(lines.length, 0)} lines` };
      },
      after: h('div'),
    });
    api.root.querySelector('.two').before(h('div', { class: 'row', style: { margin: '-4px 0 12px' } }, btn('Shuffle again', 'shuffle', () => { api.f.set('mode', 'shuffle'); api.upd(); }, 'btn btn-s')));
  });

  // ================================================================ FIND & REPLACE
  AT.tool('find-and-replace', root => {
    const prev = h('div', { class: 'diffbox', style: { marginTop: '12px', maxHeight: '320px' } });
    io(root, {
      sample: 'Contact us at hello@example.com or sales@example.com.\nCall 555-0100 between 9am and 5pm.', outName: 'replaced.txt',
      fields: [
        { n: 'find', t: 'text', l: 'Find', v: '', ph: 'Word, phrase or pattern' }, { n: 'rep', t: 'text', l: 'Replace with', v: '', ph: 'Leave empty to delete matches' },
        { n: 'cs', t: 'check', l: 'Match case', v: false }, { n: 'whole', t: 'check', l: 'Whole words only', v: false }, { n: 'regex', t: 'check', l: 'Regular expression', v: false },
      ],
      after: h('details', null, h('summary', { style: { cursor: 'pointer', fontWeight: 600, marginTop: '12px' } }, 'Show matches in the original text'), prev),
      run(t, o) {
        prev.replaceChildren(t.slice(0, 200000));
        if (!o.find) return { out: t, info: '' };
        let re;
        try { const src = o.regex ? o.find : reEsc(o.find); re = new RegExp(o.whole ? `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])` : src, 'gmu' + (o.cs ? '' : 'i')); }
        catch (e) { return { out: t, info: '⚠ Invalid pattern: ' + e.message.replace(/^Invalid regular expression: /, '') }; }
        let n = 0; const marks = []; let last = 0; const src = t.slice(0, 200000);
        src.replace(re, (m, ...rest) => { const i = rest[rest.length - 2]; if (typeof i === 'number') { marks.push(src.slice(last, i), h('mark', { class: 'm' }, m)); last = i + m.length; } n++; return m; });
        if (marks.length) { marks.push(src.slice(last)); prev.replaceChildren(...marks); }
        const rep = o.regex ? o.rep.replace(/\\n/g, '\n').replace(/\\t/g, '\t') : o.rep.replace(/\$/g, '$$$$');
        const total = (t.match(re) || []).length;
        return { out: t.replace(re, rep), info: total ? `${AT.fmt(total, 0)} replacement${total > 1 ? 's' : ''}` : 'No matches' };
      },
    });
  });

  // ================================================================ TEXT CLEANER
  AT.tool('text-cleaner', root => io(root, {
    ph: 'Paste messy text — e.g. copied from a PDF, email or web page', outName: 'clean-text.txt',
    sample: 'This  text   was copied from a PDF and the lines are bro-\nken in the  middle of\nsentences.\n\n\n\nIt has “smart quotes”, extra   spaces,\ttabs 😀 and <b>HTML tags</b>.',
    fields: [
      { n: 'join', t: 'check', l: 'Join broken lines (keep paragraphs)', v: true }, { n: 'nobreak', t: 'check', l: 'Remove ALL line breaks', v: false },
      { n: 'hyph', t: 'check', l: 'Fix words split with a hyphen at line end', v: true }, { n: 'spaces', t: 'check', l: 'Collapse extra spaces', v: true },
      { n: 'tabs', t: 'check', l: 'Convert tabs to spaces', v: true }, { n: 'trim', t: 'check', l: 'Trim each line', v: true }, { n: 'empty', t: 'check', l: 'Remove empty lines', v: false },
      { n: 'html', t: 'check', l: 'Strip HTML tags', v: true }, { n: 'quotes', t: 'check', l: 'Straighten smart quotes & dashes', v: false },
      { n: 'emoji', t: 'check', l: 'Remove emojis', v: false }, { n: 'invis', t: 'check', l: 'Remove invisible characters', v: true },
      { n: 'accents', t: 'check', l: 'Remove accents (é → e)', v: false }, { n: 'punct', t: 'check', l: 'Remove punctuation', v: false }, { n: 'nums', t: 'check', l: 'Remove numbers', v: false },
    ],
    run(t, o) {
      if (!t) return ''; const n0 = t.length; t = t.replace(/\r\n?/g, '\n');
      if (o.html && /<[a-z!/][^>]*>/i.test(t)) { const doc = new DOMParser().parseFromString(t.replace(/<(br|\/p|\/div|\/li|\/h\d)\b[^>]*>/gi, '$&\n'), 'text/html'); t = doc.body.textContent || ''; }
      if (o.invis) t = t.replace(/[​-‍⁠﻿­]/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/ /g, ' ');
      if (o.quotes) t = t.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[–—―]/g, '-').replace(/…/g, '...');
      if (o.accents) t = t.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
      if (o.emoji) t = t.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}️⃣]/gu, '').replace(/‍/g, '');
      if (o.tabs) t = t.replace(/\t/g, ' ');
      if (o.hyph) t = t.replace(/(\p{L})-\n[ \t]*(\p{Ll})/gu, '$1$2');
      if (o.trim) t = t.split('\n').map(l => l.trim()).join('\n');
      if (o.nobreak) t = t.replace(/\s*\n\s*/g, ' ');
      else if (o.join) t = t.replace(/\n{3,}/g, '\n\n').replace(/([^\n])\n(?!\n)/g, '$1 ');
      if (o.punct) t = t.replace(/[\p{P}\p{S}]/gu, '');
      if (o.nums) t = t.replace(/\p{N}/gu, '');
      if (o.spaces) t = t.replace(/[ 　]{2,}/g, ' ').replace(/ +\n/g, '\n').replace(/\n +/g, '\n');
      if (o.empty) t = t.replace(/\n\s*\n+/g, '\n');
      t = t.trim();
      return { out: t, info: `${AT.fmt(n0, 0)} → ${AT.fmt(t.length, 0)} characters` };
    },
  }));

  // ================================================================ FANCY TEXT
  const MATH = { bold: [0x1D400, 0x1D41A, 0x1D7CE], italic: [0x1D434, 0x1D44E], bolditalic: [0x1D468, 0x1D482], script: [0x1D49C, 0x1D4B6], boldscript: [0x1D4D0, 0x1D4EA], fraktur: [0x1D504, 0x1D51E], boldfraktur: [0x1D56C, 0x1D586],
    double: [0x1D538, 0x1D552, 0x1D7D8], sans: [0x1D5A0, 0x1D5BA, 0x1D7E2], sansbold: [0x1D5D4, 0x1D5EE, 0x1D7EC], sansitalic: [0x1D608, 0x1D622], sansbolditalic: [0x1D63C, 0x1D656], mono: [0x1D670, 0x1D68A, 0x1D7F6] };
  const HOLES = { italic: { h: 0x210E }, script: { B: 0x212C, E: 0x2130, F: 0x2131, H: 0x210B, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211B, e: 0x212F, g: 0x210A, o: 0x2134 }, fraktur: { C: 0x212D, H: 0x210C, I: 0x2111, R: 0x211C, Z: 0x2128 }, double: { C: 0x2102, H: 0x210D, N: 0x2115, P: 0x2119, Q: 0x211A, R: 0x211D, Z: 0x2124 } };
  const math = k => t => [...t].map(c => { const cc = c.codePointAt(0), [U, L, D] = MATH[k], hole = HOLES[k]?.[c]; if (hole) return String.fromCodePoint(hole); if (cc >= 65 && cc <= 90) return String.fromCodePoint(U + cc - 65); if (cc >= 97 && cc <= 122) return String.fromCodePoint(L + cc - 97); if (D && cc >= 48 && cc <= 57) return String.fromCodePoint(D + cc - 48); return c; }).join('');
  const table = (from, to) => { const A = [...from], B = [...to]; return t => [...t].map(c => { const i = A.indexOf(c); return i >= 0 ? B[i] : c; }).join(''); };
  const AZ = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const range = (u, l, d) => t => [...t].map(c => { const cc = c.codePointAt(0); if (cc >= 65 && cc <= 90 && u) return String.fromCodePoint(u + cc - 65); if (cc >= 97 && cc <= 122) return l ? String.fromCodePoint(l + cc - 97) : u ? String.fromCodePoint(u + cc - 97) : c; if (cc >= 49 && cc <= 57 && d) return String.fromCodePoint(d + cc - 49); return c; }).join('');
  const comb = mark => t => [...t].map(c => /\s/.test(c) ? c : c + mark).join('');
  const wrap = (a, b) => t => t ? a + t + b : '';
  const FLIP = table('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'"()[]{}<>_&', 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆꓷƎℲ⅁HIſꓘ⅂WNOԀΌꓤS⊥∩ΛMX⅄Z0ƖᄅƐㄣϛ9ㄥ86˙\'¡¿,„)(][}{><‾⅋');
  const STYLES = [
    ['Bold', math('bold')], ['Italic', math('italic')], ['Bold italic', math('bolditalic')], ['Script', math('script')], ['Bold script', math('boldscript')],
    ['Gothic', math('fraktur')], ['Bold gothic', math('boldfraktur')], ['Double-struck', math('double')], ['Sans', math('sans')], ['Sans bold', math('sansbold')],
    ['Sans italic', math('sansitalic')], ['Sans bold italic', math('sansbolditalic')], ['Monospace', math('mono')],
    ['Bubbles', t => range(0x24B6, 0x24D0, 0x2460)(t).replace(/0/g, '⓪')], ['Black bubbles', t => range(0x1F150, 0, 0x2776)(t).replace(/0/g, '⓿')], ['Squares', range(0x1F130, 0, 0)], ['Black squares', range(0x1F170, 0, 0)],
    ['Wide', t => [...t].map(c => { const cc = c.codePointAt(0); return cc === 32 ? '　' : cc > 32 && cc < 127 ? String.fromCodePoint(cc + 0xFEE0) : c; }).join('')],
    ['Small caps', table(AZ.slice(0, 26), 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ')], ['Superscript', table(AZ.slice(0, 26) + '0123456789', 'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ⁰¹²³⁴⁵⁶⁷⁸⁹')],
    ['Parenthesized', range(0, 0x249C, 0x2474)], ['Upside down', t => [...FLIP(t)].reverse().join('')],
    ['Strikethrough', comb('̶')], ['Underline', comb('̲')], ['Double underline', comb('̳')], ['Slashed', comb('̸')], ['Overline', comb('̅')], ['Wavy', comb('̰')], ['Hearts', t => [...t].map(c => /\s/.test(c) ? c : c + '♥').join('')],
    ['Sparkles', wrap('✨ ', ' ✨')], ['Stars', wrap('★彡 ', ' 彡★')], ['Royal', wrap('꧁ ', ' ꧂')], ['Brackets', wrap('【', '】')], ['Corner', wrap('『', '』')], ['Flowers', wrap('✿ ', ' ✿')], ['Arrows', wrap('➳ ', ' ➳')], ['Waves', wrap('•´¯`•. ', ' .•´¯`•')],
  ];
  AT.tool('fancy-text-generator', root => {
    root.replaceChildren();
    const inp = h('input', { class: 'inp', value: 'AlienWeb', placeholder: 'Type your text', 'aria-label': 'Your text', style: { fontSize: '18px', minHeight: '52px' } });
    const list = h('div', { class: 'fancy' });
    const render = () => { const t = inp.value || 'Type something'; list.replaceChildren(...STYLES.map(([n, fn]) => { const v = fn(t); return h('button', { type: 'button', title: 'Copy ' + n, onclick: () => { AT.copy(v, `${n} text copied`); AT.track(); } }, h('span', null, v), h('small', null, n + ' · copy')); })); };
    inp.addEventListener('input', AT.debounce(render, 80));
    root.append(inp, h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Tap any style to copy it. These are Unicode characters, so they work in bios, posts and chats — though some apps may not show every symbol.'), list);
    render();
  });

  // ================================================================ LOREM IPSUM
  const LATIN = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nulla gravida orci a odio nullam varius turpis et commodo pharetra eros bibendum elit nec luctus magna felis sollicitudin mauris integer in mauris eu nibh euismod gravida duis ac tellus et risus vulputate vehicula donec lobortis risus a elit etiam tempor ut ullamcorper ligula eu tempor congue eros est euismod turpis id tincidunt sapien risus a quam maecenas fermentum consequat mi donec fermentum pellentesque malesuada nulla a mi duis sapien sem aliquet nec commodo eget consequat quis neque aliquam faucibus elit ut dictum aliquet felis nisl adipiscing sapien sed malesuada diam lacus eget erat cras mollis scelerisque nunc nullam arcu aliquam consequat curabitur augue lorem dapibus quis laoreet et pretium ac nisi aenean magna nisl mollis quis molestie eu feugiat in orci in hac habitasse platea dictumst'.split(' ');
  AT.tool('lorem-ipsum-generator', root => {
    root.replaceChildren();
    const r = n => Math.floor(Math.random() * n), word = () => LATIN[r(LATIN.length)];
    const sentence = () => { const n = 6 + r(11), w = Array.from({ length: n }, word); if (n > 9 && r(2)) w[3 + r(n - 6)] += ','; return w.join(' ').replace(/^\w/, c => c.toUpperCase()) + (r(12) ? '.' : '?'); };
    const para = () => Array.from({ length: 4 + r(4) }, sentence).join(' ');
    const f = AT.fields([
      { n: 'type', t: 'seg', l: 'Generate', v: 'p', o: [['p', 'Paragraphs'], ['s', 'Sentences'], ['w', 'Words'], ['li', 'List items']] },
      { n: 'n', t: 'number', l: 'How many', v: 3, min: 1, max: 1000 }, { n: 'start', t: 'check', l: 'Start with “Lorem ipsum dolor sit amet…”', v: true }, { n: 'html', t: 'check', l: 'Wrap in HTML tags', v: false },
    ], () => gen());
    const out = h('textarea', { class: 'inp', rows: 14, readonly: true, 'aria-label': 'Generated text' }), info = h('span', { class: 'muted', style: { fontSize: '13px' } });
    const gen = () => {
      const o = f.get(), n = Math.min(1000, Math.max(1, Math.round(o.n))), START = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';
      let items;
      if (o.type === 'w') { items = [Array.from({ length: n }, word).join(' ')]; if (o.start) items[0] = 'lorem ipsum dolor sit amet ' + items[0].split(' ').slice(5).join(' '); items[0] = items[0].split(' ').slice(0, n).join(' '); }
      else if (o.type === 's') { items = [Array.from({ length: n }, sentence).join(' ')]; if (o.start) items[0] = START + ' ' + items[0].split(/(?<=[.?]) /).slice(1).join(' '); }
      else if (o.type === 'li') { items = Array.from({ length: n }, () => sentence().replace(/[.?]$/, '')); if (o.start) items[0] = 'Lorem ipsum dolor sit amet'; }
      else { items = Array.from({ length: n }, para); if (o.start) items[0] = START + ' ' + items[0]; }
      out.value = o.html ? (o.type === 'li' ? `<ul>\n${items.map(i => `  <li>${i}</li>`).join('\n')}\n</ul>` : items.map(i => `<p>${i}</p>`).join('\n\n')) : items.join(o.type === 'li' ? '\n' : '\n\n');
      info.textContent = `${AT.fmt(words(out.value.replace(/<[^>]+>/g, ' ')).length, 0)} words`;
    };
    root.append(f.el, h('div', { class: 'row', style: { margin: '0 0 8px' } }, btn('Generate new', 'refresh-cw', gen, 'btn btn-s'), info), out,
      h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy', 'copy', () => { AT.copy(out.value); AT.track(); }, 'btn btn-p'), btn('Download', 'download', () => AT.download(new Blob([out.value], { type: 'text/plain' }), 'lorem-ipsum.txt'))));
    gen();
  });

  // ================================================================ TEXT TO SPEECH
  const langName = (() => { let dn; try { dn = new Intl.DisplayNames(undefined, { type: 'language' }); } catch { /* */ } return c => { try { return dn ? dn.of(c) : c; } catch { return c; } }; })();
  AT.tool('text-to-speech', root => {
    root.replaceChildren();
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) return root.append(h('div', { class: 'err' }, 'Your browser does not support text to speech. Please try Chrome, Edge, Safari or Firefox.'));
    const ta = h('textarea', { class: 'inp', rows: 9, 'aria-label': 'Text to read aloud' }); ta.value = 'Welcome to AlienWeb. Paste any text here and press Play to hear it read aloud. You can change the voice, the speed and the pitch.';
    const voiceSel = h('select', { class: 'inp', 'aria-label': 'Voice' }), langSel = h('select', { class: 'inp', 'aria-label': 'Language' });
    const f = AT.fields([{ n: 'rate', t: 'range', l: 'Speed', v: 1, min: 0.5, max: 2, step: 0.1, u: '×' }, { n: 'pitch', t: 'range', l: 'Pitch', v: 1, min: 0, max: 2, step: 0.1 }, { n: 'vol', t: 'range', l: 'Volume', v: 100, min: 0, max: 100, u: '%' }]);
    const reader = h('div', { class: 'diffbox', style: { marginTop: '12px', fontFamily: 'inherit', fontSize: '16px', display: 'none' } });
    let voices = [], queue = [], qi = 0, playing = false;
    const fill = () => {
      voices = synth.getVoices(); if (!voices.length) return;
      const langs = [...new Set(voices.map(v => v.lang.split(/[-_]/)[0]))].sort((a, b) => langName(a).localeCompare(langName(b)));
      const want = langSel.value || (navigator.language || 'en').split('-')[0];
      langSel.replaceChildren(...langs.map(l => h('option', { value: l, selected: l === want }, `${langName(l)} (${voices.filter(v => v.lang.startsWith(l)).length})`)));
      fillVoices();
    };
    const fillVoices = () => {
      const l = langSel.value, list = voices.filter(v => v.lang.split(/[-_]/)[0] === l).sort((a, b) => (b.localService - a.localService) || a.name.localeCompare(b.name));
      const pref = list.find(v => /natural|neural|premium|enhanced|google/i.test(v.name)) || list.find(v => v.default) || list[0];
      voiceSel.replaceChildren(...list.map(v => h('option', { value: v.voiceURI, selected: v === pref }, `${v.name} — ${v.lang}${v.localService ? '' : ' (online)'}`)));
    };
    langSel.addEventListener('change', fillVoices);
    fill(); if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', fill); setTimeout(fill, 600);
    const chunks = t => { const out = []; for (const s of sentences(t).length ? sentences(t) : [t]) { if (s.length <= 220) out.push(s); else { let cur = ''; for (const w of s.split(/(?<=[,;:])\s+|\s+/)) { if ((cur + ' ' + w).length > 220 && cur) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; } if (cur) out.push(cur); } } return out; };
    const speakNext = () => {
      if (qi >= queue.length) { stop(); return; }
      const o = f.get(), u = new SpeechSynthesisUtterance(queue[qi]), v = voices.find(x => x.voiceURI === voiceSel.value);
      if (v) { u.voice = v; u.lang = v.lang; } u.rate = o.rate; u.pitch = o.pitch; u.volume = o.vol / 100;
      u.onend = () => { if (playing) { qi++; speakNext(); } }; u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { AT.toast('Speech stopped: ' + e.error, 'err'); stop(); } };
      reader.replaceChildren(...queue.map((s, i) => i === qi ? h('mark', { class: 'm' }, s + ' ') : document.createTextNode(s + ' ')));
      synth.speak(u);
    };
    const play = () => { if (synth.paused && playing) { synth.resume(); setState('play'); return; } const t = ta.value.trim(); if (!t) return AT.toast('Type some text first', 'err'); synth.cancel(); queue = chunks(t); qi = 0; playing = true; reader.style.display = 'block'; setState('play'); speakNext(); AT.track(); };
    const stop = () => { playing = false; synth.cancel(); setState('stop'); reader.style.display = 'none'; };
    const bPlay = btn('Play', 'play', play, 'btn btn-p btn-lg'), bPause = btn('Pause', 'pause', () => { synth.pause(); setState('pause'); }, 'btn btn-lg'), bStop = btn('Stop', 'square', stop, 'btn btn-lg');
    const setState = s => { bPause.disabled = s !== 'play'; bStop.disabled = s === 'stop'; bPlay.innerHTML = ic('play') + (s === 'pause' ? ' Resume' : ' Play'); };
    setState('stop'); addEventListener('pagehide', () => synth.cancel());
    root.append(ta, h('div', { class: 'opts' }, h('label', { class: 'field' }, h('span', null, 'Language'), langSel), h('label', { class: 'field' }, h('span', null, 'Voice'), voiceSel)), f.el,
      h('div', { class: 'actbar stick' }, bPlay, bPause, bStop), reader,
      h('p', { class: 'note', html: ic('info') + ' Voices come from your device and browser — Edge and Chrome offer extra natural-sounding online voices. Browsers do not allow recording speech to an audio file.' }));
  });

  // ================================================================ SPEECH TO TEXT
  const STT_LANGS = [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IN', 'English (India)'], ['en-AU', 'English (Australia)'], ['es-ES', 'Español (España)'], ['es-MX', 'Español (México)'], ['fr-FR', 'Français'], ['de-DE', 'Deutsch'], ['it-IT', 'Italiano'],
    ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['nl-NL', 'Nederlands'], ['ru-RU', 'Русский'], ['uk-UA', 'Українська'], ['pl-PL', 'Polski'], ['tr-TR', 'Türkçe'], ['ar-SA', 'العربية'], ['hi-IN', 'हिन्दी'], ['bn-IN', 'বাংলা'],
    ['mr-IN', 'मराठी'], ['ta-IN', 'தமிழ்'], ['te-IN', 'తెలుగు'], ['gu-IN', 'ગુજરાતી'], ['kn-IN', 'ಕನ್ನಡ'], ['ml-IN', 'മലയാളം'], ['pa-IN', 'ਪੰਜਾਬੀ'], ['ur-PK', 'اردو'], ['id-ID', 'Bahasa Indonesia'], ['ms-MY', 'Bahasa Melayu'], ['fil-PH', 'Filipino'],
    ['vi-VN', 'Tiếng Việt'], ['th-TH', 'ไทย'], ['zh-CN', '中文 (普通话)'], ['zh-TW', '中文 (台灣)'], ['ja-JP', '日本語'], ['ko-KR', '한국어'], ['sv-SE', 'Svenska'], ['da-DK', 'Dansk'], ['nb-NO', 'Norsk'], ['fi-FI', 'Suomi'], ['el-GR', 'Ελληνικά'],
    ['cs-CZ', 'Čeština'], ['ro-RO', 'Română'], ['hu-HU', 'Magyar'], ['he-IL', 'עברית'], ['fa-IR', 'فارسی'], ['sw-KE', 'Kiswahili']];
  AT.tool('speech-to-text', root => {
    root.replaceChildren();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return root.append(h('div', { class: 'err' }, 'Voice typing is not supported in this browser. Please use Chrome, Edge or Safari (Firefox does not support it yet).'));
    const nav = navigator.language || 'en-US', def = (STT_LANGS.find(l => l[0] === nav) || STT_LANGS.find(l => l[0].startsWith(nav.split('-')[0])) || STT_LANGS[0])[0];
    const f = AT.fields([{ n: 'lang', t: 'select', l: 'Language', v: def, o: STT_LANGS }, { n: 'cmd', t: 'check', l: 'Voice commands (“comma”, “period”, “new line”)', v: true }]);
    const ta = h('textarea', { class: 'inp', rows: 12, placeholder: 'Press “Start” and speak — your words appear here. You can edit the text at any time.', 'aria-label': 'Transcript' });
    const interim = h('p', { class: 'muted', style: { minHeight: '1.5em', fontStyle: 'italic' }, 'aria-live': 'polite' });
    let rec = null, on = false;
    const cmds = s => s.replace(/\s*\b(new paragraph)\b\s*/gi, '\n\n').replace(/\s*\b(new line|next line)\b\s*/gi, '\n').replace(/\s*\b(comma)\b/gi, ',').replace(/\s*\b(period|full stop)\b/gi, '.').replace(/\s*\b(question mark)\b/gi, '?').replace(/\s*\b(exclamation (mark|point))\b/gi, '!').replace(/\s*\b(colon)\b/gi, ':');
    const append = s => {
      s = s.trim(); if (!s) return; if (f.get().cmd && /^en/.test(f.get().lang)) s = cmds(s);
      let cur = ta.value; const end = cur.trimEnd(); const needCap = !end || /[.!?]\s*$|\n$/.test(cur);
      if (needCap) s = s.replace(/^\s*\p{L}/u, c => c.toUpperCase());
      ta.value = cur + (cur && !/[\s\n]$/.test(cur) && !/^[,.!?:\n]/.test(s) ? ' ' : '') + s; ta.scrollTop = ta.scrollHeight;
    };
    const start = () => {
      rec = new SR(); rec.lang = f.get().lang; rec.continuous = true; rec.interimResults = true;
      rec.onresult = e => { let im = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) append(r[0].transcript); else im += r[0].transcript; } interim.textContent = im; };
      rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { AT.toast('Microphone permission was denied.', 'err'); stopRec(); } else if (e.error === 'network') { AT.toast('Speech recognition needs an internet connection in this browser.', 'err'); stopRec(); } else if (e.error !== 'no-speech' && e.error !== 'aborted') AT.toast('Speech error: ' + e.error, 'err'); };
      rec.onend = () => { if (on) { try { rec.start(); } catch { /* */ } } };
      try { rec.start(); on = true; setUi(); AT.track(); } catch (e) { AT.toast('Could not start the microphone.', 'err'); }
    };
    const stopRec = () => { on = false; try { rec && rec.stop(); } catch { /* */ } interim.textContent = ''; setUi(); };
    const bStart = btn('Start', 'mic', () => on ? stopRec() : start(), 'btn btn-p btn-lg');
    const setUi = () => { bStart.innerHTML = on ? ic('square') + ' Stop' : ic('mic') + ' Start'; bStart.classList.toggle('btn-d', on); };
    f.ctrl('lang').addEventListener('change', () => { if (on) { stopRec(); setTimeout(start, 300); } });
    addEventListener('pagehide', stopRec);
    root.append(f.el, h('div', { class: 'actbar' }, bStart), interim, ta,
      h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy', 'copy', () => AT.copy(ta.value), 'btn btn-p'), btn('Download .txt', 'download', () => AT.download(new Blob([ta.value], { type: 'text/plain;charset=utf-8' }), 'transcript.txt')), btn('Clear', 'x', () => { ta.value = ''; }, 'btn btn-g')),
      h('p', { class: 'note', html: ic('info') + ' Speech recognition is provided by your browser. In Chrome and Edge, audio is sent to the browser maker’s speech service to be transcribed; AlienWeb never receives or stores it.' }));
  });

  // ================================================================ TEXT TO SLUG
  const TRANSLIT = { ß: 'ss', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ø: 'o', Ø: 'o', đ: 'd', Đ: 'd', ð: 'd', ł: 'l', Ł: 'l', þ: 'th', Þ: 'th', ı: 'i' };
  const SLUG_STOP = new Set('a an and are as at be but by for from how in into is it of on or so than that the this to was what when where which who why will with your'.split(' '));
  const slugify = (text, { sep = '-', lower = true, stop = false, max = 0 } = {}) => {
    let s = String(text).replace(/[ßæÆœŒøØđĐðłŁþÞı]/g, c => TRANSLIT[c]).replace(/&/g, ' and ').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (lower) s = s.toLowerCase();
    let parts = s.split(/[^A-Za-z0-9]+/).filter(Boolean);
    if (stop && parts.length > 2) { const kept = parts.filter(w => !SLUG_STOP.has(w.toLowerCase())); if (kept.length) parts = kept; }
    s = parts.join(sep);
    if (max > 0 && s.length > max) { s = s.slice(0, max); const cut = s.lastIndexOf(sep); if (cut > max * 0.5) s = s.slice(0, cut); s = s.replace(new RegExp(`\\${sep}+$`), ''); }
    return s;
  };
  AT.tool('text-to-slug', root => io(root, {
    ph: 'Type a title, or paste many titles (one per line)', rows: 8, outName: 'slugs.txt', outLabel: 'URL slug',
    sample: '10 Best Café Tips & Tricks for 2026!\nHow to Merge PDF Files on Windows, Mac & Phone\nSchöne Grüße aus Köln\nWhat is a URL Slug — and Why Does It Matter?',
    fields: [
      { n: 'sep', t: 'seg', l: 'Separator', v: '-', o: [['-', 'Hyphen  -'], ['_', 'Underscore  _'], ['.', 'Dot  .']] },
      { n: 'max', t: 'number', l: 'Max length (0 = no limit)', v: 0, min: 0, max: 300, step: 1 },
      { n: 'lower', t: 'check', l: 'Lowercase', v: true }, { n: 'stop', t: 'check', l: 'Remove stop words (a, the, and, of…)', v: false },
    ],
    run(t, o) {
      if (!t.trim()) return '';
      const lines = t.split(/\r?\n/).filter(l => l.trim()), out = lines.map(l => slugify(l, { ...o, max: Math.max(0, Math.round(o.max)) }));
      return { out: out.join('\n'), info: lines.length > 1 ? `${lines.length} slugs` : `${out[0].length} characters` };
    },
  }));
})();
