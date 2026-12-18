/* AlienWeb developer engine — formatters, encoders, generators. Everything runs locally. */
(() => {
  'use strict';
  const { h, ic, $$ } = AT;
  const btn = (label, icon, onclick, cls = 'btn') => h('button', { class: cls, type: 'button', html: (icon ? ic(icon) + ' ' : '') + AT.esc(label), onclick });
  const enc = new TextEncoder(), dec = new TextDecoder();
  const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => { s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const tabs = (defs, onChange) => {
    const el = h('div', { class: 'tabs', role: 'tablist' }), panes = {};
    for (const [k, l] of defs) { panes[k] = h('div', { hidden: k !== defs[0][0] }); el.append(h('button', { type: 'button', role: 'tab', class: k === defs[0][0] ? 'on' : '', onclick: e => { $$('button', el).forEach(b => b.classList.toggle('on', b === e.currentTarget)); for (const p in panes) panes[p].hidden = p !== k; onChange && onChange(k); } }, l)); }
    return { el, panes };
  };
  const ta = (o = {}) => h('textarea', { class: 'inp', rows: o.rows || 10, placeholder: o.ph || '', readonly: !!o.ro, spellcheck: 'false', 'aria-label': o.label || o.ph || 'Text', style: { fontFamily: 'var(--mono)', fontSize: '13.5px', minHeight: (o.min || 200) + 'px' } });
  const copyRow = (getText, name, type = 'text/plain') => h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy', 'copy', () => { AT.copy(getText()); AT.track(); }, 'btn btn-p'), name ? btn('Download', 'download', () => AT.download(new Blob([getText()], { type: type + ';charset=utf-8' }), name), 'btn') : null);
  const loadFileInto = (area, accept) => { const f = h('input', { type: 'file', accept, hidden: true }); f.addEventListener('change', async () => { const x = f.files[0]; f.value = ''; if (x) { area.value = await x.text(); area.dispatchEvent(new Event('input')); } }); return [btn('Open file', 'folder-open', () => f.click(), 'btn btn-s'), f]; };

  // ================================================================ JSON FORMATTER
  function jsonPos(msg, src) {
    let m = /line (\d+) column (\d+)/i.exec(msg); if (m) return { line: +m[1], col: +m[2] };
    m = /position (\d+)/i.exec(msg); if (!m) return null; const p = +m[1], pre = src.slice(0, p).split('\n'); return { line: pre.length, col: pre[pre.length - 1].length + 1 };
  }
  const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.localeCompare(b)).map(k => [k, sortKeys(v[k])])) : v;
  function lenient(s) {
    return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'\\])\/\/[^\n]*/g, '$1')
      .replace(/'((?:\\.|[^'\\])*)'/g, (m, x) => '"' + x.replace(/"/g, '\\"') + '"')
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3').replace(/,\s*([}\]])/g, '$1')
      .replace(/\bNone\b/g, 'null').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false');
  }
  function tree(v, k, depth = 0, budget = { n: 0 }) {
    if (++budget.n > 4000) return h('div', { class: 'muted' }, '… (tree truncated)');
    const key = k != null ? h('span', { style: { color: 'var(--brand)' } }, JSON.stringify(k).slice(1, -1) + ': ') : null;
    if (v && typeof v === 'object') {
      const arr = Array.isArray(v), ents = arr ? v.map((x, i) => [i, x]) : Object.entries(v);
      const d = h('details', { open: depth < 2, style: { marginLeft: depth ? '16px' : 0 } }, h('summary', { style: { cursor: 'pointer' } }, key, h('span', { class: 'muted' }, arr ? `[ ${ents.length} items ]` : `{ ${ents.length} keys }`)));
      for (const [kk, vv] of ents) d.append(tree(vv, arr ? kk : kk, depth + 1, budget));
      return d;
    }
    const col = typeof v === 'string' ? '#16a34a' : typeof v === 'number' ? '#2563eb' : typeof v === 'boolean' ? '#c026d3' : 'var(--muted)';
    return h('div', { style: { marginLeft: depth ? '16px' : 0, wordBreak: 'break-all' } }, key, h('span', { style: { color: col } }, JSON.stringify(v)));
  }
  AT.tool('json-formatter', root => {
    root.replaceChildren();
    const inp = ta({ ph: 'Paste JSON here', rows: 14, label: 'JSON input' }), out = ta({ ro: true, rows: 14, label: 'Formatted JSON' }), status = h('div', { style: { margin: '10px 0' } }), treeBox = h('div', { class: 'diffbox', style: { fontSize: '13px' } });
    const f = AT.fields([{ n: 'indent', t: 'select', l: 'Indent', v: '2', o: [['2', '2 spaces'], ['4', '4 spaces'], ['t', 'Tab'], ['0', 'Minified']] }, { n: 'sort', t: 'check', l: 'Sort keys A→Z', v: false }], () => run());
    const t = tabs([['code', 'Formatted'], ['tree', 'Tree view']]); t.panes.code.append(out, copyRow(() => out.value, 'formatted.json', 'application/json')); t.panes.tree.append(treeBox);
    const [ob, of] = loadFileInto(inp, '.json,.txt,application/json');
    const run = () => {
      const s = inp.value; status.replaceChildren(); out.value = ''; treeBox.replaceChildren();
      if (!s.trim()) return;
      let v;
      try { v = JSON.parse(s); }
      catch (e) {
        const p = jsonPos(e.message, s), lines = s.split('\n');
        status.append(h('div', { class: 'err' }, h('b', null, 'Invalid JSON'), p ? ` — line ${p.line}, column ${p.col}` : '', ': ', e.message.replace(/^JSON\.parse: /, ''),
          p ? h('pre', { style: { margin: '8px 0 0', whiteSpace: 'pre-wrap', fontSize: '12.5px' } }, (lines[p.line - 1] || '') + '\n' + ' '.repeat(Math.max(0, p.col - 1)) + '^') : null,
          h('div', { style: { marginTop: '8px' } }, btn('Try to fix automatically', 'wand-sparkles', () => { try { const fixed = JSON.parse(lenient(s)); inp.value = JSON.stringify(fixed, null, 2); run(); AT.toast('Fixed!'); } catch { AT.toast('Could not fix it automatically', 'err'); } }, 'btn btn-s'))));
        return;
      }
      const o = f.get(); if (o.sort) v = sortKeys(v);
      out.value = JSON.stringify(v, null, o.indent === 't' ? '\t' : +o.indent || undefined);
      const size = enc.encode(out.value).length, count = JSON.stringify(v).match(/"(?:\\.|[^"\\])*"\s*:/g)?.length || 0;
      status.append(h('div', { class: 'okmsg' }, ic('circle-check'), ` Valid JSON · ${Array.isArray(v) ? `array of ${v.length}` : typeof v} · ${AT.fmt(count, 0)} keys · ${AT.fmtBytes(size)}`));
      treeBox.append(tree(v)); AT.track();
    };
    inp.addEventListener('input', AT.debounce(run, 250));
    root.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, ob, of, btn('Sample', 'sparkles', () => { inp.value = '{"name":"AlienWeb","free":true,"tools":100,"categories":["PDF","Image","Text"],"owner":{"site":"alienweb.in","since":2026}}'; run(); }, 'btn btn-s'), btn('Clear', 'x', () => { inp.value = ''; run(); }, 'btn btn-s')),
      f.el, h('div', { class: 'two' }, h('div', null, inp), h('div', null, t.el, t.panes.code, t.panes.tree)), status);
  });

  // ================================================================ BASE64
  AT.tool('base64-converter', root => {
    root.replaceChildren();
    const t = tabs([['text', 'Text'], ['file', 'File']]);
    const inp = ta({ ph: 'Type or paste text to encode — or Base64 to decode', rows: 9 }), out = ta({ ro: true, rows: 9, label: 'Result' }), info = h('p', { class: 'muted', style: { fontSize: '13px' } });
    const f = AT.fields([{ n: 'mode', t: 'seg', l: 'Mode', v: 'enc', o: [['enc', 'Encode'], ['dec', 'Decode']] }, { n: 'url', t: 'check', l: 'URL-safe (- and _ , no padding)', v: false }, { n: 'wrap', t: 'check', l: 'Wrap lines at 76 characters', v: false, show: v => v.mode === 'enc' }], () => run());
    let lastBytes = null;
    const dl = btn('Download decoded file', 'download', () => lastBytes && AT.download(new Blob([lastBytes]), 'decoded.bin'), 'btn'); dl.hidden = true;
    const run = () => {
      const o = f.get(), s = inp.value; info.textContent = ''; dl.hidden = true;
      if (!s) { out.value = ''; return; }
      try {
        if (o.mode === 'enc') { let r = b64(enc.encode(s)); if (o.url) r = r.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); if (o.wrap) r = r.replace(/(.{76})/g, '$1\n'); out.value = r; info.textContent = `${AT.fmtBytes(enc.encode(s).length)} → ${AT.fmtBytes(r.length)}`; }
        else { const bytes = unb64(s.replace(/^data:[^,]*,/, '')); lastBytes = bytes; let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes); out.value = txt; info.textContent = `Decoded ${AT.fmtBytes(bytes.length)} of UTF-8 text`; } catch { out.value = ''; info.textContent = `Decoded ${AT.fmtBytes(bytes.length)} of binary data — download it as a file.`; dl.hidden = false; } }
      } catch { out.value = ''; info.textContent = '⚠ That is not valid Base64.'; }
    };
    inp.addEventListener('input', AT.debounce(run, 120));
    t.panes.text.append(f.el, h('div', { class: 'two' }, inp, h('div', null, out, info, h('div', { class: 'row' }, copyRow(() => out.value, 'base64.txt'), dl))));
    const fout = ta({ ro: true, rows: 8, label: 'Base64 of file' }), fwrap = h('div', { hidden: true }, fout, copyRow(() => fout.value, 'file-base64.txt'));
    const dz = AT.dropzone({ accept: '*', multiple: false, label: 'any file', onFiles: async ([file]) => { if (file.size > 50e6) return AT.toast('Please choose a file under 50 MB.', 'err'); const bytes = new Uint8Array(await file.arrayBuffer()); fout.value = b64(bytes); fwrap.hidden = false; dz.compact(true); AT.toast(`${file.name}: ${AT.fmtBytes(file.size)} → ${AT.fmtBytes(fout.value.length)}`); AT.track(); } });
    t.panes.file.append(dz.el, fwrap);
    root.append(t.el, t.panes.text, t.panes.file);
  });

  // ================================================================ URL ENCODE/DECODE
  AT.tool('url-encoder', root => {
    root.replaceChildren();
    const inp = ta({ ph: 'Paste a URL or text', rows: 6 }), out = ta({ ro: true, rows: 6, label: 'Result' }), parts = h('div');
    const f = AT.fields([{ n: 'mode', t: 'seg', l: 'Mode', v: 'enc', o: [['enc', 'Encode'], ['dec', 'Decode']] }, { n: 'kind', t: 'seg', l: 'Encode as', v: 'comp', o: [['comp', 'Component (encodes / ? & =)'], ['uri', 'Full URL (keeps / ? & =)']], show: v => v.mode === 'enc' }, { n: 'plus', t: 'check', l: 'Spaces as + (form encoding)', v: false }], () => run());
    const run = () => {
      const o = f.get(), s = inp.value; parts.replaceChildren();
      try { out.value = o.mode === 'enc' ? (o.kind === 'uri' ? encodeURI(s) : encodeURIComponent(s)).replace(/%20/g, o.plus ? '+' : '%20') : decodeURIComponent(o.plus ? s.replace(/\+/g, ' ') : s); }
      catch { out.value = ''; parts.append(h('div', { class: 'err' }, 'This text contains an invalid % escape sequence.')); return; }
      const cand = (o.mode === 'dec' ? out.value : s).trim(); let u; try { if (/^[a-z][\w+.-]*:\/\//i.test(cand)) u = new URL(cand); } catch { /* */ }
      if (!u) return;
      const kv = h('dl', { class: 'kv' }); for (const [k, v] of [['Protocol', u.protocol], ['Host', u.hostname], ['Port', u.port || '(default)'], ['Path', decodeURIComponent(u.pathname)], ['Fragment', u.hash || '—']]) kv.append(h('dt', null, k), h('dd', null, v));
      const q = [...u.searchParams];
      parts.append(h('p', { class: 'lbl', style: { margin: '16px 0 6px' } }, 'URL parts'), kv, q.length ? h('div', { class: 'tblwrap', style: { marginTop: '12px' } }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Parameter'), h('th', null, 'Value'))), h('tbody', null, ...q.map(([k, v]) => h('tr', null, h('td', null, k), h('td', { style: { wordBreak: 'break-all' } }, v)))))) : null);
    };
    inp.addEventListener('input', AT.debounce(run, 120));
    root.append(f.el, h('div', { class: 'two' }, inp, h('div', null, out, copyRow(() => out.value))), parts);
  });

  // ================================================================ REGEX TESTER (worker + timeout)
  const RX_WORKER = `onmessage=e=>{const{src,flags,text,rep}=e.data;try{const re=new RegExp(src,flags);const out=[];if(re.global||re.sticky){let m,n=0;re.lastIndex=0;while(n<5000&&(m=re.exec(text))){out.push({i:m.index,v:m[0],g:m.slice(1),n:m.groups||null});if(m[0]==='')re.lastIndex++;n++}}else{const m=re.exec(text);if(m)out.push({i:m.index,v:m[0],g:m.slice(1),n:m.groups||null})}postMessage({ok:1,out,r:rep==null?null:text.replace(re,rep)})}catch(err){postMessage({ok:0,err:err.message})}}`;
  let rxUrl; const rxRun = data => new Promise(res => {
    rxUrl = rxUrl || URL.createObjectURL(new Blob([RX_WORKER], { type: 'text/javascript' }));
    let w; try { w = new Worker(rxUrl); } catch { try { const re = new RegExp(data.src, data.flags), out = []; let m, n = 0; if (re.global) { while (n++ < 5000 && (m = re.exec(data.text))) { out.push({ i: m.index, v: m[0], g: m.slice(1), n: m.groups || null }); if (!m[0]) re.lastIndex++; } } else if ((m = re.exec(data.text))) out.push({ i: m.index, v: m[0], g: m.slice(1), n: m.groups || null }); return res({ ok: 1, out, r: data.rep == null ? null : data.text.replace(re, data.rep) }); } catch (e) { return res({ ok: 0, err: e.message }); } }
    const tm = setTimeout(() => { w.terminate(); res({ ok: 0, err: 'Timed out — this pattern is too slow (possible catastrophic backtracking).' }); }, 1500);
    w.onmessage = e => { clearTimeout(tm); w.terminate(); res(e.data); };
    w.postMessage(data);
  });
  const RX_SAMPLES = [['Email', '[\\w.+-]+@[\\w-]+\\.[\\w.-]+'], ['URL', 'https?:\\/\\/[^\\s/$.?#].[^\\s]*'], ['Phone', '\\+?\\d[\\d\\s().-]{7,}\\d'], ['IPv4', '\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\b'], ['Date (YYYY-MM-DD)', '\\b(\\d{4})-(\\d{2})-(\\d{2})\\b'], ['Hex color', '#(?:[0-9a-fA-F]{3}){1,2}\\b'], ['Hashtag', '#[\\p{L}\\d_]+']];
  AT.tool('regex-tester', root => {
    root.replaceChildren();
    const pat = h('input', { class: 'inp', placeholder: 'Regular expression, e.g. (\\w+)@(\\w+)\\.com', spellcheck: 'false', style: { fontFamily: 'var(--mono)' }, 'aria-label': 'Pattern' });
    const flags = {}; const fl = h('div', { class: 'row' });
    for (const [k, l, on] of [['g', 'global', 1], ['i', 'ignore case', 0], ['m', 'multiline', 1], ['s', 'dot matches newline', 0], ['u', 'unicode', 1]]) { flags[k] = h('input', { type: 'checkbox', checked: !!on, onchange: () => run() }); fl.append(h('label', { class: 'check' }, flags[k], h('code', null, k), ' ' + l)); }
    const text = ta({ ph: 'Test text', rows: 8, label: 'Test text' }); text.value = 'Contact hello@alienweb.in or support@example.com.\nDates: 2026-01-15 and 2026-12-31. Colors #6d28d9 and #fff.';
    const rep = h('input', { class: 'inp', placeholder: 'Replacement (optional) — use $1, $2, $<name>', spellcheck: 'false', style: { fontFamily: 'var(--mono)' }, 'aria-label': 'Replacement' });
    const hl = h('div', { class: 'diffbox' }), status = h('div', { style: { margin: '8px 0' } }), list = h('div'), repOut = h('div');
    const samples = h('div', { class: 'chips', style: { margin: '6px 0 12px' } }, ...RX_SAMPLES.map(([l, p]) => h('button', { type: 'button', class: 'chip', onclick: () => { pat.value = p; run(); } }, l)));
    let tok = 0;
    const run = AT.debounce(async () => {
      const src = pat.value, t = text.value, my = ++tok; status.replaceChildren(); list.replaceChildren(); repOut.replaceChildren();
      if (!src) { hl.replaceChildren(t); return; }
      const fs = Object.keys(flags).filter(k => flags[k].checked).join('');
      const r = await rxRun({ src, flags: fs, text: t, rep: rep.value ? rep.value : null }); if (my !== tok) return;
      if (!r.ok) { hl.replaceChildren(t); status.append(h('div', { class: 'err' }, r.err)); return; }
      const ms = r.out, nodes = []; let last = 0;
      ms.forEach((m, i) => { if (m.i < last) return; nodes.push(t.slice(last, m.i), h('mark', { class: i % 2 ? 'm2' : 'm', title: `Match ${i + 1}` }, m.v || '∅')); last = m.i + m.v.length; });
      nodes.push(t.slice(last)); hl.replaceChildren(...nodes);
      status.append(h('span', { class: 'chip' + (ms.length ? ' on' : '') }, `${ms.length}${ms.length >= 5000 ? '+' : ''} match${ms.length === 1 ? '' : 'es'}`));
      if (ms.length) list.append(h('div', { class: 'tblwrap', style: { marginTop: '10px', maxHeight: '300px' } }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Match'), h('th', null, 'Index'), h('th', null, 'Groups'))),
        h('tbody', null, ...ms.slice(0, 300).map((m, i) => h('tr', null, h('td', null, i + 1), h('td', { style: { fontFamily: 'var(--mono)', wordBreak: 'break-all' } }, m.v), h('td', null, m.i), h('td', { style: { fontFamily: 'var(--mono)', fontSize: '12.5px' } }, m.n ? Object.entries(m.n).map(([k, v]) => `${k}: ${v ?? '—'}`).join(' · ') : m.g.map((g, j) => `$${j + 1}: ${g ?? '—'}`).join(' · ') || '—')))))));
      if (r.r != null) { const o = ta({ ro: true, rows: 5, label: 'Replaced text', min: 100 }); o.value = r.r; repOut.append(h('p', { class: 'lbl', style: { margin: '14px 0 6px' } }, 'Replacement result'), o, copyRow(() => o.value)); }
      AT.track();
    }, 200);
    for (const el of [pat, text, rep]) el.addEventListener('input', run);
    root.append(h('div', { class: 'copyline' }, h('span', { style: { alignSelf: 'center', fontFamily: 'var(--mono)', fontSize: '20px', color: 'var(--muted)' } }, '/'), pat, h('span', { style: { alignSelf: 'center', fontFamily: 'var(--mono)', fontSize: '20px', color: 'var(--muted)' } }, '/')),
      fl, samples, h('div', { class: 'two' }, h('div', null, h('b', null, 'Test text'), text), h('div', null, h('b', null, 'Matches'), hl)), status, rep, repOut, list,
      h('details', { style: { marginTop: '14px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Cheat sheet'), h('div', { class: 'kv', style: { marginTop: '8px' } }, ...[['.', 'any character'], ['\\d \\w \\s', 'digit, word char, whitespace'], ['\\D \\W \\S', 'not digit / word / space'], ['[abc] [^abc]', 'one of / none of'], ['a* a+ a?', '0+, 1+, 0 or 1'], ['a{2,5}', '2 to 5 times'], ['a*?', 'lazy (as few as possible)'], ['^ $', 'start / end of line (with m)'], ['\\b', 'word boundary'], ['(…) (?:…)', 'capture / non-capture group'], ['(?<name>…)', 'named group'], ['(?=…) (?!…)', 'lookahead / negative'], ['(?<=…) (?<!…)', 'lookbehind / negative'], ['\\p{L}', 'any letter (needs u flag)']].flatMap(([a, b]) => [h('dt', null, h('code', null, a)), h('dd', { style: { fontFamily: 'inherit' } }, b)]))));
    run();
  });

  // ================================================================ HASH GENERATOR
  const MD5 = (() => {
    const K = new Uint32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
    return class {
      constructor() { this.h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]); this.buf = new Uint8Array(64); this.bl = 0; this.len = 0; this.w = new Uint32Array(16); }
      block(b, o) {
        const w = this.w; for (let i = 0; i < 16; i++) w[i] = b[o + i * 4] | (b[o + i * 4 + 1] << 8) | (b[o + i * 4 + 2] << 16) | (b[o + i * 4 + 3] << 24);
        let a = this.h[0], bb = this.h[1], c = this.h[2], d = this.h[3];
        for (let i = 0; i < 64; i++) {
          let f, g; const r = i >> 4;
          if (r === 0) { f = (bb & c) | (~bb & d); g = i; } else if (r === 1) { f = (d & bb) | (~d & c); g = (5 * i + 1) & 15; } else if (r === 2) { f = bb ^ c ^ d; g = (3 * i + 5) & 15; } else { f = c ^ (bb | ~d); g = (7 * i) & 15; }
          const s = S[r * 4 + (i & 3)], x = (a + f + K[i] + w[g]) | 0; a = d; d = c; c = bb; bb = (bb + ((x << s) | (x >>> (32 - s)))) | 0;
        }
        this.h[0] += a; this.h[1] += bb; this.h[2] += c; this.h[3] += d;
      }
      update(data) {
        let i = 0; this.len += data.length;
        if (this.bl) { const n = Math.min(64 - this.bl, data.length); this.buf.set(data.subarray(0, n), this.bl); this.bl += n; i = n; if (this.bl === 64) { this.block(this.buf, 0); this.bl = 0; } }
        for (; i + 64 <= data.length; i += 64) this.block(data, i);
        if (i < data.length) { this.buf.set(data.subarray(i), 0); this.bl = data.length - i; }
        return this;
      }
      digest() {
        const bits = this.len * 8, pad = new Uint8Array((this.bl < 56 ? 56 : 120) - this.bl + 8); pad[0] = 0x80;
        const lo = bits >>> 0, hi = Math.floor(bits / 2 ** 32) >>> 0, p = pad.length - 8;
        for (let i = 0; i < 4; i++) { pad[p + i] = (lo >>> (8 * i)) & 255; pad[p + 4 + i] = (hi >>> (8 * i)) & 255; }
        this.update(pad); const out = new Uint8Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[i * 4 + j] = (this.h[i] >>> (8 * j)) & 255; return out;
      }
    };
  })();
  const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  class CRC32 { constructor() { this.c = ~0; } update(u) { let c = this.c; for (let i = 0; i < u.length; i++) c = CRCT[(c ^ u[i]) & 255] ^ (c >>> 8); this.c = c; return this; } digest() { const v = (~this.c) >>> 0; return new Uint8Array([v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]); } }
  const ALGOS = [['MD5', 'md5'], ['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512'], ['CRC32', 'crc']];
  const digest = async (alg, bytes) => alg === 'md5' ? new MD5().update(bytes).digest() : alg === 'crc' ? new CRC32().update(bytes).digest() : new Uint8Array(await crypto.subtle.digest(alg, bytes));
  async function hmac(alg, key, msg) {
    if (alg !== 'md5') { const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: alg }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, msg)); }
    let k = key.length > 64 ? new MD5().update(key).digest() : key; const kb = new Uint8Array(64); kb.set(k);
    const ip = kb.map(b => b ^ 0x36), op = kb.map(b => b ^ 0x5c);
    return new MD5().update(op).update(new MD5().update(ip).update(msg).digest()).digest();
  }
  AT.tool('hash-generator', root => {
    root.replaceChildren();
    if (!crypto.subtle) root.append(h('div', { class: 'note' }, 'SHA hashes need a secure (https) connection. MD5 and CRC32 still work.'));
    const t = tabs([['text', 'Text'], ['file', 'File']]);
    const inp = ta({ ph: 'Type or paste text to hash', rows: 6 }), key = h('input', { class: 'inp', placeholder: 'Optional secret key → HMAC', 'aria-label': 'HMAC key' });
    const upper = h('input', { type: 'checkbox' }), cmp = h('input', { class: 'inp', placeholder: 'Paste an expected hash to verify (optional)', spellcheck: 'false', style: { fontFamily: 'var(--mono)' }, 'aria-label': 'Expected hash' });
    const rows = h('div'), frows = h('div'), fprog = h('div');
    const show = (box, res) => { const want = cmp.value.trim().toLowerCase(); box.replaceChildren(...res.map(([n, v]) => { const val = upper.checked ? v.toUpperCase() : v, ok = want && v === want; return h('div', { class: 'copyline', style: { marginBottom: '8px' } }, h('span', { style: { width: '78px', alignSelf: 'center', fontWeight: 700, fontSize: '13px' } }, n), h('input', { class: 'inp', readonly: true, value: val, style: ok ? { borderColor: 'var(--ok)', background: 'color-mix(in srgb, var(--ok) 10%, transparent)' } : null, 'aria-label': n }), btn('', 'copy', () => AT.copy(val, n + ' copied'), 'btn btn-s')); }));
      if (want) { const hit = res.find(r => r[1] === want); box.append(hit ? h('div', { class: 'okmsg' }, ic('circle-check'), ` Match! The ${hit[0]} hash is identical.`) : h('div', { class: 'err' }, 'No algorithm produced the expected hash — the data differs.')); } };
    let tok = 0;
    const runText = AT.debounce(async () => {
      const my = ++tok, msg = enc.encode(inp.value), k = key.value ? enc.encode(key.value) : null, res = [];
      for (const [n, a] of ALGOS) { if (a !== 'md5' && a !== 'crc' && !crypto.subtle) continue; if (k && a === 'crc') continue; try { res.push([k ? 'HMAC-' + n : n, toHex(k ? await hmac(a, k, msg) : await digest(a, msg))]); } catch { /* */ } }
      if (my === tok) show(rows, res);
    }, 150);
    let fileRes = [];
    for (const el of [inp, key]) el.addEventListener('input', runText);
    for (const el of [cmp, upper]) el.addEventListener('input', () => { runText(); if (fileRes.length) show(frows, fileRes); });
    upper.addEventListener('change', () => { runText(); if (fileRes.length) show(frows, fileRes); });
    t.panes.text.append(inp, key, h('div', { style: { marginTop: '12px' } }, rows));
    const dz = AT.dropzone({ accept: '*', multiple: false, label: 'any file', hint: 'Files are hashed on your device — nothing is uploaded', onFiles: async ([file]) => {
      dz.compact(true); frows.replaceChildren(); fprog.replaceChildren(); const prog = AT.progress(fprog), md5 = new MD5(), crc = new CRC32(), CH = 8 << 20;
      try {
        for (let o = 0; o < file.size; o += CH) { const u = new Uint8Array(await file.slice(o, o + CH).arrayBuffer()); md5.update(u); crc.update(u); prog.set(Math.min(o + CH, file.size) / file.size * (file.size <= 1.5e9 ? 0.6 : 1), `Hashing ${file.name}… ${Math.round(Math.min(o + CH, file.size) / file.size * 100)}%`); await AT.tick(); }
        fileRes = [['MD5', toHex(md5.digest())], ['CRC32', toHex(crc.digest())]];
        if (crypto.subtle && file.size <= 1.5e9) { prog.set(0.7, 'Calculating SHA hashes…'); const buf = await file.arrayBuffer(); for (const a of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) fileRes.push([a, toHex(new Uint8Array(await crypto.subtle.digest(a, buf)))]); }
        else if (file.size > 1.5e9) frows.before(h('p', { class: 'note' }, 'SHA hashes are skipped for files over 1.5 GB (browser memory limit).'));
        prog.done(); fprog.append(h('p', { class: 'muted' }, `${file.name} · ${AT.fmtBytes(file.size)}`)); show(frows, fileRes); AT.track();
      } catch (e) { prog.done(); AT.showError(fprog, e); }
    } });
    t.panes.file.append(dz.el, fprog, frows);
    root.append(t.el, t.panes.text, t.panes.file, h('div', { class: 'row', style: { marginTop: '14px' } }, h('label', { class: 'check' }, upper, 'Uppercase'), cmp));
    runText();
  });

  // ================================================================ PASSWORD GENERATOR
  const WORDS = ('able acid aged also area army away baby back ball band bank base bath bear beat bell belt bend best bike bird blue boat body bold bone book boot born boss both bowl brave bread brick bright broad brush build bulb burn bush busy cabin cable cake calm camp cane card care cart case cash cast cave chalk chair charm chef chess chief child chip city clay clean clear cliff clock cloud coach coast coin cold comet cook cool copper coral corn cotton cover crab craft crane cream crisp crow crown cube cycle daisy dance dark dawn deck deep deer delta desk dial diary dice dog dome door dove draft dragon dream dress drift drum duck dune eagle early earth easy echo edge elbow elder ember empty energy equal event exact extra fable face fair faith fancy farm fast feast fern ferry field film final fire firm fish five flag flame flash fleet flint float flock floor flour flute focus foam fog folk forest fork fort fox frame fresh frog frost fruit fuel gala game garden gate gear gecko gem gentle ghost giant gift ginger glad glass globe glove glow goat gold golf good grace grain grape grass gravy great green grid grin group grove guard guest guide habit hammer happy harbor harp hawk hazel heart heat hedge hello herb hero hill hobby honey hood hope horn horse hotel house humble hunt husky icon idea igloo image inch index ink iron island ivory jacket jade jam jazz jelly jewel join joke jolly judge juice jump jungle kayak keen kettle key kind king kite kiwi knee knot koala label lace ladder lake lamp land large laser latch lava lawn layer leaf lemon level light lilac lily lime linen lion little llama lobby local lodge logic lotus loud lucky lunar lunch magic maize major mango maple marble march market mask meadow medal melon merry metal meteor mild milk mill mint mirror mist model molar money monk moon moose mossy motor mount mouse movie mud mural music nacho navy neat nest night ninja noble north note novel nut oak oasis ocean olive omega onion opal open orbit orchid otter oval owl oxide paddle page paint palm panda paper park party pasta patch peach pearl pebble pecan pedal pencil pepper piano pilot pine pink pixel pizza plain planet plant plaza plum poem polar pond pony poppy port pouch prism proud pulse puppy quail quartz queen quick quiet quilt rabbit radar radio rain ranch rapid raven ready reef relay ribbon rice ridge ring river road robin robot rocket rose round royal ruby rumba saddle safe sage sail salad salmon salt sand satin scale scarf scout sea seal seed shade shark sheep shell shine ship shore silk silver simple sketch sky slate sled slope smile snow soap sofa solar sonic soup south space spark spice spider spoon spring spruce square squid stable stamp star steam steel stone storm story straw stream street sugar summer sun super swan sweet swift table taco tango tea teal tiger timber toast token topaz torch tower trail train tree trend tribe tulip tuna turtle twin ultra umbrella uncle unit urban valley value vapor velvet venus verse vest video village violet violin vivid voice volcano wafer wagon walnut walrus water wave wheat whale wheel willow wind window winter wise wolf wonder wood wool world yacht yard yellow yoga young zebra zero zesty zinc zone').split(' ');
  const rnd = n => { const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1); let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim); return x % n; };
  AT.tool('password-generator', root => {
    root.replaceChildren();
    const f = AT.fields([
      { n: 'mode', t: 'seg', l: 'Type', v: 'pw', o: [['pw', 'Password'], ['pp', 'Passphrase'], ['pin', 'PIN']], w: 1 },
      { n: 'len', t: 'range', l: 'Length', v: 20, min: 6, max: 128, show: v => v.mode === 'pw' }, { n: 'pinlen', t: 'range', l: 'Digits', v: 6, min: 4, max: 12, show: v => v.mode === 'pin' },
      { n: 'up', t: 'check', l: 'Uppercase (A–Z)', v: true, show: v => v.mode === 'pw' }, { n: 'low', t: 'check', l: 'Lowercase (a–z)', v: true, show: v => v.mode === 'pw' },
      { n: 'num', t: 'check', l: 'Numbers (0–9)', v: true, show: v => v.mode === 'pw' }, { n: 'sym', t: 'check', l: 'Symbols (!@#$…)', v: true, show: v => v.mode === 'pw' },
      { n: 'sim', t: 'check', l: 'Avoid look-alikes (I l 1 O 0)', v: false, show: v => v.mode === 'pw' }, { n: 'amb', t: 'check', l: 'Avoid ambiguous symbols ({ } [ ] ( ) / \\ \' " ` ~)', v: false, show: v => v.mode === 'pw' && v.sym },
      { n: 'words', t: 'range', l: 'Words', v: 5, min: 3, max: 12, show: v => v.mode === 'pp' }, { n: 'sep', t: 'select', l: 'Separator', v: '-', o: [['-', 'Hyphen -'], ['.', 'Dot .'], ['_', 'Underscore _'], [' ', 'Space'], ['', 'None']], show: v => v.mode === 'pp' },
      { n: 'cap', t: 'check', l: 'Capitalize words', v: true, show: v => v.mode === 'pp' }, { n: 'addnum', t: 'check', l: 'Add a number', v: true, show: v => v.mode === 'pp' },
      { n: 'count', t: 'number', l: 'How many', v: 1, min: 1, max: 100 },
    ], () => gen());
    const big = h('div', { class: 'big-out', 'aria-live': 'polite' }), meter = h('div', { class: 'meter' }, h('span')), strength = h('p', { class: 'muted', style: { margin: '6px 0 0', textAlign: 'center' } }), more = h('div');
    const one = o => {
      if (o.mode === 'pin') return { v: Array.from({ length: o.pinlen }, () => rnd(10)).join(''), bits: o.pinlen * Math.log2(10) };
      if (o.mode === 'pp') { const w = Array.from({ length: o.words }, () => { const x = WORDS[rnd(WORDS.length)]; return o.cap ? x[0].toUpperCase() + x.slice(1) : x; }); let bits = o.words * Math.log2(WORDS.length); if (o.addnum) { const i = rnd(w.length); w[i] += rnd(100); bits += Math.log2(100) + Math.log2(o.words); } return { v: w.join(o.sep), bits }; }
      let sets = [o.up && 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', o.low && 'abcdefghijklmnopqrstuvwxyz', o.num && '0123456789', o.sym && '!@#$%^&*()-_=+[]{};:,.<>/?~|\'"`\\'].filter(Boolean);
      if (!sets.length) sets = ['abcdefghijklmnopqrstuvwxyz'];
      if (o.sim) sets = sets.map(s => s.replace(/[Il1O0o]/g, '')); if (o.amb) sets = sets.map(s => s.replace(/[{}[\]()/\\'"`~,;:.<>]/g, ''));
      const all = sets.join(''), len = Math.max(o.len, sets.length), chars = sets.map(s => s[rnd(s.length)]);
      while (chars.length < len) chars.push(all[rnd(all.length)]);
      for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
      return { v: chars.join(''), bits: len * Math.log2(all.length) };
    };
    const crack = bits => { const s = 2 ** bits / 1e10 / 2; const u = [[31557600e9, 'billion years'], [31557600e6, 'million years'], [31557600e3, 'thousand years'], [31557600, 'years'], [86400, 'days'], [3600, 'hours'], [60, 'minutes'], [1, 'seconds']]; for (const [d, n] of u) if (s >= d) return `${AT.fmt(s / d, 0)} ${n}`; return 'instantly'; };
    let cur = [];
    const gen = () => {
      const o = f.get(); cur = Array.from({ length: Math.min(100, Math.max(1, Math.round(o.count))) }, () => one(o));
      big.textContent = cur[0].v; const b = cur[0].bits, [lbl, col, pct] = b < 36 ? ['Weak', 'var(--err)', 20] : b < 60 ? ['Fair', '#f59e0b', 45] : b < 80 ? ['Strong', '#22c55e', 72] : ['Very strong', 'var(--ok)', 100];
      meter.firstChild.style.cssText = `width:${pct}%;background:${col}`; strength.textContent = `${lbl} · ${Math.round(b)} bits of entropy · ~${crack(b)} to crack at 10 billion guesses/sec`;
      more.replaceChildren(...cur.slice(1).map(c => h('div', { class: 'copyline', style: { marginTop: '6px' } }, h('input', { class: 'inp', readonly: true, value: c.v, 'aria-label': 'Password' }), btn('', 'copy', () => AT.copy(c.v, 'Password copied'), 'btn btn-s'))));
    };
    root.append(big, meter, strength, h('div', { class: 'row', style: { justifyContent: 'center', margin: '14px 0' } }, btn('Copy', 'copy', () => { AT.copy(big.textContent, 'Password copied'); AT.track(); }, 'btn btn-p btn-lg'), btn('Generate new', 'refresh-cw', gen, 'btn btn-lg'),
      btn('Copy all', 'copy', () => AT.copy(cur.map(c => c.v).join('\n')), 'btn btn-lg')), more, f.el, h('p', { class: 'note', html: ic('shield-check') + ' Generated with your browser’s cryptographically secure random generator. Passwords are never sent or stored.' }));
    gen();
  });

  // ================================================================ UUID
  let v7last = 0, v7seq = 0;
  const uuid = ver => {
    const b = new Uint8Array(16); crypto.getRandomValues(b);
    if (ver === 7) { let ms = Date.now(); if (ms <= v7last) { v7seq++; if (v7seq > 0xfff) { v7last++; v7seq = 0; } ms = v7last; } else { v7last = ms; v7seq = b[6] << 4 & 0x7ff; } const hi = Math.floor(ms / 2 ** 16), lo = ms & 0xffff; b[0] = hi >>> 24; b[1] = (hi >>> 16) & 255; b[2] = (hi >>> 8) & 255; b[3] = hi & 255; b[4] = lo >>> 8; b[5] = lo & 255; b[6] = 0x70 | ((v7seq >>> 8) & 0x0f); b[7] = v7seq & 255; }
    else if (ver === 0) b.fill(0);
    else b[6] = (b[6] & 0x0f) | 0x40;
    if (ver) b[8] = (b[8] & 0x3f) | 0x80;
    const x = toHex(b); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  };
  AT.tool('uuid-generator', root => {
    root.replaceChildren();
    const SECRET = { hex: 1, b64: 1, key: 1 }, isUuid = v => !SECRET[v.v];
    const f = AT.fields([{ n: 'v', t: 'select', l: 'Type', v: '4', o: [['4', 'UUID v4 (random)'], ['7', 'UUID v7 (time-ordered)'], ['0', 'Nil UUID'], ['hex', '256-bit hex secret (64 characters)'], ['b64', 'Base64URL API token (32 bytes)'], ['key', 'Prefixed API key (e.g. sk_live_…)']] },
      { n: 'pre', t: 'text', l: 'Key prefix', v: 'sk_live_', show: v => v.v === 'key' }, { n: 'n', t: 'number', l: 'How many', v: 10, min: 1, max: 10000 },
      { n: 'upper', t: 'check', l: 'UPPERCASE', v: false, show: v => isUuid(v) || v.v === 'hex' }, { n: 'hyph', t: 'check', l: 'Hyphens', v: true, show: isUuid }, { n: 'brace', t: 'check', l: '{Braces}', v: false, show: isUuid }, { n: 'quote', t: 'check', l: '"Quoted", comma-separated', v: false }], () => gen());
    const rnd = n => crypto.getRandomValues(new Uint8Array(n)), b64u = a => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const secret = o => o.v === 'hex' ? [...rnd(32)].map(b => b.toString(16).padStart(2, '0')).join('') : o.v === 'b64' ? b64u(rnd(32)) : String(o.pre || '').trim() + b64u(rnd(24));
    const out = ta({ ro: true, rows: 12, label: 'UUIDs' }), big = h('div', { class: 'big-out', style: { fontSize: 'clamp(15px,3vw,22px)' } });
    const gen = () => {
      const o = f.get(), n = Math.min(10000, Math.max(1, Math.round(o.n)));
      const list = Array.from({ length: n }, () => {
        if (!isUuid(o)) { let k = secret(o); if (o.v === 'hex' && o.upper) k = k.toUpperCase(); return o.quote ? `"${k}"` : k; }
        let u = uuid(+o.v); if (!o.hyph) u = u.replace(/-/g, ''); if (o.upper) u = u.toUpperCase(); if (o.brace) u = `{${u}}`; return o.quote ? `"${u}"` : u; });
      big.textContent = list[0]; out.value = list.join(o.quote ? ',\n' : '\n');
    };
    const insp = h('input', { class: 'inp', placeholder: 'Paste a UUID to inspect it', spellcheck: 'false', style: { fontFamily: 'var(--mono)' }, 'aria-label': 'UUID to inspect' }), iout = h('div');
    insp.addEventListener('input', () => {
      iout.replaceChildren(); const s = insp.value.trim().replace(/[{}"]/g, ''); if (!s) return;
      const m = /^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f])([0-9a-f]{3})-?([0-9a-f])([0-9a-f]{3})-?([0-9a-f]{12})$/i.exec(s);
      if (!m) return iout.append(h('div', { class: 'err' }, 'Not a valid UUID.'));
      const ver = parseInt(m[3], 16), vb = parseInt(m[5], 16), variant = vb >= 8 && vb < 12 ? 'RFC 9562 (standard)' : vb < 8 ? 'NCS (legacy)' : vb < 14 ? 'Microsoft' : 'Reserved';
      const kv = h('dl', { class: 'kv', style: { marginTop: '10px' } }, h('dt', null, 'Version'), h('dd', null, String(ver)), h('dt', null, 'Variant'), h('dd', null, variant));
      if (ver === 7) { const ms = parseInt(m[1] + m[2], 16); kv.append(h('dt', null, 'Created'), h('dd', null, new Date(ms).toISOString() + ` (${new Date(ms).toLocaleString()})`)); }
      if (ver === 1) { const t = BigInt('0x' + m[4] + m[2] + m[1]), ms = Number((t - 122192928000000000n) / 10000n); kv.append(h('dt', null, 'Created'), h('dd', null, new Date(ms).toISOString())); }
      iout.append(kv);
    });
    root.append(big, h('div', { class: 'row', style: { justifyContent: 'center', margin: '12px 0' } }, btn('Copy', 'copy', () => { AT.copy(big.textContent); AT.track(); }, 'btn btn-p btn-lg'), btn('Generate', 'refresh-cw', gen, 'btn btn-lg')), f.el, out, copyRow(() => out.value, 'uuids.txt'),
      h('p', { class: 'lbl', style: { margin: '18px 0 6px' } }, 'Inspect a UUID'), insp, iout);
    gen();
  });

  // ================================================================ JWT DECODER
  const SAMPLE_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  const CLAIMS = { iss: 'Issuer', sub: 'Subject', aud: 'Audience', exp: 'Expires', nbf: 'Not before', iat: 'Issued at', jti: 'Token ID', name: 'Name', email: 'Email', scope: 'Scope', roles: 'Roles', azp: 'Authorized party', sid: 'Session ID', nonce: 'Nonce' };
  const ago = s => { const a = Math.abs(s), u = a < 60 ? [a, 'second'] : a < 3600 ? [a / 60, 'minute'] : a < 86400 ? [a / 3600, 'hour'] : [a / 86400, 'day'], n = Math.floor(u[0]); return `${n} ${u[1]}${n === 1 ? '' : 's'}`; };
  async function verifyJwt(parts, alg, keyText, keyB64) {
    const data = enc.encode(parts[0] + '.' + parts[1]), sig = unb64(parts[2]), hash = 'SHA-' + alg.slice(2);
    if (/^HS/.test(alg)) { const k = await crypto.subtle.importKey('raw', keyB64 ? unb64(keyText) : enc.encode(keyText), { name: 'HMAC', hash }, false, ['verify']); return crypto.subtle.verify('HMAC', k, sig, data); }
    let fmt = 'spki', kd; const t = keyText.trim();
    if (t.startsWith('{')) { fmt = 'jwk'; kd = JSON.parse(t); } else { if (/BEGIN RSA PUBLIC KEY/.test(t)) throw new Error('PKCS#1 keys are not supported — use a "BEGIN PUBLIC KEY" (SPKI) key or a JWK.'); kd = unb64(t.replace(/-----[^-]+-----/g, '')); }
    const A = /^RS/.test(alg) ? { name: 'RSASSA-PKCS1-v1_5', hash } : /^PS/.test(alg) ? { name: 'RSA-PSS', hash } : { name: 'ECDSA', namedCurve: { ES256: 'P-256', ES384: 'P-384', ES512: 'P-521' }[alg] };
    const k = await crypto.subtle.importKey(fmt, kd, A, false, ['verify']);
    return crypto.subtle.verify(/^PS/.test(alg) ? { name: 'RSA-PSS', saltLength: +alg.slice(2) / 8 } : /^ES/.test(alg) ? { name: 'ECDSA', hash } : A.name, k, sig, data);
  }
  AT.tool('jwt-decoder', root => {
    root.replaceChildren();
    const inp = ta({ ph: 'Paste a JWT (eyJ…)', rows: 5, min: 110, label: 'JWT' }), out = h('div'), secret = h('textarea', { class: 'inp', rows: 3, placeholder: 'Secret (HS256/384/512) or public key PEM / JWK (RS, PS, ES)', spellcheck: 'false', style: { fontFamily: 'var(--mono)', fontSize: '13px' }, 'aria-label': 'Secret or public key' });
    const isB64 = h('input', { type: 'checkbox' }), vres = h('div', { style: { marginTop: '8px' } });
    const pre = (title, obj) => h('div', null, h('p', { class: 'lbl', style: { margin: '12px 0 6px' } }, title), h('div', { class: 'out', style: { minHeight: 0 } }, JSON.stringify(obj, null, 2)));
    let parts = null, alg = '';
    const run = () => {
      out.replaceChildren(); vres.replaceChildren(); parts = null; const s = inp.value.trim().replace(/^Bearer\s+/i, '');
      if (!s) return;
      const p = s.split('.'); if (p.length < 2) return out.append(h('div', { class: 'err' }, 'A JWT has three parts separated by dots (header.payload.signature).'));
      let head, body; try { head = JSON.parse(dec.decode(unb64(p[0]))); body = JSON.parse(dec.decode(unb64(p[1]))); } catch { return out.append(h('div', { class: 'err' }, 'Could not decode this token — it is not valid Base64URL JSON. (Encrypted JWE tokens cannot be decoded without the key.)')); }
      parts = p; alg = head.alg || '';
      const now = Date.now() / 1000, kv = h('dl', { class: 'kv' });
      for (const [k, v] of Object.entries(body)) {
        let val = typeof v === 'object' ? JSON.stringify(v) : String(v);
        if (['exp', 'iat', 'nbf', 'auth_time'].includes(k) && typeof v === 'number') { const d = new Date(v * 1000); val = `${d.toLocaleString()} (${v < now ? ago(now - v) + ' ago' : 'in ' + ago(v - now)})`; }
        kv.append(h('dt', null, CLAIMS[k] ? `${CLAIMS[k]} (${k})` : k), h('dd', null, val));
      }
      let st; if (typeof body.exp === 'number') st = body.exp < now ? h('div', { class: 'err' }, `Expired ${ago(now - body.exp)} ago`) : h('div', { class: 'okmsg' }, ic('circle-check'), ` Not expired — valid for another ${ago(body.exp - now)}`);
      if (typeof body.nbf === 'number' && body.nbf > now) st = h('div', { class: 'err' }, `Not valid yet — becomes valid in ${ago(body.nbf - now)}`);
      out.append(st || h('p', { class: 'muted' }, 'This token has no expiry (exp) claim.'), h('p', { class: 'lbl', style: { margin: '12px 0 6px' } }, 'Claims'), kv, h('div', { class: 'two' }, pre(`Header · ${alg || 'no alg'}`, head), pre('Payload', body)));
      AT.track();
    };
    const verify = async () => {
      vres.replaceChildren(); if (!parts) return AT.toast('Paste a token first', 'err'); if (!secret.value.trim()) return AT.toast('Enter the secret or public key', 'err');
      if (!/^(HS|RS|PS|ES)(256|384|512)$/.test(alg)) return vres.append(h('div', { class: 'err' }, `Algorithm “${alg || 'none'}” cannot be verified here.`));
      if (!crypto.subtle) return vres.append(h('div', { class: 'err' }, 'Signature checks need a secure (https) connection.'));
      try { const ok = await verifyJwt(parts, alg, secret.value, isB64.checked); vres.append(ok ? h('div', { class: 'okmsg' }, ic('shield-check'), ` Signature verified (${alg})`) : h('div', { class: 'err' }, 'Invalid signature — the key does not match or the token was modified.')); }
      catch (e) { vres.append(h('div', { class: 'err' }, 'Could not verify: ' + (e.message || e))); }
    };
    inp.addEventListener('input', AT.debounce(run, 150));
    root.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, btn('Sample token', 'sparkles', () => { inp.value = SAMPLE_JWT; secret.value = 'your-256-bit-secret'; run(); }, 'btn btn-s'), btn('Clear', 'x', () => { inp.value = ''; run(); }, 'btn btn-s')), inp, out,
      h('details', { style: { marginTop: '16px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Verify signature'), h('div', { style: { marginTop: '8px' } }, secret, h('div', { class: 'row', style: { marginTop: '8px' } }, h('label', { class: 'check' }, isB64, 'Secret is Base64-encoded'), btn('Verify', 'shield-check', verify, 'btn btn-p')), vres)),
      h('p', { class: 'note', html: ic('lock') + ' Tokens are decoded on your device and never sent anywhere — safe for production tokens.' }));
  });

  // ================================================================ CSV ⇄ JSON
  function detectDelim(s) { const sample = s.split('\n').slice(0, 10).join('\n'); let best = ',', score = -1; for (const d of [',', ';', '\t', '|']) { let n = 0, q = false; for (const c of sample) { if (c === '"') q = !q; else if (!q && c === d) n++; } if (n > score) { score = n; best = d; } } return best; }
  function parseCsv(s, d) {
    const rows = []; let row = [], f = '', q = false, i = 0; s = s.replace(/^\uFEFF/, '');
    while (i < s.length) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"' && f === '') q = true; else if (c === d) { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; } else f += c;
      i++;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.length > 1 || r[0] !== '');
  }
  const typed = v => { if (v === '') return null; if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true'; if (/^null$/i.test(v)) return null; if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v) && v.length < 16) return Number(v); return v; };
  const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o ?? {})) { const key = p ? `${p}.${k}` : k; if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out); else out[key] = Array.isArray(v) ? (v.every(x => typeof x !== 'object') ? v.join('; ') : JSON.stringify(v)) : v; } return out; };
  const csvCell = (v, d) => { const s = v == null ? '' : String(v); return /["\n\r]/.test(s) || s.includes(d) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const preview = rows => h('div', { class: 'tblwrap', style: { marginTop: '12px' } }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ...rows[0].map(c => h('th', null, String(c))))), h('tbody', null, ...rows.slice(1, 101).map(r => h('tr', null, ...rows[0].map((_, i) => h('td', null, r[i] == null ? '' : String(r[i]))))))));
  AT.tool('csv-to-json-converter', root => {
    root.replaceChildren();
    const t = tabs([['c2j', 'CSV → JSON'], ['j2c', 'JSON → CSV']]);
    const cin = ta({ ph: 'Paste CSV (or open a .csv file)', rows: 11 }), cout = ta({ ro: true, rows: 11, label: 'JSON' }), cprev = h('div'), cinfo = h('span', { class: 'muted', style: { fontSize: '13px' } });
    const cf = AT.fields([{ n: 'd', t: 'select', l: 'Delimiter', v: 'auto', o: [['auto', 'Auto-detect'], [',', 'Comma ,'], [';', 'Semicolon ;'], ['\t', 'Tab'], ['|', 'Pipe |']] }, { n: 'head', t: 'check', l: 'First row is the header', v: true },
      { n: 'types', t: 'check', l: 'Convert numbers & true/false', v: true }, { n: 'shape', t: 'seg', l: 'Output', v: 'obj', o: [['obj', 'Array of objects'], ['arr', 'Array of arrays']] }, { n: 'min', t: 'check', l: 'Minify', v: false }], () => c2j());
    const c2j = () => {
      const s = cin.value; cprev.replaceChildren(); cinfo.textContent = ''; if (!s.trim()) { cout.value = ''; return; }
      const o = cf.get(), d = o.d === 'auto' ? detectDelim(s) : o.d, rows = parseCsv(s, d), conv = v => o.types ? typed(v) : v;
      let data;
      if (o.shape === 'arr' || !o.head) data = rows.map(r => r.map(conv));
      else { const hd = rows[0].map((x, i) => x.trim() || `column${i + 1}`); data = rows.slice(1).map(r => Object.fromEntries(hd.map((k, i) => [k, conv(r[i] ?? '')]))); }
      cout.value = JSON.stringify(data, null, o.min ? 0 : 2); cinfo.textContent = `${AT.fmt(rows.length - (o.head ? 1 : 0), 0)} rows · ${rows[0]?.length || 0} columns · delimiter “${d === '\t' ? 'tab' : d}”`;
      if (rows.length) cprev.append(preview(o.head ? rows : [rows[0].map((_, i) => `#${i + 1}`), ...rows])); AT.track();
    };
    cin.addEventListener('input', AT.debounce(c2j, 200));
    const [cb, cfile] = loadFileInto(cin, '.csv,.tsv,.txt,text/csv');
    t.panes.c2j.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, cb, cfile, btn('Sample', 'sparkles', () => { cin.value = 'name,age,city,member\nAda Lovelace,36,London,true\n"Grace Hopper",85,"New York, NY",false\nAlan Turing,41,Wilmslow,true'; c2j(); }, 'btn btn-s')), cf.el,
      h('div', { class: 'two' }, cin, h('div', null, cout, h('div', { class: 'row' }, copyRow(() => cout.value, 'data.json', 'application/json'), cinfo))), cprev);
    const jin = ta({ ph: 'Paste a JSON array of objects', rows: 11 }), jout = ta({ ro: true, rows: 11, label: 'CSV' }), jprev = h('div'), jinfo = h('div');
    const jf = AT.fields([{ n: 'd', t: 'select', l: 'Delimiter', v: ',', o: [[',', 'Comma ,'], [';', 'Semicolon ; (European Excel)'], ['\t', 'Tab'], ['|', 'Pipe |']] }, { n: 'bom', t: 'check', l: 'Excel-friendly (UTF-8 BOM)', v: true }], () => j2c());
    const j2c = () => {
      const s = jin.value; jprev.replaceChildren(); jinfo.replaceChildren(); if (!s.trim()) { jout.value = ''; return; }
      let v; try { v = JSON.parse(s); } catch (e) { jout.value = ''; return jinfo.append(h('div', { class: 'err' }, 'Invalid JSON: ' + e.message)); }
      if (!Array.isArray(v)) { const arr = Object.values(v || {}).find(Array.isArray); v = arr || [v]; }
      const d = jf.get().d, rows = v.map(x => x && typeof x === 'object' && !Array.isArray(x) ? flat(x) : Array.isArray(x) ? Object.fromEntries(x.map((y, i) => [`col${i + 1}`, y])) : { value: x });
      const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
      jout.value = [cols.map(c => csvCell(c, d)).join(d), ...rows.map(r => cols.map(c => csvCell(r[c], d)).join(d))].join('\r\n');
      jinfo.append(h('span', { class: 'muted', style: { fontSize: '13px' } }, `${AT.fmt(rows.length, 0)} rows · ${cols.length} columns`)); if (rows.length) jprev.append(preview([cols, ...rows.map(r => cols.map(c => r[c]))])); AT.track();
    };
    jin.addEventListener('input', AT.debounce(j2c, 200));
    const [jb, jfile] = loadFileInto(jin, '.json,application/json');
    t.panes.j2c.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, jb, jfile), jf.el, h('div', { class: 'two' }, jin, h('div', null, jout, h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy', 'copy', () => AT.copy(jout.value), 'btn btn-p'), btn('Download CSV', 'download', () => { AT.download(new Blob([(jf.get().bom ? '\uFEFF' : '') + jout.value], { type: 'text/csv;charset=utf-8' }), 'data.csv'); AT.track(); }), jinfo))), jprev);
    root.append(t.el, t.panes.c2j, t.panes.j2c);
  });

  // ================================================================ COLOR CONVERTER
  const cctx = (() => { let c; return () => c || (c = document.createElement('canvas').getContext('2d')); })();
  function parseColor(s) {
    s = String(s || '').trim(); if (!s) return null;
    if (/^[0-9a-f]{3,8}$/i.test(s)) s = '#' + s;
    const x = cctx(); x.fillStyle = '#010203'; x.fillStyle = s; const a = x.fillStyle; x.fillStyle = '#030201'; x.fillStyle = s; if (a !== x.fillStyle) return null;
    x.clearRect(0, 0, 1, 1); x.fillStyle = s; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data;
    const m = /rgba?\(([^)]+)\)/.exec(a); if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
    const hx = a.replace('#', ''); return [parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16), d[3] / 255 || 1];
  }
  const HEX = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  function toHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; } return [hh, s * 100, l * 100]; }
  function fromHsl([hh, s, l]) { s /= 100; l /= 100; const k = n => (n + hh / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [f(0) * 255, f(8) * 255, f(4) * 255].map(Math.round); }
  function toHsv([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0; if (d) hh = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; return [hh, mx ? d / mx * 100 : 0, mx * 100]; }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  AT.tool('color-converter', root => {
    root.replaceChildren();
    const txt = h('input', { class: 'inp', value: '#6D28D9', placeholder: 'HEX, rgb(), hsl() or a color name', spellcheck: 'false', 'aria-label': 'Color value', style: { fontFamily: 'var(--mono)', fontSize: '18px' } });
    const pick = h('input', { type: 'color', class: 'inp', value: '#6d28d9', 'aria-label': 'Color picker', style: { width: '64px', height: '48px', padding: '2px' } });
    const sw = h('div', { style: { height: '110px', borderRadius: '14px', border: '1px solid var(--line)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '20px' } });
    const fmts = h('div'), con = h('div'), shades = h('div'), harm = h('div'), err = h('div');
    const vs = h('input', { class: 'inp', value: '#FFFFFF', 'aria-label': 'Compare with color', style: { fontFamily: 'var(--mono)' } });
    const line = (l, v) => h('div', { class: 'copyline', style: { marginBottom: '6px' } }, h('span', { style: { width: '56px', alignSelf: 'center', fontWeight: 700, fontSize: '13px', color: 'var(--muted)' } }, l), h('input', { class: 'inp', readonly: true, value: v, 'aria-label': l }), btn('', 'copy', () => AT.copy(v, v + ' copied'), 'btn btn-s'));
    const swatch = (rgb, label) => { const x = HEX(rgb); return h('button', { class: 'sw', type: 'button', title: `Use ${x}`, onclick: () => { txt.value = x; upd(); } }, h('i', { style: { background: x } }), label || x); };
    const badge = (ok, l) => h('span', { class: 'chip', style: { color: ok ? '#15803d' : '#b91c1c' } }, (ok ? '✓ ' : '✕ ') + l);
    const conRow = (label, a, b) => { const r = contrast(a, b); return h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' } }, h('span', { style: { padding: '8px 12px', borderRadius: '10px', background: HEX(b), color: HEX(a), fontWeight: 700, border: '1px solid var(--line)' } }, 'Aa'), h('b', null, `${r.toFixed(2)}:1`), h('span', { class: 'muted' }, label), badge(r >= 4.5, 'AA'), badge(r >= 7, 'AAA'), badge(r >= 3, 'AA large')); };
    let cur;
    const upd = () => {
      err.replaceChildren(); const c = parseColor(txt.value); if (!c) { err.append(h('div', { class: 'err' }, 'Unrecognized color. Try #ff8800, rgb(255 136 0), hsl(32 100% 50%) or “orange”.')); return; }
      cur = c; const rgb = c.slice(0, 3), [hh, s, l] = toHsl(rgb), [hv, sv, vv] = toHsv(rgb), k = 1 - Math.max(...rgb) / 255, cmyk = k >= 1 ? [0, 0, 0, 100] : rgb.map(v => Math.round((1 - v / 255 - k) / (1 - k) * 100)).concat(Math.round(k * 100));
      const hex = HEX(rgb); pick.value = hex.toLowerCase(); sw.style.background = hex; sw.style.color = lum(rgb) > 0.4 ? '#000' : '#fff'; sw.textContent = hex;
      const a = c[3] ?? 1;
      fmts.replaceChildren(line('HEX', hex), a < 1 ? line('HEX8', hex + Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase()) : '', line('RGB', a < 1 ? `rgba(${rgb.join(', ')}, ${+a.toFixed(2)})` : `rgb(${rgb.join(', ')})`), line('HSL', `hsl(${Math.round(hh)}, ${Math.round(s)}%, ${Math.round(l)}%)`),
        line('HSV', `hsv(${Math.round(hv)}, ${Math.round(sv)}%, ${Math.round(vv)}%)`), line('CMYK', `cmyk(${cmyk.map(x => x + '%').join(', ')})`), line('CSS var', `--color-primary: ${hex};`));
      const other = parseColor(vs.value) || [255, 255, 255];
      con.replaceChildren(conRow('text on white', rgb, [255, 255, 255]), conRow('text on black', rgb, [0, 0, 0]), conRow(`with ${HEX(other)}`, rgb, other.slice(0, 3)));
      const tint = Array.from({ length: 5 }, (_, i) => fromHsl([hh, s, l + (95 - l) * (5 - i) / 5])), shade = Array.from({ length: 5 }, (_, i) => fromHsl([hh, s, l * (4 - i) / 5 + 2]));
      shades.replaceChildren(h('div', { class: 'swatches' }, ...tint.map(c2 => swatch(c2)), swatch(rgb, 'Base'), ...shade.map(c2 => swatch(c2))));
      const rot = d => fromHsl([(hh + d + 360) % 360, s, l]);
      harm.replaceChildren(...[['Complementary', [180]], ['Analogous', [-30, 30]], ['Triadic', [120, 240]], ['Split-complementary', [150, 210]], ['Tetradic', [90, 180, 270]]].map(([n, ds]) => h('div', { style: { marginBottom: '10px' } }, h('div', { class: 'muted', style: { fontSize: '13px', marginBottom: '4px' } }, n), h('div', { class: 'swatches' }, swatch(rgb), ...ds.map(d => swatch(rot(d)))))));
      AT.track();
    };
    txt.addEventListener('input', AT.debounce(upd, 120)); pick.addEventListener('input', () => { txt.value = pick.value.toUpperCase(); upd(); }); vs.addEventListener('input', AT.debounce(upd, 150));
    root.append(h('div', { class: 'copyline' }, pick, txt), err, h('div', { class: 'two', style: { marginTop: '14px' } }, h('div', null, sw, h('div', { style: { marginTop: '12px' } }, fmts)),
      h('div', null, h('p', { class: 'lbl', style: { margin: '0 0 8px' } }, 'WCAG contrast'), con, h('label', { class: 'field' }, h('span', null, 'Compare with'), vs),
        h('p', { class: 'lbl', style: { margin: '16px 0 8px' } }, 'Tints & shades'), shades, h('p', { class: 'lbl', style: { margin: '16px 0 8px' } }, 'Color harmonies'), harm)));
    upd();
  });

  // ================================================================ CRON EXPRESSION GENERATOR
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const CRON_F = [
    { k: 'minute', unit: 'minute', min: 0, max: 59, ex: '0–59' }, { k: 'hour', unit: 'hour', min: 0, max: 23, ex: '0–23' }, { k: 'day of month', unit: 'day', min: 1, max: 31, ex: '1–31' },
    { k: 'month', unit: 'month', min: 1, max: 12, ex: '1–12 or JAN–DEC', names: MONTHS.map(m => m.slice(0, 3).toUpperCase()), base: 1 },
    { k: 'day of week', unit: 'day', min: 0, max: 7, ex: '0–6 or SUN–SAT (7 = Sunday)', names: WDAYS.map(d => d.slice(0, 3).toUpperCase()), base: 0 },
  ];
  const CRON_MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  const cronVal = (t, f) => {
    const i = f.names ? f.names.indexOf(t.toUpperCase()) : -1, n = i >= 0 ? i + f.base : /^\d+$/.test(t) ? +t : NaN;
    if (!(n >= f.min && n <= f.max)) throw new Error(`"${t}" is not a valid ${f.k} (allowed: ${f.ex}).`);
    return n;
  };
  function cronField(src, f) {
    const set = new Set();
    for (const part of src.split(',')) {
      const m = /^(\*|\?|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/.exec(part);
      if (!m) throw new Error(`Cannot read "${part}" in the ${f.k} field.`);
      let lo = f.min, hi = f.max;
      if (m[1] !== '*' && m[1] !== '?') { const [a, b] = m[1].split('-'); lo = cronVal(a, f); hi = b != null ? cronVal(b, f) : m[2] ? f.max : lo; }
      const step = m[2] ? +m[2] : 1;
      if (!step) throw new Error(`A step of 0 is not allowed (${f.k} field).`);
      if (lo > hi) throw new Error(`The range "${part}" goes backwards in the ${f.k} field.`);
      for (let v = lo; v <= hi; v += step) set.add(f.k === 'day of week' && v === 7 ? 0 : v);
    }
    return set;
  }
  function parseCron(expr) {
    let s = String(expr).trim().replace(/\s+/g, ' ');
    if (!s) throw new Error('Enter a cron expression, for example */5 * * * *');
    if (/^@reboot$/i.test(s)) throw new Error('@reboot runs once when the machine starts, so it has no repeating schedule.');
    s = CRON_MACROS[s.toLowerCase()] || s;
    const parts = s.split(' ');
    if (parts.length === 6 || parts.length === 7) throw new Error(`This has ${parts.length} fields. Standard cron uses 5 (minute, hour, day of month, month, day of week). Remove the seconds or year field.`);
    if (parts.length !== 5) throw new Error(`Expected 5 fields (minute hour day-of-month month day-of-week), found ${parts.length}.`);
    return { parts, sets: parts.map((p, i) => cronField(p, CRON_F[i])), domStar: /^[*?]/.test(parts[2]), dowStar: /^[*?]/.test(parts[4]) };
  }
  function cronNext(c, n, utc) {
    const G = utc ? ['getUTCFullYear', 'getUTCMonth', 'getUTCDate', 'getUTCHours', 'getUTCMinutes', 'getUTCDay'] : ['getFullYear', 'getMonth', 'getDate', 'getHours', 'getMinutes', 'getDay'];
    const mk = utc ? (y, mo, d, hh, mm) => new Date(Date.UTC(y, mo, d, hh, mm)) : (y, mo, d, hh, mm) => new Date(y, mo, d, hh, mm);
    let d = new Date(Math.floor(Date.now() / 60000) * 60000 + 60000);
    const out = [], end = d.getTime() + 10 * 366 * 864e5;
    for (let guard = 0; out.length < n && d.getTime() < end && guard < 3e5; guard++) {
      const [y, mo, dd, hh, mm, wd] = G.map(k => d[k]());
      if (!c.sets[3].has(mo + 1)) { d = mk(y, mo + 1, 1, 0, 0); continue; }
      const dm = c.sets[2].has(dd), dw = c.sets[4].has(wd);
      if (!(c.domStar || c.dowStar ? dm && dw : dm || dw)) { d = mk(y, mo, dd + 1, 0, 0); continue; }
      if (!c.sets[1].has(hh)) { d = mk(y, mo, dd, hh + 1, 0); continue; }
      if (c.sets[0].has(mm)) out.push(d);
      d = new Date(d.getTime() + 60000);
    }
    return out;
  }
  const table = (head, rows) => h('div', { class: 'tblwrap', style: { marginTop: '10px' } }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ...head.map(x => h('th', null, x)))), h('tbody', null, ...rows.map(r => h('tr', null, ...r.map(c => h('td', null, String(c))))))));
  const clock = (hh, mm) => `${(hh + 11) % 12 + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
  const andList = a => a.length > 2 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a.join(' and ');
  const isPlain = s => /^\d+(,\d+)*$/.test(s);
  function cronTerms(src, f, lab) {
    return src.split(',').map(part => {
      const [r, st] = part.split('/'), L = t => lab(cronVal(t, f) % (f.k === 'day of week' ? 7 : 100));
      if (r === '*' || r === '?') return st ? `every ${st} ${f.unit}s` : `every ${f.unit}`;
      if (r.includes('-')) { const [a, b] = r.split('-'); return st ? `every ${st} ${f.unit}s from ${L(a)} through ${L(b)}` : `${L(a)} through ${L(b)}`; }
      return st ? `every ${st} ${f.unit}s starting at ${L(r)}` : L(r);
    });
  }
  function describeCron(c) {
    const [mi, ho, dm, mo, dw] = c.parts, sorted = i => [...c.sets[i]].sort((a, b) => a - b), mins = sorted(0), hrs = sorted(1);
    const out = [];
    if (isPlain(mi) && isPlain(ho) && mins.length * hrs.length <= 8) out.push('At ' + andList(hrs.flatMap(hh => mins.map(m => clock(hh, m)))));
    else if (isPlain(mi) && /^\*\/\d+$/.test(ho)) out.push(`Every ${ho.slice(2)} hours, at minute ${andList(mins.map(String))}`);
    else {
      out.push(mi === '*' ? 'Every minute' : /^\*\/\d+$/.test(mi) ? `Every ${mi.slice(2)} minutes` : isPlain(mi) ? `At minute ${andList(mins.map(String))}` : andList(cronTerms(mi, CRON_F[0], String)).replace(/^./, x => x.toUpperCase()));
      if (ho === '*') { if (isPlain(mi)) out[0] += ' past every hour'; }
      else if (/^\d+-\d+$/.test(ho)) out.push(`between ${clock(hrs[0], 0)} and ${clock(hrs[hrs.length - 1], 59)}`);
      else if (/^\*\/\d+$/.test(ho)) out.push(`every ${ho.slice(2)} hours`);
      else if (isPlain(ho)) out.push(hrs.length === 1 ? `between ${clock(hrs[0], 0)} and ${clock(hrs[0], 59)}` : `during the ${andList(hrs.map(x => clock(x, 0)))} hours`);
      else out.push('hours: ' + andList(cronTerms(ho, CRON_F[1], x => clock(x, 0))));
    }
    const domTxt = dm === '*' || dm === '?' ? '' : /^\*\/\d+$/.test(dm) ? `every ${dm.slice(2)} days of the month` : `on day${c.sets[2].size > 1 ? 's' : ''} ${andList(cronTerms(dm, CRON_F[2], String))} of the month`;
    const dowTxt = dw === '*' || dw === '?' ? '' : 'on ' + andList(cronTerms(dw, CRON_F[4], x => WDAYS[x]));
    if (domTxt && dowTxt) out.push(c.domStar || c.dowStar ? `${domTxt}, ${dowTxt}` : `${domTxt} or ${dowTxt}`); else if (domTxt || dowTxt) out.push(domTxt || dowTxt);
    if (mo !== '*' && mo !== '?') out.push('in ' + andList(cronTerms(mo, CRON_F[3], x => MONTHS[x - 1])));
    return out.join(', ') + '.';
  }
  AT.tool('cron-expression-generator', root => {
    root.replaceChildren();
    const PRESETS = [['*/5 * * * *', 'Every 5 minutes'], ['*/15 * * * *', 'Every 15 minutes'], ['0 * * * *', 'Every hour'], ['0 0 * * *', 'Every day at midnight'], ['0 9 * * 1-5', 'Weekdays at 9 AM'],
      ['30 18 * * 5', 'Fridays at 6:30 PM'], ['0 8 * * 1', 'Mondays at 8 AM'], ['0 0 1 * *', 'First of every month'], ['0 3 * * 0', 'Sundays at 3 AM'], ['0 0 1 1 *', 'Once a year (Jan 1)']];
    const expr = h('input', { class: 'inp', value: AT.store.get('cron', '0 9 * * 1-5'), spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Cron expression', style: { fontFamily: 'var(--mono)', fontSize: '22px', fontWeight: '700', textAlign: 'center', letterSpacing: '1px', padding: '14px' } });
    const parts = CRON_F.map(f => h('input', { class: 'inp', spellcheck: 'false', autocomplete: 'off', 'aria-label': f.k, style: { fontFamily: 'var(--mono)', textAlign: 'center' } }));
    const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: '8px', marginTop: '10px' } },
      ...CRON_F.map((f, i) => h('label', { class: 'field' }, h('span', null, f.k[0].toUpperCase() + f.k.slice(1)), parts[i], h('small', { class: 'muted' }, f.ex))));
    const tz = AT.fields([{ n: 'tz', t: 'seg', l: 'Show next runs in', v: 'local', o: [['local', 'My time zone'], ['utc', 'UTC (server time)']] }, { n: 'n', t: 'select', l: 'How many', v: '5', o: [['5', 'Next 5'], ['10', 'Next 10'], ['25', 'Next 25']] }], () => run());
    const desc = h('div', { class: 'okmsg', 'aria-live': 'polite', style: { fontSize: '17px', fontWeight: '600', marginTop: '14px' } }), list = h('div'), breakdown = h('div');
    const presetRow = h('div', { class: 'row', style: { marginTop: '12px', gap: '6px' } }, ...PRESETS.map(([e, l]) => h('button', { type: 'button', class: 'btn btn-s', title: e, onclick: () => { expr.value = e; syncParts(); run(); } }, l)));
    const syncParts = () => { const p = expr.value.trim().split(/\s+/); if (p.length === 5) parts.forEach((x, i) => { x.value = p[i]; }); };
    parts.forEach(x => x.addEventListener('input', () => { expr.value = parts.map(y => y.value.trim() || '*').join(' '); run(); }));
    expr.addEventListener('input', () => { syncParts(); run(); });
    let tracked = false;
    const run = AT.debounce(() => {
      const o = tz.get();
      try {
        const c = parseCron(expr.value), utc = o.tz === 'utc', runs = cronNext(c, +o.n, utc);
        desc.className = 'okmsg'; desc.textContent = describeCron(c); AT.store.set('cron', expr.value.trim());
        const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: utc ? 'UTC' : undefined, timeZoneName: 'short' });
        list.replaceChildren(h('p', { class: 'lbl', style: { margin: '18px 0 0' } }, 'Next scheduled runs'),
          runs.length ? table(['#', 'Date & time'], runs.map((d, i) => [i + 1, fmt.format(d)])) : h('p', { class: 'note' }, 'This schedule never runs (for example, February 30 does not exist).'));
        breakdown.replaceChildren(h('p', { class: 'lbl', style: { margin: '18px 0 0' } }, 'Field by field'),
          table(['Field', 'Value', 'Runs at'], CRON_F.map((f, i) => { const v = [...c.sets[i]].sort((a, b) => a - b), all = v.length === (f.k === 'day of week' ? 7 : f.max - f.min + 1); return [f.k, c.parts[i], all ? 'every ' + f.unit : v.map(x => f.k === 'month' ? MONTHS[x - 1].slice(0, 3) : f.k === 'day of week' ? WDAYS[x].slice(0, 3) : x).join(', ')]; })));
        if (!tracked && expr.value.trim() !== '0 9 * * 1-5') { tracked = true; AT.track(); }
      } catch (e) { desc.className = 'err'; desc.textContent = e.message; list.replaceChildren(); breakdown.replaceChildren(); }
    }, 80);
    root.append(expr, grid, presetRow, desc, h('div', { class: 'row', style: { marginTop: '10px' } },
      btn('Copy expression', 'copy', () => AT.copy(expr.value.trim()), 'btn btn-p'), btn('Copy crontab line', 'clipboard', () => AT.copy(`${expr.value.trim()} /path/to/command`), 'btn')),
    h('div', { style: { marginTop: '16px' } }, tz.el), h('div', { class: 'two' }, list, breakdown));
    syncParts(); run();
  });

  // ================================================================ MARKDOWN PREVIEWER
  const MD_SAMPLE = `# Project title

A short description with **bold**, *italic*, ~~strikethrough~~ and \`inline code\`.

## Features

- Live preview as you type
- GitHub-flavored tables, task lists and code blocks
- [x] Works offline
- [ ] Your next idea

## Code

\`\`\`js
function greet(name) {
  return \`Hello, \${name}!\`;
}
\`\`\`

## Table

| Tool | Price | Runs in |
|------|------:|---------|
| Markdown Previewer | Free | Your browser |
| Word Counter | Free | Your browser |

> Tip: paste a README.md here to check how it will look on GitHub.

[Visit AlienWeb](https://alienweb.in)
`;
  AT.tool('markdown-previewer', async root => {
    root.replaceChildren();
    const src = ta({ rows: 22, ph: 'Write or paste Markdown here…', label: 'Markdown input', min: 420 }); src.value = AT.store.get('md', MD_SAMPLE);
    const prev = h('div', { class: 'mdprev', 'aria-live': 'off' }), code = ta({ rows: 22, ro: true, label: 'HTML output', min: 420 });
    const t = tabs([['p', 'Preview'], ['h', 'HTML']]); t.panes.p.append(prev); t.panes.h.append(code);
    let upd = () => {};
    const opts = AT.fields([{ n: 'br', t: 'check', l: 'Treat single line breaks as <br>', v: false }, { n: 'gfm', t: 'check', l: 'GitHub-flavored Markdown (tables, task lists)', v: true }], () => upd());
    const stats = h('span', { class: 'muted grow', style: { textAlign: 'right', fontSize: '13px' } });
    const [openBtn, openInp] = loadFileInto(src, '.md,.markdown,.txt,text/markdown,text/plain');
    const page = html => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${AT.esc((src.value.match(/^#\s+(.+)$/m) || [, 'Document'])[1].trim())}</title>\n<style>body{font:16px/1.65 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#1f2328}pre{background:#f6f8fa;padding:14px;border-radius:8px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}:not(pre)>code{background:#f0f1f3;padding:.15em .35em;border-radius:5px}table{border-collapse:collapse}th,td{border:1px solid #d0d7de;padding:6px 12px}blockquote{margin:0;padding:0 1em;color:#59636e;border-left:.25em solid #d0d7de}img{max-width:100%}h1,h2{border-bottom:1px solid #d8dee4;padding-bottom:.3em}</style>\n</head>\n<body>\n${html}\n</body>\n</html>\n`;
    root.append(opts.el, h('div', { class: 'row', style: { margin: '4px 0 8px' } },
      btn('Sample', 'sparkles', () => { src.value = MD_SAMPLE; upd(); }, 'btn btn-s'), openBtn, openInp, btn('Clear', 'x', () => { src.value = ''; upd(); src.focus(); }, 'btn btn-s'), stats),
    h('div', { class: 'two' }, src, h('div', null, t.el, t.panes.p, t.panes.h)),
    h('div', { class: 'row', style: { marginTop: '10px' } }, btn('Copy HTML', 'copy', () => { AT.copy(code.value); AT.track(); }, 'btn btn-p'),
      btn('Download .html', 'download', () => { AT.download(new Blob([page(code.value)], { type: 'text/html;charset=utf-8' }), 'document.html'); AT.track(); }, 'btn'),
      btn('Download .md', 'download', () => AT.download(new Blob([src.value], { type: 'text/markdown;charset=utf-8' }), 'document.md'), 'btn')));
    prev.textContent = 'Loading Markdown engine…';
    await AT.load('marked', 'purify');
    upd = AT.debounce(() => {
      const o = opts.get(), v = src.value;
      const html = window.DOMPurify.sanitize(window.marked.parse(v, { gfm: o.gfm, breaks: o.br, async: false }));
      prev.innerHTML = html || '<p class="muted">Nothing to preview yet.</p>';
      prev.querySelectorAll('a[href^="http"]').forEach(a => { a.target = '_blank'; a.rel = 'noopener nofollow'; });
      code.value = html; AT.store.set('md', v);
      const w = (v.match(/[\p{L}\p{N}]+/gu) || []).length; stats.textContent = v ? `${AT.fmt(w, 0)} words · ${AT.fmt(v.length, 0)} chars · ~${Math.max(1, Math.round(w / 230))} min read` : '';
    }, 90);
    src.addEventListener('input', upd);
    upd();
  });
})();
