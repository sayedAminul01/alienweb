/* Change text that is already in a PDF: finds the lines on a page and rewrites the text operators in the page content (nothing is covered up).
   pdf.js tells what each shown character means and how wide it is; the content stream is parsed here to know where to write. */
(() => {
  const N = s => PDFLib.PDFName.of(s);
  const WS = new Set([0, 9, 10, 12, 13, 32]), DELIM = new Set([...'()<>[]{}/%'].map(c => c.charCodeAt(0)));
  const num = x => { const s = (Math.abs(x) < 1e-5 ? 0 : x).toFixed(4); return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const toBin = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const toU8 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const hexOf = s => { let o = ''; for (let i = 0; i < s.length; i++) o += (s.charCodeAt(i) + 256).toString(16).slice(1); return `<${o}>`; };

  // Scripts whose letters join or change shape: a word must be drawn as a whole.
  const COMPLEX = /[\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1780-\u17FF\u200C\u200D]/, RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
  const clean = s => s.replace(/[\u00A0\u2000-\u200A\u202F]/g, ' ').replace(/[\u00AD\u2010\u2011]/g, '-').replace(/[\uFB00-\uFB06]/g, c => c.normalize('NFKC')).replace(/[\u0000-\u001F\u200B\uFEFF]/g, '');
  const unreadable = s => /[\uE000-\uF8FF\uFFFD]/.test(s);

  // ------------------------------------------------------------------ reading a content stream
  /** Calls op(name, args, start, end) for every operator. Strings are {s}, names {n}, arrays plain arrays, dictionaries {dict, from, to}. */
  function scan(src, op) {
    const L = src.length; let i = 0, args = [], first = -1;
    const cc = k => src.charCodeAt(k);
    const skip = () => { while (i < L) { const c = cc(i); if (WS.has(c)) i++; else if (c === 37) { while (i < L && cc(i) !== 10 && cc(i) !== 13) i++; } else break; } };
    const word = () => { const a = i; while (i < L && !WS.has(cc(i)) && !DELIM.has(cc(i))) i++; return src.slice(a, i); };
    function str() {
      let d = 1, o = ''; i++;
      while (i < L) {
        const ch = src[i++];
        if (ch === '\\') {
          const e = src[i++];
          if (e >= '0' && e <= '7') { let v = e; while (v.length < 3 && src[i] >= '0' && src[i] <= '7') v += src[i++]; o += String.fromCharCode(parseInt(v, 8) & 255); }
          else if (e === '\r') { if (src[i] === '\n') i++; } else if (e === '\n') { /* line continuation */ }
          else o += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e] || e || '';
        } else if (ch === '(') { d++; o += ch; } else if (ch === ')') { if (!--d) break; o += ch; }
        else if (ch === '\r') { if (src[i] === '\n') i++; o += '\n'; } else o += ch;
      }
      return { s: o };
    }
    function hex() { const e = src.indexOf('>', i), q = src.slice(i + 1, e < 0 ? L : e).replace(/[^0-9a-f]/gi, ''); i = e < 0 ? L : e + 1; let o = ''; for (let k = 0; k < q.length; k += 2) o += String.fromCharCode(parseInt((q.slice(k, k + 2) + '0').slice(0, 2), 16)); return { s: o }; }
    function value() {                                                     // undefined = an operator word or a stray delimiter follows
      const c = src[i];
      if (c === '(') return str();
      if (c === '<') {
        if (src[i + 1] !== '<') return hex();
        const from = i, dict = {}; i += 2;
        for (;;) { skip(); if (i >= L) break; if (src[i] === '>') { i += 2; break; } if (src[i] !== '/') { i++; continue; } i++; const k = word(); skip(); const a = i, v = value(); if (v === undefined) { const w = word(); if (!w) i++; } dict[k] = { v, a, b: i }; }
        return { dict, from, to: i };
      }
      if (c === '[') { const o = []; i++; for (;;) { skip(); if (i >= L) break; if (src[i] === ']') { i++; break; } const v = value(); if (v !== undefined) o.push(v); else if (!word()) i++; } return o; }
      if (c === '/') { i++; return { n: word().replace(/#([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))) }; }
      if (/[-+.\d]/.test(c)) { const a = i, w = word(), v = parseFloat(w); if (!Number.isNaN(v)) return v; if (/^[-+.]/.test(w)) return 0; i = a; }
      return undefined;
    }
    while (i < L) {
      skip(); if (i >= L) break;
      if (first < 0) first = i;
      const v = value(); if (v !== undefined) { args.push(v); continue; }
      const w = word(); if (!w) { i++; continue; }
      if (w === 'true' || w === 'false' || w === 'null') { args.push(null); continue; }
      if (w === 'BI') {                                                    // inline picture: find EI that is followed by normal operators
        const re = /\sEI(?=[\s]|$)/g; re.lastIndex = Math.max(i, src.indexOf('ID', i)); let m;
        while ((m = re.exec(src))) { const tail = src.slice(m.index + 3, m.index + 23); if (!/[^\t\n\f\r -~]/.test(tail)) break; }
        i = m ? m.index + 3 : L;
      } else op(w, args, first, i);
      args = []; first = -1;
    }
  }

  const streamText = st => { const d = st instanceof PDFLib.PDFRawStream ? PDFLib.decodePDFRawStream(st).decode() : st.getUnencodedContents ? st.getUnencodedContents() : st.getContents(); return toBin(d); };
  function pageText(page) {
    const c = page.node.Contents(); if (!c) return '';
    if (!(c instanceof PDFLib.PDFArray)) return streamText(c);
    const o = []; for (let i = 0; i < c.size(); i++) { const s = c.lookup(i); if (s) o.push(streamText(s)); } return o.join('\n');
  }

  /** Every text operator on the page, including those inside form XObjects, in drawing order. */
  function readOps(page) {
    const ctx = page.doc.context, ops = [];
    function walk(box, ctm, depth) {
      const res = box.res, sub = (k, n) => { const d = res && res.lookup(N(k)); return d instanceof PDFLib.PDFDict ? d : null; };
      let g = { ctm, font: null, fn: null, size: 0, tc: 0, tw: 0, th: 1, tl: 0, ts: 0, tr: 0 }, tm = [1, 0, 0, 1, 0, 0], tlm = tm; const stack = [], marks = [];
      const next = (x, y) => { tlm = mul([1, 0, 0, 1, x, y], tlm); tm = tlm; };
      const show = (parts, a, b, name, args) => {
        const o = { box, a, b, name, args, parts, g: { ...g }, tm, i: ops.length, span: marks.filter(m => m && m.actual != null).pop() || null };
        ops.push(o); o.move = tx => { tm = mul([1, 0, 0, 1, tx, 0], o.tm); }; o.move(0);
        if (box.advance) o.move(box.advance(o));
      };
      scan(box.src, (w, p, a, b) => {
        switch (w) {
          case 'q': stack.push(g); g = { ...g }; break;
          case 'Q': if (stack.length) g = stack.pop(); break;
          case 'cm': if (p.length >= 6) g.ctm = mul(p.slice(-6), g.ctm); break;
          case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tc': g.tc = +p[0] || 0; break; case 'Tw': g.tw = +p[0] || 0; break; case 'Tz': g.th = (+p[0] || 100) / 100; break;
          case 'TL': g.tl = +p[0] || 0; break; case 'Ts': g.ts = +p[0] || 0; break; case 'Tr': g.tr = +p[0] || 0; break;
          case 'Tf': if (p[0] && p[0].n != null) { const f = sub('Font'); g.fn = p[0].n; g.font = f && f.lookup(N(g.fn)); g.size = +p[1] || 0; } break;
          case 'Td': next(+p[0] || 0, +p[1] || 0); break; case 'TD': g.tl = -(+p[1] || 0); next(+p[0] || 0, +p[1] || 0); break;
          case 'Tm': if (p.length >= 6) tm = tlm = p.slice(-6); break; case 'T*': next(0, -g.tl); break;
          case 'Tj': show([p[0]], a, b, w, p); break; case 'TJ': show(Array.isArray(p[0]) ? p[0] : [], a, b, w, p); break;
          case "'": next(0, -g.tl); show([p[0]], a, b, w, p); break;
          case '"': g.tw = +p[0] || 0; g.tc = +p[1] || 0; next(0, -g.tl); show([p[2]], a, b, w, p); break;
          case 'BMC': marks.push(null); break; case 'EMC': marks.pop(); break;
          case 'BDC': {
            let m = null; const d = p[1];
            if (d && d.dict && d.dict.ActualText && d.dict.ActualText.v && d.dict.ActualText.v.s != null) m = { box, actual: utf(d.dict.ActualText.v.s), a: d.dict.ActualText.a, b: d.dict.ActualText.b, put: '()' };
            else if (d && d.n != null) { const pr = sub('Properties'), q = pr && pr.lookup(N(d.n)), t = q instanceof PDFLib.PDFDict && q.lookup(N('ActualText')); if (t && t.decodeText) { const k = box.src.lastIndexOf('/', b - 3); m = { box, actual: t.decodeText(), a: k, b: b - 3, put: '<<>>' }; } }
            marks.push(m); break;
          }
          case 'Do': {
            const xo = sub('XObject'), nm = p[0] && p[0].n, f = nm != null && xo && xo.lookup(N(nm));
            if (!(f instanceof PDFLib.PDFStream) || f.dict.lookup(N('Subtype')) !== N('Form') || depth > 8) break;
            const mx = f.dict.lookup(N('Matrix')), r = f.dict.lookup(N('Resources'));
            walk({ src: streamText(f), res: r instanceof PDFLib.PDFDict ? r : res, stream: f, up: box, a, b, edits: [], advance: box.advance }, mx instanceof PDFLib.PDFArray ? mul(mx.asArray().map(v => ctx.lookup(v).asNumber()), g.ctm) : g.ctm, depth + 1);
          }
        }
      });
    }
    return adv => { walk({ src: pageText(page), res: page.node.Resources(), page, edits: [], advance: adv }, [1, 0, 0, 1, 0, 0], 0); return ops; };
  }
  function utf(s) {
    if (s.startsWith('\xFE\xFF')) { let o = ''; for (let i = 2; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return o; }
    return s;
  }

  // ------------------------------------------------------------------ what pdf.js knows about the characters
  /** One entry per text operator: {font, glyphs}. */
  async function shows(jsPage) {
    const lib = await AT.pdfjs(), O = lib.OPS, l = await jsPage.getOperatorList({ annotationMode: lib.AnnotationMode.DISABLE });
    const out = [], stack = [], fonts = {}; let f = null;
    for (let i = 0; i < l.fnArray.length; i++) {
      const fn = l.fnArray[i], a = l.argsArray[i];
      if (fn === O.save || fn === O.paintFormXObjectBegin) stack.push(f);
      else if (fn === O.restore || fn === O.paintFormXObjectEnd) { if (stack.length) f = stack.pop(); }
      else if (fn === O.setFont) f = a[0];
      else if (fn === O.showText) { out.push({ font: f, glyphs: a[0].filter(x => x && typeof x === 'object') }); if (f && !(f in fonts)) fonts[f] = null; }
    }
    await Promise.all(Object.keys(fonts).map(k => new Promise(r => { const t = setTimeout(r, 3000); try { jsPage.commonObjs.get(k, o => { clearTimeout(t); const m = o.fontMatrix || [0.001]; fonts[k] = { id: k, name: o.name || '', bold: !!(o.bold || o.black), italic: !!o.italic, serif: !!o.isSerifFont, mono: !!o.isMonospace, vertical: !!o.vertical, type3: !!o.isType3Font, k: o.isType3Font ? m[0] * 1000 : 1 }; r(); }); } catch { r(); } })));
    return out.map(s => ({ font: fonts[s.font], glyphs: s.glyphs }));
  }

  // ------------------------------------------------------------------ lines
  const advance = (g, w, code) => (w / 1000 * g.size + g.tc + (code === ' ' ? g.tw : 0)) * g.th;
  const bytesIn = o => o.parts.reduce((n, p) => n + (p && p.s != null ? p.s.length : 0), 0);

  /** @returns {{lines:Array, ops:Array, status:string}} status: ok | none | scan | odd */
  function analyze(page, list) {
    let k = 0, bad = false;
    const width = o => {                                                   // pair the operator with its pdf.js entry, then lay its characters out
      const n = bytesIn(o); let s = null;
      for (let j = k; j < Math.min(list.length, k + 400); j++) { const q = list[j].glyphs.length; if (q === n || (q * 2 === n && n)) { s = list[j]; k = j + 1; break; } }
      if (!s) { bad = true; return 0; }
      o.font = s.font; const g = o.g, F = s.font, per = n && s.glyphs.length * 2 === n ? 2 : 1; let x = 0, c = 0; o.per = per; o.gl = [];
      for (const p of o.parts) {
        if (typeof p === 'number') x -= p / 1000 * g.size * g.th;
        else if (p && p.s != null) for (let q = 0; q < p.s.length; q += per) { const gl = s.glyphs[c++], code = p.s.slice(q, q + per), w = (gl.width || 0) * (F ? F.k : 1); const ad = advance(g, w, code); o.gl.push({ code, w, x0: x, x1: x + ad, t: clean(gl.unicode || '') }); x += ad; }
      }
      o.len = x; return x;
    };
    const ops = readOps(page)(width);
    if (bad) return { lines: [], ops, status: ops.length ? 'odd' : 'none' };
    let hidden = 0; const segs = [], seen = [];
    for (const o of ops) {
      if (!o.gl.length) continue;
      const g = o.g; if (g.tr === 3 || g.tr === 7) { hidden++; continue; }
      if (!o.font || o.font.vertical || !g.size || !g.th) continue;
      const m = mul(o.tm, g.ctm), sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]); if (!sx || !sy) continue;
      const sg = Math.sign(g.size * g.th), u = [m[0] / sx * sg, m[1] / sx * sg], up = [m[2] / sy * Math.sign(g.size), m[3] / sy * Math.sign(g.size)], p0 = at(m, 0, g.ts);
      let em = Math.abs(g.size) * sy; if (o.font.type3) { em *= o.font.k; const w = o.gl.map(q => q.w).filter(Boolean).sort((a, b) => a - b), e2 = (w[w.length >> 1] || 500) / 1000 * Math.abs(g.size) * sy * 2; if (em > e2 * 2.5 || em < e2 / 2.5) em = e2; }
      Object.assign(o, { u, up, em, fs: g.size * em / (Math.abs(g.size) * sy), sx, sg, s0: p0[0] * u[0] + p0[1] * u[1], base: -p0[0] * u[1] + p0[1] * u[0], ang: Math.round(Math.atan2(u[1], u[0]) * 180 / Math.PI) });
      o.gl.forEach(q => { q.o = o; q.s0 = o.s0 + q.x0 * sx * sg; q.s1 = o.s0 + q.x1 * sx * sg; });
      const codes = o.gl.map(q => q.code).join('');                        // some programs print a line twice, slightly shifted, to make it bold
      const tw = codes.trim() && seen.slice(-60).find(q => q.codes === codes && q.o.ang === o.ang && Math.abs(q.o.s0 - o.s0) < em * 0.15 && Math.abs(q.o.base - o.base) < em * 0.15 && q.o.gl.every((z, i) => Math.abs(z.s0 - o.gl[i].s0) < em * 0.2));
      if (tw) { (tw.o.twins = tw.o.twins || []).push(o); continue; }
      seen.push({ codes, o });
      let cur = null;
      for (const q of o.gl) { const gap = cur ? q.s0 - cur.s1 : 0; if (!cur || gap > em * 1.1 || gap < -em * 0.8) { cur = { gl: [], s0: q.s0, s1: q.s1, o, base: o.base, em }; segs.push(cur); } cur.gl.push(q); cur.s1 = Math.max(cur.s1, q.s1); }
    }
    const lines = [], buckets = new Map();
    for (const s of segs) { const key = s.o.ang; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(s); }
    for (const b of buckets.values()) {
      b.sort((x, y) => x.s0 - y.s0); const open = new Map(), cell = v => Math.round(v / 4);
      for (const s of b) {
        let best = null; for (let c = cell(s.base) - 1; c <= cell(s.base) + 1; c++) for (const l of open.get(c) || []) { const gap = s.s0 - l.s1, e = Math.max(l.em, s.em); if (Math.abs(l.base - s.base) < Math.min(l.em, s.em) * 0.2 && gap < e * 1.1 && gap > -e * 0.5 && s.em < l.em * 2 && l.em < s.em * 2 && (!best || Math.abs(gap) < Math.abs(s.s0 - best.s1))) best = l; }
        if (best) { best.segs.push(s); best.s1 = Math.max(best.s1, s.s1); } else { const l = { segs: [s], s0: s.s0, s1: s.s1, base: s.base, em: s.em }; const c = cell(s.base); if (!open.has(c)) open.set(c, []); open.get(c).push(l); lines.push(l); }
      }
    }
    const out = [];
    for (const l of lines) {
      units(l); l.text = l.units.map(q => q.t).join('');
      if (!l.text.trim()) continue;
      const ink = l.units.filter(q => q.t.trim()); l.i0 = ink[0].s0; l.i1 = ink[ink.length - 1].s1; l.o = ink[0].gl[0].o; l.id = `${l.o.i}:${l.o.gl.indexOf(ink[0].gl[0])}`;
      l.rtl = RTL.test(l.text); l.garbled = [...l.text].filter(unreadable).length > l.text.length * 0.2; out.push(l);
    }
    for (const l of out) l.align = alignOf(l, out);
    return { lines: out, ops, status: out.length ? 'ok' : hidden ? 'scan' : 'none' };
  }

  /** Split a line into units: one per character, or one per word where letters join (Hindi, Tamil, …). A gap without a space character becomes a space. */
  function units(l) {
    const raw = []; let prev = null;
    for (const g of l.segs.flatMap(s => s.gl)) {
      if (prev && g.s0 - prev.s1 > g.o.em * 0.17 && prev.t !== ' ' && g.t !== ' ') raw.push({ t: ' ', gl: [], s0: prev.s1, s1: g.s0 });
      const sp = g.o.span, last = raw[raw.length - 1];
      if (sp && last && last.span === sp) { last.gl.push(g); last.s1 = Math.max(last.s1, g.s1); } else raw.push({ t: g.t, gl: [g], s0: g.s0, s1: g.s1, span: sp });
      prev = g;
    }
    for (const q of raw) if (q.span) q.t = clean(q.span.actual) || q.gl.map(g => g.t).join('');
    const o = []; let i = 0;
    while (i < raw.length) {
      let j = i; while (j < raw.length && raw[j].t !== ' ') j++;
      const w = raw.slice(i, j);
      if (w.some(q => COMPLEX.test(q.t))) o.push({ t: order(w.map(q => q.t)), gl: w.flatMap(q => q.gl), s0: w[0].s0, s1: Math.max(...w.map(q => q.s1)), spans: w.map(q => q.span).filter(Boolean), cx: true });
      else for (const q of w) o.push({ ...q, spans: q.span ? [q.span] : [] });
      if (j < raw.length) o.push({ ...raw[j], spans: [] }); i = j + 1;
    }
    l.units = o;
  }
  /** Fonts draw the Hindi sign "ि" before its letter; in text it comes after. */
  function order(t) {
    for (let i = 0; i < t.length - 1; i++) if (t[i] === '\u093F') { let j = i + 1; while (j < t.length - 1 && t[j].endsWith('\u094D')) j++; if (/^[\u0915-\u0939\u0958-\u095F]/.test(t[i + 1])) { t.splice(j + 1, 0, t[i]); t.splice(i, 1); i = j; } }
    return t.join('');
  }
  /** Which edge should stay in place? Compare with the other lines on the page. */
  function alignOf(l, all) {
    let a = 0, b = 0, c = 0; const near = (x, y) => Math.abs(x - y) < 0.8;
    for (const q of all) { if (q === l || q.o.ang !== l.o.ang || Math.abs(q.base - l.base) < 1) continue; if (near(q.i0, l.i0)) a++; if (near(q.i1, l.i1)) b++; if (near(q.i0 + q.i1, l.i0 + l.i1)) c++; }
    return b > a ? 'right' : c && !a && !b ? 'center' : 'left';
  }

  // ------------------------------------------------------------------ which characters can the PDF's own font write?
  const seenChars = new Map();                                             // pdf.js font → Map(character → {code, w})
  function learn(ops) {
    for (const o of ops) { if (!o.font || !o.gl) continue; let m = seenChars.get(o.font); if (!m) { const k = [...seenChars.keys()].find(f => f.id === o.font.id); m = k ? seenChars.get(k) : new Map(); seenChars.set(o.font, m); } for (const g of o.gl) if ([...g.t].length === 1 && !m.has(g.t) && (g.w || g.t !== ' ') && !unreadable(g.t)) m.set(g.t, { code: g.code, w: g.w }); }
  }
  function listed(o) {                                                     // characters the font lists itself, seen on a page or not
    if (o.g.chars) return o.g.chars;
    const m = new Map(), f = o.g.font; o.g.chars = m; if (!(f instanceof PDFLib.PDFDict) || o.font.type3) return m;
    try {
      const nm = k => { const v = f.lookup(N(k)); return v instanceof PDFLib.PDFName ? v.decodeText() : ''; }, base = nm('BaseFont');
      if (nm('Subtype') === 'Type0') {
        if (o.per !== 2 || !/^Identity-H$/.test(nm('Encoding'))) return m;
        const tu = f.lookup(N('ToUnicode')), df = f.lookup(N('DescendantFonts')).lookup(0), W = df.lookup(N('W')), w = new Map(); if (!tu || !(W instanceof PDFLib.PDFArray)) return m;
        const v = i => W.lookup(i), nn = x => x.asNumber();
        for (let i = 0; i < W.size();) { const a = nn(v(i)), b = v(i + 1); if (b instanceof PDFLib.PDFArray) { b.asArray().forEach((_, j) => w.set(a + j, nn(b.lookup(j)))); i += 2; } else { const e = nn(b), x = nn(v(i + 2)); if (e - a < 300) for (let c = a; c <= e; c++) w.set(c, x); i += 3; } }
        const put = (c, u) => { const t = clean(u); if ([...t].length === 1 && w.has(c) && !m.has(t)) m.set(t, { code: String.fromCharCode(c >> 8, c & 255), w: w.get(c) }); };
        const src = streamText(tu), H = s => parseInt(s, 16), U = s => { let r = ''; for (let i = 0; i + 3 < s.length; i += 4) r += String.fromCharCode(H(s.slice(i, i + 4))); return r; };
        for (const b of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const x of b[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) put(H(x[1]), U(x[2]));
        for (const b of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const x of b[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
          const a = H(x[1]), e = H(x[2]); if (e - a > 64) continue;
          if (x[3]) { const u = U(x[3]); for (let c = a; c <= e; c++) put(c, u.slice(0, -1) + String.fromCharCode(u.charCodeAt(u.length - 1) + c - a)); } else [...x[4].matchAll(/<([0-9a-f]+)>/gi)].forEach((q, j) => put(a + j, U(q[1])));
        }
      } else if (!/^[A-Z]{6}\+/.test(base)) {                              // a complete font with a normal Western encoding
        const e = f.lookup(N('Encoding')), enc = e instanceof PDFLib.PDFName ? e.decodeText() : '', W = f.lookup(N('Widths')), fc = f.lookup(N('FirstChar'));
        if (enc !== 'WinAnsiEncoding' || !(W instanceof PDFLib.PDFArray)) return m;
        const dec = new TextDecoder('windows-1252'); for (let j = 0; j < W.size(); j++) { const c = fc.asNumber() + j, x = W.lookup(j).asNumber(), t = clean(dec.decode(new Uint8Array([c]))); if (c > 31 && x > 0 && t && !m.has(t)) m.set(t, { code: String.fromCharCode(c), w: x }); }
      }
    } catch (e) { console.warn('font list skipped', e); }
    return m;
  }
  const own = (o, ch) => (seenChars.get(o.font) || new Map()).get(ch) || listed(o).get(ch) || (ch === '’' && own(o, "'")) || null;

  // ------------------------------------------------------------------ writing
  /** Compare word by word, so words that did not change keep their exact place in the font and style they had. */
  function hunks(U, text) {
    const A = []; U.forEach((q, i) => { const p = A[A.length - 1]; if (q.t !== ' ' && p && p.t !== ' ') { p.t += q.t; p.hi = i + 1; } else A.push({ t: q.t, lo: i, hi: i + 1 }); });
    const B = text.split(/( )/).filter(Boolean), n = A.length, m = B.length; if (n * m > 1e6) return [{ lo: 0, hi: U.length, text }];
    const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) D[i][j] = Math.max(D[i + 1][j], D[i][j + 1], A[i].t === B[j] ? D[i + 1][j + 1] + (B[j] === ' ' ? 0.5 : 1 + B[j].length) : 0);
    const out = []; let i = 0, j = 0, cur = null;
    while (i < n || j < m) {
      if (i < n && j < m && A[i].t === B[j] && D[i][j] === D[i + 1][j + 1] + (B[j] === ' ' ? 0.5 : 1 + B[j].length)) { cur = null; i++; j++; continue; }
      if (!cur) out.push(cur = { lo: i < n ? A[i].lo : U.length, hi: i < n ? A[i].lo : U.length, text: '' });
      if (j >= m || (i < n && D[i + 1][j] >= D[i][j + 1])) cur.hi = A[i++].hi; else cur.text += B[j++];
    }
    return out;
  }
  const look = f => { const n = f.name, bold = f.bold || /bold|black|heavy|semibold|demi/i.test(n), it = f.italic || /ital|obli/i.test(n), mono = f.mono || /cour|mono|consol/i.test(n), serif = !mono && !/sans|arial|helvet/i.test(n) && (f.serif || /times|serif|roman|georgia|garamond|cambria|palat|book|minion|CMR|CMB|CMTI/i.test(n)); return { bold, it, mono, serif }; };
  const cssFamily = f => { const s = look(f); return s.mono ? '"Courier New", Courier, monospace' : s.serif ? '"Times New Roman", Times, "Noto Serif", "Nirmala UI", serif' : 'Helvetica, Arial, "Noto Sans", "Nirmala UI", sans-serif'; };
  function standard(f) { const s = look(f), F = PDFLib.StandardFonts, k = (s.bold ? 'Bold' : '') + (s.it ? (s.serif ? 'Italic' : 'Oblique') : ''); return s.serif ? F['TimesRoman' + k] : F[(s.mono ? 'Courier' : 'Helvetica') + k]; }
  async function wordPng(doc, text, o, color) {
    const s = look(o.font), k = Math.max(4, Math.min(12, 96 / o.em)), px = o.em * k, font = `${s.it ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${px}px ${cssFamily(o.font)}`;
    const c = AT.canvas(4, 4), x = c.getContext('2d'); x.font = font; const m = x.measureText(text), pad = Math.ceil(px * 0.15), asc = Math.ceil(m.actualBoundingBoxAscent) + 2, desc = Math.ceil(Math.max(0, m.actualBoundingBoxDescent)) + 2;
    c.width = Math.ceil(m.width) + 2 * pad; c.height = asc + desc; x.font = font; x.fillStyle = color || '#000'; x.fillText(text, pad, asc);
    return { img: await doc.embedPng(new Uint8Array(await (await AT.toBlob(c)).arrayBuffer())), adv: m.width / k, w: c.width / k, h: c.height / k, pad: pad / k, desc: desc / k };
  }

  /**
   * Put new text on lines of a page. edits: [{id, text, color, align}]; list = shows() of the same page.
   * @returns {Object<string,{similar:number, image:number, wide:boolean}>} per line: what had to be done differently from the original font
   */
  async function apply(doc, page, list, edits) {
    const { lines, ops, status } = analyze(page, list), notes = {}; if (status !== 'ok') throw new AT.UserError('The text on this page cannot be changed directly. Use White-out and Add text instead.');
    learn(ops);
    const fonts = {}, plans = new Map(), pics = [], blank = new Set(), boxes = new Set();
    const plan = o => { if (!plans.has(o)) plans.set(o, { shift: new Map(), drop: new Set(), ins: [] }); return plans.get(o); };
    for (const e of edits) {
      const l = lines.find(q => q.id === e.id); if (!l) throw new AT.UserError('A changed line was not found again. Please reload the page and try once more.');
      const U = l.units, full = clean(e.text.replace(/\s+/g, ' ')); if (full === l.text) continue; const info = notes[e.id] = { similar: 0, image: 0, wide: false };
      const parts = [];
      for (const { lo, hi, text } of hunks(U, full)) {
        let a = lo, pos = 0; while (a < hi && text.startsWith(U[a].t, pos)) pos += U[a++].t.length;
        let b = hi, end = text.length; while (b > a && end - U[b - 1].t.length >= pos && text.endsWith(U[b - 1].t, end)) end -= U[--b].t.length;
        const back = () => { a--; pos -= U[a].t.length; }, fwd = () => { end += U[b].t.length; b++; };
        const whole = () => { while (a > lo && U[a - 1].t !== ' ' && text[pos] !== ' ') back(); while (b < hi && U[b].t !== ' ' && text[end - 1] !== ' ') fwd(); };
        const mid = () => text.slice(pos, end);
        if (mid().trim() && ((a > lo && U[a - 1].cx && mid()[0] !== ' ') || (b < hi && U[b].cx && mid().slice(-1) !== ' ') || COMPLEX.test(mid()))) whole();
        const gone0 = U.slice(a, b).flatMap(q => q.gl), near = gone0[0] || (a > 0 && [...U.slice(0, a)].reverse().find(q => q.gl.length)?.gl.slice(-1)[0]) || U.slice(b).find(q => q.gl.length).gl[0], o = near.o;
        const usable = w => !COMPLEX.test(w) && !RTL.test(w) && [...w].every(c => own(o, c));
        const std = fonts[standard(o.font)] || (fonts[standard(o.font)] = await doc.embedFont(standard(o.font)));
        const western = w => [...w].every(c => { try { std.encodeText(c); return true; } catch { return false; } });
        if (mid().trim() && mid().split(' ').some(w => w && !usable(w))) whole();   // never mix two fonts inside one word
        const gone = U.slice(a, b), first = gone.length ? gone[0].s0 : a > 0 ? U[a - 1].s1 : U[b].s0, last = b < U.length ? U[b].s0 : gone.length ? gone[gone.length - 1].s1 : first;
        // build the new pieces
        const pieces = [], g = o.g, dist = tx => tx * o.sx * o.sg; let x = 0; const sp = own(o, ' '), vs = U.filter(q => q.t === ' ' && !q.gl.length).map(q => q.s1 - q.s0), gapW = vs.length ? vs.reduce((p, q) => p + q, 0) / vs.length : o.em * 0.27;
        const words = mid().split(/( )/).filter(Boolean), kind = w => w === ' ' ? 'sp' : usable(w) ? 'own' : western(w) ? 'std' : 'img';
        for (let i = 0; i < words.length; i++) {
          let w = words[i], k = kind(w);
          if (k === 'sp') { if (sp && !(vs.length && !U.some(q => q.t === ' ' && q.gl.length))) { const ad = dist(advance(g, sp.w, sp.code)); pieces.push({ x, code: sp.code, w: sp.w }); x += ad; } else x += gapW; continue; }
          if (k === 'img') { while (words[i + 1] === ' ' && words[i + 2] && kind(words[i + 2]) === 'img') { w += ' ' + words[i + 2]; i += 2; } const p = await wordPng(doc, w, o, e.color); pieces.push({ x, img: p }); x += p.adv; info.image++; continue; }
          if (k === 'std' && o.font.name !== standard(o.font)) info.similar++;
          for (const c of w) { const q = k === 'own' ? own(o, c) : { code: toBin(std.encodeText(c).asBytes()), w: std.widthOfTextAtSize(c, 1000), std }; pieces.push({ x, ...q }); x += dist(advance(k === 'own' ? g : { ...g, size: o.fs }, q.w, q.code)); }
        }
        parts.push({ a, b, first, pieces, gone, gone0, near, o, grow: first + x - (b < U.length || gone.length ? last : first) });
      }
      const grow = parts.reduce((n, q) => n + q.grow, 0), al = e.align || l.align, off = al === 'right' ? -grow : al === 'center' ? -grow / 2 : 0;
      // plan it: every kept character keeps its own operator and only moves along the line
      const move = (gs, v) => gs.forEach(q => plan(q.o).shift.set(q, v));
      let from = 0, sum = off;
      for (const { a, b, first, pieces, gone, gone0, near, o, grow: more } of parts) {
        if (sum) U.slice(from, a).forEach(q => move(q.gl, sum));
        gone.forEach(q => { q.gl.forEach(z => plan(z.o).drop.add(z)); q.spans.forEach(z => blank.add(z)); });
        const ip = plan(o), k0 = o.gl.indexOf(near) + (gone0.length ? 0 : a > 0 ? 1 : 0);
        ip.ins.push({ at: k0, items: pieces.filter(p => !p.img).map(p => ({ ...p, s: first + sum + p.x })) });
        for (const p of pieces.filter(q => q.img)) pics.push({ o, p: p.img, s: first + sum + p.x });
        from = b; sum += more;
      }
      if (sum) U.slice(from).forEach(q => move(q.gl, sum));
      const o = l.o; l.end = l.i1 + grow + off; const q = page.getCropBox(), along = [[q.x, q.y], [q.x + q.width, q.y], [q.x, q.y + q.height], [q.x + q.width, q.y + q.height]].map(([X, Y]) => X * o.u[0] + Y * o.u[1]); if (l.end > Math.max(...along) || l.i0 + off < Math.min(...along)) info.wide = true;
    }
    // rewrite the operators
    const nameIn = (box, kind, ref) => { const key = kind + ref.tag; box.names = box.names || {}; if (box.names[key]) return box.names[key]; let r = box.res; if (!r) { r = doc.context.obj({}); box.res = r; (box.page ? box.page.node : box.stream.dict).set(N('Resources'), r); } let sub = r.lookup(N(kind)); if (!(sub instanceof PDFLib.PDFDict)) { sub = doc.context.obj({}); r.set(N(kind), sub); } let i = 1; while (sub.has(N('AW' + i))) i++; sub.set(N('AW' + i), ref); return (box.names[key] = 'AW' + i); };
    for (const [o0, pl] of plans) for (const o of [o0, ...(o0.twins || [])]) {
      const g = o.g, unit = -1000 / (g.size * g.th), rel = s => (s - o0.s0) / (o0.sx * o0.sg);       // page distance → text space of this operator
      const items = []; for (let i = 0; i <= o.gl.length; i++) { for (const q of pl.ins) if (q.at === i) for (const z of q.items) items.push({ x: rel(z.s), code: z.code, w: z.w, std: z.std }); const c = o0.gl[i]; if (c && !pl.drop.has(c)) items.push({ x: c.x0 + (pl.shift.get(c) || 0) / (o0.sx * o0.sg), code: c.code, w: c.w }); }
      let s = '', cur = 0, font = null, arr = [], buf = ''; const flushS = () => { if (buf) { arr.push(hexOf(buf)); buf = ''; } }, flush = () => { flushS(); if (arr.length) s += `[${arr.join(' ')}] TJ `; arr = []; };
      const go = x => { const n = (x - cur) * unit * (font ? g.size / o0.fs : 1); if (Math.abs(n) > 0.05) { flushS(); arr.push(num(n)); cur = x; } };
      for (const it of items) {
        if ((it.std || null) !== font) { flush(); font = it.std || null; s += font ? `/${nameIn(o.box, 'Font', font.ref)} ${num(o0.fs)} Tf ` : `/${esc(g.fn)} ${num(g.size)} Tf `; }
        go(it.x); buf += it.code; cur += advance(font ? { ...g, size: o0.fs } : g, it.w, it.code);
      }
      if (font) { flush(); s += `/${esc(g.fn)} ${num(g.size)} Tf `; }
      go(o.len); flush();
      const pre = o.name === "'" ? 'T* ' : o.name === '"' ? `${num(g.tw)} Tw ${num(g.tc)} Tc T* ` : '';
      o.box.edits.push({ a: o.a, b: o.b, put: ' ' + pre + s }); boxes.add(o.box);
    }
    for (const m of blank) { m.box.edits.push({ a: m.a, b: m.b, put: m.put }); boxes.add(m.box); }
    const depth = q => q.up ? 1 + depth(q.up) : 0; const done = new Set(); let todo = [...boxes];
    while (todo.length) {                                                  // inner forms first; a changed form becomes a private copy, so other places that use it stay as they are
      todo.sort((p, q) => depth(q) - depth(p)); const q = todo.shift(); if (done.has(q)) continue; done.add(q);
      let src = q.src; for (const e of q.edits.sort((x, y) => y.a - x.a)) src = src.slice(0, e.a) + e.put + src.slice(e.b);
      const st = doc.context.flateStream(toU8(src));
      if (q.page) { q.page.node.set(N('Contents'), doc.context.register(st)); q.page.node.delete(N('PieceInfo')); q.page.node.delete(N('Thumb')); }
      else { for (const [k, v] of q.stream.dict.entries()) if (!['Length', 'Filter', 'DecodeParms', 'PieceInfo'].includes(k.decodeText())) st.dict.set(k, v); q.up.edits.push({ a: q.a, b: q.b, put: ` /${nameIn(q.up, 'XObject', doc.context.register(st))} Do ` }); todo.push(q.up); }
    }
    if (pics.length) {                                                     // closed off first, so a changed page scale cannot move the pictures
      const c = page.node.Contents(), src = c ? pageText(page) : ''; let s = `q ${src}\nQ`, extra = 0; scan(src, w => { if (w === 'q') extra++; else if (w === 'Q') extra--; }); if (extra > 0) s += ' Q'.repeat(extra);
      const root = { page, res: page.node.Resources(), names: {} };
      for (const { o, p, s: at0 } of pics) { const S = at0 - p.pad, D = p.desc, ox = S * o.u[0] - o.base * o.u[1] - D * o.up[0], oy = S * o.u[1] + o.base * o.u[0] - D * o.up[1]; s += ` q ${[p.w * o.u[0], p.w * o.u[1], p.h * o.up[0], p.h * o.up[1], ox, oy].map(num).join(' ')} cm /${nameIn(root, 'XObject', p.img.ref)} Do Q`; }
      page.node.set(N('Contents'), doc.context.register(doc.context.flateStream(toU8(s))));
    }
    return notes;
  }
  const esc = n => String(n).replace(/[^!-~]|[#()<>[\]{}/%]/g, c => '#' + (c.charCodeAt(0) + 256).toString(16).slice(1));

  /** Remove objects nothing points to any more, so the old text does not stay behind in the file. */
  function sweep(doc) {
    const ctx = doc.context, live = new Set(), stack = Object.values(ctx.trailerInfo).filter(Boolean);
    while (stack.length) {
      const v = stack.pop();
      if (v instanceof PDFLib.PDFRef) { if (live.has(v.tag)) continue; live.add(v.tag); const q = ctx.lookup(v); if (q) stack.push(q); }
      else if (v instanceof PDFLib.PDFArray) stack.push(...v.asArray()); else if (v instanceof PDFLib.PDFDict) stack.push(...v.values()); else if (v instanceof PDFLib.PDFStream) stack.push(v.dict);
    }
    for (const [ref] of ctx.enumerateIndirectObjects()) if (!live.has(ref.tag)) ctx.delete(ref);
  }

  AT.pdfText = { shows, analyze, apply, learn, sweep, look, cssFamily };
})();
