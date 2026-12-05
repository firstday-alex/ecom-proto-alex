// Distil a raw Shopify template JSON into its section inventory.

/** Shopify prepends an auto-generated /* ... *\/ banner to template JSON files. */
export function parseTemplateJson(content) {
  const stripped = String(content).replace(/^﻿?\s*\/\*[\s\S]*?\*\/\s*/, '');
  return JSON.parse(stripped);
}

const MF_REF = /\{\{\s*(page|product|shop|collection)\.metafields\.([\w-]+)\.([\w-]+)((?:\.value\.[\w-]+)*)(?:\.value)?[^}]*\}\}/g;

/** Find every metafield reference in a settings/blocks object. */
export function findSlotRefs(obj, pathPrefix = '') {
  const refs = [];
  const walk = (v, p) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(MF_REF)) {
        const field = (m[4] || '').split('.value.').filter(Boolean).pop() || null;
        refs.push({ setting: p, owner: m[1], namespace: m[2], key: m[3], field, raw: m[0] });
      }
    } else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) walk(val, p ? `${p}.${k}` : k);
    }
  };
  walk(obj, pathPrefix);
  return refs;
}

/** Sections in page order. Sections absent from `order` are listed after, flagged. */
export function extractInventory(tpl) {
  const sections = tpl.sections || {};
  const order = Array.isArray(tpl.order) ? tpl.order : [];
  const ids = [...order, ...Object.keys(sections).filter((id) => !order.includes(id))];
  return ids.filter((id) => sections[id]).map((id, i) => {
    const s = sections[id];
    const blocks = { blocks: s.blocks || {}, block_order: s.block_order || [] };
    const slotRefs = [...findSlotRefs(s.settings || {}, 'settings'), ...findSlotRefs(blocks.blocks, 'blocks')];
    return {
      instance_id: id,
      type: s.type,
      name: s.name || null,
      order_idx: i + 1,
      in_order: order.includes(id),
      disabled: Boolean(s.disabled),
      settings: s.settings || {},
      custom_css: s.custom_css || [],
      blocks,
      slot_refs: slotRefs,
    };
  });
}

/** Compare seeded inventory with raw inventory. Returns human-readable findings. */
export function diffInventories(seeded, raw) {
  const findings = [];
  const rawIds = new Set(raw.map((r) => r.instance_id));
  const matchSeed = (sid) => {
    if (rawIds.has(sid)) return sid;
    const prefix = sid.replace(/(\.\.\.|…)$/, '').replace(/-$/, '');
    if (prefix !== sid) {
      const hits = raw.filter((r) => r.instance_id.startsWith(prefix));
      if (hits.length === 1) return hits[0].instance_id;
    }
    return null;
  };
  const matched = new Set();
  for (const s of seeded) {
    const rid = matchSeed(s.instance_id);
    if (!rid) { findings.push({ kind: 'missing_in_live', instance_id: s.instance_id, message: `In recipes but not in the live template: ${s.instance_id} (${s.type ?? 'type unknown'})` }); continue; }
    matched.add(rid);
    const r = raw.find((x) => x.instance_id === rid);
    if (rid !== s.instance_id) findings.push({ kind: 'id_resolved', instance_id: rid, message: `Truncated recipe id ${s.instance_id} → ${rid}` });
    if (s.type && r.type !== s.type) findings.push({ kind: 'type_changed', instance_id: rid, message: `${rid}: type differs — recipes say ${s.type}, live says ${r.type}` });
    if (Boolean(s.disabled) !== r.disabled) findings.push({ kind: 'disabled_changed', instance_id: rid, message: `${rid}: ${r.disabled ? 'now DISABLED on the live template (recipes had it enabled)' : 'now ENABLED on the live template (recipes had it disabled)'}` });
  }
  for (const r of raw) {
    if (!matched.has(r.instance_id)) findings.push({ kind: 'new_in_live', instance_id: r.instance_id, message: `In the live template but not in recipes: ${r.instance_id} (${r.type})${r.disabled ? ' [disabled]' : ''}` });
  }
  // Order drift among sections both sides know
  const seededOrder = seeded.map((s) => matchSeed(s.instance_id)).filter(Boolean);
  const rawOrder = raw.filter((r) => matched.has(r.instance_id) && !r.disabled).map((r) => r.instance_id);
  const so = seededOrder.filter((id) => rawOrder.includes(id));
  if (so.join() !== rawOrder.join()) findings.push({ kind: 'order_changed', message: 'Section order differs between recipes and live template.' });
  return findings;
}
