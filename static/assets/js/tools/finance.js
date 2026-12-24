/* AlienWeb business & finance calculators — fees, taxes, loans and invoices. Everything runs in your browser. */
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
    // pages for one amount (src/longtail.mjs) open with their own starting values
    const def = JSON.parse(root.dataset.defaults || '{}');
    fields = fields.map(f => f.n in def ? { ...f, v: def[f.n] } : f);
    const curF = cur ? AT.fields([{ n: 'cur', t: 'select', l: 'Currency', v: def.cur || defCur(), o: CURS }], v => { AT.store.set('cur', v.cur); run(); }) : null;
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


  const C3 = '#e5484d';
  const kv = pairs => h('dl', { class: 'kv nums', style: { marginTop: '14px' } }, ...pairs.filter(Boolean).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  const pos = v => Math.max(0, +v || 0);
  const warn = text => h('div', { class: 'err', role: 'status', style: { marginTop: '12px' } }, h('span', { html: ic('triangle-alert') }), ' ', text);
  const REGION_SEG = (o, v) => ({ n: 'region', t: 'seg', l: 'Marketplace region', v, o, w: 1 });
  const CUR_OF = { US: 'USD', UK: 'GBP', CA: 'CAD', AU: 'AUD', EU: 'EUR' };

  // ================================================================ ETSY FEES
  const ETSY = {
    US: { list: 0.20, payPct: 0.03, payFix: 0.25, regPct: 0, label: 'Payment processing (3% + $0.25)' },
    UK: { list: 0.16, payPct: 0.04, payFix: 0.20, regPct: 0.0032, label: 'Payment processing (4% + £0.20)' },
    CA: { list: 0.28, payPct: 0.03, payFix: 0.25, regPct: 0, label: 'Payment processing (3% + CA$0.25)' },
    AU: { list: 0.31, payPct: 0.03, payFix: 0.25, regPct: 0, label: 'Payment processing (3% + A$0.25)' },
    EU: { list: 0.19, payPct: 0.04, payFix: 0.30, regPct: 0.004, label: 'Payment processing (4% + €0.30)' },
  };
  AT.tool('etsy-fee-calculator', root => calc(root, {
    fields: [
      REGION_SEG([['US', 'US (USD)'], ['UK', 'UK (GBP)'], ['CA', 'Canada (CAD)'], ['AU', 'Australia (AUD)'], ['EU', 'EU (EUR)']], 'US'),
      { n: 'price', t: 'number', l: 'Item sale price', v: 45, min: 0, step: 'any' }, { n: 'ship', t: 'number', l: 'Shipping charged to buyer', v: 6, min: 0, step: 'any' },
      { n: 'cogs', t: 'number', l: 'Item / material cost per item', v: 12, min: 0, step: 'any' }, { n: 'shipCost', t: 'number', l: 'Your actual shipping & packaging', v: 5.5, min: 0, step: 'any' },
      { n: 'offsite', t: 'select', l: 'Etsy Offsite Ads', w: true, v: '0', o: [['0', 'No Offsite Ads sale (0%)'], ['15', 'Offsite Ads sale – shop under $10k/yr (15%)'], ['12', 'Offsite Ads sale – shop over $10k/yr (12%)']] },
      { n: 'ads', t: 'number', l: 'Etsy Ads / other cost per order', v: 0, min: 0, step: 'any' },
      { n: 'qty', t: 'number', l: 'Quantity in order', v: 1, min: 1, step: 1 }, { n: 'tm', t: 'number', l: 'Target net margin (%) for the price finder', v: 35, min: 5, max: 85 },
    ],
    compute(o, { extra }) {
      const r = ETSY[o.region], cur = CUR_OF[o.region], m = v => money(v, cur);
      const qty = Math.max(1, Math.round(o.qty)), rev = pos(o.price) * qty + pos(o.ship);
      const fList = r.list * qty, fTrans = rev * 0.065, fPay = rev > 0 ? rev * r.payPct + r.payFix : 0, offPct = +o.offsite / 100;
      const fOff = Math.min(100, rev * offPct) + rev * r.regPct, fees = fList + fTrans + fPay + fOff;
      const costs = pos(o.cogs) * qty + pos(o.shipCost) + pos(o.ads), net = rev - fees - costs, margin = rev > 0 ? net / rev * 100 : 0;
      const feeRate = 0.065 + r.payPct + offPct + r.regPct, fixed = costs + fList + r.payFix;
      const beItem = Math.max(0, (fixed / (1 - feeRate) - pos(o.ship)) / qty);
      const tm = Math.min(85, Math.max(0, +o.tm || 35)) / 100, den = 1 - feeRate - tm, target = den > 0.01 ? Math.max(0, (fixed / den - pos(o.ship)) / qty) : NaN;
      extra.replaceChildren(donut([['Your profit', Math.max(0, net), C1], ['Your costs', costs, C2], ['Etsy fees', fees, C3]]),
        kv([['Order revenue (items + shipping)', m(rev)], [`Listing fee (${m(r.list)} × ${qty})`, m(fList)], ['Transaction fee (6.5%)', m(fTrans)], [r.label, m(fPay)],
          [r.regPct ? 'Offsite Ads + regulatory operating fee' : 'Offsite Ads fee', m(fOff)], ['Your costs (items, shipping, ads)', m(costs)],
          [`Price per item for a ${Math.round(tm * 100)}% margin`, Number.isFinite(target) ? m(target) : 'Not achievable']]));
      return [['Net profit', m(net), 1], ['Net margin', pct(margin, 1)], ['Total Etsy fees', m(fees), 0, rev > 0 ? `${pct(fees / rev * 100, 1)} of revenue` : null], ['Break-even price per item', m(beItem)]];
    },
  }));

  // ================================================================ EBAY FEES
  AT.tool('ebay-fee-calculator', root => calc(root, {
    fields: [
      REGION_SEG([['USD', 'US (USD)'], ['GBP', 'UK (GBP)'], ['CAD', 'Canada (CAD)'], ['AUD', 'Australia (AUD)']], 'USD'),
      { n: 'price', t: 'number', l: 'Sold item price', v: 85, min: 0, step: 'any' }, { n: 'ship', t: 'number', l: 'Shipping charged to buyer', v: 10, min: 0, step: 'any' },
      { n: 'cost', t: 'number', l: 'Your item cost', v: 32, min: 0, step: 'any' }, { n: 'shipCost', t: 'number', l: 'Actual shipping & supplies', v: 8.5, min: 0, step: 'any' },
      { n: 'cat', t: 'select', l: 'eBay category fee rate', v: '13.6', o: [['13.6', 'Most categories (13.6% + $0.40)'], ['15.3', 'Books, Movies & Music (15.3% + $0.40)'], ['12.7', 'Basic+ Store, most categories (12.7% + $0.40)'], ['15', 'Jewelry, Watches & Handbags (15.0% + $0.40)'], ['6.35', 'Guitars & Basses (6.35% + $0.40)'], ['8', 'Athletic shoes ≥ $150 (8.0% + $0.40)'], ['9.35', 'Computers / Tablets, Store rate (9.35% + $0.40)']] },
      { n: 'tax', t: 'number', l: 'Estimated buyer sales tax (%) – the fee applies to tax too', v: 7.5, min: 0, max: 25, step: 'any' },
      { n: 'promo', t: 'number', l: 'Promoted Listings ad rate (%)', v: 2, min: 0, max: 50, step: 'any' },
      { n: 'trs', t: 'select', l: 'Seller status', v: '0', o: [['0', 'Standard / Above Standard seller'], ['10', 'Top Rated Plus (10% off final value fee)']] },
    ],
    compute(o, { extra }) {
      const m = v => money(v, o.region), rev = pos(o.price) + pos(o.ship), taxMult = 1 + pos(o.tax) / 100, feeBase = rev * taxMult;
      const rate = +o.cat / 100 * (1 - +o.trs / 100), perOrder = rev <= 10 ? 0.30 : 0.40;
      const fvf = rev > 0 ? feeBase * rate + perOrder : 0, adFee = feeBase * pos(o.promo) / 100, fees = fvf + adFee;
      const costs = pos(o.cost) + pos(o.shipCost), net = rev - fees - costs;
      const effRate = taxMult * (rate + pos(o.promo) / 100), be = Math.max(0, (costs + perOrder) / (1 - effRate) - pos(o.ship));
      extra.replaceChildren(donut([['Your profit', Math.max(0, net), C1], ['Your costs', costs, C2], ['eBay fees', fees, C3]]),
        kv([['Order total (item + shipping)', m(rev)], ['Fee base incl. sales tax', m(feeBase)], [`Final value fee (${AT.fmt(rate * 100, 2)}% + ${m(perOrder)})`, m(fvf)], ['Promoted Listings fee', m(adFee)], ['Your costs', m(costs)], ['Break-even sold price', m(be)]]));
      return [['Net profit', m(net), 1], ['Profit margin', pct(rev > 0 ? net / rev * 100 : 0, 1)], ['ROI on cost', pct(costs > 0 ? net / costs * 100 : 0, 1)], ['Total eBay fees', m(fees)]];
    },
  }));

  // ================================================================ PAYPAL FEES
  const PP = { gs: [2.99, 0.49], checkout: [3.49, 0.49], card: [2.89, 0.49], qr: [2.29, 0.09], micro: [4.99, 0.09], charity: [1.99, 0.49] };
  AT.tool('paypal-fee-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'mode', t: 'seg', l: 'Calculate', v: 'f', o: [['f', 'If I receive X, what do I keep?'], ['r', 'To keep X, how much to ask for?']], w: 1 },
      { n: 'amt', t: 'number', l: 'Amount', v: 500, min: 0, step: 'any' },
      { n: 'type', t: 'select', l: 'Transaction type', v: 'gs', o: [['gs', 'Goods & Services / standard (2.99% + 0.49)'], ['checkout', 'PayPal Checkout / Invoicing / Pay Later (3.49% + 0.49)'], ['card', 'Standard credit/debit card (2.89% + 0.49)'], ['qr', 'In-person / QR code over 10 (2.29% + 0.09)'], ['micro', 'Micropayments (4.99% + 0.09)'], ['charity', 'Registered charity (1.99% + 0.49)'], ['custom', 'Custom rate (% + fixed)']] },
      { n: 'cp', t: 'number', l: 'Custom percentage (%)', v: 2.99, min: 0, step: 'any', show: v => v.type === 'custom' }, { n: 'cf', t: 'number', l: 'Custom fixed fee', v: 0.49, min: 0, step: 'any', show: v => v.type === 'custom' },
      { n: 'intl', t: 'select', l: 'Where is the payer?', v: '0', o: [['0', 'Same country (domestic, +0%)'], ['1.5', 'Another country (international, +1.5%)']] },
      { n: 'fx', t: 'select', l: 'Currency conversion', v: '0', o: [['0', 'Same currency (+0%)'], ['3', 'Convert currency (+3.0%)'], ['4', 'High-spread currency (+4.0%)']] },
    ],
    compute(o, { extra }) {
      const [bp, fix] = o.type === 'custom' ? [pos(o.cp), pos(o.cf)] : PP[o.type], tp = bp + +o.intl + +o.fx, rate = tp / 100, a = pos(o.amt), m = v => money(v, o.cur);
      if (rate >= 0.99) throw new Error('The fee rate is too high.');
      const gross = o.mode === 'f' ? a : a > 0 ? (a + fix) / (1 - rate) : 0, fee = gross > 0 ? gross * rate + fix : 0, net = Math.max(0, gross - fee);
      extra.replaceChildren(kv([['Payment amount (gross)', m(gross)], ['PayPal fee', m(fee)], ['You receive (net)', m(net)], ['Fee schedule used', `${AT.fmt(tp, 2)}% + ${m(fix)}`]]),
        h('div', { class: 'row', style: { marginTop: '10px' } }, btn('Copy summary', 'copy', () => AT.copy(`Gross: ${m(gross)} | PayPal fee: ${m(fee)} | Net: ${m(net)}`), 'btn btn-s')));
      return [o.mode === 'f' ? ['You keep after PayPal fees', m(net), 1] : ['Ask the payer to send', m(gross), 1], ['PayPal fee', m(fee)], ['Effective fee rate', pct(gross > 0 ? fee / gross * 100 : 0)]];
    },
  }));

  // ================================================================ STRIPE FEES
  const STRIPE = { US: { pct: 2.9, fix: 0.30, intl: 1.5, fx: 1.0 }, UK: { pct: 1.5, fix: 0.20, intl: 1.75, fx: 2.0 }, EU: { pct: 1.5, fix: 0.25, intl: 1.75, fx: 2.0 }, CA: { pct: 2.9, fix: 0.30, intl: 1.0, fx: 2.0 }, AU: { pct: 1.75, fix: 0.30, intl: 1.75, fx: 2.0 } };
  AT.tool('stripe-fee-calculator', root => calc(root, {
    fields: [
      REGION_SEG([['US', 'US'], ['UK', 'UK'], ['EU', 'EU'], ['CA', 'Canada'], ['AU', 'Australia']], 'US'),
      { n: 'mode', t: 'seg', l: 'Calculate', v: 'f', o: [['f', 'Fee on a charge'], ['r', 'Charge needed for a net amount']], w: 1 },
      { n: 'amt', t: 'number', l: 'Amount', v: 100, min: 0, step: 'any' }, { n: 'vol', t: 'number', l: 'Transactions per month', v: 50, min: 1, step: 1 },
      { n: 'card', t: 'select', l: 'Card type', v: 'dom', o: [['dom', 'Domestic card (standard)'], ['intl', 'International card'], ['intl_fx', 'International card + currency conversion'], ['manual', 'Manually entered card (+0.5%)']] },
      { n: 'addon', t: 'select', l: 'Stripe add-on', v: '0', o: [['0', 'None (Payments only)'], ['0.4', 'Stripe Invoicing Starter (+0.4%)'], ['0.7', 'Stripe Billing / subscriptions (+0.7%)'], ['0.5', 'Stripe Tax (+0.5%)']] },
    ],
    compute(o, { extra }) {
      const r = STRIPE[o.region], cur = CUR_OF[o.region], m = v => money(v, cur);
      let p = r.pct + +o.addon; if (o.card === 'intl') p += r.intl; else if (o.card === 'intl_fx') p += r.intl + r.fx; else if (o.card === 'manual') p += 0.5;
      const rate = p / 100, a = pos(o.amt), vol = Math.max(1, Math.round(o.vol));
      const gross = o.mode === 'f' ? a : a > 0 ? (a + r.fix) / (1 - rate) : 0, fee = gross > 0 ? gross * rate + r.fix : 0, net = Math.max(0, gross - fee);
      extra.replaceChildren(kv([['Charge amount (gross)', m(gross)], ['Stripe fee', m(fee)], ['Payout (net)', m(net)], ['Rate used', `${AT.fmt(p, 2)}% + ${m(r.fix)}`], [`Monthly payout (${vol} payments)`, m(net * vol)]]));
      return [o.mode === 'f' ? ['Net payout per payment', m(net), 1] : ['Charge the customer', m(gross), 1], ['Stripe fee per payment', m(fee)], ['Effective rate', pct(gross > 0 ? fee / gross * 100 : 0)], ['Monthly Stripe fees', m(fee * vol)]];
    },
  }));

  // ================================================================ SHOPIFY PROFIT
  const SHOP = { basic: [2.9, 0.30, 39], grow: [2.7, 0.30, 105], adv: [2.5, 0.30, 399], third: [4.9, 0.30, 39] };
  AT.tool('shopify-profit-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'price', t: 'number', l: 'Average order price', v: 68, min: 0, step: 'any' }, { n: 'shipIn', t: 'number', l: 'Shipping paid by customer', v: 0, min: 0, step: 'any' },
      { n: 'cogs', t: 'number', l: 'Product cost', v: 18, min: 0, step: 'any' }, { n: 'shipOut', t: 'number', l: 'Fulfilment & shipping cost', v: 7, min: 0, step: 'any' },
      { n: 'plan', t: 'select', l: 'Shopify plan', v: 'basic', o: [['basic', 'Basic ($39/mo · 2.9% + 0.30)'], ['grow', 'Grow ($105/mo · 2.7% + 0.30)'], ['adv', 'Advanced ($399/mo · 2.5% + 0.30)'], ['third', 'Basic + third-party gateway (+2% fee)']] },
      { n: 'cpa', t: 'number', l: 'Ad spend per order (CPA)', v: 18, min: 0, step: 'any' },
      { n: 'orders', t: 'number', l: 'Orders per month', v: 250, min: 1, step: 1 }, { n: 'apps', t: 'number', l: 'Monthly apps & overhead', v: 80, min: 0, step: 'any' },
    ],
    compute(o, { extra }) {
      const [fp, ff, plan] = SHOP[o.plan], m = v => money(v, o.cur), rev = pos(o.price) + pos(o.shipIn);
      const payFee = rev > 0 ? rev * fp / 100 + ff : 0, contrib = rev - pos(o.cogs) - pos(o.shipOut) - payFee, net = contrib - pos(o.cpa);
      const orders = Math.max(1, Math.round(o.orders)), fixed = plan + pos(o.apps), mNet = net * orders - fixed;
      extra.replaceChildren(kv([['Contribution per order (before ads)', m(contrib)], ['Payment fee per order', m(payFee)], ['Monthly revenue', m(rev * orders)], ['Fixed monthly costs (plan + apps)', m(fixed)], ['Monthly net profit', m(mNet)]]),
        mNet < 0 ? warn('At these numbers the store loses money each month. Lower your ad cost per order or raise prices.') : '');
      return [['Net profit per order (after ads)', m(net), 1], ['Break-even ROAS', contrib > 0 ? AT.fmt(rev / contrib, 2) + '×' : 'N/A'], ['Max ad cost per order', m(Math.max(0, contrib))], ['Net margin', pct(rev > 0 ? net / rev * 100 : 0, 1)]];
    },
  }));

  // ================================================================ FREELANCE PLATFORM FEES
  const FL = { upwork: 10, upwork15: 15, fiverr: 20, freelancer: 10, contra: 5, card: 2.9 };
  AT.tool('freelance-fee-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'mode', t: 'seg', l: 'Calculate', v: 'f', o: [['f', 'Quote → take-home'], ['r', 'Target take-home → quote']], w: 1 },
      { n: 'plat', t: 'select', l: 'Platform', v: 'upwork', o: [['upwork', 'Upwork – standard service fee (10%)'], ['upwork15', 'Upwork – higher fee tier (15%)'], ['fiverr', 'Fiverr – seller fee (20%)'], ['freelancer', 'Freelancer.com – standard (10%)'], ['contra', 'Contra / low-fee platform (5%)'], ['card', 'Direct client invoice paid by card (2.9%)']] },
      { n: 'amt', t: 'number', l: 'Amount', v: 1500, min: 0, step: 'any' }, { n: 'wd', t: 'number', l: 'Withdrawal / payout fee (flat)', v: 0.99, min: 0, step: 'any' },
      { n: 'cnt', t: 'number', l: 'Similar projects per year', v: 24, min: 1, step: 1 },
    ],
    compute(o, { extra }) {
      const rate = FL[o.plat] / 100, a = pos(o.amt), w = pos(o.wd), c = Math.max(1, Math.round(o.cnt)), m = v => money(v, o.cur);
      const gross = o.mode === 'f' ? a : a > 0 ? (a + w) / (1 - rate) : 0, fee = gross > 0 ? gross * rate + w : 0, net = Math.max(0, gross - fee);
      extra.replaceChildren(kv([['Client pays (gross)', m(gross)], ['Platform + payout fees', m(fee)], ['You receive (net)', m(net)], [`Take-home per year (${c} projects)`, m(net * c)]]));
      return [o.mode === 'f' ? ['Your take-home', m(net), 1] : ['Quote the client', m(gross), 1], ['Fees on this project', m(fee)], ['Fees per year', m(fee * c)]];
    },
  }));

  // ================================================================ US 1099 SELF-EMPLOYMENT TAX (tax year 2026)
  const TAX_YEAR = 2026, SS_CAP = 184500;
  const BRACKETS = {
    single: { std: 16100, t: [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [640600, .35], [Infinity, .37]] },
    mfj: { std: 32200, t: [[24800, .10], [100800, .12], [211400, .22], [403550, .24], [512450, .32], [768700, .35], [Infinity, .37]] },
    hoh: { std: 24150, t: [[17700, .10], [67450, .12], [105700, .22], [201750, .24], [256200, .32], [640600, .35], [Infinity, .37]] },
  };
  const progTax = (inc, tiers) => { let tax = 0, prev = 0; for (const [lim, r] of tiers) { if (inc <= prev) break; tax += (Math.min(inc, lim) - prev) * r; prev = lim; } return tax; };
  AT.tool('freelance-tax-calculator', root => calc(root, {
    fields: [
      { n: 'gross', t: 'number', l: `Gross 1099 income in ${TAX_YEAR} ($)`, v: 95000, min: 0, step: 'any' }, { n: 'exp', t: 'number', l: 'Deductible business expenses ($)', v: 12000, min: 0, step: 'any' },
      { n: 'st', t: 'select', l: 'Filing status', v: 'single', o: [['single', 'Single ($16,100 standard deduction)'], ['mfj', 'Married filing jointly ($32,200)'], ['hoh', 'Head of household ($24,150)']] },
      { n: 'state', t: 'select', l: 'State income tax (approximate effective rate)', v: '0', o: [['0', '0% – TX, FL, WA, NV, WY, TN, SD, AK, NH'], ['3.07', '3.07% – Pennsylvania'], ['4.25', '4.25% – Michigan'], ['4.4', '4.40% – Colorado'], ['4.5', '4.50% – North Carolina'], ['4.95', '4.95% – Illinois'], ['5', '5.00% – Massachusetts / Utah'], ['5.39', '5.39% – Georgia'], ['6.5', '6.50% – New York (average effective)'], ['7.5', '7.50% – California (average effective)'], ['custom', 'Custom state rate…']] },
      { n: 'sc', t: 'number', l: 'Custom state rate (%)', v: 5, min: 0, max: 15, step: 'any', show: v => v.state === 'custom' },
      { n: 'qbi', t: 'check', l: 'Apply the 20% QBI deduction (Section 199A)', v: true },
      { n: 'sep', t: 'number', l: 'Solo 401(k) / SEP-IRA / HSA contributions ($)', v: 0, min: 0, step: 'any' },
    ],
    compute(o, { extra, wide }) {
      const m = v => money(v, 'USD'), profit = Math.max(0, pos(o.gross) - pos(o.exp)), seBase = profit * 0.9235;
      const ss = Math.min(seBase, SS_CAP) * 0.124, med = seBase * 0.029, addMed = Math.max(0, seBase - (o.st === 'mfj' ? 250000 : 200000)) * 0.009, seTax = ss + med + addMed;
      const b = BRACKETS[o.st], agi = Math.max(0, profit - (ss + med) / 2 - pos(o.sep)), preQbi = Math.max(0, agi - b.std);
      const qbi = o.qbi ? Math.min(profit * 0.2, preQbi * 0.2) : 0, fed = progTax(Math.max(0, preQbi - qbi), b.t);
      const stRate = (o.state === 'custom' ? pos(o.sc) : +o.state) / 100, stTax = Math.max(0, agi - b.std * 0.5) * stRate;
      const total = seTax + fed + stTax, take = Math.max(0, profit - total), q = total / 4;
      extra.replaceChildren(kv([['Net profit (income − expenses)', m(profit)], ['Self-employment tax (15.3%)', m(seTax)], ['Federal income tax', m(fed)], ['State income tax (estimate)', m(stTax)], ['Take-home after tax', m(take)]]));
      wide.replaceChildren(h('p', { class: 'lbl', style: { margin: '18px 0 8px' } }, `Estimated quarterly payments for ${TAX_YEAR} (Form 1040-ES)`),
        table(['Payment', 'Due date', 'Amount'], [['Q1', `April 15, ${TAX_YEAR}`, m(q)], ['Q2', `June 15, ${TAX_YEAR}`, m(q)], ['Q3', `September 15, ${TAX_YEAR}`, m(q)], ['Q4', `January 15, ${TAX_YEAR + 1}`, m(q)]]),
        h('p', { class: 'muted', style: { fontSize: '13px', marginTop: '10px' } }, `Uses ${TAX_YEAR} IRS brackets, standard deductions and the $${SS_CAP.toLocaleString('en-US')} Social Security wage base. It is an estimate, not tax advice: credits, other income and state rules can change your result.`));
      return [['Quarterly estimated payment', m(q), 1], ['Total tax for the year', m(total)], ['Effective tax rate', pct(profit > 0 ? total / profit * 100 : 0, 1)], ['Monthly take-home', m(take / 12)]];
    },
  }));

  // ================================================================ HOURLY ⇄ SALARY
  AT.tool('hourly-to-salary-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'mode', t: 'seg', l: 'Convert', v: 'h', o: [['h', 'Hourly → salary'], ['s', 'Salary → hourly']], w: 1 },
      { n: 'val', t: 'number', l: 'Hourly wage or annual salary', v: 35, min: 0, step: 'any' },
      { n: 'hrs', t: 'number', l: 'Hours per week', v: 40, min: 1, max: 100, step: 'any' }, { n: 'wks', t: 'number', l: 'Paid weeks per year', v: 52, min: 1, max: 52, step: 1 },
      { n: 'ot', t: 'number', l: 'Overtime hours per week (paid 1.5×)', v: 0, min: 0, max: 40, step: 'any' }, { n: 'tax', t: 'number', l: 'Estimated tax rate (%) for take-home pay', v: 22, min: 0, max: 60, step: 'any' },
    ],
    compute(o, { extra }) {
      const effH = (Math.max(1, o.hrs) + pos(o.ot) * 1.5) * Math.max(1, o.wks), m = v => money(v, o.cur);
      const hourly = o.mode === 'h' ? pos(o.val) : pos(o.val) / effH, annual = o.mode === 'h' ? hourly * effH : pos(o.val), net = annual * (1 - Math.min(70, pos(o.tax)) / 100);
      extra.replaceChildren(kv([['Hourly', m(hourly)], ['Daily (8 hours)', m(hourly * 8)], ['Weekly', m(annual / 52)], ['Every two weeks (bi-weekly)', m(annual / 26)], ['Twice a month (semi-monthly)', m(annual / 24)], ['Monthly', m(annual / 12)], ['Yearly', m(annual)]]));
      return [o.mode === 'h' ? ['Gross annual salary', m(annual), 1] : ['Equivalent hourly rate', m(hourly) + ' / hr', 1], ['Take-home per year', m(net)], ['Take-home per month', m(net / 12)]];
    },
  }));

  // ================================================================ MORTGAGE
  function amortize(loan, r, months, extra) {
    const pi = r > 0 ? loan * r * (1 + r) ** months / ((1 + r) ** months - 1) : loan / months;
    let bal = loan, ti = 0, m = 0, yp = 0, yi = 0; const rows = [];
    while (bal > 0.01 && m < months + 1) { m++; const int = bal * r, pr = Math.min(bal, pi - int + extra); bal = Math.max(0, bal - pr); ti += int; yp += pr; yi += int; if (m % 12 === 0 || bal <= 0.01) { rows.push([Math.ceil(m / 12), yp, yi, bal]); yp = yi = 0; } }
    return { pi, ti, months: m, rows };
  }
  AT.tool('mortgage-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'price', t: 'number', l: 'Home price', v: 420000, min: 0, step: 'any' }, { n: 'down', t: 'number', l: 'Down payment (%)', v: 20, min: 0, max: 95, step: 'any' },
      { n: 'rate', t: 'number', l: 'Interest rate (APR %)', v: 6.5, min: 0, max: 25, step: 'any' },
      { n: 'term', t: 'select', l: 'Loan term', v: '30', o: [['30', '30-year fixed'], ['25', '25-year fixed'], ['20', '20-year fixed'], ['15', '15-year fixed'], ['10', '10-year fixed']] },
      { n: 'tax', t: 'number', l: 'Property tax per year', v: 4800, min: 0, step: 'any' }, { n: 'ins', t: 'number', l: 'Home insurance per year', v: 1800, min: 0, step: 'any' },
      { n: 'hoa', t: 'number', l: 'HOA fees per month', v: 0, min: 0, step: 'any' }, { n: 'pmi', t: 'number', l: 'PMI rate (% per year, if under 20% down)', v: 0.65, min: 0, max: 3, step: 'any' },
      { n: 'extra', t: 'number', l: 'Extra principal per month', v: 200, min: 0, step: 'any' },
    ],
    compute(o, { extra, wide }) {
      const m = v => money(v, o.cur), price = pos(o.price), downAmt = price * Math.min(95, pos(o.down)) / 100, loan = Math.max(0, price - downAmt);
      if (!(loan > 0)) throw new Error('Enter a home price larger than the down payment.');
      const r = pos(o.rate) / 1200, n = +o.term * 12, xp = pos(o.extra), base = amortize(loan, r, n, 0), fast = amortize(loan, r, n, xp);
      const moTax = pos(o.tax) / 12, pmi = loan > price * 0.8 ? loan * pos(o.pmi) / 1200 : 0, other = pos(o.ins) / 12 + pos(o.hoa) + pmi;
      const total = base.pi + xp + moTax + other, saved = Math.max(0, base.ti - fast.ti), savedM = Math.max(0, base.months - fast.months);
      extra.replaceChildren(donut([['Principal & interest', base.pi + xp, C1], ['Property tax', moTax, C2], ['Insurance, HOA & PMI', other, C3]]),
        kv([['Loan amount', m(loan)], ['Down payment', m(downAmt)], pmi ? ['PMI per month (until 20% equity)', m(pmi)] : null, ['Total interest (no extra payments)', m(base.ti)], [`Total interest (with ${m(xp)} extra)`, m(fast.ti)]]));
      const rows = xp ? fast.rows : base.rows;
      wide.replaceChildren(h('div', { class: 'row', style: { marginTop: '18px' } }, h('b', null, 'Amortization by year'),
        btn('Download schedule (CSV)', 'download', () => AT.download(new Blob([csv([['Year', 'Principal', 'Interest', 'Balance'], ...rows.map(x => [x[0], x[1].toFixed(2), x[2].toFixed(2), x[3].toFixed(2)])])], { type: 'text/csv' }), 'mortgage-schedule.csv'), 'btn btn-s')),
        table(['Year', 'Principal paid', 'Interest paid', 'Balance'], rows.map(x => [x[0], m(x[1]), m(x[2]), m(x[3])])));
      return [['Total monthly payment', m(total), 1], ['Principal & interest', m(base.pi)], ['Interest saved by extra payments', m(saved)], ['Paid off earlier by', savedM ? `${Math.floor(savedM / 12)} y ${savedM % 12} m` : '—']];
    },
  }));

  // ================================================================ AUTO LOAN
  AT.tool('auto-loan-calculator', root => calc(root, {
    cur: true,
    fields: [
      { n: 'price', t: 'number', l: 'Vehicle price', v: 36000, min: 0, step: 'any' }, { n: 'down', t: 'number', l: 'Down payment', v: 5000, min: 0, step: 'any' },
      { n: 'trade', t: 'number', l: 'Trade-in value', v: 4000, min: 0, step: 'any' }, { n: 'tax', t: 'number', l: 'Sales tax (%)', v: 7, min: 0, max: 25, step: 'any' },
      { n: 'fees', t: 'number', l: 'Title, registration & doc fees', v: 650, min: 0, step: 'any' }, { n: 'apr', t: 'number', l: 'Interest rate (APR %)', v: 6.4, min: 0, max: 40, step: 'any' },
      { n: 'term', t: 'select', l: 'Loan term', v: '60', o: [['36', '36 months (3 years)'], ['48', '48 months (4 years)'], ['60', '60 months (5 years)'], ['72', '72 months (6 years)'], ['84', '84 months (7 years)']] },
    ],
    compute(o, { extra, wide }) {
      const m = v => money(v, o.cur), price = pos(o.price), trade = pos(o.trade), taxAmt = Math.max(0, price - trade) * pos(o.tax) / 100;
      const otd = price + taxAmt + pos(o.fees), loan = Math.max(0, otd - pos(o.down) - trade), r = pos(o.apr) / 1200;
      const pay = n => r > 0 ? loan * r * (1 + r) ** n / ((1 + r) ** n - 1) : loan / n, n = +o.term, mo = pay(n), tot = mo * n;
      extra.replaceChildren(kv([['Sales tax', m(taxAmt)], ['Out-the-door price', m(otd)], ['Amount financed', m(loan)], ['Total of payments', m(tot)]]));
      wide.replaceChildren(h('p', { class: 'lbl', style: { margin: '18px 0 8px' } }, 'Compare loan terms'),
        table(['Term', 'Monthly payment', 'Total interest', 'Total of payments'], [36, 48, 60, 72, 84].map(t => [`${t} months${t === n ? ' ✓' : ''}`, m(pay(t)), m(pay(t) * t - loan), m(pay(t) * t)])));
      return [['Monthly payment', m(mo), 1], ['Amount financed', m(loan)], ['Total interest', m(Math.max(0, tot - loan))], ['Total cost of the car', m(pos(o.down) + trade + tot)]];
    },
  }));

  // ================================================================ INVOICE GENERATOR
  AT.tool('invoice-generator', root => {
    root.replaceChildren();
    const today = new Date(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const saved = AT.store.get('invoice', {});
    const f = AT.fields([
      { n: 'num', t: 'text', l: 'Invoice number', v: saved.next || 'INV-1001' }, { n: 'cur', t: 'select', l: 'Currency', v: saved.cur || defCur() || 'USD', o: CURS.filter(c => c[0]) },
      { n: 'date', t: 'date', l: 'Issue date', v: iso(today) }, { n: 'due', t: 'date', l: 'Due date', v: iso(new Date(today.getTime() + 14 * 864e5)) },
      { n: 'from', t: 'textarea', l: 'From (your business)', v: saved.from ?? 'Your Business Name\n123 Main Street, City\nyou@example.com', rows: 3 },
      { n: 'to', t: 'textarea', l: 'Bill to (client)', v: 'Client Company\nClient address\nclient@example.com', rows: 3 },
      { n: 'tax', t: 'number', l: 'Tax / VAT / GST (%)', v: saved.tax ?? 0, min: 0, max: 100, step: 'any' }, { n: 'disc', t: 'number', l: 'Discount (%)', v: 0, min: 0, max: 100, step: 'any' },
      { n: 'notes', t: 'textarea', l: 'Payment instructions / notes', v: saved.notes ?? 'Payment due within 14 days by bank transfer. Thank you for your business!', rows: 2, w: 1 },
    ], () => render());
    f.el.querySelectorAll('textarea').forEach(t => { t.style.fontFamily = 'inherit'; t.style.minHeight = '0'; });
    let items = [{ d: 'Website design', q: 1, r: 1200 }, { d: 'SEO setup (hours)', q: 6, r: 95 }];
    const list = h('div'), prev = h('div', { class: 'inv-prev', style: { border: '1px solid var(--line)', borderRadius: '14px', padding: '22px', background: 'var(--card)', overflowX: 'auto' } });
    const addRow = btn('Add line item', 'plus', () => { items.push({ d: '', q: 1, r: 0 }); rows(); render(); }, 'btn btn-s');
    function rows() {
      list.replaceChildren(h('div', { class: 'lbl', style: { margin: '14px 0 6px' } }, 'Line items'), ...items.map((it, i) => {
        const inp = (k, ph, type = 'text', w) => h('input', { class: 'inp', type, placeholder: ph, value: it[k], step: type === 'number' ? 'any' : null, min: type === 'number' ? 0 : null, inputmode: type === 'number' ? 'decimal' : null, 'aria-label': ph, style: { flex: w || '1 1 80px', minWidth: 0 },
          oninput: e => { it[k] = type === 'number' ? AT.num(e.target.value) : e.target.value; render(); } });
        return h('div', { class: 'row', style: { gap: '6px', marginBottom: '6px', flexWrap: 'nowrap' } }, inp('d', 'Description', 'text', '3 1 160px'), inp('q', 'Qty', 'number'), inp('r', 'Rate', 'number'),
          h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Remove line', html: ic('trash-2'), onclick: () => { if (items.length > 1) { items.splice(i, 1); rows(); render(); } } }));
      }), addRow);
    }
    const totals = o => { const sub = items.reduce((a, it) => a + pos(it.q) * pos(it.r), 0), disc = sub * Math.min(100, pos(o.disc)) / 100, tax = (sub - disc) * pos(o.tax) / 100; return { sub, disc, tax, total: sub - disc + tax }; };
    function render() {
      const o = f.get(), t = totals(o), m = v => money(v, o.cur), e = AT.esc;
      prev.innerHTML = `<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap"><div><div style="font-size:26px;font-weight:800;letter-spacing:.5px">INVOICE</div><div class="muted"># ${e(o.num)}</div></div>
        <div style="text-align:right;font-size:14px"><div>Issued: <b>${e(o.date)}</b></div><div>Due: <b>${e(o.due)}</b></div></div></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:18px 0;font-size:14px;white-space:pre-line"><div><div class="lbl">From</div>${e(o.from)}</div><div><div class="lbl">Bill to</div>${e(o.to)}</div></div>
        <table class="tbl" style="width:100%"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${items.map(it => `<tr><td>${e(it.d || '—')}</td><td class="num">${e(AT.fmt(pos(it.q), 2))}</td><td class="num">${e(m(pos(it.r)))}</td><td class="num">${e(m(pos(it.q) * pos(it.r)))}</td></tr>`).join('')}</tbody></table>
        <dl class="kv" style="max-width:320px;margin:14px 0 0 auto"><dt>Subtotal</dt><dd>${e(m(t.sub))}</dd>${t.disc ? `<dt>Discount (${e(o.disc)}%)</dt><dd>−${e(m(t.disc))}</dd>` : ''}${t.tax ? `<dt>Tax (${e(o.tax)}%)</dt><dd>${e(m(t.tax))}</dd>` : ''}<dt><b>Total due</b></dt><dd><b>${e(m(t.total))}</b></dd></dl>
        ${o.notes ? `<p class="muted" style="margin-top:16px;font-size:13px;white-space:pre-line">${e(o.notes)}</p>` : ''}`;
    }
    async function pdf() {
      const o = f.get(), t = totals(o);
      await AT.load('pdflib');
      const doc = await AT.newPdf(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const safe = s => { s = String(s ?? ''); try { font.encodeText(s); return s; } catch { return [...s].map(ch => { try { font.encodeText(ch); return ch; } catch { return '?'; } }).join(''); } };
      const m = v => { const s = money(v, o.cur); try { font.encodeText(s); return s; } catch { return `${o.cur} ${AT.fmt(v, 2)}`; } };
      const W = 595.28, H = 841.89, M = 50; let page = doc.addPage([W, H]), y = H - M;
      const text = (s, x, yy, { size = 10, f = font, right = false, color } = {}) => { s = safe(s); page.drawText(s, { x: right ? x - f.widthOfTextAtSize(s, size) : x, y: yy, size, font: f, color: color || PDFLib.rgb(0.1, 0.1, 0.12) }); };
      const wrap = (s, maxW, size = 10) => { const out = []; for (const para of safe(s).split('\n')) { let line = ''; for (const w of para.split(' ')) { const t2 = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t2, size) > maxW && line) { out.push(line); line = w; } else line = t2; } out.push(line); } return out; };
      const gray = PDFLib.rgb(0.42, 0.42, 0.48);
      text('INVOICE', M, y - 10, { size: 24, f: bold }); text(`# ${o.num}`, M, y - 30, { color: gray });
      text(`Issued: ${o.date}`, W - M, y - 10, { right: true }); text(`Due: ${o.due}`, W - M, y - 26, { right: true });
      y -= 70;
      text('FROM', M, y, { size: 8, f: bold, color: gray }); text('BILL TO', W / 2, y, { size: 8, f: bold, color: gray });
      const fl = wrap(o.from, W / 2 - M - 10), tl = wrap(o.to, W / 2 - M - 10);
      for (let i = 0; i < Math.max(fl.length, tl.length); i++) { if (fl[i]) text(fl[i], M, y - 14 - i * 13); if (tl[i]) text(tl[i], W / 2, y - 14 - i * 13); }
      y -= 30 + Math.max(fl.length, tl.length) * 13;
      const cols = [M, W - M - 230, W - M - 130, W - M];
      const header = () => { page.drawRectangle({ x: M - 6, y: y - 6, width: W - 2 * M + 12, height: 20, color: PDFLib.rgb(0.95, 0.95, 0.97) }); text('Description', cols[0], y, { f: bold }); text('Qty', cols[1], y, { f: bold, right: true }); text('Rate', cols[2], y, { f: bold, right: true }); text('Amount', cols[3], y, { f: bold, right: true }); y -= 22; };
      header();
      for (const it of items) {
        const dl = wrap(it.d || '—', cols[1] - M - 60);
        if (y - dl.length * 13 < M + 120) { page = doc.addPage([W, H]); y = H - M; header(); }
        dl.forEach((l, i) => text(l, cols[0], y - i * 13));
        text(AT.fmt(pos(it.q), 2), cols[1], y, { right: true }); text(m(pos(it.r)), cols[2], y, { right: true }); text(m(pos(it.q) * pos(it.r)), cols[3], y, { right: true });
        y -= dl.length * 13 + 8;
      }
      y -= 6; page.drawLine({ start: { x: W - M - 230, y: y + 8 }, end: { x: W - M, y: y + 8 }, thickness: 0.7, color: gray });
      const tl2 = [['Subtotal', m(t.sub)], t.disc ? [`Discount (${o.disc}%)`, '-' + m(t.disc)] : null, t.tax ? [`Tax (${o.tax}%)`, m(t.tax)] : null].filter(Boolean);
      for (const [k, v] of tl2) { text(k, W - M - 230, y - 6); text(v, W - M, y - 6, { right: true }); y -= 16; }
      text('Total due', W - M - 230, y - 10, { size: 13, f: bold }); text(m(t.total), W - M, y - 10, { size: 13, f: bold, right: true }); y -= 40;
      if (o.notes) wrap(o.notes, W - 2 * M, 9).forEach((l, i) => text(l, M, y - i * 12, { size: 9, color: gray }));
      const blob = await AT.savePdf(doc);
      AT.download(blob, `${(o.num || 'invoice').replace(/[^\w.-]+/g, '_')}.pdf`); AT.track();
      const next = String(o.num).replace(/(\d+)(?!.*\d)/, d => String(+d + 1).padStart(d.length, '0'));
      AT.store.set('invoice', { from: o.from, notes: o.notes, cur: o.cur, tax: o.tax, next: next !== o.num ? next : o.num });
      AT.toast('Invoice PDF downloaded. Your details are remembered on this device.');
    }
    const actions = h('div', { class: 'row', style: { marginTop: '14px' } },
      btn('Download PDF', 'download', () => pdf().catch(e => AT.showError(actions, e)), 'btn btn-p'), btn('Print', 'file-text', () => {
        const w = window.open('', '_blank'); if (!w) return AT.toast('Allow pop-ups to print', 'err');
        w.document.write(`<!doctype html><title>${AT.esc(f.get().num)}</title><style>body{font:14px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;margin:40px}.muted{color:#666}.lbl{font-size:11px;font-weight:700;text-transform:uppercase;color:#666;margin-bottom:4px}table{border-collapse:collapse}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}.num{text-align:right}dl{display:grid;grid-template-columns:1fr auto;gap:6px 16px}dd{margin:0;text-align:right}</style>${prev.innerHTML}`);
        w.document.close(); w.focus(); w.print();
      }));
    root.append(h('div', { class: 'two' }, h('div', null, f.el, list), h('div', null, h('div', { class: 'lbl', style: { marginBottom: '6px' } }, 'Preview'), prev, actions)));
    rows(); render();
  });
})();
