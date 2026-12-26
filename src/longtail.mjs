// Long-tail pages: one page per common amount, e.g. /tools/hourly-to-salary/35-an-hour.
// They are variants (variantOf) of a main calculator, which opens with the page's amount filled in.
// Every figure is worked out here, so the text, the tables and the calculator always agree.
// Add or remove a page by editing WAGES, PAYMENTS, ETSY_PRICES or STATES. Keep the lists short: only amounts people really search for.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const WAGES = [15, 18, 20, 22, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];
const PAYMENTS = [50, 100, 200, 500, 1000, 5000];

const usd = (v, dp = 2) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: dp, maximumFractionDigits: dp });
const short = v => usd(v, Number.isInteger(+v.toFixed(2)) ? 0 : 2);   // $72,800 but $6,066.67
const table = (head, rows) => `<div class="tblwrap"><table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function wagePage(w, i) {
  const year = w * 2080, name = `$${w} an Hour`;
  const near = [WAGES[i - 1], WAGES[i + 1]].filter(Boolean);
  return {
    slug: `hourly-to-salary/${w}-an-hour`, variantOf: 'hourly-to-salary-calculator', chip: `$${w}`, defaults: { val: w, cur: 'USD' },
    cat: 'calc', icon: 'banknote', kind: 'instant', script: 'finance', appCat: 'FinanceApplication',
    name: `${name} Salary Calculator`, h1: `$${w} an Hour Is How Much a Year?`,
    title: `$${w} an Hour Is How Much a Year? ${short(year)} Salary`,
    meta: `$${w} an hour is ${short(year)} a year before tax at 40 hours a week. See monthly, bi-weekly and weekly pay, part-time hours, overtime and take-home estimates.`,
    lead: `$${w} an hour is ${short(year)} a year before tax, working 40 hours a week for 52 paid weeks.`,
    desc: `Yearly, monthly and weekly pay at $${w} an hour`, k: `${w} an hour salary per year annual`,
    about: `<p>A full-time year is 40 hours × 52 weeks = 2,080 paid hours, so $${w} × 2,080 = <strong>${short(year)}</strong> before tax. That is about <strong>${short(year / 12)} a month</strong> or <strong>${short(year / 26)} every two weeks</strong>. The calculator above starts at $${w}; change the hours, paid weeks or tax rate to match your job.</p>`,
    steps: [`Keep $${w} as the hourly wage, or type your exact rate.`, 'Set your hours per week, paid weeks per year and any overtime.', 'Enter your own tax rate to estimate take-home pay.'],
    article: `<h2>$${w} an hour by pay period</h2>
${table(['Pay period', 'Before tax'], [['8-hour day', short(w * 8)], ['Week (40 hours)', short(w * 40)], ['Every two weeks', short(w * 80)], ['Twice a month', short(year / 24)], ['Month', short(year / 12)], ['Year', short(year)]])}
<h2>If you do not work 40 hours</h2>
${table(['Hours a week', 'Per week', 'Per month', 'Per year (52 weeks)', 'Per year (50 weeks)'], [20, 30, 35, 37.5, 40].map(h => [h, short(w * h), short(w * h * 52 / 12), short(w * h * 52), short(w * h * 50)]))}
<p>Use the 50-week column if you take two weeks off without pay, which is common for contractors and temporary staff.</p>
<h2>Overtime at $${w} an hour</h2>
<p>At time and a half, each overtime hour pays <strong>${short(w * 1.5)}</strong>. Five overtime hours every week would add ${short(w * 7.5)} a week, or ${short(w * 7.5 * 52)} over a full year, for a total of ${short(year + w * 7.5 * 52)} before tax.</p>
<h2>What a tax rate does to ${short(year)}</h2>
${table(['Total tax rate', 'Take-home per year', 'Take-home per month', 'Every two weeks'], [10, 15, 20, 25, 30].map(t => [`${t}%`, short(year * (1 - t / 100)), short(year * (1 - t / 100) / 12), short(year * (1 - t / 100) / 26)]))}
<p>These are examples, not a tax calculation. Your real rate depends on where you live, your filing status and your deductions.</p>`,
    faqs: [
      { q: `How much is $${w} an hour per month?`, a: `About ${short(year / 12)} before tax, working 40 hours a week. Months have different numbers of working days, so this is the yearly pay divided by 12.` },
      { q: `Is $${w} an hour the same as a ${short(year)} salary?`, a: `Only if all 52 weeks are paid. With two unpaid weeks off, $${w} an hour comes to ${short(w * 2000)} a year.` },
      ...near.map(n => ({ q: `How does $${w} compare with $${n} an hour?`, a: `$${n} an hour is ${short(n * 2080)} a year full time, which is ${short(Math.abs(n - w) * 2080)} ${n > w ? 'more' : 'less'} than $${w} an hour before tax.` })),
    ],
    related: ['hourly-to-salary-calculator', 'freelance-tax-calculator', 'freelance-fee-calculator', 'percentage-calculator', 'compound-interest-calculator', 'loan-emi-calculator'],
  };
}

// Same rates as the PayPal Fee Calculator (PP in static/assets/js/tools/finance.js). Change both together.
const PAYPAL = [['Goods & Services', 2.99, 0.49], ['Checkout or invoice', 3.49, 0.49], ['Standard card payment', 2.89, 0.49], ['In person / QR code', 2.29, 0.09]];
const fee = (a, p, f) => Math.round((a * p / 100 + f) * 100) / 100;
const ask = (a, p, f) => Math.round((a + f) / (1 - p / 100) * 100) / 100;

function paypalPage(a) {
  const amt = short(a), gs = fee(a, 2.99, 0.49), inv = fee(a, 3.49, 0.49), intl = fee(a, 4.49, 0.49), fx = fee(a, 7.49, 0.49);
  return {
    slug: `paypal-fee/${a}-dollars`, variantOf: 'paypal-fee-calculator', chip: amt, defaults: { amt: a, cur: 'USD' },
    cat: 'biz', icon: 'wallet', kind: 'instant', script: 'finance', appCat: 'FinanceApplication',
    name: `${amt} PayPal Fee Calculator`, h1: `PayPal Fee on ${amt}`,
    title: `PayPal Fee on ${amt}: You Keep ${usd(a - gs)} (US Rates)`,
    meta: `PayPal takes ${usd(gs)} from a ${amt} Goods & Services payment in the US, so you keep ${usd(a - gs)}. See invoice, card and international fees and what to ask for.`,
    lead: `PayPal takes ${usd(gs)} from a ${amt} US Goods & Services payment, so you keep ${usd(a - gs)}.`,
    desc: `What PayPal takes from a ${amt} payment`, k: `paypal fee on ${a} dollars`,
    about: `<p>The US Goods &amp; Services fee is 2.99% + $0.49. On ${amt} that is ${usd(a * 0.0299)} + $0.49 = <strong>${usd(gs)}</strong>, or ${(gs / a * 100).toFixed(2)}% of the payment. The calculator above starts at ${amt}; switch the payment type or payer country to match yours.</p>`,
    steps: [`Keep ${amt} as the amount, or type your own.`, 'Pick the payment type and whether the payer is in another country.', 'Switch to “To keep X” to see what to ask for instead.'],
    article: `<h2>Fee on ${amt} by payment type</h2>
${table(['Payment type', 'Rate', 'PayPal fee', 'You keep'], PAYPAL.map(([n, p, f]) => [n.replace('&', '&amp;'), `${p}% + ${usd(f)}`, usd(fee(a, p, f)), usd(a - fee(a, p, f))]))}
<h2>When the payer is in another country</h2>
<p>An international payment adds 1.5%, so the Goods &amp; Services fee on ${amt} rises to <strong>${usd(intl)}</strong> and you keep ${usd(a - intl)}. If PayPal also converts the currency at a 3% markup, the total cost is about ${usd(fx)}, leaving ${usd(a - fx)}.</p>
<h2>How to receive exactly ${amt}</h2>
<p>Adding the ${usd(gs)} fee on top is not quite enough, because PayPal also charges its percentage on the extra money. Ask for these amounts instead:</p>
${table(['Payment type', 'Ask for', 'You receive'], PAYPAL.map(([n, p, f]) => [n.replace('&', '&amp;'), usd(ask(a, p, f)), amt]))}
<p>Rates are PayPal’s standard US rates as used in our <a href="/tools/paypal-fee-calculator">PayPal Fee Calculator</a>. Your account may have different rates, so check your PayPal fee page before you quote a price.</p>`,
    faqs: [
      { q: `How much do I get from ${amt} on PayPal?`, a: `${usd(a - gs)} from a domestic US Goods & Services payment, or ${usd(a - inv)} if it was paid through a PayPal invoice or Checkout.` },
      { q: `How much should I charge to receive ${amt}?`, a: `Ask for ${usd(ask(a, 2.99, 0.49))} for Goods & Services, or ${usd(ask(a, 3.49, 0.49))} when you send a PayPal invoice.` },
    ],
    related: ['paypal-fee-calculator', 'stripe-fee-calculator', 'invoice-generator', 'freelance-fee-calculator', 'etsy-fee-calculator', 'ebay-fee-calculator'],
  };
}

// ---------------------------------------------------------------- ETSY FEES ON ONE ITEM PRICE
// Same US rates as the Etsy Fee Calculator (ETSY.US in static/assets/js/tools/finance.js). Change both together.
const ETSY_PRICES = [10, 25, 50, 100];
const etsy = (price, ship = 0, off = 0) => { const rev = price + ship, list = 0.2, trans = rev * 0.065, pay = rev * 0.03 + 0.25, ads = Math.min(100, rev * off); return { list, trans, pay, ads, total: list + trans + pay + ads, keep: rev - (list + trans + pay + ads) }; };
const r2 = v => Math.round(v * 100) / 100;
function etsyPage(p, i) {
  const f = etsy(p), fs = etsy(p, 5), o15 = etsy(p, 0, 0.15), o12 = etsy(p, 0, 0.12), amt = short(p);
  const toKeep = r2((p + 0.45) / 0.905), toKeep15 = r2((p + 0.45) / 0.755), near = [ETSY_PRICES[i - 1], ETSY_PRICES[i + 1]].filter(Boolean);
  return {
    slug: `etsy-fee/${p}-dollar-item`, variantOf: 'etsy-fee-calculator', chip: amt, defaults: { region: 'US', price: p, ship: 0, cogs: 0, shipCost: 0, offsite: '0', ads: 0, qty: 1 },
    cat: 'biz', icon: 'store', kind: 'instant', script: 'finance', appCat: 'FinanceApplication',
    name: `Etsy Fees on a ${amt} Item`, h1: `Etsy Fees on a ${amt} Item`,
    title: `Etsy Fees on a ${amt} Item: You Keep ${usd(f.keep)} (US, 2026)`,
    meta: `Etsy takes ${usd(f.total)} from a ${amt} sale with free shipping: ${usd(f.list)} listing, ${usd(f.trans)} transaction and ${usd(f.pay)} processing. See shipping, Offsite Ads and pricing.`,
    lead: `Etsy takes ${usd(f.total)} from a ${amt} US sale with free shipping, so you keep ${usd(f.keep)} before your own costs.`,
    desc: `What Etsy takes from a ${amt} sale`, k: `etsy fees on ${p} dollar item etsy fee ${p}`,
    about: `<p>A US Etsy sale pays three fees: the <strong>$0.20 listing fee</strong>, a <strong>6.5% transaction fee</strong> on the item price plus shipping, and <strong>payment processing of 3% + $0.25</strong>. On a ${amt} item with free shipping that is ${usd(f.list)} + ${usd(f.trans)} + ${usd(f.pay)} = <strong>${usd(f.total)}</strong>, or ${(f.total / p * 100).toFixed(1)}% of the price. The calculator above starts with this sale; add your material and shipping costs to see your real profit.</p>`,
    steps: [`Keep ${amt} as the item price, or type your own.`, 'Add the shipping you charge, your material cost and your real shipping cost.', 'Pick an Offsite Ads option if the sale came from one of Etsy’s ads.'],
    article: `<h2>Etsy fees on a ${amt} sale</h2>
${table(['Fee', 'Free shipping', `With ${usd(5)} shipping charged`], [['Listing fee', usd(f.list), usd(fs.list)], ['Transaction fee (6.5%)', usd(f.trans), usd(fs.trans)], ['Payment processing (3% + $0.25)', usd(f.pay), usd(fs.pay)], ['<strong>Total Etsy fees</strong>', `<strong>${usd(f.total)}</strong>`, `<strong>${usd(fs.total)}</strong>`], ['You receive', usd(f.keep), usd(fs.keep)]])}
<p>Etsy also charges its fees on shipping, so charging ${usd(5)} for shipping adds ${usd(fs.total - f.total)} in fees. The ${usd(fs.keep)} you receive then has to cover what the postage really costs you.</p>
<h2>If the sale came from an Offsite Ad</h2>
<p>When a buyer finds your item through an Etsy ad on Google, Instagram or another site and buys it, Etsy adds an Offsite Ads fee: 15% if your shop sold under $10,000 in the past 12 months, or 12% above that.</p>
${table(['Offsite Ads fee', 'Total Etsy fees', 'You receive'], [['None', usd(f.total), usd(f.keep)], ['12% (larger shops)', usd(o12.total), usd(o12.keep)], ['15% (most shops)', usd(o15.total), usd(o15.keep)]])}
<h2>What to charge to receive ${amt}</h2>
<p>To be left with ${amt} after Etsy’s fees, with free shipping, list the item at <strong>${usd(toKeep)}</strong>. If you want to stay above ${amt} even when a sale comes from an Offsite Ad at 15%, you would need <strong>${usd(toKeep15)}</strong>. Your material, packaging and postage come on top, so put them into the calculator to find a price with a real profit.</p>
<p>Fees use Etsy’s standard US rates for a US bank account, as in our <a href="/tools/etsy-fee-calculator">Etsy Fee Calculator</a>. The 3% + $0.25 processing fee is also charged on any sales tax the buyer pays, so the real fee is a few cents higher in states with sales tax.</p>`,
    faqs: [
      { q: `How much does Etsy take from a ${amt} sale?`, a: `${usd(f.total)} with free shipping: ${usd(f.list)} listing fee, ${usd(f.trans)} transaction fee and ${usd(f.pay)} payment processing. That leaves ${usd(f.keep)} before your own costs.` },
      { q: `What should I charge on Etsy to make ${amt}?`, a: `${usd(toKeep)} covers Etsy’s standard fees with free shipping. Add your material, packaging and postage costs on top to make a profit.` },
      ...near.map(n => { const g = etsy(n); return { q: `How do the fees compare with a ${short(n)} item?`, a: `On a ${short(n)} item Etsy takes ${usd(g.total)} (${(g.total / n * 100).toFixed(1)}%), compared with ${usd(f.total)} (${(f.total / p * 100).toFixed(1)}%) on ${amt}. The fixed $0.20 and $0.25 weigh more on cheaper items.` }; }),
    ],
    related: ['etsy-fee-calculator', 'ebay-fee-calculator', 'shopify-profit-calculator', 'paypal-fee-calculator', 'stripe-fee-calculator', 'invoice-generator'],
  };
}

// ---------------------------------------------------------------- 1099 TAX BY STATE
// The figures come from the same engine the calculator runs (static/assets/js/tools/tax-us.js), so they always agree.
const ctx = {}; vm.runInNewContext(readFileSync(new URL('../static/assets/js/tools/tax-us.js', import.meta.url), 'utf8'), ctx);
const TAX = ctx.USTax, Y = TAX.YEAR, LEVELS = [50000, 75000, 100000, 150000, 200000];
const tx = (gross, state, st = 'single') => TAX.compute({ gross, exp: 0, st, state, qbi: true, sep: 0 });
const d0 = v => usd(Math.round(v), 0), pc = v => (v * 100).toFixed(1) + '%';
const STATES = [
  { key: 'CA', slug: 'california', name: 'California', title: `California 1099 Tax Calculator ${Y} – Self-Employment + State Tax`,
    intro: r => `California taxes self-employment income with brackets from 1% to 12.3%, after a standard deduction of $5,900 (single) and a $158 exemption credit. On top of the 15.3% federal self-employment tax and federal income tax, a single freelancer with ${d0(100000)} of profit pays about <strong>${d0(r.stTax)}</strong> in California income tax.`,
    more: `<h2>What is different about California</h2>
<ul><li><strong>No QBI deduction.</strong> California does not allow the federal 20% qualified business income deduction, so your state tax is worked out before it.</li>
<li><strong>HSA contributions are not deductible</strong> on your California return, although they are on your federal one. Enter only Solo 401(k) or SEP-IRA contributions if you want an exact California figure.</li>
<li><strong>Estimated payments are uneven:</strong> 30% of the year’s California tax is due April 15, 40% June 15, nothing in September and 30% January 15 (Form 540-ES). Federal payments stay at 25% each quarter.</li>
<li><strong>Very high incomes</strong> pay an extra 1% Behavioral Health Services Tax on taxable income above $1,000,000, and lose part of the exemption credit.</li></ul>
<h2>California ${Y} tax brackets for single filers</h2>
${table(['Taxable income', 'Rate'], [['Up to $11,456', '1%'], ['$11,456 – $27,157', '2%'], ['$27,157 – $42,861', '4%'], ['$42,861 – $59,498', '6%'], ['$59,498 – $75,197', '8%'], ['$75,197 – $384,109', '9.3%'], ['$384,109 – $460,927', '10.3%'], ['$460,927 – $768,213', '11.3%'], ['Over $768,213', '12.3%']])}
<p>Source: Franchise Tax Board, 2026 California Tax Rate Schedules and 2026 Form 540-ES instructions. Married couples filing jointly have brackets about twice as wide and an $11,800 standard deduction.</p>`,
    faqs: r => [{ q: `How much should I set aside for taxes as a 1099 worker in California?`, a: `About ${pc(r.rate)} of your profit at ${d0(100000)} a year as a single filer, or ${pc(tx(50000, 'CA').rate)} at ${d0(50000)}. That covers self-employment tax, federal income tax and California income tax.` },
      { q: 'When are California estimated tax payments due?', a: `April 15 (30%), June 15 (40%) and January 15 of the next year (30%). There is no September payment for California, unlike the federal schedule.` },
      { q: 'Does California have its own self-employment tax?', a: 'No. The 15.3% self-employment tax is federal. California only adds its income tax; self-employed people are not charged state disability insurance unless they sign up for it.' }] },
  { key: 'NY', slug: 'new-york', name: 'New York', title: `New York 1099 Tax Calculator ${Y} – State, NYC & Self-Employment`,
    intro: r => `New York State taxes income at 3.9% to 10.9% after an $8,000 standard deduction (single). A single freelancer with ${d0(100000)} of profit pays about <strong>${d0(r.stTax)}</strong> in New York State tax on top of federal taxes. If you live in New York City, the city adds its own income tax; choose “New York City resident” in the calculator.`,
    more: r => `<h2>Living in New York City</h2>
<p>NYC residents also pay city income tax of 3.078% to 3.876% on the same taxable income. If your self-employment earnings in the city are over $150,000, the MCTMT adds 0.60% (0.34% in the other commuter counties around the city).</p>
${table(['Net profit', 'NY State tax', 'NYC tax', 'MCTMT', 'Total tax with NYC', 'Effective rate'], LEVELS.map(p => { const n = tx(p, 'NYC'), get = k => (n.parts.find(x => x[0].startsWith(k)) || [0, 0])[1]; return [d0(p), d0(get('New York State')), d0(get('New York City')), d0(get('MCTMT')), d0(n.total), pc(n.rate)]; }))}
<p>NYC also charges an Unincorporated Business Tax on business income. Small businesses often owe little or none of it because of its exemption and credits, but it is not included here, so check with the NYC Department of Finance if your profit is high.</p>
<h2>Why New York tax rises faster above $107,650</h2>
<p>Once your New York adjusted gross income passes $107,650, New York gradually takes back the benefit of its lower brackets, until your whole income is taxed at your top rate. The calculator follows the state’s own worksheets for this, so the numbers can look higher than a simple bracket table suggests.</p>
<h2>New York State ${Y} tax brackets for single filers</h2>
${table(['Taxable income', 'Rate'], [['Up to $8,500', '3.9%'], ['$8,500 – $11,700', '4.4%'], ['$11,700 – $13,900', '5.15%'], ['$13,900 – $80,650', '5.4%'], ['$80,650 – $215,400', '5.9%'], ['$215,400 – $1,077,550', '6.85%'], ['$1,077,550 – $5,000,000', '9.65%'], ['$5,000,000 – $25,000,000', '10.3%'], ['Over $25,000,000', '10.9%']])}
<p>Source: New York State Department of Taxation and Finance, 2026 Form IT-201 instructions and 2026 standard deductions. Estimated payments (Form IT-2105) are due on the same four dates as federal ones.</p>`,
    faqs: r => [{ q: `How much tax does a 1099 worker pay in New York?`, a: `About ${pc(r.rate)} of profit at ${d0(100000)} as a single filer living outside NYC, and ${pc(tx(100000, 'NYC').rate)} for a New York City resident, including federal self-employment and income tax.` },
      { q: 'Do I pay New York City tax as a freelancer?', a: 'Only if you live in New York City. Residents pay city income tax of 3.078% to 3.876%, and self-employed people with more than $150,000 of earnings in the city also pay the 0.60% MCTMT.' },
      { q: 'When are New York estimated taxes due?', a: `April 15, June 15 and September 15, ${Y}, and January 15, ${Y + 1}, the same dates as federal estimated taxes. NYC tax and the MCTMT are paid with the same New York estimates.` }] },
  { key: '0', slug: 'texas', name: 'Texas', title: `Texas 1099 Tax Calculator ${Y} – No State Income Tax`,
    intro: r => `Texas has no personal income tax, so a freelancer or contractor in Texas pays only federal taxes: the 15.3% self-employment tax and federal income tax. On ${d0(100000)} of profit a single filer pays about <strong>${d0(r.total)}</strong> in total, or ${pc(r.rate)}.`,
    more: () => `<h2>Other Texas taxes to know about</h2>
<ul><li><strong>Franchise tax</strong> applies to LLCs and corporations, not to sole proprietors. Most small LLCs owe no franchise tax because their revenue is below the no-tax-due threshold, but check the Texas Comptroller’s rules.</li>
<li><strong>Sales tax:</strong> if you sell taxable goods or some services, you need a Texas sales tax permit and must collect sales tax from buyers.</li>
<li><strong>Property tax</strong> is high in Texas, which matters if you work from a home you own, but it is not an income tax.</li></ul>`,
    faqs: r => [{ q: 'Do 1099 contractors pay state income tax in Texas?', a: 'No. Texas has no personal income tax, so you only pay federal self-employment tax and federal income tax on your profit.' },
      { q: 'How much should I set aside for taxes in Texas as a freelancer?', a: `About ${pc(r.rate)} of profit at ${d0(100000)} a year as a single filer, or ${pc(tx(50000, '0').rate)} at ${d0(50000)}. All of it goes to the IRS in four quarterly payments.` }] },
  { key: '0', slug: 'florida', name: 'Florida', title: `Florida 1099 Tax Calculator ${Y} – No State Income Tax`,
    intro: r => `Florida has no personal income tax, so self-employed people in Florida pay only federal taxes: the 15.3% self-employment tax and federal income tax. On ${d0(100000)} of profit a single filer pays about <strong>${d0(r.total)}</strong> in total, or ${pc(r.rate)}.`,
    more: () => `<h2>Other Florida taxes to know about</h2>
<ul><li><strong>Corporate income tax</strong> applies to corporations, not to sole proprietors or single-member LLCs taxed as sole proprietors.</li>
<li><strong>Local business tax receipt:</strong> many Florida counties and cities ask businesses, including home-based freelancers, to buy a yearly business tax receipt.</li>
<li><strong>Sales tax:</strong> if you sell taxable goods or services, register with the Florida Department of Revenue and collect sales tax.</li></ul>`,
    faqs: r => [{ q: 'Do I pay state income tax on 1099 income in Florida?', a: 'No. Florida has no personal income tax, so your 1099 income is only taxed by the IRS: self-employment tax plus federal income tax.' },
      { q: 'How much should a Florida freelancer save for taxes?', a: `About ${pc(r.rate)} of profit at ${d0(100000)} a year as a single filer, or ${pc(tx(150000, '0').rate)} at ${d0(150000)}. Pay it to the IRS in four quarterly estimated payments.` }] },
];
function statePage(S) {
  const r = tx(100000, S.key), hasSt = S.key !== '0', stName = S.key === 'CA' ? 'California tax' : 'NY State tax';
  const rows = LEVELS.map(p => { const x = tx(p, S.key); return [d0(p), d0(x.seTax), d0(x.fed)].concat(hasSt ? [d0(x.stTax)] : []).concat([d0(x.total), pc(x.rate), d0(x.total / 12)]); });
  const comp = [['Texas or Florida (no state tax)', '0'], ['California', 'CA'], ['New York State', 'NY'], ['New York City resident', 'NYC']].map(([n, k]) => { const x = tx(100000, k); return [k === S.key || (k === '0' && S.key === '0') ? `<strong>${n}</strong>` : n, d0(x.stTax), d0(x.total), pc(x.rate)]; });
  const more = typeof S.more === 'function' ? S.more(r) : S.more;
  return {
    slug: `1099-tax-calculator/${S.slug}`, variantOf: 'freelance-tax-calculator', chip: S.name, defaults: { state: S.key, gross: 100000, exp: 0, st: 'single' },
    cat: 'calc', icon: 'receipt', kind: 'instant', script: 'finance', scripts: ['tax-us', 'finance'], appCat: 'FinanceApplication',
    name: `${S.name} 1099 Tax Calculator`, h1: `${S.name} 1099 Tax Calculator (${Y})`, title: S.title,
    meta: `Free ${Y} 1099 tax calculator for ${S.name}: self-employment, federal${hasSt ? ' and state' : ''} tax and quarterly payments. Single, $100,000 profit: about ${d0(r.total)} in tax.`,
    lead: `Estimate your ${Y} self-employment tax, federal${hasSt ? ' and ' + S.name : ''} income tax and quarterly payments as a 1099 worker in ${S.name}.`,
    desc: `${Y} 1099 taxes and quarterly payments in ${S.name}`, k: `${S.name.toLowerCase()} 1099 tax calculator self employment tax ${S.name.toLowerCase()} freelancer quarterly estimated tax`,
    about: `<p>${S.intro(r)}</p><p>The calculator starts at ${d0(100000)} of profit for a single filer. Enter your own income, expenses and filing status to see your total tax and each quarterly payment.</p>`,
    steps: ['Enter your 1099 income and your business expenses.', 'Pick your filing status; the state is already set, and you can change it.', 'Read your total tax and the payment due each quarter, then set that money aside.'],
    article: `<h2>1099 taxes in ${S.name} at different profits (single, ${Y})</h2>
${table(['Net profit', 'Self-employment tax', 'Federal income tax'].concat(hasSt ? [stName] : []).concat(['Total tax', 'Effective rate', 'Set aside per month']), rows)}
<p>Assumes a single filer with no other income, the standard deduction and the 20% QBI deduction on the federal return. Your own numbers depend on your expenses, credits and other income.</p>
${more}
<h2>How ${S.name} compares on ${d0(100000)} of profit</h2>
${table(['Where you live', 'State and city tax', 'Total tax', 'Effective rate'], comp)}
<h2>Quarterly payments on ${d0(100000)} of profit</h2>
${table(['Payment', 'Due date', 'Federal (1040-ES)'].concat(hasSt ? [S.name, 'Total'] : []), r.quarters.map(q => [q.q, q.due, d0(q.fed)].concat(hasSt ? [d0(q.state), d0(q.total)] : [])))}`,
    faqs: [...S.faqs(r), { q: `What is the self-employment tax rate in ${Y}?`, a: `15.3% of 92.35% of your profit: 12.4% for Social Security on earnings up to $${TAX.SS_CAP.toLocaleString('en-US')} and 2.9% for Medicare, plus 0.9% Medicare above $200,000 for single filers. It is the same in every state.` }],
    related: ['freelance-tax-calculator', ...STATES.filter(x => x.slug !== S.slug).map(x => `1099-tax-calculator/${x.slug}`), 'hourly-to-salary-calculator', 'invoice-generator'],
  };
}

export default [...WAGES.map(wagePage), ...PAYMENTS.map(paypalPage), ...ETSY_PRICES.map(etsyPage), ...STATES.map(statePage)];
