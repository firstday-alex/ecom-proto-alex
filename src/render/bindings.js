// Resolve a section's settings: literal theme values vs metafield-bound content slots, then apply edits.
// Edits change slot VALUES only (settings may change; structure may not).
import { getMetafield } from '../content/metafields.js';
import { richTextToHtml, richTextToPlain, plainToRichText } from '../content/richtext.js';

const REF = /^\s*\{\{\s*(page|product)\.metafields\.([\w-]+)\.([\w-]+)\.value\.([\w-]+)(\.value)?\s*(\|\s*metafield_tag\s*)?\}\}\s*$/;

export function parseBinding(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(REF);
  return m ? { owner: m[1], namespace: m[2], key: m[3], field: m[4], filter: m[6] ? 'metafield_tag' : null } : null;
}

/** Load every metafield the section references. → Map "owner:ns.key" → result */
export async function loadSectionContent(section, template, opts = {}) {
  const out = new Map();
  for (const v of Object.values(section.settings || {})) {
    const b = parseBinding(v);
    if (!b) continue;
    const id = `${b.owner}:${b.namespace}.${b.key}`;
    if (out.has(id)) continue;
    if (!template.handle) { out.set(id, { ok: false, slots: {}, error: `no ${b.owner} handle registered for ${template.path}` }); continue; }
    out.set(id, await getMetafield({ ownerKind: b.owner, owner: template.handle, namespace: b.namespace, key: b.key, ...opts }));
  }
  return out;
}

/**
 * For one setting id, return a resolved value:
 * { setting, source: 'setting'|'metafield'|'edit', slot, status: 'live'|'edited'|'empty'|'unavailable', text, html, media, error }
 */
export function resolveSetting(section, settingId, content, edits = {}) {
  const raw = section.settings?.[settingId];
  const b = parseBinding(raw);
  const slotName = b ? b.field : settingId; // edit key: the metafield field, or the setting id for literals
  const base = { setting: settingId, slot: slotName, binding: b };
  if (Object.prototype.hasOwnProperty.call(edits, slotName)) {
    const e = edits[slotName];
    if (e && typeof e === 'object' && e.media) return { ...base, source: 'edit', status: 'edited', media: e.media };
    const text = String(e ?? '');
    if (b?.filter === 'metafield_tag' || settingId === 'body') {
      const rt = plainToRichText(text);
      return { ...base, source: 'edit', status: text.trim() ? 'edited' : 'empty', text, html: richTextToHtml(rt) };
    }
    return { ...base, source: 'edit', status: text.trim() ? 'edited' : 'empty', text };
  }
  if (!b) {
    if (raw === undefined || raw === null || raw === '') return { ...base, source: 'setting', status: 'empty', text: '' };
    // Literal richtext settings hold HTML; text settings hold plain text.
    return { ...base, source: 'setting', status: 'live', text: String(raw), html: /<\w/.test(String(raw)) ? String(raw) : undefined };
  }
  const res = content.get(`${b.owner}:${b.namespace}.${b.key}`);
  if (!res || !res.ok) return { ...base, source: 'metafield', status: 'unavailable', error: res?.error || 'metafield not loaded' };
  const slot = res.slots[b.field];
  if (!slot) return { ...base, source: 'metafield', status: 'unavailable', error: `field "${b.field}" not in metaobject` };
  if (slot.media) return { ...base, source: 'metafield', status: 'live', media: slot.media };
  if (slot.value === null || slot.value === '') return { ...base, source: 'metafield', status: 'empty', text: '' };
  if (slot.type === 'rich_text_field') {
    return { ...base, source: 'metafield', status: 'live', text: richTextToPlain(slot.value), html: richTextToHtml(slot.value), rich: slot.value };
  }
  return { ...base, source: 'metafield', status: 'live', text: String(slot.value) };
}
