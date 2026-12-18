// Site settings. Edit this file to change the brand, domain, contact email or ads.
// FIDELITY=1 rebuilds the old tools.alienweb.in site exactly (used only to check the generator).
const fidelity = process.env.FIDELITY === '1';

export default {
  // Brand name used in titles and texts. The logo images are static/img/logo-dark.png and logo-white.png.
  name: fidelity ? 'AlienTools' : 'AlienWeb',
  logoBold: fidelity ? 'Tools' : 'Web',
  // Full address of the live site, without a trailing slash.
  url: fidelity ? 'https://tools.alienweb.in' : 'https://alienweb.in',
  contactEmail: 'hello@alienweb.in',
  // Organization shown as publisher in search-engine data.
  org: { name: 'AlienWeb', url: 'https://alienweb.in' },
  year: 2026,
  // Date put in sitemap.xml. Leave empty to use the build date.
  lastmod: fidelity ? '2026-12-15' : '',

  // Google AdSense. Ads appear on tool pages only, never on the home page.
  // Leave client empty to turn all ads off.
  adsense: fidelity ? { client: '', slots: {} } : {
    client: 'ca-pub-3056427584192481',
    // Slot numbers of "Display ads" units (responsive). The same unit may be used in more than one place.
    slots: {
      belowTool: '6348651733',   // under the tool
      inArticle: '6348651733',   // between the article sections
      sidebar: '6348651733',     // sidebar ad on large screens (hidden on phones)
    },
  },
};
