export function printInventory(tpl, sections, findings = []) {
  console.log(`\n${tpl.path}  [${tpl.status}]`);
  if (tpl.source_url) console.log(`  source: ${tpl.source_url}${tpl.handle ? `  (content owner: ${tpl.kind} "${tpl.handle}")` : ''}`);
  if (tpl.byte_size) console.log(`  size: ${tpl.byte_size.toLocaleString()} bytes, harvested ${tpl.harvested_at}`);
  else console.log(`  seeded ${tpl.seeded_at} from seed/firstday-recipes.md (raw JSON not fetched yet — settings/custom_css come from the one-time raw harvest)`);
  const enabled = sections.filter((s) => !s.disabled).length;
  console.log(`  ${sections.length} sections, ${enabled} enabled\n`);
  for (const s of sections) {
    const n = String(Number.isInteger(s.order_idx) ? s.order_idx : s.order_idx.toFixed(1)).padStart(4);
    const flag = s.disabled ? ' [DISABLED]' : '';
    const name = s.name ? `"${s.name}" ` : '';
    const slots = s.slot_refs?.length ? `  slots: ${[...new Set(s.slot_refs.map((r) => `${r.owner}.${r.namespace}.${r.key}`))].join(', ')}` : '';
    const css = s.custom_css?.length ? `  +custom_css(${s.custom_css.length})` : '';
    console.log(`${n}. ${name}${s.instance_id} (${s.type ?? 'type unknown'})${flag}${css}${slots}`);
    if (s.summary) console.log(`        ${s.summary.length > 140 ? s.summary.slice(0, 137) + '…' : s.summary}`);
  }
  if (findings.length) {
    console.log(`\n  Recipes vs live template (${findings.length} finding${findings.length > 1 ? 's' : ''}):`);
    for (const f of findings) console.log(`   - ${f.message}`);
  }
}
