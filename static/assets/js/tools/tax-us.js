/* US 2026 self-employment (1099) tax engine.
 * Shared by the 1099 calculator in the browser (finance.js) and by the state pages that build.mjs writes (src/longtail.mjs),
 * so the tables on those pages and the calculator always give the same numbers.
 * Sources (tax year 2026): IRS brackets and standard deductions; SSA wage base; FTB 2026 California tax rate schedules,
 * FTB 2026 indexing news (standard deduction, exemption credit) and 2026 Form 540-ES instructions; NY Form IT-201-I (2026)
 * rate schedules, tax computation worksheets, NYC rate schedule and MCTMT; Tax.NY.gov 2026 standard deductions. */
(function (g) {
  const YEAR = 2026, SS_CAP = 184500;
  const FED = {
    single: { std: 16100, t: [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [640600, .35], [Infinity, .37]] },
    mfj: { std: 32200, t: [[24800, .10], [100800, .12], [211400, .22], [403550, .24], [512450, .32], [768700, .35], [Infinity, .37]] },
    hoh: { std: 24150, t: [[17700, .10], [67450, .12], [105700, .22], [201750, .24], [256200, .32], [640600, .35], [Infinity, .37]] },
  };
  const prog = (inc, tiers) => { let tax = 0, prev = 0; for (const [lim, r] of tiers) { if (inc <= prev) break; tax += (Math.min(inc, lim) - prev) * r; prev = lim; } return tax; };
  // Published schedules: [over, tax on that amount, rate on the excess]
  const sched = (x, rows) => { if (!(x > 0)) return 0; let r = rows[0]; for (const row of rows) if (x > row[0]) r = row; return r[1] + (x - r[0]) * r[2]; };

  const CA = {
    std: { single: 5900, mfj: 11800, hoh: 11800 }, credit: { single: 158, mfj: 316, hoh: 158 },
    t: {
      single: [[0, 0, .01], [11456, 114.56, .02], [27157, 428.58, .04], [42861, 1056.74, .06], [59498, 2054.96, .08], [75197, 3310.88, .093], [384109, 32039.70, .103], [460927, 39951.95, .113], [768213, 74675.27, .123]],
      mfj: [[0, 0, .01], [22912, 229.12, .02], [54314, 857.16, .04], [85722, 2113.48, .06], [118996, 4109.92, .08], [150394, 6621.76, .093], [768218, 64079.39, .103], [921854, 79903.90, .113], [1536426, 149350.54, .123]],
      hoh: [[0, 0, .01], [22927, 229.27, .02], [54316, 857.05, .04], [70018, 1485.13, .06], [86654, 2483.29, .08], [102356, 3739.45, .093], [522385, 42802.15, .103], [626864, 53563.49, .113], [1044771, 100786.98, .123]],
    },
  };
  const NY = {
    std: { single: 8000, mfj: 16050, hoh: 11200 },
    t: {
      single: [[0, 0, .039], [8500, 332, .044], [11700, 473, .0515], [13900, 586, .054], [80650, 4191, .059], [215400, 12141, .0685], [1077550, 71198, .0965], [5e6, 449714, .103], [25e6, 2509714, .109]],
      mfj: [[0, 0, .039], [17150, 669, .044], [23600, 953, .0515], [27900, 1174, .054], [161550, 8391, .059], [323200, 17928, .0685], [2155350, 143430, .0965], [5e6, 417939, .103], [25e6, 2477939, .109]],
      hoh: [[0, 0, .039], [12800, 499, .044], [17650, 712, .0515], [20900, 879, .054], [107650, 5564, .059], [269300, 15101, .0685], [1616450, 107381, .0965], [5e6, 433894, .103], [25e6, 2493894, .109]],
    },
    first: { single: 4, mfj: 3, hoh: 4 },   // bracket where the tax-benefit recapture starts (5.9%, or 5.4% for joint filers)
    // Recapture base and incremental benefit amounts, by bracket, as printed in the IT-201-I tax computation worksheets
    recap: { mfj: { 4: [333, 807], 5: [1140, 3071], 6: [4211, 60350], 7: [64561, 32500] }, single: { 5: [567, 2047], 6: [2614, 30172], 7: [32786, 32500] }, hoh: { 5: [787, 2559], 6: [3346, 45260], 7: [48606, 32500] } },
  };
  const NYC = {
    single: [[0, 0, .03078], [12000, 369, .03762], [25000, 858, .03819], [50000, 1813, .03876]],
    mfj: [[0, 0, .03078], [21600, 665, .03762], [45000, 1545, .03819], [90000, 3264, .03876]],
    hoh: [[0, 0, .03078], [14400, 443, .03762], [30000, 1030, .03819], [60000, 2176, .03876]],
  };

  /** New York State tax with the recapture of lower-bracket benefits for NY AGI over $107,650 (IT-201-I worksheets 1–16). */
  function nyState(ti, agi, st) {
    const rows = NY.t[st], f = NY.first[st];
    if (!(ti > 0)) return 0;
    if (agi > 25e6) return ti * 0.109;
    const S = x => sched(x, rows), s = S(ti);
    if (agi <= 107650) return s;
    let k = 0; for (let j = 0; j < rows.length; j++) if (ti > rows[j][0]) k = j;
    const frac = x => Math.round(Math.min(1, Math.max(0, x / 50000)) * 1e4) / 1e4;
    if (k <= f) return s + (ti * rows[f][2] - s) * frac(agi - 107650);
    const [base, incr] = NY.recap[st][k];
    return s + base + incr * frac(agi - rows[k][0]);
  }

  const STATES = [
    ['0', 'No state income tax – TX, FL, WA, NV, WY, TN, SD, AK, NH'],
    ['CA', 'California – 2026 brackets'],
    ['NY', 'New York State – 2026 brackets'],
    ['NYC', 'New York City resident – state + city tax'],
    ['3.07', 'Pennsylvania – 3.07% flat'], ['3.99', 'North Carolina – 3.99% flat'], ['4.25', 'Michigan – 4.25% flat'],
    ['4.95', 'Illinois – 4.95% flat'], ['5', 'Massachusetts – 5% flat'], ['custom', 'Other state – enter its rate…'],
  ];
  const NAME = { CA: 'California', NY: 'New York State', NYC: 'New York State + NYC' };

  /** o: { gross, exp, st, state, sc, qbi, sep } → every figure the calculator and the state pages show. */
  function compute(o) {
    const pos = v => Math.max(0, +v || 0), st = FED[o.st] ? o.st : 'single';
    const profit = Math.max(0, pos(o.gross) - pos(o.exp)), seBase = profit * 0.9235;
    const ss = Math.min(seBase, SS_CAP) * 0.124, med = seBase * 0.029, addMed = Math.max(0, seBase - (st === 'mfj' ? 250000 : 200000)) * 0.009, seTax = ss + med + addMed;
    const b = FED[st], agi = Math.max(0, profit - (ss + med) / 2 - pos(o.sep)), preQbi = Math.max(0, agi - b.std);
    const qbi = o.qbi ? Math.min(profit * 0.2, preQbi * 0.2) : 0, taxable = Math.max(0, preQbi - qbi), fed = prog(taxable, b.t);
    const parts = []; let split = [0.25, 0.25, 0.25, 0.25], stTaxable = 0;
    const s = String(o.state ?? '0');
    if (s === 'CA') {
      stTaxable = Math.max(0, agi - CA.std[st]);
      parts.push(['California income tax', Math.max(0, sched(stTaxable, CA.t[st]) - CA.credit[st])]);
      if (stTaxable > 1e6) parts.push(['Behavioral Health Services Tax (1% over $1M)', (stTaxable - 1e6) * 0.01]);
      split = [0.3, 0.4, 0, 0.3];
    } else if (s === 'NY' || s === 'NYC') {
      stTaxable = Math.max(0, agi - NY.std[st]);
      parts.push(['New York State income tax', nyState(stTaxable, agi, st)]);
      if (s === 'NYC') {
        parts.push(['New York City income tax', sched(stTaxable, NYC[st])]);
        if (seBase > 150000) parts.push(['MCTMT (0.60% of self-employment earnings)', seBase * 0.006]);
      }
    } else {
      const rate = (s === 'custom' ? pos(o.sc) : pos(s)) / 100;
      stTaxable = Math.max(0, agi - b.std * 0.5);
      if (rate > 0) parts.push(['State income tax (flat-rate estimate)', stTaxable * rate]);
    }
    const stTax = parts.reduce((a, p) => a + p[1], 0), fedTotal = seTax + fed, total = fedTotal + stTax;
    const due = [`April 15, ${YEAR}`, `June 15, ${YEAR}`, `September 15, ${YEAR}`, `January 15, ${YEAR + 1}`];
    const quarters = due.map((d, i) => ({ q: 'Q' + (i + 1), due: d, fed: fedTotal / 4, state: stTax * split[i], total: fedTotal / 4 + stTax * split[i] }));
    return { profit, seBase, ss, med, addMed, seTax, agi, qbi, taxable, fed, stTaxable, parts, stTax, stateName: NAME[s] || 'State', fedTotal, total, take: Math.max(0, profit - total), rate: profit > 0 ? total / profit : 0, quarters, split };
  }
  g.USTax = { YEAR, SS_CAP, FED, CA, NY, NYC, STATES, compute, nyState, sched };
})(typeof window !== 'undefined' ? window : globalThis);
