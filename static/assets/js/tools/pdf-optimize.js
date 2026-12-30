/* PDF optimize & security: compress, grayscale, repair, OCR, flatten, compare, protect, unlock */
(() => {
  const { h, ic, $, $$ } = AT;
  const PDF = '.pdf,application/pdf';
  const bytesOf = f => f.arrayBuffer().then(b => new Uint8Array(b));
  const base = f => AT.baseName(f.name);
  const pdfBlob = b => new Blob([b], { type: 'application/pdf' });

  /** Re-render every page as an image into a new PDF (used by extreme compression, grayscale, flatten-all, repair fallback). */
  async function rasterize(bytes, { dpi = 150, q = 0.75, mode = 'color', pages, prog, label = 'Rendering', cache } = {}) {
    const js = await AT.openPdf(bytes); const out = await AT.newPdf(); const n = js.numPages;
    const list = pages || Array.from({ length: n }, (_, i) => i + 1);
    for (let i = 1; i <= n; i++) {
      prog && prog.set((i - 1) / n, `${label} page ${i} of ${n}…`);
      const page = await js.getPage(i); const vp = page.getViewport({ scale: 1 });
      if (!list.includes(i)) continue;
      let c;
      if (cache && n <= 8 && dpi <= 200) {                               // several tries on a short PDF: draw each page once at 200 DPI, then scale it down
        if (!cache.has(i)) cache.set(i, await AT.renderPage(js, i, { scale: 200 / 72 }));
        const src = cache.get(i), k = dpi / 200; c = AT.scaleImage(src, src.width * k, src.height * k);
      } else c = await AT.renderPage(js, i, { scale: dpi / 72 });
      if (mode !== 'color') toGray(c, mode === 'bw');
      if (mode === 'bw') { addBwPage(out, c, vp.width, vp.height); if (i % 3 === 0) await AT.tick(); continue; }
      const png = false;
      const blob = await AT.toBlob(c, png ? 'image/png' : 'image/jpeg', q);
      const buf = new Uint8Array(await blob.arrayBuffer());
      const img = png ? await out.embedPng(buf) : await out.embedJpg(buf);
      const p = out.addPage([vp.width, vp.height]); p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      if (i % 3 === 0) await AT.tick();
    }
    js.destroy();
    return out;
  }
  /** Add a page holding a black-and-white canvas as a 1-bit image (Flate): pure black and white pages stay sharp and tiny. */
  function addBwPage(out, c, pw, ph) {
    const w = c.width, hh = c.height, d = c.getContext('2d').getImageData(0, 0, w, hh).data, row = (w + 7) >> 3, bits = new Uint8Array(row * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] >= 128) bits[y * row + (x >> 3)] |= 0x80 >> (x & 7);   // 1 = white
    const { pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = PDFLib;
    const ref = out.context.register(out.context.flateStream(bits, { Type: 'XObject', Subtype: 'Image', Width: w, Height: hh, ColorSpace: 'DeviceGray', BitsPerComponent: 1 }));
    const page = out.addPage([pw, ph]), name = page.node.newXObject('BW', ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(pw, 0, 0, ph, 0, 0), drawObject(name), popGraphicsState());
  }
  function toGray(c, bw) {
    const w = c.width, hh = c.height, x = c.getContext('2d'), d = x.getImageData(0, 0, w, hh), a = d.data;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    if (bw) {                                                            // compare with the paper brightness nearby, so shadows and grey paper stay white
      const B = Math.max(24, Math.round(Math.max(w, hh) / 36)), cols = Math.ceil(w / B), rows = Math.ceil(hh / B), paper = new Float32Array(cols * rows), all = new Uint32Array(256);
      const pct = (hist, n, f) => { let k = n * f, v = 255; while (v > 0 && (k -= hist[v]) > 0) v--; return v; };
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const hist = new Uint32Array(256); let n = 0;
        for (let y = r * B; y < Math.min(hh, r * B + B); y++) for (let z = q * B; z < Math.min(w, q * B + B); z++) { const v = a[(y * w + z) * 4]; hist[v]++; all[v]++; n++; }
        paper[r * cols + q] = pct(hist, n, 0.2);
      }
      const usual = pct(all, w * hh, 0.3); for (let i = 0; i < paper.length; i++) paper[i] = Math.max(paper[i], usual * 0.55);   // inside a dark picture or a solid bar
      const at = (r, q) => paper[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, q))];
      for (let y = 0; y < hh; y++) {
        const fy = y / B - 0.5, r = Math.floor(fy), ty = fy - r;
        for (let z = 0; z < w; z++) {
          const fx = z / B - 0.5, q = Math.floor(fx), tx = fx - q, i = (y * w + z) * 4;
          const p = (at(r, q) * (1 - tx) + at(r, q + 1) * tx) * (1 - ty) + (at(r + 1, q) * (1 - tx) + at(r + 1, q + 1) * tx) * ty;
          a[i] = a[i + 1] = a[i + 2] = a[i] > p * 0.7 ? 255 : 0;
        }
      }
    }
    x.putImageData(d, 0, 0);
  }
  /** Is the first page mostly paper with writing on it? Photos must never be switched to black & white without asking. */
  async function looksLikeDocument(bytes) {
    const js = await AT.openPdf(bytes);
    try {
      const c = await AT.renderPage(js, 1, { scale: 0.5 }), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, hist = new Uint32Array(256), n = a.length / 4;
      for (let i = 0; i < a.length; i += 4) hist[(a[i] * 299 + a[i + 1] * 587 + a[i + 2] * 114) / 1000 | 0]++;
      let k = n * 0.3, paper = 255; while (paper > 0 && (k -= hist[paper]) > 0) paper--;
      let near = 0, sat = 0; for (let v = Math.max(0, paper - 28); v < 256; v++) near += hist[v];
      for (let i = 0; i < a.length; i += 4) if (Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2]) > 60) sat++;
      return paper > 110 && near > n * 0.5 && sat < n * 0.25;
    } finally { js.destroy(); }
  }

  // =========================================================== COMPRESS
  AT.tool('compress-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Compress PDF', actionIcon: 'minimize-2', zipName: 'compressed-pdfs.zip',
    fields: [
      { n: 'level', t: 'seg', l: 'Compression level', v: 'rec', w: 1, o: [['basic', 'Basic · lossless'], ['rec', 'Recommended'], ['strong', 'Strong'], ['extreme', 'Extreme']] },
      { n: 'gray', t: 'check', l: 'Convert images to grayscale', v: false, show: v => v.level !== 'basic' },
      { n: 'meta', t: 'check', l: 'Remove metadata', v: true },
    ],
    note: `${ic('info')} <b>Recommended</b> keeps text sharp and only recompresses images. <b>Extreme</b> turns pages into images for the smallest size (text is no longer selectable).`,
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        const step = (p, t) => prog.set((k + p) / items.length, `${it.file.name}: ${t}`);
        const orig = await bytesOf(it.file); let outBytes;
        if (o.level === 'extreme') {
          const d = await rasterize(orig, { dpi: 96, q: 0.55, mode: o.gray ? 'gray' : 'color', prog: { set: (p, t) => step(p * 0.8, t) }, label: 'Compressing' });
          outBytes = await d.save({ useObjectStreams: true });
        } else {
          let cur = orig;
          if (o.level !== 'basic' || o.meta) {
            const doc = await AT.pdfLib(orig);
            if (o.level !== 'basic') {
              const cfg = o.level === 'strong' ? { maxDim: 1100, q: 0.55 } : { maxDim: 1700, q: 0.72 };
              await recompressImages(doc, { ...cfg, gray: o.gray }, (p, t) => step(p * 0.8, t));
            }
            if (o.meta) stripMeta(doc);
            cur = await doc.save({ useObjectStreams: true });
          }
          step(0.85, 'optimizing structure…');
          try { const q = await AT.qpdf(cur, ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', 'IN', 'OUT']); if (q.length < cur.length) cur = q; } catch (e) { console.warn('qpdf pass skipped', e); }
          outBytes = cur;
        }
        const better = outBytes.length < orig.length;
        res.push({ name: base(it.file) + '-compressed.pdf', blob: pdfBlob(better ? outBytes : orig), orig: orig.length, note: better ? '' : 'already optimized — original kept' });
      }
      return res;
    },
  }));

  // =========================================================== COMPRESS TO A TARGET SIZE (KB / MB)
  // Upload forms count 1 KB as 1,000 or 1,024 bytes; the result is kept under target × 1,000 bytes so it passes either way.
  // First try to keep the text selectable (recompress the images inside); only if that is not enough, turn pages into images.
  const QPDF_OPT = ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', 'IN', 'OUT'];
  // 1-bit pages are tiny, so black & white can afford sharper resolutions
  const BW_STEPS = [[300, 1], [240, 1], [200, 1], [170, 1], [150, 1], [134, 1], [120, 1], [100, 1], [84, 1], [72, 1], [62, 1], [52, 1], [44, 1]];
  const RASTER_STEPS = [[200, 0.8], [175, 0.78], [150, 0.75], [130, 0.7], [110, 0.62], [96, 0.55], [84, 0.5], [72, 0.45], [62, 0.4], [52, 0.35], [44, 0.3]];
  async function pdfToTarget(orig, maxB, { gray }, step) {
    if (orig.length <= maxB) return { bytes: orig, how: 'already under the target, original kept' };
    let best = orig; const t0 = performance.now(), cache = new Map();
    // Pictures inside the PDF: one setting t from 0 (800 px, quality 40%) to 1 (3000 px, 85%). Search for the largest t that fits, so a
    // 1 MB limit gives a much sharper file than a 100 KB limit instead of stopping at the first small one.
    const cfgOf = t => ({ maxDim: Math.round(800 * Math.pow(3000 / 800, t)), q: 0.4 + 0.45 * t });
    let lo = null, hi = null, t = 0.55, fit = null;
    for (let i = 0; i < 7; i++) {
      step(0.04 + i * 0.045, `finding the best quality (try ${i + 1})…`);
      const doc = await AT.pdfLib(orig); await recompressImages(doc, { ...cfgOf(t), gray }, () => {}); stripMeta(doc);
      let b = await doc.save({ useObjectStreams: true });
      try { const q = await AT.qpdf(b, QPDF_OPT); if (q.length < b.length) b = q; } catch (e) { console.warn('qpdf pass skipped', e); }
      if (b.length < best.length) best = b;
      if (b.length <= maxB) { fit = { bytes: b, t }; lo = { t, n: b.length }; if (t >= 1 || b.length >= maxB * 0.92) break; }
      else { if (hi && b.length > hi.n * 0.99) break; hi = { t, n: b.length }; if (t <= 0) break; }     // no change: the size is not in the pictures
      if (fit && performance.now() - t0 > 20000) break;                  // a long document: a good fit is enough
      if (lo && hi) { const k = Math.log(maxB * 0.96 / lo.n) / Math.log(hi.n / lo.n); t = lo.t + (hi.t - lo.t) * Math.min(0.9, Math.max(0.1, k)); if (hi.t - lo.t < 0.015) break; }
      else t = lo ? Math.min(1, t + 0.45) : Math.max(0, t - 0.275);
    }
    const KEPT = { how: 'only the pictures inside were compressed, so any text stays selectable' + (fit && fit.t < 0.15 && !gray ? ' · tip: for a scan, tick “Black & white” for sharper text' : '') };
    // A plain scan squeezed below about 80 DPI is hard to read. It has no text to protect, so sharp black & white pages may be better.
    let weak = false;
    if (fit) {
      if (fit.t < 0.4) { const js = await AT.openPdf(orig); try { const pg = await js.getPage(1), v = pg.getViewport({ scale: 1 }), tx = await pg.getTextContent(); weak = !tx.items.some(x => x.str.trim()) && cfgOf(fit.t).maxDim / (Math.max(v.width, v.height) / 72) < (gray ? 110 : 80) && (gray || await looksLikeDocument(orig)); } finally { js.destroy(); } }
      if (!weak) return { bytes: fit.bytes, ...KEPT };
    }
    // Pages as images: binary search over quality steps for the best quality that fits. Colour first; if colour would be
    // blurry (under 84 DPI) or cannot fit, also try black & white, which stays sharper at the same size.
    let tries = 0;
    const search = async mode => {
      const steps = mode === 'bw' ? BW_STEPS : RASTER_STEPS;
      let lo = 0, hi = steps.length - 1, found = null, smallest = null;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1, [dpi, q] = steps[mid], from = Math.min(0.9, 0.38 + tries++ * 0.1);
        const d = await rasterize(orig, { dpi, q, mode, cache, prog: { set: (p, t) => step(Math.min(0.95, from + p * 0.1), t) }, label: `Fitting the size (${dpi} DPI${mode === 'gray' ? ', black & white' : ''})` });
        const b = await d.save({ useObjectStreams: true });
        if (!smallest || b.length < smallest.length) smallest = b;
        if (b.length <= maxB) { found = { bytes: b, dpi, mode }; hi = mid - 1; } else lo = mid + 1;
      }
      return { found, smallest };
    };
    // "Black & white" ticked: pure black-and-white pages (PNG) first, which keep text sharp at a fraction of the size.
    // If nothing fits in colour or greyscale, fall back to black & white rather than giving up.
    if (weak) {
      const r = await search('bw');
      return r.found && r.found.dpi >= 100 ? { bytes: r.found.bytes, how: `pages turned into sharp black & white images at ${r.found.dpi} DPI, because ${gray ? 'grey' : 'colour'} would be blurry at this size` } : { bytes: fit.bytes, ...KEPT };
    }
    const order = gray ? ['bw', 'gray'] : ['color', 'gray', 'bw'];
    let pick = null, smallest = null;
    for (const mode of order) {
      if (pick && (pick.dpi >= 84 || mode === 'bw')) break;
      const r = await search(mode);
      if (r.found && (!pick || r.found.dpi > pick.dpi)) pick = r.found;
      if (r.smallest && (!smallest || r.smallest.length < smallest.length)) smallest = r.smallest;
    }
    // Colour this blurry is hard to read: use black & white instead when it is clearly sharper.
    if (!gray && pick && pick.mode !== 'bw' && pick.dpi < 72 && await looksLikeDocument(orig)) {
      const r = await search('bw');
      if (r.found && (r.found.dpi >= 150 || (pick.dpi < 60 && r.found.dpi >= pick.dpi * 1.6))) pick = { ...r.found, auto: true };
    }
    const NAMES = { color: '', gray: ', greyscale', bw: ', black & white' };
    if (pick && pick.auto) return { bytes: pick.bytes, how: `pages turned into sharp black & white images at ${pick.dpi} DPI, because colour would be blurry at this size` };
    if (pick) return { bytes: pick.bytes, how: `pages turned into images at ${pick.dpi} DPI${NAMES[pick.mode]} to fit${pick.dpi < 84 && !gray && pick.mode !== 'bw' ? ' · tip: tick “Black & white” for sharper text' : ''}` };
    if (smallest && smallest.length < best.length) best = smallest;
    return { bytes: best, tooBig: true };
  }
  AT.tool('compress-pdf-to-kb', root => {
    const def = JSON.parse(root.dataset.defaults || '{}');
    return AT.fileTool(root, {
      accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Compress to target size', actionIcon: 'minimize-2', zipName: 'compressed-pdfs.zip',
      fields: [
        { n: 'kb', t: 'number', l: 'Target size (KB)', v: def.kb || 200, min: 2, step: 'any', hint: '1 MB = 1000 KB. Each PDF will be this size or smaller.' },
        { n: 'gray', t: 'check', l: 'Black & white (much smaller, good for scanned documents)', v: !!def.gray },
      ],
      note: `${ic('info')} Text stays selectable whenever possible. If the target is very small, pages are turned into images to fit, so text can no longer be copied.`,
      async run(items, o, prog) {
        const target = +o.kb; if (!(target >= 2)) throw new AT.UserError('Enter a target size of at least 2 KB.');
        const maxB = Math.floor(target * 1000), res = [];
        for (const [k, it] of items.entries()) {
          const step = (p, t) => prog.set((k + p) / items.length, `${it.file.name}: ${t}`);
          const orig = await bytesOf(it.file);
          const r = await pdfToTarget(orig, maxB, { gray: o.gray }, step);
          if (r.tooBig) {
            if (items.length === 1) throw new AT.UserError(`This PDF can't fit in ${target} KB. The smallest version was ${AT.fmtBytes(r.bytes.length)}. Try a larger target, or split it into parts with Split PDF.`);
            AT.toast(`${it.file.name}: could not reach ${target} KB (smallest: ${AT.fmtBytes(r.bytes.length)})`, 'err'); continue;
          }
          res.push({ name: base(it.file) + `-${target >= 1000 && target % 1000 === 0 ? target / 1000 + 'mb' : target + 'kb'}.pdf`, blob: pdfBlob(r.bytes), orig: orig.length, note: r.how });
        }
        if (!res.length) throw new AT.UserError(`None of the PDFs could fit in ${target} KB. Try a larger target or “Black & white”.`);
        return res;
      },
    });
  });

  const sizeName = kb => kb >= 1000 && kb % 1000 === 0 ? kb / 1000 + 'mb' : kb + 'kb';
  /** One PDF file to a target size; used by the combined JPG + PDF tool. Throws a friendly error if it can't fit. */
  AT.pdfToKB = async (file, target, { gray }, step) => {
    const orig = await bytesOf(file), r = await pdfToTarget(orig, Math.floor(target * 1000), { gray }, step);
    if (r.tooBig) throw new AT.UserError(`${file.name} can't fit in ${target} KB (smallest: ${AT.fmtBytes(r.bytes.length)}). Use a larger size, or split it with Split PDF.`);
    return { name: base(file) + `-${sizeName(target)}.pdf`, blob: pdfBlob(r.bytes), orig: orig.length, note: r.how };
  };
  // ----------------------------------------------------------- COMPRESS JPG OR PDF TO ANY SIZE (images + PDFs together)
  const isPdf = f => /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
  AT.tool('compress-jpg-pdf-to-kb', root => {
    const def = JSON.parse(root.dataset.defaults || '{}');
    return AT.fileTool(root, {
      accept: 'image/*,.heic,.heif,.jfif,' + PDF, label: 'JPG, PNG or PDF files', action: 'Compress to target size', actionIcon: 'minimize-2', zipName: 'compressed-files.zip',
      fields: [
        { n: 'kb', t: 'number', l: 'Target size (KB)', v: def.kb || 20, min: 2, step: 'any', hint: 'Type any size, for example 5, 10, 20 or 100. 1 MB = 1000 KB.' },
        { n: 'gray', t: 'check', l: 'Black & white for PDFs (much smaller for scanned documents)', v: false },
      ],
      note: `${ic('info')} Photos come out as JPG and PDFs stay PDFs, each at or under your size with the best quality that fits. Files pass forms that count 1 KB as 1,000 or 1,024 bytes. Nothing is uploaded.`,
      async run(items, o, prog) {
        const target = +o.kb; if (!(target >= 2)) throw new AT.UserError('Enter a target size of at least 2 KB, for example 10.');
        if (!AT.imageToKB) throw new AT.UserError('The image engine did not load. Reload the page and try again.');
        const res = [], failed = [];
        for (const [k, it] of items.entries()) {
          const step = (p, t) => prog.set((k + p) / items.length, `${it.file.name}: ${t}`);
          try {
            if (isPdf(it.file)) res.push(await AT.pdfToKB(it.file, target, { gray: o.gray }, step));
            else { step(0.2, 'compressing…'); res.push(await AT.imageToKB(it.file, target, { fmt: 'jpg' })); }
          } catch (e) { if (items.length === 1) throw e; failed.push(e.message); }
        }
        if (failed.length) { if (!res.length) throw new AT.UserError(failed.join(' ')); AT.toast(failed.join(' '), 'err'); }
        return res;
      },
    });
  });

  function stripMeta(doc) {
    const { PDFName } = PDFLib;
    try { const info = doc.getInfoDict(); for (const k of info.keys()) info.delete(k); } catch { /* */ }
    try { doc.catalog.delete(PDFName.of('Metadata')); } catch { /* */ }
  }

  /** Recompress embedded images (JPEG + 8-bit Flate) to JPEG at a capped size. Text & vectors untouched. */
  async function recompressImages(doc, { maxDim, q, gray }, onProg) {
    const { PDFName, PDFRawStream, PDFArray, PDFNumber, PDFDict, PDFBool } = PDFLib;
    const ctx = doc.context, N = n => PDFName.of(n);
    const imgs = ctx.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && String(o.dict.get(N('Subtype'))) === '/Image');
    let done = 0;
    for (const [ref, obj] of imgs) {
      onProg(done++ / imgs.length, `optimizing image ${done} of ${imgs.length}…`);
      try {
        const d = obj.dict, look = k => d.lookup(N(k));
        const w = look('Width')?.asNumber?.(), hgt = look('Height')?.asNumber?.();
        if (!w || !hgt || w * hgt < 40000 || w * hgt > 40e6) continue;
        if (look('ImageMask') instanceof PDFBool && look('ImageMask').asBoolean()) continue;
        if (look('Decode') || look('Mask')) continue;
        if ((look('BitsPerComponent')?.asNumber?.() ?? 8) !== 8) continue;
        let filter = look('Filter'); if (filter instanceof PDFArray) { if (filter.size() !== 1) continue; filter = filter.lookup(0); }
        filter = String(filter || '');
        const comps = colorComps(look('ColorSpace'), ctx); if (!comps) continue;
        const s = Math.min(1, maxDim / Math.max(w, hgt)); const tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(hgt * s));
        let canvas;
        if (filter === '/DCTDecode') {
          if (comps === 4) continue;
          const bmp = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }), { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
          canvas = AT.canvas(tw, th); canvas.getContext('2d').drawImage(bmp, 0, 0); bmp.close?.();
        } else if (filter === '/FlateDecode') {
          await AT.load('pako');
          let raw = window.pako.inflate(obj.contents);
          const parms = look('DecodeParms'); const pred = parms instanceof PDFDict ? parms.lookup(N('Predictor'))?.asNumber?.() || 1 : 1;
          if (pred >= 10) raw = unpredict(raw, comps, w); else if (pred !== 1) continue;
          if (raw.length < w * hgt * comps) continue;
          const full = AT.canvas(w, hgt), fx = full.getContext('2d'), id = fx.createImageData(w, hgt), px = id.data;
          for (let i = 0, j = 0; i < w * hgt; i++, j += comps) {
            let r, g, b;
            if (comps === 1) r = g = b = raw[j];
            else if (comps === 3) { r = raw[j]; g = raw[j + 1]; b = raw[j + 2]; }
            else { const k = raw[j + 3] / 255; r = 255 * (1 - raw[j] / 255) * (1 - k); g = 255 * (1 - raw[j + 1] / 255) * (1 - k); b = 255 * (1 - raw[j + 2] / 255) * (1 - k); }
            px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255;
          }
          fx.putImageData(id, 0, 0);
          canvas = s < 1 ? AT.scaleImage(full, tw, th) : full;
        } else continue;
        if (gray) toGray(canvas, false);
        const jpg = new Uint8Array(await (await AT.toBlob(canvas, 'image/jpeg', q)).arrayBuffer());
        if (jpg.length >= obj.contents.length * 0.9) continue;
        const nd = d.clone(ctx);
        nd.set(N('Filter'), N('DCTDecode')); nd.set(N('ColorSpace'), N('DeviceRGB')); nd.set(N('BitsPerComponent'), PDFNumber.of(8));
        nd.set(N('Width'), PDFNumber.of(canvas.width)); nd.set(N('Height'), PDFNumber.of(canvas.height));
        nd.delete(N('DecodeParms')); nd.delete(N('Length'));
        ctx.assign(ref, PDFRawStream.of(nd, jpg));
      } catch (e) { console.warn('image skipped', e); }
      if (done % 4 === 0) await AT.tick();
    }
  }
  function colorComps(cs, ctx) {
    const { PDFArray, PDFName } = PDFLib;
    if (!cs) return 0;
    const name = String(cs instanceof PDFArray ? cs.lookup(0) : cs);
    if (name === '/DeviceRGB' || name === '/CalRGB') return 3;
    if (name === '/DeviceGray' || name === '/CalGray') return 1;
    if (name === '/DeviceCMYK') return 4;
    if (name === '/ICCBased' && cs instanceof PDFArray) { const st = cs.lookup(1); const n = st?.dict?.lookup(PDFName.of('N'))?.asNumber?.(); return n === 1 || n === 3 || n === 4 ? n : 0; }
    return 0;
  }
  function unpredict(data, colors, columns) {
    const bpp = colors, rl = colors * columns, rows = Math.floor(data.length / (rl + 1));
    const out = new Uint8Array(rows * rl); let prev = new Uint8Array(rl);
    for (let r = 0; r < rows; r++) {
      const f = data[r * (rl + 1)], row = data.subarray(r * (rl + 1) + 1, (r + 1) * (rl + 1)), cur = out.subarray(r * rl, (r + 1) * rl);
      for (let i = 0; i < rl; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v = row[i];
        if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
        else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        cur[i] = v & 255;
      }
      prev = cur;
    }
    return out;
  }

  // =========================================================== GRAYSCALE
  AT.tool('grayscale-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Convert to grayscale', actionIcon: 'contrast',
    fields: [
      { n: 'mode', t: 'seg', l: 'Color mode', v: 'gray', o: [['gray', 'Grayscale'], ['bw', 'Black & white']] },
      { n: 'dpi', t: 'select', l: 'Quality', v: '150', o: [['100', 'Small file (100 DPI)'], ['150', 'Balanced (150 DPI)'], ['200', 'High (200 DPI)'], ['300', 'Print (300 DPI)']] },
    ],
    note: `${ic('info')} Pages are re-rendered in grayscale, so the output is image-based.`,
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        const doc = await rasterize(await bytesOf(it.file), { dpi: +o.dpi, q: 0.8, mode: o.mode, prog: { set: (p, t) => prog.set((k + p) / items.length, t) }, label: 'Converting' });
        res.push({ name: `${base(it.file)}-${o.mode === 'bw' ? 'bw' : 'grayscale'}.pdf`, blob: await AT.savePdf(doc) });
      }
      return res;
    },
  }));

  // =========================================================== REPAIR
  AT.tool('repair-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', action: 'Repair PDF', actionIcon: 'wrench',
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Repairing ${it.file.name}…`);
        const bytes = await bytesOf(it.file); let out, how;
        try { out = await AT.qpdf(bytes, ['IN', 'OUT']); how = 'structure rebuilt'; } catch (e) { console.warn('qpdf', e); }
        if (!out) {
          try { await AT.load('pdflib'); const d = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false }); if (!d.getPageCount()) throw new Error('no pages'); out = await d.save(); how = 'objects recovered'; } catch (e) { console.warn('pdf-lib', e); }
        }
        if (!out) {
          try { out = await (await rasterize(bytes, { dpi: 150, prog })).save(); how = 'pages re-rendered'; } catch (e) { console.warn('render', e); }
        }
        if (!out) throw new AT.UserError(`“${it.file.name}” is too damaged to recover — no readable pages were found.`);
        res.push({ name: base(it.file) + '-repaired.pdf', blob: pdfBlob(out), note: how });
      }
      return res;
    },
  }));

  // =========================================================== OCR
  AT.tool('ocr-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'a PDF file', multiple: false, thumbs: 'pdf', action: 'Run OCR', actionIcon: 'scan-text',
    fields: [
      { n: 'lang', t: 'select', l: 'Document language', v: 'eng', o: AT.OCR_LANGS },
      { n: 'lang2', t: 'select', l: 'Second language (optional)', v: '', o: [['', 'None'], ...AT.OCR_LANGS] },
      { n: 'dpi', t: 'select', l: 'Accuracy', v: '200', o: [['150', 'Fast'], ['200', 'Balanced'], ['300', 'Best (slower)']] },
      { n: 'pages', t: 'text', l: 'Pages', v: '', ph: 'all' },
      { n: 'skip', t: 'check', l: 'Skip pages that already have text', v: true },
      { n: 'txt', t: 'check', l: 'Also download recognized text (.txt)', v: false },
    ],
    note: `${ic('info')} OCR runs on your device. The first run downloads the OCR engine (~4 MB); other languages download their data when chosen.`,
    async run([it], o, prog) {
      const bytes = await bytesOf(it.file);
      const js = await AT.openPdf(bytes); const doc = await AT.pdfLib(bytes);
      const pages = AT.parsePages(o.pages, js.numPages);
      const lang = [o.lang, o.lang2].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('+');
      let cur = 0;
      prog.set(0, 'Loading OCR engine…');
      const worker = await AT.ocrWorker(lang, m => { if (m.status === 'recognizing text') prog.set((cur + m.progress) / pages.length, `Reading page ${pages[cur]} (${cur + 1}/${pages.length})…`); else if (m.status) prog.set(null, m.status.replace(/^\w/, c => c.toUpperCase()) + '…'); });
      let text = '', done = 0;
      try {
        for (const [k, n] of pages.entries()) {
          cur = k;
          const pg = await js.getPage(n);
          if (o.skip) { const tc = await pg.getTextContent(); if (tc.items.filter(i => i.str.trim()).length > 5) { text += `\n\n--- Page ${n} ---\n` + tc.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join(''); continue; } }
          const c = await AT.renderPage(js, n, { scale: +o.dpi / 72 });
          const { data } = await worker.recognize(c, { pdfTitle: it.file.name, pdfTextOnly: true }, { pdf: true, text: true });
          text += `\n\n--- Page ${n} ---\n` + (data.text || '');
          const [emb] = await doc.embedPdf(new Uint8Array(data.pdf));
          const page = doc.getPage(n - 1), box = page.getCropBox(), rot = page.getRotation().angle % 360;
          drawOver(page, emb, rot, box);
          done++;
        }
      } finally { await worker.terminate(); js.destroy(); }
      prog.set(1, 'Saving searchable PDF…');
      const out = [{ name: base(it.file) + '-ocr.pdf', blob: await AT.savePdf(doc), note: `${done} page${done === 1 ? '' : 's'} recognized` }];
      if (o.txt) out.push({ name: base(it.file) + '-ocr.txt', blob: new Blob([text.trim()], { type: 'text/plain;charset=utf-8' }) });
      return out;
    },
  }));
  /** Overlay a display-oriented layer onto a (possibly rotated) page so it lines up after the viewer applies /Rotate. */
  function drawOver(page, emb, rot, box) {
    const { degrees } = PDFLib; const W = box.width, H = box.height;
    const r = (360 - rot) % 360; // counter-rotate
    const side = r % 180 !== 0; const sx = (side ? H : W) / emb.width, sy = (side ? W : H) / emb.height;
    const o = { xScale: sx, yScale: sy };
    if (r === 0) Object.assign(o, { x: box.x, y: box.y });
    else if (r === 90) Object.assign(o, { x: box.x, y: box.y + H, rotate: degrees(-90) });
    else if (r === 180) Object.assign(o, { x: box.x + W, y: box.y + H, rotate: degrees(180) });
    else Object.assign(o, { x: box.x + W, y: box.y, rotate: degrees(90) });
    page.drawPage(emb, o);
  }

  // =========================================================== FLATTEN
  AT.tool('flatten-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', thumbs: 'pdf', action: 'Flatten PDF', actionIcon: 'layers',
    fields: [
      { n: 'mode', t: 'seg', l: 'What to flatten', v: 'forms', w: 1, o: [['forms', 'Form fields (keeps text selectable)'], ['all', 'Everything (image-based)']] },
      { n: 'dpi', t: 'select', l: 'Quality', v: '200', o: [['150', '150 DPI'], ['200', '200 DPI'], ['300', '300 DPI']], show: v => v.mode === 'all' },
    ],
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Flattening ${it.file.name}…`);
        const bytes = await bytesOf(it.file); let doc, note = '';
        if (o.mode === 'all') doc = await rasterize(bytes, { dpi: +o.dpi, q: 0.85, prog: { set: (p, t) => prog.set((k + p) / items.length, t) }, label: 'Flattening' });
        else {
          doc = await AT.pdfLib(bytes); const form = doc.getForm(); const n = form.getFields().length;
          if (!n) note = 'no form fields found';
          else {
            try { form.updateFieldAppearances(await doc.embedFont(PDFLib.StandardFonts.Helvetica)); } catch { /* keep existing appearances */ }
            form.flatten({ updateFieldAppearances: false }); note = `${n} field${n === 1 ? '' : 's'} flattened`;
          }
        }
        res.push({ name: base(it.file) + '-flattened.pdf', blob: await AT.savePdf(doc), note });
      }
      return res;
    },
  }));

  // =========================================================== COMPARE
  AT.tool('compare-pdf', root => {
    const slots = [null, null];
    const pick = i => {
      const lab = h('div', { class: 'fname', text: 'No file chosen' });
      const dz = AT.dropzone({ accept: PDF, multiple: false, label: i ? 'the new version' : 'the original PDF', button: i ? 'Choose new PDF' : 'Choose original PDF', hint: i ? 'Version B' : 'Version A', onFiles: ([f]) => { slots[i] = f; lab.textContent = f.name; dz.el.classList.add('compact'); ready(); } });
      return h('div', null, h('p', { class: 'lbl' }, i ? 'B · Changed version' : 'A · Original'), dz.el, lab);
    };
    const go = h('button', { class: 'btn btn-p btn-lg', type: 'button', disabled: true, html: ic('git-compare') + ' Compare PDFs' });
    const work = h('div');
    root.append(h('div', { class: 'cmp' }, pick(0), pick(1)), h('div', { class: 'actbar' }, go), work);
    const ready = () => { go.disabled = !(slots[0] && slots[1]); };
    go.addEventListener('click', async () => {
      work.replaceChildren(); go.disabled = true; const prog = AT.progress(work);
      try {
        await AT.load('diff');
        const [A, B] = await Promise.all(slots.map(async f => AT.openPdf(await bytesOf(f))));
        prog.set(0.2, 'Extracting text…');
        const [ta, tb] = await Promise.all([A, B].map(allText));
        const parts = window.Diff.diffWordsWithSpace(ta, tb);
        let add = 0, del = 0; parts.forEach(p => { const n = p.value.trim().split(/\s+/).filter(Boolean).length; if (p.added) add += n; else if (p.removed) del += n; });
        prog.done();
        const left = h('div', { class: 'diffbox' }), right = h('div', { class: 'diffbox' });
        for (const p of parts) {
          if (!p.added) left.append(p.removed ? h('del', { class: 'del' }, p.value) : document.createTextNode(p.value));
          if (!p.removed) right.append(p.added ? h('ins', { class: 'add' }, p.value) : document.createTextNode(p.value));
        }
        const tabs = h('div', { class: 'tabs' }); const textView = h('div', null, h('div', { class: 'cmp' }, h('div', null, h('p', { class: 'lbl' }, 'A · ' + slots[0].name), left), h('div', null, h('p', { class: 'lbl' }, 'B · ' + slots[1].name), right)));
        const visView = h('div', { hidden: true });
        const t1 = h('button', { class: 'on', type: 'button', onclick: () => sw(0) }, 'Text differences'), t2 = h('button', { type: 'button', onclick: () => sw(1) }, 'Visual differences');
        tabs.append(t1, t2);
        const sw = i => { t1.classList.toggle('on', !i); t2.classList.toggle('on', !!i); textView.hidden = !!i; visView.hidden = !i; if (i && !visView.childElementCount) visual(A, B, visView); };
        work.append(h('div', { class: 'stats' },
          h('div', { class: 'stat' }, h('b', null, `${A.numPages} / ${B.numPages}`), h('span', null, 'Pages (A / B)')),
          h('div', { class: 'stat hl' }, h('b', { style: { color: 'var(--ok)' } }, '+' + add), h('span', null, 'Words added')),
          h('div', { class: 'stat hl' }, h('b', { style: { color: 'var(--err)' } }, '−' + del), h('span', null, 'Words removed')),
          h('div', { class: 'stat' }, h('b', null, add + del ? 'Changed' : 'Identical'), h('span', null, 'Text result'))), tabs, textView, visView);
        AT.track();
      } catch (e) { prog.done(); AT.showError(work, e); } finally { ready(); }
    });
    async function allText(pdf) {
      let s = '';
      for (let i = 1; i <= pdf.numPages; i++) { const tc = await (await pdf.getPage(i)).getTextContent(); s += tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(' ').replace(/ +/g, ' ') + '\n\n'; }
      return s;
    }
    async function visual(A, B, box) {
      const n = Math.max(A.numPages, B.numPages); let i = 1;
      const cv = h('canvas', { style: { maxWidth: '100%' } }), info = h('span', { class: 'muted' });
      const prev = h('button', { class: 'btn btn-s', type: 'button', html: ic('chevron-left'), 'aria-label': 'Previous page', onclick: () => { if (i > 1) { i--; draw(); } } });
      const next = h('button', { class: 'btn btn-s', type: 'button', html: ic('chevron-right'), 'aria-label': 'Next page', onclick: () => { if (i < n) { i++; draw(); } } });
      box.append(h('div', { class: 'pager' }, prev, info, next), h('p', { class: 'note' }, 'Changed pixels are shown in red on top of version B.'), h('div', { class: 'stage' }, cv));
      async function draw() {
        info.textContent = `Page ${i} of ${n} …`;
        const W = 900;
        const ca = i <= A.numPages ? await AT.renderPage(A, i, { width: W }) : AT.canvas(W, W * 1.414);
        const cb = i <= B.numPages ? await AT.renderPage(B, i, { width: W }) : AT.canvas(W, W * 1.414);
        const w = Math.max(ca.width, cb.width), hh = Math.max(ca.height, cb.height);
        const get = c => { const t = AT.canvas(w, hh), x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(c, 0, 0); return x.getImageData(0, 0, w, hh); };
        const da = get(ca), db = get(cb), out = new ImageData(w, hh); let changed = 0;
        for (let p = 0; p < da.data.length; p += 4) {
          const diff = Math.abs(da.data[p] - db.data[p]) + Math.abs(da.data[p + 1] - db.data[p + 1]) + Math.abs(da.data[p + 2] - db.data[p + 2]);
          const g = 0.3 * db.data[p] + 0.59 * db.data[p + 1] + 0.11 * db.data[p + 2];
          if (diff > 60) { out.data[p] = 230; out.data[p + 1] = 30; out.data[p + 2] = 50; changed++; } else { out.data[p] = out.data[p + 1] = out.data[p + 2] = 160 + g * 0.37; }
          out.data[p + 3] = 255;
        }
        cv.width = w; cv.height = hh; cv.getContext('2d').putImageData(out, 0, 0);
        info.textContent = `Page ${i} of ${n} · ${(changed / (w * hh) * 100).toFixed(2)}% changed`;
      }
      draw();
    }
  });

  // =========================================================== PROTECT
  AT.tool('protect-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', action: 'Protect PDF', actionIcon: 'lock',
    fields: [
      { n: 'pw', t: 'password', l: 'Password to open the PDF', v: '', ph: 'Enter a strong password' },
      { n: 'pw2', t: 'password', l: 'Repeat password', v: '' },
      { n: 'owner', t: 'password', l: 'Permissions password (optional)', v: '', ph: 'Random if empty', hint: 'Needed to change permissions later.' },
      { n: 'print', t: 'check', l: 'Allow printing', v: true },
      { n: 'copy', t: 'check', l: 'Allow copying text & images', v: true },
      { n: 'modify', t: 'check', l: 'Allow editing', v: false },
      { n: 'annot', t: 'check', l: 'Allow comments & form filling', v: true },
    ],
    note: `${ic('shield-check')} Uses AES-256 encryption — the strongest standard PDF encryption. Keep your password safe: it cannot be recovered.`,
    async run(items, o, prog) {
      if (!o.pw) throw new AT.UserError('Please enter a password.');
      if (o.pw !== o.pw2) throw new AT.UserError('The two passwords do not match.');
      const owner = o.owner || crypto.getRandomValues(new Uint32Array(4)).join('-');
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Encrypting ${it.file.name}…`);
        let bytes = await bytesOf(it.file);
        try { await AT.load('pdflib'); await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); } catch (e) { if (/encrypt/i.test(e.message)) bytes = await AT.decryptPdf(bytes); }
        const out = await AT.qpdf(bytes, ['--encrypt', o.pw, owner, '256', `--print=${o.print ? 'full' : 'none'}`, `--extract=${o.copy ? 'y' : 'n'}`,
          `--modify=${o.modify ? 'all' : o.annot ? 'annotate' : 'none'}`, `--annotate=${o.annot ? 'y' : 'n'}`, '--', 'IN', 'OUT']);
        res.push({ name: base(it.file) + '-protected.pdf', blob: pdfBlob(out) });
      }
      return res;
    },
  }));

  // =========================================================== UNLOCK
  AT.tool('unlock-pdf', root => AT.fileTool(root, {
    accept: PDF, label: 'PDF files', action: 'Unlock PDF', actionIcon: 'lock-open',
    fields: [{ n: 'pw', t: 'password', l: 'PDF password (leave empty if it opens without one)', v: '', w: 1 }],
    note: `${ic('info')} Removes the open password and printing/copying restrictions. Only unlock files you are allowed to access.`,
    async run(items, o, prog) {
      const res = [];
      for (const [k, it] of items.entries()) {
        prog.set(k / items.length, `Unlocking ${it.file.name}…`);
        const bytes = await bytesOf(it.file); let out;
        try { out = await AT.qpdf(bytes, o.pw ? ['--decrypt', '--password=' + o.pw, 'IN', 'OUT'] : ['--decrypt', 'IN', 'OUT']); }
        catch { out = await AT.decryptPdf(bytes); }
        res.push({ name: base(it.file) + '-unlocked.pdf', blob: pdfBlob(out) });
      }
      return res;
    },
  }));
})();
