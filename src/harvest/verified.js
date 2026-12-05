// Facts verified after the recipes harvest, recorded so they are never re-derived or contradicted.
// Each names its source. Added to the corrections table on startup (idempotent).
import { getDb } from '../db/index.js';

const UNI = 'templates/product.uniified-default-v2.json';
export const VERIFIED = [
  [UNI, 'pdp_v2_two_up_zBFdcp (Dosage): the heading is the LITERAL setting "Just The Tip Of The Iceberg" — the section_dosage metaobject `header` field is not used by this section (template JSON + live page, 2026-12-05). The recipes file called it a header slot.'],
  [UNI, 'pdp_v2_two_up_zBFdcp: media is 499×500 on desktop (media_width_desktop/media_height_desktop), not 616×400 as in the recipes file (template JSON + live measurement, 2026-12-05).'],
  [UNI, 'pdp-v2-two-up desktop breakpoint is 992px (min-width, fd-ui-kit), from snippets/pdp-v2-two-up-content.liquid — not ~900px.'],
  [UNI, 'pdp_v2_two_up_zBFdcp: section_dosage.image is empty; the live section shows a grey #d9d9d9 placeholder under the video, poster = the video preview image.'],
  [UNI, 'custom_liquid_aiATrm and rich_text_rRwKiA (legal footnotes) are DISABLED on the live template as of 2026-12-05.'],
  [UNI, 'The kids-enrichment-vitamin product\'s own templateSuffix is 90-option-unified-v2-pdp; uniified-default-v2 renders only with ?view=uniified-default-v2.'],
  ['*', 'Live product page constrains sections to ~15px narrower than the viewport (page wrapper outside the section; measured 415px at 430 and 1425px-ish at 1440). Preview renders the section edge-to-edge.'],
];

export function recordVerified(db = getDb()) {
  const ins = db.prepare('INSERT OR IGNORE INTO corrections (scope, text) VALUES (?, ?)');
  for (const [scope, text] of VERIFIED) ins.run(scope, text);
}
