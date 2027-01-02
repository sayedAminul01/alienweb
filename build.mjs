// Static site generator for alienweb.in. Run: node build.mjs   (output goes to ./public)
// No dependencies. Data lives in src/data/*.json, page texts in src/pages/*.html,
// optional long articles per tool in src/content/<slug>.html, files copied as-is in static/.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './src/config.mjs';
import LONGTAIL from './src/longtail.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, 'public');
const readJSON = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const TOOLS = [...readJSON('src/data/tools.json'), ...LONGTAIL];
const CATS = readJSON('src/data/categories.json');
const SITE = readJSON('src/data/site.json');
// Tool page → a maker that fits what the visitor is probably doing (one small card under the tool)
const NEXT = readJSON('src/data/next-steps.json');
const REDIRECTS = existsSync(join(ROOT, 'src/data/redirects.json')) ? readJSON('src/data/redirects.json') : [];
const BASE = config.url.replace(/\/$/, '');
// Variant pages (variantOf: '<tool slug>') reuse a tool with different defaults, e.g. "compress image to 20 KB".
// They get their own page and sitemap entry but are not counted, listed in menus or shown in grids.
const MAIN_TOOLS = TOOLS.filter(t => !t.variantOf);
const COUNT = MAIN_TOOLS.length;

// ------------------------------------------------------------------ checks
const BY = Object.fromEntries(TOOLS.map(t => [t.slug, t]));
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
const problems = [];
if (Object.keys(BY).length !== TOOLS.length) problems.push('duplicate tool slug');
for (const t of TOOLS) {
  for (const k of ['slug', 'cat', 'name', 'icon', 'kind', 'script', 'title', 'meta', 'lead', 'desc', 'about']) if (!t[k]) problems.push(`${t.slug}: missing "${k}"`);
  if (!CAT[t.cat]) problems.push(`${t.slug}: unknown category "${t.cat}"`);
  for (const sc of t.scripts || [t.script]) if (!existsSync(join(ROOT, 'static/assets/js/tools', sc + '.js'))) problems.push(`${t.slug}: script ${sc}.js not found`);
  for (const r of t.related || []) if (!BY[r]) problems.push(`${t.slug}: related tool "${r}" does not exist`);
}
for (const [s, x] of Object.entries(NEXT)) if (!BY[s] || !BY[x.to]) problems.push(`next-steps.json: "${s}" or "${x.to}" is not a tool`);
const grouped = new Set(CATS.flatMap(c => c.groups.flatMap(g => g.tools)));
for (const c of CATS) for (const m of c.menu || []) if (!c.groups.some(g => g.tools.includes(m))) problems.push(`${c.id}: menu tool "${m}" is not in this category`);
for (const t of MAIN_TOOLS) if (!grouped.has(t.slug)) problems.push(`${t.slug}: not listed in any category group`);
for (const t of TOOLS) if (t.variantOf && (!BY[t.variantOf] || BY[t.variantOf].variantOf || grouped.has(t.slug))) problems.push(`${t.slug}: variantOf must name a main tool, and variants are not listed in groups`);
for (const s of grouped) if (!BY[s]) problems.push(`category lists unknown tool "${s}"`);
if (problems.length) { console.error('✖ Data problems:\n  ' + problems.join('\n  ')); process.exit(1); }

// ------------------------------------------------------------------ helpers
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Google cuts titles off after about 60–65 characters; add " | Brand" only when it still fits
const withBrand = t => (t.length + config.name.length + 3 <= 65 ? `${t} | ${config.name}` : t);
const fill = s => String(s).replaceAll('{BRAND}', config.name).replaceAll('{COUNT}', String(COUNT)).replaceAll('{EMAIL}', config.contactEmail);
const fillName = (s, n) => fill(s).replaceAll('{N}', n);
const sha = buf => createHash('sha1').update(buf).digest('hex').slice(0, 10);
const H = {};
for (const f of ['assets/icons.svg', 'assets/css/app.css', 'assets/js/theme.js', 'assets/js/core.js', 'img/logo-dark.png', 'img/logo-white.png', ...readdirSync(join(ROOT, 'static/assets/js/tools')).map(f => 'assets/js/tools/' + f)])
  H[f] = sha(readFileSync(join(ROOT, 'static', f)));
const BUILD = sha(Object.values(H).join('') + JSON.stringify([config.name, BASE, COUNT]));
const SPRITE = `/assets/icons.svg?v=${H['assets/icons.svg']}`;
const ic = (n, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="${SPRITE}#${n}"/></svg>`;
const iconTokens = s => s.replace(/\{\{icon:([a-z0-9-]+)\}\}/g, (_, n) => ic(n));
const url = p => BASE + p;
const ld = o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`;
// The publisher, as one entity: described in full on the home page, referred to by the same @id everywhere else.
const ORG = { '@type': 'Organization', '@id': config.org.url + '/#organization', name: config.org.name, url: config.org.url };
const ORG_FULL = { ...ORG, alternateName: 'AlienWeb.in', logo: { '@type': 'ImageObject', url: url('/img/icon-512.png'), width: 512, height: 512 }, description: config.org.description, email: config.contactEmail,
  contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: config.contactEmail, url: url('/contact') }, ...(config.org.sameAs.length ? { sameAs: config.org.sameAs } : {}) };
const toolName = t => t.h1 || t.name;            // longer name for headings and cards
const navName = t => t.navName || toolName(t);
// Every tool lives at /tools/<slug> (alienweb.in's original address scheme); categories and info pages at /<slug>.
const toolUrl = s => `/tools/${s}`, catUrl = c => `/${c.slug}`;
const cardName = t => t.cardName || toolName(t);
const AD_CLIENT = /^ca-pub-\d{10,20}$/.test(config.adsense.client) ? config.adsense.client : '';
const AD_SLOTS = config.adsense.slots || {};
const POPULAR = SITE.popular.filter(s => BY[s]);
// "Custom calculators" service: where it is promoted
const HIRE_CATS = ['calc', 'biz'];
const HIRE_NOTE = `<aside class="hire-note">${ic('briefcase-business')}<p><strong>Want a calculator like this on your own website?</strong> We build custom calculators in your brand colors.</p><a class="btn btn-s" href="/custom-calculators">See how ${ic('arrow-right')}</a></aside>`;
// Partner recommendation under a tool. Shown only when src/config.mjs has a link for that tool.
const partnerCard = t => {
  const p = config.partners[t.variantOf || t.slug];
  if (!p || !/^https:\/\//.test(p.url)) return '';
  return `<aside class="hire-note partner">${ic('badge-check')}<p><strong>${esc(p.title)}</strong> ${esc(p.text)} <small>Affiliate link: we may earn a commission at no extra cost to you.</small></p><a class="btn btn-s" href="${esc(p.url)}" target="_blank" rel="sponsored nofollow noopener">${esc(p.cta)} ${ic('arrow-right')}</a></aside>`;
};
const nextCard = t => { const x = NEXT[t.slug]; return x ? `<aside class="hire-note">${ic(BY[x.to].icon)}<p><strong>${esc(x.title)}</strong> ${esc(x.text)}</p><a class="btn btn-s" href="${toolUrl(x.to)}">${esc(x.cta)} ${ic('arrow-right')}</a></aside>` : ''; };
const HIRE_BAND = `<section class="hire-band"><div><p class="eyebrow">${ic('briefcase-business')} For businesses</p><h2>Need a calculator on your own website?</h2><p>Mortgage, loan, fee, pricing and quote calculators, built in your brand colors and ready to paste into any site.</p></div><a class="btn btn-p btn-lg" href="/custom-calculators">Custom calculators ${ic('arrow-right')}</a></section>`;
// Brand logo (</> alien web): dark-text version for the light theme, the original white version for the dark theme
const LOGO_IMG = (loading = '') => ['dark', 'white'].map(v => `<img class="wm wm-${v}" src="/img/logo-${v}.png?v=${H[`img/logo-${v}.png`] || ''}" width="251" height="113" alt="${esc(config.name)}"${loading ? ` loading="${loading}"` : ''}>`).join('');
const HOME_SHOW = 8, HOME_SHOW_M = 6;
// Links between a tool and its variant pages, e.g. "Compress to: 10 KB · 20 KB · … · Any size"
const variantNav = t => {
  const base = BY[t.variantOf || t.slug], fam = [...TOOLS.filter(v => v.variantOf === base.slug), base];
  if (fam.length < 2) return '';
  return `<nav class="variants" aria-label="${esc(base.variantLabel || 'Other versions')}"><span>${esc(base.variantLabel || 'Other versions')}:</span>${fam.map(v => v.slug === t.slug ? `<b aria-current="page">${esc(v.chip)}</b>` : `<a href="${toolUrl(v.slug)}">${esc(v.chip)}</a>`).join('')}</nav>`;
}; // cards per category on the home page before "Show all" (desktop / phone)

// ------------------------------------------------------------------ shared blocks

function head({ title, desc, path, robots = 'index,follow,max-image-preview:large,max-snippet:-1', ldList = [], ads = false }) {
  return `<!doctype html>
<html lang="en" data-v="${BUILD}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url(path)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0b0a12" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
${AD_CLIENT ? `<meta name="google-adsense-account" content="${AD_CLIENT}">\n` : ''}<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/img/favicon-96.png" type="image/png" sizes="96x96">
<link rel="icon" href="/img/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url(path)}">
<meta property="og:image" content="${url('/img/og.png')}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${ads && AD_CLIENT ? '<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>\n' : ''}<link rel="preload" href="${SPRITE}" as="image" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/app.css?v=${H['assets/css/app.css']}">
<script src="/assets/js/theme.js?v=${H['assets/js/theme.js']}"></script>
${ldList.map(ld).join('\n')}
</head>`;
}

// Search palette data: every main tool, in menu order ([href, name, keywords, category id, icon, colour, category label])
const SEARCH_JSON = JSON.stringify(CATS.flatMap(c => c.groups.flatMap(g => g.tools).map(sl => { const t = BY[sl]; return [toolUrl(sl), navName(t), String(t.k || '').toLowerCase(), t.cat, t.icon, c.color, c.label]; })));
const SEARCH_URL = `/assets/search.json?v=${sha(SEARCH_JSON)}`;

function header(curCat, curTool) {
  const items = CATS.map(c => {
    // Only the category's most-used tools; the full list is on the category page and in search (assets/search.json)
    const n = c.groups.reduce((a, g) => a + g.tools.length, 0), pick = c.menu || c.groups.flatMap(g => g.tools).slice(0, 8);
    const cols = pick.map(s => {
      const t = BY[s], cur = s === curTool;
      return `<a class="mlink${cur ? ' cur' : ''}" href="${toolUrl(s)}" data-k="${esc(t.k)}" data-c="${t.cat}"${cur ? ' aria-current="page"' : ''}>${ic(t.icon)}<span>${esc(navName(t))}</span></a>`;
    }).join('');
    return `<li class="nitem${c.id === curCat ? ' cur' : ''}" style="--c:${c.color}"><button class="nbtn" type="button" aria-expanded="false">${ic(c.icon, 'i ni')}<span>${esc(c.label)}</span>${ic('chevron-down', 'i chev')}</button>
<div class="mega"><div class="mega-in"><div class="mcols gm">${cols}</div><a class="mall" href="${catUrl(c)}">${esc(c.allLabel)} (${n}) ${ic('arrow-right')}</a></div></div></li>`;
  }).join('');
  return `<a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="wrap hdr">
<button class="ibtn nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav">${ic('menu')}</button>
<a class="logo" href="/" aria-label="${esc(config.name)} home">${LOGO_IMG()}</a>
<nav class="mainnav" id="nav" aria-label="All tools"><div class="nav-top"><span>All ${COUNT} tools</span><button class="ibtn nav-close" type="button" aria-label="Close menu">${ic('x')}</button></div><ul class="nlist">${items}</ul></nav>
<div class="hacts"><button class="search-btn" type="button" data-search aria-label="Search tools">${ic('search')}<span>Search ${COUNT} tools…</span><kbd>/</kbd></button>
<button class="ibtn theme-btn" type="button" aria-label="Toggle dark mode">${ic('moon', 'i moon')}${ic('sun', 'i sun')}</button></div>
</div></header>`;
}

function footer(scripts = []) {
  return `<footer class="site-footer"><div class="wrap fgrid">
<div class="fbrand"><a class="logo" href="/" aria-label="${esc(config.name)} home">${LOGO_IMG('lazy')}</a>
<p>${esc(fill(SITE.footerText))}</p>
<p class="trust">${ic('shield-check')} Files never leave your device</p></div>
<div><p class="fh">Categories</p>${CATS.map(c => `<a href="${catUrl(c)}">${esc(c.name)}</a>`).join('')}</div>
<div class="fpop"><p class="fh">Popular tools</p>${POPULAR.map(s => `<a href="${toolUrl(s)}">${esc(toolName(BY[s]))}</a>`).join('')}</div>
<div><p class="fh">Company</p><a href="https://agency.alienweb.in/">Website design for businesses</a><a href="/custom-calculators">Custom calculators</a><a href="/about">About</a><a href="/contact">Contact</a><a href="/privacy-policy">Privacy Policy</a><a href="/terms">Terms of Use</a>${fill(SITE.footerExtraLink || '')}</div>
</div><div class="wrap fbot"><span>${fill(SITE.footerCopy).replaceAll('{YEAR}', config.year)}</span><nav class="fmore" aria-label="More from AlienWeb">More from AlienWeb: <a href="https://games.alienweb.in/">Free online games</a> · <a href="https://creators.alienweb.in/">YouTube Creator Index</a> · <a href="https://computer.alienweb.in/">Computer courses</a></nav></div></footer>
<div class="palette" id="palette" data-idx="${SEARCH_URL}" hidden><div class="pal-box" role="dialog" aria-modal="true" aria-label="Search tools">
<div class="pal-in">${ic('search')}<input id="pal-q" type="search" placeholder="Search ${COUNT} tools… e.g. merge, compress, qr" autocomplete="off" spellcheck="false" aria-label="Search tools"><button class="ibtn pal-x" type="button" aria-label="Close">${ic('x')}</button></div>
<ul class="pal-res" id="pal-res" role="listbox"></ul><p class="pal-hint"><kbd>↑</kbd><kbd>↓</kbd> to navigate · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p></div></div>
<div class="toasts" id="toasts" aria-live="polite"></div>
<script src="/assets/js/core.js?v=${H['assets/js/core.js']}" defer></script>
${scripts.map(s => `<script src="/assets/js/tools/${s}.js?v=${H['assets/js/tools/' + s + '.js']}" defer></script>\n`).join('')}</body>
</html>
`;
}

function page({ title, desc, path, robots, ldList, bodyClass = '', curCat, curTool, main, scripts, ads = false }) {
  const adAttr = ads && AD_CLIENT ? ` data-ad-client="${AD_CLIENT}"` : '';
  return `${head({ title, desc, path, robots, ldList, ads })}
<body class="${bodyClass}"${adAttr}>
${header(curCat, curTool)}
${main}
${footer(scripts)}`;
}

const card = (t, cls = '') => `<div class="card${cls ? ' ' + cls : ''}" data-s="${t.slug}" data-c="${t.cat}" data-k="${esc((cardName(t) + ' ' + t.k).toLowerCase())}" style="--c:${CAT[t.cat].color}">
<span class="cic">${ic(t.icon)}</span><a class="ct" href="${toolUrl(t.slug)}">${esc(cardName(t))}</a><span class="cd">${esc(t.desc)}</span>
<button class="fav" type="button" aria-label="Add ${esc(cardName(t))} to favorites" aria-pressed="false">${ic('star')}</button></div>`;
const feats = (list, cls = 'feats') => `<div class="${cls}">${list.map(([i, h3, p]) => `<div class="feat">${ic(i)}<h3>${esc(h3)}</h3><p>${esc(p)}</p></div>`).join('')}</div>`;
const faqHTML = list => list.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');
const faqLD = list => ({ '@type': 'FAQPage', mainEntity: list.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
const crumbs = list => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${list.map(([n, p], i) => i === list.length - 1 ? `<li aria-current="page">${esc(n)}</li>` : `<li><a href="${p}">${esc(n)}</a></li>`).join('')}</ol></nav>`;
const crumbLD = list => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([n, p], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: url(p) })) });

// Ad placements. The <ins> sits in a <template> and is only created when the visitor scrolls near it (core.js),
// so tools load fast, nothing is requested for ads nobody sees, and empty ad spaces never show.
const AD_KIND = {
  belowTool: ['display:block', ' data-ad-format="auto" data-full-width-responsive="true"'],
  midArticle: ['display:block;text-align:center', ' data-ad-layout="in-article" data-ad-format="fluid"'],
  inArticle: ['display:block;text-align:center', ' data-ad-layout="in-article" data-ad-format="fluid"'],
  bottom: ['display:block', ' data-ad-format="autorelaxed"'],
  sidebar: ['display:inline-block;width:300px;height:600px', ''],
};
function adSlot(kind) {
  const slot = AD_SLOTS[kind];
  if (!AD_CLIENT || !slot) return '';
  const [style, attrs] = AD_KIND[kind] || AD_KIND.belowTool;
  return `<div class="adw ad-${kind}"><span class="adl">Advertisement</span><template><ins class="adsbygoogle" style="${style}" data-ad-client="${AD_CLIENT}" data-ad-slot="${esc(slot)}"${attrs}></ins></template></div>`;
}

// ------------------------------------------------------------------ output
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, 'static'), OUT, { recursive: true });
let pages = 0;
const write = (p, s) => { const f = join(OUT, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); if (p.endsWith('.html')) pages++; };
const sitemap = [];
// lastmod = the day a page's main content last changed, not the build date, so search engines can trust it.
// src/data/lastmod.json keeps a hash of each page's <main> (asset version strings removed) and its date.
const today = config.lastmod || new Date().toISOString().slice(0, 10);
const LASTMOD_FILE = join(ROOT, 'src/data/lastmod.json');
const lastmodDb = existsSync(LASTMOD_FILE) ? JSON.parse(readFileSync(LASTMOD_FILE, 'utf8')) : {};
let lastmodChanged = false;
const pageFile = path => join(OUT, path === '/' ? 'index.html' : path.endsWith('/') ? path + 'index.html' : path + '.html');
const addMap = (path, freq, prio) => {
  const htmlText = readFileSync(pageFile(path), 'utf8'), m = htmlText.match(/<main[\s\S]*<\/main>/);
  const hash = createHash('sha1').update((m ? m[0] : htmlText).replace(/\r\n/g, '\n').replace(/\?v=[0-9a-f]+/g, '')).digest('hex').slice(0, 16);
  if (!lastmodDb[path] || lastmodDb[path][0] !== hash) { lastmodDb[path] = [hash, today]; lastmodChanged = true; }
  sitemap.push(`<url><loc>${url(path)}</loc><lastmod>${lastmodDb[path][1]}</lastmod><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`);
};

// ---- home
{
  const h = SITE.home, faqs = h.faqs.map(f => ({ q: fill(f.q), a: fill(f.a) }));
  const counts = Object.fromEntries(CATS.map(c => [c.id, MAIN_TOOLS.filter(t => t.cat === c.id).length]));
  const order = CATS.flatMap(c => c.groups.flatMap(g => g.tools));
  const main = `<main id="main"><section class="hero"><div class="wrap">
<p class="eyebrow">${ic('sparkles')} ${esc(fill(h.eyebrow))}</p>
<h1>${fill(h.h1)}</h1>
<p class="sub">${esc(fill(h.sub))}</p>
<div class="hsearch">${ic('search')}<input id="home-q" type="search" placeholder="${esc(h.searchPlaceholder)}" autocomplete="off" aria-label="Filter tools"><kbd>/</kbd></div>
<ul class="hbadges">${h.badges.map(([i, t]) => `<li>${ic(i)} ${esc(fill(t))}</li>`).join('')}</ul>
</div></section>
<div class="wrap">
<nav class="chips" aria-label="Filter by category"><button class="chip on" type="button" data-f="all">All <small>${COUNT}</small></button>${CATS.map(c => `<button class="chip" type="button" data-f="${c.id}" style="--c:${c.color}">${ic(c.icon)} ${esc(c.label)} <small>${counts[c.id]}</small></button>`).join('')}</nav>
<section class="csec mine" id="mine" hidden><div class="csec-h"><h2>${ic('star')} Your tools</h2><button class="lnk" type="button" id="clear-recent">Clear recent</button></div><div class="grid" id="mine-grid"></div></section>
${CATS.map(c => {
    // Most-used tools first; the rest stay in the page (for search, filters and crawlers) behind "Show all".
    const all = c.groups.flatMap(g => g.tools), list = [...all.filter(s => BY[s].top), ...all.filter(s => !BY[s].top)], n = list.length;
    const more = n > HOME_SHOW_M ? `<button class="showmore${n <= HOME_SHOW ? ' m-only' : ''}" type="button" aria-expanded="false"><span>Show all ${n} ${esc(c.name)}</span>${ic('chevron-down')}</button>` : '';
    return `<section class="csec" id="${c.id}" data-c="${c.id}" style="--c:${c.color}"><div class="csec-h"><h2>${ic(c.icon)} ${esc(c.name)} <small>${counts[c.id]}</small></h2><a href="${catUrl(c)}">View all ${ic('arrow-right')}</a></div>
<div class="grid">${list.map((s, i) => card(BY[s], i >= HOME_SHOW ? 'more' : i >= HOME_SHOW_M ? 'm-more' : '')).join('')}</div>${more}</section>`;
  }).join('')}
<p class="noresults" id="noresults" hidden>No tool matches your search. Try another word like “pdf”, “image” or “convert”.</p>
${HIRE_BAND}
<section class="why"><h2>${esc(fill(h.whyTitle))}</h2>${feats(SITE.feats.home || SITE.feats.file)}</section>
<section class="faq home-faq"><h2>Frequently asked questions</h2>${faqHTML(faqs)}</section>
</div></main>`;
  write('index.html', page({
    title: fill(h.title), desc: fill(h.meta), path: '/', bodyClass: 'home', main,
    ldList: [
      { '@type': 'WebSite', '@id': url('/#website'), name: config.name, url: url('/'), description: fill(h.meta), inLanguage: 'en', publisher: ORG },
      ORG_FULL,
      { '@type': 'ItemList', name: 'Free online tools', numberOfItems: COUNT, itemListElement: order.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: toolName(BY[s]), url: url(toolUrl(s)) })) },
      faqLD(faqs),
    ],
  }));
  addMap('/', 'weekly', '1.0');
}

// ---- category pages
for (const c of CATS) {
  const list = c.groups.flatMap(g => g.tools);
  const main = `<main id="main"><div class="wrap">${crumbs([['Home', '/'], [c.name, catUrl(c)]])}
<header class="cat-head" style="--c:${c.color}"><span class="tic">${ic(c.icon)}</span><div><h1>${esc(c.name)}</h1><p class="lead">${esc(c.lead)}</p></div></header>
${c.groups.map(g => `<section class="csec" style="--c:${c.color}"><div class="csec-h"><h2>${esc(g.name || c.name)}</h2></div><div class="grid">${g.tools.map(s => card(BY[s])).join('')}</div></section>`).join('')}
<ul class="tbadges cat-badges" aria-label="${esc(fill(c.whyTitle))}">${SITE.feats[c.feats].map(([i, h3]) => `<li>${ic(i)} ${esc(h3)}</li>`).join('')}</ul>
<section class="prose"><h2>${esc(c.guideTitle)}</h2><ul>${c.guide.map(([need, s, why]) => `<li><strong>${esc(need)}</strong> <a href="${toolUrl(s)}">${esc(toolName(BY[s]))}</a>. ${esc(why)}</li>`).join('')}</ul></section>
<section class="prose faq"><h2>Questions about ${esc(c.guideName)}</h2>${faqHTML(c.faqs)}</section></div>
</main>`;
  write(`${c.slug}.html`, page({
    title: withBrand(c.title), desc: c.meta, path: catUrl(c), curCat: c.id, main,
    ldList: [crumbLD([['Home', '/'], [c.name, catUrl(c)]]),
      { '@type': 'CollectionPage', name: c.name, description: c.meta, url: url(catUrl(c)), mainEntity: { '@type': 'ItemList', itemListElement: list.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: toolName(BY[s]), url: url(toolUrl(s)) })) } },
      faqLD(c.faqs)],
  }));
}
for (const c of CATS) addMap(catUrl(c), 'monthly', '0.6');

// ---- tool pages
for (const t of TOOLS) {
  const c = CAT[t.cat], name = t.name;
  // Only questions about this tool. "Free? Private? Works on phones?" is answered once per page by SITE.toolNote.
  const faqs = t.faqs || [];
  const steps = t.steps && t.steps.length ? t.steps : SITE.genericSteps[t.kind].map(s => fillName(s, name));
  const article = t.article || (existsSync(join(ROOT, 'src/content', t.slug + '.html')) ? iconTokens(fill(readFileSync(join(ROOT, 'src/content', t.slug + '.html'), 'utf8').trim())) : '');
  // an unbalanced <div> in an article breaks the page layout (content spills into the sidebar)
  for (const tag of ['div', 'section', 'table', 'ul', 'ol']) if ((article.match(new RegExp(`<${tag}\\b`, 'g')) || []).length !== (article.match(new RegExp(`</${tag}>`, 'g')) || []).length) throw new Error(`src/content/${t.slug}.html: unbalanced <${tag}> tags`);
  const articleWords = article ? article.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length : 0;
  const trail = [['Home', '/'], [c.name, catUrl(c)], [toolName(t), toolUrl(t.slug)]];
  const main = `<main id="main"><div class="wrap">${crumbs(trail)}
<div class="tlayout"><div class="tmain">
<header class="thead" style="--c:${c.color}"><span class="tic">${ic(t.icon)}</span><div><h1>${esc(toolName(t))}</h1><p class="lead">${esc(t.lead)}</p></div></header>
<ul class="tbadges">${SITE.badges[t.kind].map(([i, b]) => `<li>${ic(i)} ${esc(b)}</li>`).join('')}</ul>
<section class="app" id="app" data-tool="${t.defaults ? t.variantOf : t.slug}"${t.defaults ? ` data-defaults="${esc(JSON.stringify(t.defaults))}"` : ''} data-name="${esc(name)}" aria-label="${esc(name)} tool"><div class="skel"><span class="spin"></span>Loading tool…</div><noscript><p class="err">This tool runs in your browser and needs JavaScript enabled.</p></noscript></section>
${variantNav(t)}
${nextCard(t)}
${partnerCard(t)}
${HIRE_CATS.includes(t.cat) && t.script !== 'resume' ? HIRE_NOTE : ''}
${adSlot('belowTool')}
<article class="prose">
<h2>About ${esc(name)}</h2>${t.about}
<h2>How to use ${esc(name)}</h2><ol class="steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
${article ? (articleWords >= 350 ? adSlot('midArticle') + '\n' : '') + article + '\n' : ''}<p class="tool-note">${ic('shield-check')} ${esc(fill(SITE.toolNote[t.kind]))}</p>
${adSlot('inArticle')}
${faqs.length ? `<h2>Frequently asked questions</h2><div class="faq">${faqHTML(faqs)}</div>` : ''}
</article>
<section class="related"><h2>Related tools</h2><div class="grid">${(t.related || []).map(s => card(BY[s])).join('')}</div></section>
${adSlot('bottom')}
</div>
<aside class="tside"><div class="sbox"><p class="sh">Popular tools</p>${POPULAR.filter(s => s !== t.slug).slice(0, 10).map(s => `<a href="${toolUrl(s)}" style="--c:${CAT[BY[s].cat].color}">${ic(BY[s].icon)}<span>${esc(toolName(BY[s]))}</span></a>`).join('')}</div>${adSlot('sidebar')}</aside>
</div></div></main>`;
  write(`tools/${t.slug}.html`, page({
    title: withBrand(t.title), desc: t.meta, path: toolUrl(t.slug), bodyClass: 'tool', curCat: t.cat, curTool: t.slug, main, scripts: t.scripts || [t.script], ads: true,
    ldList: [crumbLD(trail),
      { '@type': ['SoftwareApplication', 'WebApplication'], name: `${toolName(t)} – ${config.name}`, url: url(toolUrl(t.slug)), description: t.meta, applicationCategory: t.appCat || 'UtilitiesApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript and a modern web browser', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: ORG },
      ...(faqs.length ? [faqLD(faqs)] : []),
      { '@type': 'HowTo', name: `How to use ${name}`, step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, text: s })) }],
  }));
  addMap(toolUrl(t.slug), 'monthly', t.top ? '0.9' : '0.8');
}

// ---- info pages
for (const [slug, p] of Object.entries(SITE.pages)) {
  const crumb = fill(p.crumb), trail = [['Home', '/'], [crumb, `/${slug}`]];
  const faqs = (p.faq || []).map(f => ({ q: fill(f.q), a: fill(f.a) }));
  // page tokens: {{cards:slug,slug}} = tool cards, {{faq}} = the page's FAQ from site.json
  const body = iconTokens(fill(readFileSync(join(ROOT, 'src/pages', slug + '.html'), 'utf8').trim()))
    .replace(/\{\{cards:([a-z0-9,-]+)\}\}/g, (_, list) => `<div class="grid">${list.split(',').map(s => { if (!BY[s]) throw new Error(`src/pages/${slug}.html: unknown tool ${s}`); return card(BY[s]); }).join('')}</div>`)
    .replace('{{faq}}', `<div class="faq">${faqHTML(faqs)}</div>`);
  write(`${slug}.html`, page({
    title: fill(p.title), desc: fill(p.meta), path: `/${slug}`, bodyClass: p.wide ? 'landing' : undefined,
    ldList: [crumbLD(trail), ...(faqs.length ? [faqLD(faqs)] : []), ...(p.service ? [{ '@type': 'Service', name: fill(p.service.name), serviceType: fill(p.service.type), areaServed: 'Worldwide', url: url(`/${slug}`), provider: ORG, offers: p.service.offers.map(([name, price]) => ({ '@type': 'Offer', name, price: String(price), priceCurrency: 'USD' })) }] : [])],
    main: p.wide
      ? `<main id="main"><div class="wrap">${crumbs(trail)}</div>${body}</main>`
      : `<main id="main"><div class="wrap narrow">${crumbs(trail)}<article class="prose page">${body}</article></div></main>`,
  }));
  addMap(`/${slug}`, 'monthly', p.wide ? '0.8' : '0.6');
}

// ---- 404 + offline
write('404.html', page({
  title: `Page not found | ${config.name}`, desc: 'The page you are looking for does not exist.', path: '/404.html', robots: 'noindex,follow',
  main: `<main id="main"><div class="wrap narrow nf"><h1>404 — this page drifted into space 👽</h1><p>The page you are looking for does not exist. Search all ${COUNT} tools or pick a popular one:</p>
<p><button class="btn btn-p" type="button" data-search>${ic('search')} Search tools</button> <a class="btn" href="/">${ic('house')} Home</a></p>
<div class="grid">${POPULAR.map(s => card(BY[s])).join('')}</div></div></main>`,
}));
write('offline/index.html', page({
  title: `You are offline | ${config.name}`, desc: 'You are offline.', path: '/offline/', robots: 'noindex,follow',
  main: `<main id="main"><div class="wrap narrow nf"><h1>You are offline</h1><p>This page has not been saved for offline use yet. Tools you have opened before keep working offline.</p><p><a class="btn btn-p" href="/">${ic('house')} Go home</a></p></div></main>`,
}));

// ---- sitemap, robots, ads.txt, manifest, redirects, service worker
if (lastmodChanged) writeFileSync(LASTMOD_FILE, JSON.stringify(Object.fromEntries(Object.entries(lastmodDb).sort()), null, 0).replace(/\],"/g, '],\n"') + '\n');
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.join('\n')}\n</urlset>\n`);
write('assets/search.json', SEARCH_JSON);
// llms.txt: a Markdown map of the site for AI assistants (https://llmstxt.org), built from the same data as the pages
{
  const line = (t, href) => `- [${toolName(t)}](${url(href)}): ${String(t.desc || '').replace(/\s+/g, ' ').trim()}`;
  const md = [`# ${config.name}`, '', `> ${config.name} (alienweb.in) has ${COUNT} free online tools for PDF, images, text, developers, calculators, business and unit conversion. Tools run in the browser: files are not uploaded, and there is no signup and no watermark.`, '',
    '## Tool categories', ...CATS.map(c => `- [${c.name}](${url(catUrl(c))}): ${String(c.lead || '').replace(/\s+/g, ' ').trim()}`), '',
    ...CATS.flatMap(c => [`## ${c.name}`, ...c.groups.flatMap(g => g.tools).map(sl => line(BY[sl], toolUrl(sl))), '']),
    '## Services', `- [Custom calculators](${url('/custom-calculators')}): custom calculators and tools built for other websites`, '- [AlienWeb Agency](https://agency.alienweb.in/): business websites with WhatsApp booking for clinics, travel agencies, shops and service businesses in India', '',
    '## About', `- [About](${url('/about')})`, `- [Contact](${url('/contact')}): ${config.contactEmail}`, `- [Privacy Policy](${url('/privacy-policy')})`, ''].join('\n');
  write('llms.txt', md);
}
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /404.html\n\nSitemap: ${url('/sitemap.xml')}\n`);
if (AD_CLIENT) write('ads.txt', `google.com, ${AD_CLIENT.replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n`);
write('manifest.webmanifest', JSON.stringify({
  name: `${config.name} – ${COUNT} Free Online Tools`, short_name: config.name, description: fill(SITE.home.meta), start_url: '/?source=pwa', scope: '/', display: 'standalone',
  background_color: '#ffffff', theme_color: '#6d28d9', categories: ['productivity', 'utilities'],
  icons: [{ src: '/img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/img/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/img/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  shortcuts: ['merge-pdf', 'compress-pdf', 'image-compressor', 'qr-code-generator'].filter(s => BY[s]).map(s => ({ name: toolName(BY[s]), url: toolUrl(s) })),
}, null, 2) + '\n');
// Cloudflare treats every rule after the first wildcard (*) or placeholder (:name) as dynamic and stops
// reading after 100 dynamic rules, so exact-address rules must all come before the wildcard ones.
{
  const dyn = r => /\*|\/:/.test(r[0]), first = REDIRECTS.findIndex(dyn);
  if (first >= 0 && REDIRECTS.slice(first).some(r => !dyn(r))) throw new Error('src/data/redirects.json: put every rule with * or :name after all exact-address rules (Cloudflare reads only 100 rules after the first wildcard)');
  if (REDIRECTS.filter(dyn).length > 100 || REDIRECTS.length > 2100) throw new Error('src/data/redirects.json: too many redirect rules for Cloudflare (max 2000 exact + 100 wildcard)');
}
if (REDIRECTS.length) write('_redirects', REDIRECTS.map(r => `${r[0]} ${r[1]} ${r[2] || 301}`).join('\n') + '\n');
const PRE = ['/', '/offline/', SEARCH_URL, `/assets/css/app.css?v=${H['assets/css/app.css']}`, `/assets/js/core.js?v=${H['assets/js/core.js']}`, `/assets/js/theme.js?v=${H['assets/js/theme.js']}`, SPRITE, '/favicon.svg'];
write('sw.js', `// Service worker: offline support + fast repeat visits. Version changes on every build.
const V = 'at-${BUILD}';
const PRE = ${JSON.stringify(PRE)};
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(PRE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;           // never touch ads/analytics
  if (r.mode === 'navigate') {                                              // pages: network first, cache fallback
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); return res; })
      .catch(() => caches.match(r).then(m => m || caches.match('/offline/'))));
    return;
  }
  if (/^\\/(assets|vendor|img)\\//.test(u.pathname) || u.pathname === '/favicon.svg') {   // static: cache first
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok && res.status === 200) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })));
  }
});
`);

// every local redirect must land on a page that exists
for (const [from, to] of REDIRECTS) {
  if (!to.startsWith('/')) continue;
  const path = to.split(/[?#]/)[0], file = path.endsWith('/') ? join(OUT, path, 'index.html') : existsSync(join(OUT, path)) ? join(OUT, path) : join(OUT, path + '.html');
  if (!existsSync(file)) { console.error(`✖ Redirect ${from} → ${to}: target does not exist`); process.exitCode = 1; }
  if (REDIRECTS.some(r => r[0] === to)) { console.error(`✖ Redirect ${from} → ${to} chains into another redirect`); process.exitCode = 1; }
}

console.log(`✔ Built ${pages} pages (${COUNT} tools, ${CATS.length} categories) for ${BASE}${AD_CLIENT ? ' with ads' : ' without ads'} → public/`);
