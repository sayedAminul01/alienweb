/* AlienWeb core runtime: navigation, search, favorites, ads, and the shared tool UI kit. */
(() => {
  'use strict';
  const AT = (window.AT = window.AT || {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const V = document.documentElement.dataset.v || '';
  const SPRITE = ($('link[rel=preload][as=image]') || {}).href || '/assets/icons.svg';
  AT.$ = $; AT.$$ = $$;
  // A String object (not a primitive) so AT.h can insert it as markup when passed as a child; still works in templates.
  AT.ic = (n, cls = 'i') => Object.assign(new String(`<svg class="${cls}" aria-hidden="true"><use href="${SPRITE}#${n}"/></svg>`), { isIcon: true });
  AT.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Tiny element builder: h('div', {class:'x', onclick:fn}, child, 'text') */
  AT.h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (typeof v !== 'string' && k in el) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(9)) if (c != null && c !== false) { if (c.isIcon) el.insertAdjacentHTML('beforeend', String(c)); else el.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return el;
  };
  const h = AT.h;

  // ------------------------------------------------------------------ storage
  AT.store = {
    get(k, d) { try { const v = localStorage.getItem('at-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('at-' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  // ------------------------------------------------------------------ toasts / copy / misc
  AT.toast = (msg, type) => {
    const box = $('#toasts'); if (!box) return;
    const t = h('div', { class: 'toast' + (type === 'err' ? ' err' : ''), role: type === 'err' ? 'alert' : 'status' }, msg);
    box.append(t); setTimeout(() => t.remove(), type === 'err' ? 5000 : 2600);
  };
  AT.copy = async (text, msg = 'Copied to clipboard') => {
    try { await navigator.clipboard.writeText(text); }
    catch { const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    AT.toast(msg);
  };
  AT.fmtBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';
  AT.baseName = n => String(n).replace(/\.[^./]+$/, '');
  AT.ext = n => (String(n).match(/\.([^./]+)$/) || [])[1]?.toLowerCase() || '';
  AT.sleep = ms => new Promise(r => setTimeout(r, ms));
  // Browsers stop animation frames in a background tab. Work that waits for one would freeze as soon as the visitor opens another
  // tab, so nextFrame continues through a message channel (not slowed down in the background) whenever the page is hidden.
  const frame = window.requestAnimationFrame.bind(window);
  const nextFrame = cb => {
    let ran = false; const go = t => { if (ran) return; ran = true; document.removeEventListener('visibilitychange', hid); cb(t || performance.now()); };
    const post = () => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); go(); }; c.port2.postMessage(0); };
    const hid = () => { if (document.hidden) post(); };
    if (document.hidden) post(); else { frame(go); document.addEventListener('visibilitychange', hid); }
    return 0;
  };
  AT.tick = () => new Promise(r => nextFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); }));
  AT.debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  AT.num = (v, d = 0) => { const n = parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(n) ? n : d; };
  AT.fmt = (n, dp = 2) => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: dp }) : '—';
  AT.blob = (data, type) => data instanceof Blob ? data : new Blob([data], { type });
  AT.toBlob = (canvas, type = 'image/png', q) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Could not encode image (it may be too large for this device).')), type, q));
  class UserError extends Error { constructor(msg, link) { super(msg); this.link = link; this.user = true; } }
  AT.UserError = UserError;

  AT.download = (blob, name) => {
    const a = h('a', { href: URL.createObjectURL(blob), download: name, style: { display: 'none' } });
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  };
  AT.zip = async (files) => {
    await AT.load('jszip');
    const z = new window.JSZip(), used = new Set();
    for (const f of files) {
      let n = f.name, i = 1;
      while (used.has(n.toLowerCase())) n = f.name.replace(/(\.[^.]+)?$/, m => `-${i++}${m}`);
      used.add(n.toLowerCase()); z.file(n, f.blob);
    }
    return z.generateAsync({ type: 'blob', compression: 'STORE' });
  };

  // ------------------------------------------------------------------ lazy vendor loading
  const VENDOR = {
    pdflib: '/vendor/pdf-lib.min.js', jszip: '/vendor/jszip.min.js', xlsx: '/vendor/xlsx.full.min.js', mammoth: '/vendor/mammoth.browser.min.js',
    html2canvas: '/vendor/html2canvas.min.js', pptx: '/vendor/pptxgen.bundle.js', tesseract: '/vendor/tesseract/tesseract.min.js',
    jsqr: '/vendor/jsQR.js', qrcode: '/vendor/qrcode.js', jsbarcode: '/vendor/JsBarcode.all.min.js', heic2any: '/vendor/heic2any.min.js',
    marked: '/vendor/marked.umd.js', diff: '/vendor/diff.min.js', pako: '/vendor/pako.min.js', purify: '/vendor/purify.min.js', qpdf: '/vendor/qpdf/qpdf.js',
  };
  const loading = {};
  AT.load = (...names) => Promise.all(names.map(n => loading[n] || (loading[n] = new Promise((res, rej) => {
    const s = h('script', { src: VENDOR[n] + '?v=' + V });
    s.onload = () => { if (n === 'qpdf') AT._qpdfFactory = window.Module; res(); };
    s.onerror = () => { delete loading[n]; s.remove(); rej(new UserError('A component failed to load. Please check your internet connection and try again.')); };
    document.head.append(s);
  }))));

  // ------------------------------------------------------------------ PDF helpers
  let pdfjsP;
  AT.pdfjs = () => pdfjsP || (pdfjsP = import('/vendor/pdfjs/pdf.min.mjs?v=' + V).then(m => {
    m.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs?v=' + V; return m;
  }).catch(e => { pdfjsP = null; throw e; }));
  /** Open with pdf.js. bytes are copied (pdf.js transfers its buffer to a worker). */
  AT.openPdf = async (bytes, password) => {
    const lib = await AT.pdfjs();
    try {
      return await lib.getDocument({ data: new Uint8Array(bytes).slice(), password, cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true,
        standardFontDataUrl: '/vendor/pdfjs/standard_fonts/', isEvalSupported: false, useSystemFonts: true }).promise;
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        if (password == null && AT._lastPw) return AT.openPdf(bytes, AT._lastPw);
        const pw = await AT.ask(e.code === 2 ? 'Wrong password — try again' : 'This PDF is password-protected', 'Enter the password to open it', 'password');
        if (pw == null) throw new UserError('A password is required to open this PDF.');
        AT._lastPw = pw;
        return AT.openPdf(bytes, pw);
      }
      if (e && /Invalid PDF|InvalidPDF|structure/i.test(e.message || e.name)) throw new UserError('This file does not look like a valid PDF. Try the Repair PDF tool.', '/tools/repair-pdf');
      throw e;
    }
  };
  const MAX_PX = 16e6; // stay under iOS Safari canvas limits
  let rendering = 0;                                                       // pdf.js draws in animation frames: swap in nextFrame only while it draws
  AT.renderPage = async (pdf, n, { scale = 1, width, maxW, bg = '#ffffff', canvas, intent, annotationMode = 1 } = {}) => {
    const page = await pdf.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    let s = width ? width / vp1.width : scale;
    if (maxW && vp1.width * s > maxW) s = maxW / vp1.width;
    if (vp1.width * vp1.height * s * s > MAX_PX) s = Math.sqrt(MAX_PX / (vp1.width * vp1.height));
    const vp = page.getViewport({ scale: s });
    const c = canvas || document.createElement('canvas');
    c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
    const ctx = c.getContext('2d', { willReadFrequently: false });
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); } else ctx.clearRect(0, 0, c.width, c.height);
    if (!rendering++) window.requestAnimationFrame = nextFrame;
    try { await page.render({ canvasContext: ctx, viewport: vp, intent: intent || 'display', annotationMode, background: bg || 'rgba(0,0,0,0)' }).promise; }
    finally { if (!--rendering) window.requestAnimationFrame = frame; }
    page.cleanup();
    return c;
  };
  /** pdf-lib load that transparently removes owner-only encryption (and asks for the open password when needed). */
  AT.pdfLib = async (bytes, opts = {}) => {
    await AT.load('pdflib');
    try { return await PDFLib.PDFDocument.load(bytes, { updateMetadata: false, ...opts }); }
    catch (e) {
      if (!/encrypt/i.test(e.message || '')) {
        if (opts.noRepair) throw new UserError('This PDF could not be read. Try the Repair PDF tool first.', '/tools/repair-pdf');
        try { const fixed = await AT.qpdf(bytes, ['IN', 'OUT']); return await PDFLib.PDFDocument.load(fixed, { updateMetadata: false, ...opts }); }
        catch { throw new UserError('This PDF could not be read. Try the Repair PDF tool first.', '/tools/repair-pdf'); }
      }
      const plain = await AT.decryptPdf(bytes);
      return PDFLib.PDFDocument.load(plain, { updateMetadata: false, ...opts });
    }
  };
  AT.decryptPdf = async (bytes) => {
    try { return await AT.qpdf(bytes, ['--decrypt', 'IN', 'OUT']); }
    catch (e) {
      if (AT._lastPw) { try { return await AT.qpdf(bytes, ['--decrypt', '--password=' + AT._lastPw, 'IN', 'OUT']); } catch { /* ask */ } }
      let pw = await AT.ask('This PDF is password-protected', 'Enter the password to open it', 'password');
      while (pw != null) {
        try { const r = await AT.qpdf(bytes, ['--decrypt', '--password=' + pw, 'IN', 'OUT']); AT._lastPw = pw; return r; }
        catch { pw = await AT.ask('Wrong password — try again', 'Enter the PDF password', 'password'); }
      }
      throw new UserError('A password is required to process this PDF.');
    }
  };
  let qpdfWasm;
  /** Run qpdf (WebAssembly). Use 'IN' and 'OUT' as file placeholders. Returns output bytes. */
  AT.qpdf = async (bytes, args) => {
    await AT.load('qpdf');
    if (!qpdfWasm) qpdfWasm = await fetch('/vendor/qpdf/qpdf.wasm?v=' + V).then(r => { if (!r.ok) throw new UserError('Could not load the PDF engine.'); return r.arrayBuffer(); });
    const errs = [];
    const mod = await AT._qpdfFactory({ wasmBinary: qpdfWasm, noInitialRun: true, print: () => {}, printErr: t => errs.push(t) });
    mod.FS.writeFile('/in.pdf', new Uint8Array(bytes));
    let code = 0;
    try { code = mod.callMain(args.map(a => a === 'IN' ? '/in.pdf' : a === 'OUT' ? '/out.pdf' : a)); }
    catch (e) { code = typeof e?.status === 'number' ? e.status : 2; }
    let out;
    try { out = mod.FS.readFile('/out.pdf'); } catch { out = null; }
    if (!out || (code !== 0 && code !== 3)) throw new Error(errs.join(' ') || 'qpdf failed (' + code + ')');
    return out;
  };
  AT.newPdf = async () => { await AT.load('pdflib'); const d = await PDFLib.PDFDocument.create({ updateMetadata: false }); d.setProducer('AlienWeb (alienweb.in)'); d.setCreationDate(new Date()); return d; };
  AT.savePdf = async (doc, opts) => new Blob([await doc.save({ useObjectStreams: true, ...opts })], { type: 'application/pdf' });

  /** "1-3,5,9-" → [1,2,3,5,9,10…] (1-based, unique, in typed order). Supports odd/even/last/all. */
  AT.parsePages = (str, max, keepOrder = false) => {
    const out = [];
    const s = String(str || '').toLowerCase().replace(/\s+/g, '');
    if (!s || s === 'all') return Array.from({ length: max }, (_, i) => i + 1);
    for (const part of s.split(/[,;]+/).filter(Boolean)) {
      if (part === 'odd' || part === 'even') { for (let i = part === 'odd' ? 1 : 2; i <= max; i += 2) out.push(i); continue; }
      const m = part.replace(/last|end/g, String(max)).match(/^(\d*)(?:-(\d*))?$/);
      if (!m) throw new UserError(`“${part}” is not a valid page range. Use formats like 1-3,5,8-10.`);
      let a = m[1] ? +m[1] : 1, b = m[2] !== undefined ? (m[2] ? +m[2] : max) : a;
      a = Math.max(1, a); b = Math.min(max, b);
      if (a <= b) for (let i = a; i <= b; i++) out.push(i); else for (let i = a; i >= b; i--) if (i <= max) out.push(i);
    }
    const u = [...new Set(out)];
    if (!u.length) throw new UserError(`No pages match “${str}”. This document has ${max} page${max > 1 ? 's' : ''}.`);
    return keepOrder ? u : u.sort((x, y) => x - y);
  };

  // ------------------------------------------------------------------ OCR (tesseract.js, lazy)
  AT.OCR_LANGS = [['eng', 'English'], ['spa', 'Spanish'], ['fra', 'French'], ['deu', 'German'], ['por', 'Portuguese'], ['ita', 'Italian'], ['nld', 'Dutch'],
    ['rus', 'Russian'], ['ukr', 'Ukrainian'], ['pol', 'Polish'], ['tur', 'Turkish'], ['hin', 'Hindi'], ['ben', 'Bengali'], ['mar', 'Marathi'], ['tam', 'Tamil'],
    ['tel', 'Telugu'], ['urd', 'Urdu'], ['ara', 'Arabic'], ['fas', 'Persian'], ['chi_sim', 'Chinese (Simplified)'], ['chi_tra', 'Chinese (Traditional)'],
    ['jpn', 'Japanese'], ['kor', 'Korean'], ['ind', 'Indonesian'], ['vie', 'Vietnamese'], ['tha', 'Thai'], ['swe', 'Swedish'], ['ell', 'Greek']];
  AT.ocrWorker = async (lang, onProgress) => {
    await AT.load('tesseract');
    const abs = p => new URL(p, location.href).href;
    const opts = { workerPath: abs('/vendor/tesseract/worker.min.js?v=' + V), corePath: abs('/vendor/tesseract/core/'), logger: m => onProgress && onProgress(m) };
    if (lang === 'eng') opts.langPath = abs('/vendor/tesseract/lang');   // other languages download from the public tessdata CDN
    try { return await window.Tesseract.createWorker(lang, 1, opts); }
    catch (e) { throw new UserError('The OCR engine or language data could not be loaded. Check your internet connection and try again.'); }
  };

  // ------------------------------------------------------------------ images
  AT.isHeic = f => /\.(heic|heif)$/i.test(f.name || '') || /heic|heif/i.test(f.type || '');
  AT.loadImage = async (src) => {
    let url = src, made = false;
    if (src instanceof Blob) {
      let b = src;
      if (AT.isHeic(src)) { await AT.load('heic2any'); b = await window.heic2any({ blob: src, toType: 'image/png' }); if (Array.isArray(b)) b = b[0]; }
      url = URL.createObjectURL(b); made = true;
    }
    const img = new Image(); img.decoding = 'async'; img.src = url;
    try { await img.decode(); } catch { throw new UserError(`Could not read “${src.name || 'image'}”. The format may not be supported by your browser.`); }
    finally { if (made) setTimeout(() => URL.revokeObjectURL(url), 30000); }
    return img;
  };
  AT.canvas = (w, hgt) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hgt)); return c; };
  /** High quality downscale by halving steps. */
  AT.scaleImage = (src, w, hgt) => {
    let cw = src.naturalWidth || src.width, ch = src.naturalHeight || src.height, cur = src;
    while (cw / 2 >= w && ch / 2 >= hgt) {
      cw = Math.floor(cw / 2); ch = Math.floor(ch / 2);
      const c = AT.canvas(cw, ch), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, cw, ch); cur = c;
    }
    const out = AT.canvas(w, hgt), ctx = out.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cur, 0, 0, out.width, out.height);
    return out;
  };

  // ------------------------------------------------------------------ modal prompt
  AT.ask = (title, label = '', type = 'text', value = '') => new Promise(res => {
    const inp = h('input', { class: 'inp', type, value, autocomplete: type === 'password' ? 'current-password' : 'off', 'aria-label': label || title });
    const close = v => { wrap.remove(); res(v); };
    const wrap = h('div', { class: 'palette', onclick: e => { if (e.target === wrap) close(null); } },
      h('form', { class: 'pal-box', style: { padding: '20px', gap: '12px' }, role: 'dialog', 'aria-modal': 'true',
        onsubmit: e => { e.preventDefault(); close(inp.value); } },
        h('h3', { style: { margin: 0 } }, title), label ? h('p', { class: 'muted', style: { margin: 0 } }, label) : null, inp,
        h('div', { class: 'row end' }, h('button', { class: 'btn', type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'btn btn-p', type: 'submit' }, 'OK'))));
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(null); });
    document.body.append(wrap); setTimeout(() => inp.focus(), 30);
  });

  // ------------------------------------------------------------------ form fields
  /** spec: [{n,t,l,v,o:[[v,l]],min,max,step,ph,w:'wide',show:vals=>bool,hint}] → {el, get, set, on} */
  AT.fields = (spec, onChange) => {
    const box = h('div', { class: 'opts' }), ctrls = {}, rows = {};
    const fire = () => { update(); onChange && onChange(api.get()); };
    for (const f of spec) {
      let ctrl, row;
      if (f.t === 'seg') {
        ctrl = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': f.l });
        ctrl.value = f.v;
        for (const [v, l] of f.o) ctrl.append(h('button', { type: 'button', class: v === f.v ? 'on' : '', 'data-v': v, role: 'radio', 'aria-checked': String(v === f.v),
          onclick: e => { ctrl.value = v; $$('button', ctrl).forEach(b => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', String(b === e.currentTarget)); }); fire(); } }, l));
        row = h('div', { class: 'field' + (f.w ? ' wide' : '') }, h('span', null, f.l), ctrl);
      } else if (f.t === 'check') {
        ctrl = h('input', { type: 'checkbox', checked: !!f.v, onchange: fire });
        row = h('label', { class: 'check' + (f.w ? ' wide' : '') }, ctrl, f.l);
      } else {
        if (f.t === 'select') { ctrl = h('select', { class: 'inp', onchange: fire }); for (const [v, l] of f.o) ctrl.append(h('option', { value: v }, l)); ctrl.value = f.v; }
        else if (f.t === 'textarea') { ctrl = h('textarea', { class: 'inp', placeholder: f.ph || '', oninput: fire, rows: f.rows || 4 }); ctrl.value = f.v ?? ''; }
        else {
          ctrl = h('input', { class: 'inp', type: f.t || 'text', placeholder: f.ph || '', min: f.min, max: f.max, step: f.step, oninput: fire, inputmode: f.t === 'number' ? 'decimal' : null });
          ctrl.value = f.v ?? '';
        }
        const lab = h('span', null, f.l);
        if (f.t === 'range') { const val = h('b', null, ' ' + (f.v ?? '') + (f.u || '')); lab.append(val); ctrl.addEventListener('input', () => { val.textContent = ' ' + ctrl.value + (f.u || ''); }); }
        row = h('label', { class: 'field' + (f.w ? ' wide' : '') }, lab, ctrl, f.hint ? h('small', { class: 'muted' }, f.hint) : null);
      }
      ctrls[f.n] = ctrl; rows[f.n] = row; box.append(row);
    }
    const api = {
      el: box,
      get() { const o = {}; for (const f of spec) { const c = ctrls[f.n]; o[f.n] = f.t === 'check' ? c.checked : f.t === 'number' || f.t === 'range' ? AT.num(c.value, f.v) : c.value; } return o; },
      set(n, v) { const c = ctrls[n], f = spec.find(x => x.n === n); if (f.t === 'check') c.checked = !!v; else if (f.t === 'seg') { c.value = v; $$('button', c).forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); } else c.value = v; update(); },
      ctrl: n => ctrls[n], row: n => rows[n],
    };
    const update = () => { const vals = api.get(); for (const f of spec) if (f.show) rows[f.n].hidden = !f.show(vals); };
    update();
    return api;
  };

  // ------------------------------------------------------------------ dropzone / picker
  let activeDZ = null;
  /** Renders a dropzone; calls onFiles(File[]). Returns {el, open, compact(bool)} */
  AT.dropzone = ({ accept = '*', multiple = true, label = 'files', hint = '', capture, onFiles, button }) => {
    const input = h('input', { type: 'file', accept, multiple, capture: capture || null, 'aria-label': 'Choose ' + label });
    const accepts = f => accept === '*' || accept.split(',').some(a => { a = a.trim().toLowerCase(); return a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? (f.type || '').startsWith(a.slice(0, -1)) : f.type === a; });
    const take = list => {
      const files = [...list]; const ok = files.filter(accepts);
      if (files.length && !ok.length) return AT.toast(`Please choose ${label}.`, 'err');
      if (ok.length < files.length) AT.toast(`${files.length - ok.length} file(s) skipped — not ${label}.`);
      if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1));
    };
    input.addEventListener('change', () => { take(input.files); input.value = ''; });
    const btn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: AT.ic('upload') + ' ' + AT.esc(button || 'Select ' + label) });
    const el = h('div', { class: 'dz', tabindex: '-1' },
      h('span', { html: AT.ic('upload', 'i big') }), h('p', { class: 'dzt' }, `Drop ${label} here`), btn,
      h('p', null, hint || (multiple ? 'or drag & drop · paste with Ctrl+V · multiple files allowed' : 'or drag & drop · paste with Ctrl+V')), input);
    el.addEventListener('click', e => { if (e.target.closest('a')) return; input.click(); });
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); take(e.dataTransfer.files); });
    const api = { el, open: () => input.click(), take, compact(on) { el.classList.toggle('compact', on); btn.innerHTML = AT.ic(on ? 'plus' : 'upload') + ' ' + AT.esc(on ? (multiple ? 'Add more files' : 'Choose another file') : (button || 'Select ' + label)); } };
    activeDZ = api;
    return api;
  };
  document.addEventListener('dragover', e => { if (activeDZ && e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => { if (activeDZ && !e.target.closest('.dz') && e.dataTransfer?.files?.length) { e.preventDefault(); activeDZ.take(e.dataTransfer.files); } });
  document.addEventListener('paste', e => {
    if (!activeDZ || e.target.closest('input,textarea,[contenteditable]')) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); activeDZ.take(files.map((f, i) => f.name && f.name !== 'image.png' ? f : new File([f], `pasted-${Date.now()}-${i}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))); }
  });

  /** Pointer-based drag sorting (mouse + touch) */
  AT.sortable = (list, { item, handle, onEnd }) => {
    list.addEventListener('pointerdown', e => {
      const hd = e.target.closest(handle); if (!hd || !list.contains(hd)) return;
      const it = hd.closest(item); if (!it) return;
      e.preventDefault(); hd.setPointerCapture(e.pointerId); it.classList.add('drag');
      const move = ev => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(item);
        if (ev.clientY < 70) scrollBy(0, -14); else if (ev.clientY > innerHeight - 70) scrollBy(0, 14);
        if (!el || el === it || el.parentNode !== list) return;
        const r = el.getBoundingClientRect();
        const horiz = r.width < list.clientWidth * 0.6;
        const after = horiz ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
        list.insertBefore(it, after ? el.nextSibling : el);
      };
      const up = () => { it.classList.remove('drag'); hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); onEnd && onEnd(); };
      hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
    });
  };

  // ------------------------------------------------------------------ progress + results
  AT.progress = (parent) => {
    const bar = h('span'), txt = h('p', null, 'Working…');
    const el = h('div', { class: 'prog', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('div', { class: 'prog-bar' }, bar), txt);
    parent.append(el);
    return { el, set(p, t) { if (p != null) { bar.style.width = Math.round(p * 100) + '%'; el.setAttribute('aria-valuenow', Math.round(p * 100)); } if (t) txt.textContent = t; }, done() { el.remove(); } };
  };
  /** items: [{name, blob, orig?, preview?:bool, note?}] */
  AT.results = (parent, items, { title = 'Done! Your file is ready', zipName = 'alienweb-files.zip', onReset, extra, autoDownload = false } = {}) => {
    const box = h('div', { class: 'result', tabindex: '-1' });
    box.append(h('h3', { html: AT.ic('circle-check') + ' ' + AT.esc(items.length > 1 ? title.replace('Your file is', 'Your files are') : title) }));
    if (items.length === 1 && items[0].orig) {
      const it = items[0], pct = Math.min(99, Math.round((1 - it.blob.size / it.orig) * 100));
      box.append(h('p', { style: { margin: '4px 0' } }, `${AT.fmtBytes(it.orig)} → `, h('b', null, AT.fmtBytes(it.blob.size)), pct > 0 ? h('span', { class: 'save' }, `  (−${pct}%)`) : ''));
    }
    const prevItem = items.find(i => i.preview && /^image\//.test(i.blob.type));
    if (prevItem && items.length <= 1) box.append(h('img', { class: 'rprev', src: URL.createObjectURL(prevItem.blob), alt: 'Result preview' }));
    const main = h('div', { class: 'row', style: { justifyContent: 'center' } });
    if (items.length === 1) main.append(h('button', { class: 'btn btn-ok btn-lg', type: 'button', html: AT.ic('download') + ' Download ' + AT.esc(AT.ext(items[0].name).toUpperCase() || 'file'), onclick: () => AT.download(items[0].blob, items[0].name) }));
    else if (items.length > 1) main.append(h('button', { class: 'btn btn-ok btn-lg', type: 'button', html: AT.ic('download') + ` Download all (${items.length}) as ZIP`, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { AT.download(await AT.zip(items), zipName); } finally { b.disabled = false; } } }));
    if (onReset) main.append(h('button', { class: 'btn btn-lg', type: 'button', html: AT.ic('refresh-cw') + ' Start over', onclick: onReset }));
    box.append(main);
    if (items.length > 1 || items.some(i => i.note)) {
      const list = h('div', { class: 'rlist' });
      for (const it of items.slice(0, 300)) {
        const pct = it.orig ? Math.min(99, Math.round((1 - it.blob.size / it.orig) * 100)) : null;
        list.append(h('div', { class: 'rfile' }, h('div', { class: 'fmeta' }, h('div', { class: 'fname' }, it.name),
          h('div', { class: 'fsize' }, (it.orig ? AT.fmtBytes(it.orig) + ' → ' : '') + AT.fmtBytes(it.blob.size), pct != null ? h('span', { class: 'save' }, pct > 0 ? `  −${pct}%` : '  (already optimized)') : '', it.note ? '  · ' + it.note : '')),
          items.length > 1 ? h('button', { class: 'btn btn-s', type: 'button', html: AT.ic('download') + '<span class="hide-m"> Download</span>', 'aria-label': 'Download ' + it.name, onclick: () => AT.download(it.blob, it.name) }) : null));
      }
      box.append(list);
    }
    if (extra) box.append(extra);
    parent.append(box);
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (autoDownload && items.length === 1) AT.download(items[0].blob, items[0].name);
    AT.track();
    return box;
  };
  AT.showError = (parent, e) => {
    console.error(e);
    const msg = e?.user ? e.message : 'Something went wrong: ' + (e?.message || e) + '. Please try again or use a different file.';
    const el = h('div', { class: 'err', role: 'alert' }, msg, e?.link ? h('span', null, ' ', h('a', { href: e.link }, 'Open tool →')) : '');
    parent.append(el); el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return el;
  };
  AT.track = () => { const s = AT.store.get('done', 0); AT.store.set('done', s + 1); };

  // ------------------------------------------------------------------ thumbnails
  AT.pdfThumb = async (file, box) => {
    try { const pdf = await AT.openPdf(await file.arrayBuffer()); const c = await AT.renderPage(pdf, 1, { width: 120 }); box.replaceChildren(c); const n = pdf.numPages; pdf.destroy(); return n; }
    catch { box.innerHTML = AT.ic('file'); return null; }
  };
  AT.imgThumb = async (file, box) => {
    try { const img = await AT.loadImage(file); const s = Math.min(1, 120 / Math.max(img.naturalWidth, img.naturalHeight)); const c = AT.scaleImage(img, Math.max(1, img.naturalWidth * s), Math.max(1, img.naturalHeight * s)); box.replaceChildren(c); return img; }
    catch { box.innerHTML = AT.ic('image'); return null; }
  };

  /**
   * Generic file tool scaffold.
   * o = {accept, label, multiple, min, sortable, thumbs:'pdf'|'image', range:bool, fields:spec, action, run(files, opts, prog), onFiles, note}
   * run receives [{file, range, pages, img}] and returns [{name, blob, orig?, preview?}] (or a single item).
   */
  AT.fileTool = (root, o) => {
    root.replaceChildren();
    let items = [];
    const listEl = h('ul', { class: 'flist' });
    const optsBox = h('div');
    const fields = o.fields ? AT.fields(typeof o.fields === 'function' ? o.fields() : o.fields, v => o.onOpts && o.onOpts(v, api)) : null;
    if (fields) optsBox.append(fields.el);
    if (o.note) optsBox.append(h('p', { class: 'note', html: o.note }));
    const actBtn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: AT.ic(o.actionIcon || 'zap') + ' ' + AT.esc(o.action) });
    const act = h('div', { class: 'actbar stick' }, actBtn);
    const work = h('div');
    const dz = AT.dropzone({ accept: o.accept, multiple: o.multiple !== false, label: o.label, hint: o.hint, onFiles: add });
    const stage = h('div', { hidden: true }, listEl, optsBox, act);
    root.append(dz.el, stage, work);
    if (o.sortable) AT.sortable(listEl, { item: '.fitem', handle: '.grip', onEnd: () => { items = $$('.fitem', listEl).map(li => items.find(i => i.li === li)); } });

    function add(files) {
      if (o.multiple === false) { items.forEach(i => i.li.remove()); items = []; }
      for (const file of files) {
        const it = { file, range: '' };
        const thumb = h('div', { class: 'fthumb', html: '<span class="spin"></span>' });
        const meta = h('div', { class: 'fmeta' }, h('div', { class: 'fname', title: file.name }, file.name), h('div', { class: 'fsize' }, AT.fmtBytes(file.size)));
        if (o.range) { const r = h('input', { class: 'inp', placeholder: 'Pages: all (e.g. 1-3,5)', 'aria-label': 'Pages to use from ' + file.name, oninput: () => { it.range = r.value; } }); meta.append(r); }
        const btns = h('div', { class: 'fbtns' });
        if (o.sortable && o.multiple !== false) {
          btns.append(h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Move up', html: AT.ic('arrow-up'), onclick: () => move(it, -1) }),
            h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Move down', html: AT.ic('arrow-down'), onclick: () => move(it, 1) }));
        }
        btns.append(h('button', { class: 'ibtn btn-d', type: 'button', 'aria-label': 'Remove ' + file.name, html: AT.ic('trash-2'), onclick: () => { it.li.remove(); items = items.filter(x => x !== it); refresh(); } }));
        it.li = h('li', { class: 'fitem' }, o.sortable && o.multiple !== false ? h('span', { class: 'grip', html: AT.ic('grip-vertical'), title: 'Drag to reorder' }) : null, thumb, meta, btns);
        listEl.append(it.li); items.push(it);
        if (o.thumbs === 'pdf') AT.pdfThumb(file, thumb).then(n => { it.pages = n; if (n) meta.children[1].textContent = `${AT.fmtBytes(file.size)} · ${n} page${n > 1 ? 's' : ''}`; });
        else if (o.thumbs === 'image') AT.imgThumb(file, thumb).then(img => { it.img = img; if (img) meta.children[1].textContent = `${AT.fmtBytes(file.size)} · ${img.naturalWidth}×${img.naturalHeight}`; o.onThumb && o.onThumb(it, api); });
        else thumb.innerHTML = AT.ic('file');
      }
      refresh();
      o.onFiles && o.onFiles(items, api);
    }
    function move(it, d) {
      const i = items.indexOf(it), j = i + d; if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      items.forEach(x => listEl.append(x.li));
    }
    function refresh() {
      stage.hidden = !items.length; dz.compact(items.length > 0); work.replaceChildren();
      const min = o.min || 1;
      actBtn.disabled = items.length < min;
      actBtn.title = items.length < min ? `Add at least ${min} files` : '';
    }
    actBtn.addEventListener('click', async () => {
      work.replaceChildren();
      actBtn.disabled = true;
      const prog = AT.progress(work);
      try {
        const opts = fields ? fields.get() : {};
        let res = await o.run(items, opts, prog, api);
        prog.done();
        if (!res) return;
        res = Array.isArray(res) ? res : [res];
        AT.results(work, res, { zipName: o.zipName, onReset: reset, extra: o.extra && o.extra(res) });
      } catch (e) { prog.done(); AT.showError(work, e); }
      finally { actBtn.disabled = items.length < (o.min || 1); }
    });
    function reset() { items.forEach(i => i.li.remove()); items = []; refresh(); dz.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    const api = { get items() { return items; }, fields, optsBox, work, add, reset, root, actBtn };
    return api;
  };

  /** Single-file picker that hands over to a custom UI. o={accept,label,onFile(file, api)} */
  AT.singleFile = (root, o) => {
    root.replaceChildren();
    const area = h('div');
    const dz = AT.dropzone({ accept: o.accept, multiple: !!o.multiple, label: o.label, hint: o.hint, button: o.button, capture: o.capture,
      onFiles: async files => {
        dz.compact(true); area.replaceChildren(h('div', { class: 'skel' }, h('span', { class: 'spin' }), 'Opening…'));
        try { area.replaceChildren(); await o.onFile(o.multiple ? files : files[0], area); }
        catch (e) { area.replaceChildren(); AT.showError(area, e); }
      } });
    root.append(dz.el, area);
    return { dz, area };
  };

  // ------------------------------------------------------------------ tool registry
  const registry = {};
  AT.tool = (slug, fn) => { registry[slug] = fn; };
  function bootTool() {
    const app = $('#app'); if (!app) return;
    const slug = app.dataset.tool, fn = registry[slug];
    if (!fn) { app.innerHTML = '<div class="skel">Loading tool…</div>'; return void setTimeout(bootTool, 300); }
    try { app.replaceChildren(); fn(app, { slug, name: app.dataset.name }); }
    catch (e) { AT.showError(app, e); }
    const rec = AT.store.get('recent', []).filter(s => s !== slug); rec.unshift(slug); AT.store.set('recent', rec.slice(0, 8));
  }

  // ------------------------------------------------------------------ navigation
  function initNav() {
    const nav = $('#nav'), tog = $('.nav-toggle');
    const setOpen = on => { document.body.classList.toggle('nav-open', on); tog?.setAttribute('aria-expanded', String(on)); if (on) { const cur = $('.nitem.cur', nav) || $('.nitem', nav); $$('.nitem', nav).forEach(n => n.classList.toggle('open', n === cur)); setTimeout(() => $('.nbtn', nav)?.focus(), 50); } };
    tog?.addEventListener('click', () => setOpen(!document.body.classList.contains('nav-open')));
    $('.nav-close')?.addEventListener('click', () => setOpen(false));
    document.addEventListener('click', e => {
      if (document.body.classList.contains('nav-open') && !e.target.closest('#nav,.nav-toggle')) setOpen(false);
      if (!e.target.closest('.nitem') && matchMedia('(min-width:1080px)').matches) $$('.nitem.open').forEach(n => { n.classList.remove('open'); $('.nbtn', n).setAttribute('aria-expanded', 'false'); });
    });
    $$('.nbtn').forEach(b => b.addEventListener('click', () => {
      const it = b.parentElement, on = !it.classList.contains('open');
      $$('.nitem.open').forEach(n => { if (n !== it) { n.classList.remove('open'); $('.nbtn', n).setAttribute('aria-expanded', 'false'); } });
      it.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on));
    }));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { $$('.nitem.open').forEach(n => n.classList.remove('open')); setOpen(false); }
    });
    $('.theme-btn')?.addEventListener('click', () => {
      const root = document.documentElement;
      const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'light' : 'dark'; AT.store.set('theme', root.dataset.theme);
      try { localStorage.setItem('at-theme', root.dataset.theme); } catch { /* */ }
    });
  }

  // ------------------------------------------------------------------ search palette
  // Every tool comes from /assets/search.json (the menu only shows the popular ones); menu links stand in until it loads
  let INDEX, MENU, LOADING;
  const index = () => INDEX || MENU || (MENU = $$('.mlink').map(a => ({ href: a.getAttribute('href'), name: a.textContent.trim(), k: (a.dataset.k || '').toLowerCase(), c: a.dataset.c,
    color: getComputedStyle(a.closest('.nitem')).getPropertyValue('--c'), icon: $('use', a)?.getAttribute('href').split('#')[1], cat: a.closest('.nitem').querySelector('.nbtn span').textContent })));
  const loadIndex = () => INDEX ? Promise.resolve(INDEX) : LOADING || (LOADING = fetch(($('#palette') || {}).dataset?.idx || '/assets/search.json')
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(a => (INDEX = a.map(([href, name, k, c, icon, color, cat]) => ({ href, name, k, c, icon, color, cat }))))
    .catch(() => { LOADING = null; return index(); }));
  AT.loadToolIndex = loadIndex;
  AT.searchTools = q => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return index().slice(0, 0);
    return index().map(t => {
      const n = t.name.toLowerCase(); let s = 0;
      for (const w of words) { if (n.startsWith(w)) s += 5; else if (n.includes(w)) s += 3; else if (t.k.includes(w)) s += 1; else if ((t.cat || '').toLowerCase().includes(w)) s += .5; else return null; }
      return { ...t, s };
    }).filter(Boolean).sort((a, b) => b.s - a.s);
  };
  function initPalette() {
    const pal = $('#palette'), q = $('#pal-q'), res = $('#pal-res'); if (!pal) return;
    let act = 0, list = [];
    const render = () => {
      list = q.value.trim() ? AT.searchTools(q.value).slice(0, 12) : index().filter(t => AT.store.get('recent', []).includes(t.href.replace(/\/$/, '').split('/').pop())).concat(index().slice(0, 8)).filter((t, i, a) => a.findIndex(x => x.href === t.href) === i).slice(0, 10);
      act = Math.min(act, Math.max(0, list.length - 1));
      res.innerHTML = list.length ? list.map((t, i) => `<li><a href="${t.href}" class="${i === act ? 'act' : ''}" style="--c:${t.color}" role="option">${AT.ic(t.icon)}<span>${AT.esc(t.name)}</span><small>${AT.esc(t.cat)}</small></a></li>`).join('')
        : '<li class="note" style="padding:14px">No tools found. Try “pdf”, “image”, “convert”…</li>';
    };
    const open = () => { pal.hidden = false; q.value = ''; act = 0; render(); setTimeout(() => q.focus(), 20); document.body.style.overflow = 'hidden'; if (!INDEX) loadIndex().then(() => { if (!pal.hidden) render(); }); };
    const close = () => { pal.hidden = true; document.body.style.overflow = ''; };
    AT.openSearch = open;
    $$('[data-search]').forEach(b => { b.addEventListener('click', open); b.addEventListener('pointerenter', () => loadIndex(), { once: true }); });
    q.addEventListener('input', () => { act = 0; render(); });
    pal.addEventListener('click', e => { if (e.target === pal || e.target.closest('.pal-x')) close(); });
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length); render(); $('.act', res)?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter' && list[act]) location.href = list[act].href;
      else if (e.key === 'Escape') close();
    });
    document.addEventListener('keydown', e => {
      const typing = e.target.closest('input,textarea,select,[contenteditable]');
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        const hq = $('#home-q'); if (hq && !typing && e.key === '/') { hq.focus(); hq.scrollIntoView({ block: 'center' }); } else open();
      }
    });
  }

  // ------------------------------------------------------------------ home: filter, favorites, recent
  function initCards() {
    const favs = new Set(AT.store.get('favs', []));
    $$('.card').forEach(c => { const b = $('.fav', c); if (b) b.setAttribute('aria-pressed', String(favs.has(c.dataset.s))); });
    document.addEventListener('click', e => {
      const b = e.target.closest('.fav'); if (!b) return;
      const s = b.closest('.card').dataset.s, f = new Set(AT.store.get('favs', []));
      f.has(s) ? f.delete(s) : f.add(s); AT.store.set('favs', [...f]);
      $$(`.card[data-s="${s}"] .fav`).forEach(x => x.setAttribute('aria-pressed', String(f.has(s))));
      AT.toast(f.has(s) ? 'Added to your tools ★' : 'Removed from your tools'); renderMine();
    });
    const q = $('#home-q'); if (!q) return;
    const chips = $$('.chip'); let cat = 'all';
    const apply = () => {
      const words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean); let shown = 0;
      $$('.csec[data-c]').forEach(sec => {
        let vis = 0;
        $$('.card', sec).forEach(c => { const ok = (cat === 'all' || c.dataset.c === cat) && words.every(w => c.dataset.k.includes(w)); c.hidden = !ok; if (ok) vis++; });
        sec.hidden = !vis; shown += vis;
        sec.classList.toggle('filtered', !!words.length || cat !== 'all');
      });
      $('#noresults').hidden = shown > 0; $('#mine').hidden = !!words.length || cat !== 'all' || !$('#mine-grid').children.length;
    };
    $$('.showmore').forEach(b => {
      const span = $('span', b), label = span.textContent;
      b.addEventListener('click', () => {
        const sec = b.closest('.csec'), open = sec.classList.toggle('open');
        b.setAttribute('aria-expanded', String(open)); span.textContent = open ? 'Show fewer' : label;
        if (!open && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' });
      });
    });
    q.addEventListener('input', apply);
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { const first = $$('.csec[data-c] .card').find(c => !c.hidden && !c.closest('[hidden]')); if (first) location.href = $('.ct', first).href; } });
    chips.forEach(ch => ch.addEventListener('click', () => { cat = ch.dataset.f; chips.forEach(x => x.classList.toggle('on', x === ch)); apply(); if (cat !== 'all') $('#' + cat)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    const param = new URLSearchParams(location.search).get('q'); if (param) { q.value = param; }
    $('#clear-recent')?.addEventListener('click', () => { AT.store.set('recent', []); renderMine(); });
    renderMine(); apply();
    function renderMine() {
      const grid = $('#mine-grid'); if (!grid) return;
      const list = [...AT.store.get('favs', []), ...AT.store.get('recent', [])].filter((s, i, a) => a.indexOf(s) === i).slice(0, 8);
      grid.replaceChildren(...list.map(s => $(`.csec[data-c] .card[data-s="${s}"]`)?.cloneNode(true)).filter(Boolean));
      $('#mine').hidden = !grid.children.length;
    }
  }

  // ------------------------------------------------------------------ ads (tool pages only; lazy, non-blocking)
  function initAds() {
    const client = document.body.dataset.adClient; if (!client) return;
    // Ads only on the live site: never on local copies (127.0.0.1), previews (*.workers.dev) or other hosts,
    // so test views and clicks can never count as invalid traffic on the AdSense account.
    if (!/(^|\.)alienweb\.in$/.test(location.hostname)) { $$('.adw').forEach(el => el.remove()); return; }
    const boxes = $$('.adw'); if (!boxes.length) return;
    let scriptAdded = false, armed = false;
    // Create the ad only when its box is close to the screen, then ask AdSense to fill it.
    const fill = box => {
      const tpl = $('template', box); if (!tpl) return;
      if (!box.offsetWidth) { box.remove(); return; }   // hidden, e.g. the sidebar on phones
      box.append(tpl.content.cloneNode(true)); tpl.remove();
      if (!scriptAdded) { scriptAdded = true; document.head.append(h('script', { async: true, src: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + client, crossorigin: 'anonymous' })); }
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* ignore */ }
    };
    // Start only when the visitor scrolls, taps or types. Ad iframes added after the page has loaded make the browser
    // show its tab loading spinner again, so an untouched page must never start them on a timer.
    const arm = () => {
      if (armed) return; armed = true;
      if (!('IntersectionObserver' in window)) { boxes.forEach(fill); return; }
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: '500px 0px' });
      boxes.forEach(b => io.observe(b));
    };
    ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, arm, { once: true, passive: true }));
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    initNav(); initPalette(); initCards(); bootTool(); initAds();
    if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
  // engines are deferred scripts too, so wait for DOMContentLoaded (fires after all of them ran)
  if (document.readyState === 'complete') boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
