/* PDF edit tools: edit, sign, redact, crop (visual) + watermark, page numbers, header/footer, metadata */
(() => {
  const { h, ic, $, $$ } = AT;
  const PDF = '.pdf,application/pdf';
  const bytesOf = f => f.arrayBuffer().then(b => new Uint8Array(b));
  const base = f => AT.baseName(f.name);
  const MM = 72 / 25.4;
  const hex2rgb = hx => { const n = parseInt(hx.replace('#', ''), 16); return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

  /** Geometry for drawing in *display* coordinates (top-left origin, after /Rotate) on a pdf-lib page. */
  function geo(page) {
    const b = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360;
    const W = b.width, H = b.height, side = r % 180 !== 0;
    const DW = side ? H : W, DH = side ? W : H;
    const toUser = (dx, dy) => r === 0 ? [b.x + dx, b.y + H - dy] : r === 90 ? [b.x + dy, b.y + dx] : r === 180 ? [b.x + W - dx, b.y + dy] : [b.x + W - dy, b.y + H - dx];
    const rect = (dx, dy, dw, dh) => { const [x1, y1] = toUser(dx, dy), [x2, y2] = toUser(dx + dw, dy + dh); return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }; };
    return { r, DW, DH, toUser, rect, rot: PDFLib.degrees(r) };
  }
  const canEncode = (font, s) => { try { font.encodeText(s); return true; } catch { return false; } };
  /** Render text to a PNG (for characters the standard PDF fonts can't encode). */
  async function textPng(doc, text, { size, color = '#000', bold = false, family = 'Arial, sans-serif' }) {
    const k = 4, c = AT.canvas(10, 10), x = c.getContext('2d'); const font = `${bold ? 'bold ' : ''}${size * k}px ${family}`;
    x.font = font; const lines = String(text).split('\n'); const w = Math.max(...lines.map(l => x.measureText(l).width)) + 4 * k; const lh = size * k * 1.25;
    c.width = Math.ceil(w); c.height = Math.ceil(lh * lines.length + size * k * 0.3);
    x.font = font; x.fillStyle = color; x.textBaseline = 'top'; lines.forEach((l, i) => x.fillText(l, 2 * k, i * lh + size * k * 0.1));
    return { img: await doc.embedPng(new Uint8Array(await (await AT.toBlob(c)).arrayBuffer())), w: c.width / k, h: c.height / k };
  }
  /** Draw text whose top-left is at display (dx,dy). Falls back to an image for non-Latin text. */
  async function drawTextAt(doc, page, g, text, dx, dy, { font, size, color = '#000000', opacity = 1, fallbackFamily }) {
    const lines = String(text).split('\n'); const lh = size * 1.2;
    if (canEncode(font, lines.join(' '))) {
      lines.forEach((l, i) => { const [x, y] = g.toUser(dx, dy + size * 0.85 + i * lh); page.drawText(l, { x, y, size, font, color: hex2rgb(color), opacity, rotate: g.rot }); });
    } else {
      const t = await textPng(doc, text, { size, color, family: fallbackFamily });
      const [x, y] = g.toUser(dx, dy + t.h); page.drawImage(t.img, { x, y, width: t.w, height: t.h, opacity, rotate: g.rot });
    }
  }
  const textWidth = (font, s, size) => canEncode(font, s) ? font.widthOfTextAtSize(s, size) : s.length * size * 0.55;

  // =========================================================== visual editor (edit / sign / redact)
  const EDIT_TOOLS = {
    'edit-pdf': ['edit', 'text', 'image', 'rect', 'highlight', 'whiteout', 'draw', 'select'],
    'sign-pdf': ['select', 'sig', 'text', 'date'],
    'redact-pdf': ['select', 'redact'],
  };
  const TOOL_META = { edit: ['pen-line', 'Edit text'], select: ['mouse-pointer-click', 'Select'], text: ['type', 'Text'], image: ['image', 'Image'], rect: ['square', 'Box'], highlight: ['highlighter', 'Highlight'],
    whiteout: ['eraser', 'White-out'], draw: ['pencil', 'Draw'], sig: ['signature', 'Signature'], date: ['calendar', 'Date'], redact: ['eye-off', 'Redact area'] };
  for (const slug of Object.keys(EDIT_TOOLS)) AT.tool(slug, root => AT.singleFile(root, { accept: PDF, label: 'a PDF file', onFile: (f, area) => editor(area, slug, f) }));

  async function editor(area, slug, file) {
    const bytes = await bytesOf(file); const js = await AT.openPdf(bytes); const n = js.numPages;
    const objs = []; let tool = slug === 'redact-pdf' ? 'redact' : slug === 'sign-pdf' ? 'sig' : 'edit'; let active = null;
    const st = { color: slug === 'redact-pdf' ? '#000000' : '#1d4ed8', size: 14, stroke: 3 };
    if (slug === 'sign-pdf') st.color = '#0b1f66';
    const tb = h('div', { class: 'toolbar', role: 'toolbar' });
    const btns = {}, label = t => t === 'text' && slug === 'edit-pdf' ? 'Add text' : TOOL_META[t][1];
    for (const t of EDIT_TOOLS[slug]) { btns[t] = h('button', { class: 'btn', type: 'button', html: ic(TOOL_META[t][0]) + `<span${t === 'edit' ? '' : ' class="hide-m"'}> ${label(t)}</span>`, title: label(t), 'aria-label': label(t), onclick: () => setTool(t) }); tb.append(btns[t]); }
    const colorIn = h('input', { type: 'color', class: 'inp', value: st.color, title: 'Color', 'aria-label': 'Color', oninput: () => { st.color = colorIn.value; if (active) { active.color = st.color; paintObj(active); } } });
    const sizeIn = h('select', { class: 'inp', title: 'Font size', 'aria-label': 'Font size', onchange: () => { st.size = +sizeIn.value; if (active && active.type === 'text') { active.size = st.size; paintObj(active); } } }, ...[8, 10, 12, 14, 16, 18, 24, 32, 48, 64].map(s => h('option', { value: s, selected: s === 14 }, s + ' pt')));
    if (slug !== 'redact-pdf') tb.append(colorIn, sizeIn);
    const imgIn = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const delBtn = h('button', { class: 'btn btn-d', type: 'button', html: ic('trash-2'), title: 'Delete selected', 'aria-label': 'Delete selected', onclick: () => active && remove(active) });
    const dupBtn = h('button', { class: 'btn', type: 'button', html: ic('copy') + '<span class="hide-m"> All pages</span>', title: 'Copy selected item to every page', onclick: () => { if (!active) return AT.toast('Select an item first'); for (let p = 0; p < n; p++) if (p !== active.page) addObj({ ...active, page: p, el: null, path: active.path && active.path.slice() }); AT.toast('Copied to all pages'); } });
    tb.append(imgIn, dupBtn, delBtn);

    const info = h('p', { class: 'note' });
    const stage = h('div', { class: 'stage', style: { maxHeight: 'none', overflow: 'visible', touchAction: 'pan-x pan-y pinch-zoom' } });
    const pages = [];
    const saveBtn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('download') + ' ' + (slug === 'redact-pdf' ? 'Apply redactions & download' : slug === 'sign-pdf' ? 'Finish & download' : 'Save PDF') });
    const work = h('div');
    const extra = h('div');
    area.append(extra, tb, info, stage, h('div', { class: 'actbar stick' }, saveBtn), work);

    // signature pad (sign-pdf)
    let sigData = AT.store.get('signature', null);
    if (slug === 'sign-pdf') extra.append(sigPanel());
    if (slug === 'redact-pdf') extra.append(searchPanel(), h('p', { class: 'note', html: ic('shield-check') + ' True redaction: pages you redact are flattened into images, so the hidden text cannot be copied or recovered. Pages without redactions stay unchanged.' }));

    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); renderPg(e.target._p); } }), { rootMargin: '600px' });
    let chain = Promise.resolve();
    for (let i = 0; i < n; i++) {
      const pg = await js.getPage(i + 1); const vp = pg.getViewport({ scale: 1 });
      const p = { i, w: vp.width, h: vp.height, cv: h('canvas', { 'aria-hidden': 'true' }) };
      p.ov = h('div', { class: 'ov' });
      p.wrap = h('div', { class: 'pagewrap', style: { marginBottom: '14px' } }, p.cv, p.ov, h('span', { class: 'num', style: { position: 'absolute', bottom: '-18px', left: 0, right: 0, fontSize: '12px', color: 'var(--muted)', lineHeight: 1 } }, `Page ${i + 1} of ${n}`));
      p.wrap._p = p; pages.push(p); stage.append(p.wrap); io.observe(p.wrap);
      bindPage(p);
    }
    const texts = slug === 'edit-pdf' ? textEditor() : null;
    const fit = () => { const W = Math.min(stage.clientWidth - 24, 920); for (const p of pages) { p.dw = W; p.dh = W * p.h / p.w; p.wrap.style.width = W + 'px'; p.wrap.style.height = p.dh + 'px'; p.cv.style.width = W + 'px'; p.cv.style.height = p.dh + 'px'; } objs.forEach(paintObj); };
    fit(); addEventListener('resize', AT.debounce(fit, 200));
    function renderPg(p) { chain = chain.then(async () => { await AT.renderPage(p.js || js, p.js ? 1 : p.i + 1, { width: Math.min(2, devicePixelRatio || 1) * p.dw, canvas: p.cv }); p.cv.style.width = p.dw + 'px'; p.cv.style.height = p.dh + 'px'; if (texts) await texts.page(p); }).catch(e => console.warn(e)); return chain; }
    if (tool === 'sig' && !sigData) tool = 'select';
    setTool(tool);

    function setTool(t) {
      if (t === 'image') { imgIn.click(); return; }
      if (t === 'sig' && !sigData) { AT.toast('Create your signature first ✍️'); extra.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (t === 'date') { const p = visiblePage(); addObj({ type: 'text', page: p.i, x: 0.6, y: 0.85, text: new Date().toLocaleDateString(), size: st.size, color: st.color }); setTool('select'); return; }
      tool = t; Object.entries(btns).forEach(([k, b]) => b.classList.toggle('on', k === t));
      stage.classList.toggle('edtext', t === 'edit'); if (texts && t !== 'edit') texts.close();
      info.innerHTML = ic('info') + ' ' + ({ edit: 'Tap a line of text to change it. For new text on an empty spot, choose Add text.', select: 'Drag items to move them; drag the round handle to resize.', text: 'Click anywhere on a page to add text, then type.', rect: 'Drag on the page to draw a box.', highlight: 'Drag over text to highlight it.', whiteout: 'Drag over content to cover it with white.', draw: 'Draw freehand with your mouse or finger.', sig: 'Click on a page where your signature should go.', redact: 'Drag over anything you want to permanently remove. Redacted pages are flattened.' }[t] || '');
      stage.style.cursor = t === 'select' || t === 'edit' ? 'default' : 'crosshair';
      pages.forEach(p => { p.ov.style.touchAction = t === 'select' || t === 'edit' ? 'auto' : 'none'; });
    }
    imgIn.addEventListener('change', async () => {
      const f = imgIn.files[0]; imgIn.value = ''; if (!f) return;
      const img = await AT.loadImage(f); const c = AT.canvas(img.naturalWidth, img.naturalHeight); c.getContext('2d').drawImage(img, 0, 0);
      const p = visiblePage(); const ar = img.naturalHeight / img.naturalWidth; const w = 0.35; const hh = w * ar * p.w / p.h;
      addObj({ type: 'image', page: p.i, x: 0.3, y: 0.3, w, h: hh, src: c.toDataURL('image/png') }); setTool('select');
    });
    function visiblePage() { const mid = innerHeight / 2; return pages.find(p => { const r = p.wrap.getBoundingClientRect(); return r.top < mid && r.bottom > mid; }) || pages.find(p => p.wrap.getBoundingClientRect().bottom > 0) || pages[0]; }

    function bindPage(p) {
      p.ov.addEventListener('pointerdown', e => {
        if (e.target !== p.ov) return;
        select(null);
        if (tool === 'edit') { texts.miss(p); return; }
        if (tool === 'select') return;
        const r = p.ov.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
        if (tool === 'text') { const o = addObj({ type: 'text', page: p.i, x: fx, y: fy - 0.01, text: '', size: st.size, color: st.color }); setTimeout(() => { const ed = $('[contenteditable]', o.el); ed.focus(); }, 0); e.preventDefault(); return; }
        if (tool === 'sig') { const w = 0.28, ar = sigData.h / sigData.w, hh = w * ar * p.w / p.h; addObj({ type: 'image', sig: true, page: p.i, x: Math.min(fx, 1 - w), y: Math.min(fy, 1 - hh), w, h: hh, src: sigData.src }); setTool('select'); return; }
        e.preventDefault(); p.ov.setPointerCapture(e.pointerId);
        if (tool === 'draw') {
          const o = addObj({ type: 'draw', page: p.i, path: [[fx, fy]], color: st.color, width: st.stroke });
          const mv = ev => { o.path.push([(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height]); paintObj(o); };
          const up = () => { p.ov.removeEventListener('pointermove', mv); p.ov.removeEventListener('pointerup', up); fitPath(o); };
          p.ov.addEventListener('pointermove', mv); p.ov.addEventListener('pointerup', up); return;
        }
        const type = tool; const o = addObj({ type, page: p.i, x: fx, y: fy, w: 0.001, h: 0.001, color: type === 'highlight' ? '#facc15' : type === 'whiteout' ? '#ffffff' : type === 'redact' ? '#000000' : st.color });
        const mv = ev => { const cx = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), cy = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)); o.x = Math.min(fx, cx); o.y = Math.min(fy, cy); o.w = Math.abs(cx - fx); o.h = Math.abs(cy - fy); paintObj(o); };
        const up = () => { p.ov.removeEventListener('pointermove', mv); p.ov.removeEventListener('pointerup', up); if (o.w < 0.005 || o.h < 0.004) remove(o); else select(o); };
        p.ov.addEventListener('pointermove', mv); p.ov.addEventListener('pointerup', up);
      });
    }
    function fitPath(o) { const xs = o.path.map(q => q[0]), ys = o.path.map(q => q[1]); o.x = Math.min(...xs); o.y = Math.min(...ys); o.w = Math.max(0.002, Math.max(...xs) - o.x); o.h = Math.max(0.002, Math.max(...ys) - o.y); o.path = o.path.map(([x, y]) => [(x - o.x) / o.w, (y - o.y) / o.h]); o.fitted = true; paintObj(o); }
    function addObj(o) {
      o.el = h('div', { class: 'obj', tabindex: '0' });
      const handle = h('span', { class: 'h' }); const x = h('button', { class: 'x', type: 'button', 'aria-label': 'Delete', onclick: e => { e.stopPropagation(); remove(o); } }, '×');
      if (o.type === 'text') { const ed = h('div', { contenteditable: 'true', spellcheck: 'false', text: o.text }); ed.addEventListener('input', () => { o.text = ed.innerText; }); ed.addEventListener('blur', () => { if (!o.text.trim()) remove(o); }); o.el.append(ed); }
      else if (o.type === 'image') o.el.append(h('img', { src: o.src, alt: '' }));
      else if (o.type === 'draw') o.el.append(h('canvas', { style: { width: '100%', height: '100%', display: 'block', pointerEvents: 'none' } }));
      o.el.append(x); if (o.type !== 'text' && o.type !== 'draw') o.el.append(handle);
      pages[o.page].ov.append(o.el); objs.push(o); paintObj(o); dragify(o, handle); return o;
    }
    function remove(o) { o.el.remove(); objs.splice(objs.indexOf(o), 1); if (active === o) active = null; }
    function select(o) { if (active) active.el.classList.remove('act'); active = o; if (o) { o.el.classList.add('act'); if (o.color) colorIn.value = o.color; } }
    function paintObj(o) {
      const p = pages[o.page]; if (!p.dw) return; const s = p.dw / p.w; const el = o.el;
      el.style.left = o.x * 100 + '%'; el.style.top = o.y * 100 + '%';
      if (o.type === 'text') { const ed = el.firstChild; ed.style.fontSize = o.size * s + 'px'; ed.style.color = o.color; ed.style.fontFamily = 'Helvetica, Arial, sans-serif'; el.style.width = ''; el.style.height = ''; return; }
      el.style.width = o.w * 100 + '%'; el.style.height = o.h * 100 + '%';
      if (o.type === 'rect') { el.style.border = `${Math.max(1, 2 * s)}px solid ${o.color}`; el.style.background = 'transparent'; }
      if (o.type === 'highlight') el.style.background = 'rgba(250,204,21,.4)';
      if (o.type === 'whiteout') { el.style.background = '#fff'; el.style.boxShadow = '0 0 0 1px #ddd'; }
      if (o.type === 'redact') el.style.background = 'rgba(0,0,0,.85)';
      if (o.type === 'draw') {
        const c = el.querySelector('canvas'); const W = Math.max(1, o.w * p.dw), H = Math.max(1, o.h * p.dh); c.width = W * 2; c.height = H * 2; const x = c.getContext('2d'); x.scale(2, 2);
        x.strokeStyle = o.color; x.lineWidth = o.width * s; x.lineCap = x.lineJoin = 'round'; x.beginPath();
        o.path.forEach(([px, py], i) => { const X = o.fitted ? px * W : (px - o.x) / (o.w || 1) * W, Y = o.fitted ? py * H : (py - o.y) / (o.h || 1) * H; i ? x.lineTo(X, Y) : x.moveTo(X, Y); });
        if (!o.fitted) { x.setTransform(1, 0, 0, 1, 0, 0); c.width = p.dw * 2; c.height = p.dh * 2; el.style.left = '0'; el.style.top = '0'; el.style.width = '100%'; el.style.height = '100%'; const y = c.getContext('2d'); y.scale(2, 2); y.strokeStyle = o.color; y.lineWidth = o.width * s; y.lineCap = y.lineJoin = 'round'; y.beginPath(); o.path.forEach(([px, py], i) => i ? y.lineTo(px * p.dw, py * p.dh) : y.moveTo(px * p.dw, py * p.dh)); y.stroke(); }
        else x.stroke();
      }
    }
    function dragify(o, handle) {
      o.el.addEventListener('pointerdown', e => {
        if (e.target.closest('.x')) return;
        const editing = e.target.closest('[contenteditable]') && document.activeElement === e.target.closest('[contenteditable]');
        select(o); if (editing) return;
        const p = pages[o.page], r = p.ov.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = o.x, oy = o.y, ow = o.w, oh = o.h;
        const resize = e.target === handle; let moved = false;
        e.preventDefault(); o.el.setPointerCapture(e.pointerId);
        const mv = ev => {
          const dx = (ev.clientX - sx) / r.width, dy = (ev.clientY - sy) / r.height; if (Math.abs(dx) + Math.abs(dy) > 0.002) moved = true;
          if (resize) { o.w = Math.max(0.01, ow + dx); o.h = o.type === 'image' ? o.w * oh / ow : Math.max(0.005, oh + dy); }
          else { o.x = Math.min(1 - 0.01, Math.max(-0.05, ox + dx)); o.y = Math.min(1 - 0.01, Math.max(-0.02, oy + dy)); }
          paintObj(o);
        };
        const up = () => { o.el.removeEventListener('pointermove', mv); o.el.removeEventListener('pointerup', up); if (!moved && o.type === 'text') { const ed = $('[contenteditable]', o.el); ed.focus(); } };
        o.el.addEventListener('pointermove', mv); o.el.addEventListener('pointerup', up);
      });
      o.el.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && !e.target.closest('[contenteditable]')) { e.preventDefault(); remove(o); } });
    }

    // ---------------------------------------------------------------- change text that is already in the PDF (engine: pdf-text.js)
    function textEditor() {
      const T = AT.pdfText, S = pages.map(() => ({ edits: new Map() })); let src = null, box = null, seq = 0, told = false;
      const whole = () => src || (src = AT.pdfLib(bytes).catch(e => { src = null; throw e; }));
      const single = async i => S[i].one || (S[i].one = await (async () => { const d = await AT.newPdf(), [pg] = await d.copyPages(await whole(), [i]); d.addPage(pg); return d.save({ useObjectStreams: false }); })());
      const why = { scan: ['This page is a scan (a picture), so its text cannot be changed.', '/tools/ocr-pdf', 'Make it editable with OCR PDF'], none: ['No text was found on this page. It is probably a scan or a picture.', '/tools/ocr-pdf', 'Read the text with OCR PDF'], odd: ['The text on this page is stored in an unusual way and cannot be changed directly. Use White-out, then Add text.'] };
      const list = i => [...S[i].edits.values()];

      async function read(p) {
        const s = S[p.i]; if (s.lines) return;
        const jp = await js.getPage(p.i + 1), one = await PDFLibLoad(await single(p.i)); s.list = await T.shows(jp);
        const r = T.analyze(one.getPage(0), s.list); T.learn(r.ops); s.lines = r.lines; s.status = r.status; s.vp = jp.getViewport({ scale: 1 });
        for (const l of r.lines) {
          const o = l.o, pt = (a, b) => s.vp.convertToViewportPoint(a * o.u[0] - o.base * o.u[1] + b * o.up[0], a * o.u[1] + o.base * o.u[0] + b * o.up[1]);
          const [x, y] = pt(l.i0, o.em * 0.95), [x2, y2] = pt(l.i1, o.em * 0.95), [x3, y3] = pt(l.i0, -o.em * 0.28);
          l.box = { x, y, w: Math.hypot(x2 - x, y2 - y), h: Math.hypot(x3 - x, y3 - y), ang: Math.atan2(y2 - y, x2 - x) * 180 / Math.PI };
          l.el = h('button', { type: 'button', class: 'tline', 'aria-label': 'Edit: ' + l.text.trim(), onclick: () => open(p, l) });
          Object.assign(l.el.style, { left: x / s.vp.width * 100 + '%', top: y / s.vp.height * 100 + '%', width: l.box.w / s.vp.width * 100 + '%', height: l.box.h / s.vp.height * 100 + '%', transform: Math.abs(l.box.ang) > 0.05 ? `rotate(${l.box.ang}deg)` : '' });
          p.ov.prepend(l.el);
        }
        if (p.i === 0 && s.status !== 'ok' && !told) { told = true; miss(p); }
      }
      const PDFLibLoad = b => PDFLib.PDFDocument.load(b, { updateMetadata: false });
      function miss(p) {
        const w = why[S[p.i].status]; if (!w) { close(); return; }
        info.replaceChildren(h('span', { html: ic('info') + ' ' + w[0] + ' ' }), w[1] ? h('a', { href: w[1] }, w[2]) : '');
      }
      /** Colour of the letters in a line, read from the page picture (for words that have to be drawn). */
      function ink(p, l) {
        try {
          const c = p.cv, k = c.width / S[p.i].vp.width, b = l.box, r = b.ang * Math.PI / 180, x = c.getContext('2d'), t = AT.canvas(Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))), y = t.getContext('2d'); void x;
          y.rotate(-r); y.translate(-b.x * k, -b.y * k); y.drawImage(c, 0, 0);
          const d = y.getImageData(0, 0, t.width, t.height).data, n = new Map(); for (let i = 0; i < d.length; i += 4) { const q = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4; n.set(q, (n.get(q) || 0) + 1); }
          const bg = [...n].sort((a, z) => z[1] - a[1])[0][0], B = [(bg >> 8) * 17, (bg >> 4 & 15) * 17, (bg & 15) * 17]; let best = -1, o = [0, 0, 0];
          for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i] - B[0]) + Math.abs(d[i + 1] - B[1]) + Math.abs(d[i + 2] - B[2]); if (v > best) { best = v; o = [d[i], d[i + 1], d[i + 2]]; } }
          return '#' + o.map(v => (v + 256).toString(16).slice(1)).join('');
        } catch { return '#000000'; }
      }
      async function preview(p) {
        const s = S[p.i]; let r = null;
        if (s.edits.size) { const d = await PDFLibLoad(await single(p.i)); r = await T.apply(d, d.getPage(0), s.list, list(p.i)); const b = await d.save({ useObjectStreams: false }), old = p.js; p.js = await AT.openPdf(b); if (old) old.destroy(); }
        else if (p.js) { p.js.destroy(); p.js = null; }
        await renderPg(p); return r;
      }
      function close() { if (box) { box.el.remove(); box.l.el.classList.remove('on'); box.p.wrap.style.zIndex = ''; box = null; } }
      function open(p, l) {
        close(); const s = S[p.i], was = s.edits.get(l.id);
        if (l.rtl) return AT.toast('Arabic, Hebrew and Urdu lines cannot be changed in place yet. Use White-out, then Add text.', 'err');
        if (l.garbled) return AT.toast('This PDF does not say which letters this line contains, so it cannot be changed. Use White-out, then Add text.', 'err');
        const color = was ? was.color : ink(p, l), inp = h('input', { class: 'inp', type: 'text', value: was ? was.text : l.text, 'aria-label': 'Text of this line', spellcheck: 'false', autocomplete: 'off', style: { fontFamily: T.cssFamily(l.o.font) } });
        const note = h('p', { class: 'note', 'aria-live': 'polite' }), al = h('select', { class: 'inp', 'aria-label': 'Which side stays in place', title: 'Which side stays in place' }, ...[['left', 'Keep left side'], ['center', 'Keep centred'], ['right', 'Keep right side']].map(([v, t]) => h('option', { value: v, selected: v === ((was && was.align) || l.align) }, t)));
        const run = async () => {
          const me = ++seq; if (inp.value === l.text) s.edits.delete(l.id); else s.edits.set(l.id, { id: l.id, text: inp.value, align: al.value, color });
          try {
            const r = ((await preview(p)) || {})[l.id]; if (me !== seq) return;
            note.textContent = !r ? '' : r.wide ? 'This line is now too long for the page. Shorten it.' : r.image ? 'Words in this script are placed as a sharp picture: they look right, but cannot be selected.' : r.similar ? 'This PDF’s font does not include every letter you typed, so a similar font is used for those words.' : '';
          } catch (e) { s.edits.delete(l.id); note.textContent = e instanceof AT.UserError ? e.message : 'This change could not be applied.'; console.warn(e); }
        };
        let last = Promise.resolve(); const queue = () => (last = last.then(run)), live = AT.debounce(queue, 250);
        const done = () => { queue(); close(); }, undo = () => { inp.value = l.text; al.value = l.align; queue(); inp.focus(); }, cancel = () => { inp.value = was ? was.text : l.text; al.value = (was && was.align) || l.align; done(); };
        const el = h('div', { class: 'tedit', role: 'dialog', 'aria-label': 'Edit text' }, inp, h('div', { class: 'row' }, h('button', { class: 'btn btn-p btn-s', type: 'button', html: ic('check') + ' Done', onclick: done }), h('button', { class: 'btn btn-s', type: 'button', onclick: undo }, 'Original'), h('button', { class: 'btn btn-s btn-d', type: 'button', html: ic('trash-2'), title: 'Delete this line', 'aria-label': 'Delete this line', onclick: () => { inp.value = ''; done(); } }), al), note);
        inp.addEventListener('input', live); al.addEventListener('change', queue);
        el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target === inp) { e.preventDefault(); done(); } else if (e.key === 'Escape') cancel(); });
        el.addEventListener('pointerdown', e => e.stopPropagation());
        l.el.classList.add('on'); p.ov.append(el); box = { el, l, p }; p.wrap.style.zIndex = 1;
        const b = l.el.getBoundingClientRect(), o = p.ov.getBoundingClientRect(), w = Math.min(o.width, 480); el.style.width = w + 'px'; el.style.left = Math.max(0, Math.min(o.width - w, b.left - o.left)) + 'px'; el.style.top = b.bottom - o.top + 6 + 'px';
        inp.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' });
      }
      return {
        page: p => read(p).catch(e => { console.warn(e); S[p.i].lines = []; S[p.i].status = 'odd'; }), close, miss,
        async save(doc, prog) {
          close(); const L = doc.getPages(), todo = S.map((s, i) => i).filter(i => S[i].edits.size); if (!todo.length) return;
          for (const [k, i] of todo.entries()) { prog.set(k / todo.length, `Changing text on page ${i + 1}…`); await AT.tick(); await T.apply(doc, L[i], S[i].list, list(i)); }
          T.sweep(doc);
        },
      };
    }

    function sigPanel() {
      const pad = h('canvas', { style: { width: '100%', height: '170px', background: '#fff', borderRadius: '12px', border: '1px solid var(--line2)', touchAction: 'none', cursor: 'crosshair' } });
      const typed = h('input', { class: 'inp', placeholder: 'Type your name', style: { fontSize: '20px' } });
      const fontSel = h('select', { class: 'inp' }, ...[['"Segoe Script","Brush Script MT","Lucida Handwriting",cursive', 'Script'], ['"Bradley Hand","Comic Sans MS",cursive', 'Hand'], ['Georgia,"Times New Roman",serif', 'Formal']].map(([v, l]) => h('option', { value: v }, l)));
      const upIn = h('input', { type: 'file', accept: 'image/*', class: 'inp' });
      const prev = h('div', { class: 'qrprev', style: { minHeight: '90px' } });
      const showPrev = () => { prev.replaceChildren(sigData ? h('img', { src: sigData.src, alt: 'Your signature', style: { maxHeight: '80px' } }) : h('span', { class: 'muted' }, 'No signature yet')); };
      let mode = 'draw';
      const tabs = h('div', { class: 'tabs' }); const panes = {};
      for (const [k, l] of [['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload']]) tabs.append(h('button', { type: 'button', class: k === 'draw' ? 'on' : '', onclick: e => { mode = k; $$('button', tabs).forEach(b => b.classList.toggle('on', b === e.currentTarget)); Object.entries(panes).forEach(([pk, pe]) => { pe.hidden = pk !== k; }); if (k === 'draw') setupPad(); } }, l));
      panes.draw = h('div', null, pad, h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn btn-s', type: 'button', onclick: () => setupPad() }, 'Clear')));
      panes.type = h('div', { hidden: true }, h('div', { class: 'opts' }, typed, fontSel));
      panes.upload = h('div', { hidden: true }, upIn, h('p', { class: 'note' }, 'A photo of your signature on white paper works — the white background is removed automatically.'));
      let drawn = false;
      const setupPad = () => { const r = pad.getBoundingClientRect(); pad.width = Math.max(300, r.width * 2); pad.height = 340; const x = pad.getContext('2d'); x.clearRect(0, 0, pad.width, pad.height); x.lineWidth = 5; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = colorIn.value || '#0b1f66'; drawn = false; };
      pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(), x = pad.getContext('2d'); const P = ev => [(ev.clientX - r.left) * pad.width / r.width, (ev.clientY - r.top) * pad.height / r.height]; x.strokeStyle = colorIn.value; x.beginPath(); x.moveTo(...P(e)); const mv = ev => { x.lineTo(...P(ev)); x.stroke(); drawn = true; }; const up = () => { pad.removeEventListener('pointermove', mv); pad.removeEventListener('pointerup', up); }; pad.addEventListener('pointermove', mv); pad.addEventListener('pointerup', up); });
      const save = async () => {
        let c;
        if (mode === 'draw') { if (!drawn) return AT.toast('Draw your signature first', 'err'); c = trim(pad); }
        else if (mode === 'type') { if (!typed.value.trim()) return AT.toast('Type your name first', 'err'); c = AT.canvas(900, 220); const x = c.getContext('2d'); x.font = `72px ${fontSel.value}`; x.fillStyle = colorIn.value; x.textBaseline = 'middle'; x.fillText(typed.value, 20, 110); c = trim(c); }
        else { const f = upIn.files[0]; if (!f) return AT.toast('Choose an image first', 'err'); const img = await AT.loadImage(f); c = AT.canvas(img.naturalWidth, img.naturalHeight); const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3; if (l > 200) d.data[i + 3] = 0; else d.data[i + 3] = Math.min(255, (255 - l) * 1.6); } x.putImageData(d, 0, 0); c = trim(c); }
        sigData = { src: c.toDataURL('image/png'), w: c.width, h: c.height }; AT.store.set('signature', sigData); showPrev(); setTool('sig'); AT.toast('Signature ready — click on the page to place it');
      };
      const box = h('div', { class: 'two', style: { marginBottom: '14px' } },
        h('div', null, h('p', { class: 'lbl' }, '1 · Create your signature'), tabs, panes.draw, panes.type, panes.upload, h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn btn-p', type: 'button', html: ic('check') + ' Use this signature', onclick: save }))),
        h('div', null, h('p', { class: 'lbl' }, '2 · Your saved signature'), prev, h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn', type: 'button', html: ic('signature') + ' Place on page', onclick: () => setTool('sig') }), h('button', { class: 'btn btn-g', type: 'button', onclick: () => { sigData = null; AT.store.set('signature', null); showPrev(); } }, 'Forget'))));
      setTimeout(setupPad, 50); showPrev();
      return box;
    }
    function trim(c) {
      const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let x1 = c.width, y1 = c.height, x2 = 0, y2 = 0;
      for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) if (d[(y * c.width + xx) * 4 + 3] > 10) { if (xx < x1) x1 = xx; if (xx > x2) x2 = xx; if (y < y1) y1 = y; if (y > y2) y2 = y; }
      if (x2 <= x1) return c; const o = AT.canvas(x2 - x1 + 8, y2 - y1 + 8); o.getContext('2d').drawImage(c, x1 - 4, y1 - 4, o.width, o.height, 0, 0, o.width, o.height); return o;
    }
    function searchPanel() {
      const q = h('input', { class: 'inp', placeholder: 'Text to find and redact, e.g. a name', style: { flex: 1, minWidth: '180px' } });
      const preset = h('select', { class: 'inp', style: { width: 'auto' } }, h('option', { value: '' }, 'or a pattern…'), h('option', { value: 'email' }, 'Email addresses'), h('option', { value: 'phone' }, 'Phone numbers'), h('option', { value: 'num' }, 'Long numbers (IDs, cards, accounts)'), h('option', { value: 'url' }, 'Web links'));
      const go = h('button', { class: 'btn', type: 'button', html: ic('search') + ' Find & mark', onclick: async () => {
        const pats = { email: /[\w.+-]+@[\w-]+\.[\w.]+/g, phone: /\+?\d[\d\s().-]{7,}\d/g, num: /\d[\d\s-]{6,}\d/g, url: /https?:\/\/\S+|www\.\S+/g };
        const re = preset.value ? pats[preset.value] : q.value.trim() ? new RegExp(q.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null;
        if (!re) return AT.toast('Type a word or pick a pattern', 'err');
        let found = 0; const mx = AT.canvas(1, 1).getContext('2d');
        for (const p of pages) {
          const pg = await js.getPage(p.i + 1), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
          for (const it of tc.items) {
            if (!it.str) continue; re.lastIndex = 0; let m;
            const [a, b, c, d, e, f] = it.transform; const size = Math.hypot(c, d) || 10, ang = Math.atan2(b, a), cos = Math.cos(ang), sin = Math.sin(ang);
            // proportional offsets: measure with a similar font, then scale to the item's real width
            const st = tc.styles[it.fontName] || {}; mx.font = `100px ${st.fontFamily || 'sans-serif'}`;
            const k = it.width / (mx.measureText(it.str).width || 1);
            while ((m = re.exec(it.str))) {
              const pad = size * 0.25, o0 = mx.measureText(it.str.slice(0, m.index)).width * k - pad, o1 = o0 + mx.measureText(m[0]).width * k + 2 * pad;
              const pts = [[o0, -size * 0.3], [o1, -size * 0.3], [o0, size * 1.05], [o1, size * 1.05]].map(([u, v]) => vp.convertToViewportPoint(e + u * cos - v * sin, f + u * sin + v * cos));
              const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), X = Math.min(...xs), Y = Math.min(...ys);
              addObj({ type: 'redact', page: p.i, x: X / vp.width, y: Y / vp.height, w: (Math.max(...xs) - X) / vp.width, h: (Math.max(...ys) - Y) / vp.height, color: '#000000' }); found++;
              if (!m[0].length) re.lastIndex++;
            }
          }
        }
        AT.toast(found ? `Marked ${found} match${found > 1 ? 'es' : ''} — review, then apply` : 'No matches found', found ? '' : 'err');
      } });
      return h('div', { class: 'row', style: { marginBottom: '12px' } }, q, preset, go);
    }

    saveBtn.addEventListener('click', async () => {
      work.replaceChildren(); saveBtn.disabled = true; const prog = AT.progress(work);
      try {
        const doc = await AT.pdfLib(bytes); const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
        const pagesL = doc.getPages();
        if (slug === 'redact-pdf') {
          const red = [...new Set(objs.filter(o => o.type === 'redact').map(o => o.page))];
          if (!red.length) throw new AT.UserError('Mark at least one area to redact.');
          for (const [k, pi] of red.entries()) {
            prog.set(k / red.length, `Redacting page ${pi + 1}…`);
            const c = await AT.renderPage(js, pi + 1, { scale: 200 / 72 }); const x = c.getContext('2d'); x.fillStyle = '#000';
            for (const o of objs.filter(q => q.page === pi && q.type === 'redact')) x.fillRect(o.x * c.width, o.y * c.height, o.w * c.width, o.h * c.height);
            const img = await doc.embedPng(new Uint8Array(await (await AT.toBlob(c, 'image/png')).arrayBuffer()));
            const p = pages[pi]; doc.removePage(pi); const np = doc.insertPage(pi, [p.w, p.h]); np.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
          }
          try { const info = doc.getInfoDict(); for (const k of info.keys()) info.delete(k); doc.catalog.delete(PDFLib.PDFName.of('Metadata')); } catch { /* */ }
        } else {
          if (texts) await texts.save(doc, prog);
          for (const [k, o] of objs.entries()) {
            prog.set(k / Math.max(1, objs.length), 'Writing changes…');
            const page = pagesL[o.page], g = geo(page), dx = o.x * g.DW, dy = o.y * g.DH, dw = (o.w || 0) * g.DW, dh = (o.h || 0) * g.DH;
            if (o.type === 'text') { if (o.text.trim()) await drawTextAt(doc, page, g, o.text, dx, dy, { font, size: o.size, color: o.color }); }
            else if (o.type === 'image') { const img = await doc.embedPng(await fetch(o.src).then(r => r.arrayBuffer())); const [x, y] = g.toUser(dx, dy + dh); page.drawImage(img, { x, y, width: dw, height: dh, rotate: g.rot }); }
            else if (o.type === 'rect') page.drawRectangle({ ...g.rect(dx, dy, dw, dh), borderColor: hex2rgb(o.color), borderWidth: 2 });
            else if (o.type === 'highlight') page.drawRectangle({ ...g.rect(dx, dy, dw, dh), color: PDFLib.rgb(0.98, 0.8, 0.08), opacity: 0.4, blendMode: PDFLib.BlendMode.Multiply });
            else if (o.type === 'whiteout') page.drawRectangle({ ...g.rect(dx, dy, dw, dh), color: PDFLib.rgb(1, 1, 1) });
            else if (o.type === 'draw') { const pts = o.path.map(([px, py]) => g.toUser(dx + px * dw, dy + py * dh)); const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${(-y).toFixed(2)}`).join(' '); page.drawSvgPath(path, { x: 0, y: 0, borderColor: hex2rgb(o.color), borderWidth: o.width, borderLineCap: PDFLib.LineCapStyle.Round }); }
          }
        }
        prog.done();
        const suffix = { 'edit-pdf': 'edited', 'sign-pdf': 'signed', 'redact-pdf': 'redacted' }[slug];
        AT.results(work, [{ name: `${base(file)}-${suffix}.pdf`, blob: await AT.savePdf(doc) }]);
      } catch (e) { prog.done(); AT.showError(work, e); } finally { saveBtn.disabled = false; }
    });
  }

  // =========================================================== CROP (visual + auto-trim)
  AT.tool('crop-pdf', root => AT.singleFile(root, { accept: PDF, label: 'a PDF file', onFile: async (file, area) => {
    const bytes = await bytesOf(file); const js = await AT.openPdf(bytes); const n = js.numPages; let cur = 1; let box = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
    const cv = h('canvas'); const sel = h('div', { class: 'selbox' }); const wrap = h('div', { class: 'pagewrap' }, cv, sel);
    const corners = ['nw', 'ne', 'sw', 'se'].map(k => { const e = h('span', { class: 'h', 'data-k': k, style: { [k[0] === 'n' ? 'top' : 'bottom']: '-9px', [k[1] === 'w' ? 'left' : 'right']: '-9px', cursor: k === 'nw' || k === 'se' ? 'nwse-resize' : 'nesw-resize', touchAction: 'none' } }); sel.append(e); return e; });
    void corners;
    const info = h('span', { class: 'muted' });
    const prev = h('button', { class: 'btn btn-s', type: 'button', html: ic('chevron-left'), 'aria-label': 'Previous page', onclick: () => { if (cur > 1) { cur--; draw(); } } });
    const next = h('button', { class: 'btn btn-s', type: 'button', html: ic('chevron-right'), 'aria-label': 'Next page', onclick: () => { if (cur < n) { cur++; draw(); } } });
    const opts = AT.fields([{ n: 'apply', t: 'seg', l: 'Apply crop to', v: 'all', o: [['all', 'All pages'], ['cur', 'This page only'], ['auto', 'Auto-trim every page']] }]);
    const autoBtn = h('button', { class: 'btn', type: 'button', html: ic('wand-sparkles') + ' Auto-detect margins', onclick: async () => { box = await autoBox(cur); paint(); } });
    const btn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('crop') + ' Crop PDF' }); const work = h('div');
    area.append(h('div', { class: 'toolbar' }, prev, info, next, autoBtn), h('div', { class: 'stage' }, wrap), opts.el, h('div', { class: 'actbar stick' }, btn), work);
    async function draw() { info.textContent = `Page ${cur} / ${n}`; const W = Math.min(area.clientWidth - 40, 720); await AT.renderPage(js, cur, { width: W * Math.min(2, devicePixelRatio || 1), canvas: cv }); cv.style.width = W + 'px'; cv.style.height = W * cv.height / cv.width + 'px'; paint(); }
    function paint() { Object.assign(sel.style, { left: box.x * 100 + '%', top: box.y * 100 + '%', width: box.w * 100 + '%', height: box.h * 100 + '%' }); }
    async function autoBox(pn) {
      const c = await AT.renderPage(js, pn, { width: 500 }); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x1 = c.width, y1 = c.height, x2 = 0, y2 = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; } }
      if (x2 <= x1) return { x: 0, y: 0, w: 1, h: 1 };
      const pad = 8; x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad); x2 = Math.min(c.width, x2 + pad); y2 = Math.min(c.height, y2 + pad);
      return { x: x1 / c.width, y: y1 / c.height, w: (x2 - x1) / c.width, h: (y2 - y1) / c.height };
    }
    sel.addEventListener('pointerdown', e => {
      e.preventDefault(); sel.setPointerCapture(e.pointerId); const r = wrap.getBoundingClientRect(); const k = e.target.dataset.k; const s = { ...box }, sx = e.clientX, sy = e.clientY;
      const mv = ev => { const dx = (ev.clientX - sx) / r.width, dy = (ev.clientY - sy) / r.height; let { x, y, w, h: hh } = s;
        if (!k) { x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - hh, Math.max(0, y + dy)); }
        else { if (k.includes('w')) { x = Math.min(s.x + s.w - 0.05, Math.max(0, s.x + dx)); w = s.x + s.w - x; } if (k.includes('e')) w = Math.min(1 - s.x, Math.max(0.05, s.w + dx)); if (k.includes('n')) { y = Math.min(s.y + s.h - 0.05, Math.max(0, s.y + dy)); hh = s.y + s.h - y; } if (k.includes('s')) hh = Math.min(1 - s.y, Math.max(0.05, s.h + dy)); }
        box = { x, y, w, h: hh }; paint(); };
      const up = () => { sel.removeEventListener('pointermove', mv); sel.removeEventListener('pointerup', up); };
      sel.addEventListener('pointermove', mv); sel.addEventListener('pointerup', up);
    });
    await draw();
    btn.addEventListener('click', async () => {
      work.replaceChildren(); btn.disabled = true; const prog = AT.progress(work);
      try {
        const doc = await AT.pdfLib(bytes); const mode = opts.get().apply; const list = doc.getPages();
        for (const [i, page] of list.entries()) {
          if (mode === 'cur' && i !== cur - 1) continue;
          prog.set(i / list.length, `Cropping page ${i + 1}…`);
          const b = mode === 'auto' ? await autoBox(i + 1) : box; const g = geo(page); const r = g.rect(b.x * g.DW, b.y * g.DH, b.w * g.DW, b.h * g.DH);
          page.setCropBox(r.x, r.y, r.width, r.height); page.setMediaBox(r.x, r.y, r.width, r.height); page.setTrimBox(r.x, r.y, r.width, r.height); page.setBleedBox(r.x, r.y, r.width, r.height);
        }
        prog.done(); AT.results(work, [{ name: base(file) + '-cropped.pdf', blob: await AT.savePdf(doc) }]);
      } catch (e) { prog.done(); AT.showError(work, e); } finally { btn.disabled = false; }
    });
  } }));

  // =========================================================== WATERMARK
  const POS9 = [['tl', '↖ Top left'], ['tc', '↑ Top'], ['tr', '↗ Top right'], ['ml', '← Left'], ['c', '● Center'], ['mr', '→ Right'], ['bl', '↙ Bottom left'], ['bc', '↓ Bottom'], ['br', '↘ Bottom right']];
  AT.tool('watermark-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Add watermark', actionIcon: 'stamp',
    fields: [
      { n: 'kind', t: 'seg', l: 'Watermark type', v: 'text', o: [['text', 'Text'], ['image', 'Image / logo']] },
      { n: 'text', t: 'text', l: 'Watermark text', v: 'CONFIDENTIAL', show: v => v.kind === 'text' },
      { n: 'img', t: 'file', l: 'Logo image (PNG/JPG)', show: v => v.kind === 'image' },
      { n: 'layout', t: 'seg', l: 'Layout', v: 'single', o: [['single', 'Single'], ['tile', 'Tiled']] },
      { n: 'pos', t: 'select', l: 'Position', v: 'c', o: POS9, show: v => v.layout === 'single' },
      { n: 'size', t: 'number', l: 'Font size / logo width (%)', v: 56, min: 4 },
      { n: 'color', t: 'color', l: 'Color', v: '#e11d48', show: v => v.kind === 'text' },
      { n: 'opacity', t: 'range', l: 'Opacity', v: 30, min: 5, max: 100, u: '%' },
      { n: 'angle', t: 'select', l: 'Rotation', v: '45', o: [['0', '0°'], ['30', '30°'], ['45', '45°'], ['-45', '−45°'], ['90', '90°']] },
      { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' },
      { n: 'under', t: 'check', l: 'Bold text', v: true, show: v => v.kind === 'text' },
    ],
    async run(items, o, prog, api) {
      const fileIn = api.fields.ctrl('img'); const logoFile = fileIn.files && fileIn.files[0];
      if (o.kind === 'image' && !logoFile) throw new AT.UserError('Choose a logo image first.');
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Watermarking ${it.file.name}…`);
        const doc = await AT.pdfLib(await bytesOf(it.file)); const font = await doc.embedFont(o.under ? PDFLib.StandardFonts.HelveticaBold : PDFLib.StandardFonts.Helvetica);
        let img = null, txtImg = null;
        if (o.kind === 'image') { const b = new Uint8Array(await logoFile.arrayBuffer()); img = /png/i.test(logoFile.type) ? await doc.embedPng(b) : await doc.embedJpg(b).catch(async () => { const im = await AT.loadImage(logoFile); const c = AT.canvas(im.naturalWidth, im.naturalHeight); c.getContext('2d').drawImage(im, 0, 0); return doc.embedPng(new Uint8Array(await (await AT.toBlob(c)).arrayBuffer())); }); }
        else if (!canEncode(font, o.text)) txtImg = await textPng(doc, o.text, { size: o.size, color: o.color, bold: o.under });
        const list = AT.parsePages(o.pages, doc.getPageCount());
        for (const pi of list) {
          const page = doc.getPage(pi - 1), g = geo(page);
          let w, hh;
          if (img) { w = g.DW * Math.min(100, o.size) / 100; hh = w * img.height / img.width; }
          else if (txtImg) { w = txtImg.w; hh = txtImg.h; }
          else { w = font.widthOfTextAtSize(o.text, o.size); hh = o.size * 0.72; }
          const ang = +o.angle; const rad = ang * Math.PI / 180;
          const spots = [];
          if (o.layout === 'tile') { const stepX = w * Math.abs(Math.cos(rad)) + hh * 3 + 40, stepY = w * Math.abs(Math.sin(rad)) + hh * 3 + 40; for (let y = -stepY / 2; y < g.DH + stepY; y += stepY) for (let x = -stepX / 2 + ((y / stepY) % 2 ? stepX / 2 : 0); x < g.DW + stepX; x += stepX) spots.push([x, y]); }
          else { const m = 36, ax = o.pos[1] === 'l' ? m + w / 2 : o.pos[1] === 'r' ? g.DW - m - w / 2 : g.DW / 2, ay = o.pos[0] === 't' ? m + hh / 2 + Math.abs(Math.sin(rad)) * w / 2 : o.pos[0] === 'b' ? g.DH - m - hh / 2 - Math.abs(Math.sin(rad)) * w / 2 : g.DH / 2; spots.push([o.pos === 'c' ? g.DW / 2 : o.pos === 'ml' ? m + w / 2 : o.pos === 'mr' ? g.DW - m - w / 2 : ax, ay]); }
          for (const [cx, cy] of spots) {
            // centre (cx,cy) in display space; compute rotated bottom-left anchor
            const ox = cx - (w / 2) * Math.cos(rad) - (hh / 2) * Math.sin(rad), oy = cy + (w / 2) * Math.sin(rad) - (hh / 2) * Math.cos(rad);
            const [ux, uy] = g.toUser(ox, oy + 0); const rot = PDFLib.degrees(g.r + ang);
            const opt = { x: ux, y: uy, opacity: o.opacity / 100, rotate: rot };
            if (img || txtImg) page.drawImage(img || txtImg.img, { ...opt, width: w, height: hh });
            else page.drawText(o.text, { ...opt, size: o.size, font, color: hex2rgb(o.color) });
          }
        }
        res.push({ name: base(it.file) + '-watermarked.pdf', blob: await AT.savePdf(doc) });
      }
      return res;
    },
  }));

  // =========================================================== PAGE NUMBERS & HEADER/FOOTER (shared writer)
  async function stampText(items, prog, getSpots, fontSize, color, pagesStr, skipFirst, suffix) {
    const res = [];
    for (const [k, it] of items.entries()) {
      prog.set(k / items.length, `Processing ${it.file.name}…`);
      const doc = await AT.pdfLib(await bytesOf(it.file)); const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      const total = doc.getPageCount(); const list = AT.parsePages(pagesStr, total);
      for (const pi of list) {
        if (skipFirst && pi === 1) continue;
        const page = doc.getPage(pi - 1), g = geo(page);
        for (const s of getSpots({ n: pi, total, file: it.file, list })) {
          if (!s.text) continue;
          const w = textWidth(font, s.text, fontSize); const m = s.margin;
          const dx = s.align === 'l' ? m : s.align === 'r' ? g.DW - m - w : (g.DW - w) / 2;
          const dy = s.v === 't' ? m : g.DH - m - fontSize;
          await drawTextAt(doc, page, g, s.text, dx, dy, { font, size: fontSize, color });
        }
      }
      res.push({ name: `${base(it.file)}-${suffix}.pdf`, blob: await AT.savePdf(doc) });
    }
    return res;
  }
  AT.tool('add-page-numbers', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Add page numbers', actionIcon: 'list-ordered',
    fields: [
      { n: 'pos', t: 'select', l: 'Position', v: 'bc', o: [['bc', 'Bottom center'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top center'], ['tr', 'Top right'], ['tl', 'Top left'], ['bo', 'Bottom outside (book)']] },
      { n: 'fmt', t: 'select', l: 'Format', v: '{n}', o: [['{n}', '1'], ['Page {n}', 'Page 1'], ['Page {n} of {t}', 'Page 1 of 10'], ['{n} / {t}', '1 / 10'], ['- {n} -', '- 1 -']] },
      { n: 'start', t: 'number', l: 'Start numbering at', v: 1 },
      { n: 'size', t: 'number', l: 'Font size', v: 11, min: 6, max: 48 },
      { n: 'margin', t: 'number', l: 'Distance from edge (mm)', v: 10, min: 2 },
      { n: 'color', t: 'color', l: 'Color', v: '#333333' },
      { n: 'pages', t: 'text', l: 'Pages to number', v: '', ph: 'all' },
      { n: 'skip', t: 'check', l: 'Skip the first page (cover)', v: false },
    ],
    run: (items, o, prog) => stampText(items, prog, ({ n, total, list }) => {
      const idx = o.skip ? n - 2 : list.indexOf(n); const num = o.start + Math.max(0, idx); const tot = o.start + (o.skip ? list.filter(p => p !== 1).length : list.length) - 1;
      let align = o.pos[1]; if (o.pos === 'bo') align = n % 2 ? 'r' : 'l';
      return [{ text: o.fmt.replace('{n}', num).replace('{t}', tot), align, v: o.pos[0], margin: o.margin * MM }];
    }, o.size, o.color, o.pages, o.skip, 'numbered'),
  }));
  AT.tool('header-footer-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Add header & footer', actionIcon: 'panel-top',
    fields: [
      { n: 'h', t: 'text', l: 'Header text', v: '{file}', w: 1 }, { n: 'ha', t: 'seg', l: 'Header alignment', v: 'l', o: [['l', 'Left'], ['c', 'Center'], ['r', 'Right']] },
      { n: 'f', t: 'text', l: 'Footer text', v: 'Page {page} of {total}', w: 1 }, { n: 'fa', t: 'seg', l: 'Footer alignment', v: 'r', o: [['l', 'Left'], ['c', 'Center'], ['r', 'Right']] },
      { n: 'size', t: 'number', l: 'Font size', v: 9, min: 6, max: 36 }, { n: 'margin', t: 'number', l: 'Distance from edge (mm)', v: 10, min: 2 },
      { n: 'color', t: 'color', l: 'Color', v: '#444444' }, { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' },
      { n: 'bates', t: 'number', l: 'Bates start number (for {bates})', v: 1, min: 0 },
    ],
    note: `${ic('info')} Variables: <code>{page}</code> <code>{total}</code> <code>{date}</code> <code>{file}</code> <code>{bates}</code> (6-digit number, e.g. ABC{bates} → ABC000001).`,
    run: (items, o, prog) => stampText(items, prog, ({ n, total, file }) => {
      const sub = t => t.replace(/\{page\}/g, n).replace(/\{total\}/g, total).replace(/\{date\}/g, new Date().toLocaleDateString()).replace(/\{file\}/g, AT.baseName(file.name)).replace(/\{bates\}/g, String(o.bates + n - 1).padStart(6, '0'));
      return [{ text: sub(o.h), align: o.ha, v: 't', margin: o.margin * MM }, { text: sub(o.f), align: o.fa, v: 'b', margin: o.margin * MM }];
    }, o.size, o.color, o.pages, false, 'header-footer'),
  }));

  // =========================================================== METADATA
  AT.tool('pdf-metadata-editor', root => AT.singleFile(root, { accept: PDF, label: 'a PDF file', onFile: async (file, area) => {
    const bytes = await bytesOf(file); const doc = await AT.pdfLib(bytes);
    const d2s = d => { if (!d) return ''; const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
    const get = f => { try { return doc[f]() ?? ''; } catch { return ''; } };
    const fields = AT.fields([
      { n: 'title', t: 'text', l: 'Title', v: get('getTitle'), w: 1 }, { n: 'author', t: 'text', l: 'Author', v: get('getAuthor') },
      { n: 'subject', t: 'text', l: 'Subject', v: get('getSubject') }, { n: 'keywords', t: 'text', l: 'Keywords (comma separated)', v: get('getKeywords'), w: 1 },
      { n: 'creator', t: 'text', l: 'Creator (application)', v: get('getCreator') }, { n: 'producer', t: 'text', l: 'Producer', v: get('getProducer') },
      { n: 'created', t: 'datetime-local', l: 'Created', v: d2s(get('getCreationDate') || null) }, { n: 'modified', t: 'datetime-local', l: 'Modified', v: d2s(get('getModificationDate') || null) },
    ]);
    const work = h('div');
    const save = async strip => {
      work.replaceChildren();
      try {
        const o = fields.get();
        if (strip) { const info = doc.getInfoDict(); for (const k of info.keys()) info.delete(k); }
        else {
          doc.setTitle(o.title); doc.setAuthor(o.author); doc.setSubject(o.subject); doc.setKeywords(o.keywords.split(',').map(s => s.trim()).filter(Boolean)); doc.setCreator(o.creator); doc.setProducer(o.producer);
          if (o.created) doc.setCreationDate(new Date(o.created)); if (o.modified) doc.setModificationDate(new Date(o.modified));
        }
        doc.catalog.delete(PDFLib.PDFName.of('Metadata'));
        AT.results(work, [{ name: `${base(file)}${strip ? '-clean' : ''}.pdf`, blob: await AT.savePdf(doc, { useObjectStreams: false }) }], { title: strip ? 'All metadata removed' : 'Metadata updated' });
      } catch (e) { AT.showError(work, e); }
    };
    area.append(h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', null, doc.getPageCount()), h('span', null, 'Pages')), h('div', { class: 'stat' }, h('b', null, AT.fmtBytes(file.size)), h('span', null, 'File size')),
      h('div', { class: 'stat' }, h('b', null, (new TextDecoder().decode(bytes.slice(0, 9)).match(/PDF-(\d\.\d)/) || [])[1] || '?'), h('span', null, 'PDF version'))),
      fields.el, h('div', { class: 'actbar stick' }, h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('check') + ' Save metadata', onclick: () => save(false) }), h('button', { class: 'btn btn-lg', type: 'button', html: ic('eraser') + ' Remove all metadata', onclick: () => save(true) })), work);
  } }));
})();
