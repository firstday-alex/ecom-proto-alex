// Brand fonts: sofia-pro (Adobe Typekit kit wbf2ldc, read from the live page 2026-12-05) and gelica.
// Typekit is domain-restricted, so previews try the kit first and fall back to disclosed substitutes [S].
export const TYPEKIT_KIT = 'wbf2ldc';

export const fontHead = () => `
<link rel="stylesheet" href="https://use.typekit.net/${TYPEKIT_KIT}.css">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,300..900;1,300..900&family=Lora:ital,wght@0,400..700;1,400..700&display=swap">`;

export const FONT_DISCLOSURE = 'Fonts: sofia-pro is requested from the site\'s Typekit kit (wbf2ldc); Typekit is domain-restricted, so it usually falls back to Figtree [S]. gelica falls back to Lora [S].';

/** Insert the disclosed fallback after the brand family, keeping the theme's own value first. */
export function withFallback(family) {
  const v = String(family || '');
  if (/sofia-pro/i.test(v) && !/figtree/i.test(v)) return v.replace(/(['"]?sofia-pro['"]?)/i, "$1, 'Figtree'");
  if (/gelica/i.test(v) && !/lora/i.test(v)) return v.replace(/(['"]?gelica['"]?)/i, "$1, 'Lora'");
  return v;
}
