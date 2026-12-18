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
    // Ad units from the AdSense account (Ads → By ad unit). Each placement has its own unit, so the
    // "By ad unit" report shows which placement earns. Ads appear only on tool pages, never inside a tool.
    slots: {
      belowTool: '8403934392',   // "Responsive ads" (display): after the tool and its result
      midArticle: '7797258608',  // "Article Ads" (in-article): inside long guides only
      inArticle: '8067325454',   // "article ads" (in-article): before the FAQ
      bottom: '1256722131',      // "multiple ads" (multiplex): after Related tools
      sidebar: '5130564130',     // "Display Ads" (display, 300×600): sidebar on wide screens, stays in view
    },
  },
};
