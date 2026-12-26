/* AlienWeb image engine — every image tool runs in the browser with <canvas>; nothing is uploaded. */
(() => {
  'use strict';
  const { h, ic, $, $$ } = AT;
  const IMG = 'image/*,.heic,.heif,.avif,.jfif,.svg';
  const CHECKER = 'repeating-conic-gradient(#d4d4d8 0 25%, #fff 0 50%) 0 0/18px 18px';
  const base = f => AT.baseName(f.name);
  const nat = img => [img.naturalWidth || img.width, img.naturalHeight || img.height];
  const imgOf = it => it.img ? Promise.resolve(it.img) : AT.loadImage(it.file).then(i => (it.img = i));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const btn = (label, icon, onclick, cls = 'btn') => h('button', { class: cls, type: 'button', html: (icon ? ic(icon) + ' ' : '') + AT.esc(label), onclick });

  // ================================================================ formats & encoders
  const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', gif: 'image/gif', svg: 'image/svg+xml' };
  const srcFmt = f => {
    if (AT.isHeic(f)) return 'heic';
    const t = (f.type || '').toLowerCase(), e = AT.ext(f.name);
    for (const [k, re] of [['jpg', /jpe?g|jfif/], ['png', /png/], ['webp', /webp/], ['avif', /avif/], ['gif', /gif/], ['bmp', /bmp/], ['svg', /svg/], ['ico', /icon|^ico$/], ['tif', /tiff?/]]) if (re.test(t) || re.test(e)) return k;
    return 'png';
  };
  const sameOut = f => ({ jpg: 'jpg', png: 'png', webp: 'webp', avif: 'avif', gif: 'png', svg: 'png', ico: 'png', bmp: 'jpg', heic: 'jpg', tif: 'jpg' }[srcFmt(f)] || 'png');
  const canEnc = {};
  const supports = async type => {
    if (type in canEnc) return canEnc[type];
    const b = await new Promise(r => AT.canvas(2, 2).toBlob(r, type));
    return (canEnc[type] = !!b && b.type === type);
  };
  const flatten = (c, bg = '#ffffff') => { const o = AT.canvas(c.width, c.height), x = o.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o; };
  const square = c => { if (c.width === c.height) return c; const s = Math.max(c.width, c.height), o = AT.canvas(s, s); o.getContext('2d').drawImage(c, (s - c.width) / 2, (s - c.height) / 2); return o; };
  async function encode(c, fmt, q = 0.92, { bg = '#ffffff', icoSizes } = {}) {
    if (fmt === 'jpg' || fmt === 'bmp') c = flatten(c, bg);
    if (fmt === 'bmp') return new Blob([bmp(c)], { type: MIME.bmp });
    if (fmt === 'ico') return ico(c, icoSizes);
    const type = MIME[fmt];
    const b = await AT.toBlob(c, type, q);
    if (b.type !== type) throw new AT.UserError(`Your browser can't create ${fmt.toUpperCase()} files. Try Chrome or Edge, or pick another format.`);
    return b;
  }
  function bmp(c) {
    const w = c.width, hh = c.height, d = c.getContext('2d').getImageData(0, 0, w, hh).data;
    const row = (w * 3 + 3) & ~3, size = 54 + row * hh, u = new Uint8Array(size), v = new DataView(u.buffer);
    u[0] = 0x42; u[1] = 0x4D; v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, hh, true);
    v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * hh, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
    for (let y = 0; y < hh; y++) { let o = 54 + (hh - 1 - y) * row; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; u[o++] = d[i + 2]; u[o++] = d[i + 1]; u[o++] = d[i]; } }
    return u;
  }
  async function ico(c, sizes = [16, 32, 48]) {
    c = square(c); sizes = sizes.filter(s => s > 0 && s <= 256);
    const pngs = [];
    for (const s of sizes) pngs.push(new Uint8Array(await (await AT.toBlob(AT.scaleImage(c, s, s), 'image/png')).arrayBuffer()));
    const head = 6 + 16 * sizes.length, u = new Uint8Array(head + pngs.reduce((a, p) => a + p.length, 0)), v = new DataView(u.buffer);
    v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
    let off = head;
    sizes.forEach((s, i) => { const e = 6 + i * 16; u[e] = u[e + 1] = s >= 256 ? 0 : s; v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true); v.setUint32(e + 8, pngs[i].length, true); v.setUint32(e + 12, off, true); u.set(pngs[i], off); off += pngs[i].length; });
    return new Blob([u], { type: MIME.ico });
  }

  // ---------------------------------------------------------------- color quantization (median cut) + indexed PNG
  function quantize(d, maxC) {
    const px = d.length >> 2;
    const exact = new Map(); let ok = true;
    const ek = i => d[i + 3] < 4 ? 0 : (((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
    for (let i = 0; i < d.length; i += 4) { const k = ek(i); if (!exact.has(k)) { if (exact.size >= maxC) { ok = false; break; } exact.set(k, exact.size); } }
    if (ok) {
      const pal = [...exact.keys()].map(k => [k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255, k & 255]);
      const index = new Uint8Array(px); for (let i = 0, j = 0; j < px; i += 4, j++) index[j] = exact.get(ek(i));
      return sortPal(pal, index, true);
    }
    const N = 1 << 18;
    const key = i => d[i + 3] < 4 ? 0 : ((d[i] >> 3) << 13) | ((d[i + 1] >> 3) << 8) | ((d[i + 2] >> 3) << 3) | (d[i + 3] >> 5);
    const cnt = new Float64Array(N), sr = new Float64Array(N), sg = new Float64Array(N), sb = new Float64Array(N), sa = new Float64Array(N);
    for (let i = 0; i < d.length; i += 4) { const k = key(i), al = d[i + 3]; cnt[k]++; if (al >= 4) { sr[k] += d[i] * al; sg[k] += d[i + 1] * al; sb[k] += d[i + 2] * al; sa[k] += al; } }
    const list = []; for (let k = 0; k < N; k++) if (cnt[k]) list.push(k);
    const uniq = Uint32Array.from(list);
    const ch = (k, c) => c === 0 ? (k >> 13) & 31 : c === 1 ? (k >> 8) & 31 : c === 2 ? (k >> 3) & 31 : (k & 7) * 31 / 7;
    const stat = b => { const mn = [99, 99, 99, 99], mx = [-1, -1, -1, -1]; let n = 0; for (let i = b.s; i < b.e; i++) { const k = uniq[i]; n += cnt[k]; for (let c = 0; c < 4; c++) { const v = ch(k, c); if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; } } b.n = n; const r = mx.map((v, c) => v - mn[c]); b.big = Math.max(...r); b.c = r.indexOf(b.big); };
    const boxes = [{ s: 0, e: uniq.length }]; stat(boxes[0]);
    while (boxes.length < maxC) {
      let best = null, score = 0;
      for (const b of boxes) { if (b.e - b.s < 2) continue; const sc = b.big * (boxes.length < maxC / 2 ? b.n : Math.sqrt(b.n)); if (sc > score) { score = sc; best = b; } }
      if (!best) break;
      const c = best.c; uniq.subarray(best.s, best.e).sort((a, b) => ch(a, c) - ch(b, c));
      let acc = 0, m = best.e - 1; const half = best.n / 2;
      for (let i = best.s; i < best.e; i++) { acc += cnt[uniq[i]]; if (acc >= half) { m = i + 1; break; } }
      m = clamp(m, best.s + 1, best.e - 1);
      const nb = { s: m, e: best.e }; best.e = m; stat(best); stat(nb); boxes.push(nb);
    }
    const map = new Uint8Array(N), pal = [];
    boxes.forEach((b, bi) => { let n = 0, r = 0, g = 0, bl = 0, a = 0; for (let i = b.s; i < b.e; i++) { const k = uniq[i]; map[k] = bi; n += cnt[k]; r += sr[k]; g += sg[k]; bl += sb[k]; a += sa[k]; }
      const on = a || 1; pal.push(n ? [Math.round(r / on), Math.round(g / on), Math.round(bl / on), Math.round(a / n)].map(v => clamp(v, 0, 255)) : [0, 0, 0, 0]); });
    const index = new Uint8Array(px); for (let i = 0, j = 0; j < px; i += 4, j++) index[j] = map[key(i)];
    return sortPal(pal, index);
  }
  function sortPal(pal, index) {
    const counts = new Uint32Array(pal.length); for (let j = 0; j < index.length; j++) counts[index[j]]++;
    const order = pal.map((p, i) => i).sort((a, b) => pal[a][3] - pal[b][3] || counts[b] - counts[a]);
    const inv = new Uint8Array(pal.length); order.forEach((o, i) => { inv[o] = i; });
    for (let j = 0; j < index.length; j++) index[j] = inv[index[j]];
    return { palette: order.map(i => [...pal[i].slice(0, 4), counts[i]]), index };
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u, s, e) => { let c = ~0; for (let i = s; i < e; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function chunk(type, data) { const u = new Uint8Array(12 + data.length), v = new DataView(u.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) u[4 + i] = type.charCodeAt(i); u.set(data, 8); v.setUint32(8 + data.length, crc32(u, 4, 8 + data.length)); return u; }
  async function png8(c, colors = 256) {
    await AT.load('pako');
    const w = c.width, hh = c.height, d = c.getContext('2d').getImageData(0, 0, w, hh).data;
    const { palette, index } = quantize(d, colors), n = palette.length;
    const bits = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8, rowLen = Math.ceil(w * bits / 8), raw = new Uint8Array((rowLen + 1) * hh);
    for (let y = 0; y < hh; y++) {
      const o = y * (rowLen + 1);
      if (bits === 8) raw.set(index.subarray(y * w, y * w + w), o + 1);
      else { const per = 8 / bits; for (let x = 0; x < w; x++) raw[o + 1 + ((x / per) | 0)] |= index[y * w + x] << (8 - bits * (x % per + 1)); }
    }
    const ihdr = new Uint8Array(13), iv = new DataView(ihdr.buffer); iv.setUint32(0, w); iv.setUint32(4, hh); ihdr[8] = bits; ihdr[9] = 3;
    const plte = new Uint8Array(n * 3); palette.forEach((p, i) => plte.set(p.slice(0, 3), i * 3));
    let lastA = -1; palette.forEach((p, i) => { if (p[3] < 255) lastA = i; });
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', plte)];
    if (lastA >= 0) parts.push(chunk('tRNS', Uint8Array.from(palette.slice(0, lastA + 1).map(p => p[3]))));
    parts.push(chunk('IDAT', pako.deflate(raw, { level: 9 })), chunk('IEND', new Uint8Array(0)));
    return new Blob(parts, { type: 'image/png' });
  }
  async function bestPng(c, colors) {
    const lossless = await AT.toBlob(c, 'image/png');
    if (!colors) return lossless;
    const q = await png8(c, colors);
    return q.size < lossless.size ? q : lossless;
  }

  // ---------------------------------------------------------------- pixel helpers
  function fitImage(img, W, H, fit = 'stretch', bg = null) {
    const [nw, nh] = nat(img);
    if (fit === 'stretch') return AT.scaleImage(img, W, H);
    const s = fit === 'cover' ? Math.max(W / nw, H / nh) : Math.min(W / nw, H / nh);
    const sw = Math.max(1, Math.round(nw * s)), sh = Math.max(1, Math.round(nh * s));
    const sc = AT.scaleImage(img, sw, sh), c = AT.canvas(W, H), x = c.getContext('2d');
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, W, H); }
    x.drawImage(sc, Math.round((W - sw) / 2), Math.round((H - sh) / 2));
    return c;
  }
  function blurLine(src, dst, w, hh, r, horiz) {
    const len = horiz ? w : hh, lines = horiz ? hh : w, step = horiz ? 4 : w * 4, inv = 1 / (r + r + 1);
    for (let l = 0; l < lines; l++) {
      const start = horiz ? l * w * 4 : l * 4;
      for (let ch = 0; ch < 4; ch++) {
        const s0 = start + ch, first = src[s0], last = src[s0 + (len - 1) * step];
        let val = (r + 1) * first; for (let j = 0; j < r; j++) val += j < len ? src[s0 + j * step] : last;
        for (let j = 0; j < len; j++) {
          val += (j + r < len ? src[s0 + (j + r) * step] : last) - (j - r - 1 >= 0 ? src[s0 + (j - r - 1) * step] : first);
          dst[s0 + j * step] = val * inv;
        }
      }
    }
  }
  function boxBlur(d, r, passes = 3) {
    if (r < 1) return d;
    const tmp = new Uint8ClampedArray(d.data.length);
    for (let i = 0; i < passes; i++) { blurLine(d.data, tmp, d.width, d.height, r, true); blurLine(tmp, d.data, d.width, d.height, r, false); }
    return d;
  }
  function sharpen(d, a) {
    const { width: w, height: hh, data: p } = d, src = new Uint8ClampedArray(p), k = 1 + 4 * a;
    for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const j = i + c; p[j] = src[j] * k - a * (src[j - 4] + src[j + 4] + src[j - w * 4] + src[j + w * 4]); } }
  }
  const hex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  const hex2rgb = s => { s = s.replace('#', ''); if (s.length === 3) s = [...s].map(c => c + c).join(''); const n = parseInt(s, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function rgb2hsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; } return [Math.round(hh), Math.round(s * 100), Math.round(l * 100)]; }
  function rgb2cmyk([r, g, b]) { const k = 1 - Math.max(r, g, b) / 255; if (k >= 1) return [0, 0, 0, 100]; return [r, g, b].map(v => Math.round((1 - v / 255 - k) / (1 - k) * 100)).concat(Math.round(k * 100)); }
  const rr = (x, X, Y, W, H, r) => { x.beginPath(); if (x.roundRect && r > 0) x.roundRect(X, Y, W, H, r); else x.rect(X, Y, W, H); };

  // ---------------------------------------------------------------- batch scaffold
  function batch(slug, o) {
    AT.tool(slug, root => {
      const api = AT.fileTool(root, {
        accept: o.accept || IMG, label: o.label || 'images', thumbs: 'image', multiple: o.multiple, sortable: o.sortable, min: o.min,
        action: o.action, actionIcon: o.icon, fields: o.fields, note: o.note, zipName: `${slug}.zip`, extra: o.extra,
        onFiles: (items, a) => { if (o.preview) pv(a); o.onFiles && o.onFiles(items, a); },
        onThumb: (it, a) => { a._pv && a._pv(); o.onThumb && o.onThumb(it, a); },
        onOpts: (v, a) => { a._pv && a._pv(); o.onOpts && o.onOpts(v, a); },
        async run(items, opts, prog, a) {
          if (o.all) return o.all(items, opts, prog, a);
          const out = [], failed = [];
          for (const [k, it] of items.entries()) {
            prog.set(k / items.length, items.length > 1 ? `Processing ${k + 1} of ${items.length}: ${it.file.name}` : `Processing ${it.file.name}…`);
            await AT.tick();
            try { const r = await o.each(it, opts, a); if (r) out.push(...[].concat(r)); }
            catch (e) { if (items.length === 1) throw e; console.warn(e); failed.push(it.file.name); }
          }
          if (failed.length) { if (!out.length) throw new AT.UserError(`None of the images could be processed (${failed.join(', ')}).`); AT.toast(`${failed.length} file(s) could not be processed: ${failed.join(', ')}`, 'err'); }
          if (out.length === 1) out[0].preview = true;
          return out;
        },
      });
      const pv = a => {
        if (a._pv) return a._pv();
        const box = h('div', { class: 'qrprev', style: { minHeight: '140px', marginBottom: '12px', background: CHECKER } });
        a.optsBox.prepend(h('p', { class: 'lbl', style: { margin: '0 0 6px' } }, 'Live preview'), box);
        a._pv = AT.debounce(async () => {
          const it = a.items[0]; if (!it) return;
          try { const img = await imgOf(it); const [w, hh] = nat(img); const c = await o.preview(img, a.fields.get(), Math.min(1, 720 / Math.max(w, hh)), a); c.style.maxHeight = '360px'; box.replaceChildren(c); }
          catch (e) { console.warn(e); }
        }, 120);
        a._pv();
      };
      o.init && o.init(api);
    });
  }

  // ================================================================ COMPRESS
  batch('image-compressor', {
    action: 'Compress images', icon: 'minimize-2',
    fields: [
      { n: 'q', t: 'range', l: 'Quality', v: 72, min: 10, max: 100, u: '%' },
      { n: 'fmt', t: 'select', l: 'Output format', v: 'same', o: [['same', 'Same as original'], ['jpg', 'JPG — best for photos'], ['webp', 'WebP — smallest files'], ['png', 'PNG — graphics & transparency']] },
      { n: 'maxw', t: 'number', l: 'Max width (px)', v: '', ph: 'Keep original', min: 16 },
      { n: 'colors', t: 'select', l: 'PNG colors', v: '256', o: [['256', '256 colors (recommended)'], ['128', '128 colors'], ['64', '64 colors'], ['32', '32 colors'], ['16', '16 colors'], ['0', 'Lossless (no reduction)']], hint: 'Used when the output is PNG' },
    ],
    note: `${ic('info')} Tip: around 70% quality looks the same to the eye but is often 60–80% smaller. Compressing also removes hidden EXIF data.`,
    async each(it, o) {
      const img = await imgOf(it); const [w0, h0] = nat(img); let w = w0, hh = h0;
      if (o.maxw > 0 && w > o.maxw) { hh = Math.round(hh * o.maxw / w); w = Math.round(o.maxw); }
      const c = AT.scaleImage(img, w, hh);
      let fmt = o.fmt === 'same' ? sameOut(it.file) : o.fmt;
      if (fmt === 'avif' && !(await supports(MIME.avif))) fmt = 'webp';
      if (fmt === 'webp' && !(await supports(MIME.webp))) fmt = srcFmt(it.file) === 'png' ? 'png' : 'jpg';
      const blob = fmt === 'png' ? await bestPng(c, +o.colors) : await encode(c, fmt, o.q / 100);
      if (w === w0 && blob.size >= it.file.size && fmt === srcFmt(it.file)) return { name: it.file.name, blob: it.file, orig: it.file.size, note: 'already optimized — original kept' };
      return { name: `${base(it.file)}.${fmt}`, blob, orig: it.file.size };
    },
  });

  // ================================================================ COMPRESS TO A TARGET SIZE (KB)
  // Upload forms count 1 KB as 1,000 or 1,024 bytes. To pass either way, the maximum is checked in 1,000-byte KB
  // and the minimum in 1,024-byte KB.
  const kbMax = kb => Math.floor(kb * 1000), kbMin = kb => Math.ceil(kb * 1024);
  // Raise a JPEG to a minimum file size by adding comment (COM) segments: the picture itself does not change.
  async function padJpeg(blob, minBytes) {
    const u = new Uint8Array(await blob.arrayBuffer());
    if (u[0] !== 0xFF || u[1] !== 0xD8 || u.length >= minBytes) return blob;
    const at = u[2] === 0xFF && u[3] === 0xE0 ? 4 + ((u[4] << 8) | u[5]) : 2;   // keep the JFIF header first
    const segs = []; let need = minBytes - u.length + 64;
    while (need > 0) { const n = Math.min(65533, Math.max(16, need - 4)), seg = new Uint8Array(4 + n); seg[0] = 0xFF; seg[1] = 0xFE; seg[2] = (n + 2) >> 8; seg[3] = (n + 2) & 255; seg.fill(0x20, 4); segs.push(seg); need -= seg.length; }
    return new Blob([u.subarray(0, at), ...segs, u.subarray(at)], { type: 'image/jpeg' });
  }
  // Write the print resolution (DPI) into the JPEG header; some forms (e.g. PAN at 200 DPI) check it.
  async function setJpegDpi(blob, dpi) {
    const u = new Uint8Array(await blob.arrayBuffer());
    if (!dpi || u[0] !== 0xFF || u[1] !== 0xD8) return blob;
    if (u[2] === 0xFF && u[3] === 0xE0 && String.fromCharCode(u[6], u[7], u[8], u[9]) === 'JFIF') { u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255; return new Blob([u], { type: 'image/jpeg' }); }
    const app0 = new Uint8Array([0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
    return new Blob([u.subarray(0, 2), app0, u.subarray(2)], { type: 'image/jpeg' });
  }
  // Best quality that fits under maxB; scales the image down step by step only when quality alone is not enough
  // (unless fixed: exact pixel size required). Pads JPEGs up to minB when a minimum size is required.
  async function fitToSize(src, o) {
    let w = o.w, hh = o.h, smallest = null;
    for (let pass = 0; pass < 12; pass++) {
      const c = AT.scaleImage(src, w, hh), enc = q => encode(c, o.fmt, q);
      const floor = o.fixed ? 0.05 : Math.max(w, hh) > 500 ? 0.5 : 0.3;
      let best = null; const top = await enc(0.95);
      if (top.size <= o.maxB) best = { blob: top, q: 0.95 };
      else {
        const bot = await enc(floor); smallest = bot;
        if (bot.size <= o.maxB) {
          best = { blob: bot, q: floor }; let lo = floor, hi = 0.95;
          for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2, b = await enc(m); if (b.size <= o.maxB) { best = { blob: b, q: m }; lo = m; } else hi = m; }
        }
      }
      if (best) {
        let blob = best.blob;
        if (o.dpi && o.fmt === 'jpg') blob = await setJpegDpi(blob, o.dpi);
        if (o.minB && blob.size < o.minB && o.fmt === 'jpg') blob = await padJpeg(blob, o.minB);
        return { blob, w, h: hh, q: best.q, padded: blob.size > best.blob.size + 64 };
      }
      if (o.fixed || Math.max(w, hh) <= 24) break;
      const f = Math.min(0.9, Math.sqrt(o.maxB / smallest.size) * 0.95);
      w = Math.max(16, Math.round(w * f)); hh = Math.max(16, Math.round(hh * f));
    }
    throw new AT.UserError(o.fixed
      ? `This picture can't fit in ${o.kb} KB at ${o.w}×${o.h} px. Use a plainer background, or check that the size and KB limits are right.`
      : `Couldn't get this image under ${o.kb} KB. Try a larger target size.`);
  }
  // Target-size compressor, plus pages with a preset target ("compress image to 20 KB", …)
  /** One image file to a target size (shared with the combined JPG + PDF tool). */
  AT.imageToKB = async (file, target, { fmt = 'jpg', maxw } = {}, it = { file }) => {
    const img = await imgOf(it), [w0, h0] = nat(img); let w = w0, hh = h0;
    if (maxw > 0 && Math.max(w, hh) > maxw) { const k = maxw / Math.max(w, hh); w = Math.round(w * k); hh = Math.round(hh * k); }
    const f = fmt === 'webp' && await supports(MIME.webp) ? 'webp' : 'jpg', maxB = kbMax(target);
    if (file.size <= maxB && srcFmt(file) === f && w === w0) return { name: file.name, blob: file, orig: file.size, note: `already under ${target} KB, original kept` };
    const r = await fitToSize(img, { w, h: hh, maxB, fmt: f, kb: target });
    return { name: `${base(file)}-${target}kb.${f}`, blob: r.blob, orig: file.size, note: `${r.w}×${r.h} px · quality ${Math.round(r.q * 100)}%` };
  };
  for (const [slug, kb] of [['compress-image-to-kb', 50], ['compress-image-to-5kb', 5], ['compress-image-to-10kb', 10], ['compress-image-to-20kb', 20], ['compress-image-to-50kb', 50], ['compress-image-to-100kb', 100], ['compress-image-to-200kb', 200]]) batch(slug, {
    action: 'Compress to target size', icon: 'scaling',
    fields: [
      { n: 'kb', t: 'number', l: 'Target size (KB)', v: kb, min: 1, step: 'any', hint: 'Each image will be this size or smaller' },
      { n: 'fmt', t: 'seg', l: 'Output format', v: 'jpg', o: [['jpg', 'JPG (works everywhere)'], ['webp', 'WebP (smaller)']] },
      { n: 'maxw', t: 'number', l: 'Max width or height (px)', v: '', ph: 'Keep original size', min: 16 },
    ],
    note: `${ic('info')} Each image keeps the best quality that fits. If quality alone isn't enough, it is scaled down a little. Files pass forms that count 1 KB as 1,000 or 1,024 bytes.`,
    async each(it, o) {
      const target = +o.kb; if (!(target > 0)) throw new AT.UserError('Enter the target size in KB, for example 50.');
      return AT.imageToKB(it.file, target, { fmt: o.fmt, maxw: o.maxw }, it);
    },
  });

  // ================================================================ PHOTO & SIGNATURE FOR EXAM / JOB FORMS
  // Ready-made sizes. Only numbers that official pages or several sources agree on; forms change, so Custom is always there.
  // dpi: written into the JPEG header. head: chin-to-top-of-head share of the height (draws a face guide). sheet: offer a 4×6 in print sheet.
  const FORM_SIZES = [
    { k: 'photo', l: 'Photo · 200×230 px · 20–50 KB (bank exams)', w: 200, h: 230, min: 20, max: 50 },
    { k: 'sign', l: 'Signature · 140×60 px · 10–20 KB (bank exams)', w: 140, h: 60, min: 10, max: 20, ink: 1 },
    { k: 'thumb', l: 'Thumb impression · 240×240 px · 20–50 KB', w: 240, h: 240, min: 20, max: 50, ink: 1 },
    { k: 'decl', l: 'Handwritten declaration · 800×400 px · 50–100 KB', w: 800, h: 400, min: 50, max: 100, ink: 1 },
    { k: 'passport', l: 'Passport-size photo · 3.5×4.5 cm (413×531 px) · 20–50 KB', w: 413, h: 531, min: 20, max: 50, dpi: 300 },
    { k: 'square', l: 'Square photo · 600×600 px · 20–200 KB', w: 600, h: 600, min: 20, max: 200 },
    { k: 'ssc-sign', l: 'SSC signature · 4.0×2.0 cm (315×157 px) · 10–20 KB', w: 315, h: 157, min: 10, max: 20, ink: 1, dpi: 200 },
    { k: 'upsc-photo', l: 'UPSC photo · 600×772 px · 20–200 KB', w: 600, h: 772, min: 20, max: 200 },
    { k: 'upsc-sign', l: 'UPSC signature (signed 3 times) · 480×420 px · 20–100 KB', w: 480, h: 420, min: 20, max: 100, ink: 1 },
    { k: 'pan-photo', l: 'PAN card photo · 2.5×3.5 cm at 200 DPI (197×276 px) · under 20 KB', w: 197, h: 276, min: 0, max: 20, dpi: 200 },
    { k: 'pan-sign', l: 'PAN card signature · 4.5×2 cm at 200 DPI (354×157 px) · under 10 KB', w: 354, h: 157, min: 0, max: 10, ink: 1, dpi: 200 },
    { k: 'us-passport', l: 'US passport photo · 2×2 in (600×600 px)', w: 600, h: 600, min: 0, max: 240, dpi: 300, head: [0.5, 0.69], sheet: 1, free: 1 },
    { k: 'us-visa', l: 'US visa photo (DS-160) · 600×600 px · under 240 KB', w: 600, h: 600, min: 0, max: 240, dpi: 300, head: [0.5, 0.69], sheet: 1 },
    { k: 'schengen', l: 'Schengen visa photo · 35×45 mm (413×531 px)', w: 413, h: 531, min: 0, max: 500, dpi: 300, head: [0.71, 0.8], sheet: 1, free: 1 },
    { k: 'custom', l: 'Custom size…', w: 0, h: 0, min: 0, max: 0 },
  ];
  const sizeOf = k => FORM_SIZES.find(x => x.k === k);
  // Signature / thumb clean-up: grey scale, paper to pure white, ink to dark
  function cleanInk(src) {
    const c = AT.canvas(src.width, src.height), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, n = p.length >> 2, L = new Uint8Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const v = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000 | 0; L[i] = v; hist[v]++; }
    const at = frac => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * frac) return v; } return 255; };
    const paper = at(0.7), ink = Math.min(at(0.02), paper - 40), span = Math.max(30, paper - ink - 12);
    for (let i = 0; i < n; i++) { let v = (L[i] - ink) / span * 255; v = v > 225 ? 255 : v < 0 ? 0 : v; p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0); return c;
  }
  // 4×6 inch print sheet at 300 DPI with as many copies as fit, and thin cut lines
  async function printSheet(photo) {
    const SW = 1800, SH = 1200, w = photo.width, hh = photo.height;
    let gap = 12; if (Math.floor((SW + gap) / (w + gap)) < Math.floor(SW / w) || Math.floor((SH + gap) / (hh + gap)) < Math.floor(SH / hh)) gap = 0;
    const cols = Math.max(1, Math.floor((SW + gap) / (w + gap))), rows = Math.max(1, Math.floor((SH + gap) / (hh + gap)));
    const ox = Math.round((SW - cols * w - (cols - 1) * gap) / 2), oy = Math.round((SH - rows * hh - (rows - 1) * gap) / 2);
    const c = AT.canvas(SW, SH), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, SW, SH);
    x.strokeStyle = '#bdbdbd'; x.lineWidth = 1;
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const px = ox + q * (w + gap), py = oy + r * (hh + gap); x.drawImage(photo, px, py); x.strokeRect(px + 0.5, py + 0.5, w - 1, hh - 1); }
    return { blob: await setJpegDpi(await AT.toBlob(c, 'image/jpeg', 0.95), 300), copies: cols * rows };
  }
  AT.tool('exam-photo-signature-resizer', root => {
    const def = JSON.parse(root.dataset.defaults || '{}'), start = sizeOf(def.preset) || FORM_SIZES[0];
    return AT.singleFile(root, { accept: IMG, label: 'a photo or signature', onFile: async (file, area) => {
      const img = await AT.loadImage(file), [nw, nh] = nat(img);
      const ds = Math.min(1, 1400 / Math.max(nw, nh)), disp = AT.scaleImage(img, nw * ds, nh * ds);
      disp.style.cssText = 'max-width:100%;max-height:60vh;width:auto;height:auto';
      const wrap = h('div', { class: 'pagewrap' }, disp), cb = cropBox(wrap, nw, nh, () => {});
      const guide = h('div', { class: 'faceguide', 'aria-hidden': 'true' }); $('.selbox', wrap).append(guide);
      const showGuide = p => {
        guide.hidden = !(p && p.head); if (guide.hidden) return;
        const hf = (p.head[0] + p.head[1]) / 2, top = (1 - hf) * 0.42, ar = p.w / p.h;
        Object.assign(guide.style, { top: top * 100 + '%', height: hf * 100 + '%', width: Math.min(96, hf * 0.74 / ar * 100) + '%', left: (100 - Math.min(96, hf * 0.74 / ar * 100)) / 2 + '%' });
      };
      let preset = start.k;
      const f = AT.fields([
        { n: 'preset', t: 'select', l: 'Size the form asks for', v: start.k, o: FORM_SIZES.map(p => [p.k, p.l]), w: 1 },
        { n: 'w', t: 'number', l: 'Width (px)', v: start.w, min: 10, max: 5000 },
        { n: 'h', t: 'number', l: 'Height (px)', v: start.h, min: 10, max: 5000 },
        { n: 'min', t: 'number', l: 'Minimum size (KB)', v: start.min, min: 0, step: 'any' },
        { n: 'max', t: 'number', l: 'Maximum size (KB)', v: start.max, min: 1, step: 'any' },
        { n: 'clean', t: 'check', l: 'Clean up signature or thumb (white paper, dark ink)', v: !!start.ink, w: 1 },
      ], v => {
        if (v.preset !== preset) {
          preset = v.preset; const p = sizeOf(v.preset);
          if (p && p.w) { f.set('w', p.w); f.set('h', p.h); f.set('min', p.min); f.set('max', p.max); f.set('clean', !!p.ink); }
        } else if (preset !== 'custom') {
          const p = sizeOf(preset);
          if (p && (v.w !== p.w || v.h !== p.h || v.min !== p.min || v.max !== p.max)) { preset = 'custom'; f.set('preset', 'custom'); }
        }
        const g = f.get(); if (g.w > 0 && g.h > 0) cb.setRatio(g.w / g.h);
        showGuide(sizeOf(preset));
      });
      cb.setRatio(start.w / start.h); showGuide(start);
      const work = h('div');
      const go = async () => {
        work.replaceChildren();
        try {
          const o = f.get(), W = Math.round(o.w), H = Math.round(o.h), p = sizeOf(preset);
          if (!(W >= 10 && H >= 10)) throw new AT.UserError('Enter the width and height in pixels.');
          if (!(o.max > 0) || o.min >= o.max) throw new AT.UserError('Check the size range: the maximum KB must be larger than the minimum.');
          const b = cb.get(), c = AT.canvas(b.w, b.h); c.getContext('2d').drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
          let out = AT.scaleImage(c, W, H); if (o.clean) out = cleanInk(out);
          const r = await fitToSize(out, { w: W, h: H, maxB: kbMax(o.max), minB: o.min > 0 ? kbMin(o.min) : 0, fmt: 'jpg', fixed: true, kb: o.max, dpi: p && p.dpi });
          const size = r.blob.size, ok = size <= kbMax(o.max) && (!o.min || size >= kbMin(o.min));
          const items = [{ name: `${base(file)}-${W}x${H}.jpg`, blob: r.blob, preview: true }];
          if (p && p.sheet) { const sh = await printSheet(out); items.push({ name: `${base(file)}-print-4x6.jpg`, blob: sh.blob, note: `${sh.copies} copies on a 4×6 in photo print` }); }
          const rule = p && p.free ? '' : ok ? (o.min ? ` — within ${o.min}–${o.max} KB` : ` — under ${o.max} KB`) : '';
          AT.results(work, items, { title: `${W}×${H} px · ${(size / 1024).toFixed(1)} KB${rule}${p && p.dpi ? ' · ' + p.dpi + ' DPI' : ''}` });
          AT.track();
        } catch (e) { AT.showError(work, e); }
      };
      area.append(h('div', { class: 'stage' }, wrap),
        h('p', { class: 'note', html: ic('info') + ' Drag the box to choose what to keep: the face and shoulders for a photo, just the signature for a signature. Its shape matches the size you pick. For passport and visa photos, fit your head (chin to top of hair) inside the dashed oval.' }),
        f.el, h('div', { class: 'actbar stick' }, btn('Resize for the form', 'scaling', go, 'btn btn-p btn-lg')), work);
    } });
  });

  // ================================================================ RESIZE
  const PRESETS = [['1080x1080', 'Instagram post · 1080×1080'], ['1080x1350', 'Instagram portrait · 1080×1350'], ['1080x1920', 'Story / Reel / TikTok · 1080×1920'], ['1200x630', 'Facebook / LinkedIn share · 1200×630'],
    ['820x312', 'Facebook cover · 820×312'], ['1500x500', 'X (Twitter) header · 1500×500'], ['1584x396', 'LinkedIn banner · 1584×396'], ['1280x720', 'YouTube thumbnail · 1280×720'], ['2560x1440', 'YouTube banner · 2560×1440'],
    ['1000x1500', 'Pinterest pin · 1000×1500'], ['600x600', 'Passport / ID photo · 600×600'], ['413x531', 'Passport 35×45 mm @300dpi · 413×531'], ['1920x1080', 'Full HD · 1920×1080'], ['3840x2160', '4K UHD · 3840×2160'], ['512x512', 'App icon · 512×512']];
  batch('resize-image', {
    action: 'Resize images', icon: 'scaling',
    fields: [
      { n: 'mode', t: 'seg', l: 'Resize by', v: 'px', o: [['px', 'Pixels'], ['pct', 'Percent'], ['preset', 'Presets']] },
      { n: 'w', t: 'number', l: 'Width (px)', v: '', ph: 'auto', min: 1, show: v => v.mode === 'px' },
      { n: 'h', t: 'number', l: 'Height (px)', v: '', ph: 'auto', min: 1, show: v => v.mode === 'px' },
      { n: 'keep', t: 'check', l: 'Keep aspect ratio', v: true, show: v => v.mode === 'px' },
      { n: 'pct', t: 'range', l: 'Scale', v: 50, min: 1, max: 400, u: '%', show: v => v.mode === 'pct' },
      { n: 'preset', t: 'select', l: 'Preset', v: '1080x1080', o: PRESETS, show: v => v.mode === 'preset' },
      { n: 'fit', t: 'seg', l: 'Fit', v: 'cover', o: [['cover', 'Crop to fill'], ['contain', 'Fit inside'], ['stretch', 'Stretch']], show: v => v.mode === 'preset' || (v.mode === 'px' && !v.keep) },
      { n: 'bg', t: 'color', l: 'Padding color', v: '#ffffff', show: v => v.fit === 'contain' && (v.mode === 'preset' || (v.mode === 'px' && !v.keep)) },
      { n: 'fmt', t: 'select', l: 'Format', v: 'same', o: [['same', 'Same as original'], ['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] },
      { n: 'q', t: 'range', l: 'Quality', v: 90, min: 40, max: 100, u: '%', show: v => v.fmt !== 'png' },
    ],
    onThumb(it, a) { if (a.items[0] === it && it.img && !a.fields.el.contains(document.activeElement) && !a.fields.get().w && !a.fields.get().h) a.fields.set('w', it.img.naturalWidth); },
    async each(it, o) {
      const img = await imgOf(it), [nw, nh] = nat(img); let W, H, fit = 'stretch';
      if (o.mode === 'pct') { W = nw * o.pct / 100; H = nh * o.pct / 100; }
      else if (o.mode === 'preset') { [W, H] = o.preset.split('x').map(Number); fit = o.fit; }
      else {
        const w = +o.w || 0, hh = +o.h || 0; if (!w && !hh) throw new AT.UserError('Enter a width or a height.');
        if (o.keep) { const s = w && hh ? Math.min(w / nw, hh / nh) : w ? w / nw : hh / nh; W = nw * s; H = nh * s; }
        else { W = w || nw; H = hh || nh; fit = o.fit; }
      }
      W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H));
      if (W * H > 100e6) throw new AT.UserError('That size is too large (over 100 megapixels).');
      const fmt = o.fmt === 'same' ? sameOut(it.file) : o.fmt;
      return { name: `${base(it.file)}-${W}x${H}.${fmt}`, blob: await encode(fitImage(img, W, H, fit, fit === 'contain' ? o.bg : null), fmt, o.q / 100) };
    },
  });

  // ================================================================ CROP
  function cropBox(wrap, nw, nh, onChange) {
    let ratio = 0, b = { x: nw * 0.1, y: nh * 0.1, w: nw * 0.8, h: nh * 0.8 };
    const sel = h('div', { class: 'selbox', style: { cursor: 'move', touchAction: 'none' } });
    const HP = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
    const CUR = { nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw', n: 'ns', s: 'ns', e: 'ew', w: 'ew' };
    for (const [k, [px, py]] of Object.entries(HP)) sel.append(h('span', { class: 'h', 'data-k': k, style: { left: `calc(${px}% - 9px)`, top: `calc(${py}% - 9px)`, cursor: CUR[k] + '-resize', touchAction: 'none' } }));
    wrap.append(sel);
    const paint = () => { Object.assign(sel.style, { left: b.x / nw * 100 + '%', top: b.y / nh * 100 + '%', width: b.w / nw * 100 + '%', height: b.h / nh * 100 + '%' }); onChange && onChange(api.get()); };
    sel.addEventListener('pointerdown', e => {
      e.preventDefault(); sel.setPointerCapture(e.pointerId);
      const k = e.target.dataset.k || '', r = wrap.getBoundingClientRect(), sc = nw / r.width, s0 = { ...b }, sx = e.clientX, sy = e.clientY;
      const mv = ev => {
        const dx = (ev.clientX - sx) * sc, dy = (ev.clientY - sy) * sc; let { x, y, w, h: hh } = s0;
        if (!k) { x = clamp(x + dx, 0, nw - w); y = clamp(y + dy, 0, nh - hh); }
        else {
          let x2 = x + w, y2 = y + hh; const min = Math.max(4, nw / 100);
          if (k.includes('w')) x = clamp(x + dx, 0, x2 - min); if (k.includes('e')) x2 = clamp(x2 + dx, x + min, nw);
          if (k.includes('n')) y = clamp(y + dy, 0, y2 - min); if (k.includes('s')) y2 = clamp(y2 + dy, y + min, nh);
          w = x2 - x; hh = y2 - y;
          if (ratio) {
            if (k === 'n' || k === 's') { w = hh * ratio; x = s0.x + (s0.w - w) / 2; } else { hh = w / ratio; if (k === 'e' || k === 'w') y = s0.y + (s0.h - hh) / 2; }
            if (k.includes('w')) x = x2 - w; if (k.includes('n')) y = y2 - hh;
            if (x < -0.5 || y < -0.5 || x + w > nw + 0.5 || y + hh > nh + 0.5) return;
          }
        }
        b = { x, y, w, h: hh }; paint();
      };
      const up = () => { sel.removeEventListener('pointermove', mv); sel.removeEventListener('pointerup', up); };
      sel.addEventListener('pointermove', mv); sel.addEventListener('pointerup', up);
    });
    const api = {
      get: () => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.max(1, Math.round(b.w)), h: Math.max(1, Math.round(b.h)) }),
      setRatio(r) { ratio = r || 0; if (ratio) { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, w = Math.min(nw, nh * ratio) * 0.9, hh = w / ratio; b = { x: clamp(cx - w / 2, 0, nw - w), y: clamp(cy - hh / 2, 0, nh - hh), w, h: hh }; } paint(); },
      set(nb) { b = { ...b, ...nb }; b.w = clamp(b.w, 1, nw); b.h = clamp(b.h, 1, nh); if (ratio) b.h = Math.min(nh, b.w / ratio); b.x = clamp(b.x, 0, nw - b.w); b.y = clamp(b.y, 0, nh - b.h); paint(); },
    };
    paint();
    return api;
  }
  AT.tool('crop-image', root => AT.singleFile(root, { accept: IMG, label: 'an image', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img);
    const ds = Math.min(1, 1400 / Math.max(nw, nh)), disp = AT.scaleImage(img, nw * ds, nh * ds);
    disp.style.cssText = 'max-width:100%;max-height:65vh;width:auto;height:auto';
    const wrap = h('div', { class: 'pagewrap' }, disp);
    const nums = {}; const numRow = h('div', { class: 'row' });
    for (const k of ['x', 'y', 'w', 'h']) { nums[k] = h('input', { class: 'inp', type: 'number', min: 0, inputmode: 'numeric', style: { width: '96px' }, 'aria-label': k, oninput: () => cb.set({ [k]: +nums[k].value || 0 }) }); numRow.append(h('label', { class: 'field', style: { minWidth: 0 } }, h('span', null, { x: 'X', y: 'Y', w: 'Width', h: 'Height' }[k]), nums[k])); }
    const sync = b => { for (const k in nums) if (document.activeElement !== nums[k]) nums[k].value = b[k]; };
    const cb = cropBox(wrap, nw, nh, sync);
    const RATIOS = [['0', 'Free'], ['1', '1:1'], ['0.8', '4:5'], ['1.7778', '16:9'], ['0.5625', '9:16'], ['1.5', '3:2'], ['1.3333', '4:3'], ['0.6667', '2:3'], ['orig', 'Original']];
    const opts = AT.fields([
      { n: 'ratio', t: 'seg', l: 'Aspect ratio', v: '0', o: RATIOS, w: 1 },
      { n: 'shape', t: 'seg', l: 'Shape', v: 'rect', o: [['rect', 'Rectangle'], ['circle', 'Circle (PNG)']] },
      { n: 'fmt', t: 'select', l: 'Format', v: 'same', o: [['same', 'Same as original'], ['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] },
    ], v => cb.setRatio(v.ratio === 'orig' ? nw / nh : +v.ratio));
    const work = h('div');
    area.append(h('div', { class: 'stage' }, wrap), numRow, h('p', { class: 'muted', style: { margin: '4px 0 0', fontSize: '13px' } }, `Original: ${nw}×${nh} px`), opts.el,
      h('div', { class: 'actbar stick' }, btn('Crop image', 'crop', async () => {
        work.replaceChildren();
        try {
          const b = cb.get(), o = opts.get(), c = AT.canvas(b.w, b.h), x = c.getContext('2d');
          if (o.shape === 'circle') { x.beginPath(); x.ellipse(b.w / 2, b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); x.clip(); }
          x.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
          const fmt = o.shape === 'circle' ? 'png' : o.fmt === 'same' ? sameOut(file) : o.fmt;
          AT.results(work, [{ name: `${base(file)}-cropped.${fmt}`, blob: await encode(c, fmt, 0.92), preview: true }], { title: `Cropped to ${b.w}×${b.h} px` });
        } catch (e) { AT.showError(work, e); }
      }, 'btn btn-p btn-lg')), work);
  } }));

  // ================================================================ EXIF viewer / remover
  const TAGS = { 0x010E: 'Description', 0x010F: 'Camera make', 0x0110: 'Camera model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'Date modified', 0x013B: 'Artist', 0x8298: 'Copyright',
    0x829A: 'Exposure', 0x829D: 'F-number', 0x8822: 'Exposure program', 0x8827: 'ISO', 0x9003: 'Date taken', 0x9004: 'Date digitized', 0x9010: 'Time zone', 0x9209: 'Flash', 0x920A: 'Focal length',
    0xA002: 'Width', 0xA003: 'Height', 0xA403: 'White balance', 0xA405: 'Focal length (35mm)', 0xA420: 'Image ID', 0xA430: 'Owner name', 0xA431: 'Camera serial no.', 0xA433: 'Lens make', 0xA434: 'Lens model' };
  const GPS = { 1: 'LatRef', 2: 'Lat', 3: 'LonRef', 4: 'Lon', 5: 'AltRef', 6: 'Alt', 29: 'GPS date' };
  const ascii = (u, s, n) => { let o = ''; for (let i = s; i < s + n && i < u.length; i++) o += String.fromCharCode(u[i]); return o; };
  function parseTiff(u, off) {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength), le = v.getUint16(off) === 0x4949;
    const g16 = o => v.getUint16(off + o, le), g32 = o => v.getUint32(off + o, le), s32 = o => v.getInt32(off + o, le);
    const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }, out = {}, gps = {};
    const ifd = (io, dict, target, depth) => {
      if (!io || off + io + 2 > u.length || depth > 3) return;
      const n = g16(io);
      for (let i = 0; i < n && i < 400; i++) {
        const e = io + 2 + i * 12; if (off + e + 12 > u.length) break;
        const tag = g16(e), type = g16(e + 2), count = g32(e + 4), size = (SZ[type] || 1) * count, vo = size > 4 ? g32(e + 8) : e + 8;
        if (tag === 0x8769 && dict === TAGS) { ifd(g32(e + 8), TAGS, out, depth + 1); continue; }
        if (tag === 0x8825 && dict === TAGS) { ifd(g32(e + 8), GPS, gps, depth + 1); continue; }
        const name = dict[tag]; if (!name || off + vo + size > u.length) continue;
        let val;
        if (type === 2) val = new TextDecoder().decode(u.subarray(off + vo, off + vo + count)).replace(/\0+$/, '').trim();
        else if (type === 3) val = count === 1 ? g16(vo) : Array.from({ length: Math.min(count, 8) }, (_, k) => g16(vo + 2 * k));
        else if (type === 4) val = g32(vo); else if (type === 9) val = s32(vo);
        else if (type === 5 || type === 10) { const rs = Array.from({ length: Math.min(count, 4) }, (_, k) => { const a = type === 10 ? s32(vo + 8 * k) : g32(vo + 8 * k), b = type === 10 ? s32(vo + 8 * k + 4) : g32(vo + 8 * k + 4); return b ? a / b : 0; }); val = count === 1 ? rs[0] : rs; }
        else if (type === 1 || type === 7) val = count <= 4 ? ascii(u, off + vo, count).replace(/\0/g, '') : `(${count} bytes)`;
        if (val !== '' && val != null) target[name] = val;
      }
    };
    ifd(g32(4), TAGS, out, 0);
    const dms = a => Array.isArray(a) ? a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600 : +a;
    if (gps.Lat != null && gps.Lon != null) { const lat = dms(gps.Lat) * (/S/i.test(gps.LatRef) ? -1 : 1), lon = dms(gps.Lon) * (/W/i.test(gps.LonRef) ? -1 : 1); if (lat || lon) out._gps = [lat, lon]; }
    if (gps.Alt != null) out['GPS altitude'] = `${(+gps.Alt).toFixed(1)} m`;
    return out;
  }
  function findMeta(u) {
    const r = { kind: '', exif: null };
    const be32 = p => ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0, le32 = p => (u[p] | (u[p + 1] << 8) | (u[p + 2] << 16) | (u[p + 3] << 24)) >>> 0;
    const tiff = s => { try { r.exif = r.exif || parseTiff(u, s); } catch (e) { console.warn(e); } };
    if (u[0] === 0xFF && u[1] === 0xD8) {
      r.kind = 'jpg'; let p = 2;
      while (p + 4 < u.length) {
        if (u[p] !== 0xFF) break; const m = u[p + 1]; if (m === 0xFF) { p++; continue; } if (m === 0xDA || m === 0xD9) break;
        const len = (u[p + 2] << 8) | u[p + 3], s = p + 4;
        if (m === 0xE1) { if (ascii(u, s, 6) === 'Exif\0\0') tiff(s + 6); else if (ascii(u, s, 20).startsWith('http://ns.adobe.com')) r.xmp = true; }
        if (m === 0xED) r.iptc = true; if (m === 0xE2 && ascii(u, s, 11) === 'ICC_PROFILE') r.icc = true; if (m === 0xFE) r.comment = true;
        p += 2 + len;
      }
    } else if (u[0] === 0x89 && u[1] === 0x50) {
      r.kind = 'png'; let p = 8;
      while (p + 8 <= u.length) { const len = be32(p), t = ascii(u, p + 4, 4); if (t === 'eXIf') tiff(p + 8); if (/^(tEXt|iTXt|zTXt)$/.test(t)) { r.text = true; if (ascii(u, p + 8, 17) === 'XML:com.adobe.xmp') r.xmp = true; } if (t === 'iCCP') r.icc = true; if (t === 'IEND') break; p += 12 + len; }
    } else if (ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'WEBP') {
      r.kind = 'webp'; let p = 12;
      while (p + 8 <= u.length) { const t = ascii(u, p, 4), len = le32(p + 4); if (t === 'EXIF') tiff(ascii(u, p + 8, 6) === 'Exif\0\0' ? p + 14 : p + 8); if (t === 'XMP ') r.xmp = true; if (t === 'ICCP') r.icc = true; p += 8 + len + (len & 1); }
    }
    return r;
  }
  /** Lossless metadata removal for JPG/PNG/WebP. Returns null for other formats. */
  function stripMeta(u, meta, { orient = true, icc = true }) {
    const parts = [];
    if (meta.kind === 'jpg') {
      const o = orient && meta.exif && meta.exif.Orientation > 1 ? meta.exif.Orientation : 0;
      const orientSeg = o ? new Uint8Array([0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]) : null;
      parts.push(u.subarray(0, 2)); let p = 2, inserted = !orientSeg;
      while (p + 4 < u.length && u[p] === 0xFF) {
        const m = u[p + 1]; if (m === 0xFF) { p++; continue; } if (m === 0xDA) break;
        if (!inserted && m !== 0xE0) { parts.push(orientSeg); inserted = true; }
        const len = (u[p + 2] << 8) | u[p + 3], seg = u.subarray(p, p + 2 + len);
        const drop = m === 0xFE || (m >= 0xE1 && m <= 0xEF && m !== 0xEE && !(m === 0xE2 && icc));
        if (!drop) parts.push(seg);
        p += 2 + len;
      }
      if (!inserted) parts.push(orientSeg);
      parts.push(u.subarray(p));
    } else if (meta.kind === 'png') {
      parts.push(u.subarray(0, 8)); let p = 8;
      while (p + 8 <= u.length) { const len = ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0, t = ascii(u, p + 4, 4); if (!/^(tEXt|iTXt|zTXt|eXIf|tIME)$/.test(t) && !(t === 'iCCP' && !icc)) parts.push(u.subarray(p, p + 12 + len)); if (t === 'IEND') break; p += 12 + len; }
    } else if (meta.kind === 'webp') {
      let p = 12; const body = [];
      while (p + 8 <= u.length) {
        const t = ascii(u, p, 4), len = (u[p + 4] | (u[p + 5] << 8) | (u[p + 6] << 16) | (u[p + 7] << 24)) >>> 0, end = Math.min(u.length, p + 8 + len + (len & 1));
        if (t === 'VP8X') { const c = u.slice(p, end); c[8] &= ~(0x08 | 0x04 | (icc ? 0 : 0x20)); body.push(c); }
        else if (t !== 'EXIF' && t !== 'XMP ' && !(t === 'ICCP' && !icc)) body.push(u.subarray(p, end));
        p = end;
      }
      const total = 4 + body.reduce((a, b) => a + b.length, 0), head = new Uint8Array(12); head.set([82, 73, 70, 70]); new DataView(head.buffer).setUint32(4, total, true); head.set([87, 69, 66, 80], 8);
      parts.push(head, ...body);
    } else return null;
    const out = new Uint8Array(parts.reduce((a, b) => a + b.length, 0)); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }
  const ORIENT = { 1: 'Normal', 2: 'Mirrored', 3: 'Rotated 180°', 4: 'Mirrored vertically', 5: 'Mirrored + rotated', 6: 'Rotated 90° clockwise', 7: 'Mirrored + rotated', 8: 'Rotated 90° counter-clockwise' };
  function fmtExif(ex) {
    const rows = [];
    for (const [k, v] of Object.entries(ex)) {
      if (k.startsWith('_')) continue; let s = v;
      if (k === 'Exposure' && v > 0) s = v < 1 ? `1/${Math.round(1 / v)} s` : `${+v.toFixed(2)} s`;
      else if (k === 'F-number') s = `f/${(+v).toFixed(1)}`; else if (k === 'Focal length') s = `${(+v).toFixed(1)} mm`; else if (k === 'Focal length (35mm)') s = `${v} mm`;
      else if (k === 'Orientation') s = ORIENT[v] || v; else if (k === 'Flash') s = v & 1 ? 'Fired' : 'No flash';
      else if (Array.isArray(v)) s = v.map(n => typeof n === 'number' ? +n.toFixed(4) : n).join(', '); else if (typeof v === 'number') s = +v.toFixed(4);
      rows.push([k, String(s)]);
    }
    return rows;
  }
  async function renderMeta(items, a) {
    let box = a._meta; if (!box) { box = a._meta = h('div', { style: { marginBottom: '14px' } }); a.optsBox.prepend(box); }
    const tok = (a._tok = (a._tok || 0) + 1); const out = [h('p', { class: 'lbl', style: { margin: '0 0 6px' } }, 'Hidden metadata found')];
    for (const it of items.slice(0, 40)) {
      let m = {}; try { m = findMeta(new Uint8Array(await it.file.arrayBuffer())); } catch { /* */ }
      const ex = m.exif || {}, rows = fmtExif(ex), gps = ex._gps;
      const flags = [m.xmp && 'XMP', m.iptc && 'IPTC', m.icc && 'ICC color profile', m.comment && 'JPEG comment', m.text && 'PNG text'].filter(Boolean);
      const dl = h('dl', { class: 'kv', style: { margin: '10px 0 4px' } });
      if (gps) dl.append(h('dt', null, 'GPS location'), h('dd', null, `${gps[0].toFixed(6)}, ${gps[1].toFixed(6)} `, h('a', { href: `https://www.openstreetmap.org/?mlat=${gps[0]}&mlon=${gps[1]}#map=16/${gps[0]}/${gps[1]}`, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'view on map')));
      for (const [k, v] of rows) dl.append(h('dt', null, k), h('dd', null, v));
      if (flags.length) dl.append(h('dt', null, 'Other blocks'), h('dd', null, flags.join(', ')));
      const summary = gps ? h('b', { style: { color: 'var(--err)' } }, ' ⚠ reveals GPS location') : h('span', { class: 'muted' }, rows.length ? ` ${rows.length} EXIF fields` : flags.length ? ` ${flags.join(', ')}` : ' no EXIF data found');
      out.push(h('details', { class: 'fitem', style: { display: 'block' }, open: items.length === 1 }, h('summary', { style: { cursor: 'pointer', fontWeight: 600, wordBreak: 'break-all' } }, it.file.name, summary), rows.length || flags.length || gps ? dl : h('p', { class: 'muted' }, 'This image has no camera metadata.')));
    }
    if (tok === a._tok) box.replaceChildren(...out);
  }
  batch('exif-remover', {
    action: 'Remove metadata', icon: 'eraser',
    fields: [{ n: 'orient', t: 'check', l: 'Keep photo orientation', v: true }, { n: 'icc', t: 'check', l: 'Keep color profile (ICC)', v: true }],
    note: `${ic('shield-check')} JPG, PNG and WebP are cleaned losslessly — the image pixels are not touched. Other formats are re-saved.`,
    onFiles: (items, a) => renderMeta(items, a),
    async each(it, o) {
      const u = new Uint8Array(await it.file.arrayBuffer()), meta = findMeta(u);
      let out = stripMeta(u, meta, o), name = it.file.name;
      if (out) out = new Blob([out], { type: MIME[meta.kind] });
      else { const img = await imgOf(it), f = sameOut(it.file); out = await encode(AT.scaleImage(img, ...nat(img)), f, 0.95); name = `${base(it.file)}.${f}`; }
      return { name: name.replace(/(\.[^.]+)$/, '-clean$1'), blob: out, orig: it.file.size, note: `${AT.fmtBytes(Math.max(0, it.file.size - out.size))} of metadata removed` };
    },
  });

  // ================================================================ CONVERTERS
  const convFields = (def, list) => [
    { n: 'fmt', t: list.length > 1 ? 'select' : 'text', l: 'Convert to', v: def, o: list },
    { n: 'q', t: 'range', l: 'Quality', v: 92, min: 30, max: 100, u: '%', show: v => /jpg|webp|avif/.test(v.fmt) },
    { n: 'bg', t: 'color', l: 'Fill transparent areas with', v: '#ffffff', show: v => /jpg|bmp/.test(v.fmt) },
    { n: 'ico', t: 'select', l: 'Icon sizes', v: '16,32,48', o: [['16,32,48', '16, 32, 48 px (favicon)'], ['16,24,32,48,64,128,256', 'All sizes up to 256 px'], ['256', '256 px only']], show: v => v.fmt === 'ico' },
  ];
  async function convert(it, o) {
    const img = await imgOf(it), [w, hh] = nat(img);
    if (o.fmt === 'avif' && !(await supports(MIME.avif))) throw new AT.UserError('Your browser cannot create AVIF files yet. Choose WebP — it is nearly as small and works everywhere.');
    const c = AT.scaleImage(img, w, hh);
    return { name: `${base(it.file)}.${o.fmt}`, blob: await encode(c, o.fmt, (o.q || 92) / 100, { bg: o.bg || '#ffffff', icoSizes: String(o.ico || '16,32,48').split(',').map(Number) }) };
  }
  batch('image-converter', { action: 'Convert images', icon: 'refresh-cw', fields: convFields('jpg', [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['avif', 'AVIF'], ['bmp', 'BMP'], ['ico', 'ICO (icon)']]), each: convert });
  batch('jpg-to-png', { accept: '.jpg,.jpeg,.jfif,image/jpeg', label: 'JPG images', action: 'Convert to PNG', icon: 'repeat', each: it => convert(it, { fmt: 'png' }) });
  batch('png-to-jpg', { accept: '.png,image/png', label: 'PNG images', action: 'Convert to JPG', icon: 'repeat', fields: [{ n: 'q', t: 'range', l: 'Quality', v: 92, min: 30, max: 100, u: '%' }, { n: 'bg', t: 'color', l: 'Fill transparent areas with', v: '#ffffff' }], each: (it, o) => convert(it, { ...o, fmt: 'jpg' }) });
  batch('webp-to-jpg', { accept: '.webp,image/webp', label: 'WebP images', action: 'Convert images', icon: 'repeat', fields: [{ n: 'fmt', t: 'seg', l: 'Convert to', v: 'jpg', o: [['jpg', 'JPG'], ['png', 'PNG']] }, ...convFields('jpg', []).slice(1, 3)], each: convert });
  batch('heic-to-jpg', { accept: '.heic,.heif,image/heic,image/heif', label: 'HEIC photos', action: 'Convert photos', icon: 'smartphone', fields: [{ n: 'fmt', t: 'seg', l: 'Convert to', v: 'jpg', o: [['jpg', 'JPG'], ['png', 'PNG']] }, ...convFields('jpg', []).slice(1, 2)],
    note: `${ic('info')} HEIC decoding is heavy — large batches can take a moment on phones.`, each: convert });

  // SVG → PNG
  async function svgDoc(file) {
    const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml'), svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new AT.UserError(`“${file.name}” is not a valid SVG file.`);
    if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const px = v => { const m = /^([\d.]+)(px)?$/.exec((v || '').trim()); return m ? +m[1] : 0; };
    let w = px(svg.getAttribute('width')), hh = px(svg.getAttribute('height'));
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { if (!w && !hh) { w = vb[2]; hh = vb[3]; } else if (!hh) hh = w * vb[3] / vb[2]; else if (!w) w = hh * vb[2] / vb[3]; }
    w = w || 300; hh = hh || 150;
    if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${w} ${hh}`);
    return { svg, doc, w, h: hh };
  }
  batch('svg-to-png', {
    accept: '.svg,image/svg+xml', label: 'SVG files', action: 'Convert SVG', icon: 'file-image',
    fields: [
      { n: 'size', t: 'seg', l: 'Output size', v: 'scale', o: [['scale', 'Scale'], ['width', 'Exact width']] },
      { n: 'scale', t: 'select', l: 'Scale', v: '2', o: [['1', '1× (original)'], ['2', '2×'], ['4', '4×'], ['8', '8×'], ['16', '16×']], show: v => v.size === 'scale' },
      { n: 'width', t: 'number', l: 'Width (px)', v: 1024, min: 1, show: v => v.size === 'width' },
      { n: 'fmt', t: 'seg', l: 'Format', v: 'png', o: [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']] },
      { n: 'trans', t: 'check', l: 'Transparent background', v: true, show: v => v.fmt !== 'jpg' },
      { n: 'bg', t: 'color', l: 'Background color', v: '#ffffff', show: v => v.fmt === 'jpg' || !v.trans },
    ],
    async each(it, o) {
      const s = await svgDoc(it.file), k = o.size === 'scale' ? +o.scale : Math.max(1, +o.width) / s.w;
      const W = Math.max(1, Math.round(s.w * k)), H = Math.max(1, Math.round(s.h * k));
      if (W * H > 60e6) throw new AT.UserError('That output size is too large. Choose a smaller scale.');
      s.svg.setAttribute('width', W); s.svg.setAttribute('height', H);
      const img = await AT.loadImage(new Blob([new XMLSerializer().serializeToString(s.doc)], { type: MIME.svg }));
      const c = AT.canvas(W, H), x = c.getContext('2d');
      if (o.fmt === 'jpg' || !o.trans) { x.fillStyle = o.bg; x.fillRect(0, 0, W, H); }
      x.drawImage(img, 0, 0, W, H);
      return { name: `${base(it.file)}.${o.fmt}`, blob: await encode(c, o.fmt, 0.95, { bg: o.bg }) };
    },
  });

  // Image ⇄ Base64
  const sniff = b => b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xFF && b[1] === 0xD8 ? 'image/jpeg' : b[0] === 0x47 && b[1] === 0x49 ? 'image/gif' : ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP' ? 'image/webp'
    : b[0] === 0x42 && b[1] === 0x4D ? 'image/bmp' : b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 ? 'image/x-icon' : ascii(b, 4, 8) === 'ftypavif' ? 'image/avif' : /<svg[\s>]/i.test(ascii(b, 0, 600)) ? 'image/svg+xml' : '';
  AT.tool('image-to-base64', root => {
    root.replaceChildren();
    const enc = h('div'), dec = h('div', { hidden: true }), tabs = h('div', { class: 'tabs', role: 'tablist' });
    for (const [k, l] of [['enc', 'Image → Base64'], ['dec', 'Base64 → Image']]) tabs.append(h('button', { type: 'button', class: k === 'enc' ? 'on' : '', role: 'tab', onclick: e => { $$('button', tabs).forEach(b => b.classList.toggle('on', b === e.currentTarget)); enc.hidden = k !== 'enc'; dec.hidden = k !== 'dec'; } }, l));
    const out = h('div');
    const card = async f => {
      const uri = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
      const b64 = uri.slice(uri.indexOf(',') + 1), ta = h('textarea', { class: 'inp', rows: 5, readonly: true, style: { fontFamily: 'var(--mono)', fontSize: '12px', marginTop: '10px' } }); ta.value = uri;
      return h('div', { class: 'result', style: { textAlign: 'left' } },
        h('div', { class: 'row' }, h('img', { src: uri, alt: '', style: { width: '64px', height: '64px', objectFit: 'contain', background: CHECKER, borderRadius: '8px' } }),
          h('div', { class: 'grow' }, h('b', { style: { wordBreak: 'break-all' } }, f.name), h('div', { class: 'muted' }, `${AT.fmtBytes(f.size)} → ${AT.fmtBytes(uri.length)} as Base64 (+${Math.max(0, Math.round((uri.length / Math.max(1, f.size) - 1) * 100))}%)`))),
        uri.length > 200e3 ? h('p', { class: 'note' }, 'Large images make HTML/CSS heavy — Base64 is best for small icons (under ~10 KB).') : null, ta,
        h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Data URI', 'copy', () => AT.copy(uri), 'btn btn-p btn-s'), btn('Base64 only', 'copy', () => AT.copy(b64), 'btn btn-s'),
          btn('<img> tag', 'copy', () => AT.copy(`<img src="${uri}" alt="">`), 'btn btn-s'), btn('CSS', 'copy', () => AT.copy(`background-image: url("${uri}");`), 'btn btn-s')));
    };
    const dz = AT.dropzone({ accept: IMG, multiple: true, label: 'images', onFiles: async files => { dz.compact(true); out.replaceChildren(); for (const f of files.slice(0, 50)) out.append(await card(f)); } });
    enc.append(dz.el, out);
    const ta = h('textarea', { class: 'inp', rows: 8, placeholder: 'Paste a Base64 string or a data:image/… URI here', style: { fontFamily: 'var(--mono)', fontSize: '13px' } }), dout = h('div');
    const decode = () => {
      dout.replaceChildren(); let s = ta.value.trim(); if (!s) return;
      let mime = ''; const m = /^data:([^;,]+)?(;[^,]*)?,/i.exec(s); if (m) { mime = m[1] || ''; s = s.slice(m[0].length); }
      s = decodeURIComponent(s.replace(/%(?![0-9a-f]{2})/gi, '%25')).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
      let bytes; try { const bin = atob(s); bytes = Uint8Array.from(bin, c => c.charCodeAt(0)); } catch { return AT.showError(dout, new AT.UserError('That is not valid Base64 text.')); }
      mime = sniff(bytes) || mime || 'application/octet-stream';
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/avif': 'avif', 'image/svg+xml': 'svg' }[mime] || 'bin';
      const blob = new Blob([bytes], { type: mime });
      if (/^image\//.test(mime)) dout.append(h('div', { class: 'qrprev', style: { background: CHECKER, marginTop: '12px' } }, h('img', { src: URL.createObjectURL(blob), alt: 'Decoded image', style: { maxHeight: '360px' } })));
      else dout.append(h('p', { class: 'note' }, `Decoded ${AT.fmtBytes(bytes.length)}, but it doesn't look like an image.`));
      AT.results(dout, [{ name: `decoded-image.${ext}`, blob }], { title: `Decoded ${mime} · ${AT.fmtBytes(bytes.length)}` });
    };
    ta.addEventListener('input', AT.debounce(decode, 300));
    dec.append(ta, dout);
    root.append(tabs, enc, dec);
  });

  // ================================================================ ROTATE / FLIP
  function rotateCanvas(img, o, s = 1) {
    const [nw, nh] = nat(img), w = Math.max(1, Math.round(nw * s)), hh = Math.max(1, Math.round(nh * s));
    const deg = o.angle === 'c' ? +o.deg : +o.angle, rad = deg * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const W = Math.max(1, Math.round(w * cos + hh * sin)), H = Math.max(1, Math.round(w * sin + hh * cos)), c = AT.canvas(W, H), x = c.getContext('2d');
    if (o.angle === 'c' && o.fill === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, W, H); }
    x.translate(W / 2, H / 2); x.rotate(rad); x.scale(o.fh ? -1 : 1, o.fv ? -1 : 1); x.imageSmoothingQuality = 'high';
    x.drawImage(s < 1 ? AT.scaleImage(img, w, hh) : img, -w / 2, -hh / 2, w, hh);
    return c;
  }
  batch('rotate-image', {
    action: 'Rotate images', icon: 'rotate-cw',
    fields: [
      { n: 'angle', t: 'seg', l: 'Rotate', v: '90', o: [['90', '90° ↻'], ['180', '180°'], ['270', '90° ↺'], ['0', 'None'], ['c', 'Custom']], w: 1 },
      { n: 'deg', t: 'range', l: 'Angle', v: 15, min: -180, max: 180, u: '°', show: v => v.angle === 'c' },
      { n: 'fill', t: 'seg', l: 'Corners', v: 'transparent', o: [['transparent', 'Transparent'], ['color', 'Color']], show: v => v.angle === 'c' },
      { n: 'bg', t: 'color', l: 'Corner color', v: '#ffffff', show: v => v.angle === 'c' && v.fill === 'color' },
      { n: 'fh', t: 'check', l: 'Flip horizontally (mirror)', v: false }, { n: 'fv', t: 'check', l: 'Flip vertically', v: false },
    ],
    preview: (img, o, s) => rotateCanvas(img, o, s),
    async each(it, o) {
      const img = await imgOf(it); let fmt = sameOut(it.file);
      if (o.angle === 'c' && o.fill === 'transparent' && fmt === 'jpg') fmt = 'png';
      return { name: `${base(it.file)}-rotated.${fmt}`, blob: await encode(rotateCanvas(img, o), fmt, 0.95) };
    },
  });

  // ================================================================ WATERMARK
  const POS9 = [['tl', '↖ Top left'], ['tc', '↑ Top center'], ['tr', '↗ Top right'], ['ml', '← Middle left'], ['c', '● Center'], ['mr', '→ Middle right'], ['bl', '↙ Bottom left'], ['bc', '↓ Bottom center'], ['br', '↘ Bottom right']];
  const FONTS = [['system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'Sans-serif'], ['Georgia, "Times New Roman", serif', 'Serif'], ['Impact, "Arial Black", sans-serif', 'Impact'], ['ui-monospace, Menlo, Consolas, monospace', 'Monospace'], ['"Brush Script MT", "Segoe Script", cursive', 'Script']];
  async function wmLogo(a) { const f = a.fields.ctrl('img').files?.[0]; if (!f) return null; if (a._logoF !== f) { a._logoF = f; a._logo = await AT.loadImage(f); } return a._logo; }
  function watermark(img, o, s, logo) {
    const [nw, nh] = nat(img), W = Math.max(1, Math.round(nw * s)), H = Math.max(1, Math.round(nh * s)), c = AT.scaleImage(img, W, H), x = c.getContext('2d');
    const tw = W * o.size / 100; let mk;
    if (o.kind === 'image') { if (!logo) return c; const [lw0, lh0] = nat(logo); mk = AT.scaleImage(logo, Math.max(1, tw), Math.max(1, tw * lh0 / lw0)); }
    else {
      const t = o.text || ' ', m = AT.canvas(4, 4).getContext('2d'), font = fs => `${o.bold ? 'bold ' : ''}${fs}px ${o.font}`; m.font = font(100);
      const fs = Math.max(4, 100 * tw / Math.max(1, m.measureText(t).width)); mk = AT.canvas(tw + fs * 0.4, fs * 1.45); const y = mk.getContext('2d');
      y.font = font(fs); y.textBaseline = 'middle'; y.fillStyle = o.color;
      if (o.shadow) { y.shadowColor = 'rgba(0,0,0,.55)'; y.shadowBlur = fs * 0.08; y.shadowOffsetX = y.shadowOffsetY = fs * 0.03; }
      y.fillText(t, fs * 0.2, mk.height / 2);
    }
    x.globalAlpha = o.opacity / 100;
    const rad = (+o.angle) * Math.PI / 180, mw = mk.width, mh = mk.height, bw = mw * Math.abs(Math.cos(rad)) + mh * Math.abs(Math.sin(rad)), bh = mw * Math.abs(Math.sin(rad)) + mh * Math.abs(Math.cos(rad));
    const put = (cx, cy) => { x.save(); x.translate(cx, cy); x.rotate(rad); x.drawImage(mk, -mw / 2, -mh / 2); x.restore(); };
    if (o.layout === 'tile') { const gx = bw * 1.5 + W * 0.02, gy = bh * 2 + H * 0.03; let row = 0; for (let yy = gy / 2; yy < H + gy; yy += gy, row++) for (let xx = row % 2 ? 0 : gx / 2; xx < W + gx; xx += gx) put(xx, yy); }
    else { const m = Math.min(W, H) * 0.03; put(o.pos[1] === 'l' ? m + bw / 2 : o.pos[1] === 'r' ? W - m - bw / 2 : W / 2, o.pos[0] === 't' ? m + bh / 2 : o.pos[0] === 'b' ? H - m - bh / 2 : H / 2); }
    return c;
  }
  batch('watermark-image', {
    action: 'Add watermark', icon: 'stamp',
    fields: [
      { n: 'kind', t: 'seg', l: 'Watermark', v: 'text', o: [['text', 'Text'], ['image', 'Logo image']] },
      { n: 'text', t: 'text', l: 'Text', v: '© Your Name', show: v => v.kind === 'text' },
      { n: 'img', t: 'file', l: 'Logo (PNG with transparency works best)', show: v => v.kind === 'image' },
      { n: 'font', t: 'select', l: 'Font', v: FONTS[0][0], o: FONTS, show: v => v.kind === 'text' },
      { n: 'color', t: 'color', l: 'Text color', v: '#ffffff', show: v => v.kind === 'text' },
      { n: 'layout', t: 'seg', l: 'Layout', v: 'single', o: [['single', 'Single'], ['tile', 'Tiled (repeat)']] },
      { n: 'pos', t: 'select', l: 'Position', v: 'br', o: POS9, show: v => v.layout === 'single' },
      { n: 'size', t: 'range', l: 'Size (width)', v: 28, min: 3, max: 90, u: '%' },
      { n: 'opacity', t: 'range', l: 'Opacity', v: 70, min: 5, max: 100, u: '%' },
      { n: 'angle', t: 'select', l: 'Rotation', v: '0', o: [['0', '0°'], ['-30', '−30°'], ['30', '30°'], ['-45', '−45°'], ['45', '45°'], ['90', '90°']] },
      { n: 'bold', t: 'check', l: 'Bold', v: true, show: v => v.kind === 'text' }, { n: 'shadow', t: 'check', l: 'Shadow (readable on any photo)', v: true, show: v => v.kind === 'text' },
    ],
    preview: async (img, o, s, a) => watermark(img, o, s, await wmLogo(a)),
    async each(it, o, a) {
      const logo = await wmLogo(a); if (o.kind === 'image' && !logo) throw new AT.UserError('Choose a logo image first.');
      const fmt = sameOut(it.file);
      return { name: `${base(it.file)}-watermarked.${fmt}`, blob: await encode(watermark(await imgOf(it), o, 1, logo), fmt, 0.92) };
    },
  });

  // ================================================================ PHOTO EDITOR
  const I3 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const mul = (A, B) => { const o = new Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c]; o[r * 4 + 3] = A[r * 4] * B[3] + A[r * 4 + 1] * B[7] + A[r * 4 + 2] * B[11] + A[r * 4 + 3]; } return o; };
  const satM = s => { const [lr, lg, lb] = [0.2126, 0.7152, 0.0722], t = 1 - s; return [lr * t + s, lg * t, lb * t, 0, lr * t, lg * t + s, lb * t, 0, lr * t, lg * t, lb * t + s, 0]; };
  const hueM = deg => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0]; };
  const SEPIA = [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0];
  const lerpM = (M, t) => M.map((v, i) => I3[i] + (v - I3[i]) * t);
  function buildM(v) {
    let M = I3;
    if (v.sepia) M = mul(lerpM(SEPIA, v.sepia / 100), M);
    if (v.inv) M = mul([-1, 0, 0, 255, 0, -1, 0, 255, 0, 0, -1, 255], M);
    if (v.sat) M = mul(satM(1 + v.sat / 100), M);
    if (v.hue) M = mul(hueM(v.hue), M);
    if (v.con) { const c = v.con > 0 ? 1 + v.con / 100 * 1.5 : 1 + v.con / 100; M = mul([c, 0, 0, 128 * (1 - c), 0, c, 0, 128 * (1 - c), 0, 0, c, 128 * (1 - c)], M); }
    if (v.bri) { const b = v.bri * 1.1; M = mul([1, 0, 0, b, 0, 1, 0, b, 0, 0, 1, b], M); }
    if (v.warm) { const w = v.warm / 100; M = mul([1, 0, 0, w * 28, 0, 1, 0, w * 6, 0, 0, 1, -w * 28], M); }
    if (v.fade) { const f = v.fade / 100, k = 1 - 0.28 * f, o = 255 * 0.14 * f; M = mul([k, 0, 0, o, 0, k, 0, o, 0, 0, k, o], M); }
    return M;
  }
  function adjust(c, v) {
    const x = c.getContext('2d'), W = c.width, H = c.height, d = x.getImageData(0, 0, W, H), p = d.data, M = buildM(v);
    if (M.some((m, i) => Math.abs(m - I3[i]) > 1e-6)) for (let i = 0; i < p.length; i += 4) { const r = p[i], g = p[i + 1], b = p[i + 2]; p[i] = M[0] * r + M[1] * g + M[2] * b + M[3]; p[i + 1] = M[4] * r + M[5] * g + M[6] * b + M[7]; p[i + 2] = M[8] * r + M[9] * g + M[10] * b + M[11]; }
    if (v.blur > 0) boxBlur(d, Math.max(1, Math.round(v.blur / 100 * Math.max(W, H) / 60)));
    if (v.sharp > 0) sharpen(d, v.sharp / 100 * 0.8);
    x.putImageData(d, 0, 0);
    if (v.vig > 0) { const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.8 * v.vig / 100})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    return c;
  }
  const PRESET_FX = { Original: {}, Grayscale: { sat: -100 }, Sepia: { sepia: 100 }, Vintage: { sepia: 45, con: -10, fade: 35, warm: 20, vig: 40 }, Warm: { warm: 45, sat: 10 }, Cool: { warm: -45, sat: 5 },
    Vivid: { sat: 45, con: 15 }, Fade: { fade: 60, con: -12, sat: -15 }, Noir: { sat: -100, con: 40, vig: 45 }, Dramatic: { con: 35, sat: -20, vig: 35 }, Invert: { inv: 1 } };
  AT.tool('photo-editor', root => AT.singleFile(root, { accept: IMG, label: 'a photo', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img), ps = Math.min(1, 1000 / Math.max(nw, nh)), small = AT.scaleImage(img, nw * ps, nh * ps);
    const view = AT.canvas(small.width, small.height); view.style.cssText = 'max-width:100%;height:auto;max-height:70vh;border-radius:8px';
    let fx = {};
    const SL = [['bri', 'Brightness', -100, 100], ['con', 'Contrast', -100, 100], ['sat', 'Saturation', -100, 100], ['warm', 'Warmth', -100, 100], ['hue', 'Hue', -180, 180], ['fade', 'Fade', 0, 100], ['vig', 'Vignette', 0, 100], ['sharp', 'Sharpen', 0, 100], ['blur', 'Blur', 0, 100]];
    const f = AT.fields(SL.map(([n, l, mn, mx]) => ({ n, t: 'range', l, v: 0, min: mn, max: mx })), () => draw());
    const vals = () => ({ ...f.get(), sepia: fx.sepia || 0, inv: fx.inv || 0 });
    const draw = () => { const c = view.getContext('2d'); c.clearRect(0, 0, view.width, view.height); c.drawImage(small, 0, 0); adjust(view, vals()); };
    const chips = h('div', { class: 'chips', style: { margin: '0 0 12px' } });
    for (const [name, p] of Object.entries(PRESET_FX)) chips.append(h('button', { type: 'button', class: 'chip' + (name === 'Original' ? ' on' : ''), onclick: e => { $$('.chip', chips).forEach(c => c.classList.toggle('on', c === e.currentTarget)); fx = p; for (const [n] of SL) f.set(n, p[n] || 0); $$('input[type=range]', f.el).forEach(r => r.dispatchEvent(new Event('input'))); draw(); } }, name));
    const out = AT.fields([{ n: 'fmt', t: 'select', l: 'Save as', v: sameOut(file) === 'png' ? 'png' : 'jpg', o: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] }, { n: 'q', t: 'range', l: 'Quality', v: 92, min: 50, max: 100, u: '%', show: v => v.fmt !== 'png' }]);
    const cmp = btn('Hold to compare', 'eye', null, 'btn btn-s');
    const showOrig = on => { if (on) view.getContext('2d').drawImage(small, 0, 0); else draw(); };
    cmp.addEventListener('pointerdown', () => showOrig(true)); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) cmp.addEventListener(ev, () => showOrig(false));
    const work = h('div');
    area.append(h('div', { class: 'two' }, h('div', null, h('div', { class: 'qrprev', style: { padding: '8px' } }, view), h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '8px' } }, cmp)),
      h('div', null, h('p', { class: 'lbl', style: { margin: '0 0 6px' } }, 'One-click filters'), chips, f.el)), out.el,
    h('div', { class: 'actbar stick' }, btn('Save photo', 'download', async () => {
      work.replaceChildren(); const prog = AT.progress(work); prog.set(0.3, 'Applying edits at full resolution…'); await AT.tick();
      try { const s = Math.min(1, Math.sqrt(24e6 / (nw * nh))), c = AT.scaleImage(img, nw * s, nh * s); adjust(c, vals()); const o = out.get(); prog.done();
        AT.results(work, [{ name: `${base(file)}-edited.${o.fmt}`, blob: await encode(c, o.fmt, o.q / 100), preview: true }]); }
      catch (e) { prog.done(); AT.showError(work, e); }
    }, 'btn btn-p btn-lg'), btn('Reset', 'rotate-ccw', () => chips.firstChild.click(), 'btn btn-lg')), work);
    draw();
  } }));

  // ================================================================ BLUR / PIXELATE
  function censor(c, boxes, mode, str) {
    const x = c.getContext('2d'), W = c.width, H = c.height, L = Math.max(W, H);
    for (const b of boxes) {
      const bx = Math.round(b.x * W), by = Math.round(b.y * H), bw = Math.max(1, Math.round(b.w * W)), bh = Math.max(1, Math.round(b.h * H));
      if (mode === 'solid') { x.fillStyle = '#000'; x.fillRect(bx, by, bw, bh); continue; }
      if (mode === 'pixel') {
        const bs = Math.max(3, Math.round(L * str / 2000)), sw = Math.max(1, Math.ceil(bw / bs)), sh = Math.max(1, Math.ceil(bh / bs)), t = AT.canvas(sw, sh), tx = t.getContext('2d');
        tx.imageSmoothingQuality = 'high'; tx.drawImage(c, bx, by, bw, bh, 0, 0, sw, sh);
        x.save(); x.beginPath(); x.rect(bx, by, bw, bh); x.clip(); x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, sw, sh, bx, by, sw * bs, sh * bs); x.restore(); continue;
      }
      const r = Math.max(2, Math.round(L * str / 1500)), pad = r * 2, sx = Math.max(0, bx - pad), sy = Math.max(0, by - pad), ex = Math.min(W, bx + bw + pad), ey = Math.min(H, by + bh + pad);
      const d = boxBlur(x.getImageData(sx, sy, ex - sx, ey - sy), r), t = AT.canvas(d.width, d.height); t.getContext('2d').putImageData(d, 0, 0);
      x.drawImage(t, bx - sx, by - sy, bw, bh, bx, by, bw, bh);
    }
  }
  AT.tool('blur-image', root => AT.singleFile(root, { accept: IMG, label: 'an image', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img), ps = Math.min(1, 1200 / Math.max(nw, nh)), small = AT.scaleImage(img, nw * ps, nh * ps);
    const view = AT.canvas(small.width, small.height); view.style.cssText = 'max-width:100%;height:auto;max-height:70vh;display:block';
    const ov = h('div', { class: 'ov', style: { cursor: 'crosshair', touchAction: 'none' } }), wrap = h('div', { class: 'pagewrap' }, view, ov);
    let boxes = [];
    const f = AT.fields([{ n: 'mode', t: 'seg', l: 'Effect', v: 'blur', o: [['blur', 'Blur'], ['pixel', 'Pixelate'], ['solid', 'Black box']] }, { n: 'str', t: 'range', l: 'Strength', v: 50, min: 5, max: 100, show: v => v.mode !== 'solid' }], () => render());
    const render = () => { const x = view.getContext('2d'); x.drawImage(small, 0, 0); const o = f.get(); censor(view, boxes, o.mode, o.str); paintBoxes(); };
    const paintBoxes = () => { ov.replaceChildren(...boxes.map(b => { const el = h('div', { class: 'obj', style: { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%', borderColor: 'rgba(255,255,255,.8)' } }, h('button', { class: 'x', type: 'button', 'aria-label': 'Remove area', style: { display: 'block' }, onclick: e => { e.stopPropagation(); boxes = boxes.filter(q => q !== b); render(); } }, '×')); moveBox(el, b); return el; })); };
    const moveBox = (el, b) => el.addEventListener('pointerdown', e => { if (e.target.closest('.x')) return; e.stopPropagation(); e.preventDefault(); el.setPointerCapture(e.pointerId); const r = ov.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, ox = b.x, oy = b.y;
      const mv = ev => { b.x = clamp(ox + (ev.clientX - sx) / r.width, 0, 1 - b.w); b.y = clamp(oy + (ev.clientY - sy) / r.height, 0, 1 - b.h); el.style.left = b.x * 100 + '%'; el.style.top = b.y * 100 + '%'; };
      const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); render(); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); });
    ov.addEventListener('pointerdown', e => {
      if (e.target !== ov) return; e.preventDefault(); ov.setPointerCapture(e.pointerId);
      const r = ov.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, b = { x: fx, y: fy, w: 0, h: 0 }; boxes.push(b);
      const ghost = h('div', { class: 'obj act', style: { left: fx * 100 + '%', top: fy * 100 + '%' } }); ov.append(ghost);
      const mv = ev => { const cx = clamp((ev.clientX - r.left) / r.width, 0, 1), cy = clamp((ev.clientY - r.top) / r.height, 0, 1); b.x = Math.min(fx, cx); b.y = Math.min(fy, cy); b.w = Math.abs(cx - fx); b.h = Math.abs(cy - fy); Object.assign(ghost.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }); };
      const up = () => { ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); if (b.w < 0.01 || b.h < 0.01) boxes.pop(); render(); };
      ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up);
    });
    const work = h('div');
    area.append(h('p', { class: 'note', html: ic('info') + ' Drag over faces, names, plates or numbers to hide them. Drag a box to move it.' }), h('div', { class: 'stage' }, wrap),
      h('div', { class: 'row', style: { justifyContent: 'center', margin: '6px 0 10px' } }, btn('Whole image', 'maximize', () => { boxes = [{ x: 0, y: 0, w: 1, h: 1 }]; render(); }, 'btn btn-s'), btn('Clear all', 'x', () => { boxes = []; render(); }, 'btn btn-s')), f.el,
      h('div', { class: 'actbar stick' }, btn('Download image', 'download', async () => {
        work.replaceChildren(); if (!boxes.length) return AT.showError(work, new AT.UserError('Draw at least one area to blur first.'));
        try { const c = AT.scaleImage(img, nw, nh), o = f.get(); censor(c, boxes, o.mode, o.str); const fmt = sameOut(file); AT.results(work, [{ name: `${base(file)}-blurred.${fmt}`, blob: await encode(c, fmt, 0.92), preview: true }]); }
        catch (e) { AT.showError(work, e); }
      }, 'btn btn-p btn-lg')), work);
    render();
  } }));

  // ================================================================ REMOVE BACKGROUND COLOR
  function removeBg(src, o, seeds) {
    const W = src.width, H = src.height, c = AT.canvas(W, H), x = c.getContext('2d'); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, W, H), p = d.data, [tr, tg, tb] = o.target, thr = o.tol * 2.2 + 1, soft = o.soft ? Math.max(10, thr * 0.6) : 0.0001, N = W * H, a = new Float32Array(N).fill(1);
    const dist = j => { const i = j * 4; return Math.sqrt(((p[i] - tr) ** 2 + (p[i + 1] - tg) ** 2 + (p[i + 2] - tb) ** 2) / 3); };
    if (o.mode === 'all') for (let j = 0; j < N; j++) { const dd = dist(j); a[j] = dd <= thr ? 0 : dd < thr + soft ? (dd - thr) / soft : 1; }
    else {
      const seen = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
      const visit = j => { if (seen[j]) return; seen[j] = 1; const dd = dist(j); if (dd <= thr) { a[j] = 0; st[sp++] = j; } else if (dd < thr + soft) a[j] = (dd - thr) / soft; };
      for (let xx = 0; xx < W; xx++) { visit(xx); visit((H - 1) * W + xx); } for (let yy = 0; yy < H; yy++) { visit(yy * W); visit(yy * W + W - 1); }
      for (const s of seeds) { const j = clamp(Math.round(s[1] * (H - 1)), 0, H - 1) * W + clamp(Math.round(s[0] * (W - 1)), 0, W - 1); seen[j] = 0; visit(j); }
      while (sp) { const j = st[--sp], xx = j % W; if (xx > 0) visit(j - 1); if (xx < W - 1) visit(j + 1); if (j >= W) visit(j - W); if (j < N - W) visit(j + W); }
    }
    for (let j = 0; j < N; j++) if (a[j] < 1) p[j * 4 + 3] *= a[j];
    x.putImageData(d, 0, 0);
    if (o.bgm === 'color') { const f = flatten(c, o.bgc); return f; }
    return c;
  }
  function borderColor(c) {
    const x = c.getContext('2d'), W = c.width, H = c.height, d = x.getImageData(0, 0, W, H).data, m = new Map();
    const add = (xx, yy) => { const i = (yy * W + xx) * 4, k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4); const e = m.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; m.set(k, e); };
    for (let xx = 0; xx < W; xx++) { add(xx, 0); add(xx, H - 1); } for (let yy = 0; yy < H; yy++) { add(0, yy); add(W - 1, yy); }
    const best = [...m.values()].sort((a, b) => b[0] - a[0])[0]; return [best[1], best[2], best[3]].map(v => Math.round(v / best[0]));
  }
  AT.tool('remove-background-color', root => AT.singleFile(root, { accept: IMG, label: 'an image', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img), ps = Math.min(1, 900 / Math.max(nw, nh)), small = AT.scaleImage(img, nw * ps, nh * ps);
    let target = borderColor(small), seeds = [];
    const view = AT.canvas(small.width, small.height); view.style.cssText = `max-width:100%;height:auto;max-height:65vh;cursor:crosshair;background:${CHECKER};display:block`;
    const sw = h('i', { style: { display: 'inline-block', width: '22px', height: '22px', borderRadius: '6px', border: '1px solid var(--line2)', verticalAlign: 'middle' } }), swTxt = h('code');
    const f = AT.fields([
      { n: 'mode', t: 'seg', l: 'Remove', v: 'flood', o: [['flood', 'Background only (connected)'], ['all', 'This color everywhere']], w: 1 },
      { n: 'tol', t: 'range', l: 'Tolerance', v: 18, min: 0, max: 100 },
      { n: 'soft', t: 'check', l: 'Smooth edges', v: true },
      { n: 'bgm', t: 'seg', l: 'New background', v: 'transparent', o: [['transparent', 'Transparent'], ['color', 'Color']] },
      { n: 'bgc', t: 'color', l: 'Background color', v: '#ffffff', show: v => v.bgm === 'color' },
    ], () => render());
    const opts = () => ({ ...f.get(), target });
    const render = AT.debounce(() => { const r = removeBg(small, opts(), seeds), x = view.getContext('2d'); x.clearRect(0, 0, view.width, view.height); x.drawImage(r, 0, 0); sw.style.background = hex(target); swTxt.textContent = ' ' + hex(target); }, 60);
    view.addEventListener('click', e => {
      const r = view.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, sx = clamp(Math.floor(fx * small.width), 0, small.width - 1), sy = clamp(Math.floor(fy * small.height), 0, small.height - 1);
      const d = small.getContext('2d').getImageData(sx, sy, 1, 1).data; target = [d[0], d[1], d[2]]; seeds.push([fx, fy]); render();
    });
    const work = h('div');
    area.append(h('p', { class: 'note', html: ic('pipette') + ' Click the background color you want to remove (we picked the most common edge color for you). Click more spots to remove enclosed areas.' }),
      h('div', { class: 'qrprev', style: { padding: '8px', background: CHECKER } }, view), h('p', null, 'Color being removed: ', sw, swTxt, ' ', btn('Reset clicks', 'rotate-ccw', () => { seeds = []; target = borderColor(small); render(); }, 'btn btn-s')), f.el,
      h('div', { class: 'actbar stick' }, btn('Download PNG', 'download', async () => {
        work.replaceChildren(); const prog = AT.progress(work); prog.set(0.4, 'Processing full resolution…'); await AT.tick();
        try { const s = Math.min(1, Math.sqrt(30e6 / (nw * nh))), full = AT.scaleImage(img, nw * s, nh * s), r = removeBg(full, opts(), seeds), o = f.get(); prog.done();
          const fmt = o.bgm === 'color' ? (sameOut(file) === 'png' ? 'png' : 'jpg') : 'png';
          AT.results(work, [{ name: `${base(file)}-${o.bgm === 'color' ? 'new-bg' : 'transparent'}.${fmt}`, blob: await encode(r, fmt, 0.95, { bg: o.bgc }), preview: true }]); }
        catch (e) { prog.done(); AT.showError(work, e); }
      }, 'btn btn-p btn-lg')), work);
    render();
  } }));

  // ================================================================ COMBINE
  batch('combine-images', {
    action: 'Combine images', icon: 'layout-grid', sortable: true, min: 2,
    fields: [
      { n: 'layout', t: 'seg', l: 'Layout', v: 'h', o: [['h', 'Side by side'], ['v', 'Stacked'], ['grid', 'Grid']] },
      { n: 'cols', t: 'number', l: 'Columns', v: 2, min: 1, max: 20, show: v => v.layout === 'grid' },
      { n: 'match', t: 'check', l: 'Make images the same size', v: true, show: v => v.layout !== 'grid' },
      { n: 'gap', t: 'number', l: 'Spacing (px)', v: 10, min: 0, max: 400 },
      { n: 'bg', t: 'color', l: 'Background', v: '#ffffff' },
      { n: 'fmt', t: 'seg', l: 'Format', v: 'jpg', o: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']] },
      { n: 'trans', t: 'check', l: 'Transparent background', v: false, show: v => v.fmt !== 'jpg' },
    ],
    async all(items, o, prog) {
      const imgs = []; for (const [k, it] of items.entries()) { prog.set(k / items.length * 0.5, 'Loading images…'); imgs.push(await imgOf(it)); }
      const dims = imgs.map(nat), gap = Math.max(0, +o.gap || 0), place = []; let W, H;
      if (o.layout === 'grid') {
        const cols = clamp(Math.round(+o.cols || 2), 1, 20), rows = Math.ceil(imgs.length / cols), cw = Math.min(1600, Math.max(...dims.map(d => d[0])));
        const ars = dims.map(d => d[1] / d[0]).sort((a, b) => a - b), ch = Math.round(cw * ars[Math.floor(ars.length / 2)]);
        W = cols * cw + (cols + 1) * gap; H = rows * ch + (rows + 1) * gap;
        imgs.forEach((im, i) => { const [w, hh] = dims[i], s = Math.min(cw / w, ch / hh), dw = w * s, dh = hh * s, c = i % cols, r = Math.floor(i / cols); place.push([im, gap + c * (cw + gap) + (cw - dw) / 2, gap + r * (ch + gap) + (ch - dh) / 2, dw, dh]); });
      } else {
        const hor = o.layout === 'h', target = Math.min(3000, Math.max(...dims.map(d => hor ? d[1] : d[0])));
        const sizes = dims.map(([w, hh]) => o.match ? (hor ? [w * target / hh, target] : [target, hh * target / w]) : [w, hh]);
        const cross = Math.max(...sizes.map(s => hor ? s[1] : s[0])); let pos = gap;
        sizes.forEach(([w, hh], i) => { place.push(hor ? [imgs[i], pos, gap + (cross - hh) / 2, w, hh] : [imgs[i], gap + (cross - w) / 2, pos, w, hh]); pos += (hor ? w : hh) + gap; });
        W = hor ? pos : cross + 2 * gap; H = hor ? cross + 2 * gap : pos;
      }
      let s = 1; if (W * H > 40e6) s = Math.sqrt(40e6 / (W * H)); s = Math.min(s, 16000 / W, 16000 / H);
      const c = AT.canvas(W * s, H * s), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      if (!(o.trans && o.fmt !== 'jpg')) { x.fillStyle = o.bg; x.fillRect(0, 0, c.width, c.height); }
      prog.set(0.75, 'Combining…'); await AT.tick();
      for (const [im, px, py, w, hh] of place) x.drawImage(im, px * s, py * s, w * s, hh * s);
      return { name: `combined-${imgs.length}-images.${o.fmt}`, blob: await encode(c, o.fmt, 0.92, { bg: o.bg }), preview: true };
    },
  });

  // ================================================================ MEME
  AT.tool('meme-generator', root => AT.singleFile(root, { accept: IMG, label: 'an image', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img), s = Math.min(1, 1600 / Math.max(nw, nh)), W = Math.round(nw * s), H = Math.round(nh * s);
    const view = AT.canvas(W, H); view.style.cssText = 'max-width:100%;height:auto;max-height:70vh';
    const f = AT.fields([
      { n: 'top', t: 'textarea', l: 'Top text', v: 'WHEN THE TOOL', rows: 2, w: 1 }, { n: 'bot', t: 'textarea', l: 'Bottom text', v: 'IS ACTUALLY FREE', rows: 2, w: 1 },
      { n: 'size', t: 'range', l: 'Font size', v: 9, min: 3, max: 20, u: '%' }, { n: 'font', t: 'select', l: 'Font', v: 'Impact, "Anton", "Arial Black", sans-serif', o: [['Impact, "Anton", "Arial Black", sans-serif', 'Impact (classic)'], ['"Arial Black", Arial, sans-serif', 'Arial Black'], ['"Comic Sans MS", "Comic Neue", cursive', 'Comic'], ['Georgia, serif', 'Serif']] },
      { n: 'color', t: 'color', l: 'Text color', v: '#ffffff' }, { n: 'stroke', t: 'color', l: 'Outline color', v: '#000000' }, { n: 'caps', t: 'check', l: 'ALL CAPS', v: true },
    ], () => draw());
    const draw = () => {
      const o = f.get(), x = view.getContext('2d'); x.drawImage(img, 0, 0, W, H);
      const fs = Math.max(10, W * o.size / 100); x.font = `${fs}px ${o.font}`; x.textAlign = 'center'; x.lineJoin = 'round'; x.fillStyle = o.color; x.strokeStyle = o.stroke; x.lineWidth = Math.max(2, fs / 7);
      const wrap = t => t.split('\n').flatMap(par => { const words = par.split(/\s+/).filter(Boolean), lines = []; let cur = ''; for (const w of words) { const test = cur ? cur + ' ' + w : w; if (x.measureText(test).width > W * 0.94 && cur) { lines.push(cur); cur = w; } else cur = test; } if (cur) lines.push(cur); return lines; });
      const lh = fs * 1.08, m = H * 0.03;
      const put = (t, top) => { const lines = wrap(o.caps ? t.toUpperCase() : t); x.textBaseline = top ? 'top' : 'bottom'; lines.forEach((l, i) => { const y = top ? m + i * lh : H - m - (lines.length - 1 - i) * lh; x.strokeText(l, W / 2, y); x.fillText(l, W / 2, y); }); };
      put(o.top, true); put(o.bot, false);
    };
    const work = h('div');
    area.append(h('div', { class: 'two' }, h('div', { class: 'qrprev', style: { padding: '8px' } }, view), f.el),
      h('div', { class: 'actbar stick' }, btn('Download meme', 'download', async () => { work.replaceChildren(); try { draw(); AT.results(work, [{ name: `meme-${base(file)}.jpg`, blob: await encode(view, 'jpg', 0.92), preview: true }]); } catch (e) { AT.showError(work, e); } }, 'btn btn-p btn-lg')), work);
    if (document.fonts?.ready) document.fonts.ready.then(draw); draw();
  } }));

  // ================================================================ OCR
  let ocrTexts = [];
  batch('image-to-text', {
    action: 'Extract text', icon: 'scan-text',
    fields: [{ n: 'lang', t: 'select', l: 'Language of the text', v: 'eng', o: AT.OCR_LANGS }, { n: 'join', t: 'check', l: 'Combine into one text file', v: true }],
    note: `${ic('info')} English works offline. Other languages download their data (2–15 MB) once. Tip: paste a screenshot with Ctrl+V.`,
    async all(items, o, prog) {
      let k = 0; prog.set(0.02, 'Starting the OCR engine…');
      const w = await AT.ocrWorker(o.lang, m => { if (m.status === 'recognizing text') prog.set((k + m.progress) / items.length, `Reading text${items.length > 1 ? ` — image ${k + 1} of ${items.length}` : ''}… ${Math.round(m.progress * 100)}%`); else if (m.status) prog.set(null, m.status[0].toUpperCase() + m.status.slice(1) + '…'); });
      ocrTexts = [];
      try {
        for (; k < items.length; k++) {
          const img = await imgOf(items[k]), [iw, ih] = nat(img), s = iw < 1200 ? Math.min(3, 1800 / iw) : Math.min(1, 4200 / Math.max(iw, ih));
          const { data } = await w.recognize(AT.scaleImage(img, iw * s, ih * s));
          ocrTexts.push({ name: items[k].file.name, text: (data.text || '').trim(), conf: data.confidence });
        }
      } finally { await w.terminate().catch(() => {}); }
      if (!ocrTexts.some(t => t.text)) throw new AT.UserError('No text was found. Try a sharper image, or choose the correct language.');
      return o.join || ocrTexts.length === 1
        ? [{ name: ocrTexts.length === 1 ? base(items[0].file) + '.txt' : 'extracted-text.txt', blob: new Blob([ocrTexts.map(t => (ocrTexts.length > 1 ? `===== ${t.name} =====\n` : '') + t.text).join('\n\n')], { type: 'text/plain' }) }]
        : ocrTexts.map(t => ({ name: AT.baseName(t.name) + '.txt', blob: new Blob([t.text], { type: 'text/plain' }), note: `${Math.round(t.conf)}% confidence` }));
    },
    extra: () => {
      const all = ocrTexts.map(t => (ocrTexts.length > 1 ? `===== ${t.name} =====\n` : '') + t.text).join('\n\n'), ta = h('textarea', { class: 'inp', rows: 12, style: { marginTop: '14px', textAlign: 'left' } }); ta.value = all;
      const low = ocrTexts.some(t => t.conf < 60);
      return h('div', null, ta, h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '8px' } }, btn('Copy text', 'copy', () => AT.copy(ta.value), 'btn btn-p')), low ? h('p', { class: 'note' }, 'Some text was hard to read. A sharper, well-lit image usually gives better results.') : null);
    },
  });

  // ================================================================ QR CODE GENERATOR
  AT.tool('qr-code-generator', async root => {
    root.replaceChildren(h('div', { class: 'skel' }, h('span', { class: 'spin' }), 'Loading…'));
    try { await AT.load('qrcode'); } catch (e) { root.replaceChildren(); return AT.showError(root, e); }
    window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
    root.replaceChildren();
    const TYPES = [['url', 'link', 'Link'], ['text', 'type', 'Text'], ['wifi', 'wifi', 'WiFi'], ['email', 'mail', 'Email'], ['phone', 'phone', 'Phone'], ['sms', 'message-square', 'SMS'], ['vcard', 'contact', 'Contact'], ['geo', 'map-pin', 'Location']];
    const SPECS = {
      url: [{ n: 'url', t: 'url', l: 'Website URL', v: 'https://alienweb.in', w: 1 }],
      text: [{ n: 'text', t: 'textarea', l: 'Text', v: '', w: 1, rows: 4, ph: 'Any text, up to ~2,000 characters' }],
      wifi: [{ n: 'ssid', t: 'text', l: 'Network name (SSID)' }, { n: 'pw', t: 'text', l: 'Password', show: v => v.enc !== 'nopass' }, { n: 'enc', t: 'select', l: 'Security', v: 'WPA', o: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'None (open network)']] }, { n: 'hidden', t: 'check', l: 'Hidden network', v: false }],
      email: [{ n: 'to', t: 'email', l: 'Email address' }, { n: 'sub', t: 'text', l: 'Subject' }, { n: 'body', t: 'textarea', l: 'Message', w: 1, rows: 3 }],
      phone: [{ n: 'tel', t: 'tel', l: 'Phone number (with country code)', ph: '+1 555 123 4567' }],
      sms: [{ n: 'tel', t: 'tel', l: 'Phone number', ph: '+1 555 123 4567' }, { n: 'msg', t: 'textarea', l: 'Message', w: 1, rows: 3 }],
      vcard: [{ n: 'fn', t: 'text', l: 'First name' }, { n: 'ln', t: 'text', l: 'Last name' }, { n: 'org', t: 'text', l: 'Company' }, { n: 'title', t: 'text', l: 'Job title' }, { n: 'tel', t: 'tel', l: 'Phone' }, { n: 'email', t: 'email', l: 'Email' }, { n: 'url', t: 'url', l: 'Website' }, { n: 'adr', t: 'text', l: 'Address', w: 1 }],
      geo: [{ n: 'lat', t: 'number', l: 'Latitude', v: '', step: 'any', ph: '48.8584' }, { n: 'lon', t: 'number', l: 'Longitude', v: '', step: 'any', ph: '2.2945' }],
    };
    let type = 'url', logo = null, logoData = '';
    const upd = AT.debounce(() => render(), 120);
    const forms = {}; for (const k in SPECS) { forms[k] = AT.fields(SPECS[k], upd); forms[k].el.hidden = k !== type; }
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    for (const [k, i, l] of TYPES) tabs.append(h('button', { type: 'button', class: k === type ? 'on' : '', role: 'tab', html: ic(i) + ' ' + l, onclick: e => { type = k; $$('button', tabs).forEach(b => b.classList.toggle('on', b === e.currentTarget)); for (const f in forms) forms[f].el.hidden = f !== k; render(); } }));
    const style = AT.fields([
      { n: 'fg', t: 'color', l: 'Color', v: '#000000' }, { n: 'bg', t: 'color', l: 'Background', v: '#ffffff' },
      { n: 'style', t: 'seg', l: 'Style', v: 'square', o: [['square', 'Square'], ['rounded', 'Rounded'], ['dots', 'Dots']] },
      { n: 'ecc', t: 'seg', l: 'Error correction', v: 'M', o: [['L', 'L'], ['M', 'M'], ['Q', 'Q'], ['H', 'H']], hint: 'Higher = survives damage, denser code' },
      { n: 'size', t: 'select', l: 'Download size', v: '1024', o: [['256', '256 px'], ['512', '512 px'], ['1024', '1024 px'], ['2048', '2048 px'], ['4096', '4096 px (print)']] },
      { n: 'margin', t: 'range', l: 'Quiet zone', v: 2, min: 0, max: 8 }, { n: 'trans', t: 'check', l: 'Transparent background', v: false },
      { n: 'logo', t: 'file', l: 'Logo in the center (optional)' }, { n: 'lsize', t: 'range', l: 'Logo size', v: 22, min: 10, max: 30, u: '%' },
    ], upd);
    style.ctrl('logo').accept = 'image/*';
    style.ctrl('logo').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) { logo = null; logoData = ''; return render(); } logo = await AT.loadImage(f); const c = AT.scaleImage(logo, Math.min(512, logo.naturalWidth), Math.min(512, logo.naturalWidth) * logo.naturalHeight / logo.naturalWidth); logoData = c.toDataURL('image/png'); render(); });
    const prev = h('div', { class: 'qrprev' }), info = h('p', { class: 'muted', style: { textAlign: 'center', margin: '8px 0 0', fontSize: '13px' } });
    const dl = h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '12px' } }, btn('PNG', 'download', () => save('png'), 'btn btn-ok btn-lg'), btn('SVG', 'download', () => save('svg'), 'btn btn-lg'), btn('JPG', 'download', () => save('jpg'), 'btn btn-lg'), btn('Copy', 'copy', copyImg, 'btn btn-lg'));
    root.append(tabs, h('div', { class: 'two' }, h('div', null, ...Object.values(forms).map(f => f.el), h('p', { class: 'lbl', style: { margin: '16px 0 6px' } }, 'Design'), style.el), h('div', null, prev, info, dl)));

    const esc = s => String(s || '').replace(/([\\;,:"])/g, '\\$1');
    const data = () => {
      const v = forms[type].get();
      if (type === 'url') { let u = (v.url || '').trim(); if (!u || u === 'https://') return ''; if (!/^[a-z][\w+.-]*:/i.test(u)) u = 'https://' + u; return u; }
      if (type === 'text') return v.text;
      if (type === 'wifi') return v.ssid ? `WIFI:T:${v.enc};S:${esc(v.ssid)};${v.enc !== 'nopass' ? `P:${esc(v.pw)};` : ''}${v.hidden ? 'H:true;' : ''};` : '';
      if (type === 'email') { if (!v.to) return ''; const q = [v.sub && 'subject=' + encodeURIComponent(v.sub), v.body && 'body=' + encodeURIComponent(v.body)].filter(Boolean).join('&'); return `mailto:${v.to.trim()}${q ? '?' + q : ''}`; }
      if (type === 'phone') return v.tel ? 'tel:' + v.tel.replace(/[^\d+]/g, '') : '';
      if (type === 'sms') return v.tel ? `SMSTO:${v.tel.replace(/[^\d+]/g, '')}:${v.msg || ''}` : '';
      if (type === 'vcard') { if (!(v.fn || v.ln || v.org)) return ''; const e = s => String(s || '').replace(/([\\;,])/g, '\\$1'); return ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(v.ln)};${e(v.fn)};;;`, `FN:${e([v.fn, v.ln].filter(Boolean).join(' ') || v.org)}`, v.org && `ORG:${e(v.org)}`, v.title && `TITLE:${e(v.title)}`, v.tel && `TEL;TYPE=CELL:${v.tel}`, v.email && `EMAIL:${v.email}`, v.url && `URL:${v.url}`, v.adr && `ADR;TYPE=WORK:;;${e(v.adr)};;;;`, 'END:VCARD'].filter(Boolean).join('\r\n'); }
      if (type === 'geo') return v.lat !== '' && v.lon !== '' ? `geo:${v.lat},${v.lon}` : '';
      return '';
    };
    let cur = null;
    function build() {
      const d = data(); if (!d) return null;
      const o = style.get(), q = window.qrcode(0, logo ? 'H' : o.ecc); q.addData(d, 'Byte'); q.make();
      return { q, n: q.getModuleCount(), o, d };
    }
    const finder = (n, r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    function draw(Q, size) {
      const { q, n, o } = Q, m = +o.margin, total = n + m * 2, cell = size / total, c = AT.canvas(size, size), x = c.getContext('2d');
      if (!o.trans) { x.fillStyle = o.bg; x.fillRect(0, 0, size, size); }
      x.fillStyle = o.fg;
      for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) {
        if (!q.isDark(r, cc)) continue;
        const X = (cc + m) * cell, Y = (r + m) * cell;
        if (o.style === 'square' || finder(n, r, cc)) { const x0 = Math.floor(X), y0 = Math.floor(Y); x.fillRect(x0, y0, Math.ceil(X + cell) - x0, Math.ceil(Y + cell) - y0); }
        else if (o.style === 'dots') { x.beginPath(); x.arc(X + cell / 2, Y + cell / 2, cell * 0.46, 0, Math.PI * 2); x.fill(); }
        else { rr(x, X + cell * 0.04, Y + cell * 0.04, cell * 0.92, cell * 0.92, cell * 0.32); x.fill(); }
      }
      if (logo) { const ls = size * o.lsize / 100, [lw, lh] = nat(logo), k = Math.min(ls / lw, ls / lh), dw = lw * k, dh = lh * k, pad = ls * 0.1; x.fillStyle = o.trans ? '#ffffff' : o.bg; rr(x, (size - dw) / 2 - pad, (size - dh) / 2 - pad, dw + pad * 2, dh + pad * 2, pad); x.fill(); x.drawImage(logo, (size - dw) / 2, (size - dh) / 2, dw, dh); }
      return c;
    }
    function svg(Q) {
      const { q, n, o } = Q, m = +o.margin, total = n + m * 2; let sq = '', dots = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (!q.isDark(r, c)) continue;
        if (o.style === 'square' || finder(n, r, c)) { let e = c; while (e + 1 < n && q.isDark(r, e + 1) && (o.style === 'square' || finder(n, r, e + 1))) e++; sq += `M${c + m} ${r + m}h${e - c + 1}v1h-${e - c + 1}z`; c = e; }
        else if (o.style === 'dots') dots += `<circle cx="${c + m + 0.5}" cy="${r + m + 0.5}" r="0.46"/>`;
        else dots += `<rect x="${c + m + 0.04}" y="${r + m + 0.04}" width="0.92" height="0.92" rx="0.32"/>`;
      }
      let lg = '';
      if (logo) { const ls = total * o.lsize / 100, [lw, lh] = nat(logo), k = Math.min(ls / lw, ls / lh), dw = lw * k, dh = lh * k, pad = ls * 0.1; lg = `<rect x="${(total - dw) / 2 - pad}" y="${(total - dh) / 2 - pad}" width="${dw + pad * 2}" height="${dh + pad * 2}" rx="${pad}" fill="${o.trans ? '#ffffff' : o.bg}"/><image href="${logoData}" x="${(total - dw) / 2}" y="${(total - dh) / 2}" width="${dw}" height="${dh}"/>`; }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${o.size}" height="${o.size}">${o.trans ? '' : `<rect width="${total}" height="${total}" fill="${o.bg}"/>`}<g fill="${o.fg}"><path d="${sq}" shape-rendering="crispEdges"/>${dots}</g>${lg}</svg>`;
    }
    function render() {
      try {
        cur = build();
        if (!cur) { prev.replaceChildren(h('p', { class: 'muted' }, 'Fill in the details to create your QR code.')); info.textContent = ''; dl.hidden = true; return; }
        const c = draw(cur, 600); c.style.width = 'min(100%, 300px)'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code preview');
        prev.replaceChildren(c); dl.hidden = false;
        const lowContrast = (() => { const l = s => { const [r, g, b] = hex2rgb(s); return 0.299 * r + 0.587 * g + 0.114 * b; }; return l(cur.o.bg) - l(cur.o.fg) < 100; })();
        info.textContent = `Version ${(cur.n - 17) / 4} · ${cur.n}×${cur.n} modules · ${new TextEncoder().encode(cur.d).length} bytes${lowContrast ? ' · ⚠ Use a dark color on a light background so every phone can scan it' : ''}`;
      } catch (e) { cur = null; dl.hidden = true; prev.replaceChildren(h('div', { class: 'err' }, /overflow/i.test(e.message || e) ? 'Too much data for one QR code. Shorten the text or use lower error correction.' : 'Could not create the QR code: ' + (e.message || e))); info.textContent = ''; }
    }
    async function save(fmt) {
      if (!cur) return; const s = +cur.o.size, nm = 'qr-code-' + type;
      if (fmt === 'svg') return AT.download(new Blob([svg(cur)], { type: MIME.svg }), nm + '.svg');
      AT.download(await encode(draw(cur, s), fmt, 0.95, { bg: '#ffffff' }), `${nm}.${fmt}`); AT.track();
    }
    async function copyImg() {
      if (!cur) return;
      try { const b = await AT.toBlob(draw(cur, 1024), 'image/png'); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); AT.toast('QR code copied as image'); }
      catch { AT.toast('Copying images is not supported in this browser — use Download.', 'err'); }
    }
    render();
  });

  // ================================================================ QR CODE SCANNER
  AT.tool('qr-code-scanner', root => {
    root.replaceChildren();
    const video = h('video', { class: 'cam', playsinline: true, muted: true, hidden: true, 'aria-label': 'Camera preview' });
    const result = h('div'), hist = h('div');
    let stream = null, scanning = false;
    const cv = AT.canvas(2, 2), cx = cv.getContext('2d', { willReadFrequently: true });
    const camBtn = btn('Scan with camera', 'camera', () => scanning ? stop() : start(), 'btn btn-p btn-lg');
    const dz = AT.dropzone({ accept: 'image/*', multiple: false, label: 'an image with a QR code', hint: 'or paste a screenshot with Ctrl+V', onFiles: async ([f]) => { stop(); result.replaceChildren(h('div', { class: 'skel' }, h('span', { class: 'spin' }), 'Scanning…')); try { await AT.load('jsqr'); const img = await AT.loadImage(f); const t = decodeImg(img); if (t) found(t); else result.replaceChildren(h('div', { class: 'err' }, 'No QR code found in this image. Make sure the whole code is visible and in focus.')); } catch (e) { result.replaceChildren(); AT.showError(result, e); } } });
    root.append(h('div', { class: 'row', style: { justifyContent: 'center', marginBottom: '12px' } }, camBtn), video, h('p', { class: 'muted', style: { textAlign: 'center' } }, '— or —'), dz.el, result, hist);
    function decodeImg(img) {
      const [w, hh] = nat(img);
      for (const max of [1600, 1000, 600, 2400]) {
        const s = Math.min(1, max / Math.max(w, hh)); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(hh * s));
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
        const d = cx.getImageData(0, 0, cv.width, cv.height), r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
        if (r && r.data) return r.data;
        if (s === 1) break;
      }
      return null;
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return AT.toast('Camera is not available here — upload an image instead.', 'err');
      try { await AT.load('jsqr'); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }); }
      catch (e) { return AT.toast(e.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access, or upload an image.' : 'Could not start the camera.', 'err'); }
      video.srcObject = stream; video.hidden = false; await video.play().catch(() => {}); scanning = true; camBtn.innerHTML = ic('square') + ' Stop camera'; loop();
    }
    function stop() { scanning = false; stream?.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; camBtn.innerHTML = ic('camera') + ' Scan with camera'; }
    let flip = false;
    function loop() {
      if (!scanning) return;
      if (video.readyState >= 2 && video.videoWidth) {
        const s = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight)); cv.width = Math.round(video.videoWidth * s); cv.height = Math.round(video.videoHeight * s);
        cx.drawImage(video, 0, 0, cv.width, cv.height); const d = cx.getImageData(0, 0, cv.width, cv.height);
        flip = !flip; const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: flip ? 'dontInvert' : 'onlyInvert' });
        if (r && r.data) { navigator.vibrate?.(60); stop(); found(r.data); return; }
      }
      setTimeout(() => requestAnimationFrame(loop), 90);
    }
    addEventListener('pagehide', stop);
    const seen = [];
    function found(t) {
      const box = h('div', { class: 'result', style: { textAlign: 'left' } }, h('h3', { html: ic('circle-check') + ' QR code found' }));
      const kind = /^https?:\/\//i.test(t) ? 'url' : /^WIFI:/i.test(t) ? 'wifi' : /^BEGIN:VCARD/i.test(t) ? 'vcard' : /^mailto:/i.test(t) ? 'mail' : /^tel:/i.test(t) ? 'tel' : /^(SMSTO|sms):/i.test(t) ? 'sms' : 'text';
      box.append(h('div', { class: 'out', style: { minHeight: 0 } }, t));
      const row = h('div', { class: 'row', style: { marginTop: '10px' } }, btn('Copy', 'copy', () => AT.copy(t)));
      if (kind === 'url') { let host = t; try { host = new URL(t).hostname; } catch { /* */ } row.prepend(h('a', { class: 'btn btn-p', href: t, target: '_blank', rel: 'noopener noreferrer nofollow', html: ic('external-link') + ' Open ' + AT.esc(host) })); box.append(h('p', { class: 'note', html: ic('shield-check') + ' Check the address before you open it — QR codes can lead to look-alike phishing sites.' })); }
      if (kind === 'mail' || kind === 'tel') row.prepend(h('a', { class: 'btn btn-p', href: t.replace(/[\s]/g, ''), html: ic(kind === 'mail' ? 'mail' : 'phone') + (kind === 'mail' ? ' Write email' : ' Call') }));
      if (kind === 'wifi') { const f = {}; t.slice(5).replace(/([TSPH]):((?:\\.|[^;])*);/g, (_, k, v) => { f[k] = v.replace(/\\(.)/g, '$1'); return ''; }); box.append(h('dl', { class: 'kv', style: { marginTop: '10px' } }, h('dt', null, 'Network'), h('dd', null, f.S || '—'), h('dt', null, 'Password'), h('dd', null, f.P || '(none)'), h('dt', null, 'Security'), h('dd', null, f.T || 'open'))); if (f.P) row.prepend(btn('Copy password', 'key-round', () => AT.copy(f.P), 'btn btn-p')); }
      if (kind === 'vcard') row.prepend(btn('Save contact (.vcf)', 'contact', () => AT.download(new Blob([t], { type: 'text/vcard' }), 'contact.vcf'), 'btn btn-p'));
      box.append(row, h('div', { class: 'row', style: { marginTop: '10px' } }, btn('Scan another', 'scan-qr-code', () => { result.replaceChildren(); start(); }, 'btn btn-s')));
      result.replaceChildren(box); box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); AT.track();
      seen.unshift(t); hist.replaceChildren(...(seen.length > 1 ? [h('p', { class: 'lbl' }, 'Scanned this session'), ...seen.slice(1, 10).map(s => h('div', { class: 'copyline', style: { marginBottom: '6px' } }, h('input', { class: 'inp', readonly: true, value: s }), btn('', 'copy', () => AT.copy(s), 'btn btn-s')))] : []));
    }
  });

  // ================================================================ BARCODE GENERATOR
  AT.tool('barcode-generator', async root => {
    root.replaceChildren(h('div', { class: 'skel' }, h('span', { class: 'spin' }), 'Loading…'));
    try { await AT.load('jsbarcode'); } catch (e) { root.replaceChildren(); return AT.showError(root, e); }
    root.replaceChildren();
    const FMTS = [['CODE128', 'Code 128 — letters & numbers'], ['EAN13', 'EAN-13 — retail (12–13 digits)'], ['EAN8', 'EAN-8 (7–8 digits)'], ['UPC', 'UPC-A — US retail (11–12 digits)'], ['UPCE', 'UPC-E (6–8 digits)'], ['CODE39', 'Code 39 — A–Z, 0–9'], ['ITF14', 'ITF-14 — shipping cartons (13–14 digits)'], ['ITF', 'ITF — even number of digits'], ['MSI', 'MSI — digits'], ['codabar', 'Codabar — libraries, blood banks'], ['pharmacode', 'Pharmacode (3–131070)']];
    const SAMPLE = { CODE128: 'ALIEN-2026-001', EAN13: '590123412345', EAN8: '9638507', UPC: '03600029145', UPCE: '123456', CODE39: 'ALIEN39', ITF14: '1540014128876', ITF: '123456', MSI: '123456', codabar: 'A40156B', pharmacode: '1234' };
    const f = AT.fields([
      { n: 'fmt', t: 'select', l: 'Barcode type', v: 'CODE128', o: FMTS, w: 1 },
      { n: 'val', t: 'textarea', l: 'Value — one per line to make many at once', v: SAMPLE.CODE128, rows: 3, w: 1 },
      { n: 'w', t: 'range', l: 'Bar width', v: 2, min: 1, max: 5 }, { n: 'h', t: 'range', l: 'Height', v: 90, min: 20, max: 250, u: 'px' },
      { n: 'text', t: 'check', l: 'Show text below', v: true }, { n: 'fs', t: 'range', l: 'Text size', v: 18, min: 8, max: 40, show: v => v.text },
      { n: 'fg', t: 'color', l: 'Bar color', v: '#000000' }, { n: 'bg', t: 'color', l: 'Background', v: '#ffffff' },
      { n: 'm', t: 'range', l: 'Margin', v: 10, min: 0, max: 50 }, { n: 'scale', t: 'select', l: 'PNG resolution', v: '2', o: [['1', '1× (screen)'], ['2', '2× (sharp)'], ['4', '4× (print)']] },
    ], () => render());
    let lastFmt = 'CODE128';
    const prev = h('div', { class: 'qrprev', style: { minHeight: '180px' } }), msg = h('div');
    const dl = h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '12px' } }, btn('PNG', 'download', () => save('png'), 'btn btn-ok btn-lg'), btn('SVG', 'download', () => save('svg'), 'btn btn-lg'));
    root.append(h('div', { class: 'two' }, f.el, h('div', null, prev, msg, dl)));
    const opts = (o, k = 1) => ({ format: o.fmt, width: o.w * k, height: o.h * k, displayValue: o.text, fontSize: o.fs * k, lineColor: o.fg, background: o.bg, margin: o.m * k, textMargin: 2 * k, font: 'monospace' });
    const values = () => f.get().val.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 500);
    const make = (el, v, o, k) => { let ok = true; try { window.JsBarcode(el, v, { ...opts(o, k), valid: x => { ok = x; } }); } catch { ok = false; } return ok; };
    function render() {
      const o = f.get();
      if (o.fmt !== lastFmt) { if (!o.val.trim() || o.val.trim() === SAMPLE[lastFmt]) f.set('val', SAMPLE[o.fmt] || ''); lastFmt = o.fmt; }
      const vals = values(); msg.replaceChildren();
      if (!vals.length) { prev.replaceChildren(h('p', { class: 'muted' }, 'Enter a value to generate a barcode.')); dl.hidden = true; return; }
      const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      if (!make(svgEl, vals[0], o, 1)) { prev.replaceChildren(h('div', { class: 'err' }, `“${vals[0]}” is not valid for ${FMTS.find(x => x[0] === o.fmt)[1].split(' — ')[0]}. ${/EAN|UPC|ITF|MSI|pharma/.test(o.fmt) ? 'Use digits only, with the right length.' : 'Check the allowed characters.'}`)); dl.hidden = true; return; }
      svgEl.style.maxWidth = '100%'; svgEl.style.height = 'auto'; prev.replaceChildren(svgEl); dl.hidden = false;
      const bad = vals.filter(v => !make(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), v, o, 1));
      if (vals.length > 1) msg.append(h('p', { class: 'muted', style: { textAlign: 'center' } }, `${vals.length} barcodes — downloads as a ZIP.${bad.length ? ` ${bad.length} invalid value(s) will be skipped.` : ''}`));
    }
    async function save(kind) {
      const o = f.get(), vals = values(), files = [];
      for (const v of vals) {
        const nm = 'barcode-' + v.replace(/[^\w-]+/g, '_').slice(0, 40);
        if (kind === 'svg') { const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); if (!make(el, v, o, 1)) continue; el.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); files.push({ name: nm + '.svg', blob: new Blob([new XMLSerializer().serializeToString(el)], { type: MIME.svg }) }); }
        else { const c = document.createElement('canvas'); if (!make(c, v, o, +o.scale)) continue; files.push({ name: nm + '.png', blob: await AT.toBlob(c, 'image/png') }); }
      }
      if (!files.length) return AT.toast('No valid values to download', 'err');
      if (files.length === 1) AT.download(files[0].blob, files[0].name); else AT.download(await AT.zip(files), 'barcodes.zip');
      AT.track();
    }
    render();
  });

  // ================================================================ FAVICON GENERATOR
  AT.tool('favicon-generator', root => {
    root.replaceChildren();
    let mode = 'text', src = null;
    const tabs = h('div', { class: 'tabs', role: 'tablist' }), imgBox = h('div', { hidden: true });
    const f = AT.fields([
      { n: 'text', t: 'text', l: 'Letters (1–3)', v: 'A', show: () => mode === 'text' },
      { n: 'emoji', t: 'text', l: 'Emoji', v: '👽', show: () => mode === 'emoji' },
      { n: 'font', t: 'select', l: 'Font', v: FONTS[0][0], o: FONTS.slice(0, 4), show: () => mode === 'text' },
      { n: 'fg', t: 'color', l: 'Text color', v: '#ffffff', show: () => mode === 'text' },
      { n: 'bg', t: 'color', l: 'Background', v: '#6d28d9' }, { n: 'trans', t: 'check', l: 'Transparent background', v: false },
      { n: 'shape', t: 'seg', l: 'Shape', v: 'rounded', o: [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle']] },
      { n: 'size', t: 'range', l: 'Content size', v: 70, min: 30, max: 100, u: '%' },
      { n: 'fit', t: 'seg', l: 'Image fit', v: 'contain', o: [['contain', 'Fit'], ['cover', 'Fill']], show: () => mode === 'image' },
    ], () => render());
    for (const [k, l] of [['text', 'Text'], ['emoji', 'Emoji'], ['image', 'Image']]) tabs.append(h('button', { type: 'button', class: k === mode ? 'on' : '', role: 'tab', onclick: e => { mode = k; $$('button', tabs).forEach(b => b.classList.toggle('on', b === e.currentTarget)); imgBox.hidden = k !== 'image'; f.set('shape', f.get().shape); render(); } }, l));
    const dz = AT.dropzone({ accept: IMG, multiple: false, label: 'an image (square works best)', onFiles: async ([file]) => { src = await AT.loadImage(file); dz.compact(true); f.set('size', 100); render(); } });
    imgBox.append(dz.el);
    const prev = h('div', { class: 'row', style: { alignItems: 'flex-end', gap: '16px', justifyContent: 'center', padding: '16px', background: 'var(--bg2)', borderRadius: '14px' } });
    const tabMock = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '10px 10px 0 0', width: 'max-content', margin: '12px auto 0', fontSize: '13px' } });
    const code = h('textarea', { class: 'inp', rows: 6, readonly: true, style: { fontFamily: 'var(--mono)', fontSize: '12.5px' } });
    root.append(tabs, imgBox, h('div', { class: 'two' }, f.el, h('div', null, prev, tabMock)),
      h('div', { class: 'actbar stick' }, btn('Download favicon pack (ZIP)', 'download', () => pack(), 'btn btn-p btn-lg'), btn('favicon.ico only', 'download', async () => AT.download(await ico(master(256), [16, 32, 48]), 'favicon.ico'), 'btn btn-lg')),
      h('p', { class: 'lbl', style: { margin: '16px 0 6px' } }, 'Paste this into your page <head>'), code, h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy HTML', 'copy', () => AT.copy(code.value), 'btn btn-s')));
    const shapePath = (x, S, shape) => { if (shape === 'circle') { x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); } else rr(x, 0, 0, S, S, shape === 'rounded' ? S * 0.22 : 0); };
    function master(S = 512, over = {}) {
      const v = { ...f.get(), ...over }, c = AT.canvas(S, S), x = c.getContext('2d');
      shapePath(x, S, v.shape); if (!v.trans) { x.fillStyle = v.bg; x.fill(); } x.save(); x.clip();
      const box = S * v.size / 100;
      if (mode === 'image') { if (src) { const [w, hh] = nat(src), k = v.fit === 'cover' ? Math.max(box / w, box / hh) : Math.min(box / w, box / hh), dw = w * k, dh = hh * k; x.drawImage(AT.scaleImage(src, dw, dh), (S - dw) / 2, (S - dh) / 2); } }
      else {
        const t = (mode === 'emoji' ? v.emoji : v.text) || ' ', font = mode === 'emoji' ? '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' : v.font, wt = mode === 'text' ? 'bold ' : '';
        x.font = `${wt}${S}px ${font}`; let m = x.measureText(t); const th = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || S * 0.75;
        const fs = S * Math.min(box / Math.max(1, m.width), box / th); x.font = `${wt}${fs}px ${font}`; m = x.measureText(t);
        x.fillStyle = v.fg; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(t, S / 2, S / 2 + ((m.actualBoundingBoxAscent || fs * 0.7) - (m.actualBoundingBoxDescent || 0)) / 2);
      }
      x.restore(); return c;
    }
    function svgIcon() {
      if (mode === 'image') return null; const v = f.get(), t = AT.esc((mode === 'emoji' ? v.emoji : v.text) || ''), S = 100;
      const shape = v.trans ? '' : v.shape === 'circle' ? `<circle cx="50" cy="50" r="50" fill="${v.bg}"/>` : `<rect width="100" height="100" rx="${v.shape === 'rounded' ? 22 : 0}" fill="${v.bg}"/>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">${shape}<text x="50" y="50" dy=".35em" text-anchor="middle" font-family='${mode === 'emoji' ? 'Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif' : v.font.replace(/'/g, '')}' font-weight="${mode === 'text' ? 700 : 400}" font-size="${Math.round(v.size * (mode === 'emoji' ? 0.8 : 0.75) / (t.length > 1 && mode === 'text' ? 0.55 + 0.45 * t.length : 1))}" fill="${v.fg}">${t}</text></svg>`;
    }
    function render() {
      const m = master(256); prev.replaceChildren(...[16, 32, 48, 96, 180].map(s => { const c = AT.scaleImage(m, s, s); c.style.width = Math.min(s, 120) + 'px'; c.style.height = Math.min(s, 120) + 'px'; return h('div', { style: { textAlign: 'center', fontSize: '12px', color: 'var(--muted)' } }, c, h('div', null, s + 'px')); }));
      const t16 = AT.scaleImage(m, 32, 32); t16.style.cssText = 'width:16px;height:16px'; tabMock.replaceChildren(t16, h('span', null, 'My Website'), h('span', { class: 'muted' }, '×'));
      code.value = ['<link rel="icon" href="/favicon.ico" sizes="48x48">', mode !== 'image' ? '<link rel="icon" href="/favicon.svg" type="image/svg+xml">' : null, '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">', '<link rel="apple-touch-icon" href="/apple-touch-icon.png">', '<link rel="manifest" href="/site.webmanifest">'].filter(Boolean).join('\n');
    }
    async function pack() {
      if (mode === 'image' && !src) return AT.toast('Choose an image first', 'err');
      const v = f.get(), m = master(512), png = async (s, c = m) => AT.toBlob(AT.scaleImage(c, s, s), 'image/png');
      const apple = flatten(master(512, { shape: 'square', size: Math.min(v.size, 80) }), v.trans ? '#ffffff' : v.bg);
      const files = [{ name: 'favicon.ico', blob: await ico(m, [16, 32, 48]) }, { name: 'favicon-16x16.png', blob: await png(16) }, { name: 'favicon-32x32.png', blob: await png(32) }, { name: 'favicon-48x48.png', blob: await png(48) },
        { name: 'apple-touch-icon.png', blob: await png(180, apple) }, { name: 'android-chrome-192x192.png', blob: await png(192) }, { name: 'android-chrome-512x512.png', blob: await png(512) },
        { name: 'site.webmanifest', blob: new Blob([JSON.stringify({ name: 'My Website', short_name: 'Website', icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }], theme_color: v.bg, background_color: v.bg, display: 'standalone' }, null, 2)], { type: 'application/manifest+json' }) },
        { name: 'favicon-html.txt', blob: new Blob([code.value + '\n'], { type: 'text/plain' }) }];
      const s = svgIcon(); if (s) files.push({ name: 'favicon.svg', blob: new Blob([s], { type: MIME.svg }) });
      AT.download(await AT.zip(files), 'favicon-pack.zip'); AT.toast('Favicon pack downloaded'); AT.track();
    }
    render();
  });

  // ================================================================ IMAGE COLOR PICKER
  AT.tool('image-color-picker', root => AT.singleFile(root, { accept: IMG, label: 'an image', hint: 'or paste a screenshot with Ctrl+V', onFile: async (file, area) => {
    const img = await AT.loadImage(file), [nw, nh] = nat(img), s = Math.min(1, 2400 / Math.max(nw, nh)), full = AT.scaleImage(img, nw * s, nh * s);
    const data = full.getContext('2d').getImageData(0, 0, full.width, full.height).data;
    const view = AT.canvas(full.width, full.height); view.getContext('2d').drawImage(full, 0, 0); view.style.cssText = 'max-width:100%;height:auto;max-height:70vh;cursor:crosshair;touch-action:none;display:block;margin:0 auto';
    const loupe = $('canvas.loupe') || document.body.appendChild(h('canvas', { class: 'loupe', width: 110, height: 110 }));
    const big = h('div', { style: { height: '86px', borderRadius: '12px', border: '1px solid var(--line)' } }), codes = h('div'), hoverSw = h('span', { style: { display: 'inline-block', width: '18px', height: '18px', borderRadius: '5px', verticalAlign: 'middle', border: '1px solid var(--line2)' } }), hoverTxt = h('code');
    const picked = h('div', { class: 'swatches' }), palBox = h('div', { class: 'swatches' }), hist = [];
    const at = e => { const r = view.getBoundingClientRect(), x = clamp(Math.floor((e.clientX - r.left) / r.width * full.width), 0, full.width - 1), y = clamp(Math.floor((e.clientY - r.top) / r.height * full.height), 0, full.height - 1), i = (y * full.width + x) * 4; return { x, y, rgb: [data[i], data[i + 1], data[i + 2]] }; };
    const showLoupe = (e, p) => { const l = loupe.getContext('2d'); l.imageSmoothingEnabled = false; l.fillStyle = '#fff'; l.fillRect(0, 0, 110, 110); l.drawImage(full, p.x - 5, p.y - 5, 11, 11, 0, 0, 110, 110); l.strokeStyle = '#000'; l.lineWidth = 2; l.strokeRect(50, 50, 10, 10); Object.assign(loupe.style, { display: 'block', left: Math.min(innerWidth - 120, e.clientX + 16) + 'px', top: Math.max(4, e.clientY - 130) + 'px', borderColor: hex(p.rgb) }); };
    const hover = p => { hoverSw.style.background = hex(p.rgb); hoverTxt.textContent = ' ' + hex(p.rgb); };
    const line = (label, val) => h('div', { class: 'copyline', style: { marginBottom: '6px' } }, h('span', { style: { width: '52px', alignSelf: 'center', fontWeight: 600, fontSize: '13px', color: 'var(--muted)' } }, label), h('input', { class: 'inp', readonly: true, value: val }), btn('', 'copy', () => AT.copy(val, `${val} copied`), 'btn btn-s'));
    const pick = rgb => {
      const hx = hex(rgb), [hh, ss, ll] = rgb2hsl(rgb), [c, m, y, k] = rgb2cmyk(rgb);
      big.style.background = hx; codes.replaceChildren(line('HEX', hx), line('RGB', `rgb(${rgb.join(', ')})`), line('HSL', `hsl(${hh}, ${ss}%, ${ll}%)`), line('CMYK', `${c}%, ${m}%, ${y}%, ${k}%`));
      if (!hist.includes(hx)) { hist.unshift(hx); hist.length = Math.min(hist.length, 18); picked.replaceChildren(...hist.map(x => h('button', { class: 'sw', type: 'button', title: 'Copy ' + x, onclick: () => AT.copy(x, `${x} copied`) }, h('i', { style: { background: x } }), x))); }
    };
    view.addEventListener('pointermove', e => { const p = at(e); showLoupe(e, p); hover(p); });
    view.addEventListener('pointerleave', () => { loupe.style.display = 'none'; });
    view.addEventListener('pointerdown', e => { e.preventDefault(); view.setPointerCapture(e.pointerId); const p = at(e); showLoupe(e, p); hover(p); });
    view.addEventListener('pointerup', e => { pick(at(e).rgb); if (e.pointerType !== 'mouse') loupe.style.display = 'none'; });
    // dominant palette
    const ps = Math.min(1, 160 / Math.max(full.width, full.height)), sm = AT.scaleImage(full, full.width * ps, full.height * ps), sd = sm.getContext('2d').getImageData(0, 0, sm.width, sm.height).data;
    for (let i = 3; i < sd.length; i += 4) sd[i] = sd[i] < 128 ? 0 : 255;
    const { palette } = quantize(sd, 10), pal = palette.filter(p => p[3] > 0).sort((a, b) => b[4] - a[4]).slice(0, 8), total = pal.reduce((a, p) => a + p[4], 0);
    palBox.replaceChildren(...pal.map(p => { const x = hex(p); return h('button', { class: 'sw', type: 'button', title: `Copy ${x} (${Math.round(p[4] / total * 100)}%)`, onclick: () => { pick(p.slice(0, 3)); AT.copy(x, `${x} copied`); } }, h('i', { style: { background: x } }), x); }));
    const cssVars = () => pal.map((p, i) => `  --color-${i + 1}: ${hex(p)};`).join('\n');
    area.append(h('div', { class: 'two' },
      h('div', null, h('div', { class: 'stage', style: { padding: '8px' } }, view), h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Hover or touch the image to magnify; click or release to pick. ', hoverSw, hoverTxt)),
      h('div', null, h('p', { class: 'lbl', style: { margin: '0 0 6px' } }, 'Selected color'), big, h('div', { style: { marginTop: '10px' } }, codes),
        h('p', { class: 'lbl', style: { margin: '16px 0 6px' } }, 'Dominant colors'), palBox, h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Copy palette as CSS', 'copy', () => AT.copy(`:root {\n${cssVars()}\n}`), 'btn btn-s'), btn('Copy HEX list', 'copy', () => AT.copy(pal.map(hex).join(', ')), 'btn btn-s')),
        h('p', { class: 'lbl', style: { margin: '16px 0 6px' } }, 'Picked colors'), picked)));
    pick(pal[0] ? pal[0].slice(0, 3) : [data[0], data[1], data[2]]);
  } }));
})();
