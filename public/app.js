const $ = (s) => document.querySelector(s);
let width = 1440, current = null;

async function j(url, opts) { const r = await fetch(url, opts); const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status); return d; }

async function init() {
  const st = await j('/api/status');
  $('#status').textContent = st.shopifyConfigured ? 'Shopify connected (read-only)' : 'No Shopify token — using cached harvests & content';
  const tpls = await j('/api/templates');
  await refreshTemplates();
  $('#tpl').onchange = () => loadTemplate();
  document.querySelectorAll('.seg button').forEach((b) => b.onclick = () => {
    document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    width = Number(b.dataset.w); $('#frame').style.width = width + 'px';
  });
  $('#harvestBtn').onclick = () => harvestCurrent(true);
  $('#addForm').onsubmit = addSource;
  const pref = tpls.find((t) => t.path.includes('uniified')) || tpls[0];
  $('#tpl').value = pref.path; await loadTemplate();
  const dosage = document.querySelector('[data-i="pdp_v2_two_up_zBFdcp"]'); if (dosage) dosage.click();
}

async function refreshTemplates(select) {
  const tpls = await j('/api/templates');
  $('#tpl').innerHTML = tpls.map((t) => `<option value="${t.path}">${t.path.replace('templates/', '')} — ${t.status === 'raw_harvested' ? 'live' : 'seeded'}</option>`).join('');
  if (select) $('#tpl').value = select;
}

function msg(text, kind) { const m = $('#harvestMsg'); m.textContent = text; m.className = 'msg ' + (kind || ''); }

async function harvestCurrent(force) {
  const path = $('#tpl').value;
  msg('Fetching the live template from Shopify (read-only)…');
  try {
    const r = await j('/api/harvest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: path.replace(/^templates\//, '').replace(/\.json$/, ''), force }) });
    msg(`${r.fetched ? 'Loaded' : 'Already loaded'}: ${r.sectionCount} sections${r.findings.length ? `, ${r.findings.length} change(s) vs the skill's notes` : ''}.`, 'ok');
    await refreshTemplates(path); await loadTemplate(true);
  } catch (e) { msg('Could not load from Shopify: ' + e.message, 'err'); }
}

async function addSource(ev) {
  ev.preventDefault();
  const url = $('#addUrl').value.trim();
  msg('Looking up the template for that URL and fetching it once (read-only)…');
  try {
    const r = await j('/api/harvest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: url }) });
    msg(`Added ${r.template.path.replace('templates/', '')}: ${r.sectionCount} sections.`, 'ok');
    $('#addUrl').value = '';
    await refreshTemplates(r.template.path); await loadTemplate(true);
  } catch (e) { msg('Could not add: ' + e.message, 'err'); }
}

async function loadTemplate(keepMsg) {
  if (keepMsg !== true) msg('');
  const path = $('#tpl').value;
  const inv = await j('/api/inventory?source=' + encodeURIComponent(path));
  const t = inv.template;
  $('#harvestBtn').textContent = t.status === 'raw_harvested' ? 'Re-load live from Shopify' : 'Load live from Shopify';
  $('#tplmeta').textContent = `${t.status === 'raw_harvested' ? 'live settings loaded' : 'seeded from skill notes (live settings not loaded yet)'}${t.byte_size ? ` · ${t.byte_size.toLocaleString()} B` : ''} · content owner: ${t.kind} "${t.handle ?? '?'}"` + (inv.findings.length ? ` · ${inv.findings.length} drift finding(s) vs recipes` : '');
  $('#sections').innerHTML = inv.sections.map((s) => {
    const cls = [s.renderable && !s.disabled ? 'ok' : 'no', s.disabled ? 'dis' : ''].join(' ');
    const tag = s.disabled ? '<span class="tag">disabled</span>' : s.renderable ? '<span class="tag r">renderer</span>' : '<span class="tag">no renderer yet</span>';
    const why = s.disabled ? 'Disabled in the theme: renders nothing on the live page.' : s.renderable ? '' : `No renderer for "${s.type}" yet. Each section type is ported from the theme's own code before it can be previewed, so nothing is approximated.`;
    return `<li class="${cls}" data-i="${s.instance_id}" title="${(s.summary || '').replace(/"/g, '&quot;')}">${s.name || s.instance_id}${tag}<div class="t">${s.type ?? 'type unknown'} · ${s.instance_id}</div>${why ? `<div class="why">${why}</div>` : ''}</li>`;
  }).join('');
  document.querySelectorAll('#sections li.ok').forEach((li) => li.onclick = () => select(path, li.dataset.i, li));
}

function select(path, id, li) {
  document.querySelectorAll('#sections li').forEach((x) => x.classList.toggle('sel', x === li));
  current = { t: path, i: id };
  const url = `/preview?t=${encodeURIComponent(path)}&i=${encodeURIComponent(id)}`;
  $('#frame').src = url; $('#open').href = url;
  $('#current').textContent = `${li.firstChild.textContent} — ${id}`;
}
init().catch((e) => { $('#status').textContent = 'Error: ' + e.message; });
