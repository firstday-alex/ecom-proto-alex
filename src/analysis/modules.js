// Module analysis ("reverse engineering"): what job each section does on the page, and which of its texts
// are the eyebrow / headline / body / CTA. Deterministic: rules over the section's type/id, its markup and
// its live copy. Every result carries the evidence it was inferred from; nothing here is a fact about intent.
import { parseHtml, textUnits, norm } from '../storefront/dom.js';

export const ROLES = {
  'buy-box': 'Lets the visitor pick options and add to cart: the conversion point of a product page.',
  announcement: 'Top-of-page strip for an offer, shipping note or urgency message.',
  navigation: 'In-page navigation: lets visitors jump to the parts of the page they care about.',
  hero: 'First impression: states the core promise and points to the main action.',
  'problem / symptoms': 'Names the reader\'s problem or the signs of it, so they recognise themselves and want a fix.',
  'education (did you know)': 'Teaches one surprising fact that reframes the problem and builds credibility for the product\'s approach.',
  'mechanism / science': 'Explains why the product works (formula, dosing, ingredients, standards) to justify the claim.',
  'quality / standards': 'Shows the bar the product meets (testing, criteria, certifications) to remove doubt about safety and quality.',
  'social proof': 'Shows real customers or experts vouching for the product. Their words are quotes and must not be rewritten.',
  'trust / guarantee': 'Lowers perceived risk: guarantees, awards, badges, press.',
  comparison: 'Contrasts the product with alternatives to make the choice obvious.',
  'results / timeline': 'Sets expectations for when and how results show up.',
  benefits: 'Lists the outcomes the reader gets.',
  'offer / urgency': 'Presents the deal or a reason to act now.',
  'product showcase': 'Presents a product (or bundle) with a way to buy it from this page.',
  faq: 'Answers the objections that stop people buying.',
  'cta band': 'Repeats the call to action between content blocks.',
  'custom code': 'Theme code block (custom Liquid/CSS); may render little or nothing visible.',
  'app section': 'Section supplied by a third-party app.',
  content: 'General content block.',
};

// [role, test on "type id" string, test on copy] — first match wins. Order matters.
const RULES = [
  ['buy-box', /^main\b|main-product|product-form|buy-box/i, null],
  ['custom code', /custom_liquid|custom-liquid|temp_css|custom_html/i, null],
  ['announcement', /marquee|announcement|countdown_bar|sellout_notice|notice/i, null],
  ['navigation', /jump_nav|jump-nav|anchor_nav|tabs_nav/i, null],
  ['social proof', /review|testimonial|judge|frontrowmd|clinician|ugc|okendo|yotpo|stamped/i, /\b(reviews?|verified (buyer|purchase)|★★★)/i],
  ['faq', /\bfaq/i, null],
  ['comparison', /compar|versus|_vs_|-vs-|comparison_table/i, /\b(vs\.?|versus|other brands|compared to)\b/i],
  ['education (did you know)', null, /did you know/i],
  ['problem / symptoms', /problem|signs|symptom|pain_point/i, /\b(signs?|symptoms?|struggl|falling behind|meltdown|picky)/i],
  ['quality / standards', /quality|criteria|standard|certif|clean_label/i, /\b(third[- ]party|tested|certified|standards?)\b/i],
  ['mechanism / science', /science|formula|dosed|ingredient|research|nutrient|bio_match/i, /\b(formula|dosed|bio-matched|ingredients?|nutrients?|science)\b/i],
  ['trust / guarantee', /trust|guarantee|award|press|as_seen|badge/i, /\b(money[- ]back|guarantee|risk[- ]free|award)\b/i],
  ['results / timeline', /timeline|results|journey|weeks/i, /\b(week \d|day \d|within \d+ (days|weeks))\b/i],
  ['offer / urgency', /sale|offer|discount|bundle|deal|promo/i, /(\d+% off|save \$|limited time|today only|free gift)/i],
  ['product showcase', /standalone_product|featured_product|product_card|collection/i, null],
  ['hero', /hero|banner|splash/i, null],
  ['benefits', /benefit|why_|feature|split/i, /\b(benefits?|why parents|support[s]? )/i],
  ['faq', null, /(\?.*){3,}/],
  ['app section', /^[0-9a-f]{8}-[0-9a-f-]{27}$|^\d{10,}[a-f0-9]*$/i, null],
];

const SLOT_CLASS = {
  eyebrow: /badge|eyebrow|kicker|pre-?title|pretitle|overline|tagline|callout|label|pill|chip/i,
  heading: /heading|headline|title|hed\b/i,
  cta: /btn|button|cta/i,
};

/** Classify each text unit of a section into eyebrow / heading / subheading / body / cta / link / other. */
export function slotUnits(html) {
  const root = parseHtml(html);
  const units = textUnits(root);
  let firstHeadingEl = null;
  return units.map((u) => {
    const chain = []; for (let n = u.node.nodeType === 3 ? u.node.parentNode : u.node; n && n !== root; n = n.parentNode) chain.push(n);
    const tags = chain.map((n) => (n.rawTagName || '').toLowerCase());
    const classes = chain.map((n) => (n.getAttribute?.('class') || '')).join(' ');
    const ownClasses = chain.slice(0, 3).map((n) => n.getAttribute?.('class') || '').join(' ');
    let slot = 'body';
    const isBtn = tags.includes('button') || chain.some((n) => n.rawTagName?.toLowerCase() === 'a' && SLOT_CLASS.cta.test(n.getAttribute('class') || ''));
    const hIdx = tags.findIndex((t) => /^h[1-4]$/.test(t));
    if (isBtn) slot = 'cta';
    else if (hIdx !== -1 || (SLOT_CLASS.heading.test(ownClasses) && !/sub-?title|subheading/i.test(ownClasses))) {
      const hEl = hIdx !== -1 ? chain[hIdx] : chain.find((n) => SLOT_CLASS.heading.test(n.getAttribute?.('class') || ''));
      if (!firstHeadingEl) firstHeadingEl = hEl;
      slot = hEl === firstHeadingEl ? 'heading' : 'subheading';
    } else if (SLOT_CLASS.eyebrow.test(ownClasses)) slot = 'eyebrow';
    else if (tags.includes('a')) slot = 'link';
    else if (u.text.length <= 2 || /^[\d.,%$★☆/\s|•·-]+$/.test(u.text)) slot = 'other';
    else if (/(^| )(sr-only|visually-hidden)( |$)/.test(classes)) slot = 'other';
    return { k: u.k, slot, text: u.text, accent: /accent|highlight|emph/i.test(ownClasses) };
  });
}

/** Infer a section's role + purpose with the evidence used. */
export function inferRole({ instance_id, type, html, index = 0 }) {
  const key = `${type || ''} ${instance_id || ''}`;
  const units = slotUnits(html);
  const copy = units.map((u) => u.text).join(' ');
  const head = units.filter((u) => u.slot === 'heading').map((u) => u.text).join(' ');
  for (const [role, idRe] of RULES) if (idRe && idRe.test(key)) return result(role, 'high', `section type/id "${key.trim()}"`, units);
  if (/\b(faq|frequently asked|common questions)\b/i.test(head)) return result('faq', 'medium', `headline "${head.slice(0, 40)}"`, units);
  for (const [role, , textRe] of RULES) {
    const m = textRe && head && head.match(textRe);
    if (m) return result(role, 'medium', `headline mentions "${m[0].slice(0, 40)}"`, units);
  }
  if (index <= 1 && /<h1[\s>]/i.test(html)) return result('hero', 'medium', 'first section with the page h1', units);
  for (const [role, , textRe] of RULES) {
    const m = textRe && copy.match(textRe);
    if (m) return result(role, 'medium', `copy mentions "${m[0].slice(0, 40)}"`, units);
  }
  if (!units.length) return result('content', 'low', 'no text in the server-rendered HTML (content is probably loaded by script)', units);
  const ctas = units.filter((u) => u.slot === 'cta');
  if (ctas.length && units.length <= 6) return result('cta band', 'low', 'short block built around a button', units);
  return result('content', 'low', head ? `no specific signal; headline "${head.slice(0, 60)}"` : 'no specific signal', units);
}

function result(role, confidence, evidence, units) {
  const pick = (s) => units.filter((u) => u.slot === s).map(({ k, text, accent }) => ({ k, text, accent }));
  return {
    role, confidence, evidence, purpose: ROLES[role],
    slots: { eyebrow: pick('eyebrow'), heading: pick('heading'), subheading: pick('subheading'), body: pick('body'), cta: pick('cta') },
    counts: { units: units.length, link: units.filter((u) => u.slot === 'link').length, other: units.filter((u) => u.slot === 'other').length },
  };
}

/** Roles whose copy must never be machine-rewritten (customer/expert words, functional UI). */
export const NO_REWRITE = new Set(['social proof', 'buy-box', 'navigation', 'custom code', 'app section']);

/** Numeric tokens ("73%", "$29", "1.7mg", "45-day") for unsourced-claim checks. */
export const numbersIn = (s) => (norm(s).match(/[$£€]?\d[\d,.]*\s?(%|mg|mcg|g|iu|x|-day|-days|days?|weeks?|months?|hours?|k|\+)?/gi) || []).map((x) => x.replace(/\s+/g, '').replace(/[.,]+$/, '').toLowerCase());
