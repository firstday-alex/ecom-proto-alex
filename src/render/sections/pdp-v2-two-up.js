// Renderer for section type `pdp-v2-two-up`.
// Structure + CSS ported from the live theme (read-only fetch 2026-12-05):
//   sections/pdp-v2-two-up.liquid (15,644 B) → render 'pdp-v2-two-up-content'
//   snippets/pdp-v2-two-up-content.liquid (23,921 B)
// Every value comes from the instance's settings via the same --ptu-* custom properties the snippet uses.
// Desktop breakpoint: 992px (fd-ui-kit, from the snippet — not the ~900px assumed in the spec).
import { esc } from '../../content/richtext.js';
import { resolveSetting } from '../bindings.js';
import { withFallback } from '../fonts.js';
import { unavailable } from '../chrome.js';

export const type = 'pdp-v2-two-up';

/** Content slots editors may change (milestone 3). key = edit key (metafield field or literal setting id). */
export function slotDefs(section) {
  const defs = [
    { setting: 'badge_text', label: 'Badge', kind: 'text' },
    { setting: 'heading', label: 'Heading', kind: 'text', accent: true },
    { setting: 'body', label: 'Body', kind: 'richtext' },
    { setting: 'cta_text', label: 'CTA label', kind: 'text' },
    { setting: 'image', label: 'Image', kind: 'image' },
    { setting: 'video', label: 'Video', kind: 'video' },
  ];
  return defs.filter((d) => d.setting in (section.settings || {}));
}

/** Mobile/desktop render order, as written in the snippet's CSS. */
export const RENDER_ORDER = {
  desktop: ['badge', 'heading', 'body', 'cta', 'highlights'], // content column; media on media_position side
  mobile: ['heading', 'media', 'badge', 'body', 'cta', 'highlights'],
};

const px = (v) => `${Number(v)}px`;

/** Liquid's bracket loop: split on '[' then on ']' — accent span for the bracketed part. */
export function headingHtml(text) {
  const parts = String(text).split('[');
  return parts.map((part, i) => {
    if (i > 0 && part.includes(']')) {
      const [inner, ...rest] = part.split(']');
      return `<span class="pdp-v2-two-up__heading-accent">${esc(inner)}</span>${esc(rest.join(']'))}`;
    }
    return i === 0 ? esc(part) : esc('[' + part); // unmatched '[' kept as typed (liquid would drop it; flagged)
  }).join('');
}

export function render({ section, content, edits = {}, scopeId }) {
  const S = section.settings;
  const id = `pdp-v2-two-up-${scopeId}`;
  const r = (k) => resolveSetting(section, k, content, edits);
  const slots = { badge: r('badge_text'), heading: r('heading'), body: r('body'), cta: r('cta_text'), image: r('image'), video: r('video') };
  const notes = [];

  const vars = {
    '--ptu-padding-top-desktop': px(S.padding_top_desktop), '--ptu-padding-right-desktop': px(S.padding_right_desktop),
    '--ptu-padding-bottom-desktop': px(S.padding_bottom_desktop), '--ptu-padding-left-desktop': px(S.padding_left_desktop),
    '--ptu-padding-top-mobile': px(S.padding_top_mobile), '--ptu-padding-right-mobile': px(S.padding_right_mobile),
    '--ptu-padding-bottom-mobile': px(S.padding_bottom_mobile), '--ptu-padding-left-mobile': px(S.padding_left_mobile),
    '--ptu-bg-color': S.section_bg_color, '--ptu-container-max-width': px(S.container_max_width_desktop),
    '--ptu-card-bg-color-desktop': S.card_bg_color_desktop, '--ptu-card-bg-color-mobile': S.card_bg_color_mobile,
    '--ptu-card-border-color-desktop': S.card_border_color_desktop, '--ptu-card-border-color-mobile': S.card_border_color_mobile,
    '--ptu-card-border-width': px(S.card_border_width), '--ptu-card-radius': px(S.card_radius),
    '--ptu-card-padding-desktop': px(S.card_padding_desktop), '--ptu-card-padding-mobile': px(S.card_padding_mobile),
    '--ptu-card-gap-desktop': px(S.card_gap_desktop), '--ptu-card-gap-mobile': px(S.card_gap_mobile),
    '--ptu-content-gap-desktop': px(S.content_gap_desktop),
    '--ptu-media-width-desktop': px(S.media_width_desktop), '--ptu-media-height-desktop': px(S.media_height_desktop),
    '--ptu-media-height-mobile': px(S.media_height_mobile),
    ...(S.media_aspect_mobile ? { '--ptu-media-aspect-mobile': S.media_aspect_mobile } : {}),
    '--ptu-media-radius': px(S.media_radius),
    '--ptu-badge-bg-color': S.badge_bg_color, '--ptu-badge-radius': px(S.badge_radius),
    '--ptu-badge-padding-x': px(S.badge_padding_x), '--ptu-badge-padding-y': px(S.badge_padding_y),
    '--ptu-badge-font-family': withFallback(S.badge_font_family), '--ptu-badge-font-size-desktop': px(S.badge_font_size_desktop),
    '--ptu-badge-font-size-mobile': px(S.badge_font_size_mobile), '--ptu-badge-font-weight': S.badge_font_weight, '--ptu-badge-font-color': S.badge_font_color,
    '--ptu-heading-font-family': withFallback(S.heading_font_family), '--ptu-heading-font-size-desktop': px(S.heading_font_size_desktop),
    '--ptu-heading-font-size-mobile': px(S.heading_font_size_mobile), '--ptu-heading-font-weight': S.heading_font_weight,
    '--ptu-heading-font-color': S.heading_font_color, '--ptu-heading-accent-font-weight': S.heading_accent_font_weight,
    '--ptu-heading-accent-color': S.heading_accent_color, '--ptu-heading-line-height': S.heading_line_height,
    '--ptu-body-font-family': withFallback(S.body_font_family), '--ptu-body-font-size-desktop': px(S.body_font_size_desktop),
    '--ptu-body-font-size-mobile': px(S.body_font_size_mobile), '--ptu-body-font-weight': S.body_font_weight,
    '--ptu-body-font-color': S.body_font_color, '--ptu-body-line-height': S.body_line_height, '--ptu-body-paragraph-gap': px(S.body_paragraph_gap),
    '--ptu-cta-bg-color': S.cta_bg_color, '--ptu-cta-radius': px(S.cta_radius), '--ptu-cta-height': px(S.cta_height),
    '--ptu-cta-font-family': withFallback(S.cta_font_family), '--ptu-cta-font-size-desktop': px(S.cta_font_size_desktop),
    '--ptu-cta-font-size-mobile': px(S.cta_font_size_mobile), '--ptu-cta-font-weight': S.cta_font_weight, '--ptu-cta-font-color': S.cta_font_color,
    '--ptu-highlights-gap': px(S.highlights_gap), '--ptu-highlights-margin-top': px(S.highlights_margin_top),
  };
  const missing = Object.entries(vars).filter(([, v]) => v === undefined || /undefined|NaN/.test(String(v))).map(([k]) => k);
  if (missing.length) notes.push(`Settings missing on this instance (left unset, not invented): ${missing.join(', ')}`);
  const style = Object.entries(vars).filter(([k]) => !missing.includes(k)).map(([k, v]) => `${k}: ${v};`).join(' ');

  // --- media (image under, video layered over; grey placeholder when no image) ---
  let media = '';
  const img = slots.image, vid = slots.video;
  if (S.image_before) notes.push('image_before is set: the live section shows a before/after comparison (aio-image-compare) — not rendered by this preview.');
  if (img.status === 'unavailable') media += unavailable('image', img.error);
  else if (img.media?.url) media += `<img class="pdp-v2-two-up__image" src="${esc(withWidth(img.media.url, 1160))}" alt="${esc(S.image_alt || '')}" ${img.media.width ? `width="${img.media.width}" height="${img.media.height}"` : ''}>`;
  else media += `<div class="pdp-v2-two-up__image pdp-v2-two-up__image--placeholder" aria-hidden="true"></div>`;
  if (vid.status === 'unavailable') media += unavailable('video', vid.error);
  else if (vid.media?.sources?.length) {
    const poster = img.media?.url || vid.media.poster;
    const attrs = S.video_autoplay ? 'autoplay loop muted playsinline preload="auto"' : 'controls preload="metadata"';
    media += `<video class="pdp-v2-two-up__video" ${attrs}${poster ? ` poster="${esc(withWidth(poster, 1160))}"` : ''}>${vid.media.sources.map((s) => `<source src="${esc(s.url)}" type="${esc(s.mime)}">`).join('')}</video>`;
  } else if (vid.media?.url) {
    media += `<video class="pdp-v2-two-up__video" autoplay loop muted playsinline preload="auto"><source src="${esc(vid.media.url)}" type="video/mp4"></video>`;
  }

  // --- content column ---
  const textOrUnavail = (slot, name, fn) => slot.status === 'unavailable' ? unavailable(name, slot.error) : slot.text?.trim() || slot.html ? fn(slot) : '';
  const badge = textOrUnavail(slots.badge, 'badge (callout_label)', (s) => `<p class="pdp-v2-two-up__badge">${esc(s.text)}</p>`);
  if (/\{demo_(plural|singular)\}/.test(slots.heading.text || '')) notes.push('Heading contains {demo_plural}/{demo_singular}: the live theme fills these via fd-demographic-forms (not rendered here; shown as typed).');
  const heading = textOrUnavail(slots.heading, 'heading', (s) => `<h2 class="pdp-v2-two-up__heading">${headingHtml(s.text)}</h2>`);
  const body = textOrUnavail(slots.body, 'body (description)', (s) => `<div class="pdp-v2-two-up__body">${s.html ?? `<p>${esc(s.text)}</p>`}</div>`);
  const cta = textOrUnavail(slots.cta, 'CTA (cta_label)', (s) => `<a class="pdp-v2-two-up__cta" href="${esc(S.cta_url || '#')}"><span class="pdp-v2-two-up__cta-text">${esc(s.text)}</span></a>`);

  const blocks = (section.blocks?.block_order || []).map((b) => section.blocks.blocks[b]).filter((b) => b && b.type === 'highlight' && !b.disabled);
  const highlights = blocks.length ? `<ul class="pdp-v2-two-up__highlights" role="list">${blocks.map((b) => `<li class="pdp-v2-two-up__highlight" style="--ptu-highlight-icon-size:${px(b.settings.icon_size ?? 24)};--ptu-highlight-font-family:${withFallback(b.settings.font_family ?? "'sofia-pro', sans-serif")};--ptu-highlight-font-size-desktop:${px(b.settings.font_size_desktop ?? 18)};--ptu-highlight-font-size-mobile:${px(b.settings.font_size_mobile ?? 16)};--ptu-highlight-font-weight:${b.settings.font_weight ?? 500};--ptu-highlight-font-color:${b.settings.font_color ?? '#2c3d50'}"><span class="pdp-v2-two-up__highlight-text">${esc(b.settings.text ?? '')}</span></li>`).join('')}</ul>` : '';
  if (blocks.some((b) => b.settings.icon)) notes.push('Highlight icons reference shop images not resolved in this preview.');
  if (S.wave_top || S.wave_bottom) notes.push('Waves (snippets/waves.liquid) are on for this instance and not rendered by this preview.');

  const html = `<section class="pdp-v2-two-up pdp-v2-two-up--media-${esc(S.media_position)}" id="${id}" style="${esc(style)}" data-mp-section="${esc(section.instance_id)}">
  <div class="pdp-v2-two-up__inner"><div class="pdp-v2-two-up__container"><div class="pdp-v2-two-up__card">
    <div class="pdp-v2-two-up__media">${media}</div>
    <div class="pdp-v2-two-up__content">${badge}${heading}${body}${cta}${highlights}</div>
  </div></div></div>
</section>`;

  return { html, css: css(id, S), notes, slots, js: VIDEO_REVEAL_JS };
}

const withWidth = (url, w) => /cdn\.shopify\.com|\/cdn\/shop\//.test(url) ? url + (url.includes('?') ? '&' : '?') + `width=${w}` : url;

// ptu-media.js (not fetched) reveals the video once it can play; approximated here.
const VIDEO_REVEAL_JS = `document.querySelectorAll('.pdp-v2-two-up__video').forEach(function(v){var m=v.closest('.pdp-v2-two-up__media');function on(){m&&m.classList.add('is-video-ready')}if(v.readyState>=3)on();v.addEventListener('canplay',on);v.addEventListener('playing',on);var p=v.play&&v.play();p&&p.catch&&p.catch(function(){})});`;

function css(id, S) {
  const I = `#${id}`;
  const aspect = S.media_aspect_mobile
    ? `${I} .pdp-v2-two-up__media{aspect-ratio:var(--ptu-media-aspect-mobile)} ${I} .pdp-v2-two-up__image{height:100%}`
    : `${I} .pdp-v2-two-up__image{height:var(--ptu-media-height-mobile)}`;
  return `
/* pdp-v2-two-up — ported from snippets/pdp-v2-two-up-content.liquid; values via --ptu-* from template settings */
${I}{position:relative;background-color:var(--ptu-bg-color)}
${I} .pdp-v2-two-up__inner{padding:var(--ptu-padding-top-mobile) var(--ptu-padding-right-mobile) var(--ptu-padding-bottom-mobile) var(--ptu-padding-left-mobile)}
${I} .pdp-v2-two-up__container{max-width:var(--ptu-container-max-width);margin:0 auto}
${I} .pdp-v2-two-up__card{display:flex;flex-direction:column;gap:var(--ptu-card-gap-mobile);padding:var(--ptu-card-padding-mobile);background-color:var(--ptu-card-bg-color-mobile);border:var(--ptu-card-border-width) solid var(--ptu-card-border-color-mobile);border-radius:var(--ptu-card-radius)}
${I} .pdp-v2-two-up__content{display:contents}
${I} .pdp-v2-two-up__heading{order:1} ${I} .pdp-v2-two-up__media{order:2} ${I} .pdp-v2-two-up__badge{order:3}
${I} .pdp-v2-two-up__body{order:4} ${I} .pdp-v2-two-up__cta{order:5} ${I} .pdp-v2-two-up__highlights{order:6}
${I} .pdp-v2-two-up__media{display:block;position:relative}
${I} .pdp-v2-two-up__video{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;border-radius:var(--ptu-media-radius);opacity:0;transition:opacity 400ms ease}
${I} .pdp-v2-two-up__media.is-video-ready .pdp-v2-two-up__video{opacity:1}
@media (prefers-reduced-motion: reduce){${I} .pdp-v2-two-up__video{display:none;transition:none}}
${I} .pdp-v2-two-up__image{display:block;width:100%;object-fit:cover;border-radius:var(--ptu-media-radius)}
${aspect}
${I} .pdp-v2-two-up__image--placeholder{background-color:#d9d9d9}
${I} .pdp-v2-two-up__badge{align-self:flex-start;margin:0;padding:var(--ptu-badge-padding-y) var(--ptu-badge-padding-x);background-color:var(--ptu-badge-bg-color);border-radius:var(--ptu-badge-radius);font-family:var(--ptu-badge-font-family);font-size:var(--ptu-badge-font-size-mobile);font-weight:var(--ptu-badge-font-weight);color:var(--ptu-badge-font-color);line-height:1.4}
${I} .pdp-v2-two-up__heading{margin:0;font-family:var(--ptu-heading-font-family);font-size:var(--ptu-heading-font-size-mobile);font-weight:var(--ptu-heading-font-weight);color:var(--ptu-heading-font-color);line-height:var(--ptu-heading-line-height);overflow-wrap:break-word}
${I} .pdp-v2-two-up__heading-accent{font-weight:var(--ptu-heading-accent-font-weight);color:var(--ptu-heading-accent-color)}
${I} .pdp-v2-two-up__body,${I} .pdp-v2-two-up__body p{margin:0;font-family:var(--ptu-body-font-family);font-size:var(--ptu-body-font-size-mobile);font-weight:var(--ptu-body-font-weight);color:var(--ptu-body-font-color);line-height:var(--ptu-body-line-height);overflow-wrap:break-word}
${I} .pdp-v2-two-up__body p+p{margin-top:var(--ptu-body-paragraph-gap)}
${I} .pdp-v2-two-up__body strong{font-weight:700}
${I} .pdp-v2-two-up__cta{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;min-height:var(--ptu-cta-height);padding:16px 32px;background-color:var(--ptu-cta-bg-color);border-radius:var(--ptu-cta-radius);text-decoration:none}
${I} .pdp-v2-two-up__cta-text{font-family:var(--ptu-cta-font-family);font-size:var(--ptu-cta-font-size-mobile);font-weight:var(--ptu-cta-font-weight);color:var(--ptu-cta-font-color);line-height:1.4;text-align:center}
${I} .pdp-v2-two-up__highlights{display:flex;flex-wrap:wrap;gap:var(--ptu-highlights-gap);margin:var(--ptu-highlights-margin-top) 0 0;padding:0;list-style:none}
${I} .pdp-v2-two-up__highlight{display:flex;align-items:center;gap:12px}
${I} .pdp-v2-two-up__highlight-text{font-family:var(--ptu-highlight-font-family);font-size:var(--ptu-highlight-font-size-mobile);font-weight:var(--ptu-highlight-font-weight);color:var(--ptu-highlight-font-color);line-height:1.5}
@media (min-width: 992px){
${I} .pdp-v2-two-up__inner{padding:var(--ptu-padding-top-desktop) var(--ptu-padding-right-desktop) var(--ptu-padding-bottom-desktop) var(--ptu-padding-left-desktop)}
${I} .pdp-v2-two-up__card{background-color:var(--ptu-card-bg-color-desktop);border-color:var(--ptu-card-border-color-desktop);flex-direction:row;align-items:center;gap:var(--ptu-card-gap-desktop);padding:var(--ptu-card-padding-desktop)}
${I}.pdp-v2-two-up--media-right .pdp-v2-two-up__card{flex-direction:row-reverse}
${I} .pdp-v2-two-up__content{display:flex;flex:1 1 0;flex-direction:column;align-items:flex-start;gap:var(--ptu-content-gap-desktop);min-width:0}
${I} .pdp-v2-two-up__media{flex:0 0 var(--ptu-media-width-desktop);max-width:var(--ptu-media-width-desktop)}
${I} .pdp-v2-two-up__heading,${I} .pdp-v2-two-up__badge,${I} .pdp-v2-two-up__body,${I} .pdp-v2-two-up__cta,${I} .pdp-v2-two-up__highlights,${I} .pdp-v2-two-up__media{order:0}
${I} .pdp-v2-two-up__media{aspect-ratio:auto}
${I} .pdp-v2-two-up__image{height:var(--ptu-media-height-desktop)}
${I} .pdp-v2-two-up__badge{font-size:var(--ptu-badge-font-size-desktop)}
${I} .pdp-v2-two-up__heading{font-size:var(--ptu-heading-font-size-desktop)}
${I} .pdp-v2-two-up__body,${I} .pdp-v2-two-up__body p{font-size:var(--ptu-body-font-size-desktop)}
${I} .pdp-v2-two-up__cta{width:auto}
${I} .pdp-v2-two-up__cta-text{font-size:var(--ptu-cta-font-size-desktop)}
${I} .pdp-v2-two-up__highlights{flex-wrap:nowrap;justify-content:space-between;width:100%}
${I} .pdp-v2-two-up__highlight-text{font-size:var(--ptu-highlight-font-size-desktop);white-space:nowrap}
}`;
}
