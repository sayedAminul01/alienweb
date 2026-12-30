/* Biodata, marriage biodata, resume and CV maker.
 * One layout engine places text, lines and pictures on A4 pages. The preview, the JPG and the PDF all draw that same layout.
 * Latin text becomes real, selectable PDF text. Other scripts (Hindi, Bengali, Tamil…) are drawn with the device's own fonts and
 * saved as a sharp page image, because the PDF standard fonts do not contain them. Everything stays in this browser. */
(() => {
  const { h, ic, $$ } = AT;
  const W = 595.28, H = 841.89;
  const FONT = 'Arial, Helvetica, "Liberation Sans", "Noto Sans", "Nirmala UI", sans-serif';
  const btn = (label, icon, onclick, cls = 'btn btn-s', extra = {}) => h('button', { class: cls, type: 'button', html: ic(icon) + ' ' + AT.esc(label), onclick, ...extra });

  // ================================================================ DOCUMENT TYPES
  const kv = (...labels) => labels.map(l => [l, '']);
  const EDU = ['Examination / Degree', 'Board / University', 'Year', '% / CGPA'];
  const DECL = 'I hereby declare that the information given above is true to the best of my knowledge and belief.';
  const TYPES = {
    biodata: {
      file: 'Biodata', heading: 'BIO-DATA', style: 'classic', color: '#1f3a68', sign: true, decl: DECL,
      head: [['name', 'Full name', 'Rahul Sharma'], ['role', 'Post applied for (optional)', 'Office Assistant'], ['phone', 'Phone', '98765 43210'], ['email', 'Email', 'rahul@example.com'], ['address', 'Address', '12 Station Road, Patna, Bihar 800001']],
      sections: () => [
        { id: 'obj', kind: 'text', title: 'Career Objective', v: '' },
        { id: 'per', kind: 'kv', title: 'Personal Details', v: kv('Father’s Name', 'Mother’s Name', 'Date of Birth', 'Gender', 'Marital Status', 'Nationality', 'Religion', 'Category', 'Languages Known', 'Permanent Address') },
        { id: 'edu', kind: 'table', title: 'Educational Qualification', cols: EDU, v: [['', '', '', ''], ['', '', '', '']] },
        { id: 'exp', kind: 'jobs', title: 'Work Experience', v: [] },
        { id: 'ski', kind: 'list', title: 'Skills', v: '' },
        { id: 'hob', kind: 'list', title: 'Hobbies', v: '' },
      ],
    },
    marriage: {
      file: 'Marriage-Biodata', heading: 'BIODATA', style: 'border', color: '#9b1c3f', sign: false, decl: '',
      head: [['name', 'Full name', 'Priya Sharma'], ['role', 'Line under the name (optional)', 'Software Engineer, Pune']],
      sections: () => [
        { id: 'per', kind: 'kv', title: 'Personal Details', v: kv('Date of Birth', 'Time of Birth', 'Place of Birth', 'Height', 'Religion', 'Caste / Community', 'Gotra', 'Rashi / Nakshatra', 'Manglik', 'Mother Tongue', 'Education', 'Occupation', 'Annual Income') },
        { id: 'fam', kind: 'kv', title: 'Family Details', v: kv('Father’s Name', 'Father’s Occupation', 'Mother’s Name', 'Mother’s Occupation', 'Brothers', 'Sisters', 'Native Place') },
        { id: 'abt', kind: 'text', title: 'About Me', v: '' },
        { id: 'prt', kind: 'text', title: 'Partner Preference', v: '' },
        { id: 'con', kind: 'kv', title: 'Contact Details', v: kv('Contact Person', 'Phone', 'Address') },
      ],
    },
    resume: {
      file: 'Resume', heading: '', style: 'modern', color: '#1d4ed8', sign: false, decl: DECL,
      head: [['name', 'Full name', 'Ananya Verma'], ['role', 'Job title', 'Sales Executive'], ['phone', 'Phone', '98765 43210'], ['email', 'Email', 'ananya@example.com'], ['address', 'City', 'Lucknow, India'], ['link', 'LinkedIn or website (optional)', 'linkedin.com/in/ananya']],
      sections: () => [
        { id: 'sum', kind: 'text', title: 'Summary', v: '' },
        { id: 'exp', kind: 'jobs', title: 'Work Experience', v: [['', '', '', '']] },
        { id: 'edu', kind: 'table', title: 'Education', cols: ['Degree / Course', 'School / University', 'Year', 'Grade'], v: [['', '', '', '']] },
        { id: 'ski', kind: 'list', title: 'Skills', v: '' },
        { id: 'pro', kind: 'jobs', title: 'Projects', v: [] },
        { id: 'cer', kind: 'text', title: 'Certifications', v: '' },
        { id: 'lan', kind: 'list', title: 'Languages', v: '' },
      ],
    },
    cv: {
      file: 'CV', heading: 'CURRICULUM VITAE', style: 'classic', color: '#0f5257', sign: false, decl: DECL,
      head: [['name', 'Full name', 'Dr. Arjun Nair'], ['role', 'Current position', 'Assistant Professor of Chemistry'], ['phone', 'Phone', '+91 98765 43210'], ['email', 'Email', 'arjun@example.com'], ['address', 'Address', 'Department of Chemistry, Kochi, India'], ['link', 'ORCID, LinkedIn or website (optional)', 'orcid.org/0000-0000-0000-0000']],
      sections: () => [
        { id: 'sum', kind: 'text', title: 'Profile', v: '' },
        { id: 'edu', kind: 'table', title: 'Education', cols: ['Degree', 'University', 'Year', 'Grade'], v: [['', '', '', ''], ['', '', '', '']] },
        { id: 'exp', kind: 'jobs', title: 'Professional Experience', v: [['', '', '', '']] },
        { id: 'res', kind: 'text', title: 'Research Interests', v: '' },
        { id: 'pub', kind: 'text', title: 'Publications', v: '' },
        { id: 'awa', kind: 'text', title: 'Awards and Grants', v: '' },
        { id: 'con', kind: 'text', title: 'Conferences and Training', v: '' },
        { id: 'ski', kind: 'list', title: 'Skills', v: '' },
        { id: 'lan', kind: 'list', title: 'Languages', v: '' },
        { id: 'ref', kind: 'text', title: 'References', v: '' },
      ],
    },
  };
  // Shown in the preview (marked SAMPLE) until the visitor types something. It is never put into a download.
  const SAMPLE = {
    biodata: { obj: 'To work in a responsible position where I can use my computer and communication skills and grow with the organisation.',
      per: ['Suresh Sharma', 'Meena Sharma', '14 August 2001', 'Male', 'Unmarried', 'Indian', '', '', 'Hindi, English', '12 Station Road, Patna, Bihar 800001'],
      edu: [['B.Com', 'Patna University', '2022', '68%'], ['Class 12', 'BSEB', '2019', '74%'], ['Class 10', 'BSEB', '2017', '71%']], ski: 'MS Office, Typing 35 wpm, Tally, Communication', hob: 'Reading, Cricket' },
    marriage: { per: ['5 March 1998', '6:40 AM', 'Nagpur', '5 ft 4 in', 'Hindu', '', '', '', 'No', 'Hindi', 'B.E. Computer Science', 'Software Engineer', ''], fam: ['Rajesh Sharma', 'Business', 'Sunita Sharma', 'Teacher', '1 (elder, married)', 'None', 'Nagpur'],
      abt: 'I am calm, family-oriented and enjoy cooking, travel and classical music.', con: ['Rajesh Sharma (father)', '98765 43210', 'Nagpur, Maharashtra'] },
    resume: { sum: 'Sales executive with 3 years of experience in retail and field sales. Grew a territory of 60 stores and trained two new team members.',
      exp: [['Sales Executive', 'Bright Foods Pvt Ltd, Lucknow', 'Jun 2023 – Present', 'Raised monthly orders from 60 stores by 18% in one year\nTrained 2 new sales staff'], ['Sales Trainee', 'City Mart, Kanpur', '2022 – 2023', 'Handled billing and 40+ customers a day']],
      edu: [['BBA', 'University of Lucknow', '2022', '7.8 CGPA']], ski: 'Field sales, Negotiation, MS Excel, CRM software', lan: 'Hindi, English' },
    cv: { sum: 'Chemist and lecturer with 8 years of teaching and research experience in materials chemistry.', edu: [['PhD, Chemistry', 'Cochin University', '2018', '–'], ['MSc, Chemistry', 'University of Kerala', '2013', 'First class']],
      exp: [['Assistant Professor', 'Example College, Kochi', '2018 – Present', 'Teach physical chemistry to 120 undergraduates a year\nSupervise 3 MSc projects']], res: 'Battery materials, thin films, electrochemistry', ref: 'Available on request' },
  };

  // ================================================================ LAYOUT (y grows downwards, like a canvas)
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const niceDate = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${+m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` : ''; };
  const tint = (hex, a) => '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * a).toString(16).padStart(2, '0')).join('');
  const isDark = hex => (parseInt(hex.slice(1, 3), 16) * 299 + parseInt(hex.slice(3, 5), 16) * 587 + parseInt(hex.slice(5, 7), 16) * 114) / 1000 < 150;
  const clean = s => String(s ?? '').replace(/\t/g, ' ').replace(/[\u200b\u2060\ufeff]/g, '').normalize('NFC').trim();
  const items = s => clean(s).split(/[,\n]/).map(x => x.trim()).filter(Boolean);

  /** st: state, m(text, size, bold) → width in points. Returns an array of pages, each a list of drawing operations. */
  function layout(st, T, m, photo, sign) {
    const A = st.color, INK = '#1b1b22', GREY = '#565664', border = st.style === 'border', modern = st.style === 'modern';
    const L = border ? 56 : 48, R = W - L, top = border ? 54 : 46, bottom = H - (border ? 56 : 46), pages = [];
    let ops, y;
    const newPage = () => {
      ops = []; pages.push(ops); y = top;
      if (border) { ops.push({ t: 'box', x: 22, y: 22, w: W - 44, h: H - 44, c: A, lw: 2.2 }, { t: 'box', x: 28, y: 28, w: W - 56, h: H - 56, c: A, lw: 0.7 });
        for (const [x, yy] of [[28, 28], [W - 28, 28], [28, H - 28], [W - 28, H - 28]]) ops.push({ t: 'rect', x: x - 5, y: yy - 5, w: 10, h: 10, c: A }); }
    };
    const need = n => { if (y + n > bottom) newPage(); };
    const text = (s, x, base, size = 10.5, o = {}) => ops.push({ t: 'text', s, x: o.right ? x - m(s, size, o.b) : o.mid ? x - m(s, size, o.b) / 2 : x, y: base, size, b: !!o.b, c: o.c || INK });
    const wrap = (s, max, size = 10.5, b = false) => {
      const out = [];
      for (const para of clean(s).split('\n')) {
        let line = '';
        for (let w of para.trim().split(/\s+/)) {
          while (m(w, size, b) > max && [...w].length > 1) {            // a word longer than the line, e.g. a web address
            const ch = [...w]; let n = ch.length; while (n > 1 && m(ch.slice(0, n).join(''), size, b) > max) n--;
            if (line) { out.push(line); line = ''; } out.push(ch.slice(0, n).join('')); w = ch.slice(n).join('');
          }
          const t = line ? line + ' ' + w : w;
          if (line && m(t, size, b) > max) { out.push(line); line = w; } else line = t;
        }
        out.push(line);
      }
      return out;
    };
    newPage();

    // ---- header: heading, name, contact lines and photo
    const PW = 88, PH = PW * 45 / 35, hd = st.head, name = clean(hd.name), role = clean(hd.role);
    const contact = ['phone', 'email', 'address', 'link'].map(k => clean(hd[k])).filter(Boolean);
    const inner = photo ? R - L - PW - 18 : R - L, centre = !photo && !modern;
    const nameL = name ? wrap(name, inner, 22, true) : [], roleL = role ? wrap(role, inner, 12) : [];
    let conL;
    if (T === TYPES.biodata) conL = [['phone', 'Phone'], ['email', 'Email'], ['address', 'Address']].filter(([k]) => clean(hd[k])).flatMap(([k, l]) => wrap(`${l}: ${clean(hd[k]).replace(/\s*\n\s*/g, ', ')}`, inner, 10.5));
    else conL = contact.length ? wrap(contact.join('  |  ').replace(/\n/g, ', '), inner, 10) : [];
    const bodyH = nameL.length * 26 + roleL.length * 16 + conL.length * 14.5;
    const heading = clean(st.heading);
    if (heading && !modern) {
      for (const l of wrap(heading, R - L, 17, true)) { text(l, W / 2, y + 14, 17, { b: 1, mid: 1, c: A }); y += 23; }
      if (!border) ops.push({ t: 'rect', x: W / 2 - 34, y: y - 1, w: 68, h: 1.6, c: A });
      y += 12;
    }
    const headH = Math.max(bodyH + 4, photo ? PH : 0);
    let c1 = INK, c2 = GREY;
    if (modern) {
      const bandH = headH + 44 + (heading ? 18 : 0);
      ops.push({ t: 'rect', x: 0, y: 0, w: W, h: bandH, c: A }); const dark = isDark(A); c1 = dark ? '#ffffff' : INK; c2 = dark ? '#f0f2fa' : INK; y = 22;
      if (heading) { text(heading, L, y + 9, 10, { b: 1, c: c2 }); y += 18; }
    }
    if (photo) ops.push({ t: 'img', src: 'photo', x: R - PW, y, w: PW, h: PH }, { t: 'box', x: R - PW, y, w: PW, h: PH, c: modern ? '#ffffff' : A, lw: 0.8 });
    let hy = y + (photo ? Math.max(0, (PH - bodyH) / 2 - 2) : 0);
    const hx = centre ? W / 2 : L, ho = centre ? { mid: 1 } : {};
    for (const l of nameL) { text(l, hx, hy + 20, 22, { ...ho, b: 1, c: c1 }); hy += 26; }
    for (const l of roleL) { text(l, hx, hy + 12, 12, { ...ho, c: modern ? c2 : A }); hy += 16; }
    for (const l of conL) { text(l, hx, hy + 12, T === TYPES.biodata ? 10.5 : 10, { ...ho, c: c2 }); hy += 14.5; }
    y += headH + (modern ? 40 : 14);

    // ---- sections
    const title = (t, keep) => {
      need(28 + keep);
      const s = clean(t); if (!s) return;
      if (st.style === 'classic') { ops.push({ t: 'rect', x: L, y, w: R - L, h: 19, c: tint(A, 0.12) }, { t: 'rect', x: L, y, w: 3, h: 19, c: A }); text(s, L + 10, y + 13.5, 11.5, { b: 1, c: A }); y += 27; }
      else { text(s, L, y + 12, 12.5, { b: 1, c: A }); ops.push({ t: 'rect', x: L, y: y + 17, w: R - L, h: 0.8, c: tint(A, 0.45) }); y += 25; }
    };
    const para = (s, x = L, max = R - L, bullet) => { let first = true; for (const l of wrap(s, max)) { need(14.5); if (bullet && first) { ops.push({ t: 'rect', x: x - 9, y: y + 5.4, w: 3, h: 3, c: A }); first = false; } if (l) text(l, x, y + 10.5); y += l ? 14.5 : 7; } };
    for (const s of st.sections) {
      if (!s.on) continue;
      if (s.kind === 'text') { if (!clean(s.v)) continue; title(s.title, 30); para(s.v); }
      else if (s.kind === 'list') { const li = items(s.v); if (!li.length) continue; title(s.title, 16); para(li.join('  •  ')); }
      else if (s.kind === 'kv') {
        const rows = s.v.filter(r => clean(r[1])); if (!rows.length) continue;
        title(s.title, 32);
        const lw = Math.min(170, Math.max(96, ...rows.map(r => m(clean(r[0]), 10.5, true))) + 14);
        for (const [l, v] of rows) {
          const a = wrap(l, lw - 8, 10.5, true), b = wrap(v, R - L - lw - 12), n = Math.max(a.length, b.length); need(Math.min(n, 6) * 14.5 + 3);
          let y0 = y; if (y + n * 14.5 > bottom) { para(`${clean(l)}: ${v}`); continue; }
          a.forEach((t, i) => text(t, L, y0 + 10.5 + i * 14.5, 10.5, { b: 1 })); text(':', L + lw, y0 + 10.5); b.forEach((t, i) => t && text(t, L + lw + 12, y0 + 10.5 + i * 14.5)); y += n * 14.5 + 3;
        }
      } else if (s.kind === 'table') {
        const rows = s.v.filter(r => r.some(c => clean(c))); if (!rows.length) continue;
        const use = s.cols.map((_, i) => i).filter(i => rows.some(r => clean(r[i]))), wt = [3.2, 3.6, 1.5, 1.6], tot = use.reduce((a, i) => a + wt[i], 0), cw = use.map(i => (R - L) * wt[i] / tot);
        const draw = (cells, bold) => {
          const ls = cells.map((c, i) => wrap(c, cw[i] - 14, 10, bold)), rh = Math.max(...ls.map(l => l.length)) * 13 + 9; let x = L;
          if (y + rh > bottom) { newPage(); if (!bold) draw(use.map(i => s.cols[i]), true); }
          if (bold) ops.push({ t: 'rect', x: L, y, w: R - L, h: rh, c: tint(A, 0.14) });
          ls.forEach((l, i) => { ops.push({ t: 'box', x, y, w: cw[i], h: rh, c: tint(A, 0.5), lw: 0.6 }); l.forEach((t, k) => t && text(t, x + 7, y + 13.5 + k * 13, 10, { b: bold })); x += cw[i]; });
          y += rh;
        };
        title(s.title, 48); draw(use.map(i => s.cols[i]), true); rows.forEach(r => draw(use.map(i => r[i]), false)); y += 2;
      } else if (s.kind === 'jobs') {
        const rows = s.v.filter(r => r.some(c => clean(c))); if (!rows.length) continue;
        title(s.title, 46);
        rows.forEach((r, i) => {
          const [t, org, dates, desc] = r.map(clean), dw = dates ? m(dates, 10) + 14 : 0; if (i) y += 5; need(44);
          const tl = wrap(t || org, R - L - dw, 11, true); if (dates) text(dates, R, y + 11, 10, { right: 1, c: GREY });
          for (const l of tl) { text(l, L, y + 11, 11, { b: 1 }); y += 15; }
          if (t && org) for (const l of wrap(org, R - L, 10.5)) { text(l, L, y + 10.5, 10.5, { c: A }); y += 15; }
          for (const l of desc.split('\n').map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)) para(l, L + 13, R - L - 13, true);
        });
      }
      y += 11;
    }

    // ---- declaration, date, place and signature: always kept together
    if (st.sign.on) {
      const d = clean(st.sign.decl), dl = d ? wrap(d, R - L) : [], date = st.sign.dateMode === 'blank' ? '' : niceDate(st.sign.date), place = clean(st.sign.place);
      need((d ? 26 + dl.length * 14.5 : 0) + 92);
      if (d) { title('Declaration', 0); para(d); }
      y += 14;
      const SW = 170, x = R - SW;
      if (sign) { const k = Math.min(SW / sign.width, 46 / sign.height), w = sign.width * k, hh = sign.height * k; ops.push({ t: 'img', src: 'sign', x: x + (SW - w) / 2, y: y + 46 - hh, w, h: hh }); }
      text('Date:', L, y + 32, 10.5, { b: 1 }); if (date) text(date, L + 42, y + 32); else ops.push({ t: 'rect', x: L + 42, y: y + 34, w: 110, h: 0.6, c: GREY });
      text('Place:', L, y + 52, 10.5, { b: 1 }); if (place) text(wrap(place, x - L - 60)[0], L + 42, y + 52); else ops.push({ t: 'rect', x: L + 42, y: y + 54, w: 110, h: 0.6, c: GREY });
      ops.push({ t: 'rect', x, y: y + 49, w: SW, h: 0.7, c: GREY });
      text('Signature', R - SW / 2, y + 61, 9.5, { mid: 1, c: GREY }); if (name && m(name, 10) < SW) text(`(${name})`, R - SW / 2, y + 74, 10, { mid: 1 });
      y += 78;
    }
    if (pages.length > 1) pages.forEach((p, i) => { ops = p; text(`Page ${i + 1} of ${pages.length}`, W / 2, H - (border ? 36 : 22), 8.5, { mid: 1, c: GREY }); });
    return pages;
  }

  const mctx = AT.canvas(1, 1).getContext('2d');
  const canvasMeasure = (s, size, b) => { mctx.font = `${b ? '700 ' : ''}100px ${FONT}`; return mctx.measureText(s).width * size / 100; };
  function paint(ops, scale, img, sample) {
    const c = AT.canvas(W * scale, H * scale), x = c.getContext('2d'); x.scale(scale, scale); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
    for (const o of ops) {
      if (o.t === 'rect') { x.fillStyle = o.c; x.fillRect(o.x, o.y, o.w, o.h); }
      else if (o.t === 'box') { x.strokeStyle = o.c; x.lineWidth = o.lw; x.strokeRect(o.x, o.y, o.w, o.h); }
      else if (o.t === 'img') x.drawImage(img[o.src], o.x, o.y, o.w, o.h);
      else { x.fillStyle = o.c; x.font = `${o.b ? '700 ' : ''}${o.size}px ${FONT}`; x.fillText(o.s, o.x, o.y); }
    }
    if (sample) { x.save(); x.translate(W / 2, H / 2); x.rotate(-0.6); x.globalAlpha = 0.13; x.fillStyle = '#d11'; x.textAlign = 'center'; x.font = `700 120px ${FONT}`; x.fillText('SAMPLE', 0, 40); x.restore(); }
    return c;
  }

  // ================================================================ PICTURES
  const PHOTO_W = 420, PHOTO_H = 540;
  function cropPhoto(im, p) {
    const c = AT.canvas(PHOTO_W, PHOTO_H), x = c.getContext('2d'), iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const k = Math.max(PHOTO_W / iw, PHOTO_H / ih) * p.zoom, w = iw * k, hh = ih * k;
    x.fillStyle = '#fff'; x.fillRect(0, 0, PHOTO_W, PHOTO_H); x.imageSmoothingQuality = 'high'; x.drawImage(im, (PHOTO_W - w) * p.x / 100, (PHOTO_H - hh) * p.y / 100, w, hh);
    return c;
  }
  /** Turns white paper transparent and trims the empty edges. Paper brightness is measured, so a slightly grey photo works too. */
  function inkOnly(src, paper) {
    const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height, k = Math.min(1, 1000 / Math.max(iw, ih)), c = AT.canvas(iw * k, ih * k), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
    if (paper) {
      let clear = 0; for (let i = 3; i < a.length; i += 4) if (a[i] < 20) clear++;
      if (clear < a.length / 4 * 0.2) {                                 // not already a transparent PNG
        const hist = new Uint32Array(256); for (let i = 0; i < a.length; i += 4) hist[(a[i] * 299 + a[i + 1] * 587 + a[i + 2] * 114) / 1000 | 0]++;
        let n = 0, white = 255; while (white > 60 && (n += hist[white]) < a.length / 4 * 0.5) white--;
        const hi = white * 0.82, lo = white * 0.5;
        for (let i = 0; i < a.length; i += 4) { const l = (a[i] * 299 + a[i + 1] * 587 + a[i + 2] * 114) / 1000; a[i + 3] = l >= hi ? 0 : l <= lo ? 255 : Math.round(255 * (hi - l) / (hi - lo)); }
        x.putImageData(d, 0, 0);
      }
    }
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) if (a[(yy * c.width + xx) * 4 + 3] > 60) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    if (x1 < 0) return null;
    const o = AT.canvas(x1 - x0 + 9, y1 - y0 + 9); o.getContext('2d').drawImage(c, x0 - 4, y0 - 4, o.width, o.height, 0, 0, o.width, o.height); return o;
  }
  const toImg = async url => { const i = new Image(); i.src = url; await i.decode(); return i; };

  // ================================================================ TOOL
  function maker(root, type) {
    const T = TYPES[type], KEY = 'bio-' + type, now = new Date(), today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const fresh = () => ({ heading: T.heading, style: T.style, color: T.color, head: {}, photo: null, sections: T.sections().map(s => ({ ...s, on: true })), sign: { on: T.sign, decl: T.decl, date: today, dateMode: 'today', place: '', img: null } });
    let st = AT.store.get(KEY, null); if (!st || !Array.isArray(st.sections) || !st.sign || !st.head) st = fresh();
    if (!['custom', 'blank'].includes(st.sign.dateMode)) { st.sign.dateMode = 'today'; st.sign.date = today; }
    const pics = { raw: null, photo: null, sign: null };
    const blank = () => !Object.values(st.head).some(clean) && !st.photo && !st.sign.img && !st.sections.some(s => typeof s.v === 'string' ? clean(s.v) : s.v.some(r => (s.kind === 'kv' ? [r[1]] : r).some(clean)));
    const sampleState = () => {
      const S = SAMPLE[type], s = { ...fresh(), heading: st.heading, style: st.style, color: st.color };
      s.head = Object.fromEntries(T.head.map(([k, , ph]) => [k, ph]));
      s.sections.forEach(x => { const v = S[x.id]; if (v) x.v = x.kind === 'kv' ? x.v.map((r, i) => [r[0], v[i] || '']) : v; });
      s.sign = { ...s.sign, on: st.sign.on, place: 'Patna' }; return s;
    };

    // ---- preview
    const prev = h('div', { class: 'bio-prev' }), info = h('p', { class: 'note bio-info' });
    const render = () => {
      const empty = blank(), s = empty ? sampleState() : st, pages = layout(s, T, canvasMeasure, empty ? null : pics.photo, empty ? null : pics.sign);
      prev.replaceChildren(...pages.map((p, i) => { const c = paint(p, 1.7, pics, empty); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${empty ? 'Sample' : 'Preview'}, page ${i + 1} of ${pages.length}`); return c; }));
      info.textContent = empty ? 'This is a sample. It is replaced as soon as you start typing.' : `${pages.length} A4 page${pages.length > 1 ? 's' : ''}. Empty fields are left out.`;
    };
    const save = AT.debounce(() => { if (blank()) try { localStorage.removeItem('at-' + KEY); } catch { /* private mode */ } else AT.store.set(KEY, st); }, 400);
    const soon = AT.debounce(render, 120), change = () => { soon(); save(); };

    // ---- small form helpers
    const field = (label, value, set, o = {}) => {
      const c = o.area ? h('textarea', { class: 'inp bio-ta', rows: o.area, placeholder: o.ph || '' }) : h('input', { class: 'inp', type: o.type || 'text', placeholder: o.ph || '', autocomplete: o.ac || 'off' });
      c.value = value ?? ''; c.addEventListener('input', () => { set(c.value); change(); });
      return h('label', { class: 'field' + (o.w ? ' wide' : '') }, h('span', null, label), c);
    };
    const bare = (label, value, set, o = {}) => { const c = o.area ? h('textarea', { class: 'inp bio-ta', rows: o.area }) : h('input', { class: 'inp', type: 'text', autocomplete: 'off' }); c.placeholder = o.ph || label; c.setAttribute('aria-label', label); c.value = value ?? ''; c.addEventListener('input', () => { set(c.value); change(); }); return c; };
    const ibtn = (icon, label, fn) => h('button', { class: 'ibtn', type: 'button', 'aria-label': label, title: label, html: ic(icon), onclick: fn });
    const box = (title, icon, open, ...kids) => h('details', { class: 'bio-sec', open }, h('summary', null, h('span', { html: ic(icon) }), h('b', null, title)), h('div', { class: 'bio-in' }, ...kids));
    const filePick = (label, icon, accept, onFile) => { const i = h('input', { type: 'file', accept, hidden: true, 'aria-label': label, onchange: async () => { const f = i.files[0]; i.value = ''; if (f) try { await onFile(f); } catch (e) { AT.toast(e.user ? e.message : 'This picture could not be opened. Try a JPG or PNG.', 'err'); } } }); return h('span', null, i, btn(label, icon, () => i.click())); };

    // ---- photo
    const photoBox = h('div');
    const drawPhoto = () => {
      pics.photo = pics.raw && st.photo ? cropPhoto(pics.raw, st.photo) : null;
      const pick = filePick(st.photo ? 'Change photo' : 'Add photo (optional)', 'image-plus', 'image/*,.heic,.heif', async f => {
        const im = await AT.loadImage(f), k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight)), c = AT.scaleImage(im, im.naturalWidth * k, im.naturalHeight * k);
        const flat = AT.canvas(c.width, c.height), x = flat.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, flat.width, flat.height); x.drawImage(c, 0, 0);
        st.photo = { src: flat.toDataURL('image/jpeg', 0.88), zoom: 1, x: 50, y: 30 }; pics.raw = flat; drawPhoto(); change();
      });
      const kids = [h('div', { class: 'row' }, pick, st.photo ? btn('Remove', 'trash-2', () => { st.photo = null; pics.raw = null; drawPhoto(); change(); }) : null)];
      if (st.photo && pics.raw) {
        const thumb = h('div', { class: 'bio-thumb' }), show = () => { pics.photo = cropPhoto(pics.raw, st.photo); thumb.replaceChildren(pics.photo); };
        const slider = (l, k, min, max, step) => h('label', { class: 'field' }, h('span', null, l), h('input', { type: 'range', min, max, step, value: String(st.photo[k]), oninput: e => { st.photo[k] = +e.target.value; show(); change(); } }));
        show(); kids.push(h('div', { class: 'bio-photo' }, thumb, h('div', { class: 'grow' }, slider('Zoom', 'zoom', '1', '3', '0.05'), slider('Move left or right', 'x', '0', '100', '1'), slider('Move up or down', 'y', '0', '100', '1'))));
      }
      photoBox.replaceChildren(...kids);
    };

    // ---- sections
    const secBox = h('div');
    const rowsEditor = (s, one, blankRow, addLabel) => {
      const list = h('div');
      const draw = () => list.replaceChildren(...s.v.map((r, i) => one(r, ibtn('trash-2', 'Remove', () => { s.v.splice(i, 1); draw(); change(); }))), btn(addLabel, 'plus', () => { s.v.push(blankRow()); draw(); change(); const inp = $$('.inp', list); inp[inp.length - (s.kind === 'kv' ? 2 : 4)]?.focus(); }));
      draw(); return list;
    };
    const ICON = { text: 'text-quote', kv: 'list', table: 'grid-3x3', jobs: 'briefcase-business', list: 'sparkles' };
    const editor = s => {
      if (s.kind === 'text') return bare(s.title, s.v, v => { s.v = v; }, { area: 4, ph: 'Write here. Press Enter for a new line.' });
      if (s.kind === 'list') return bare(s.title, s.v, v => { s.v = v; }, { area: 2, ph: 'Separate with commas' });
      if (s.kind === 'kv') return rowsEditor(s, (r, del) => h('div', { class: 'bio-kv' }, bare('Label', r[0], v => { r[0] = v; }), bare(r[0] || 'Value', r[1], v => { r[1] = v; }, { ph: 'Type here' }), del), () => ['', ''], 'Add a line');
      if (s.kind === 'table') return rowsEditor(s, (r, del) => h('div', { class: 'bio-card' }, h('div', { class: 'bio-4' }, ...s.cols.map((c, i) => bare(c, r[i], v => { r[i] = v; }))), del), () => ['', '', '', ''], 'Add a qualification');
      return rowsEditor(s, (r, del) => h('div', { class: 'bio-card' }, h('div', { class: 'bio-4' }, bare(s.id === 'pro' ? 'Project name' : 'Job title', r[0], v => { r[0] = v; }), bare(s.id === 'pro' ? 'Course, team or link' : 'Company, city', r[1], v => { r[1] = v; }), bare('Dates, e.g. Jun 2023 – Present', r[2], v => { r[2] = v; }), bare('What you did (one point per line)', r[3], v => { r[3] = v; }, { area: 3 })), del), () => ['', '', '', ''], s.id === 'pro' ? 'Add a project' : 'Add a job');
    };
    const drawSections = openId => {
      secBox.replaceChildren(...st.sections.map((s, i) => {
        const move = d => { const j = i + d; if (j < 0 || j >= st.sections.length) return; st.sections.splice(j, 0, st.sections.splice(i, 1)[0]); drawSections(s.id); change(); };
        const el = box(s.title || 'Section', ICON[s.kind], openId === s.id,
          h('div', { class: 'row bio-bar' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.on, onchange: e => { s.on = e.target.checked; el.classList.toggle('off', !s.on); change(); } }), 'Show'), h('span', { class: 'grow' }),
            ibtn('arrow-up', 'Move section up', () => move(-1)), ibtn('arrow-down', 'Move section down', () => move(1)), s.custom ? ibtn('trash-2', 'Delete section', () => { st.sections.splice(i, 1); drawSections(); change(); }) : null),
          h('label', { class: 'field bio-title' }, h('span', null, 'Section heading'), bare('Section heading', s.title, v => { s.title = v; el.querySelector('summary b').textContent = v || 'Section'; })), editor(s));
        el.classList.toggle('off', !s.on); return el;
      }), btn('Add your own section', 'plus', () => { const s = { id: 'x' + Date.now(), kind: 'text', title: 'New Section', v: '', on: true, custom: true }; st.sections.push(s); drawSections(s.id); change(); }));
    };

    // ---- signature, date and place
    const signBox = h('div');
    const drawSign = () => {
      const setSign = c => { if (!c) return AT.toast('No signature found in this picture. Use dark ink on white paper.', 'err'); pics.sign = c; st.sign.img = c.toDataURL('image/png'); if (!st.sign.on) st.sign.on = true; drawSign(); change(); };
      const pad = h('canvas', { class: 'bio-pad', width: 900, height: 300, 'aria-label': 'Draw your signature here' }), x = pad.getContext('2d'); let drawn = false, pen = false;
      const pos = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * 900 / r.width, (e.clientY - r.top) * 300 / r.height]; };
      x.lineWidth = 6; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#0b1f66';
      pad.addEventListener('pointerdown', e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); pen = drawn = true; x.beginPath(); x.moveTo(...pos(e)); });
      pad.addEventListener('pointermove', e => { if (pen) { x.lineTo(...pos(e)); x.stroke(); } }); for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, () => { pen = false; });
      const padBox = h('div', { hidden: true }, pad, h('div', { class: 'row' }, btn('Use this signature', 'check', () => drawn ? setSign(inkOnly(pad)) : AT.toast('Draw your signature first', 'err'), 'btn btn-s btn-p'), btn('Clear', 'eraser', () => { x.clearRect(0, 0, 900, 300); drawn = false; })));
      // Today's date follows the calendar on every visit; a custom date stays as chosen; blank leaves a line to fill in by hand.
      const dateF = AT.fields([
        { n: 'dateMode', t: 'seg', l: 'Date', v: st.sign.dateMode, w: 1, o: [['today', 'Today’s date'], ['custom', 'Custom date'], ['blank', 'Leave blank']] },
        { n: 'date', t: 'date', l: 'Choose the date', v: st.sign.date, w: 1, show: o => o.dateMode === 'custom' },
      ], o => { st.sign.dateMode = o.dateMode; st.sign.date = o.dateMode === 'today' ? today : o.date; change(); });
      const inner = h('div', { hidden: !st.sign.on },
        h('div', { class: 'row', style: { margin: '10px 0' } }, filePick(st.sign.img ? 'Change signature' : 'Upload signature', 'upload', 'image/*,.heic,.heif', async f => setSign(inkOnly(await AT.loadImage(f), true))), btn('Draw signature', 'pen-line', () => { padBox.hidden = !padBox.hidden; }), st.sign.img ? btn('Remove', 'trash-2', () => { st.sign.img = null; pics.sign = null; drawSign(); change(); }) : null),
        padBox, st.sign.img ? h('div', { class: 'bio-sig' }, h('img', { src: st.sign.img, alt: 'Your signature' })) : h('p', { class: 'note' }, 'A photo of your signature on white paper works; the paper is removed. With no signature, a line is left so you can sign the printed page by hand.'),
        dateF.el, h('div', { class: 'opts' }, field('Place', st.sign.place, v => { st.sign.place = v; }, { ph: 'Patna', w: 1 }), field('Declaration (leave empty to skip it)', st.sign.decl, v => { st.sign.decl = v; }, { area: 2, w: 1 })));
      signBox.replaceChildren(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.sign.on, onchange: e => { st.sign.on = e.target.checked; inner.hidden = !st.sign.on; change(); } }), 'Add signature, date and place at the end'), inner);
    };

    // ---- downloads
    const fileName = ext => `${clean(st.head.name).replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'My'}-${T.file}.${ext}`;
    const ready = () => { if (blank()) { AT.toast('Fill in your details first. The sample is only an example.', 'err'); return false; } return true; };
    const PRINT = 200 / 72;                                             // 200 dpi for page images
    async function pdf() {
      if (!ready()) return;
      const doc = await AT.newPdf(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const map = s => s.replace(/₹\s?/g, 'Rs. ').replace(/[\u2010\u2011]/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' '), can = s => { try { font.encodeText(map(s)); return true; } catch { return false; } };
      const shown = layout(st, T, canvasMeasure, pics.photo, pics.sign), plain = shown.every(p => p.every(o => o.t !== 'text' || can(o.s)));
      doc.setTitle(`${clean(st.head.name)} ${T.file.replace('-', ' ')}`.trim()); if (clean(st.head.name)) doc.setAuthor(clean(st.head.name));
      const bytes = async (c, type, q) => new Uint8Array(await (await AT.toBlob(c, type, q)).arrayBuffer());
      if (plain) {
        const wd = (s, size, b) => (b ? bold : font).widthOfTextAtSize(map(s), size), col = c => PDFLib.rgb(...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));
        const im = { photo: pics.photo && await doc.embedJpg(await bytes(pics.photo, 'image/jpeg', 0.92)), sign: pics.sign && await doc.embedPng(await bytes(pics.sign, 'image/png')) };
        for (const ops of layout(st, T, wd, pics.photo, pics.sign)) {
          const pg = doc.addPage([W, H]);
          for (const o of ops) {
            if (o.t === 'rect') pg.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: col(o.c) });
            else if (o.t === 'box') pg.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, borderColor: col(o.c), borderWidth: o.lw });
            else if (o.t === 'img') pg.drawImage(im[o.src], { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h });
            else pg.drawText(map(o.s), { x: o.x, y: H - o.y, size: o.size, font: o.b ? bold : font, color: col(o.c) });
          }
        }
      } else for (const ops of shown) doc.addPage([W, H]).drawImage(await doc.embedJpg(await bytes(paint(ops, PRINT, pics), 'image/jpeg', 0.9)), { x: 0, y: 0, width: W, height: H });
      AT.download(await AT.savePdf(doc), fileName('pdf')); AT.track();
      AT.toast('PDF downloaded');
    }
    async function jpg() {
      if (!ready()) return;
      const pages = layout(st, T, canvasMeasure, pics.photo, pics.sign), out = [];
      for (const [i, p] of pages.entries()) out.push({ name: fileName('jpg').replace(/\.jpg$/, pages.length > 1 ? `-${i + 1}.jpg` : '.jpg'), blob: await AT.toBlob(paint(p, PRINT, pics), 'image/jpeg', 0.92) });
      if (out.length > 1) AT.download(await AT.zip(out), fileName('zip')); else AT.download(out[0].blob, out[0].name);
      AT.track(); AT.toast('Picture downloaded');
    }
    const errBox = h('div'), run = fn => async e => { const b = e.currentTarget; b.disabled = true; errBox.replaceChildren(); try { await fn(); } catch (x) { AT.showError(errBox, x); } finally { b.disabled = false; } };

    // ---- page
    const form = h('div', { class: 'bio-form' });
    function build() {
      const look = AT.fields([
        { n: 'style', t: 'seg', l: 'Design', v: st.style, o: [['classic', 'Classic'], ['modern', 'Modern'], ['border', 'Border']] },
        { n: 'color', t: 'color', l: 'Colour', v: st.color },
        { n: 'heading', t: 'text', l: 'Heading at the top (optional)', v: st.heading, ph: T.heading || 'RESUME', w: 1 },
      ], o => { Object.assign(st, o); change(); });
      const AC = { name: 'name', phone: 'tel', email: 'email', address: 'street-address' };
      drawPhoto(); drawSections(T.sections().find(s => s.id === 'per' || s.id === 'exp').id); drawSign();
      form.replaceChildren(look.el,
        box('Name, contact and photo', 'contact', true, h('div', { class: 'opts' }, ...T.head.map(([k, l, ph]) => field(l, st.head[k], v => { st.head[k] = v; }, { ph, ac: AC[k], w: k === 'address' && type === 'biodata' }))), photoBox),
        secBox, box('Signature, date and place', 'signature', T.sign, signBox),
        h('p', { class: 'note' }, 'Your details are saved in this browser so you can come back and edit them. On a shared or cyber café computer, press Clear all when you finish. ',
          btn('Clear all', 'trash-2', () => { if (!confirm('Delete everything you typed here, including the photo and signature?')) return; st = fresh(); pics.raw = pics.photo = pics.sign = null; try { localStorage.removeItem('at-' + KEY); } catch { /* private mode */ } build(); render(); }, 'btn btn-s btn-d')));
    }
    build();
    root.replaceChildren(h('div', { class: 'two bio' }, form, h('div', { class: 'bio-side' }, h('div', { class: 'lbl' }, 'Preview'), prev, info)),
      h('div', { class: 'actbar stick' }, btn('Download PDF', 'download', run(pdf), 'btn btn-p btn-lg'), btn('Download JPG', 'image', run(jpg), 'btn btn-lg')), errBox);
    render();
    (async () => {                                                      // saved pictures load after the page is usable
      try { if (st.photo) { pics.raw = await toImg(st.photo.src); drawPhoto(); } } catch { st.photo = null; drawPhoto(); }
      try { if (st.sign.img) { const i = await toImg(st.sign.img), c = AT.canvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); pics.sign = c; } } catch { st.sign.img = null; drawSign(); }
      if (st.photo || st.sign.img) render();
    })();
  }
  AT.tool('biodata-maker', root => maker(root, JSON.parse(root.dataset.defaults || '{}').type || 'biodata'));
  AT.tool('resume-maker', root => maker(root, 'resume'));
  AT.tool('cv-maker', root => maker(root, 'cv'));
})();
