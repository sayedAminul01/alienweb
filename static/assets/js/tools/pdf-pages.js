/* PDF page tools: merge, split, remove, extract, organize, rotate, reverse, n-up, alternate-mix, resize */
(() => {
  const { h, ic, $$ } = AT;
  const PDF = '.pdf,application/pdf';
  const deg = d => PDFLib.degrees(((d % 360) + 360) % 360);
  const bb = p => { const b = p.getCropBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; };
  const base = f => AT.baseName(f.name);
  const bytesOf = f => f.arrayBuffer().then(b => new Uint8Array(b));
  const MM = 72 / 25.4;
  const SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28], tabloid: [792, 1224] };
  const SIZE_OPTS = [['a4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['a3', 'A3'], ['a5', 'A5'], ['tabloid', 'Tabloid']];

  async function copyAll(dst, src, idx) { (await dst.copyPages(src, idx)).forEach(p => dst.addPage(p)); }

  /** Draw an embedded page into a box, honouring its /Rotate, scaled to fit and centered. */
  function drawFit(page, emb, rot, x, y, w, hh, { noEnlarge = false, border = false } = {}) {
    rot = ((rot % 360) + 360) % 360;
    const W = emb.width, H = emb.height, side = rot % 180 !== 0;
    const dW = side ? H : W, dH = side ? W : H;
    let s = Math.min(w / dW, hh / dH); if (noEnlarge) s = Math.min(1, s);
    const dw = dW * s, dh = dH * s, bx = x + (w - dw) / 2, by = y + (hh - dh) / 2;
    const o = { xScale: s, yScale: s };
    if (rot === 0) Object.assign(o, { x: bx, y: by });
    else if (rot === 90) Object.assign(o, { x: bx, y: by + dh, rotate: deg(-90) });
    else if (rot === 180) Object.assign(o, { x: bx + dw, y: by + dh, rotate: deg(180) });
    else Object.assign(o, { x: bx + dw, y: by, rotate: deg(90) });
    page.drawPage(emb, o);
    if (border) page.drawRectangle({ x: bx, y: by, width: dw, height: dh, borderColor: PDFLib.rgb(0.6, 0.6, 0.6), borderWidth: 0.6 });
  }

  // =========================================================== MERGE
  AT.tool('merge-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', sortable: true, thumbs: 'pdf', range: true, min: 2, action: 'Merge PDF', actionIcon: 'combine',
    fields: [
      { n: 'name', t: 'text', l: 'Output file name', v: 'merged.pdf' },
      { n: 'odd', t: 'check', l: 'Start each file on an odd page (double-sided printing)', v: false, w: 1 },
      { n: 'outline', t: 'check', l: 'Add a bookmark for each file', v: true, w: 1 },
    ],
    note: `${ic('info')} Drag files to change the order. Type page ranges to merge only some pages.`,
    async run(items, o, prog) {
      const out = await AT.newPdf(); const marks = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Adding ${it.file.name}…`);
        const src = await AT.pdfLib(await bytesOf(it.file));
        const n = src.getPageCount();
        const idx = it.range.trim() ? AT.parsePages(it.range, n, true).map(p => p - 1) : [...Array(n).keys()];
        if (o.odd && out.getPageCount() % 2 === 1) { const last = out.getPage(out.getPageCount() - 1).getSize(); out.addPage([last.width, last.height]); }
        marks.push([AT.baseName(it.file.name), out.getPageCount()]);
        await copyAll(out, src, idx);
        await AT.tick();
      }
      if (o.outline) addOutline(out, marks);
      prog.set(1, 'Saving…');
      let name = (o.name || 'merged').trim(); if (!/\.pdf$/i.test(name)) name += '.pdf';
      return { name, blob: await AT.savePdf(out) };
    },
  }));

  /** Simple flat outline (bookmarks) pointing at page indexes. */
  function addOutline(doc, marks) {
    try {
      const { PDFName, PDFString, PDFNumber } = PDFLib; const ctx = doc.context;
      const outlineRef = ctx.nextRef(); const refs = marks.map(() => ctx.nextRef());
      marks.forEach(([title, pi], i) => {
        const pageRef = doc.getPage(pi).ref;
        const d = { Title: PDFString.of(title), Parent: outlineRef, Dest: ctx.obj([pageRef, PDFName.of('XYZ'), null, null, null]) };
        if (i > 0) d.Prev = refs[i - 1]; if (i < refs.length - 1) d.Next = refs[i + 1];
        ctx.assign(refs[i], ctx.obj(d));
      });
      ctx.assign(outlineRef, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: PDFNumber.of(refs.length) }));
      doc.catalog.set(PDFName.of('Outlines'), outlineRef);
    } catch (e) { console.warn('outline skipped', e); }
  }

  // =========================================================== SPLIT
  AT.tool('split-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'a PDF file', multiple: false, thumbs: 'pdf', action: 'Split PDF', actionIcon: 'scissors', zipName: 'split-pdf.zip',
    fields: [
      { n: 'mode', t: 'seg', l: 'Split method', v: 'ranges', w: 1, o: [['ranges', 'Custom ranges'], ['every', 'Every N pages'], ['all', 'Every page'], ['size', 'By file size'], ['half', 'In half']] },
      { n: 'ranges', t: 'text', l: 'Page ranges — each range becomes one file', v: '1-3, 4-', ph: 'e.g. 1-3, 4-6, 7-', w: 1, show: v => v.mode === 'ranges' },
      { n: 'n', t: 'number', l: 'Pages per file', v: 2, min: 1, show: v => v.mode === 'every' },
      { n: 'mb', t: 'number', l: 'Maximum size per file (MB)', v: 5, min: 0.1, step: 0.5, show: v => v.mode === 'size' },
      { n: 'merge', t: 'check', l: 'Merge all ranges into one PDF', v: false, show: v => v.mode === 'ranges', w: 1 },
    ],
    async run([it], o, prog) {
      const src = await AT.pdfLib(await bytesOf(it.file)); const n = src.getPageCount(); const b = base(it.file);
      let groups = [];
      if (o.mode === 'ranges') groups = o.ranges.split(/[,;]+/).map(s => s.trim()).filter(Boolean).map(r => AT.parsePages(r, n, true));
      else if (o.mode === 'every') { const k = Math.max(1, Math.round(o.n)); for (let i = 1; i <= n; i += k) groups.push(Array.from({ length: Math.min(k, n - i + 1) }, (_, j) => i + j)); }
      else if (o.mode === 'all') groups = Array.from({ length: n }, (_, i) => [i + 1]);
      else if (o.mode === 'half') { const m = Math.ceil(n / 2); groups = [Array.from({ length: m }, (_, i) => i + 1), Array.from({ length: n - m }, (_, i) => m + i + 1)].filter(g => g.length); }
      else groups = await bySize(src, n, o.mb * 1048576, prog);
      if (!groups.length) throw new AT.UserError('Enter at least one page range.');
      if (o.mode === 'ranges' && o.merge) groups = [groups.flat()];
      const res = [];
      for (const [k, g] of groups.entries()) {
        prog.set(k / groups.length, `Creating part ${k + 1} of ${groups.length}…`);
        const d = await AT.newPdf(); await copyAll(d, src, g.map(p => p - 1));
        const label = g.length === 1 ? `page-${g[0]}` : isRun(g) ? `pages-${g[0]}-${g[g.length - 1]}` : `part-${k + 1}`;
        res.push({ name: `${b}-${label}.pdf`, blob: await AT.savePdf(d) });
        if (k % 5 === 4) await AT.tick();
      }
      return res;
    },
  }));
  const isRun = g => g.every((p, i) => i === 0 || p === g[i - 1] + 1);
  async function bySize(src, n, limit, prog) {
    const sizes = [];
    for (let i = 0; i < n; i++) {
      prog.set(i / n * 0.5, `Measuring page ${i + 1}…`);
      const d = await PDFLib.PDFDocument.create(); await copyAll(d, src, [i]); sizes.push((await d.save()).length);
    }
    const groups = []; let cur = [], tot = 0;
    sizes.forEach((s, i) => { if (cur.length && tot + s > limit) { groups.push(cur); cur = []; tot = 0; } cur.push(i + 1); tot += s; });
    if (cur.length) groups.push(cur);
    return groups;
  }

  // =========================================================== visual page grid (remove / extract / rotate / organize)
  const MODES = {
    'remove-pdf-pages': { click: 'del', action: 'Remove pages', icon: 'trash-2', hint: 'Tap the pages you want to delete, or type a range.' },
    'extract-pdf-pages': { click: 'sel', action: 'Extract pages', icon: 'file-output', hint: 'Tap the pages you want to keep in the new PDF, or type a range.' },
    'rotate-pdf': { click: 'rot', action: 'Save rotated PDF', icon: 'rotate-cw', hint: 'Tap a page to rotate it 90° clockwise, or rotate all pages at once.' },
    'organize-pdf': { click: 'none', action: 'Save PDF', icon: 'check', hint: 'Drag pages by the handle to reorder. Rotate, delete or insert blank pages with the buttons on each page.' },
  };
  for (const slug of Object.keys(MODES)) AT.tool(slug, root => AT.singleFile(root, { accept: PDF, label: slug === 'organize-pdf' ? 'PDF files' : 'a PDF file', multiple: slug === 'organize-pdf', onFile: (f, area) => pageGrid(area, slug, Array.isArray(f) ? f : [f]) }));

  async function pageGrid(area, slug, files) {
    const M = MODES[slug];
    const sources = []; let pages = []; let uid = 0;
    const grid = h('div', { class: 'pgrid', role: 'list' });
    const info = h('p', { class: 'note', html: ic('info') + ' ' + M.hint });
    const tb = h('div', { class: 'toolbar' });
    const actBtn = h('button', { class: 'btn btn-p btn-lg', type: 'button', disabled: true, html: ic('loader-circle') + ' Loading pages…' });
    const work = h('div');
    const outSeg = slug === 'extract-pdf-pages' ? AT.fields([{ n: 'out', t: 'seg', l: 'Output', v: 'one', o: [['one', 'One PDF'], ['each', 'One file per page']] }]) : null;
    area.append(tb, info, grid, outSeg ? outSeg.el : '', h('div', { class: 'actbar stick' }, actBtn), work);

    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); queue(e.target._pg); } }), { rootMargin: '300px' });
    let chain = Promise.resolve();
    const queue = pg => { chain = chain.then(() => renderThumb(pg)).catch(() => {}); };
    async function renderThumb(pg) {
      if (pg.i < 0) return;
      const c = await AT.renderPage(sources[pg.s].js, pg.i + 1, { width: Math.min(2, devicePixelRatio || 1) * 140 });
      c.setAttribute('aria-hidden', 'true'); pg.cv.replaceWith(c); pg.cv = c; styleRot(pg);
    }
    async function addFile(file) {
      const bytes = await bytesOf(file);
      const js = await AT.openPdf(bytes);
      const lib = await AT.pdfLib(bytes);
      const s = sources.push({ js, lib, name: file.name }) - 1;
      for (let i = 0; i < lib.getPageCount(); i++) {
        const p = lib.getPage(i), base = ((p.getRotation().angle % 360) + 360) % 360;
        let { width, height } = p.getSize(); try { const cb = p.getCropBox(); if (cb.width > 0 && cb.height > 0) ({ width, height } = cb); } catch {}
        const pg = { k: uid++, s, i, base, rot: 0, sel: false, del: false, ar: base % 180 ? height / width : width / height };
        pages.push(pg); makeTile(pg);
      }
    }
    function makeTile(pg) {
      pg.cv = pg.i < 0 ? h('div', { class: 'blank' }) : h('div', { class: 'blank', style: { background: 'var(--bg3)' } });
      const btns = h('div', { class: 'pbtns' });
      if (slug === 'organize-pdf') {
        btns.append(h('button', { type: 'button', class: 'grip', title: 'Drag to move', 'aria-label': 'Drag to move', html: ic('grip-vertical') }),
          h('span', { style: { display: 'flex', gap: '4px' } },
            h('button', { type: 'button', title: 'Rotate', 'aria-label': 'Rotate page', html: ic('rotate-cw'), onclick: e => { e.stopPropagation(); pg.rot += 90; styleRot(pg); } }),
            h('button', { type: 'button', title: 'Insert blank page after', 'aria-label': 'Insert blank page after', html: ic('file-plus'), onclick: e => { e.stopPropagation(); insertBlank(pg); } }),
            h('button', { type: 'button', title: 'Delete', 'aria-label': 'Delete page', html: ic('trash-2'), onclick: e => { e.stopPropagation(); pages = pages.filter(x => x !== pg); pg.el.remove(); renumber(); } })));
      } else if (slug === 'rotate-pdf') {
        btns.append(h('button', { type: 'button', 'aria-label': 'Rotate left', html: ic('rotate-ccw'), onclick: e => { e.stopPropagation(); pg.rot -= 90; styleRot(pg); } }),
          h('button', { type: 'button', 'aria-label': 'Rotate right', html: ic('rotate-cw'), onclick: e => { e.stopPropagation(); pg.rot += 90; styleRot(pg); } }));
      }
      pg.num = h('span', { class: 'num' });
      pg.el = h('div', { class: 'pg', role: 'listitem', tabindex: '0', style: { '--ar': pg.ar } }, btns, pg.cv, pg.num);
      pg.el._pg = pg;
      pg.el.addEventListener('click', () => click(pg));
      pg.el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(pg); } });
      grid.append(pg.el);
      if (pg.i >= 0) io.observe(pg.el);
    }
    function insertBlank(after) {
      const src = after.i >= 0 ? sources[after.s].lib.getPage(after.i).getSize() : { width: after.w, height: after.h };
      const side = ((after.base + after.rot) % 180) !== 0;
      const pg = { k: uid++, s: -1, i: -1, base: 0, rot: 0, w: side ? src.height : src.width, h: side ? src.width : src.height };
      pg.ar = pg.w / pg.h;
      pages.splice(pages.indexOf(after) + 1, 0, pg); makeTile(pg); after.el.after(pg.el); renumber();
    }
    function styleRot(pg) {
      const r = ((pg.rot % 360) + 360) % 360, c = pg.cv;
      const s = r % 180 ? Math.min(pg.ar, 1 / pg.ar) : 1;
      c.style.transform = r ? `rotate(${r}deg) scale(${s})` : '';
    }
    function click(pg) {
      if (M.click === 'del') pg.del = !pg.del;
      else if (M.click === 'sel') pg.sel = !pg.sel;
      else if (M.click === 'rot') { pg.rot += 90; styleRot(pg); }
      paint();
    }
    function paint() {
      for (const pg of pages) { pg.el.classList.toggle('del', pg.del); pg.el.classList.toggle('sel', pg.sel); pg.el.setAttribute('aria-pressed', String(pg.del || pg.sel)); }
      const nd = pages.filter(p => p.del).length, ns = pages.filter(p => p.sel).length;
      if (slug === 'remove-pdf-pages') { actBtn.innerHTML = ic('trash-2') + ` Remove ${nd} page${nd === 1 ? '' : 's'}`; actBtn.disabled = !nd || nd === pages.length; }
      else if (slug === 'extract-pdf-pages') { actBtn.innerHTML = ic('file-output') + ` Extract ${ns} page${ns === 1 ? '' : 's'}`; actBtn.disabled = !ns; }
      else { actBtn.innerHTML = ic(M.icon) + ' ' + M.action; actBtn.disabled = !pages.length; }
    }
    function renumber() { pages = $$('.pg', grid).map(el => el._pg); pages.forEach((p, i) => { p.num.textContent = p.i < 0 ? `${i + 1} · blank` : (sources.length > 1 ? `${i + 1} · ${AT.baseName(sources[p.s].name).slice(0, 10)}` : `${i + 1}`); }); paint(); }

    // toolbar
    const range = h('input', { class: 'inp', placeholder: 'e.g. 1-3, 8', style: { width: '140px' }, 'aria-label': 'Page range' });
    const applyRange = () => { try { const set = new Set(AT.parsePages(range.value, pages.length)); pages.forEach((p, i) => { p[M.click] = set.has(i + 1); }); paint(); } catch (e) { AT.toast(e.message, 'err'); } };
    range.addEventListener('keydown', e => { if (e.key === 'Enter') applyRange(); });
    const B = (label, icon, fn) => h('button', { class: 'btn', type: 'button', html: (icon ? ic(icon) + ' ' : '') + label, onclick: fn });
    if (M.click === 'del' || M.click === 'sel') {
      tb.append(range, B('Select', 'check', applyRange),
        B('All', null, () => { pages.forEach(p => { p[M.click] = true; }); paint(); }), B('None', null, () => { pages.forEach(p => { p[M.click] = false; }); paint(); }),
        B('Odd', null, () => { pages.forEach((p, i) => { p[M.click] = i % 2 === 0; }); paint(); }), B('Even', null, () => { pages.forEach((p, i) => { p[M.click] = i % 2 === 1; }); paint(); }));
    } else if (slug === 'rotate-pdf') {
      tb.append(B('Rotate all left', 'rotate-ccw', () => { pages.forEach(p => { p.rot -= 90; styleRot(p); }); }), B('Rotate all right', 'rotate-cw', () => { pages.forEach(p => { p.rot += 90; styleRot(p); }); }),
        B('Landscape → portrait', null, () => { pages.forEach(p => { const r = ((p.base + p.rot) % 180 + 180) % 180; const land = r ? p.ar < 1 : p.ar > 1; if (land) { p.rot += 90; styleRot(p); } }); }),
        B('Reset', 'undo-2', () => { pages.forEach(p => { p.rot = 0; styleRot(p); }); }));
    } else {
      const more = h('input', { type: 'file', accept: PDF, multiple: true, hidden: true, onchange: async () => { for (const f of more.files) { try { await addFile(f); } catch (e) { AT.toast(e.message, 'err'); } } more.value = ''; renumber(); } });
      tb.append(more, B('Add PDF', 'plus', () => more.click()), B('Blank page at end', 'file-plus', () => { if (pages.length) insertBlank(pages[pages.length - 1]); }),
        B('Reverse', 'arrow-down-up', () => { pages.reverse().forEach(p => grid.append(p.el)); renumber(); }),
        B('Rotate all', 'rotate-cw', () => pages.forEach(p => { p.rot += 90; styleRot(p); })));
      AT.sortable(grid, { item: '.pg', handle: '.grip', onEnd: renumber });
    }

    actBtn.addEventListener('click', async () => {
      work.replaceChildren(); actBtn.disabled = true; const prog = AT.progress(work);
      try {
        const b = AT.baseName(sources[0].name);
        let keep = pages;
        if (slug === 'remove-pdf-pages') keep = pages.filter(p => !p.del);
        if (slug === 'extract-pdf-pages') keep = pages.filter(p => p.sel);
        const build = async list => {
          const out = await AT.newPdf();
          for (const p of list) {
            if (p.i < 0) { out.addPage([p.w, p.h]); continue; }
            const [cp] = await out.copyPages(sources[p.s].lib, [p.i]);
            if (p.rot) cp.setRotation(deg(p.base + p.rot));
            out.addPage(cp);
          }
          return AT.savePdf(out);
        };
        let res;
        if (slug === 'extract-pdf-pages' && outSeg.get().out === 'each') {
          res = [];
          for (const [k, p] of keep.entries()) { prog.set(k / keep.length, `Page ${k + 1}/${keep.length}`); res.push({ name: `${b}-page-${pages.indexOf(p) + 1}.pdf`, blob: await build([p]) }); }
        } else {
          prog.set(0.5, 'Building PDF…');
          const suffix = { 'remove-pdf-pages': 'removed', 'extract-pdf-pages': 'extracted', 'rotate-pdf': 'rotated', 'organize-pdf': 'organized' }[slug];
          res = [{ name: `${b}-${suffix}.pdf`, blob: await build(keep) }];
        }
        prog.done();
        AT.results(work, res, { zipName: b + '-pages.zip' });
      } catch (e) { prog.done(); AT.showError(work, e); }
      finally { paint(); }
    });

    for (const f of files) await addFile(f);
    renumber();
  }

  // =========================================================== REVERSE
  AT.tool('reverse-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Reverse PDF', actionIcon: 'arrow-down-up',
    fields: [{ n: 'range', t: 'text', l: 'Reverse only these pages (optional)', v: '', ph: 'all pages' }],
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Reversing ${it.file.name}…`);
        const src = await AT.pdfLib(await bytesOf(it.file)); const n = src.getPageCount();
        let order = [...Array(n).keys()];
        if (o.range.trim()) {
          const sel = AT.parsePages(o.range, n).map(p => p - 1); const rev = [...sel].reverse();
          order = order.map(i => sel.includes(i) ? rev[sel.indexOf(i)] : i);
        } else order.reverse();
        const out = await AT.newPdf(); await copyAll(out, src, order);
        res.push({ name: base(it.file) + '-reversed.pdf', blob: await AT.savePdf(out) });
      }
      return res;
    },
  }));

  // =========================================================== N-UP
  AT.tool('n-up-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'a PDF file', multiple: false, thumbs: 'pdf', action: 'Create N-up PDF', actionIcon: 'layout-panel-left',
    fields: [
      { n: 'n', t: 'seg', l: 'Pages per sheet', v: '4', o: [['2', '2'], ['4', '4'], ['6', '6'], ['8', '8'], ['9', '9'], ['16', '16']] },
      { n: 'size', t: 'select', l: 'Paper size', v: 'a4', o: SIZE_OPTS },
      { n: 'orient', t: 'seg', l: 'Orientation', v: 'auto', o: [['auto', 'Auto'], ['p', 'Portrait'], ['l', 'Landscape']] },
      { n: 'order', t: 'seg', l: 'Page order', v: 'h', o: [['h', 'Across ⇢'], ['v', 'Down ⇣']] },
      { n: 'margin', t: 'number', l: 'Margin (mm)', v: 8, min: 0 },
      { n: 'gap', t: 'number', l: 'Gap between pages (mm)', v: 4, min: 0 },
      { n: 'border', t: 'check', l: 'Draw a thin border around pages', v: true },
    ],
    async run([it], o) {
      const src = await AT.pdfLib(await bytesOf(it.file)); const n = +o.n;
      const grids = { 2: [1, 2], 4: [2, 2], 6: [2, 3], 8: [2, 4], 9: [3, 3], 16: [4, 4] }; // cols x rows in portrait
      let [cols, rows] = grids[n];
      const first = src.getPage(0), fs = first.getSize(), fr = first.getRotation().angle % 180;
      const srcPortrait = (fr ? fs.width > fs.height : fs.height >= fs.width);
      let land = o.orient === 'l' || (o.orient === 'auto' && (n === 2 || n === 8 ? srcPortrait : !srcPortrait));
      if (land) [cols, rows] = [rows, cols];
      let [W, H] = SIZES[o.size]; if (land) [W, H] = [H, W];
      const m = o.margin * MM, g = o.gap * MM, cw = (W - 2 * m - g * (cols - 1)) / cols, ch = (H - 2 * m - g * (rows - 1)) / rows;
      const out = await AT.newPdf(); const total = src.getPageCount();
      const srcPages = src.getPages(); const embs = await out.embedPages(srcPages, srcPages.map(bb));
      for (let i = 0; i < total; i += n) {
        const sheet = out.addPage([W, H]);
        for (let j = 0; j < n && i + j < total; j++) {
          const c = o.order === 'h' ? j % cols : Math.floor(j / rows), r = o.order === 'h' ? Math.floor(j / cols) : j % rows;
          drawFit(sheet, embs[i + j], srcPages[i + j].getRotation().angle, m + c * (cw + g), H - m - (r + 1) * ch - r * g, cw, ch, { border: o.border });
        }
      }
      return { name: `${base(it.file)}-${n}-up.pdf`, blob: await AT.savePdf(out) };
    },
  }));

  // =========================================================== ALTERNATE & MIX
  AT.tool('alternate-mix-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', sortable: true, thumbs: 'pdf', min: 2, action: 'Mix PDFs', actionIcon: 'shuffle',
    note: `${ic('info')} First file = front sides (odd pages), second file = back sides (even pages). Works with more than two files too.`,
    fields: [
      { n: 'rev', t: 'check', l: 'Reverse the order of the second file (back sides scanned last-to-first)', v: true, w: 1 },
      { n: 'step', t: 'number', l: 'Pages to take from each file per turn', v: 1, min: 1 },
    ],
    async run(items, o) {
      const docs = []; for (const it of items) docs.push(await AT.pdfLib(await bytesOf(it.file)));
      const lists = docs.map((d, i) => { const l = [...Array(d.getPageCount()).keys()]; return o.rev && i === 1 ? l.reverse() : l; });
      const out = await AT.newPdf(); const step = Math.max(1, Math.round(o.step)); const ptr = lists.map(() => 0);
      while (ptr.some((p, i) => p < lists[i].length)) {
        for (let i = 0; i < docs.length; i++) {
          const take = lists[i].slice(ptr[i], ptr[i] + step); ptr[i] += step;
          if (take.length) await copyAll(out, docs[i], take);
        }
      }
      return { name: base(items[0].file) + '-mixed.pdf', blob: await AT.savePdf(out) };
    },
  }));

  // =========================================================== RESIZE
  AT.tool('resize-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Resize pages', actionIcon: 'scaling',
    fields: [
      { n: 'size', t: 'select', l: 'New page size', v: 'a4', o: [...SIZE_OPTS, ['custom', 'Custom (mm)']] },
      { n: 'orient', t: 'seg', l: 'Orientation', v: 'match', o: [['match', 'Match each page'], ['p', 'Portrait'], ['l', 'Landscape']] },
      { n: 'w', t: 'number', l: 'Width (mm)', v: 210, show: v => v.size === 'custom' },
      { n: 'h', t: 'number', l: 'Height (mm)', v: 297, show: v => v.size === 'custom' },
      { n: 'margin', t: 'number', l: 'Margin (mm)', v: 0, min: 0 },
      { n: 'noEnlarge', t: 'check', l: "Don't enlarge smaller pages", v: false },
    ],
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Resizing ${it.file.name}…`);
        const src = await AT.pdfLib(await bytesOf(it.file)); const out = await AT.newPdf();
        const srcPages = src.getPages(); const embs = await out.embedPages(srcPages, srcPages.map(bb));
        srcPages.forEach((sp, i) => {
          let [W, H] = o.size === 'custom' ? [o.w * MM, o.h * MM] : SIZES[o.size];
          const s = sp.getSize(), rot = sp.getRotation().angle % 180; const land = rot ? s.height > s.width : s.width > s.height;
          if ((o.orient === 'match' && land) || o.orient === 'l') { if (W < H) [W, H] = [H, W]; } else if (W > H) [W, H] = [H, W];
          const pg = out.addPage([W, H]); const m = o.margin * MM;
          drawFit(pg, embs[i], sp.getRotation().angle, m, m, W - 2 * m, H - 2 * m, { noEnlarge: o.noEnlarge });
        });
        res.push({ name: `${base(it.file)}-${o.size}.pdf`, blob: await AT.savePdf(out) });
      }
      return res;
    },
  }));
})();
