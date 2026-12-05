// Seed the knowledge store from seed/firstday-recipes.md (the skill's harvested knowledge).
// Nothing here is invented: every row points back at a line of that file.
import fs from 'node:fs';
import { config } from '../config.js';
import { getDb, now, tx } from '../db/index.js';


/** All [T]/[L]/[S] tags in a paragraph, incl. combined forms like [T+metafield] or [T][L]. */
export function sourceTags(text) {
  const tags = new Set();
  for (const m of text.matchAll(/\[([^\]]{1,30})\]/g)) {
    for (const part of m[1].split(/[+,\s]+/)) if (/^[TLS]$/.test(part)) tags.add(part);
  }
  return [...tags].join(',') || 'T';
}

/** Split markdown into { heading, level, body } chunks. */
export function splitSections(md) {
  const out = [];
  let cur = { heading: '', level: 0, lines: [] };
  for (const line of md.split('\n')) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) { out.push(cur); cur = { heading: m[2].trim(), level: m[1].length, lines: [] }; }
    else cur.lines.push(line);
  }
  out.push(cur);
  return out.map((s) => ({ heading: s.heading, level: s.level, body: s.lines.join('\n').trim() }));
}

/** Parse a numbered inventory list into section rows. */
export function parseInventory(body) {
  const rows = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^(\d+)\.\s+(.*)$/);
    if (!m) continue;
    const order = Number(m[1]);
    const rest = m[2];
    const dash = rest.indexOf(' — ');
    const head = dash === -1 ? rest : rest.slice(0, dash);
    const summary = dash === -1 ? '' : rest.slice(dash + 3).trim();
    // Heads look like: `id` (type)   |   `id`   |   `id1` + `id2` (type?)
    const ids = [...head.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    const typeM = head.match(/\(([^)]+)\)/);
    let type = typeM ? typeM[1].replace(/,.*$/, '').trim() : null;
    if (type && /second instance/.test(typeM[1])) type = typeM[1].split(',')[0].trim();
    ids.forEach((id, i) => {
      rows.push({
        order: order + i / 10,            // 17 / 17.1 for the "id1 + id2" line
        instance_id: id,
        type,
        summary,
        disabled: /\bdisabled\b/i.test(summary) && /disabled on/i.test(summary),
        partial_id: /\.\.\.|…/.test(id),   // recipes truncated some ids (e.g. `cbd9ad2b-...`)
      });
    });
  }
  return rows;
}

export function parseRecipes(md) {
  const secs = splitSections(md);
  const find = (re) => secs.find((s) => re.test(s.heading));
  const result = { templates: [], sections: [], recipeValues: [], assets: [], corrections: [], renderOrders: [] };

  const BTS = 'templates/page.lp-BTS-master.json';
  const UNI = 'templates/product.uniified-default-v2.json';

  // --- Template registry ---
  const reg = find(/^Template registry/);
  for (const line of (reg?.body || '').split('\n')) {
    const m = line.match(/`(templates\/[^`]+)`\s+—\s+(\w+)(.*)$/);
    if (!m) continue;
    const kind = m[1].includes('/product.') ? 'product' : 'page';
    const suffix = m[1].match(/templates\/\w+\.(.+)\.json/)?.[1] ?? null;
    const src = (m[3].match(/Source page:\s*(\S+?)\.?\s*$/) || [])[1] || null;
    const date = (m[3].match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    result.templates.push({ path: m[1], kind, suffix, status: m[2], source_url: src, notes: m[3].trim(), harvest_date: date });
  }
  // Content owners for product templates: the recipes name the kids-enrichment product.
  for (const t of result.templates) {
    if (t.path === BTS) { t.handle = 'tdk-behind-the-science-lp'; t.source_url ||= '/pages/tdk-behind-the-science-lp'; t.harvest_date ||= '2026-08-27'; }
    if (t.path === UNI) { t.handle = 'kids-enrichment-vitamin'; t.source_url ||= '/products/kids-enrichment-vitamin?view=uniified-default-v2'; }
  }

  // --- Inventories ---
  const btsInv = find(/^BTS LP section inventory/);
  const uniInv = find(/^uniified-default-v2 product template inventory/);
  for (const [tpl, sec] of [[BTS, btsInv], [UNI, uniInv]]) {
    if (!sec) continue;
    for (const r of parseInventory(sec.body)) result.sections.push({ template_path: tpl, ...r });
    // Disabled-section note
    const dis = sec.body.match(/^Disabled[^:]*:\s*(.*)$/m);
    if (dis) result.recipeValues.push({ template_path: tpl, instance_id: '*', key: 'disabled_sections_note', value: dis[1].trim(), source: 'T' });
    // Template-wide preface paragraph (e.g. uniified purple family)
    const pre = sec.body.split(/\n\s*\n/)[0];
    if (pre && !/^\d+\./.test(pre) && !/^Enabled/.test(pre)) result.recipeValues.push({ template_path: tpl, instance_id: '*', key: 'template_notes', value: pre.trim(), source: 'T' });
  }

  // --- Recipes: hero recipe subsections, quick facts, fonts, palette, global text ---
  const hero = find(/^Hero recipe/);
  if (hero) {
    const id = hero.heading.match(/instance `([^`]+)`/)?.[1];
    for (const para of hero.body.split(/\n\s*\n/)) {
      const m = para.match(/^(?:\*\*)?([A-Z][^\[\]*:(]{2,40}?)(?:\s*\([^)]*\))?(?:\*\*)?\s*(?:\[[^\]]+\])?\s*:\s*/);
      if (!m) continue;
      const tag = sourceTags(para);
      result.recipeValues.push({ template_path: BTS, instance_id: id, key: m[1].trim().toLowerCase().replace(/\s+/g, '_'), value: para.trim(), source: tag });
    }
  }
  for (const [re, key] of [[/^Fonts$/, 'fonts'], [/^Palette$/, 'palette'], [/^Global text$/, 'global_text'], [/^Other module quick facts/, 'module_quick_facts']]) {
    const s = find(re);
    if (s) result.recipeValues.push({ template_path: BTS, instance_id: '*', key, value: s.body, source: 'T' });
  }

  // --- Standing corrections ---
  const corr = find(/^Standing corrections/);
  for (const line of (corr?.body || '').split('\n')) {
    const m = line.match(/^-\s+(.*)$/);
    if (m) result.corrections.push({ scope: BTS, text: m[1].trim() });
  }

  // --- Assets ---
  const assetLine = btsInv?.body.match(/Verified asset URLs \(([^)]+)\):\s*(.*)$/m);
  if (assetLine) {
    const base = 'https://' + assetLine[1].replace(/^https?:\/\//, '');
    for (const part of assetLine[2].split(/,\s*/)) {
      const files = part.match(/^([^\s(]+)(?:\s*\/\s*([^\s(]+))?\s*(?:\(([^)]*)\))?/);
      if (!files) continue;
      for (const f of [files[1], files[2]].filter(Boolean)) {
        // "gummy-orange.png / gummy-orange-2.png?v=..." share a version param
        const v = (part.match(/\?v=\d+/) || [''])[0];
        const fname = f.replace(/\.$/, '');
        const url = base + (fname.includes('?') ? fname : fname + v);
        const dim = files[3]?.match(/(\d+)²/);
        result.assets.push({ url, filename: fname.split('?')[0], width: dim ? +dim[1] : null, height: dim ? +dim[1] : null, mime: /\.png$/i.test(fname.split('?')[0]) ? 'image/png' : /\.webp$/i.test(fname.split('?')[0]) ? 'image/webp' : 'image/jpeg', note: files[3] || null });
      }
    }
  }
  const vid = uniInv?.body.match(/dosage video[^=]*=\s*(cdn\.shopify\.com\S+\.mp4)/);
  if (vid) result.assets.push({ url: 'https://' + vid[1], filename: vid[1].split('/').pop(), width: 1280, height: 720, mime: 'video/mp4', note: 'Dosage video (kids-enrichment) HD 720p — section_dosage.video' });

  // --- Render orders (verified live measurement) ---
  const dosage = result.sections.find((s) => s.instance_id === 'pdp_v2_two_up_zBFdcp');
  if (dosage) {
    const chains = [...dosage.summary.matchAll(/:\s*((?:\w+\s*→\s*)+\w+)/g)].map((m) => m[1]);
    const toOrder = (c) => c.split('→').map((x) => x.trim().toLowerCase());
    const mob = dosage.summary.match(/\[L,[^\]]*\]:\s*((?:\w+\s*→\s*)+\w+)/);
    const desk = dosage.summary.match(/Desktop keeps\s+((?:\w+\s*→\s*)+\w+)/);
    if (mob) result.renderOrders.push({ template_path: UNI, instance_id: dosage.instance_id, breakpoint: 'mobile', order: toOrder(mob[1]), source: 'L', note: 'live-mobile screenshot 2026-09-04; CTA full-width; card dissolves into section' });
    if (desk) result.renderOrders.push({ template_path: UNI, instance_id: dosage.instance_id, breakpoint: 'desktop', order: toOrder(desk[1]), source: 'L', note: 'media in right column' });
    void chains;
  }

  // Current copy recorded in recipes (kept as a dated reference, never used in place of a live read)
  const copy = uniInv?.body.match(/^Current section_dosage copy.*$/m);
  if (copy) result.recipeValues.push({ template_path: UNI, instance_id: 'pdp_v2_two_up_zBFdcp', key: 'recorded_copy_2026_08_27', value: copy[0], source: 'T' });

  return result;
}

export function seed({ file = config.seedRecipes, db = getDb() } = {}) {
  const parsed = parseRecipes(fs.readFileSync(file, 'utf8'));
  const ts = now();
  tx(db, () => {
    const insT = db.prepare(`INSERT INTO templates (path, kind, suffix, source_url, handle, status, seeded_at, notes)
      VALUES (?, ?, ?, ?, ?, 'seeded', ?, ?)
      ON CONFLICT(path) DO UPDATE SET kind=excluded.kind, suffix=excluded.suffix, source_url=excluded.source_url,
        handle=excluded.handle, seeded_at=excluded.seeded_at, notes=excluded.notes`);
    for (const t of parsed.templates) insT.run(t.path, t.kind, t.suffix, t.source_url, t.handle ?? null, ts, `recipes harvest ${t.harvest_date ?? ''}: ${t.notes}`.trim());

    // Seed rows never overwrite raw-harvested rows.
    const insS = db.prepare(`INSERT INTO sections (template_path, instance_id, type, order_idx, disabled, summary, source)
      VALUES (?, ?, ?, ?, ?, ?, 'seed')
      ON CONFLICT(template_path, instance_id) DO UPDATE SET summary=excluded.summary
      WHERE sections.source = 'seed'`);
    for (const s of parsed.sections) {
      const raw = db.prepare(`SELECT 1 FROM templates WHERE path=? AND status='raw_harvested'`).get(s.template_path);
      if (raw) continue;
      insS.run(s.template_path, s.instance_id, s.type, s.order, s.disabled ? 1 : 0, s.partial_id ? `[partial id in recipes — raw harvest needed] ${s.summary}` : s.summary);
    }
    const insR = db.prepare(`INSERT OR REPLACE INTO recipe_values (template_path, instance_id, key, value, source) VALUES (?, ?, ?, ?, ?)`);
    for (const r of parsed.recipeValues) insR.run(r.template_path, r.instance_id, r.key, r.value, r.source);
    const insA = db.prepare(`INSERT OR IGNORE INTO assets (url, filename, width, height, mime, note, source) VALUES (?, ?, ?, ?, ?, ?, 'seed')`);
    for (const a of parsed.assets) insA.run(a.url, a.filename, a.width, a.height, a.mime, a.note);
    const insC = db.prepare(`INSERT OR IGNORE INTO corrections (scope, text) VALUES (?, ?)`);
    for (const c of parsed.corrections) insC.run(c.scope, c.text);
    // Corrections the spec records that the recipes file states elsewhere
    insC.run('templates/product.uniified-default-v2.json', "pdp-v2-two-up (Dosage): mobile render order differs from desktop — heading → media → badge → body → CTA on mobile; CTA goes full-width and the card dissolves into the section band.");
    const insO = db.prepare(`INSERT OR REPLACE INTO render_orders (template_path, instance_id, breakpoint, order_json, source, note) VALUES (?, ?, ?, ?, ?, ?)`);
    for (const o of parsed.renderOrders) insO.run(o.template_path, o.instance_id, o.breakpoint, JSON.stringify(o.order), o.source, o.note);
  });
  return parsed;
}
