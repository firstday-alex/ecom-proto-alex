// Section types that have a renderer. A type without one cannot be previewed — there is no generic
// fallback layout, because a fallback would be an invented module.
import * as pdpV2TwoUp from './sections/pdp-v2-two-up.js';

const RENDERERS = new Map([[pdpV2TwoUp.type, pdpV2TwoUp]]);
export const getRenderer = (type) => RENDERERS.get(type) || null;
export const renderableTypes = () => [...RENDERERS.keys()];

/** Facts about each renderer that every manifest using it must disclose. */
export const STATIC_NOTES = {
  'pdp-v2-two-up': [
    'Structure and CSS ported from snippets/pdp-v2-two-up-content.liquid (live theme, read 2026-12-05); desktop breakpoint 992px.',
    'ptu-media.js (reveals the video once it can play) is approximated; the live theme also lazy-loads the video (preload="none") and skips it under reduced motion, as here.',
    'Video sources are listed in the theme\'s order (SD 480p, HD 720p, HLS); browsers play the first mp4 they support, same as live.',
    'Jump-nav anchor (fd-jump-anchor) and aio-audience wrapper render nothing visible and are not reproduced.',
  ],
};
