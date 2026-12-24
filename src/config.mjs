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
  org: {
    name: 'AlienWeb', url: 'https://alienweb.in',
    description: 'AlienWeb makes free online tools for PDF, images, text, developers, business and everyday calculations that run in the browser.',
    // Full addresses of the brand's own profiles (SaaSHub, AlternativeTo, Product Hunt, YouTube…). Add only pages you control:
    // they tell Google which "AlienWeb" this is.
    sameAs: [],
  },
  year: 2026,
  // Date put in sitemap.xml. Leave empty to use the build date.
  lastmod: fidelity ? '2026-12-15' : '',

  // Affiliate recommendations, one per calculator (its long-tail pages show the same one).
  // Paste your own affiliate link into "url" to switch a card on; with an empty url nothing is shown.
  partners: {
    'paypal-fee-calculator': { url: '', title: 'Paid by clients abroad?', text: 'Compare what you would receive with Wise Business before you send the next invoice.', cta: 'See Wise Business' },
    'stripe-fee-calculator': { url: '', title: 'Paid by clients abroad?', text: 'Compare what you would receive with Wise Business before you send the next invoice.', cta: 'See Wise Business' },
    'etsy-fee-calculator': { url: '', title: 'Selling printed products?', text: 'Compare Printify’s product costs in the calculator above.', cta: 'See Printify' },
    'shopify-profit-calculator': { url: '', title: 'Starting a store?', text: 'See Shopify’s current plans and trial offer.', cta: 'See Shopify plans' },
    'freelance-tax-calculator': { url: '', title: 'Tracking 1099 income?', text: 'See how QuickBooks records income and expenses for tax time.', cta: 'See QuickBooks' },
    'mortgage-calculator': { url: '', title: 'Shopping for a mortgage?', text: 'Compare current offers from several lenders.', cta: 'Compare rates' },
  },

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
