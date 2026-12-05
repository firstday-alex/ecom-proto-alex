// Scope a section's custom_css rules to its wrapper, as Shopify does for theme-editor custom CSS.
export function scopeCss(rules, scope) {
  const css = (Array.isArray(rules) ? rules : [rules]).join('\n');
  let out = '', i = 0;
  const readBlock = (start) => { let depth = 0, j = start; for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) return j; } return j; };
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open === -1) break;
    const head = css.slice(i, open).trim();
    const close = readBlock(open);
    const inner = css.slice(open + 1, close);
    if (head.startsWith('@media') || head.startsWith('@supports')) out += `${head}{${scopeCss(inner, scope)}}\n`;
    else if (head.startsWith('@')) out += `${head}{${inner}}\n`;
    else out += `${head.split(',').map((s) => `${scope} ${s.trim()}`).join(', ')}{${inner}}\n`;
    i = close + 1;
  }
  return out;
}
