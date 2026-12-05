# First Day verified style constants

Every value here was read from a real source on 2026-08-27 and is tagged: [T] = template JSON `templates/page.lp-BTS-master.json` (authoritative), [L] = computed styles measured on the live page (authoritative for that render), [S] = substitution decision for previews. Extend this file only with values read from a source; never from memory.

## Fonts

- Body + most headings: `sofia-pro, sans-serif` [T][L] — Adobe Typekit; weights seen 300/400/600/700/800
- Display serif: `gelica, serif` [T] — used in A+ cards headings; the BTS hero *setting* says gelica but its `custom_css` overrides h1/h2 back to sofia-pro [T], and the live render confirms sofia-pro [L]
- `Figtree` appears natively in A+ cards body [T]
- Preview substitutes [S]: sofia-pro → Figtree (Google Fonts; Poppins acceptable, runs wider); gelica → Lora or Fraunces. Always disclose substitution. In the HTML file, attempt the site's Typekit CSS first; it may be domain-restricted.

## Palette

- Navy text: `#2C3D50` / `#2C3E50` (both appear; treat as one family) [T][L]
- Cobalt primary / highlight: `#476DED` (buttons) and `#486CED` (highlights, links, chevrons) [T][L]
- Page background pale blue: `#F2FBFF` [T][L]; lighter panel tint `#E4F5FF` [T][L]; timeline bg `#E7F7FF` [T]
- Panel/soft border: `#D7EFFA` [T]; hairline card border: `#C9D2DD` [T][L]; accordion card border `#87ADF5` [T]
- Star / accent yellow: `#FFB511` [T][L]; badge gold bg `#F8E2A0` [T]; sellout card `#F5B313` [T]
- Success green `#078942` [T]; dark text on cards `#1A1A1A` [T][L]; muted `#666666` [T]
- Secondary accent (trust/stat cards): `#5368C2` [T]

## Global text

- Body 16px / 20.8px line-height, letter-spacing 0.6px runs through everything [L]
- Headings weight 600–700, `text-transform: capitalize` on live h1/h2 [L]
- Section h2 scale elsewhere on the LP: 36–38px desktop / 24px mobile [T]

## Hero recipe — `sections/temp-replo-hero.liquid`, instance `temp_replo_hero_RkYkXc`

Layout [T]: section padding 32 desktop (20/16 mobile), bg `#ffffff` (page behind it is `#F2FBFF`), container max 1344 centered, column gap 44, left column 560, content row gap 8 (12 inside the text stack). Image column: `hero_image_max_width_desktop: 500`, rendered 500×500 `object-fit: cover`, square corners [L].

Stars row [T]: 24px stars desktop / 18 mobile, star color `#ffb511`, text "4.8 stars from…" at 14px/400 sofia-pro. Live render overlaps stars ~-4px [L].

Headline [T]: h1, 28px desktop AND mobile, weight 600, line-height 1.4 (live computes 28px line-height with capitalize [L] — custom_css at work), color `#2c3d50`, highlight span `#486ced`. The highlighted-phrase span is a signature move — keep it in prototypes.

Description [T]: 16px desktop / 14 mobile, 400, `#2c3d50`.

CTA [T]: text from metafield `cta_copy`, 18px/600 sofia-pro, white on `#476ded`, shadow color `#2c3d50`, links to `#standalone-product-section`. Live render: pill radius (~2000px), padding 16px 32px, letter-spacing 0.6px [L]. Button copy currently includes the 💪 emoji [L].

List items [T]: blocks of type `temp_hero_list_item`, 12px font in section settings but 16px at block level ("45 Day Money Back Guarantee**"), icon color `#2c3d50`. Live proof lines use 26px image icons, not glyphs [L].

Testimonial card [T]: white bg, border `#c9d2dd` × 1px, radius 12, padding 24 (16 mobile), gap 16, avatar 64 (56 mobile) circular, quote 12px/400 max 4 lines, name 12px in `#486ced`, verified badge `#486ced`, stars in card: color `#2c3e50` at 18px. Content from metafields: `creator_image`, `creator_handle`, `creator_quote`.

Content slots (metafield object `section_temp_replo_hero`) [T]: `header`, `body`, `cta_copy`, `image`, `mobile_image`, `rotating_badges`, `creator_image`, `creator_handle`, `creator_quote`. Verified live values (2026-08-27): header "The [Science-Backed Vitamin] for Growing Teenagers Who Don't Get Enough Nutrients.", cta_copy "Unlock Better Nutrition 💪". `body` and `creator_quote` are Shopify rich-text JSON.

**Bracket syntax [T+metafield, verified]:** `[phrase]` in the `header` metafield renders as the cobalt `headline_highlight_color` span. The `body` also uses brackets ("[12 nutrients & 21 superfoods]"); live measurement showed no cobalt span in the description, so body brackets render as emphasis/bold — inferred, confirm from the section liquid if it ever matters. When drafting variant headlines, place the brackets deliberately: it is the signature treatment.

**Unverified:** the shape of the CTA shadow (`cta_shadow_color: #2c3d50` exists in settings; the rendered box-shadow form was never measured). Omit rather than invent.

## Other module quick facts [T]

- Science tabs: tab bg `#f2fbff` → active `#2c3d50` white text; panel border `#d7effa`, container radius 12, padding 48; heading 38/24.
- Accordions: cards white, border `#87adf5`, radius 12, icon badge `#f2fbff` 48px circle, chevron `#2c3d50` → open `#476ded`; CTA 8px radius (not pill).
- Comparison table: brand column `#476ded`, section bg `#f2fbff`, container 1400.
- Timeline: bg `#e7f7ff`, badge `#2c3b50`, marker `#5978f4`, line `#cfe3ee`.
- FAQ: card items radius 16, border `#cccccc`, icon bubble `#eef2ff`/`#486ced`, question 18px/700.
- Buttons vary by module: hero CTA is a pill; accordion/science CTAs are 8px radius. Don't apply one button shape everywhere.

## Standing corrections (mistakes already made once)

- The hero section bg is white; `#F2FBFF` is the page behind it. Don't tint the hero.
- H1 here is 28px, not the 38px used by other sections' h2.
- Don't sample "dominant styles" across a page and call them the module's styles — fetch the module's own settings.

## BTS LP section inventory [T, full template read 2026-08-27]

Enabled sections in page order (template ids are the reuse handles for the composition rule):

1. `temp_marquee_VcwMAg` (temp-marquee) — ticker bar, bg #486CED white text, 14px/400, logo images interleaved, speed 90
2. `temp_replo_hero_RkYkXc` (temp-replo-hero) — the main hero; full recipe above
3. `custom_liquid_rkHyT8` — FrontRow Health third-party badge on a #2C3E50 band; not reusable content
4. `accordion_block_driBft` (accordion-block) — heading 38/24 center + subheading #666 16px; image_first; cards white/#87ADF5/1px/r12, pad 16×20, gap 10; icon badge 48 circle #F2FBFF, icon 24; title 18/600 #1A1A1A; body 14; chevron circle 26 #2C3D50→open #476DED; CTA #486CED r8 16/600 pad 14×32 + guarantee line 14/500 #333
5. `temp_science_module_mqM7QH` (temp-science-module) — tabs recipe above; container r12 pad 48, panel r8, image 410
6. `standalone_product_PMRdVC` (standalone-product) — full PDP buy box; media r20 border 1.5px #D7EFFA; vanity-title highlight #486CED italic
7. `temp_sellout_notice_WQzDBM` — gold #F5B313 card r10, text #24364D 16px, button #2F4158 white, video 38%, max 600
8. `timeline_section_N69qEe` (timeline-section) — recipe above; heading 36/22 two-line (700+400), max 1160, cards white r9 max 320, images 128 circle white-border 4, badge #2C3B50 h42 r6, marker 28 #5978F4, line 4px #CFE3EE
9. `image_with_text_Fc3pAp` (image-with-text) — band #E4F5FF with top+bottom waves #F2FBFE, image_first, pad 36; blocks: heading(h1-size, h2 tag) + text(typeset2) + theme button(medium); mobile image 300px ratio
10. `temp_a_plus_cards_xn333q` (temp-a-plus-cards) — 600px full-bleed panels; headings GELICA 58/48/31 weight 400, white + gold #FFB511 pair; body Figtree 18/16/14; footnote 13/8
11. `homepage_trust_section_4jdU9j` (homepage-trust-section) — UGC carousel grid: image / image_quote / video / quote_only / stat blocks; heading with [bracket] accent #5368C2; cards #E4F5FF, media cards #5368C2; stats 32px/800 accent #5368C2 on white cards
12. `temp_benefits_split_kngUgC` (temp-benefits-split) — split: left heading 36/700 + body 16 + button + M.D. quote (avatar 80 circle, ring 3px #37C28F, name 16/600); right benefit cards (icon 38 + title 20/700 + body 16), white cards border #FFF r0 pad 20×24 gap 14. NOTE off-family values are its real config: text #2B2F33, button #4567E7 r12 h60 max 420 18/700. Configured quote: Leann Poston M.D. (avatar shopify://shop_images/leannposton_1b39e808-...webp, unresolved)
13. `accordion_block_QpghhN` — second accordion-block instance, same treatment, h2 24/36 via custom_css, CTA "Start Today"
14. `pbfcm_comparison_table_iVgR7T` — recipe above; container 1400, content white on #F2FBFF, brand col #476DED border #5368C2
15. `1771530273b0a25f6d` (apps) — Judge.me store summary + review widget
16. `faq_yFdkhp` (faq) — recipe above; max 1100, items r16 pad 18 gap 10 border #CCC, icon 32 bubble #EEF2FF/#486CED→open inverted, Q 18/700, A 15
17. `homepage_video_section_AJ9bPp` — video feature: title + desc + button #476DED, thumbnail + cdn video (disabled on BTS but configured)
18. `temp_replo_hero_3dPiJD` (temp-replo-hero, second instance) — CLOSING-CTA variant: white card radius 20, content gap 32, h2 28(24 mobile)/700, desc 14 desktop/16 mobile, gold stars with transparent text (stars only), image max 580, same pill CTA. Precedent for reusing the hero as a bottom CTA module.

Disabled (exist in template, don't render): listicle-img-txt-block, impact-stats cards, sticky footer drawer, main-page.

Verified asset URLs (cdn.shopify.com/s/files/1/0028/0533/4131/files/): tdk-bts-clean-21-square.jpg?v=1784070458 (2400²), DoctorAdamSmith.png?v=1785939184 (292²), gummy-orange.png / gummy-orange-2.png?v=1775682044, blue-bubble-social-grid.jpg?v=1781563733 (1000²).


## Template registry

- `templates/page.lp-BTS-master.json` — HARVESTED (inventory above). Source page: /pages/tdk-behind-the-science-lp.
- `templates/product.uniified-default-v2.json` — HARVESTED 2026-08-27 (inventory below). Content slots are product metafields on the product the URL names.

Add each newly harvested template's inventory as its own section above, and register it here.


## uniified-default-v2 product template inventory [T, full read 2026-08-27]

Purple accent family on this template: accent/badge color #776CB1, badge bg #EEEDF6 — distinct from BTS cobalt highlights. Headings here: 32-38/500 with bracket-accent at 700. Body: 18/16, weight 300, lh 1.5, paragraph gap 16. Pill CTAs: #486CED, radius 2000, h48, 18/400.

Enabled sections in order:
1. `main` (main-product) — PDP buy box; media r20 border 1.5px #D7EFFA; vanity highlight #486CED italic
2. `fd_pdp_jump_nav` (fd-pdp-jump-nav) — sticky anchor nav; active #476DED, 16/600
3. `fd_brand_narrative_AzFhNn` (fd-brand-narrative) — heading 38/500 with [accent] #776CB1 700; two columns of icon points: disc 80 bg #776cb10d icon #776CB1, title 20/700, body 15/300; center image 380×320 r8; max 1280
4. `fd_problem_signs_aLMBHN` (fd-problem-signs) — bg #F2FBFF with waves; heading 32/500 accent #776CB1; numbered cards white/#D7EFFA/r8 pad 16, image h170 r8, title 16/700, body 16/300; fact callout bg #776cb112 r8 pad 16, label 14/700; pill CTA. Slots: product.metafields.custom.section_problems
5. `pdp_v2_two_up_zBFdcp` (pdp-v2-two-up) — **THE DOSAGE MODULE** (anchor dosage-risks): section bg #D7EFFA pad 40/32/64, container 1600; white card r12 pad 52 gap 64, media right 616×400 r8 (video autoplay from product.metafields.custom.section_dosage.video); badge bg #EEEDF6 #776CB1 16/700 r6 pad 8×16; heading 32(25)/500 lh1.3 accent 700 #776CB1; body 18(16)/300 lh1.5 gap 16; CTA pill #486CED h48 18/400. Mobile: card dissolves into section (#D7EFFA bg, pad 0), media aspect 1600/900, and the render ORDER changes [L, live-mobile screenshot 2026-09-04]: heading → media → badge → body → CTA, with the CTA going full-width. Desktop keeps badge → heading → body → CTA with media in the right column. Slots: callout_label, header, description, image, video, cta_label
6. `pdp_v2_two_up_6WdHLX` (pdp-v2-two-up) — Root Causes variant: white section, card border #D7EFFA, media LEFT 361×628, slots product.metafields.custom.section_symptoms
7. `pdp_v2_two_up_9kHJJe` (pdp-v2-two-up) — Our Formula variant: INVERTED — section+card #486CED, white text, white pill CTA with #486CED text, waves white, media right 400×488 (video product-badges.mp4)
8. `pdp_v2_dosed_formula_K8mQ2n` (pdp-v2-dosed-formula) — title 38/500 accent #776CB1; animated dose scale (low #00B4E4, ideal #64DAA1, high #DE4343) with mg marks; benefit icon chips; bottom wave #E4F5FF. Slots: section_ingredients_dosage_standards
9. `pdp_v2_quality_criterias_R4nT8p` (pdp-v2-quality-criterias) — "No Junk" standard; cards #F2FBFF, rows #E4F5FF; title 38/500 accent #776CB1; metafield quality_criterias
10. `homepage_trust_section_mhCxBU` (homepage-trust-section) — same UGC grid as BTS, accent #5368C2
11. `pdp_v2_hero_qw3EWc` (pdp-v2-hero) — full-bleed bg-image band, bg #2C3D50 overlay 25%, white rich-text blocks (eyebrow uppercase 16/300, heading 38/500, body 18/400) + pill button; slots section_before_it_becomes_a_problem
12. `cbd9ad2b-...` (collapsible-content) — FAQ: rows #F2FBFF r8 pad 24, Q 18/400, heading gelica-adjacent h0 38/400 accent #776CB1
13. `a8247693-...` (rich-text) — centered "More questions?" line
14. `frontrowmd_clinicians_reviews_FNwGAN` — third-party clinician reviews
15. `16866768...` (apps) — Judge.me reviews; custom_css: h2 gelica lowercase 3.6rem, write-review button #486CED gelica uppercase
16. `temp_hero_neRLUA` (temp-hero) — closing hero: bg image, heading 52px sofia-pro with #486CED highlight span, min-h 600, CTA "Get Started Now"
17. `custom_liquid_aiATrm` + `rich_text_rRwKiA` — 8px centered legal footnotes (the ** comparison note and 45-day guarantee terms)

Verified media: dosage video (kids-enrichment) HD mp4 = cdn.shopify.com/videos/c/vp/2c4558733e8b44d5a82438ac5aa67e12/2c4558733e8b44d5a82438ac5aa67e12.HD-720p-4.5Mbps-90971851.mp4
Current section_dosage copy (kids-enrichment, 2026-08-27): callout "💡 Did You Know?", header "Most Vitamins Give A 4-Year-Old A 17-Year-Old Dose. [It's not just lazy, it's dangerous.]", CTA "Try Now" — note the [bracket]=accent pattern holds on this template with #776CB1.
