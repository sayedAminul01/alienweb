/* AlienWeb calculators & converters — instant results, nothing leaves the browser. */
(() => {
  'use strict';
  const { h, ic, $$ } = AT;
  const btn = (label, icon, onclick, cls = 'btn') => h('button', { class: cls, type: 'button', html: (icon ? ic(icon) + ' ' : '') + AT.esc(label), onclick });
  const CURS = [['USD', '$ US Dollar'], ['EUR', '€ Euro'], ['GBP', '£ British Pound'], ['INR', '₹ Indian Rupee'], ['JPY', '¥ Japanese Yen'], ['CNY', '¥ Chinese Yuan'], ['AUD', 'A$ Australian Dollar'], ['CAD', 'C$ Canadian Dollar'], ['AED', 'AED UAE Dirham'], ['SAR', 'SAR Saudi Riyal'],
    ['SGD', 'S$ Singapore Dollar'], ['ZAR', 'R South African Rand'], ['NGN', '₦ Nigerian Naira'], ['KES', 'KSh Kenyan Shilling'], ['PKR', '₨ Pakistani Rupee'], ['BDT', '৳ Bangladeshi Taka'], ['PHP', '₱ Philippine Peso'], ['IDR', 'Rp Indonesian Rupiah'], ['MYR', 'RM Malaysian Ringgit'],
    ['BRL', 'R$ Brazilian Real'], ['MXN', 'MX$ Mexican Peso'], ['KRW', '₩ South Korean Won'], ['TRY', '₺ Turkish Lira'], ['CHF', 'CHF Swiss Franc'], ['SEK', 'kr Swedish Krona'], ['NZD', 'NZ$ New Zealand Dollar'], ['', 'No currency symbol']];
  const REGION_CUR = { IN: 'INR', US: 'USD', GB: 'GBP', AU: 'AUD', CA: 'CAD', AE: 'AED', SA: 'SAR', SG: 'SGD', ZA: 'ZAR', NG: 'NGN', KE: 'KES', PK: 'PKR', BD: 'BDT', PH: 'PHP', ID: 'IDR', MY: 'MYR', BR: 'BRL', MX: 'MXN', JP: 'JPY', CN: 'CNY', KR: 'KRW', TR: 'TRY', CH: 'CHF', SE: 'SEK', NZ: 'NZD' };
  const defCur = () => { const s = AT.store.get('cur'); if (s != null) return s; const l = navigator.language || 'en-US', r = (l.split('-')[1] || '').toUpperCase(); return REGION_CUR[r] || (/^(de|fr|es|it|nl|pt|fi|el|sk|sl|et|lv|lt|ga|mt)/.test(l) ? 'EUR' : /^hi|^bn|^ta|^te|^mr/.test(l) ? 'INR' : 'USD'); };
  const money = (v, cur, dp = 2) => { if (!Number.isFinite(v)) return '—'; try { return cur ? new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: cur, maximumFractionDigits: cur === 'JPY' || cur === 'KRW' ? 0 : dp }).format(v) : AT.fmt(v, dp); } catch { return AT.fmt(v, dp); } };
  const pct = (v, dp = 2) => Number.isFinite(v) ? `${AT.fmt(v, dp)}%` : '—';
  const nfmt = v => { if (!Number.isFinite(v)) return '—'; const a = Math.abs(v); if (a !== 0 && (a < 1e-6 || a >= 1e15)) return v.toExponential(6).replace(/\.?0+e/, 'e'); return (+v.toPrecision(12)).toLocaleString(undefined, { maximumFractionDigits: 10 }); };
  const stat = (l, v, hl, sub) => h('div', { class: 'stat' + (hl ? ' hl' : '') }, h('b', null, v), h('span', null, l), sub ? h('div', { class: 'muted', style: { fontSize: '12px' } }, sub) : null);
  const table = (head, rows) => h('div', { class: 'tblwrap', style: { marginTop: '14px' } }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ...head.map(x => h('th', null, x)))), h('tbody', null, ...rows.map(r => h('tr', null, ...r.map(c => h('td', { class: 'num' }, c)))))));
  const csv = rows => rows.map(r => r.map(c => /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n');

  /** Inputs on the left, live results on the right. */
  function calc(root, { fields, compute, cur = false, below }) {
    root.replaceChildren();
    const curF = cur ? AT.fields([{ n: 'cur', t: 'select', l: 'Currency', v: defCur(), o: CURS }], v => { AT.store.set('cur', v.cur); run(); }) : null;
    const f = AT.fields(fields, () => { run(); touched = true; });
    const out = h('div', { class: 'stats', style: { marginTop: 0 }, 'aria-live': 'polite' }), extra = h('div'), wide = h('div');
    root.append(h('div', { class: 'two' }, h('div', null, f.el, curF ? curF.el : ''), h('div', null, out, extra)), wide, below || '');
    let touched = false, tracked = false;
    const run = AT.debounce(() => {
      const o = { ...f.get(), cur: curF ? curF.get().cur : '' };
      try { const r = compute(o, { extra, wide, f }) || []; out.replaceChildren(...r.map(x => x.nodeType ? x : stat(...x))); if (touched && !tracked) { tracked = true; AT.track(); } }
      catch (e) { out.replaceChildren(h('div', { class: 'note', style: { gridColumn: '1/-1' } }, e.message)); extra.replaceChildren(); wide.replaceChildren(); }
    }, 60);
    run();
    return { f, run };
  }
  const donut = (parts) => { let acc = 0; const total = parts.reduce((a, p) => a + p[1], 0) || 1; const stops = parts.map(([, v, c]) => { const s = acc / total * 360; acc += v; return `${c} ${s}deg ${acc / total * 360}deg`; }).join(','); return h('div', { style: { display: 'flex', gap: '16px', alignItems: 'center', margin: '14px 0', flexWrap: 'wrap' } }, h('div', { 'aria-hidden': 'true', style: { width: '120px', height: '120px', borderRadius: '50%', background: `conic-gradient(${stops})`, WebkitMask: 'radial-gradient(circle 36px, transparent 98%, #000 100%)', mask: 'radial-gradient(circle 36px, transparent 98%, #000 100%)' } }), h('div', null, ...parts.map(([l, v, c]) => h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '4px 0' } }, h('i', { style: { width: '12px', height: '12px', borderRadius: '3px', background: c } }), `${l}: ${Math.round(v / total * 100)}%`)))); };
  const C1 = 'var(--brand)', C2 = '#f59e0b';

  // ================================================================ LOAN EMI
  AT.tool('loan-emi-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'amt', t: 'number', l: 'Loan amount', v: 500000, min: 0 }, { n: 'rate', t: 'number', l: 'Interest rate (% per year)', v: 8.5, min: 0, step: 'any' },
      { n: 'ten', t: 'number', l: 'Loan tenure', v: 20, min: 1 }, { n: 'unit', t: 'seg', l: 'Tenure in', v: 'y', o: [['y', 'Years'], ['m', 'Months']] },
      { n: 'pre', t: 'number', l: 'Extra payment per month (optional)', v: 0, min: 0, hint: 'See how much interest you save by prepaying' }, { n: 'start', t: 'month', l: 'First EMI month (optional)', v: '' },
    ],
    compute(o, { extra, wide }) {
      const P = +o.amt, n = Math.round(o.unit === 'y' ? o.ten * 12 : o.ten), r = o.rate / 1200, xp = Math.max(0, +o.pre || 0);
      if (!(P > 0) || !(n > 0)) throw new Error('Enter a loan amount and a tenure to see your EMI.');
      if (n > 1200) throw new Error('Tenure is too long (max 100 years).');
      const emi = r ? P * r * (1 + r) ** n / ((1 + r) ** n - 1) : P / n, baseInt = emi * n - P;
      let bal = P, m = 0, ti = 0; const rows = [];
      while (bal > 0.005 && m < 1200) { const int = bal * r, prin = Math.min(bal, emi - int + xp); bal -= prin; ti += int; m++; rows.push([m, prin + int, prin, int, Math.max(0, bal)]); }
      const [sy, sm] = o.start ? o.start.split('-').map(Number) : [0, 0], label = i => sy ? new Date(sy, sm - 1 + i, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : `Month ${i + 1}`;
      const years = []; for (let i = 0; i < rows.length; i += 12) { const ch = rows.slice(i, i + 12); years.push([sy ? new Date(sy, sm - 1 + i, 1).getFullYear() + (sm > 1 ? '–' + String(new Date(sy, sm - 1 + i + 11, 1).getFullYear()).slice(2) : '') : `Year ${i / 12 + 1}`, money(ch.reduce((a, x) => a + x[2], 0), o.cur), money(ch.reduce((a, x) => a + x[3], 0), o.cur), money(ch[ch.length - 1][4], o.cur)]); }
      extra.replaceChildren(donut([['Principal', P, C1], ['Interest', ti, C2]]), xp ? h('div', { class: 'okmsg' }, ic('trending-down'), ` Paying ${money(xp, o.cur)} extra each month saves ${money(baseInt - ti, o.cur)} interest and ends the loan ${n - m} months early.`) : '');
      wide.replaceChildren(h('div', { class: 'row', style: { marginTop: '18px' } }, h('b', null, 'Amortization schedule'), btn('Download monthly schedule (CSV)', 'download', () => AT.download(new Blob([csv([['Month', 'Payment', 'Principal', 'Interest', 'Balance'], ...rows.map((x, i) => [label(i), x[1].toFixed(2), x[2].toFixed(2), x[3].toFixed(2), x[4].toFixed(2)])])], { type: 'text/csv' }), 'emi-schedule.csv'), 'btn btn-s')),
        table(['Period', 'Principal paid', 'Interest paid', 'Balance'], years));
      return [['Monthly EMI', money(emi + xp, o.cur), 1, xp ? `${money(emi, o.cur)} + ${money(xp, o.cur)} extra` : null], ['Total interest', money(ti, o.cur)], ['Total payment', money(P + ti, o.cur)], ['Number of payments', `${m} months`, 0, `${Math.floor(m / 12)} y ${m % 12} m`]];
    },
  }));

  // ================================================================ COMPOUND INTEREST
  AT.tool('compound-interest-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'p', t: 'number', l: 'Initial investment', v: 10000, min: 0 }, { n: 'c', t: 'number', l: 'Monthly contribution', v: 500, min: 0 },
      { n: 'rate', t: 'number', l: 'Annual interest rate (%)', v: 7, step: 'any' }, { n: 'y', t: 'number', l: 'Years', v: 15, min: 1, max: 100 },
      { n: 'inc', t: 'number', l: 'Increase contribution each year (%)', v: 0, min: 0, step: 'any', hint: 'e.g. a yearly step-up SIP' },
      { n: 'infl', t: 'number', l: 'Inflation rate (%)', v: 2.5, min: 0, max: 50, step: 'any', hint: 'Shows the balance in today’s money. Use 0 to hide.' },
      { n: 'freq', t: 'select', l: 'Compounding', v: '12', o: [['1', 'Yearly'], ['2', 'Half-yearly'], ['4', 'Quarterly'], ['12', 'Monthly'], ['365', 'Daily'], ['c', 'Continuously']] },
    ],
    compute(o, { extra, wide }) {
      const Y = Math.min(100, Math.round(+o.y)), r = o.rate / 100; if (!(Y > 0)) throw new Error('Enter the number of years.');
      const mr = o.freq === 'c' ? Math.exp(r / 12) - 1 : (1 + r / +o.freq) ** (+o.freq / 12) - 1;
      let bal = +o.p || 0, dep = bal, c = +o.c || 0; const rows = [];
      for (let m = 1; m <= Y * 12; m++) { bal = bal * (1 + mr) + c; dep += c; if (m % 12 === 0) { rows.push([m / 12, dep, bal - dep, bal]); c *= 1 + (+o.inc || 0) / 100; } }
      const max = rows[rows.length - 1][3] || 1, inf = Math.max(0, +o.infl || 0) / 100, real = (b, y) => b / (1 + inf) ** y;
      rows.forEach(rw => rw.push(real(rw[3], rw[0])));
      extra.replaceChildren(donut([['Deposits', dep, C1], ['Interest', Math.max(0, bal - dep), C2]]));
      wide.replaceChildren(h('p', { class: 'lbl', style: { margin: '18px 0 8px' } }, 'Growth by year'),
        h('div', { style: { display: 'flex', alignItems: 'flex-end', gap: '2px', height: '160px', padding: '8px', background: 'var(--bg2)', borderRadius: '12px' }, 'aria-hidden': 'true' }, ...rows.map(([y, d, i, b]) => h('div', { title: `Year ${y}: ${money(b, o.cur)}`, style: { flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' } }, h('div', { style: { height: Math.max(0, i) / max * 100 + '%', background: C2, borderRadius: '3px 3px 0 0' } }), h('div', { style: { height: d / max * 100 + '%', background: C1 } })))),
        h('div', { class: 'row', style: { marginTop: '18px' } }, h('b', null, 'Year-by-year table'), btn('Download table (CSV)', 'download', () => AT.download(new Blob([csv([['Year', 'Total deposits', 'Interest earned', 'Balance', ...(inf ? ['Real value (today’s money)'] : [])], ...rows.map(([y, d, i, b, rv]) => [y, d.toFixed(2), i.toFixed(2), b.toFixed(2), ...(inf ? [rv.toFixed(2)] : [])])])], { type: 'text/csv' }), 'compound-interest.csv'), 'btn btn-s')),
        table(['Year', 'Total deposits', 'Interest earned', 'Balance', ...(inf ? ['Real (today’s money)'] : [])], rows.map(([y, d, i, b, rv]) => [y, money(d, o.cur), money(i, o.cur), money(b, o.cur), ...(inf ? [money(rv, o.cur)] : [])])));
      return [['Future value', money(bal, o.cur), 1], ['Total deposits', money(dep, o.cur)], ['Interest earned', money(bal - dep, o.cur)], inf ? ['In today’s money', money(real(bal, Y), o.cur), 0, `after ${AT.fmt(inf * 100, 2)}% yearly inflation`] : null, ['Effective annual rate', pct(((1 + mr) ** 12 - 1) * 100, 3)]].filter(Boolean);
    },
  }));

  // ================================================================ GST / VAT
  AT.tool('gst-vat-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'amt', t: 'number', l: 'Amount', v: 1000, min: 0, step: 'any' }, { n: 'mode', t: 'seg', l: 'Calculation', v: 'add', o: [['add', 'Add tax (exclusive)'], ['rem', 'Remove tax (inclusive)']] },
      { n: 'rate', t: 'select', l: 'Tax rate', v: '18', o: [['5', '5% (GST India)'], ['18', '18% (GST India, standard)'], ['40', '40% (GST India, luxury & sin goods)'], ['3', '3% (GST India, gold & silver)'], ['20', '20% (VAT UK, FR)'], ['19', '19% (VAT DE)'], ['21', '21% (VAT NL, ES)'], ['22', '22% (VAT IT)'], ['12', '12% (old GST slab)'], ['28', '28% (old GST slab, tobacco)'], ['10', '10%'], ['15', '15%'], ['c', 'Custom…']] },
      { n: 'custom', t: 'number', l: 'Custom rate (%)', v: 7.5, step: 'any', show: v => v.rate === 'c' },
    ],
    compute(o, { extra }) {
      const a = +o.amt, rate = o.rate === 'c' ? +o.custom : +o.rate; if (!(a >= 0) || !(rate >= 0)) throw new Error('Enter an amount and a tax rate.');
      const net = o.mode === 'add' ? a : a / (1 + rate / 100), tax = net * rate / 100, gross = net + tax;
      extra.replaceChildren(h('dl', { class: 'kv txt', style: { marginTop: '14px' } }, h('dt', null, 'CGST + SGST (India, intra-state)'), h('dd', null, `${money(tax / 2, o.cur)} + ${money(tax / 2, o.cur)} (${rate / 2}% each)`), h('dt', null, 'IGST (India, inter-state)'), h('dd', null, `${money(tax, o.cur)} (${rate}%)`)));
      return [['Net amount (before tax)', money(net, o.cur)], [`Tax (${rate}%)`, money(tax, o.cur), 0], ['Gross amount (incl. tax)', money(gross, o.cur), 1]];
    },
  }));

  // ================================================================ DISCOUNT
  AT.tool('discount-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'mode', t: 'seg', l: 'I want to find', v: 'sale', o: [['sale', 'The sale price'], ['orig', 'The original price']] },
      { n: 'price', t: 'number', l: 'Original price', v: 2499, min: 0, step: 'any', show: v => v.mode !== 'orig' }, { n: 'type', t: 'seg', l: 'Discount type', v: 'pct', o: [['pct', 'Percent off'], ['amt', 'Amount off']], show: v => v.mode !== 'orig' },
      { n: 'd', t: 'number', l: 'Discount', v: 30, min: 0, step: 'any', show: v => v.mode !== 'orig' }, { n: 'd2', t: 'number', l: 'Extra discount % (optional, applied after)', v: 0, min: 0, max: 100, step: 'any', show: v => v.mode !== 'orig' },
      { n: 'tax', t: 'number', l: 'Sales tax / VAT % (optional)', v: 0, min: 0, step: 'any', show: v => v.mode !== 'orig' },
      { n: 'sale', t: 'number', l: 'Sale price (what you paid)', v: 80, min: 0, step: 'any', show: v => v.mode === 'orig' },
      { n: 'bp', t: 'number', l: 'Discount (%)', v: 20, min: 0, max: 99.99, step: 'any', show: v => v.mode === 'orig' },
    ],
    compute(o) {
      if (o.mode === 'orig') {
        const sp = +o.sale, d = +o.bp; if (!(sp > 0)) throw new Error('Enter the sale price.'); if (!(d >= 0 && d < 100)) throw new Error('Enter a discount below 100%.');
        const orig = sp / (1 - d / 100);
        return [['Original price', money(orig, o.cur), 1, `before ${AT.fmt(d, 2)}% off`], ['You saved', money(orig - sp, o.cur)], ['Sale price', money(sp, o.cur)]];
      }
      const p = +o.price; if (!(p > 0)) throw new Error('Enter the original price.');
      let s = o.type === 'pct' ? p * (1 - Math.min(100, +o.d) / 100) : Math.max(0, p - +o.d); s *= 1 - Math.min(100, +o.d2 || 0) / 100;
      const save = p - s, taxed = s * (1 + (+o.tax || 0) / 100);
      return [['Final price', money(o.tax > 0 ? taxed : s, o.cur), 1, o.tax > 0 ? `${money(s, o.cur)} + ${o.tax}% tax` : null], ['You save', money(save, o.cur)], ['Total discount', pct(save / p * 100)]];
    },
  }));

  // ================================================================ PERCENTAGE
  AT.tool('percentage-calculator', root => {
    root.replaceChildren();
    const inp = (v, l) => h('input', { class: 'inp', type: 'number', step: 'any', inputmode: 'decimal', value: v, 'aria-label': l, style: { width: '110px', display: 'inline-block', minHeight: '40px', margin: '0 4px' } });
    const CARDS = [
      [['What is', 'p:10', '% of', 'n:250', '?'], v => nfmt(v.p / 100 * v.n)],
      [['', 'a:45', 'is what percent of', 'b:180', '?'], v => pct(v.a / v.b * 100, 4)],
      [['Percentage change from', 'a:80', 'to', 'b:100'], v => { const c = (v.b - v.a) / Math.abs(v.a) * 100; return Number.isFinite(c) ? `${c >= 0 ? '▲ +' : '▼ '}${AT.fmt(c, 4)}%` : '—'; }],
      [['', 'a:30', 'is', 'p:20', '% of what number?'], v => nfmt(v.a / (v.p / 100))],
      [['Percentage difference between', 'a:40', 'and', 'b:60'], v => pct(Math.abs(v.a - v.b) / ((v.a + v.b) / 2) * 100, 4)],
      [['Increase', 'n:500', 'by', 'p:15', '%'], v => `${nfmt(v.n * (1 + v.p / 100))}  (decrease: ${nfmt(v.n * (1 - v.p / 100))})`],
    ];
    for (const [parts, fn] of CARDS) {
      const ins = {}, res = h('div', { class: 'big-out', style: { fontSize: '22px', padding: '10px', marginTop: '10px' }, 'aria-live': 'polite' });
      const line = h('div', { style: { fontSize: '17px', lineHeight: 2.4 } }, ...parts.map(p => { const m = /^(\w+):(.*)$/.exec(p); if (!m) return p ? ` ${p} ` : ''; const el = inp(m[2], m[1]); ins[m[1]] = el; return el; }));
      const upd = () => { const v = Object.fromEntries(Object.entries(ins).map(([k, el]) => [k, AT.num(el.value, NaN)])); res.textContent = Object.values(v).some(Number.isNaN) ? '—' : fn(v); };
      Object.values(ins).forEach(el => el.addEventListener('input', () => { upd(); AT.track(); }));
      root.append(h('div', { class: 'stat', style: { marginBottom: '14px', padding: '16px' } }, line, res)); upd();
    }
  });

  // ================================================================ AGE
  const parseD = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayN = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
  const ymd = (a, b) => { let y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate(); if (d < 0) { m--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); } if (m < 0) { y--; m += 12; } return [y, m, d]; };
  const plural = (n, w) => `${AT.fmt(n, 0)} ${w}${n === 1 ? '' : 's'}`;
  const ZOD = [[120, 'Capricorn ♑'], [219, 'Aquarius ♒'], [320, 'Pisces ♓'], [420, 'Aries ♈'], [521, 'Taurus ♉'], [621, 'Gemini ♊'], [722, 'Cancer ♋'], [823, 'Leo ♌'], [923, 'Virgo ♍'], [1023, 'Libra ♎'], [1122, 'Scorpio ♏'], [1222, 'Sagittarius ♐'], [1232, 'Capricorn ♑']];
  AT.tool('age-calculator', root => calc(root, {
    fields: [{ n: 'dob', t: 'date', l: 'Date of birth', v: '2000-01-01' }, { n: 'at', t: 'date', l: 'Age on this date', v: iso(new Date()) }],
    compute(o, { extra }) {
      const a = parseD(o.dob), b = parseD(o.at) || new Date(); if (!a) throw new Error('Enter a date of birth.'); if (a > b) throw new Error('The date of birth is after the “age on” date.');
      const [y, m, d] = ymd(a, b), days = dayN(b) - dayN(a);
      let nb = new Date(b.getFullYear(), a.getMonth(), a.getDate()); if (a.getMonth() === 1 && a.getDate() === 29 && nb.getMonth() !== 1) nb = new Date(b.getFullYear(), 1, 28); if (dayN(nb) < dayN(b)) nb = new Date(b.getFullYear() + 1, a.getMonth(), Math.min(a.getDate(), new Date(b.getFullYear() + 1, a.getMonth() + 1, 0).getDate()));
      const until = dayN(nb) - dayN(b), md = (a.getMonth() + 1) * 100 + a.getDate(), zod = ZOD.find(z => md < z[0])[1];
      extra.replaceChildren(h('dl', { class: 'kv txt', style: { marginTop: '14px' } }, h('dt', null, 'Born on a'), h('dd', null, a.toLocaleDateString(undefined, { weekday: 'long' })), h('dt', null, 'Next birthday'), h('dd', null, until === 0 ? '🎉 Today! Happy birthday!' : `${nb.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} — in ${plural(until, 'day')} (turning ${nb.getFullYear() - a.getFullYear()})`),
        h('dt', null, 'Zodiac sign'), h('dd', null, zod), h('dt', null, 'Total'), h('dd', null, `${plural(y * 12 + m, 'month')} · ${plural(Math.floor(days / 7), 'week')} · ${plural(days, 'day')} · ${AT.fmt(days * 24, 0)} hours`)));
      return [['Age', `${y} years`, 1, `${plural(m, 'month')}, ${plural(d, 'day')}`], ['Total days', AT.fmt(days, 0)], ['Total weeks', AT.fmt(Math.floor(days / 7), 0)], ['Days to birthday', until === 0 ? '🎂 Today' : AT.fmt(until, 0)]];
    },
  }));

  // ================================================================ BMI
  AT.tool('bmi-calculator', root => calc(root, {
    fields: [
      { n: 'u', t: 'seg', l: 'Units', v: /^en-US/.test(navigator.language) ? 'imp' : 'met', o: [['met', 'Metric (kg, cm)'], ['imp', 'US / Imperial (lb, ft)']] },
      { n: 'kg', t: 'number', l: 'Weight (kg)', v: 70, min: 1, step: 'any', show: v => v.u === 'met' }, { n: 'cm', t: 'number', l: 'Height (cm)', v: 175, min: 30, step: 'any', show: v => v.u === 'met' },
      { n: 'lb', t: 'number', l: 'Weight (lb)', v: 154, min: 1, step: 'any', show: v => v.u === 'imp' }, { n: 'ft', t: 'number', l: 'Height (feet)', v: 5, min: 1, show: v => v.u === 'imp' }, { n: 'in', t: 'number', l: 'Height (inches)', v: 9, min: 0, step: 'any', show: v => v.u === 'imp' },
    ],
    compute(o, { extra }) {
      const met = o.u === 'met', kg = met ? +o.kg : +o.lb * 0.45359237, m = met ? +o.cm / 100 : ((+o.ft || 0) * 12 + (+o.in || 0)) * 0.0254;
      if (!(kg > 0) || !(m > 0.3)) throw new Error('Enter your weight and height.');
      const bmi = kg / (m * m), cats = [[16, 'Severely underweight', '#2563eb'], [18.5, 'Underweight', '#0ea5e9'], [25, 'Healthy weight', '#16a34a'], [30, 'Overweight', '#f59e0b'], [35, 'Obese (class I)', '#f97316'], [40, 'Obese (class II)', '#ef4444'], [Infinity, 'Obese (class III)', '#b91c1c']];
      const [, cat, col] = cats.find(c => bmi < c[0]), lo = 18.5 * m * m, hi = 24.9 * m * m, w = v => met ? `${AT.fmt(v, 1)} kg` : `${AT.fmt(v / 0.45359237, 1)} lb`;
      const pos = Math.min(100, Math.max(0, (bmi - 15) / 25 * 100));
      extra.replaceChildren(h('div', { style: { position: 'relative', height: '14px', borderRadius: '99px', margin: '22px 0 6px', background: 'linear-gradient(90deg,#0ea5e9 0 14%,#16a34a 14% 40%,#f59e0b 40% 60%,#f97316 60% 80%,#ef4444 80%)' }, 'aria-hidden': 'true' }, h('span', { style: { position: 'absolute', left: `calc(${pos}% - 8px)`, top: '-5px', width: '16px', height: '24px', borderRadius: '6px', background: 'var(--fg)', border: '3px solid var(--card)' } })),
        h('div', { class: 'row', style: { justifyContent: 'space-between', fontSize: '12px', color: 'var(--muted)' } }, h('span', null, '15'), h('span', null, '18.5'), h('span', null, '25'), h('span', null, '30'), h('span', null, '40')),
        h('p', { class: 'note', html: ic('info') + ' BMI is a screening measure for adults and does not account for muscle mass, age or body shape. Ask a health professional for personal advice.' }));
      const diff = kg < lo ? `Gain ${w(lo - kg)} to reach a healthy BMI` : kg > hi ? `Lose ${w(kg - hi)} to reach a healthy BMI` : 'You are in the healthy range';
      return [h('div', { class: 'stat hl' }, h('b', { style: { color: col } }, AT.fmt(bmi, 1)), h('span', null, 'Your BMI'), h('div', { style: { fontWeight: 700, color: col } }, cat)), ['Healthy weight for your height', `${w(lo)} – ${w(hi)}`], ['Target', diff], ['BMI Prime', AT.fmt(bmi / 25, 2)]];
    },
  }));

  // ================================================================ DATE DIFFERENCE
  const bizDays = (a, b) => { let n = 0; const s = dayN(a), e = dayN(b), dir = s <= e ? 1 : -1; for (let d = s; dir > 0 ? d < e : d > e; d += dir) { const wd = new Date(d * 864e5).getUTCDay(); if (wd && wd !== 6) n++; } return n * dir; };
  AT.tool('date-difference-calculator', root => {
    root.replaceChildren();
    const tabsEl = h('div', { class: 'tabs', role: 'tablist' }), p1 = h('div'), p2 = h('div', { hidden: true });
    for (const [k, l, p] of [['diff', 'Days between dates', p1], ['add', 'Add / subtract days', p2]]) tabsEl.append(h('button', { type: 'button', role: 'tab', class: k === 'diff' ? 'on' : '', onclick: e => { $$('button', tabsEl).forEach(b => b.classList.toggle('on', b === e.currentTarget)); p1.hidden = p !== p1; p2.hidden = p !== p2; } }, l));
    root.append(tabsEl, p1, p2);
    const today = new Date(), later = new Date(today.getFullYear(), 11, 31);
    calc(p1, {
      fields: [{ n: 'a', t: 'date', l: 'Start date', v: iso(today) }, { n: 'b', t: 'date', l: 'End date', v: iso(later) }, { n: 'inc', t: 'check', l: 'Include the end date (+1 day)', v: false }],
      compute(o, { extra }) {
        let a = parseD(o.a), b = parseD(o.b); if (!a || !b) throw new Error('Pick two dates.'); const neg = a > b; if (neg) [a, b] = [b, a];
        const bb = o.inc ? new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1) : b, days = dayN(bb) - dayN(a), [y, m, d] = ymd(a, bb), biz = bizDays(a, bb);
        extra.replaceChildren(h('dl', { class: 'kv txt', style: { marginTop: '14px' } }, h('dt', null, 'From'), h('dd', null, a.toLocaleDateString(undefined, { dateStyle: 'full' })), h('dt', null, 'To'), h('dd', null, b.toLocaleDateString(undefined, { dateStyle: 'full' })),
          h('dt', null, 'In other units'), h('dd', null, `${AT.fmt(days * 24, 0)} hours · ${AT.fmt(days * 1440, 0)} minutes`), neg ? h('dt', null, 'Note') : '', neg ? h('dd', null, 'The end date is before the start date.') : ''));
        return [['Total days', AT.fmt(days, 0), 1], ['Years, months, days', `${y}y ${m}m ${d}d`], ['Weeks', `${Math.floor(days / 7)}w ${days % 7}d`], ['Business days (Mon–Fri)', AT.fmt(biz, 0)], ['Weekend days', AT.fmt(days - biz, 0)]];
      },
    });
    calc(p2, {
      fields: [{ n: 'd', t: 'date', l: 'Start date', v: iso(today) }, { n: 'op', t: 'seg', l: 'Operation', v: '+', o: [['+', 'Add'], ['-', 'Subtract']] },
        { n: 'y', t: 'number', l: 'Years', v: 0, min: 0 }, { n: 'm', t: 'number', l: 'Months', v: 0, min: 0 }, { n: 'w', t: 'number', l: 'Weeks', v: 0, min: 0 }, { n: 'dd', t: 'number', l: 'Days', v: 90, min: 0 }, { n: 'biz', t: 'check', l: 'Count days as business days (skip weekends)', v: false }],
      compute(o) {
        const s = parseD(o.d); if (!s) throw new Error('Pick a start date.'); const k = o.op === '+' ? 1 : -1;
        let r = new Date(s.getFullYear() + k * (+o.y || 0), s.getMonth() + k * (+o.m || 0), 1); r.setDate(Math.min(s.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
        r.setDate(r.getDate() + k * 7 * (+o.w || 0));
        if (o.biz) { let n = Math.abs(+o.dd || 0); while (n > 0) { r.setDate(r.getDate() + k); if (r.getDay() % 6) n--; } } else r.setDate(r.getDate() + k * (+o.dd || 0));
        return [['Result date', r.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), 1, r.toLocaleDateString(undefined, { weekday: 'long' })], ['ISO format', iso(r)], ['Days from start', AT.fmt(dayN(r) - dayN(s), 0)]];
      },
    });
  });

  // ================================================================ UNIT CONVERTER
  const UNITS = {
    Length: { base: 'm', u: [['mm', 'Millimeter', 0.001], ['cm', 'Centimeter', 0.01], ['m', 'Meter', 1], ['km', 'Kilometer', 1000], ['in', 'Inch', 0.0254], ['ft', 'Foot', 0.3048], ['yd', 'Yard', 0.9144], ['mi', 'Mile', 1609.344], ['nmi', 'Nautical mile', 1852], ['µm', 'Micrometer', 1e-6], ['nm', 'Nanometer', 1e-9], ['ly', 'Light-year', 9.4607304725808e15]] },
    Weight: { base: 'kg', u: [['mg', 'Milligram', 1e-6], ['g', 'Gram', 0.001], ['kg', 'Kilogram', 1], ['t', 'Metric ton', 1000], ['oz', 'Ounce', 0.028349523125], ['lb', 'Pound', 0.45359237], ['st', 'Stone', 6.35029318], ['ton', 'US ton', 907.18474], ['lt', 'UK long ton', 1016.0469088], ['ct', 'Carat', 0.0002], ['tola', 'Tola', 0.0116638038]] },
    Temperature: { temp: true, u: [['°C', 'Celsius'], ['°F', 'Fahrenheit'], ['K', 'Kelvin']] },
    Area: { u: [['mm²', 'Square millimeter', 1e-6], ['cm²', 'Square centimeter', 1e-4], ['m²', 'Square meter', 1], ['ha', 'Hectare', 1e4], ['km²', 'Square kilometer', 1e6], ['in²', 'Square inch', 0.00064516], ['ft²', 'Square foot', 0.09290304], ['yd²', 'Square yard', 0.83612736], ['ac', 'Acre', 4046.8564224], ['mi²', 'Square mile', 2589988.110336]] },
    Volume: { u: [['mL', 'Milliliter', 0.001], ['L', 'Liter', 1], ['m³', 'Cubic meter', 1000], ['tsp', 'Teaspoon (US)', 0.00492892159375], ['tbsp', 'Tablespoon (US)', 0.01478676478125], ['fl oz', 'Fluid ounce (US)', 0.0295735295625], ['cup', 'Cup (US)', 0.2365882365], ['pt', 'Pint (US)', 0.473176473], ['qt', 'Quart (US)', 0.946352946], ['gal', 'Gallon (US)', 3.785411784], ['imp gal', 'Gallon (UK)', 4.54609], ['imp pt', 'Pint (UK)', 0.56826125], ['in³', 'Cubic inch', 0.016387064], ['ft³', 'Cubic foot', 28.316846592]] },
    Speed: { u: [['m/s', 'Meter/second', 1], ['km/h', 'Kilometer/hour', 1 / 3.6], ['mph', 'Mile/hour', 0.44704], ['kn', 'Knot', 1852 / 3600], ['ft/s', 'Foot/second', 0.3048], ['Mach', 'Mach (sea level)', 340.29]] },
    Time: { u: [['ms', 'Millisecond', 0.001], ['s', 'Second', 1], ['min', 'Minute', 60], ['h', 'Hour', 3600], ['d', 'Day', 86400], ['wk', 'Week', 604800], ['mo', 'Month (avg)', 2629746], ['yr', 'Year (avg)', 31556952], ['decade', 'Decade', 315569520]] },
    Data: { u: [['bit', 'Bit', 0.125], ['B', 'Byte', 1], ['KB', 'Kilobyte (1000)', 1e3], ['MB', 'Megabyte', 1e6], ['GB', 'Gigabyte', 1e9], ['TB', 'Terabyte', 1e12], ['PB', 'Petabyte', 1e15], ['KiB', 'Kibibyte (1024)', 1024], ['MiB', 'Mebibyte', 1048576], ['GiB', 'Gibibyte', 1073741824], ['TiB', 'Tebibyte', 1099511627776]] },
    Pressure: { u: [['Pa', 'Pascal', 1], ['kPa', 'Kilopascal', 1000], ['MPa', 'Megapascal', 1e6], ['bar', 'Bar', 1e5], ['mbar', 'Millibar', 100], ['atm', 'Atmosphere', 101325], ['psi', 'PSI', 6894.757293168], ['mmHg', 'mmHg', 133.322387415], ['inHg', 'inHg', 3386.389]] },
    Energy: { u: [['J', 'Joule', 1], ['kJ', 'Kilojoule', 1000], ['cal', 'Calorie', 4.184], ['kcal', 'Kilocalorie', 4184], ['Wh', 'Watt-hour', 3600], ['kWh', 'Kilowatt-hour', 3.6e6], ['BTU', 'BTU', 1055.05585262], ['eV', 'Electronvolt', 1.602176634e-19], ['ft·lbf', 'Foot-pound', 1.3558179483]] },
    Angle: { u: [['°', 'Degree', 1], ['rad', 'Radian', 180 / Math.PI], ['grad', 'Gradian', 0.9], ['′', 'Arcminute', 1 / 60], ['″', 'Arcsecond', 1 / 3600], ['turn', 'Turn', 360]] },
    Fuel: { fuel: true, u: [['km/L', 'Kilometers per liter'], ['L/100km', 'Liters per 100 km'], ['mpg', 'Miles per gallon (US)'], ['mpg UK', 'Miles per gallon (UK)']] },
  };
  const toBase = (cat, unit, v) => { const C = UNITS[cat]; if (C.temp) return unit === '°C' ? v : unit === '°F' ? (v - 32) * 5 / 9 : v - 273.15; if (C.fuel) return unit === 'km/L' ? v : unit === 'L/100km' ? 100 / v : unit === 'mpg' ? v * 0.425143707 : v * 0.35400619; return v * C.u.find(x => x[0] === unit)[2]; };
  const fromBase = (cat, unit, v) => { const C = UNITS[cat]; if (C.temp) return unit === '°C' ? v : unit === '°F' ? v * 9 / 5 + 32 : v + 273.15; if (C.fuel) return unit === 'km/L' ? v : unit === 'L/100km' ? 100 / v : unit === 'mpg' ? v / 0.425143707 : v / 0.35400619; return v / C.u.find(x => x[0] === unit)[2]; };
  const DEF = { Length: ['km', 'mi'], Weight: ['kg', 'lb'], Temperature: ['°C', '°F'], Area: ['m²', 'ft²'], Volume: ['L', 'gal'], Speed: ['km/h', 'mph'], Time: ['h', 'min'], Data: ['GB', 'MB'], Pressure: ['bar', 'psi'], Energy: ['kcal', 'kJ'], Angle: ['°', 'rad'], Fuel: ['km/L', 'mpg'] };
  AT.tool('unit-converter', root => {
    root.replaceChildren();
    let cat = 'Length';
    const chips = h('div', { class: 'chips', style: { margin: '0 0 14px' } });
    for (const k of Object.keys(UNITS)) chips.append(h('button', { type: 'button', class: 'chip' + (k === cat ? ' on' : ''), onclick: e => { cat = k; $$('.chip', chips).forEach(c => c.classList.toggle('on', c === e.currentTarget)); fillSel(); run(); } }, k));
    const val = h('input', { class: 'inp', type: 'number', step: 'any', inputmode: 'decimal', value: 1, 'aria-label': 'Value', style: { fontSize: '18px' } });
    const from = h('select', { class: 'inp', 'aria-label': 'From unit' }), to = h('select', { class: 'inp', 'aria-label': 'To unit' });
    const big = h('div', { class: 'big-out', 'aria-live': 'polite' }), all = h('div');
    const fillSel = () => { const opts = () => UNITS[cat].u.map(([s, n]) => h('option', { value: s }, `${n} (${s})`)); from.replaceChildren(...opts()); to.replaceChildren(...opts()); [from.value, to.value] = DEF[cat]; };
    const run = () => {
      const v = AT.num(val.value, NaN); if (!Number.isFinite(v)) { big.textContent = '—'; all.replaceChildren(); return; }
      const b = toBase(cat, from.value, v), r = fromBase(cat, to.value, b);
      big.textContent = `${nfmt(v)} ${from.value} = ${nfmt(r)} ${to.value}`;
      all.replaceChildren(h('div', { class: 'tblwrap', style: { marginTop: '14px', maxHeight: 'none' } }, h('table', { class: 'tbl' }, h('tbody', null, ...UNITS[cat].u.map(([s, n]) => { const x = nfmt(fromBase(cat, s, b)); return h('tr', { style: s === to.value ? { background: 'var(--brand-soft)' } : null }, h('td', null, n), h('td', { class: 'num', style: { fontWeight: 700 } }, `${x} ${s}`), h('td', { style: { width: '1%' } }, btn('', 'copy', () => AT.copy(x, `${x} ${s} copied`), 'btn btn-s'))); })))));
    };
    for (const el of [val, from, to]) el.addEventListener('input', () => { run(); AT.track(); });
    root.append(chips, h('div', { class: 'opts', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', alignItems: 'end' } }, h('label', { class: 'field' }, h('span', null, 'Value'), val), h('label', { class: 'field' }, h('span', null, 'From'), from),
      h('div', { class: 'field' }, h('span', null, ' '), btn('Swap', 'arrow-left-right', () => { [from.value, to.value] = [to.value, from.value]; run(); }, 'btn')), h('label', { class: 'field' }, h('span', null, 'To'), to)), big,
      h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } }, btn('Copy result', 'copy', () => AT.copy(big.textContent), 'btn btn-p')), all);
    fillSel(); run();
  });

  // ================================================================ TIME ZONES
  const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['UTC', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'America/Sao_Paulo', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Africa/Lagos', 'Africa/Johannesburg', 'Africa/Cairo']; } })();
  const LOCAL_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
  const tzOff = (tz, t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(t)).filter(x => x.type !== 'literal').map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
  const wallToUtc = (tz, y, mo, d, hh, mi) => { const g = Date.UTC(y, mo - 1, d, hh, mi); let t = g - tzOff(tz, g); t = g - tzOff(tz, t); return t; };
  const offStr = ms => { const m = Math.round(ms / 60000), s = m < 0 ? '−' : '+', a = Math.abs(m); return `UTC${s}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''}`; };
  const city = tz => tz === LOCAL_TZ ? `${tz.split('/').pop().replace(/_/g, ' ')} (you)` : tz.split('/').pop().replace(/_/g, ' ');
  AT.tool('time-zone-converter', root => {
    root.replaceChildren();
    const now = new Date(), pad = n => String(n).padStart(2, '0');
    const dt = h('input', { class: 'inp', type: 'datetime-local', value: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`, 'aria-label': 'Date and time' });
    const dl = h('datalist', { id: 'tzlist' }, ...ZONES.map(z => h('option', { value: z })));
    const src = h('input', { class: 'inp', list: 'tzlist', value: LOCAL_TZ, 'aria-label': 'Source time zone', spellcheck: 'false' });
    const add = h('input', { class: 'inp', list: 'tzlist', placeholder: 'Add a city or zone, e.g. Europe/Paris', 'aria-label': 'Add time zone', spellcheck: 'false' });
    let list = AT.store.get('tz-list', null) || [...new Set([LOCAL_TZ, 'UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney', 'America/Los_Angeles'])];
    const grid = h('div', { class: 'stats' }), err = h('div');
    const valid = z => ZONES.includes(z) || (() => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } })();
    const run = () => {
      err.replaceChildren(); const z = src.value.trim(); if (!valid(z)) { err.append(h('div', { class: 'err' }, 'Unknown time zone — pick one from the list.')); return; }
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(dt.value); if (!m) return;
      const t = wallToUtc(z, +m[1], +m[2], +m[3], +m[4], +m[5]);
      grid.replaceChildren(...list.map(tz => {
        const d = new Date(t), hr = +new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d) % 24, day = hr >= 6 && hr < 18;
        const abbr = (new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(d).find(p => p.type === 'timeZoneName') || {}).value || '';
        return h('div', { class: 'stat' + (tz === z ? ' hl' : ''), style: { position: 'relative' } },
          h('span', { style: { fontWeight: 600, color: 'var(--fg)' } }, (day ? '☀️ ' : '🌙 ') + city(tz)),
          h('b', null, d.toLocaleTimeString(undefined, { timeZone: tz, hour: '2-digit', minute: '2-digit' })),
          h('span', null, d.toLocaleDateString(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })), h('div', { class: 'muted', style: { fontSize: '12px' } }, `${abbr} · ${offStr(tzOff(tz, t))}`),
          h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Remove ' + tz, title: 'Remove', style: { position: 'absolute', top: '4px', right: '4px' }, html: ic('x'), onclick: () => { list = list.filter(x => x !== tz); AT.store.set('tz-list', list); run(); } }));
      }));
    };
    add.addEventListener('change', () => { const z = add.value.trim(); if (valid(z) && !list.includes(z)) { list.push(z); AT.store.set('tz-list', list); run(); add.value = ''; AT.track(); } else if (z) AT.toast(list.includes(z) ? 'Already in the list' : 'Unknown time zone', 'err'); });
    for (const el of [dt, src]) el.addEventListener('change', () => { run(); AT.track(); });
    dt.addEventListener('input', run);
    root.append(dl, h('div', { class: 'opts' }, h('label', { class: 'field' }, h('span', null, 'Date & time'), dt), h('label', { class: 'field' }, h('span', null, 'In time zone'), src)),
      h('div', { class: 'row', style: { margin: '0 0 12px' } }, btn('Now', 'clock', () => { const n = new Date(); dt.value = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}T${pad(n.getHours())}:${pad(n.getMinutes())}`; src.value = LOCAL_TZ; run(); }, 'btn btn-s'), btn('Reset cities', 'rotate-ccw', () => { AT.store.set('tz-list', null); list = [...new Set([LOCAL_TZ, 'UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney', 'America/Los_Angeles'])]; run(); }, 'btn btn-s')),
      err, grid, h('label', { class: 'field', style: { marginTop: '14px' } }, h('span', null, 'Add a time zone'), add), h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Daylight saving time is applied automatically for the chosen date.'));
    run();
  });

  // ================================================================ UNIX TIMESTAMP
  AT.tool('timestamp-converter', root => {
    root.replaceChildren();
    const live = h('div', { class: 'big-out' }), liveMs = h('div', { class: 'muted', style: { textAlign: 'center', marginTop: '6px', fontFamily: 'var(--mono)' } });
    const tick = () => { if (!live.isConnected) return; const n = Date.now(); live.textContent = Math.floor(n / 1000); liveMs.textContent = `${n} ms · ${new Date(n).toISOString()}`; setTimeout(tick, 1000 - (n % 1000) + 5); };
    const ts = h('input', { class: 'inp', inputmode: 'numeric', value: String(Math.floor(Date.now() / 1000)), placeholder: 'e.g. 1767225600', spellcheck: 'false', 'aria-label': 'Timestamp', style: { fontFamily: 'var(--mono)', fontSize: '18px' } });
    const o1 = h('div'), o2 = h('div');
    const rel = ms => { const s = (ms - Date.now()) / 1000, a = Math.abs(s); const [v, u] = a < 60 ? [s, 'second'] : a < 3600 ? [s / 60, 'minute'] : a < 86400 ? [s / 3600, 'hour'] : a < 2629746 ? [s / 86400, 'day'] : a < 31556952 ? [s / 2629746, 'month'] : [s / 31556952, 'year']; try { return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(v), u); } catch { return ''; } };
    const line = (l, v) => h('div', { class: 'copyline', style: { marginBottom: '6px' } }, h('span', { style: { width: '110px', alignSelf: 'center', fontWeight: 600, fontSize: '13px', color: 'var(--muted)' } }, l), h('input', { class: 'inp', readonly: true, value: v, 'aria-label': l }), btn('', 'copy', () => AT.copy(v), 'btn btn-s'));
    const r1 = () => {
      o1.replaceChildren(); const s = ts.value.trim(); if (!s) return; if (!/^-?\d+(\.\d+)?$/.test(s)) return o1.append(h('div', { class: 'err' }, 'Enter a number of seconds or milliseconds since 1 Jan 1970.'));
      const n = Number(s), digits = s.replace(/^-/, '').split('.')[0].length, [ms, unit] = digits > 16 ? [n / 1e6, 'nanoseconds'] : digits > 14 ? [n / 1e3, 'microseconds'] : digits > 11 ? [n, 'milliseconds'] : [n * 1000, 'seconds'];
      const d = new Date(ms); if (isNaN(d)) return o1.append(h('div', { class: 'err' }, 'That timestamp is out of range.'));
      o1.append(h('p', { class: 'muted', style: { fontSize: '13px' } }, `Detected: ${unit}`), line('Your time', d.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })), line('UTC', d.toUTCString()), line('ISO 8601', d.toISOString()), line('Relative', rel(ms)), line('Seconds', String(Math.floor(ms / 1000))), line('Milliseconds', String(Math.round(ms))));
      AT.track();
    };
    const pad = n => String(n).padStart(2, '0'), n0 = new Date();
    const dtin = h('input', { class: 'inp', type: 'datetime-local', step: 1, value: `${n0.getFullYear()}-${pad(n0.getMonth() + 1)}-${pad(n0.getDate())}T${pad(n0.getHours())}:${pad(n0.getMinutes())}:${pad(n0.getSeconds())}`, 'aria-label': 'Date and time' });
    const zone = h('select', { class: 'inp', 'aria-label': 'Interpret as' }, h('option', { value: 'local' }, `Local time (${LOCAL_TZ})`), h('option', { value: 'utc' }, 'UTC'));
    const r2 = () => {
      o2.replaceChildren(); const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(dtin.value); if (!m) return;
      const a = m.slice(1).map(x => +x || 0), ms = zone.value === 'utc' ? Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5]) : new Date(a[0], a[1] - 1, a[2], a[3], a[4], a[5]).getTime();
      o2.append(line('Seconds', String(Math.floor(ms / 1000))), line('Milliseconds', String(ms)), line('ISO 8601', new Date(ms).toISOString()));
    };
    ts.addEventListener('input', AT.debounce(r1, 100)); dtin.addEventListener('input', r2); zone.addEventListener('change', r2);
    root.append(h('p', { class: 'lbl', style: { margin: '0 0 6px', textAlign: 'center' } }, 'Current Unix timestamp'), live, liveMs, h('div', { class: 'row', style: { justifyContent: 'center', margin: '10px 0 22px' } }, btn('Copy', 'copy', () => AT.copy(live.textContent), 'btn btn-p'), btn('Use it', 'corner-left-down', () => { ts.value = live.textContent; r1(); }, 'btn')),
      h('div', { class: 'two' }, h('div', null, h('h3', { style: { marginTop: 0 } }, 'Timestamp → date'), ts, h('div', { style: { marginTop: '10px' } }, o1)), h('div', null, h('h3', { style: { marginTop: 0 } }, 'Date → timestamp'), h('div', { class: 'opts', style: { margin: 0 } }, dtin, zone), h('div', { style: { marginTop: '10px' } }, o2))));
    tick(); r1(); r2();
  });

  // ================================================================ NUMBER BASE
  const DIG = '0123456789abcdefghijklmnopqrstuvwxyz';
  function parseBig(s, base) {
    s = s.trim().toLowerCase().replace(/[\s_,']/g, ''); let neg = false; if (s.startsWith('-')) { neg = true; s = s.slice(1); }
    s = s.replace(base === 16 ? /^0x/ : base === 2 ? /^0b/ : base === 8 ? /^0o/ : /^$/, ''); if (!s) throw new Error('Enter a number.');
    if (s.includes('.')) throw new Error('Only whole numbers are supported.');
    let v = 0n; const B = BigInt(base);
    for (const c of s) { const d = DIG.indexOf(c); if (d < 0 || d >= base) throw new Error(`“${c}” is not a valid digit in base ${base}.`); v = v * B + BigInt(d); }
    return neg ? -v : v;
  }
  AT.tool('number-base-converter', root => {
    root.replaceChildren();
    const inp = h('input', { class: 'inp', value: '255', spellcheck: 'false', 'aria-label': 'Number', style: { fontFamily: 'var(--mono)', fontSize: '20px', minHeight: '52px' } });
    const f = AT.fields([{ n: 'from', t: 'select', l: 'Input base', v: '10', o: [['2', 'Binary (2)'], ['8', 'Octal (8)'], ['10', 'Decimal (10)'], ['16', 'Hexadecimal (16)'], ...Array.from({ length: 35 }, (_, i) => i + 2).filter(b => ![2, 8, 10, 16].includes(b)).map(b => [String(b), `Base ${b}`])] },
      { n: 'custom', t: 'select', l: 'Also show base', v: '36', o: Array.from({ length: 35 }, (_, i) => [String(i + 2), `Base ${i + 2}`]) }], () => run());
    const out = h('div'), info = h('div');
    const line = (l, v) => h('div', { class: 'copyline', style: { marginBottom: '8px' } }, h('span', { style: { width: '120px', alignSelf: 'center', fontWeight: 700, fontSize: '13px' } }, l), h('input', { class: 'inp', readonly: true, value: v, 'aria-label': l, style: { fontFamily: 'var(--mono)' } }), btn('', 'copy', () => AT.copy(v.replace(/ /g, ''), 'Copied'), 'btn btn-s'));
    const group = (s, n) => { const neg = s.startsWith('-'), b = neg ? s.slice(1) : s, p = b.padStart(Math.ceil(b.length / n) * n, '0'); return (neg ? '-' : '') + p.match(new RegExp(`.{${n}}`, 'g')).join(' '); };
    const run = () => {
      out.replaceChildren(); info.replaceChildren(); const o = f.get(); let v;
      try { v = parseBig(inp.value, +o.from); } catch (e) { out.append(h('div', { class: 'err' }, e.message)); return; }
      const abs = v < 0n ? -v : v, bits = abs === 0n ? 1 : abs.toString(2).length;
      out.append(line('Binary', group(v.toString(2), 4)), line('Octal', v.toString(8)), line('Decimal', v.toString(10)), line('Hexadecimal', v.toString(16).toUpperCase()), line(`Base ${o.custom}`, v.toString(+o.custom).toUpperCase()));
      const fits = [8, 16, 32, 64, 128].find(n => v < 0n ? -v <= 1n << BigInt(n - 1) : v < 1n << BigInt(n));
      info.append(h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', null, bits), h('span', null, 'Bits needed')), h('div', { class: 'stat' }, h('b', null, fits ? `${fits}-bit` : '> 128-bit'), h('span', null, v < 0n ? 'Smallest signed integer' : 'Smallest unsigned integer')), h('div', { class: 'stat' }, h('b', null, v.toLocaleString()), h('span', null, 'Formatted'))),
        v < 0n && fits ? line(`Two's complement (${fits}-bit)`, group(((1n << BigInt(fits)) + v).toString(2), 4)) : '');
      AT.track();
    };
    inp.addEventListener('input', AT.debounce(run, 80));
    root.append(h('label', { class: 'field' }, h('span', null, 'Number'), inp), f.el, out, info, h('p', { class: 'muted', style: { fontSize: '13px' } }, 'Works with numbers of any size (no 64-bit limit). Prefixes 0x, 0b and 0o are accepted.'));
    run();
  });

  // ================================================================ RANDOM NUMBER GENERATOR
  /** Unbiased integer in [min, max] from crypto.getRandomValues (rejection sampling). */
  const randInt = (min, max) => {
    const range = max - min + 1; if (range <= 1) return min;
    const buf = new Uint32Array(2), limit = 2 ** 53 - (2 ** 53 % range);
    let n; do { crypto.getRandomValues(buf); n = (buf[0] & 0x1fffff) * 2 ** 32 + buf[1]; } while (n >= limit);
    return min + (n % range);
  };
  AT.tool('random-number-generator', root => {
    root.replaceChildren();
    const f = AT.fields([
      { n: 'min', t: 'number', l: 'Minimum', v: 1, step: 'any' }, { n: 'max', t: 'number', l: 'Maximum', v: 100, step: 'any' },
      { n: 'count', t: 'number', l: 'How many numbers (1–1,000)', v: 1, min: 1, max: 1000, step: 1 },
      { n: 'dp', t: 'select', l: 'Number type', v: '0', o: [['0', 'Whole numbers'], ['1', 'Decimals (1 place)'], ['2', 'Decimals (2 places)'], ['3', 'Decimals (3 places)']] },
      { n: 'unique', t: 'check', l: 'No repeats (unique numbers)', v: false }, { n: 'sort', t: 'check', l: 'Sort results', v: false },
    ], () => { err.hidden = true; });
    const err = h('div', { class: 'err', role: 'alert', hidden: true, style: { marginTop: '12px' } });
    const big = h('div', { 'aria-live': 'polite', style: { display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', alignItems: 'center', minHeight: '120px', padding: '18px', border: '1px solid var(--line)', borderRadius: '14px', background: 'var(--card)' } });
    const meta = h('p', { class: 'muted', style: { textAlign: 'center', fontSize: '13px', margin: '8px 0 0' } });
    const hist = h('div'), history = [];
    let last = [];
    const PRESETS = [['1–10', { min: 1, max: 10, count: 1 }], ['1–100', { min: 1, max: 100, count: 1 }], ['Roll a die', { min: 1, max: 6, count: 1 }], ['Roll 2 dice', { min: 1, max: 6, count: 2, unique: false }],
      ['Lottery 6 of 49', { min: 1, max: 49, count: 6, unique: true, sort: true }], ['PIN (4 digits)', { min: 0, max: 9, count: 4, unique: false, sort: false }]];
    function generate(src) {
      const o = f.get(), dp = +o.dp, k = 10 ** dp, min = Math.ceil(o.min * k), max = Math.floor(o.max * k), count = Math.round(o.count);
      err.hidden = true;
      if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(count)) return fail('Please enter valid numbers for minimum, maximum and count.');
      if (min > max) return fail('Minimum must be less than or equal to maximum.');
      if (count < 1 || count > 1000) return fail('Count must be between 1 and 1,000.');
      if (Math.abs(min) > 2 ** 52 || Math.abs(max) > 2 ** 52) return fail('Those numbers are too large. Keep the range within ±4.5 quadrillion.');
      const size = max - min + 1;
      if (o.unique && count > size) return fail(`Cannot generate ${count} unique numbers from a range of only ${size} possible value${size === 1 ? '' : 's'}. Widen the range or lower the count.`);
      let nums;
      if (o.unique) { const seen = new Set(); while (seen.size < count) seen.add(randInt(min, max)); nums = [...seen]; }
      else nums = Array.from({ length: count }, () => randInt(min, max));
      if (o.sort) nums.sort((a, b) => a - b);
      last = nums.map(n => (n / k).toFixed(dp));
      const size1 = last.length === 1 ? '64px' : last.length <= 6 ? '36px' : last.length <= 30 ? '22px' : '16px';
      big.replaceChildren(...last.map(n => h('b', { style: { fontSize: size1, lineHeight: 1.1, padding: last.length > 1 ? '6px 12px' : 0, borderRadius: '10px', background: last.length > 1 ? 'var(--brand-soft)' : 'none', color: 'var(--brand)', fontVariantNumeric: 'tabular-nums' } }, n)));
      meta.textContent = `${count} number${count === 1 ? '' : 's'} from ${AT.fmt(min / k, dp)} to ${AT.fmt(max / k, dp)}${o.unique ? ', no repeats' : ''} · generated ${new Date().toLocaleTimeString()}`;
      history.unshift(last.join(', ')); history.length = Math.min(history.length, 8);
      hist.replaceChildren(history.length > 1 ? h('details', { style: { marginTop: '14px' } }, h('summary', null, 'Previous results'), h('ol', { style: { margin: '8px 0 0', paddingLeft: '22px' } }, ...history.slice(1).map(x => h('li', { style: { wordBreak: 'break-word' } }, x)))) : '');
      if (src !== 'init') AT.track();
    }
    function fail(msg) { err.textContent = msg; err.hidden = false; }
    root.append(h('div', { class: 'two' },
      h('div', null, f.el, h('div', { class: 'row', style: { marginTop: '10px', gap: '6px' } }, ...PRESETS.map(([l, v]) => h('button', { type: 'button', class: 'btn btn-s', onclick: () => { for (const key in v) f.set(key, v[key]); f.set('dp', '0'); generate(); } }, l)))),
      h('div', null, big, meta, h('div', { class: 'row', style: { marginTop: '12px', justifyContent: 'center' } },
        btn('Generate', 'dices', () => generate(), 'btn btn-p btn-lg'), btn('Copy', 'copy', () => last.length && AT.copy(last.join(', ')), 'btn')), err, hist)));
    generate('init');
  });
})();
