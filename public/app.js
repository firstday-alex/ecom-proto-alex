// Page Prototyper UI. State lives in the browser (localStorage) so a server restart never loses work.
const $ = (s) => document.querySelector(s);
const LS_DRAFT = 'mp.draft.v2', LS_VARIANTS = 'mp.variants.v2';
let W = 1440, comp = readLS(LS_DRAFT) || { title: 'Untitled prototype', items: [] };
let secCache = {}, serverFlags = [], measured = {}, pick = null, scrollY = 0, applyTimer = null, renderSeq = 0;

function readLS(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function saveDraft() { localStorage.setItem(LS_DRAFT, JSON.stringify(comp)); }
async function j(url, opts) { const r = await fetch(url, opts); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`); return d; }
const post = (url, body) => j(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const short = (t) => t.replace(/^templates\//, '').replace(/\.json$/, '');
const human = (id) => id.replace(/_[A-Za-z0-9]{6}$/, '').replace(/[_-]+/g, ' ').replace(/^\d+[a-f0-9]+$/i, 'app section');
function msg(el, text, kind) { el.textContent = text; el.className = 'msg ' + (kind || ''); }

async function init() {
  const st = await j('/api/status');
  $('#status').textContent = st.shopifyConfigured ? 'Shopify Admin: connected (read-only)' : 'Live pages only (Shopify Admin not configured)';
  await refreshTemplates();
  $('#startBtn').onclick = () => startFromTemplate($('#tpl').value);
  $('#refreshLive').onclick = refreshLive;
  $('#addForm').onsubmit = addSource;
  $('#addTpl').onchange = fillAddSec;
  $('#addSecBtn').onclick = addSection;
  $('#title').value = comp.title || 'Untitled prototype';
  $('#title').oninput = () => { comp.title = $('#title').value; saveDraft(); };
  $('#editMode').onchange = () => frameMsg({ type: 'editing', on: $('#editMode').checked });
  document.querySelectorAll('.seg button').forEach((b) => b.onclick = () => {
    document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    W = Number(b.dataset.w); fit(); renderFlags();
  });
  $('#saveBtn').onclick = saveVariant; $('#variants').onchange = loadVariant; $('#delVariant').onclick = deleteVariant;
  $('#exportBtn').onclick = () => exportHtml(false); $('#openTab').onclick = () => exportHtml(true);
  $('#exportJson').onclick = exportJson; $('#importJson').onchange = importJson;
  $('#clearAll').onclick = () => { if (confirm('Remove all sections and edits from this page?')) { comp.items = []; closeEditor(); update(); } };
  $('#edText').oninput = onType; $('#edApply').onclick = applyEdit; $('#edRevert').onclick = revertEdit;
  $('#edImg').onkeydown = (e) => { if (e.key === 'Enter') applyEdit(); };
  window.addEventListener('message', onFrameMessage);
  window.addEventListener('resize', fit);
  new ResizeObserver(fit).observe($('#frameWrap'));
  fillVariants(); fit();
  if (comp.items.length) { $('#tpl').value = comp.items[0].template_path; await Promise.all([...new Set(comp.items.map((i) => i.template_path))].map(sections)); update(); }
  else renderList();
  fillAddSec();
}

async function refreshTemplates(select) {
  const tpls = await j('/api/templates');
  const opts = tpls.map((t) => `<option value="${esc(t.path)}">${esc(short(t.path))}${t.source_url ? '' : ' (no live URL)'}</option>`).join('');
  $('#tpl').innerHTML = opts; $('#addTpl').innerHTML = opts;
  const pref = select || (tpls.find((t) => t.path.includes('uniified')) || tpls[0])?.path;
  if (pref) { $('#tpl').value = pref; $('#addTpl').value = pref; }
}

async function sections(t, force) {
  if (secCache[t] && !force) return secCache[t];
  let r = await j('/api/live/sections?t=' + encodeURIComponent(t));
  if (!r.loaded || force) r = await post('/api/live/load', { template_path: t, force: Boolean(force) });
  secCache[t] = r; return r;
}
const secMeta = (t, id) => secCache[t]?.sections.find((s) => s.instance_id === id) || {};
const label = (t, id) => { const m = secMeta(t, id); return m.name || human(id); };

async function startFromTemplate(t) {
  if (comp.items.some((i) => i.edits?.length) && !confirm('Replace the current page (and its edits) with this template? Save it as a variant first if you want to keep it.')) return;
  msg($('#tplMsg'), 'Reading the published page (read-only)…');
  try {
    const r = await sections(t);
    comp.items = r.sections.filter((s) => s.live).map((s) => ({ template_path: t, instance_id: s.instance_id, edits: [] }));
    if (!comp.title || comp.title === 'Untitled prototype') { comp.title = short(t) + ' prototype'; $('#title').value = comp.title; }
    msg($('#tplMsg'), `${comp.items.length} live sections, read ${r.fetched_at.slice(0, 16).replace('T', ' ')} UTC from ${r.url}`, 'ok');
    closeEditor(); $('#addTpl').value = t; fillAddSec(); update();
  } catch (e) { msg($('#tplMsg'), 'Could not read the page: ' + e.message, 'err'); }
}

async function refreshLive() {
  const t = $('#tpl').value;
  msg($('#tplMsg'), 'Re-reading the published page…');
  try { const r = await sections(t, true); msg($('#tplMsg'), `Refreshed: ${r.sections.filter((s) => s.live).length} live sections. Edits whose live copy changed will be flagged, not re-targeted.`, 'ok'); update(); }
  catch (e) { msg($('#tplMsg'), 'Refresh failed: ' + e.message, 'err'); }
}

async function addSource(ev) {
  ev.preventDefault();
  const url = $('#addUrl').value.trim();
  msg($('#tplMsg'), 'Reading that page once (read-only)…');
  try {
    const r = await post('/api/live/add', { source: url });
    secCache[r.templatePath] = null;
    await refreshTemplates(r.templatePath); await sections(r.templatePath);
    msg($('#tplMsg'), `Added ${short(r.templatePath)}: ${r.sections.filter((s) => s.live).length} live sections.${r.note ? ' ' + r.note : ''}\nClick "Start page from this template", or add its sections to your current page below.`, 'ok');
    $('#addUrl').value = ''; fillAddSec();
  } catch (e) { msg($('#tplMsg'), 'Could not add: ' + e.message, 'err'); }
}

async function fillAddSec() {
  const t = $('#addTpl').value; if (!t) return;
  $('#addSec').innerHTML = '<option>Loading…</option>';
  try {
    const r = await sections(t);
    const on = new Set(comp.items.filter((i) => i.template_path === t).map((i) => i.instance_id));
    $('#addSec').innerHTML = r.sections.map((s) => `<option value="${esc(s.instance_id)}" ${s.live ? '' : 'disabled'}>${esc(s.name || human(s.instance_id))}${s.live ? '' : ' — not on live page'}${on.has(s.instance_id) ? ' (on page)' : ''}</option>`).join('');
    const firstOff = r.sections.find((s) => s.live && !on.has(s.instance_id)); if (firstOff) $('#addSec').value = firstOff.instance_id;
  } catch (e) { $('#addSec').innerHTML = `<option>${esc(e.message)}</option>`; }
}

function addSection() {
  const t = $('#addTpl').value, id = $('#addSec').value; if (!t || !id) return;
  comp.items.push({ template_path: t, instance_id: id, edits: [] }); update(); fillAddSec();
  setTimeout(() => frameMsg({ type: 'scroll', n: comp.items.length - 1 }), 900);
}

function renderList(results = []) {
  $('#count').textContent = comp.items.length ? `(${comp.items.length})` : '';
  $('#compEmpty').hidden = comp.items.length > 0;
  const base = comp.items[0]?.template_path;
  $('#comp').innerHTML = comp.items.map((it, n) => {
    const m = secMeta(it.template_path, it.instance_id), r = results[n];
    const edits = it.edits?.length ? `<span class="pill">${it.edits.length} edit${it.edits.length > 1 ? 's' : ''}</span>` : '';
    const cross = it.template_path !== base ? `<span class="pill x">from ${esc(short(it.template_path))}</span>` : '';
    return `<li data-n="${n}" class="${r && !r.ok ? 'bad' : ''}" title="${esc(m.summary || '')}">
      <div class="nm"><b>${n + 1}. ${esc(label(it.template_path, it.instance_id))}${edits}${cross}</b><i>${esc(m.type || r?.type || '')} · ${esc(it.instance_id)}</i></div>
      <div class="ctl"><button data-a="up" title="Move up">↑</button><button data-a="down" title="Move down">↓</button><button data-a="dup" title="Repeat this section">⧉</button><button data-a="del" title="Omit from page">✕</button></div></li>`;
  }).join('');
  $('#comp').querySelectorAll('li').forEach((li) => li.onclick = (e) => {
    const n = Number(li.dataset.n), a = e.target.dataset.a;
    if (!a) return frameMsg({ type: 'scroll', n });
    if (a === 'up' && n > 0) [comp.items[n - 1], comp.items[n]] = [comp.items[n], comp.items[n - 1]];
    if (a === 'down' && n < comp.items.length - 1) [comp.items[n + 1], comp.items[n]] = [comp.items[n], comp.items[n + 1]];
    if (a === 'dup') comp.items.splice(n + 1, 0, { ...comp.items[n], edits: [] });
    if (a === 'del') comp.items.splice(n, 1);
    closeEditor(); update(); fillAddSec();
  });
}

async function update() {
  saveDraft(); renderList(); renderEdits();
  const seq = ++renderSeq;
  if (!comp.items.length) { $('#frame').srcdoc = '<p style="font:14px system-ui;color:#5b6573;padding:24px">Start from a template to build a page.</p>'; serverFlags = []; renderFlags(); return; }
  try {
    const r = await post('/api/compose', comp);
    if (seq !== renderSeq) return;
    try { scrollY = $('#frame').contentWindow.scrollY || scrollY; } catch {}
    serverFlags = r.flags; measured = {};
    $('#frame').srcdoc = r.html;
    renderList(r.sections); renderFlags();
  } catch (e) { $('#status').textContent = 'Render failed: ' + e.message; }
}

function frameMsg(m) { $('#frame').contentWindow?.postMessage({ mp: true, ...m }, '*'); }

function onFrameMessage(e) {
  const m = e.data || {}; if (!m.mp || e.source !== $('#frame').contentWindow) return;
  if (m.type === 'ready') { try { $('#frame').contentWindow.scrollTo(0, scrollY); } catch {} frameMsg({ type: 'editing', on: $('#editMode').checked }); }
  if (m.type === 'pick') openEditor(m);
  if (m.type === 'measure') { measured[m.width] = m.flags; renderFlags(); }
}

function openEditor(m) {
  const item = comp.items[m.n]; if (!item) return;
  const ex = (item.edits || []).find((e) => e.kind === m.kind && e.k === m.k);
  pick = { n: m.n, k: m.k, kind: m.kind, original: ex ? ex.original : (m.kind === 'img' ? m.src : m.text) };
  $('#edEmpty').hidden = true; $('#edBox').hidden = false;
  $('#edWhere').textContent = `${m.n + 1}. ${label(item.template_path, item.instance_id)} · ${m.kind === 'img' ? 'image' : 'text'} #${m.k}`;
  const isImg = m.kind === 'img';
  $('#edTextWrap').hidden = isImg; $('#edImgWrap').hidden = !isImg;
  $('#edOrig').textContent = isImg ? pick.original : pick.original;
  if (isImg) { $('#edImg').value = ex ? ex.src : ''; $('#edImgInfo').textContent = m.w ? `Live image is ${m.w}×${m.h}px — use the same aspect ratio; the box will not resize.` : ''; $('#edImg').focus(); }
  else { $('#edText').value = ex ? ex.text : m.text; $('#edText').focus(); $('#edText').select(); }
}
function closeEditor() { pick = null; $('#edBox').hidden = true; $('#edEmpty').hidden = false; }

function onType() {
  if (!pick || pick.kind !== 'text') return;
  frameMsg({ type: 'set', n: pick.n, k: pick.k, text: $('#edText').value, original: pick.original });
  clearTimeout(applyTimer); applyTimer = setTimeout(applyEdit, 1200);
}

function applyEdit() {
  clearTimeout(applyTimer);
  if (!pick) return;
  const item = comp.items[pick.n]; item.edits = (item.edits || []).filter((e) => !(e.kind === pick.kind && e.k === pick.k));
  if (pick.kind === 'img') { const src = $('#edImg').value.trim(); if (src) item.edits.push({ kind: 'img', k: pick.k, original: pick.original, src }); }
  else { const text = $('#edText').value; if (text.replace(/\s+/g, ' ').trim() !== pick.original.replace(/\s+/g, ' ').trim()) item.edits.push({ kind: 'text', k: pick.k, original: pick.original, text }); }
  update();
}
function revertEdit() {
  if (!pick) return;
  const item = comp.items[pick.n]; item.edits = (item.edits || []).filter((e) => !(e.kind === pick.kind && e.k === pick.k));
  closeEditor(); update();
}

function renderFlags() {
  const live = (measured[W] || []);
  const all = [...serverFlags, ...live];
  $('#flagCount').textContent = all.length ? `(${all.length})` : '';
  $('#flags').innerHTML = all.length ? all.map((f) => `<li class="${f.level}" data-n="${f.n ?? ''}"><b>${esc(f.level)}</b>${esc(f.message)}</li>`).join('')
    : `<li class="none">No flags${comp.items.some((i) => i.edits?.length) ? ` at ${W}px` : ''}.</li>`;
  $('#flags').querySelectorAll('li[data-n]').forEach((li) => li.onclick = () => li.dataset.n !== '' && frameMsg({ type: 'scroll', n: Number(li.dataset.n) }));
}

function renderEdits() {
  const rows = comp.items.flatMap((it, n) => (it.edits || []).map((e) => ({ n, e, it })));
  $('#editCount').textContent = rows.length ? `(${rows.length})` : '';
  $('#edits').innerHTML = rows.length ? rows.map(({ n, e, it }) => `<li data-n="${n}" data-k="${e.k}" data-kind="${e.kind}"><b>${n + 1}. ${esc(label(it.template_path, it.instance_id))}</b><br>${e.kind === 'img' ? `image #${e.k} → ${esc(e.src)}` : `<s>${esc(e.original.slice(0, 80))}</s><br>${esc(e.text.slice(0, 120))}`}</li>`).join('')
    : '<li class="none">No edits yet — everything shows live copy.</li>';
  $('#edits').querySelectorAll('li[data-n]').forEach((li) => li.onclick = () => {
    const n = Number(li.dataset.n), k = Number(li.dataset.k), kind = li.dataset.kind;
    const e = comp.items[n].edits.find((x) => x.k === k && x.kind === kind);
    frameMsg({ type: 'scroll', n });
    openEditor({ n, k, kind, text: e.original, src: e.original });
  });
}

// ---- variants (browser-local), export ----
function variants() { return readLS(LS_VARIANTS) || {}; }
function fillVariants() {
  const v = variants();
  $('#variants').innerHTML = '<option value="">Saved variants…</option>' + Object.keys(v).sort().map((k) => `<option>${esc(k)}</option>`).join('');
}
function saveVariant() {
  const name = (comp.title || '').trim() || prompt('Name this variant:'); if (!name) return;
  const v = variants();
  if (v[name] && !confirm(`Overwrite saved variant "${name}"?`)) return;
  v[name] = JSON.parse(JSON.stringify({ ...comp, title: name, savedAt: new Date().toISOString() }));
  localStorage.setItem(LS_VARIANTS, JSON.stringify(v)); fillVariants(); $('#variants').value = name;
  $('#status').textContent = `Saved "${name}" in this browser. Use ⋯ → Download prototype file to share it.`;
}
async function loadVariant() {
  const name = $('#variants').value; if (!name) return;
  const v = variants()[name]; if (!v) return;
  comp = JSON.parse(JSON.stringify(v)); $('#title').value = comp.title;
  await Promise.all([...new Set(comp.items.map((i) => i.template_path))].map((t) => sections(t).catch(() => null)));
  closeEditor(); update(); fillAddSec();
}
function deleteVariant() {
  const name = $('#variants').value; if (!name || !confirm(`Delete saved variant "${name}"?`)) return;
  const v = variants(); delete v[name]; localStorage.setItem(LS_VARIANTS, JSON.stringify(v)); fillVariants();
}
async function exportHtml(openTab) {
  if (!comp.items.length) return;
  const r = await fetch('/api/compose?mode=export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(comp) });
  if (!r.ok) { alert('Export failed: ' + ((await r.json().catch(() => ({}))).error || r.status)); return; }
  const url = URL.createObjectURL(new Blob([await r.text()], { type: 'text/html' }));
  if (openTab) window.open(url, '_blank');
  else { const a = document.createElement('a'); a.href = url; a.download = (comp.title || 'prototype').replace(/[^\w-]+/g, '-') + '.html'; a.click(); }
}
function exportJson() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'module-preview/prototype@1', ...comp }, null, 2)], { type: 'application/json' }));
  a.download = (comp.title || 'prototype').replace(/[^\w-]+/g, '-') + '.json'; a.click();
}
async function importJson(ev) {
  const f = ev.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.items)) throw new Error('not a prototype file');
    comp = { title: d.title || f.name, items: d.items.map((i) => ({ template_path: i.template_path, instance_id: i.instance_id, edits: i.edits || [] })) };
    $('#title').value = comp.title;
    for (const t of new Set(comp.items.map((i) => i.template_path))) await sections(t).catch(() => null);
    closeEditor(); update(); fillAddSec();
  } catch (e) { alert('Could not open that file: ' + e.message); }
  ev.target.value = '';
}

// Fit the 1440/430px viewport into the stage (visual scale only; the page still lays out at W px).
function fit() {
  const wrap = $('#frameWrap'), box = $('#frameBox'), f = $('#frame');
  const aw = wrap.clientWidth - 24, ah = wrap.clientHeight - 24;
  const s = Math.min(1, aw / W);
  f.style.width = W + 'px'; f.style.height = Math.max(400, ah / s) + 'px';
  f.style.transform = `scale(${s})`; f.style.transformOrigin = 'top left';
  box.style.width = W * s + 'px'; box.style.height = ah + 'px';
}

init().catch((e) => { $('#status').textContent = 'Error: ' + e.message; });
