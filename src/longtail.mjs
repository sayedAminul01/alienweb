// Long-tail pages: one page per common amount, e.g. /tools/hourly-to-salary/35-an-hour.
// They are variants (variantOf) of a main calculator, which opens with the page's amount filled in.
// Every figure is worked out here, so the text, the tables and the calculator always agree.
// Add or remove a page by editing WAGES or PAYMENTS. Keep the lists short: only amounts people really search for.
const WAGES = [15, 18, 20, 22, 25, 30, 35, 40, 45, 50];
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

export default [...WAGES.map(wagePage), ...PAYMENTS.map(paypalPage)];
