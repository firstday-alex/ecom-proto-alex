// Shopify rich-text metafield JSON → HTML (what `metafield_tag` outputs for rich_text_field).
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export { esc };

export function richTextToHtml(json) {
  const root = typeof json === 'string' ? JSON.parse(json) : json;
  const node = (n) => {
    switch (n.type) {
      case 'root': return (n.children || []).map(node).join('');
      case 'paragraph': return `<p>${kids(n)}</p>`;
      case 'heading': return `<h${n.level || 2}>${kids(n)}</h${n.level || 2}>`;
      case 'list': return n.listType === 'ordered' ? `<ol>${kids(n)}</ol>` : `<ul>${kids(n)}</ul>`;
      case 'list-item': return `<li>${kids(n)}</li>`;
      case 'link': return `<a href="${esc(n.url)}"${n.target ? ` target="${esc(n.target)}"` : ''}${n.title ? ` title="${esc(n.title)}"` : ''}>${kids(n)}</a>`;
      case 'text': {
        let t = esc(n.value).replace(/\n/g, '<br>');
        if (n.italic) t = `<em>${t}</em>`;
        if (n.bold) t = `<strong>${t}</strong>`;
        return t;
      }
      default: return kids(n);
    }
  };
  const kids = (n) => (n.children || []).map(node).join('');
  return node(root);
}

/** Plain text (for flags: claim / compliance-mark checks, overflow estimates). */
export function richTextToPlain(json) {
  const root = typeof json === 'string' ? JSON.parse(json) : json;
  const out = [];
  const walk = (n) => { if (n.type === 'text') out.push(n.value); (n.children || []).forEach(walk); if (n.type === 'paragraph') out.push('\n'); };
  walk(root);
  return out.join('').trim();
}

/** Editor input: blank-line-separated paragraphs, **bold** → rich-text JSON (milestone 3 slot editor). */
export function plainToRichText(text) {
  const paras = String(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return {
    type: 'root',
    children: paras.map((p) => ({
      type: 'paragraph',
      children: p.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((seg) =>
        seg.startsWith('**') && seg.endsWith('**') ? { type: 'text', value: seg.slice(2, -2), bold: true } : { type: 'text', value: seg }),
    })),
  };
}
