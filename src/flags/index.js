// Flag rules. Flags are reported, never auto-fixed. Overflow is measured in the browser (see editor script)
// and merged by the UI; everything that can be decided from text is decided here.
import { norm } from '../storefront/dom.js';

const MARKS = /[*†‡§¶®™¹²³⁴]/g;
const STAT = /(\d[\d,.]*\s*(%|x\b|×|times|mg|mcg|g\b|iu\b|servings?|vitamins?|nutrients?|grams?|hours?|days?|kids|parents|families|customers|reviews|stars?))|\b(clinically|proven|guaranteed|#1|number one|doctor|pediatrician|recommended)\b/i;
const OFFER = /\b(free|off|save|savings|discount|trial|subscribe|subscription|shipping|bundle|bogo|deal)\b|[$£€]\s?\d|\d+\s?%/i;
const NUMS = (s) => (String(s).match(/[$£€]?\d[\d,.]*\s?%?/g) || []).map((x) => x.replace(/\s/g, ''));

/**
 * @param {{instance_id, name, applied:[], stale:[], texts:string[], ctas:{text,ks}[], footnoted:boolean}} section
 * @returns {{level:'error'|'warn'|'review', rule, instance_id, k?, message}[]}
 */
export function sectionFlags(section) {
  const flags = [];
  const f = (level, rule, message, k) => flags.push({ level, rule, instance_id: section.instance_id, k, message });
  const label = section.name || section.instance_id;

  for (const e of section.stale) {
    f('error', 'stale-edit', `${label}: an edit was made against "${clip(e.original)}" but the live section now has ${e.found == null ? 'nothing' : `"${clip(e.found)}"`} there — not applied. Re-make it.`, e.k);
  }
  const textEdits = section.applied.filter((e) => e.kind !== 'img');
  for (const e of textEdits) {
    const before = (norm(e.original).match(MARKS) || []), after = (norm(e.text).match(MARKS) || []);
    const lost = before.filter((m) => !after.includes(m));
    if (lost.length) f('error', 'mark-removed', `${label}: compliance/footnote mark ${[...new Set(lost)].join(' ')} was in the original copy and is missing from the edit ("${clip(e.text)}").`, e.k);
    if (section.footnoted && STAT.test(e.text) && !after.length) f('warn', 'stat-unmarked', `${label}: new copy makes a stat/claim ("${clip(e.text)}") without a footnote mark, on a template whose stats are footnoted.`, e.k);
    if (!norm(e.text)) f('warn', 'emptied', `${label}: text #${e.k} was emptied. The slot still exists in the section (structure can't change); consider omitting the section instead.`, e.k);
  }
  // CTA vs copy: numbers/offers changed in the copy while an unedited CTA still carries the old ones.
  const editedKs = new Set(textEdits.map((e) => e.k));
  const oldNums = new Set(textEdits.flatMap((e) => NUMS(e.original)));
  const newNums = new Set(textEdits.flatMap((e) => NUMS(e.text)));
  const offerChanged = textEdits.some((e) => OFFER.test(e.original) !== OFFER.test(e.text) || (OFFER.test(e.text) && norm(e.text) !== norm(e.original) && NUMS(e.text).join() !== NUMS(e.original).join()));
  for (const cta of section.ctas) {
    if (cta.ks.some((k) => editedKs.has(k))) continue;
    const ctaNums = NUMS(cta.text);
    const conflicting = ctaNums.filter((n) => oldNums.has(n) && !newNums.has(n));
    if (conflicting.length) f('warn', 'cta-mismatch', `${label}: CTA "${clip(cta.text)}" still says ${conflicting.join(', ')}, which the edited copy no longer says.`);
    else if (offerChanged && OFFER.test(cta.text)) f('review', 'cta-review', `${label}: offer wording changed in the copy; check the unedited CTA "${clip(cta.text)}" still matches.`);
  }
  return flags;
}

const clip = (s, n = 60) => { s = norm(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
