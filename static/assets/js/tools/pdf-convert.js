/* PDF conversion tools: to PDF (images, Word, Excel, PowerPoint, HTML, text, Markdown, scan) and from PDF (JPG, PNG, Word, Excel, PowerPoint, text, images) */
(() => {
  const { h, ic, $, $$ } = AT;
  const PDF = '.pdf,application/pdf';
  const IMG = 'image/*,.heic,.heif,.avif,.webp,.bmp,.gif';
  const bytesOf = f => f.arrayBuffer().then(b => new Uint8Array(b));
  const base = f => AT.baseName(f.name);
  const MM = 72 / 25.4, PXMM = 96 / 25.4;
  const PAGE_MM = { a4: [210, 297], letter: [215.9, 279.4], legal: [215.9, 355.6], a3: [297, 420], a5: [148, 210] };
  const PAGE_OPTS = [['a4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['a3', 'A3'], ['a5', 'A5']];
  const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');

  // =================================================================== HTML → paginated PDF (isolated iframe + html2canvas)
  const DOC_CSS = `html,body{margin:0;padding:0;background:#fff;color:#111;font:11pt/1.5 Arial,Helvetica,"Segoe UI",Roboto,"Noto Sans",sans-serif}
  img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%;margin:8px 0}td,th{border:1px solid #bbb;padding:4px 7px;vertical-align:top;text-align:left}
  th{background:#f2f2f5}h1{font-size:22pt;margin:.4em 0 .3em}h2{font-size:17pt;margin:.8em 0 .3em}h3{font-size:13.5pt;margin:.8em 0 .3em}p{margin:0 0 .65em}
  pre,code{font-family:Consolas,"Courier New",monospace;font-size:9.5pt;background:#f4f4f7;border-radius:4px}pre{padding:10px 12px;white-space:pre-wrap;word-break:break-word}code{padding:1px 4px}pre code{padding:0}
  blockquote{margin:.6em 0;padding:.2em 1em;border-left:4px solid #c7c2dd;color:#444}ul,ol{padding-left:1.6em}hr{border:0;border-top:1px solid #ccc;margin:1em 0}a{color:#4338ca}`;
  const SPLIT = /^(TABLE|TBODY|THEAD|TFOOT|UL|OL|DL|DIV|SECTION|ARTICLE|MAIN|BLOCKQUOTE|ASIDE|HEADER|FOOTER|NAV|CENTER|FORM|DETAILS|FIGURE)$/;

  async function frameFor(html, css, widthPx, base = true) {
    const f = h('iframe', { title: 'Document renderer', 'aria-hidden': 'true', tabindex: '-1', style: { position: 'fixed', left: '-12000px', top: '0', width: widthPx + 'px', height: '1200px', border: '0', background: '#fff' } });
    f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${base ? DOC_CSS : 'html,body{margin:0;background:#fff}'}${css || ''}.__pg{display:flow-root;width:${widthPx}px;overflow:hidden}@media print{.__pg{break-after:page}}</style></head><body>${html}</body></html>`;
    const loaded = new Promise(r => { f.onload = r; });
    document.body.append(f); await loaded;
    const doc = f.contentDocument;
    await Promise.all([...doc.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
    try { await doc.fonts.ready; } catch { /* */ }
    return f;
  }
  function paginate(doc, H) {
    let root = doc.body;
    const real = el => [...el.childNodes].filter(n => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim()));
    while (real(root).length === 1 && real(root)[0].nodeType === 1 && SPLIT.test(real(root)[0].tagName) && !/^(TABLE|UL|OL|DL)$/.test(real(root)[0].tagName)) root = real(root)[0];
    const nodes = [...root.childNodes];
    const area = doc.createElement('div'); doc.body.append(area);
    const pages = []; let cur;
    const newPage = () => { cur = root === doc.body ? doc.createElement('div') : root.cloneNode(false); cur.removeAttribute('id'); cur.classList.add('__pg'); cur.style.margin = '0'; cur.style.minHeight = '0'; cur.style.height = 'auto'; cur._filled = false; area.append(cur); pages.push(cur); return cur; };
    const over = () => cur.getBoundingClientRect().height > H + 0.5;
    const cont = parent => {
      const chain = []; for (let e = parent; e && e !== cur; e = e.parentNode) chain.unshift(e);
      newPage(); let t = cur;
      for (const e of chain) { const c = e.cloneNode(false); if (e.tagName === 'TABLE') { const th = [...e.children].find(x => x.tagName === 'THEAD'); if (th) c.append(th.cloneNode(true)); } t.append(c); t = c; }
      return t;
    };
    const add = (parent, n) => {
      if (n.nodeType !== 1 && !(n.nodeType === 3 && n.textContent.trim())) { parent.append(n); return parent; }
      parent.append(n);
      if (!over()) { cur._filled = true; return parent; }
      if (n.nodeType === 1 && SPLIT.test(n.tagName) && real(n).length > 1) {
        n.remove(); let p = n.cloneNode(false); parent.append(p);
        if (n.tagName === 'OL') p._li = 0;
        for (const c of [...n.childNodes]) p = add(p, c);
        return p.parentNode;
      }
      if (cur._filled) { n.remove(); const np = cont(parent); np.append(n); cur._filled = true; return np; }
      cur._filled = true; return parent;
    };
    newPage();
    let p = cur; for (const n of nodes) p = add(p, n);
    if (root !== doc.body) root.remove();
    return pages.filter(pg => pg.textContent.trim() || pg.querySelector('img,svg,canvas,table,hr'));
  }
  /** Render html into a paginated PDF. Returns {blob, frame} (frame kept for printing). */
  async function htmlToPdf(html, { css = '', size = 'a4', orient = 'p', margin = 15, prog, baseCss = true, keepFrame = false } = {}) {
    await AT.load('html2canvas', 'pdflib');
    let [wmm, hmm] = PAGE_MM[size] || PAGE_MM.a4; if (orient === 'l') [wmm, hmm] = [hmm, wmm];
    const W = Math.round((wmm - 2 * margin) * PXMM), H = Math.round((hmm - 2 * margin) * PXMM);
    prog && prog.set(0.1, 'Laying out pages…');
    const f = await frameFor(html, css, W, baseCss);
    try {
      const pages = paginate(f.contentDocument, H);
      if (!pages.length) throw new AT.UserError('There is nothing to convert — the document looks empty.');
      const out = await AT.newPdf();
      for (const [i, pg] of pages.entries()) {
        prog && prog.set(0.15 + 0.8 * i / pages.length, `Rendering page ${i + 1} of ${pages.length}…`);
        const scale = Math.min(2, 4000 / Math.max(W, pg.offsetHeight || H));
        const c = await window.html2canvas(pg, { scale, backgroundColor: '#ffffff', logging: false, useCORS: true, windowWidth: W, imageTimeout: 8000 });
        const jpg = await out.embedJpg(new Uint8Array(await (await AT.toBlob(c, 'image/jpeg', 0.9)).arrayBuffer()));
        const page = out.addPage([wmm * MM, hmm * MM]);
        const cw = (wmm - 2 * margin) * MM, chMax = (hmm - 2 * margin) * MM;
        let dw = cw, dh = cw * c.height / c.width; if (dh > chMax) { dw *= chMax / dh; dh = chMax; }
        page.drawImage(jpg, { x: margin * MM, y: hmm * MM - margin * MM - dh, width: dw, height: dh });
        await AT.tick();
      }
      return { blob: await AT.savePdf(out), frame: f, pages: pages.length };
    } finally { if (!keepFrame) f.remove(); }
  }
  function printFrame(f, size, orient, margin) {
    const st = f.contentDocument.createElement('style');
    st.textContent = `@page{size:${size === 'letter' ? 'letter' : size === 'legal' ? 'legal' : size.toUpperCase()} ${orient === 'l' ? 'landscape' : 'portrait'};margin:${margin}mm}`;
    f.contentDocument.head.append(st); f.contentWindow.focus(); f.contentWindow.print();
  }
  /** Standard "document → PDF" panel with page options and both download + print buttons. */
  function docOptions(extra = []) {
    return AT.fields([
      { n: 'size', t: 'select', l: 'Page size', v: /US|en-US/.test(navigator.language) && navigator.language === 'en-US' ? 'letter' : 'a4', o: PAGE_OPTS },
      { n: 'orient', t: 'seg', l: 'Orientation', v: 'p', o: [['p', 'Portrait'], ['l', 'Landscape']] },
      { n: 'margin', t: 'select', l: 'Margins', v: '15', o: [['0', 'None'], ['8', 'Narrow'], ['15', 'Normal'], ['25', 'Wide']] },
      ...extra]);
  }
  async function docConvert(work, getHtml, opts, name, btn) {
    work.replaceChildren(); btn.disabled = true; const prog = AT.progress(work);
    try {
      const { html, css, baseCss } = await getHtml(prog);
      const o = opts.get();
      const r = await htmlToPdf(html, { css, baseCss, size: o.size, orient: o.orient, margin: +o.margin, prog, keepFrame: true });
      prog.done();
      const printBtn = h('button', { class: 'btn', type: 'button', html: ic('file-text') + ' Print / Save as PDF with selectable text', onclick: () => printFrame(r.frame, o.size, o.orient, +o.margin) });
      AT.results(work, [{ name, blob: r.blob, note: `${r.pages} page${r.pages > 1 ? 's' : ''}` }], { extra: h('p', { class: 'note' }, printBtn) });
      setTimeout(() => r.frame.remove(), 10 * 60e3);
    } catch (e) { prog.done(); AT.showError(work, e); } finally { btn.disabled = false; }
  }

  // =================================================================== IMAGES → PDF
  function jpegOrientation(b) {
    if (b[0] !== 0xFF || b[1] !== 0xD8) return 1;
    let o = 2;
    while (o < b.length - 10) {
      if (b[o] !== 0xFF) return 1;
      const m = b[o + 1], len = (b[o + 2] << 8) | b[o + 3];
      if (m === 0xE1 && b[o + 4] === 0x45 && b[o + 5] === 0x78) {
        const t = o + 10, le = b[t] === 0x49; const r16 = i => le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1];
        const r32 = i => le ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0 : ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
        const ifd = t + r32(t + 4), n = r16(ifd);
        for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (r16(e) === 0x0112) return r16(e + 8); }
        return 1;
      }
      if (m === 0xDA) return 1;
      o += 2 + len;
    }
    return 1;
  }
  async function imagesToPdf(items, o, prog) {
    const out = await AT.newPdf(); const docs = o.out === 'each' ? [] : null;
    const margin = { none: 0, small: 10, big: 20 }[o.margin] * MM;
    for (const [k, it] of items.entries()) {
      prog.set(k / items.length, `Adding ${it.file.name}…`);
      const doc = docs ? await AT.newPdf() : out;
      const raw = await bytesOf(it.file); let img;
      const t = (it.file.type || '').toLowerCase(), e = AT.ext(it.file.name);
      if ((t === 'image/jpeg' || e === 'jpg' || e === 'jpeg') && jpegOrientation(raw) === 1) { try { img = await doc.embedJpg(raw); } catch { img = null; } }
      else if (t === 'image/png' || e === 'png') { try { img = await doc.embedPng(raw); } catch { img = null; } }
      if (!img) {
        const el = it.img || await AT.loadImage(it.file);
        const c = AT.canvas(el.naturalWidth, el.naturalHeight); const x = c.getContext('2d');
        const alpha = /png|gif|webp|avif/.test(t + e);
        if (!alpha) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(el, 0, 0);
        img = alpha ? await doc.embedPng(new Uint8Array(await (await AT.toBlob(c, 'image/png')).arrayBuffer()))
          : await doc.embedJpg(new Uint8Array(await (await AT.toBlob(c, 'image/jpeg', 0.92)).arrayBuffer()));
      }
      const iw = img.width * 0.75, ih = img.height * 0.75; // px → pt at 96 DPI
      let W, H;
      if (o.size === 'fit') { W = iw + 2 * margin; H = ih + 2 * margin; }
      else { [W, H] = PAGE_MM[o.size].map(v => v * MM); const land = o.orient === 'l' || (o.orient === 'auto' && iw > ih); if (land) [W, H] = [H, W]; }
      const page = doc.addPage([W, H]);
      const s = o.size === 'fit' ? 1 : Math.min((W - 2 * margin) / iw, (H - 2 * margin) / ih, o.noUp ? 1 : Infinity);
      page.drawImage(img, { x: (W - iw * s) / 2, y: (H - ih * s) / 2, width: iw * s, height: ih * s });
      if (docs) docs.push({ name: base(it.file) + '.pdf', blob: await AT.savePdf(doc) });
      if (k % 4 === 3) await AT.tick();
    }
    return docs || { name: (items.length === 1 ? base(items[0].file) : 'images') + '.pdf', blob: await AT.savePdf(out) };
  }
  const imgPdfFields = [
    { n: 'size', t: 'select', l: 'Page size', v: 'a4', o: [['fit', 'Same as image'], ...PAGE_OPTS] },
    { n: 'orient', t: 'seg', l: 'Orientation', v: 'auto', o: [['auto', 'Auto'], ['p', 'Portrait'], ['l', 'Landscape']], show: v => v.size !== 'fit' },
    { n: 'margin', t: 'seg', l: 'Margin', v: 'small', o: [['none', 'None'], ['small', 'Small'], ['big', 'Big']] },
    { n: 'out', t: 'seg', l: 'Output', v: 'one', o: [['one', 'One PDF'], ['each', 'One PDF per image']] },
    { n: 'noUp', t: 'check', l: "Don't enlarge small images", v: true, show: v => v.size !== 'fit' },
  ];
  for (const [slug, label] of [['jpg-to-pdf', 'images'], ['png-to-pdf', 'PNG images']]) {
    AT.tool(slug, root => AT.fileTool(root, { accept: slug === 'png-to-pdf' ? 'image/png,.png,' + IMG : IMG, label, sortable: true, thumbs: 'image', action: 'Convert to PDF', actionIcon: 'file-text', fields: imgPdfFields, run: imagesToPdf, zipName: 'images-pdf.zip' }));
  }

  // =================================================================== WORD → PDF
  AT.tool('word-to-pdf', root => AT.fileTool(root, {
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', label: 'Word (.docx) files', action: 'Convert to PDF', actionIcon: 'file-text',
    fields: [{ n: 'size', t: 'select', l: 'Page size', v: 'a4', o: PAGE_OPTS }, { n: 'margin', t: 'select', l: 'Margins', v: '20', o: [['10', 'Narrow'], ['20', 'Normal'], ['25', 'Wide']] }],
    note: `${ic('info')} Supports .docx (Word 2007+). For old .doc files, open and re-save them as .docx first.`,
    async run(items, o, prog) {
      await AT.load('mammoth');
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Reading ${it.file.name}…`);
        const r = await window.mammoth.convertToHtml({ arrayBuffer: await it.file.arrayBuffer() }, { styleMap: ['p[style-name=\'Title\'] => h1.title:fresh', 'p[style-name=\'Subtitle\'] => p.subtitle:fresh'] });
        const pdf = await htmlToPdf(r.value, { css: 'body{font-family:Calibri,Carlito,Arial,sans-serif}.title{font-size:26pt}.subtitle{color:#555;font-size:14pt}', size: o.size, margin: +o.margin, prog: { set: (p, t) => prog.set((k + p) / items.length, t) } });
        res.push({ name: base(it.file) + '.pdf', blob: pdf.blob, note: `${pdf.pages} page${pdf.pages > 1 ? 's' : ''}` });
      }
      return res;
    },
  }));

  // =================================================================== EXCEL → PDF
  AT.tool('excel-to-pdf', root => AT.fileTool(root, {
    accept: '.xlsx,.xls,.xlsm,.ods,.csv', label: 'spreadsheet files', action: 'Convert to PDF', actionIcon: 'file-text',
    fields: [
      { n: 'size', t: 'select', l: 'Page size', v: 'a4', o: PAGE_OPTS },
      { n: 'orient', t: 'seg', l: 'Orientation', v: 'l', o: [['p', 'Portrait'], ['l', 'Landscape']] },
      { n: 'sheets', t: 'seg', l: 'Sheets', v: 'all', o: [['all', 'All sheets'], ['first', 'First sheet']] },
      { n: 'fit', t: 'check', l: 'Shrink wide tables to fit page width', v: true },
      { n: 'grid', t: 'check', l: 'Show gridlines', v: true },
    ],
    async run(items, o, prog) {
      await AT.load('xlsx'); const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Reading ${it.file.name}…`);
        const wb = window.XLSX.read(await it.file.arrayBuffer(), { type: 'array', cellStyles: false });
        const names = o.sheets === 'first' ? wb.SheetNames.slice(0, 1) : wb.SheetNames;
        let html = '';
        for (const n of names) {
          const ws = wb.Sheets[n]; if (!ws['!ref']) continue;
          const t = window.XLSX.utils.sheet_to_html(ws, { header: '', footer: '' }).replace(/^[\s\S]*?(<table[\s\S]*<\/table>)[\s\S]*$/i, '$1');
          html += `<h2 class="sh">${AT.esc(n)}</h2>${t}`;
        }
        if (!html) throw new AT.UserError(`“${it.file.name}” has no data.`);
        const css = `table{font-size:9pt}td{white-space:nowrap}${o.grid ? '' : 'td,th{border-color:transparent}'}h2.sh{font-size:12pt;color:#555;margin:0 0 6px}h2.sh~h2.sh{margin-top:18px}`;
        let [wmm] = PAGE_MM[o.size]; if (o.orient === 'l') wmm = PAGE_MM[o.size][1];
        const W = (wmm - 24) * PXMM;
        if (o.fit) {
          const f = await frameFor(html, css, Math.round(W)); const widest = Math.max(...[...f.contentDocument.querySelectorAll('table')].map(t => t.scrollWidth)); f.remove();
          if (widest > W) html = html.replace(/<table/g, `<table style="font-size:${Math.max(4, 9 * W / widest).toFixed(2)}pt"`);
        }
        const pdf = await htmlToPdf(html, { css, size: o.size, orient: o.orient, margin: 12, prog: { set: (p, t) => prog.set((k + p) / items.length, t) } });
        res.push({ name: base(it.file) + '.pdf', blob: pdf.blob, note: `${pdf.pages} page${pdf.pages > 1 ? 's' : ''}` });
      }
      return res;
    },
  }));

  // =================================================================== POWERPOINT → PDF (slide renderer)
  AT.tool('powerpoint-to-pdf', root => AT.fileTool(root, {
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'PowerPoint (.pptx) files', action: 'Convert to PDF', actionIcon: 'file-text',
    fields: [{ n: 'q', t: 'seg', l: 'Quality', v: '1600', o: [['1280', 'Standard'], ['1600', 'High'], ['2400', 'Print']] }],
    note: `${ic('info')} Renders text, pictures, shapes, tables and backgrounds. Charts, SmartArt and animations are not supported.`,
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        const out = await AT.newPdf();
        const n = await pptxRender(it.file, +o.q, async (canvas, cx, cy, i, tot) => {
          prog.set((k + i / tot) / items.length, `Slide ${i + 1} of ${tot}…`);
          const jpg = await out.embedJpg(new Uint8Array(await (await AT.toBlob(canvas, 'image/jpeg', 0.9)).arrayBuffer()));
          const W = cx / 12700, H = cy / 12700; out.addPage([W, H]).drawImage(jpg, { x: 0, y: 0, width: W, height: H });
        });
        res.push({ name: base(it.file) + '.pdf', blob: await AT.savePdf(out), note: `${n} slides` });
      }
      return res;
    },
  }));

  async function pptxRender(file, widthPx, onSlide) {
    await AT.load('jszip');
    let zip; try { zip = await window.JSZip.loadAsync(await file.arrayBuffer()); } catch { throw new AT.UserError(`“${file.name}” is not a valid .pptx file.`); }
    const parser = new DOMParser();
    const xml = async p => { const f = zip.file(p); return f ? parser.parseFromString(await f.async('string'), 'application/xml') : null; };
    const L = (el, n) => el ? [...el.getElementsByTagNameNS('*', n)] : [];
    const q = (el, n) => L(el, n)[0] || null;
    const kid = (el, n) => el ? [...el.children].find(c => c.localName === n) || null : null;
    const kids = (el, n) => el ? [...el.children].filter(c => c.localName === n) : [];
    const resolve = (dir, t) => { if (t.startsWith('/')) return t.slice(1); const o = []; for (const s of (dir + '/' + t).split('/')) { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); } return o.join('/'); };
    const relsOf = async p => { const d = p.slice(0, p.lastIndexOf('/')), n = p.slice(p.lastIndexOf('/') + 1); const x = await xml(`${d}/_rels/${n}.rels`); const m = {}; for (const r of L(x, 'Relationship')) m[r.getAttribute('Id')] = { t: resolve(d, r.getAttribute('Target')), type: r.getAttribute('Type') || '' }; return m; };
    const pres = await xml('ppt/presentation.xml'); if (!pres) throw new AT.UserError('This presentation could not be read.');
    const prel = await relsOf('ppt/presentation.xml');
    const sz = q(pres, 'sldSz'); const cx = +sz.getAttribute('cx'), cy = +sz.getAttribute('cy');
    const slidePaths = L(pres, 'sldId').map(e => prel[e.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || e.getAttribute('r:id')]?.t).filter(Boolean);
    const S = widthPx / cx; const H = Math.round(cy * S);
    const imgCache = {};
    const loadImg = async p => imgCache[p] || (imgCache[p] = (async () => { const f = zip.file(p); if (!f) return null; const b = await f.async('blob'); try { return await createImageBitmap(b); } catch { return null; } })());
    let theme = {}, majorFont = 'Arial', minorFont = 'Arial', clrMap = {};
    const PRESET = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', darkGray: 'A9A9A9', lightGray: 'D3D3D3', orange: 'FFA500' };
    const color = (el) => {
      if (!el) return null;
      const c = el.localName === 'solidFill' || el.localName === 'bgRef' || el.localName === 'fontRef' ? [...el.children][0] : el; if (!c) return null;
      let hex = null;
      if (c.localName === 'srgbClr') hex = c.getAttribute('val');
      else if (c.localName === 'schemeClr') { let v = c.getAttribute('val'); v = clrMap[v] || { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[v] || v; hex = theme[v]; }
      else if (c.localName === 'sysClr') hex = c.getAttribute('lastClr') || (c.getAttribute('val') === 'window' ? 'FFFFFF' : '000000');
      else if (c.localName === 'prstClr') hex = PRESET[c.getAttribute('val')] || '000000';
      if (!hex) return null;
      let r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16), a = 1;
      for (const m of c.children) {
        const v = +m.getAttribute('val') / 100000;
        if (m.localName === 'alpha') a = v;
        else if (m.localName === 'lumMod' || m.localName === 'lumOff') { let [hh, s, l] = rgb2hsl(r, g, b); l = m.localName === 'lumMod' ? l * v : l + v; [r, g, b] = hsl2rgb(hh, s, Math.min(1, Math.max(0, l))); }
        else if (m.localName === 'shade') { r *= v; g *= v; b *= v; }
        else if (m.localName === 'tint') { r += (255 - r) * (1 - v); g += (255 - g) * (1 - v); b += (255 - b) * (1 - v); }
      }
      return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
    };
    const fillOf = spPr => { if (!spPr || kid(spPr, 'noFill')) return null; const sf = kid(spPr, 'solidFill'); if (sf) return color(sf); const gf = kid(spPr, 'gradFill'); if (gf) return color(q(gf, 'gs')); return null; };
    const xfrmOf = x => { if (!x) return null; const off = kid(x, 'off'), ext = kid(x, 'ext'); if (!off || !ext) return null; return { x: +off.getAttribute('x'), y: +off.getAttribute('y'), w: +ext.getAttribute('cx'), h: +ext.getAttribute('cy'), rot: +(x.getAttribute('rot') || 0) / 60000, fh: x.getAttribute('flipH') === '1', fv: x.getAttribute('flipV') === '1' }; };
    const phKey = sp => { const ph = q(sp, 'ph'); if (!ph) return null; return { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') }; };
    const findPh = (tree, key) => { if (!tree || !key) return null; const all = L(tree, 'sp'); return all.find(s => { const k = phKey(s); return k && key.idx != null && k.idx === key.idx; }) || all.find(s => { const k = phKey(s); return k && k.type === key.type; }) || (key.type === 'ctrTitle' ? all.find(s => phKey(s)?.type === 'title') : key.type === 'subTitle' ? all.find(s => phKey(s)?.type === 'body') : null); };
    const DEF_SIZE = { title: 40, ctrTitle: 44, subTitle: 24, body: 20 };

    let n = 0;
    for (const [i, sp] of slidePaths.entries()) {
      const slide = await xml(sp), srel = await relsOf(sp);
      const layoutP = Object.values(srel).find(r => r.type.endsWith('/slideLayout'))?.t; const layout = layoutP ? await xml(layoutP) : null; const lrel = layoutP ? await relsOf(layoutP) : {};
      const masterP = Object.values(lrel).find(r => r.type.endsWith('/slideMaster'))?.t; const master = masterP ? await xml(masterP) : null; const mrel = masterP ? await relsOf(masterP) : {};
      const themeP = Object.values(mrel).find(r => r.type.endsWith('/theme'))?.t;
      if (themeP) {
        const th = await xml(themeP); theme = {};
        const cs = q(th, 'clrScheme'); if (cs) for (const c of cs.children) { const v = c.children[0]; theme[c.localName] = v?.getAttribute('val') && v.localName === 'srgbClr' ? v.getAttribute('val') : v?.getAttribute('lastClr') || '000000'; }
        majorFont = q(q(th, 'majorFont'), 'latin')?.getAttribute('typeface') || 'Arial'; minorFont = q(q(th, 'minorFont'), 'latin')?.getAttribute('typeface') || 'Arial';
      }
      clrMap = {}; const cm = q(master, 'clrMap'); if (cm) for (const a of cm.attributes) clrMap[a.name] = a.value;
      const c = AT.canvas(widthPx, H), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      // background: slide → layout → master
      for (const [doc, rels] of [[slide, srel], [layout, lrel], [master, mrel]]) {
        const bg = q(doc, 'bg'); if (!bg) continue;
        const pr = kid(bg, 'bgPr'), ref = kid(bg, 'bgRef');
        const blip = pr && q(kid(pr, 'blipFill'), 'blip');
        if (blip) { const im = await loadImg(rels[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')]?.t); if (im) { x.drawImage(im, 0, 0, c.width, c.height); break; } }
        const col = pr ? fillOf(pr) : color(ref); if (col) { x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); break; }
      }
      const ctx = { x, S, layout, master };
      const showMaster = el => el?.documentElement?.getAttribute('showMasterSp') !== '0';
      if (master && showMaster(slide) && showMaster(layout)) await drawTree(q(master, 'spTree'), mrel, ctx, true);
      if (layout && showMaster(slide)) await drawTree(q(layout, 'spTree'), lrel, ctx, true);
      await drawTree(q(slide, 'spTree'), srel, ctx, false);
      await onSlide(c, cx, cy, i, slidePaths.length); n++;
    }
    return n;

    async function drawTree(tree, rels, ctx, skipPh, tf = { ox: 0, oy: 0, sx: 1, sy: 1, cx: 0, cy: 0 }) {
      if (!tree) return;
      const T = r => r && { x: (tf.ox + (r.x - tf.cx) * tf.sx) * ctx.S, y: (tf.oy + (r.y - tf.cy) * tf.sy) * ctx.S, w: r.w * tf.sx * ctx.S, h: r.h * tf.sy * ctx.S, rot: r.rot, fh: r.fh, fv: r.fv };
      for (const el of tree.children) {
        try {
          const ln = el.localName;
          if (ln === 'sp') {
            const key = phKey(el); if (skipPh && key) continue;
            const spPr = kid(el, 'spPr');
            let xf = xfrmOf(kid(spPr, 'xfrm')); let phSrc = null;
            if (key) phSrc = findPh(ctx.layout, key) || findPh(ctx.master, key);
            if (!xf && phSrc) xf = xfrmOf(q(kid(phSrc, 'spPr'), 'xfrm')) || xfrmOf(q(kid(findPh(ctx.master, key), 'spPr'), 'xfrm'));
            if (!xf) continue;
            const r = T(xf); const x = ctx.x;
            x.save(); if (r.rot) { x.translate(r.x + r.w / 2, r.y + r.h / 2); x.rotate(r.rot * Math.PI / 180); x.translate(-(r.x + r.w / 2), -(r.y + r.h / 2)); }
            const geom = q(spPr, 'prstGeom')?.getAttribute('prst') || 'rect';
            const fill = fillOf(spPr); const lnEl = kid(spPr, 'ln'); const stroke = lnEl && !kid(lnEl, 'noFill') ? color(kid(lnEl, 'solidFill')) : null;
            if (fill || stroke) {
              x.beginPath();
              if (geom === 'ellipse') x.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.abs(r.w / 2), Math.abs(r.h / 2), 0, 0, Math.PI * 2);
              else if (geom === 'roundRect' && x.roundRect) x.roundRect(r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * 0.16);
              else if (geom === 'line' || geom === 'straightConnector1') { x.moveTo(r.fh ? r.x + r.w : r.x, r.fv ? r.y + r.h : r.y); x.lineTo(r.fh ? r.x : r.x + r.w, r.fv ? r.y : r.y + r.h); }
              else x.rect(r.x, r.y, r.w, r.h);
              if (fill && !/line|Connector/.test(geom)) { x.fillStyle = fill; x.fill(); }
              if (stroke) { x.strokeStyle = stroke; x.lineWidth = Math.max(1, (+(lnEl.getAttribute('w') || 12700)) * ctx.S); x.stroke(); }
            }
            const tx = kid(el, 'txBody'); if (tx) drawText(tx, r, key, phSrc, ctx);
            x.restore();
          } else if (ln === 'pic') {
            const xf = T(xfrmOf(q(kid(el, 'spPr'), 'xfrm'))); const blip = q(el, 'blip'); if (!xf || !blip) continue;
            const im = await loadImg(rels[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')]?.t); if (!im) continue;
            const sr = q(el, 'srcRect'); const g = a => +(sr?.getAttribute(a) || 0) / 100000;
            const sx = im.width * g('l'), sy = im.height * g('t'), sw = im.width * (1 - g('l') - g('r')), sh = im.height * (1 - g('t') - g('b'));
            const x = ctx.x; x.save();
            if (xf.rot || xf.fh || xf.fv) { x.translate(xf.x + xf.w / 2, xf.y + xf.h / 2); x.rotate((xf.rot || 0) * Math.PI / 180); x.scale(xf.fh ? -1 : 1, xf.fv ? -1 : 1); x.translate(-(xf.x + xf.w / 2), -(xf.y + xf.h / 2)); }
            x.drawImage(im, sx, sy, Math.max(1, sw), Math.max(1, sh), xf.x, xf.y, xf.w, xf.h); x.restore();
          } else if (ln === 'grpSp') {
            const gx = kid(kid(el, 'grpSpPr'), 'xfrm'); if (!gx) { await drawTree(el, rels, ctx, skipPh, tf); continue; }
            const o = xfrmOf(gx), chOff = kid(gx, 'chOff'), chExt = kid(gx, 'chExt');
            const ccx = +(chOff?.getAttribute('x') || 0), ccy = +(chOff?.getAttribute('y') || 0), cw = +(chExt?.getAttribute('cx') || o.w) || 1, ch = +(chExt?.getAttribute('cy') || o.h) || 1;
            await drawTree(el, rels, ctx, skipPh, { ox: tf.ox + (o.x - tf.cx) * tf.sx, oy: tf.oy + (o.y - tf.cy) * tf.sy, sx: tf.sx * o.w / cw, sy: tf.sy * o.h / ch, cx: ccx, cy: ccy });
          } else if (ln === 'graphicFrame') {
            const tbl = q(el, 'tbl'); const xf = T(xfrmOf(kid(el, 'xfrm'))); if (!tbl || !xf) continue;
            const cols = L(q(tbl, 'tblGrid'), 'gridCol').map(g => +g.getAttribute('w') * tf.sx * ctx.S);
            let yy = xf.y; const x = ctx.x;
            for (const tr of kids(tbl, 'tr')) {
              const rh = Math.max(+tr.getAttribute('h') * tf.sy * ctx.S, 10); let xx = xf.x;
              kids(tr, 'tc').forEach((tc, ci) => {
                const w = cols[ci] || 50; const fill = fillOf(kid(tc, 'tcPr'));
                if (fill) { x.fillStyle = fill; x.fillRect(xx, yy, w, rh); }
                x.strokeStyle = '#9a9a9a'; x.lineWidth = 1; x.strokeRect(xx, yy, w, rh);
                const tx = kid(tc, 'txBody'); if (tx) drawText(tx, { x: xx, y: yy, w, h: rh }, null, null, ctx, 14);
                xx += w;
              });
              yy += rh;
            }
          } else if (ln === 'cxnSp') {
            const sp = kid(el, 'spPr'), xf = T(xfrmOf(kid(sp, 'xfrm'))), lnEl = kid(sp, 'ln'); if (!xf) continue;
            const x = ctx.x; x.beginPath(); x.moveTo(xf.fh ? xf.x + xf.w : xf.x, xf.fv ? xf.y + xf.h : xf.y); x.lineTo(xf.fh ? xf.x : xf.x + xf.w, xf.fv ? xf.y : xf.y + xf.h);
            x.strokeStyle = (lnEl && color(kid(lnEl, 'solidFill'))) || color(q(el, 'lnRef')) || '#444'; x.lineWidth = Math.max(1, (+(lnEl?.getAttribute('w') || 12700)) * ctx.S); x.stroke();
          }
        } catch (e) { console.warn('pptx element skipped', e); }
      }
    }
    function drawText(tx, r, key, phSrc, ctx, defSize) {
      const x = ctx.x, bp = kid(tx, 'bodyPr');
      const ins = (a, d) => +(bp?.getAttribute(a) ?? d) * ctx.S;
      const L0 = r.x + ins('lIns', 91440), R0 = r.x + r.w - ins('rIns', 91440), T0 = r.y + ins('tIns', 45720), B0 = r.y + r.h - ins('bIns', 45720);
      const fontScale = +(q(bp, 'normAutofit')?.getAttribute('fontScale') || 100000) / 100000;
      const type = key?.type;
      const phSz = phSrc ? +(q(phSrc, 'defRPr')?.getAttribute('sz') || 0) / 100 : 0;
      const baseSize = defSize || phSz || DEF_SIZE[type] || 18;
      const isTitle = type === 'title' || type === 'ctrTitle';
      const lines = []; // {runs:[{t,font,color}], align, h}
      const W = Math.max(10, R0 - L0);
      for (const p of kids(tx, 'p')) {
        const pPr = kid(p, 'pPr'); const algn = pPr?.getAttribute('algn') || (type === 'ctrTitle' || type === 'subTitle' ? 'ctr' : 'l');
        const marL = +(pPr?.getAttribute('marL') || 0) * ctx.S;
        const bullet = pPr && (kid(pPr, 'buChar')?.getAttribute('char') || (kid(pPr, 'buAutoNum') ? '•' : null)) || (type === 'body' && !kid(pPr, 'buNone') && !phSrc?.querySelector?.('buNone') ? '•' : null);
        const words = []; let maxSz = 0;
        const runs = [...p.children].filter(e => e.localName === 'r' || e.localName === 'br' || e.localName === 'fld');
        for (const run of runs) {
          if (run.localName === 'br') { words.push({ br: true }); continue; }
          const rp = kid(run, 'rPr'); const sz = (+(rp?.getAttribute('sz') || 0) / 100 || +(q(pPr, 'defRPr')?.getAttribute('sz') || 0) / 100 || baseSize) * fontScale;
          maxSz = Math.max(maxSz, sz);
          const latin = kid(rp, 'latin')?.getAttribute('typeface'); const face = !latin || latin.startsWith('+mj') ? (isTitle || latin?.startsWith('+mj') ? majorFont : minorFont) : latin.startsWith('+mn') ? minorFont : latin;
          const bold = rp?.getAttribute('b') === '1', it = rp?.getAttribute('i') === '1';
          const col = color(kid(rp, 'solidFill')) || (phSrc && color(q(phSrc, 'solidFill'))) || color(q(ctx.master, isTitle ? 'titleStyle' : 'bodyStyle') && q(q(q(ctx.master, isTitle ? 'titleStyle' : 'bodyStyle'), 'defRPr'), 'solidFill')) || '#000';
          const font = `${it ? 'italic ' : ''}${bold ? 'bold ' : ''}${(sz * 12700 * ctx.S).toFixed(1)}px "${face}", Arial, sans-serif`;
          const t = (kid(run, 't')?.textContent || '').replace(/\t/g, '    ');
          for (const piece of t.split(/(\s+)/)) if (piece) words.push({ t: piece, font, color: col, sz });
        }
        if (!words.length) { lines.push({ runs: [], align: algn, h: (maxSz || baseSize * fontScale) * 12700 * ctx.S * 1.2, indent: marL }); continue; }
        let line = { runs: [], align: algn, w: 0, h: 0, indent: marL, bullet };
        const lineH = sz => sz * 12700 * ctx.S * 1.18;
        const push = () => { lines.push(line); line = { runs: [], align: algn, w: 0, h: 0, indent: marL }; };
        const bw = bullet ? lineH(maxSz || baseSize) * 0.9 : 0;
        for (const w of words) {
          if (w.br) { line.h = line.h || lineH(maxSz || baseSize); push(); continue; }
          x.font = w.font; const ww = x.measureText(w.t).width;
          if (line.w + ww > W - marL - bw && line.runs.length && w.t.trim()) { push(); }
          if (!line.runs.length && !w.t.trim()) continue;
          line.runs.push({ ...w, w: ww }); line.w += ww; line.h = Math.max(line.h, lineH(w.sz));
        }
        if (line.runs.length) push();
        if (lines.length && bullet) { const first = lines.slice().reverse().find(l => l.bullet === bullet) ; void first; }
      }
      const total = lines.reduce((s, l) => s + l.h, 0);
      const anchor = bp?.getAttribute('anchor') || (isTitle ? 'ctr' : 't');
      let y = anchor === 'ctr' ? T0 + (B0 - T0 - total) / 2 : anchor === 'b' ? B0 - total : T0;
      x.textBaseline = 'alphabetic';
      for (const l of lines) {
        const bw = l.bullet ? l.h * 0.9 : 0;
        let xx = l.align === 'ctr' ? L0 + (W - l.w) / 2 : l.align === 'r' ? R0 - l.w : L0 + l.indent + bw;
        const base = y + l.h * 0.82;
        if (l.bullet && l.runs[0]) { x.font = l.runs[0].font; x.fillStyle = l.runs[0].color; x.fillText(l.bullet, L0 + l.indent, base); }
        for (const rr of l.runs) { x.font = rr.font; x.fillStyle = rr.color; x.fillText(rr.t, xx, base); xx += rr.w; }
        y += l.h;
      }
    }
  }
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
  function hsl2rgb(h, s, l) { if (!s) return [l * 255, l * 255, l * 255]; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }

  // =================================================================== editor-based "→ PDF" tools (HTML, Markdown, Text)
  function editorTool(root, { ph, accept, fileLabel, sample, preview, convert, extraFields = [], name }) {
    const ta = h('textarea', { class: 'inp', placeholder: ph, rows: 14, spellcheck: 'false', 'aria-label': 'Input' }); ta.value = sample || '';
    const fileIn = h('input', { type: 'file', accept, hidden: true, onchange: async () => { const f = fileIn.files[0]; if (f) { ta.value = await f.text(); nameRef.n = AT.baseName(f.name); upd(); } fileIn.value = ''; } });
    const nameRef = { n: name };
    const prevBox = h('div', { class: 'out', style: { fontFamily: 'var(--font)', background: '#fff', color: '#111', maxHeight: '480px' } });
    const opts = docOptions(extraFields);
    const btn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('file-text') + ' Convert to PDF' });
    const work = h('div');
    const upd = AT.debounce(() => preview && preview(ta.value, prevBox), 250);
    ta.addEventListener('input', upd);
    root.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, h('button', { class: 'btn', type: 'button', html: ic('folder-open') + ' Open ' + fileLabel, onclick: () => fileIn.click() }), h('button', { class: 'btn btn-g', type: 'button', html: ic('trash-2') + ' Clear', onclick: () => { ta.value = ''; upd(); ta.focus(); } }), fileIn),
      preview ? h('div', { class: 'two' }, h('div', null, h('p', { class: 'lbl' }, 'Input'), ta), h('div', null, h('p', { class: 'lbl' }, 'Preview'), prevBox)) : ta,
      opts.el, h('div', { class: 'actbar stick' }, btn), work);
    upd();
    btn.addEventListener('click', () => { if (!ta.value.trim()) return AT.toast('Please enter some content first.', 'err'); convert(ta.value, opts, work, btn, nameRef.n); });
    activeDrop(accept, async f => { ta.value = await f.text(); nameRef.n = AT.baseName(f.name); upd(); });
  }
  function activeDrop(accept, cb) { AT.dropzone({ accept, multiple: false, label: 'a file', onFiles: ([f]) => cb(f) }); }

  AT.tool('html-to-pdf', root => editorTool(root, {
    ph: 'Paste your HTML code here…', accept: '.html,.htm,text/html', fileLabel: '.html file', name: 'webpage',
    sample: '<h1>Hello from AlienWeb</h1>\n<p>Paste your own <b>HTML</b> here — inline <code>&lt;style&gt;</code> blocks are supported.</p>\n<style>h1{color:#6d28d9}</style>',
    async preview(v, box) { await AT.load('purify'); box.innerHTML = ''; const fr = h('iframe', { title: 'Preview', style: { width: '100%', height: '440px', border: '0', background: '#fff' }, sandbox: '' }); fr.srcdoc = window.DOMPurify.sanitize(v, { WHOLE_DOCUMENT: true, ADD_TAGS: ['style', 'link'], FORCE_BODY: true }); box.append(fr); },
    convert: (v, opts, work, btn, name) => docConvert(work, async () => {
      await AT.load('purify');
      const clean = window.DOMPurify.sanitize(v, { WHOLE_DOCUMENT: true, ADD_TAGS: ['style'], FORCE_BODY: true });
      const d = new DOMParser().parseFromString(clean, 'text/html');
      const css = [...d.querySelectorAll('style')].map(s => { const t = s.textContent; s.remove(); return t; }).join('\n');
      return { html: d.body.innerHTML, css, baseCss: true };
    }, opts, name + '.pdf', btn),
  }));

  AT.tool('markdown-to-pdf', root => editorTool(root, {
    ph: '# Write Markdown here…', accept: '.md,.markdown,.txt,text/markdown,text/plain', fileLabel: '.md file', name: 'document',
    sample: '# Project Title\n\nA short description with **bold**, *italic* and `code`.\n\n## Features\n\n- Fast and private\n- Works offline\n\n| Tool | Clicks |\n|------|--------|\n| Merge PDF | 2 |\n| Compress | 2 |\n\n```js\nconsole.log("Hello AlienWeb");\n```\n\n> Tip: drop a .md file anywhere on this page.',
    async preview(v, box) { await AT.load('marked', 'purify'); box.innerHTML = window.DOMPurify.sanitize(window.marked.parse(v)); },
    convert: (v, opts, work, btn, name) => docConvert(work, async () => { await AT.load('marked', 'purify'); return { html: window.DOMPurify.sanitize(window.marked.parse(v)), css: 'body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:11pt}h1{border-bottom:1px solid #ddd;padding-bottom:.2em}h2{border-bottom:1px solid #eee;padding-bottom:.15em}' }; }, opts, name + '.pdf', btn),
  }));

  AT.tool('text-to-pdf', root => editorTool(root, {
    ph: 'Type or paste your text here…', accept: '.txt,.log,.csv,.md,text/plain', fileLabel: '.txt file', name: 'text',
    extraFields: [{ n: 'font', t: 'select', l: 'Font', v: 'Helvetica', o: [['Helvetica', 'Sans-serif (Helvetica)'], ['TimesRoman', 'Serif (Times)'], ['Courier', 'Monospace (Courier)']] },
      { n: 'fs', t: 'number', l: 'Font size (pt)', v: 11, min: 6, max: 48 }],
    async convert(v, opts, work, btn, name) {
      work.replaceChildren(); btn.disabled = true; const prog = AT.progress(work);
      try {
        const o = opts.get(); await AT.load('pdflib');
        let [wmm, hmm] = PAGE_MM[o.size]; if (o.orient === 'l') [wmm, hmm] = [hmm, wmm];
        const doc = await AT.newPdf(); const font = await doc.embedFont(PDFLib.StandardFonts[o.font]);
        const W = wmm * MM, H = hmm * MM, m = Math.max(+o.margin, 5) * MM, fs = o.fs, lh = fs * 1.35, maxW = W - 2 * m;
        const enc = s => { try { font.encodeText(s); return true; } catch { return false; } };
        const text = v.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
        if (!enc(text.replace(/\n/g, ' '))) { prog.done(); return docConvert(work, async () => ({ html: `<pre style="white-space:pre-wrap;font:${fs}pt/1.4 ${o.font === 'Courier' ? 'monospace' : o.font === 'TimesRoman' ? 'serif' : 'sans-serif'};background:none;padding:0">${AT.esc(text)}</pre>` }), opts, name + '.pdf', btn); }
        let page = doc.addPage([W, H]), y = H - m - fs;
        const nl = () => { y -= lh; if (y < m) { page = doc.addPage([W, H]); y = H - m - fs; } };
        for (const para of text.split('\n')) {
          if (!para) { nl(); continue; }
          let line = '';
          for (const word of para.split(/(\s+)/)) {
            const tryL = line + word;
            if (font.widthOfTextAtSize(tryL, fs) <= maxW) { line = tryL; continue; }
            if (line.trim()) { page.drawText(line.trimEnd(), { x: m, y, size: fs, font }); nl(); }
            line = word.trimStart();
            while (font.widthOfTextAtSize(line, fs) > maxW) { let k = line.length; while (k > 1 && font.widthOfTextAtSize(line.slice(0, k), fs) > maxW) k--; page.drawText(line.slice(0, k), { x: m, y, size: fs, font }); nl(); line = line.slice(k); }
          }
          if (line.trim()) page.drawText(line.trimEnd(), { x: m, y, size: fs, font });
          nl();
        }
        prog.done();
        AT.results(work, [{ name: name + '.pdf', blob: await AT.savePdf(doc), note: `${doc.getPageCount()} page(s) · selectable text` }]);
      } catch (e) { prog.done(); AT.showError(work, e); } finally { btn.disabled = false; }
    },
  }));

  // =================================================================== SCAN → PDF
  AT.tool('scan-to-pdf', root => {
    const shots = [];
    const grid = h('div', { class: 'pgrid' });
    const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { add(cam.files); cam.value = ''; } });
    const up = h('input', { type: 'file', accept: IMG, multiple: true, hidden: true, onchange: () => { add(up.files); up.value = ''; } });
    const filters = AT.fields([
      { n: 'filter', t: 'seg', l: 'Filter for all pages', v: 'doc', o: [['orig', 'Original'], ['doc', 'Enhance'], ['gray', 'Grayscale'], ['bw', 'B&W document']] },
      { n: 'size', t: 'select', l: 'Page size', v: 'a4', o: [['fit', 'Same as photo'], ...PAGE_OPTS] },
    ], () => shots.forEach(paint));
    const btn = h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('file-text') + ' Create PDF', disabled: true });
    const work = h('div');
    const dz = AT.dropzone({ accept: IMG, label: 'photos', button: 'Upload photos', onFiles: add });
    root.append(h('div', { class: 'row', style: { justifyContent: 'center', marginBottom: '12px' } }, h('button', { class: 'btn btn-p btn-lg', type: 'button', html: ic('camera') + ' Scan with camera', onclick: () => cam.click() }), cam, up),
      dz.el, h('p', { class: 'note', html: ic('info') + ' On a phone, “Scan with camera” opens your camera — take one photo per page. Tap a page to rotate it.' }), grid, filters.el, h('div', { class: 'actbar stick' }, btn), work);
    AT.sortable(grid, { item: '.pg', handle: '.grip', onEnd: () => { const order = $$('.pg', grid).map(e => e._s); shots.splice(0, shots.length, ...order); } });
    async function add(files) {
      for (const f of files) {
        try {
          const img = await AT.loadImage(f); const s = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
          const src = AT.scaleImage(img, img.naturalWidth * s, img.naturalHeight * s);
          const sh = { src, rot: 0, cv: h('canvas') };
          sh.el = h('div', { class: 'pg', tabindex: '0' }, h('div', { class: 'pbtns' }, h('button', { type: 'button', class: 'grip', 'aria-label': 'Drag to move', html: ic('grip-vertical') }),
            h('button', { type: 'button', 'aria-label': 'Delete page', html: ic('trash-2'), onclick: e => { e.stopPropagation(); shots.splice(shots.indexOf(sh), 1); sh.el.remove(); btn.disabled = !shots.length; } })), sh.cv, h('span', { class: 'num' }, 'Page'));
          sh.el._s = sh; sh.el.addEventListener('click', () => { sh.rot = (sh.rot + 90) % 360; paint(sh); });
          shots.push(sh); grid.append(sh.el); paint(sh);
        } catch (e) { AT.toast(e.message, 'err'); }
      }
      dz.compact(shots.length > 0); btn.disabled = !shots.length;
    }
    function render(sh, maxSide) {
      const f = filters.get().filter; const s = Math.min(1, maxSide / Math.max(sh.src.width, sh.src.height));
      const w = sh.src.width * s, hh = sh.src.height * s; const side = sh.rot % 180 !== 0;
      const c = AT.canvas(side ? hh : w, side ? w : hh), x = c.getContext('2d');
      x.translate(c.width / 2, c.height / 2); x.rotate(sh.rot * Math.PI / 180); x.drawImage(sh.src, -w / 2, -hh / 2, w, hh);
      if (f !== 'orig') docFilter(c, f);
      return c;
    }
    function paint(sh) { const c = render(sh, 320); sh.cv.width = c.width; sh.cv.height = c.height; sh.cv.getContext('2d').drawImage(c, 0, 0); sh.el.style.setProperty('--ar', c.width / c.height); }
    btn.addEventListener('click', async () => {
      work.replaceChildren(); btn.disabled = true; const prog = AT.progress(work);
      try {
        const o = filters.get(); const doc = await AT.newPdf();
        for (const [i, sh] of shots.entries()) {
          prog.set(i / shots.length, `Page ${i + 1} of ${shots.length}…`);
          const c = render(sh, 2200); const img = await doc.embedJpg(new Uint8Array(await (await AT.toBlob(c, 'image/jpeg', o.filter === 'bw' ? 0.7 : 0.82)).arrayBuffer()));
          let W = c.width * 0.36, H = c.height * 0.36; // ~200 DPI
          if (o.size !== 'fit') { [W, H] = PAGE_MM[o.size].map(v => v * MM); if (c.width > c.height) [W, H] = [H, W]; }
          const s = Math.min(W / img.width, H / img.height); doc.addPage([W, H]).drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
          await AT.tick();
        }
        prog.done(); AT.results(work, [{ name: `scan-${new Date().toISOString().slice(0, 10)}.pdf`, blob: await AT.savePdf(doc), note: `${shots.length} page(s)` }]);
      } catch (e) { prog.done(); AT.showError(work, e); } finally { btn.disabled = !shots.length; }
    });
  });
  /** Document filters: enhance (auto-levels), gray, adaptive black & white. */
  function docFilter(c, mode) {
    const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), a = d.data, n = c.width * c.height;
    const lum = new Uint8ClampedArray(n); const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const v = (a[i * 4] * 77 + a[i * 4 + 1] * 151 + a[i * 4 + 2] * 28) >> 8; lum[i] = v; hist[v]++; }
    if (mode === 'bw') {
      const w = c.width, hh = c.height, S = new Float64Array((w + 1) * (hh + 1)), r = Math.max(8, Math.round(Math.min(w, hh) / 24));
      for (let y = 0; y < hh; y++) { let row = 0; for (let xx = 0; xx < w; xx++) { row += lum[y * w + xx]; S[(y + 1) * (w + 1) + xx + 1] = S[y * (w + 1) + xx + 1] + row; } }
      for (let y = 0; y < hh; y++) for (let xx = 0; xx < w; xx++) {
        const x1 = Math.max(0, xx - r), x2 = Math.min(w, xx + r + 1), y1 = Math.max(0, y - r), y2 = Math.min(hh, y + r + 1);
        const mean = (S[y2 * (w + 1) + x2] - S[y1 * (w + 1) + x2] - S[y2 * (w + 1) + x1] + S[y1 * (w + 1) + x1]) / ((x2 - x1) * (y2 - y1));
        const v = lum[y * w + xx] < mean * 0.86 ? 0 : 255; const p = (y * w + xx) * 4; a[p] = a[p + 1] = a[p + 2] = v;
      }
    } else {
      let lo = 0, hi = 255, acc = 0; for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.01) break; } acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.04) break; }
      const k = 255 / Math.max(1, hi - lo);
      for (let i = 0; i < n; i++) {
        const p = i * 4;
        if (mode === 'gray') { const v = Math.min(255, Math.max(0, (lum[i] - lo) * k)); a[p] = a[p + 1] = a[p + 2] = v; }
        else for (let j = 0; j < 3; j++) a[p + j] = Math.min(255, Math.max(0, (a[p + j] - lo) * k * 1.02));
      }
    }
    x.putImageData(d, 0, 0);
  }

  // =================================================================== PDF → images
  for (const [slug, fmt] of [['pdf-to-jpg', 'jpg'], ['pdf-to-png', 'png']]) {
    AT.tool(slug, root => AT.fileTool(root, {
      accept: PDF, label: 'PDF files', thumbs: 'pdf', action: `Convert to ${fmt.toUpperCase()}`, actionIcon: 'image-down', zipName: `pdf-${fmt}-images.zip`,
      fields: [
        { n: 'dpi', t: 'select', l: 'Resolution', v: '150', o: [['72', 'Screen · 72 DPI'], ['150', 'Standard · 150 DPI'], ['200', 'High · 200 DPI'], ['300', 'Print · 300 DPI']] },
        fmt === 'jpg' ? { n: 'q', t: 'range', l: 'JPG quality', v: 85, min: 40, max: 100, u: '%' } : { n: 'transparent', t: 'check', l: 'Transparent background', v: false },
        { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all (e.g. 1-3,5)' },
      ],
      async run(items, o, prog) {
        const res = [];
        for (const [k, it] of items.entries()) {
          const js = await AT.openPdf(await bytesOf(it.file)); const pages = AT.parsePages(o.pages, js.numPages);
          for (const [j, n] of pages.entries()) {
            prog.set((k + j / pages.length) / items.length, `${it.file.name}: page ${n}…`);
            const c = await AT.renderPage(js, n, { scale: +o.dpi / 72, bg: fmt === 'png' && o.transparent ? null : '#ffffff' });
            res.push({ name: `${base(it.file)}-page-${n}.${fmt}`, blob: await AT.toBlob(c, fmt === 'jpg' ? 'image/jpeg' : 'image/png', (o.q || 85) / 100), preview: true });
            if (j % 3 === 2) await AT.tick();
          }
          js.destroy();
        }
        return res;
      },
    }));
  }

  // =================================================================== PDF text model (shared by Word / Excel / Text)
  async function pageLines(page) {
    const tc = await page.getTextContent(); const vp = page.getViewport({ scale: 1 });
    let fonts = {};
    try { await page.getOperatorList(); for (const it of tc.items) if (it.fontName && !fonts[it.fontName]) { try { fonts[it.fontName] = page.commonObjs.get(it.fontName)?.name || ''; } catch { fonts[it.fontName] = ''; } } } catch { /* */ }
    const items = tc.items.filter(i => i.str !== undefined && (i.str.trim() || i.width > 0)).map(i => {
      const [a, b, c, d, e, f] = i.transform; const [x, y] = vp.convertToViewportPoint(e, f);
      const size = Math.hypot(c, d) || i.height || 10; const fn = fonts[i.fontName] || '';
      return { s: i.str, x, y, w: i.width, size, bold: /bold|black|heavy|semibold|demi/i.test(fn), italic: /italic|oblique/i.test(fn) };
    }).sort((p, q) => p.y - q.y || p.x - q.x);
    const lines = [];
    for (const it of items) {
      const l = lines.find(L => Math.abs(L.y - it.y) < Math.max(2, Math.min(L.size, it.size) * 0.45));
      if (l) { l.items.push(it); l.size = Math.max(l.size, it.size); } else lines.push({ y: it.y, size: it.size, items: [it] });
    }
    lines.sort((p, q) => p.y - q.y);
    for (const l of lines) {
      l.items.sort((p, q) => p.x - q.x);
      l.x = l.items[0].x; l.right = Math.max(...l.items.map(i => i.x + i.w));
      let t = '', prevEnd = null; l.runs = [];
      for (const it of l.items) {
        let gap = prevEnd == null ? 0 : it.x - prevEnd; let piece = it.s;
        if (prevEnd != null && gap > it.size * 0.2 && !t.endsWith(' ') && !piece.startsWith(' ')) piece = ' ' + piece;
        t += piece; prevEnd = it.x + it.w;
        const last = l.runs[l.runs.length - 1];
        if (last && last.bold === it.bold && last.italic === it.italic && Math.abs(last.size - it.size) < 0.6) last.t += piece; else l.runs.push({ t: piece, bold: it.bold, italic: it.italic, size: it.size });
      }
      l.text = t;
    }
    return { lines: lines.filter(l => l.text.trim()), width: vp.width, height: vp.height };
  }
  function paragraphs(lines) {
    const paras = []; let cur = null;
    for (const l of lines) {
      const bullet = /^\s*([•●▪◦‣\-–*]|\d{1,3}[.)])\s/.test(l.text);
      if (cur) {
        const prev = cur.lines[cur.lines.length - 1];
        const gap = l.y - prev.y; const same = Math.abs(l.size - prev.size) / prev.size < 0.15;
        if (same && !bullet && gap < prev.size * 1.75 && gap > 0) { cur.lines.push(l); continue; }
      }
      cur = { lines: [l], size: l.size, bullet }; paras.push(cur);
    }
    for (const p of paras) {
      p.runs = [];
      p.lines.forEach((l, i) => {
        l.runs.forEach((r, j) => {
          let t = r.t; if (j === 0 && i > 0) { const last = p.runs[p.runs.length - 1]; if (last && /-$/.test(last.t) && /^[a-z]/.test(t)) last.t = last.t.slice(0, -1); else t = ' ' + t.trimStart(); }
          const last = p.runs[p.runs.length - 1];
          if (last && last.bold === r.bold && last.italic === r.italic && Math.abs(last.size - r.size) < 0.6) last.t += t; else p.runs.push({ ...r, t });
        });
      });
      p.text = p.runs.map(r => r.t).join('');
    }
    return paras;
  }

  // =================================================================== DOCX writer
  async function buildDocx(blocks, { pageW = 11906, pageH = 16838, margin = 1134 } = {}) {
    await AT.load('jszip'); const z = new window.JSZip(); const media = [];
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    let body = '', pid = 1;
    for (const b of blocks) {
      const pPr = `<w:pPr>${b.style ? `<w:pStyle w:val="${b.style}"/>` : ''}${b.pageBreak ? '<w:pageBreakBefore/>' : ''}${b.img ? '<w:spacing w:before="0" w:after="0"/>' : ''}${b.align ? `<w:jc w:val="${b.align}"/>` : ''}</w:pPr>`;
      if (b.img) {
        const id = 'rIdImg' + media.length; media.push(b.img.data); const emuW = Math.round(b.img.w * 12700), emuH = Math.round(b.img.h * 12700); const n = pid++;
        body += `<w:p>${pPr}<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emuW}" cy="${emuH}"/><wp:docPr id="${n}" name="Page ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="page${n}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emuW}" cy="${emuH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      } else {
        const runs = (b.runs || [{ t: b.text || '' }]).map(r => `<w:r><w:rPr>${r.bold ? '<w:b/>' : ''}${r.italic ? '<w:i/>' : ''}${r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xmlEsc(r.t)}</w:t></w:r>`).join('');
        body += `<w:p>${pPr}${runs}</w:p>`;
      }
    }
    z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
    z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    z.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((_, i) => `<Relationship Id="rIdImg${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i}.jpeg"/>`).join('')}</Relationships>`);
    z.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/></w:pPr></w:style></w:styles>`);
    z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="${pageW}" w:h="${pageH}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`);
    media.forEach((d, i) => z.file(`word/media/image${i}.jpeg`, d));
    return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }

  AT.tool('pdf-to-word', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Convert to Word', actionIcon: 'file-type',
    fields: [
      { n: 'mode', t: 'seg', l: 'Conversion mode', v: 'text', w: 1, o: [['text', 'Editable text (recommended)'], ['layout', 'Exact layout (page images)']] },
      { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' },
      { n: 'breaks', t: 'check', l: 'Keep page breaks', v: true, show: v => v.mode === 'text' },
    ],
    note: `${ic('info')} Scanned PDF? Run <a href="/tools/ocr-pdf">OCR PDF</a> first so the text can be extracted.`,
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        const js = await AT.openPdf(await bytesOf(it.file)); const pages = AT.parsePages(o.pages, js.numPages); const blocks = [];
        const first = (await js.getPage(pages[0])).getViewport({ scale: 1 });
        if (o.mode === 'layout') {
          for (const [j, n] of pages.entries()) {
            prog.set((k + j / pages.length) / items.length, `Page ${n}…`);
            const pg = await js.getPage(n), vp = pg.getViewport({ scale: 1 }); const c = await AT.renderPage(js, n, { scale: 2 });
            blocks.push({ img: { data: new Uint8Array(await (await AT.toBlob(c, 'image/jpeg', 0.88)).arrayBuffer()), w: vp.width - 1, h: vp.height - 1.5 }, pageBreak: j > 0 });
          }
          res.push({ name: base(it.file) + '.docx', blob: await buildDocx(blocks, { pageW: Math.round(first.width * 20), pageH: Math.round(first.height * 20), margin: 0 }) });
        } else {
          let chars = 0; const all = [];
          for (const [j, n] of pages.entries()) { prog.set((k + j / pages.length) / items.length, `Reading page ${n}…`); const { lines } = await pageLines(await js.getPage(n)); const ps = paragraphs(lines); ps.forEach((p, i) => { p.pb = o.breaks && j > 0 && i === 0; }); all.push(...ps); chars += ps.reduce((s, p) => s + p.text.length, 0); }
          if (chars < 20) throw new AT.UserError('No text was found in this PDF — it is probably scanned. Run OCR PDF first, or use “Exact layout” mode.', '/tools/ocr-pdf');
          const sizes = all.flatMap(p => p.runs.map(r => [Math.round(r.size), r.t.length])); const cnt = {}; sizes.forEach(([s, l]) => { cnt[s] = (cnt[s] || 0) + l; });
          const body = +Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0] || 11;
          for (const p of all) {
            const style = p.size >= body * 1.6 && p.text.length < 160 ? 'Heading1' : p.size >= body * 1.25 && p.text.length < 200 ? 'Heading2' : p.bullet ? 'ListParagraph' : null;
            blocks.push({ style, pageBreak: p.pb, runs: p.runs.map(r => ({ t: r.t, bold: r.bold, italic: r.italic, size: style ? null : Math.max(6, Math.min(72, r.size)) })) });
          }
          res.push({ name: base(it.file) + '.docx', blob: await buildDocx(blocks, { pageW: Math.round(first.width * 20), pageH: Math.round(first.height * 20) }) });
        }
        js.destroy();
      }
      return res;
    },
  }));

  // =================================================================== PDF → Excel
  function tableFromLines(lines, pageW) {
    const rows = lines.map(l => {
      const cells = []; let cur = null;
      for (const it of l.items) {
        if (cur && it.x - (cur.x + cur.w) < Math.max(it.size * 0.9, 4)) { cur.s += (it.x - (cur.x + cur.w) > it.size * 0.15 ? ' ' : '') + it.s; cur.w = it.x + it.w - cur.x; }
        else { cur = { x: it.x, w: it.w, s: it.s, size: it.size }; cells.push(cur); }
      }
      return cells.map(c => ({ ...c, s: c.s.trim() })).filter(c => c.s);
    }).filter(r => r.length);
    const starts = rows.flat().map(c => c.x).sort((a, b) => a - b); const cols = [];
    for (const x of starts) { const c = cols.find(v => Math.abs(v.x - x) < pageW * 0.018); if (c) { c.n++; c.x = (c.x * (c.n - 1) + x) / c.n; } else cols.push({ x, n: 1 }); }
    cols.sort((a, b) => a.x - b.x);
    return rows.map(r => { const out = []; for (const c of r) { let k = 0; for (let i = 0; i < cols.length; i++) if (c.x >= cols[i].x - pageW * 0.018) k = i; while (out[k] !== undefined && k < cols.length) k++; out[k] = c.s; } return Array.from(out, v => v ?? ''); });
  }
  const toNum = s => { const t = s.replace(/[\s$€£₹¥,]/g, ''); if (!/^[-+(]?\d*\.?\d+\)?%?$/.test(t) || /^0\d/.test(t)) return s; let v = parseFloat(t.replace(/[()%]/g, '')); if (/^\(.*\)$/.test(t)) v = -v; if (t.endsWith('%')) v /= 100; return Number.isFinite(v) ? v : s; };
  AT.tool('pdf-to-excel', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Convert to Excel', actionIcon: 'sheet',
    fields: [
      { n: 'sheets', t: 'seg', l: 'Worksheets', v: 'page', o: [['page', 'One sheet per page'], ['one', 'All pages in one sheet']] },
      { n: 'fmt', t: 'seg', l: 'Format', v: 'xlsx', o: [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV']] },
      { n: 'nums', t: 'check', l: 'Convert numbers (1,234.50 → number)', v: true },
      { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' },
    ],
    async run(items, o, prog) {
      await AT.load('xlsx'); const X = window.XLSX; const res = [];
      for (const [k, it] of items.entries()) {
        const js = await AT.openPdf(await bytesOf(it.file)); const pages = AT.parsePages(o.pages, js.numPages);
        const wb = X.utils.book_new(); let all = [];
        for (const [j, n] of pages.entries()) {
          prog.set((k + j / pages.length) / items.length, `Analyzing page ${n}…`);
          const { lines, width } = await pageLines(await js.getPage(n)); let rows = tableFromLines(lines, width);
          if (o.nums) rows = rows.map(r => r.map(toNum));
          if (o.sheets === 'page' && o.fmt === 'xlsx') X.utils.book_append_sheet(wb, sheet(rows), `Page ${n}`); else { if (all.length) all.push([]); all = all.concat(rows); }
        }
        if (!(wb.SheetNames.length || all.length)) throw new AT.UserError('No text was found — this PDF may be scanned. Run OCR PDF first.', '/tools/ocr-pdf');
        if (o.fmt === 'csv') res.push({ name: base(it.file) + '.csv', blob: new Blob(['﻿' + X.utils.sheet_to_csv(X.utils.aoa_to_sheet(all))], { type: 'text/csv;charset=utf-8' }) });
        else { if (!wb.SheetNames.length) X.utils.book_append_sheet(wb, sheet(all), 'PDF data'); res.push({ name: base(it.file) + '.xlsx', blob: new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }); }
        js.destroy();
      }
      return res;
      function sheet(rows) { const ws = X.utils.aoa_to_sheet(rows.length ? rows : [['(no text on this page)']]); const w = []; rows.forEach(r => r.forEach((v, i) => { w[i] = Math.min(60, Math.max(w[i] || 6, String(v).length + 2)); })); ws['!cols'] = w.map(x => ({ wch: x })); return ws; }
    },
  }));

  // =================================================================== PDF → PowerPoint
  AT.tool('pdf-to-powerpoint', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Convert to PowerPoint', actionIcon: 'presentation',
    fields: [{ n: 'q', t: 'select', l: 'Slide quality', v: '2', o: [['1.5', 'Standard'], ['2', 'High'], ['3', 'Very high']] }, { n: 'notes', t: 'check', l: 'Put page text into speaker notes', v: true }],
    async run(items, o, prog) {
      await AT.load('pptx'); const res = [];
      for (const [k, it] of items.entries()) {
        const js = await AT.openPdf(await bytesOf(it.file)); const p = new window.PptxGenJS();
        const vp0 = (await js.getPage(1)).getViewport({ scale: 1 }); const wIn = vp0.width / 72, hIn = vp0.height / 72;
        p.defineLayout({ name: 'PDF', width: wIn, height: hIn }); p.layout = 'PDF';
        for (let n = 1; n <= js.numPages; n++) {
          prog.set((k + (n - 1) / js.numPages) / items.length, `Slide ${n} of ${js.numPages}…`);
          const c = await AT.renderPage(js, n, { scale: +o.q * 1.5, maxW: 3000 }); const s = p.addSlide();
          s.addImage({ data: c.toDataURL('image/jpeg', 0.88), x: 0, y: 0, w: wIn, h: hIn });
          if (o.notes) { try { const tc = await (await js.getPage(n)).getTextContent(); const t = tc.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join('').trim(); if (t) s.addNotes(t.slice(0, 5000)); } catch { /* */ } }
          await AT.tick();
        }
        res.push({ name: base(it.file) + '.pptx', blob: await p.write({ outputType: 'blob' }) });
        js.destroy();
      }
      return res;
    },
  }));

  // =================================================================== PDF → Text
  AT.tool('pdf-to-text', root => {
    let last = '';
    const out = h('textarea', { class: 'inp', rows: 14, readonly: true, 'aria-label': 'Extracted text' });
    const view = h('div', { hidden: true }, h('div', { class: 'row', style: { justifyContent: 'space-between', margin: '16px 0 6px' } }, h('b', null, 'Extracted text'), h('button', { class: 'btn btn-s', type: 'button', html: ic('copy') + ' Copy all', onclick: () => AT.copy(last) })), out);
    const api = AT.fileTool(root, {
      accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Extract text', actionIcon: 'text-quote',
      fields: [{ n: 'layout', t: 'seg', l: 'Format', v: 'para', o: [['para', 'Clean paragraphs'], ['layout', 'Keep layout'], ['raw', 'Raw lines']] }, { n: 'sep', t: 'check', l: 'Add page separators', v: true }, { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' }],
      async run(items, o, prog) {
        const res = []; let preview = '';
        for (const [k, it] of items.entries()) {
          const js = await AT.openPdf(await bytesOf(it.file)); const pages = AT.parsePages(o.pages, js.numPages); let txt = '';
          for (const [j, n] of pages.entries()) {
            prog.set((k + j / pages.length) / items.length, `Page ${n}…`);
            const { lines } = await pageLines(await js.getPage(n)); let t;
            if (o.layout === 'para') t = paragraphs(lines).map(p => p.text.trim()).join('\n\n');
            else if (o.layout === 'raw') t = lines.map(l => l.text.trim()).join('\n');
            else { const cw = 5.2; let prevY = null; t = lines.map(l => { let s = '', col = 0; for (const it2 of l.items) { const target = Math.round(it2.x / cw); if (target > col) { s += ' '.repeat(target - col); col = target; } s += it2.s; col += it2.s.length; } const blank = prevY != null && l.y - prevY > l.size * 2 ? '\n' : ''; prevY = l.y; return blank + s.trimEnd(); }).join('\n'); }
            txt += (o.sep ? `${j ? '\n\n' : ''}----- Page ${n} -----\n\n` : j ? '\n\n' : '') + t;
          }
          if (!txt.replace(/-+ Page \d+ -+/g, '').trim()) throw new AT.UserError('No text found — this PDF is probably scanned. Use OCR PDF to recognize the text.', '/tools/ocr-pdf');
          preview += (items.length > 1 ? `===== ${it.file.name} =====\n` : '') + txt + '\n';
          res.push({ name: base(it.file) + '.txt', blob: new Blob([txt], { type: 'text/plain;charset=utf-8' }) });
          js.destroy();
        }
        last = preview.trim(); out.value = last.slice(0, 500000); view.hidden = false;
        return res;
      },
      extra: () => view,
    });
    void api;
  });

  // =================================================================== Extract images
  AT.tool('extract-images-from-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Extract images', actionIcon: 'images', zipName: 'pdf-images.zip',
    fields: [{ n: 'fmt', t: 'seg', l: 'Save as', v: 'png', o: [['png', 'PNG (lossless)'], ['jpg', 'JPG (smaller)']] }, { n: 'min', t: 'number', l: 'Ignore images smaller than (px)', v: 40, min: 0 }],
    async run(items, o, prog) {
      const lib = await AT.pdfjs(); const OPS = lib.OPS; const res = [];
      for (const [k, it] of items.entries()) {
        const js = await AT.openPdf(await bytesOf(it.file)); const seen = new Set(); let count = 0;
        for (let n = 1; n <= js.numPages; n++) {
          prog.set((k + (n - 1) / js.numPages) / items.length, `${it.file.name}: scanning page ${n}…`);
          const page = await js.getPage(n); const ops = await page.getOperatorList();
          for (let i = 0; i < ops.fnArray.length; i++) {
            const fn = ops.fnArray[i]; if (fn !== OPS.paintImageXObject && fn !== OPS.paintImageXObjectRepeat && fn !== OPS.paintInlineImageXObject) continue;
            const arg = ops.argsArray[i][0]; let img;
            if (typeof arg === 'string') { if (seen.has(arg)) continue; seen.add(arg); const store = arg.startsWith('g_') ? page.commonObjs : page.objs; img = await new Promise(r => { try { store.get(arg, r); } catch { r(null); } }); }
            else img = arg;
            if (!img || img.width < o.min || img.height < o.min) continue;
            const c = AT.canvas(img.width, img.height), x = c.getContext('2d');
            if (img.bitmap) x.drawImage(img.bitmap, 0, 0);
            else if (img.data) {
              const id = x.createImageData(img.width, img.height), d = id.data, s = img.data;
              if (img.kind === 3) d.set(s.subarray(0, d.length));
              else if (img.kind === 2) for (let p = 0, q2 = 0; p < d.length; p += 4, q2 += 3) { d[p] = s[q2]; d[p + 1] = s[q2 + 1]; d[p + 2] = s[q2 + 2]; d[p + 3] = 255; }
              else if (img.kind === 1) { const rowBytes = (img.width + 7) >> 3; for (let yy = 0; yy < img.height; yy++) for (let xx = 0; xx < img.width; xx++) { const bit = (s[yy * rowBytes + (xx >> 3)] >> (7 - (xx & 7))) & 1; const p = (yy * img.width + xx) * 4; d[p] = d[p + 1] = d[p + 2] = bit ? 255 : 0; d[p + 3] = 255; } }
              x.putImageData(id, 0, 0);
            } else continue;
            count++;
            res.push({ name: `${base(it.file)}-p${n}-img${count}.${o.fmt}`, blob: await AT.toBlob(c, o.fmt === 'png' ? 'image/png' : 'image/jpeg', 0.92), preview: true });
          }
          page.cleanup();
        }
        js.destroy();
      }
      if (!res.length) throw new AT.UserError('No embedded images were found in this PDF. Try PDF to JPG to save whole pages as images.', '/tools/pdf-to-jpg');
      return res;
    },
  }));
})();
