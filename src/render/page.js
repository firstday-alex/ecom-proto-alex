// Compose one or more real section instances (possibly from several templates) into a preview document.
import { getDb } from '../db/index.js';
import { getTemplate, getSections, harvest } from '../harvest/harvest.js';
import { loadSectionContent } from './bindings.js';
import { getRenderer, STATIC_NOTES } from './registry.js';
import { scopeCss } from './scope-css.js';
import { fontHead, FONT_DISCLOSURE } from './fonts.js';
import { META_CSS, previewStrip, manifest, unavailable } from './chrome.js';
import { esc } from '../content/richtext.js';

/** Load a section with raw settings, doing the one-time raw harvest if only the seed exists. */
export async function loadSection(templatePath, instanceId, db = getDb()) {
  let tpl = getTemplate(templatePath, db);
  if (!tpl) throw new Error(`Template ${templatePath} is not registered.`);
  if (tpl.status !== 'raw_harvested') {
    try { await harvest(templatePath.replace(/^templates\//, '').replace(/\.json$/, ''), { db }); tpl = getTemplate(templatePath, db); }
    catch (e) { throw new Error(`Raw settings for ${templatePath} are not cached and the one-time harvest failed (${e.message}). Nothing is rendered from memory.`); }
  }
  const section = getSections(templatePath, db).find((s) => s.instance_id === instanceId);
  if (!section) throw new Error(`Section ${instanceId} does not exist in ${templatePath}.`);
  return { template: tpl, section };
}

/**
 * @param {{items: {template_path, instance_id, edits?}[], title?: string, omitted?: string[]}} spec
 * @returns {{html, results}} results carry resolved slots per section (used by flags/editor).
 */
export async function renderPreview(spec, { db = getDb(), metafieldOpts = {} } = {}) {
  const parts = [], styles = [], scripts = new Set(), results = [], manifestSections = [];
  const notes = new Set([FONT_DISCLOSURE, 'Base text letter-spacing 0.6px and body 16px/20.8px come from the recipes file\'s live measurement [L] (theme base CSS was not fetched).']);
  let n = 0;
  for (const item of spec.items) {
    n++;
    const scopeId = `${item.instance_id}-${n}`;
    try {
      const { template, section } = await loadSection(item.template_path, item.instance_id, db);
      if (section.disabled) notes.add(`${section.instance_id} is disabled in ${item.template_path} — it renders nothing on the live page; previewed here on request.`);
      const renderer = getRenderer(section.type);
      if (!renderer) throw new Error(`No renderer for section type "${section.type}" yet — reuse-or-omit: it is omitted rather than approximated.`);
      const content = await loadSectionContent(section, template, metafieldOpts);
      const out = renderer.render({ section, content, edits: item.edits || {}, scopeId });
      const wrapId = `shopify-section-${scopeId}`;
      parts.push(`<div id="${esc(wrapId)}" class="shopify-section">${out.html}</div>`);
      styles.push(out.css);
      if (section.custom_css?.length) { styles.push(`/* custom_css from template (applied after settings) */\n${scopeCss(section.custom_css, '#' + wrapId)}`); }
      if (out.js) scripts.add(out.js);
      (STATIC_NOTES[section.type] || []).forEach((x) => notes.add(x));
      out.notes.forEach((x) => notes.add(`${section.instance_id}: ${x}`));
      const slotNotes = Object.entries(out.slots).map(([k, s]) => slotNote(k, s));
      manifestSections.push({ ...section, template_path: item.template_path, slotNotes });
      results.push({ ok: true, template_path: item.template_path, instance_id: item.instance_id, type: section.type, name: section.name, slots: out.slots, settings: section.settings, content: Object.fromEntries([...content].map(([k, v]) => [k, { ok: v.ok, error: v.error, from: v.from, fetchedAt: v.fetchedAt }])) });
    } catch (e) {
      parts.push(`<div style="padding:24px 16px">${unavailable(`${item.instance_id} (${item.template_path})`, e.message)}</div>`);
      results.push({ ok: false, template_path: item.template_path, instance_id: item.instance_id, error: e.message });
      manifestSections.push({ instance_id: item.instance_id, type: '?', name: 'NOT RENDERED', template_path: item.template_path, slotNotes: [esc(e.message)] });
    }
  }
  const title = spec.title || results.map((r) => r.name || r.instance_id).join(' + ');
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PREVIEW — ${esc(title)}</title>${fontHead()}
<style>
html,body{margin:0;padding:0}
body{background:#ffffff;font-family:'sofia-pro','Figtree',sans-serif;font-size:16px;line-height:20.8px;letter-spacing:0.6px;color:#2c3d50;-webkit-font-smoothing:antialiased}
*,*::before,*::after{box-sizing:border-box}
${META_CSS}
${styles.join('\n')}
</style></head>
<body>
${previewStrip({ title, generatedAt })}
<main>${parts.join('\n')}</main>
${manifest({ sections: manifestSections, omitted: spec.omitted || [], additions: spec.additions || [], notes: [...notes] })}
<script>${[...scripts].join('\n')}</script>
</body></html>`;
  return { html, results };
}

function slotNote(k, s) {
  const src = s.source === 'metafield' && s.binding ? `${s.binding.owner}.metafields.${s.binding.namespace}.${s.binding.key}.${s.binding.field}`
    : s.source === 'edit' ? `edited (${s.binding ? `slot ${s.binding.key}.${s.binding.field}` : `setting ${s.setting}`})` : `setting <code>${esc(s.setting)}</code> (literal in template)`;
  const st = { live: 'live value', edited: 'EDITED', empty: 'empty', unavailable: `UNAVAILABLE — ${esc(s.error || '')}` }[s.status];
  return `${esc(k)} ← ${s.source === 'metafield' ? `<code>${esc(src)}</code>` : src} · ${st}`;
}
