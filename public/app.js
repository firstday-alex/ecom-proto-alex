// Page Prototyper UI. State lives in the browser (localStorage) so a server restart never loses work.
const $ = (s) => document.querySelector(s);
const LS_DRAFT = 'mp.draft.v2', LS_VARIANTS = 'mp.variants.v2';
let W = 1440, comp = readLS(LS_DRAFT) || { title: 'Untitled prototype', items: [] };
let analysis = [], selN = null, aiOn = false, lastProposals = null, cat = null, catTab = null, appTpls = [], secCache = {}, serverFlags = [], measured = {}, pick = null, scrollY = 0, applyTimer = null, renderSeq = 0;

function readLS(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function saveDraft() { localStorage.setItem(LS_DRAFT, JSON.stringify(comp)); }
async function j(url, opts) { const r = await fetch(url, opts); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`); return d; }
const post = (url, body) => j(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const short = (t) => { const [p, owner] = String(t).split('#'); const n = p.replace(/^templates\//, '').replace(/\.json$/, ''); return owner ? `${n} (on ${owner})` : n; };
const human = (id) => id.replace(/_[A-Za-z0-9]{6}$/, '').replace(/[_-]+/g, ' ').replace(/^\d+[a-f0-9]+$/i, 'app section');
function msg(el, text, kind) { el.textContent = text; el.className = 'msg ' + (kind || ''); }

async function init() {
  const st = await j('/api/status');
  $('#status').textContent = st.shopifyConfigured ? 'Shopify Admin: connected (read-only)' : 'Live pages only (Shopify Admin not configured)';
  await refreshTemplates();
  $('#refreshLive').onclick = refreshLive;
  $('#showAll').onclick = showAll;
  $('#catQ').oninput = renderCatalog;
  $('#catRefresh').onclick = () => loadCatalog(true);
  loadCatalog(false);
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
  document.querySelectorAll('#ptabs button').forEach((b) => b.onclick = () => showPane(b.dataset.p));
  $('#brief').value = comp.brief || '';
  $('#brief').oninput = () => { comp.brief = $('#brief').value; saveDraft(); };
  $('#rwBtn').onclick = () => runRewrite(null);
  $('#modRewrite').onclick = () => { showPane('brief'); runRewrite([selN]); };
  $('#copyPrompt').onclick = copyPrompt; $('#checkAnswer').onclick = checkAnswer;
  $('#modPurpose').oninput = () => { if (comp.items[selN]) { comp.items[selN].purpose = $('#modPurpose').value; saveDraft(); } };
  j('/api/ai/status').then((a) => { aiOn = a.configured; $('#rwBtn').hidden = !aiOn; $('#aiNote').textContent = aiOn ? `Uses ${a.model}; roughly $0.10–0.50 per full-page rewrite, billed to the API key on the server.` : 'Claude API key not set on the server (ANTHROPIC_API_KEY), so use a Claude chat below. Same rules and checks.'; if (!aiOn) $('#manualBox').open = true; }).catch(() => {});
  $('#edText').oninput = onType; $('#edApply').onclick = applyEdit; $('#edRevert').onclick = revertEdit;
  $('#edImg').onkeydown = (e) => { if (e.key === 'Enter') applyEdit(); };
  $('#edPick').onclick = () => { if (pick?.kind === 'img') openPicker({ n: pick.n, k: pick.k, original: pick.original, current: $('#edImg').value || pick.original, alt: '', w: pick.w, h: pick.h }); };
  $('#pkClose').onclick = closePicker; $('#picker').onclick = (e) => { if (e.target.id === 'picker') closePicker(); };
  document.querySelectorAll('#pkTabs button').forEach((b) => b.onclick = () => { pkTab = b.dataset.t; renderPicker(); });
  $('#pkQ').oninput = renderPicker;
  $('#pkRefresh').onclick = () => loadFiles(true);
  $('#pkUseUrl').onclick = () => { const u = $('#pkUrl').value.trim(); if (/^https:\/\//.test(u)) choosePicked(u); else $('#pkNote').textContent = 'Use a full https:// image link.'; };
  $('#pkFile').onchange = uploadPicked;
  window.addEventListener('message', onFrameMessage);
  window.addEventListener('resize', fit);
  new ResizeObserver(fit).observe($('#frameWrap'));
  fillVariants(); fit();
  if (comp.items.length) {
    const errs = (await Promise.allSettled([...new Set(comp.items.map((i) => i.template_path))].map((t) => sections(t)))).filter((x) => x.status === 'rejected');
    if (errs.length) msg($('#tplMsg'), errs[0].reason.message, 'err');
    update();
  }
  else renderList();
  fillAddSec();
}

async function refreshTemplates(select) {
  appTpls = await j('/api/templates');
  const loaded = new Set(cat?.loaded || []);
  const opened = appTpls.filter((t) => loaded.has(t.path) || comp.items.some((i) => i.template_path === t.path));
  const list = opened.length ? opened : appTpls.filter((t) => t.source_url);
  $('#addTpl').innerHTML = list.map((t) => `<option value="${esc(t.path)}">${esc(short(t.path))}</option>`).join('');
  const pref = select || comp.items[0]?.template_path;
  if (pref && list.some((t) => t.path === pref)) $('#addTpl').value = pref;
}

// ---- catalog: every theme template (Admin API) + every published page (sitemap) ----
async function loadCatalog(refresh) {
  $('#catMeta').textContent = refresh ? 'Re-reading the theme template list and sitemap…' : 'Loading the list of pages…';
  try {
    cat = await j('/api/catalog' + (refresh ? '?refresh=1' : ''));
    if (!catTab) catTab = cat.templates.length ? 'templates' : 'pages';
    $('#catMeta').textContent = `${cat.templates.length ? cat.templates.length + ' theme templates · ' : ''}${cat.pages.length} live pages/products · listed ${cat.fetched_at.slice(0, 16).replace('T', ' ')} UTC` +
      (cat.templates.length ? '' : ' · Theme template list needs the Shopify Admin connection; showing published pages from the sitemap.') + (cat.errors?.length ? '\n' + cat.errors.join('\n') : '');
    await refreshTemplates(); renderCatalog();
  } catch (e) { $('#catMeta').textContent = 'Could not load the page list: ' + e.message; cat = { templates: [], pages: [], loaded: [] }; catTab = 'opened'; renderCatalog(); }
}

function catEntries(tab) {
  const loaded = new Set(cat?.loaded || []);
  if (tab === 'templates') return cat.templates.map((t) => ({ key: 'T' + t.templatePath, title: short(t.templatePath), sub: t.ownerMatch === 'stand-in' ? `no page uses it · shown on ${t.url}` : `${t.url}${t.usedBy > 1 ? ` (+${t.usedBy - 1} more)` : ''}`, warn: t.ownerMatch === 'stand-in', url: t.url, templatePath: t.templatePath, opened: loaded.has(t.templatePath), kind: t.kind }));
  if (tab === 'opened') return appTpls.filter((t) => t.source_url).map((t) => ({ key: 'A' + t.path, title: short(t.path), sub: t.source_url, url: t.source_url, templatePath: t.path, opened: loaded.has(t.path), kind: t.kind }));
  const kinds = tab === 'products' ? ['product'] : tab === 'pages' ? ['page', 'index'] : ['collection'];
  return cat.pages.filter((p) => kinds.includes(p.kind)).map((p) => ({ key: 'P' + p.url, title: p.title || human(p.handle || 'home'), sub: (p.templatePath ? short(p.templatePath) + ' · ' : '') + p.url, url: p.url, templatePath: p.templatePath || null, opened: false, kind: p.kind }));
}

function renderCatalog() {
  if (!cat) return;
  const tabs = [['templates', 'Templates', cat.templates.length], ['pages', 'Pages', cat.pages.filter((p) => p.kind === 'page' || p.kind === 'index').length], ['products', 'Products', cat.pages.filter((p) => p.kind === 'product').length], ['collections', 'Collections', cat.pages.filter((p) => p.kind === 'collection').length], ['opened', 'In app', appTpls.filter((t) => t.source_url).length]].filter(([, , n]) => n);
  if (!tabs.some(([k]) => k === catTab)) catTab = tabs[0]?.[0];
  $('#catTabs').innerHTML = tabs.map(([k, l, n]) => `<button data-t="${k}" class="${k === catTab ? 'on' : ''}">${l} ${n}</button>`).join('');
  $('#catTabs').querySelectorAll('button').forEach((b) => b.onclick = () => { catTab = b.dataset.t; renderCatalog(); });
  const q = $('#catQ').value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const rows = (q ? tabs.flatMap(([k]) => catEntries(k)) : catEntries(catTab))
    .filter((e) => words.every((w) => (e.title + ' ' + e.sub).toLowerCase().includes(w)));
  const seen = new Set(); const uniq = rows.filter((e) => !seen.has(e.key) && seen.add(e.key));
  const base = comp.items[0]?.template_path;
  $('#catalog').innerHTML = uniq.length ? uniq.slice(0, 400).map((e, i) => `<li data-i="${i}" class="${e.templatePath && e.templatePath === base ? 'cur' : ''}"><b>${esc(e.title)}${e.opened ? '<span class="tg">opened</span>' : ''}${e.warn ? '<span class="tg w">stand-in content</span>' : ''}</b><i>${esc(e.sub)}</i></li>`).join('')
    : `<li class="none">${q ? 'Nothing matches.' : 'Nothing here.'}</li>`;
  $('#catalog').querySelectorAll('li[data-i]').forEach((li) => li.onclick = () => openEntry(uniq[Number(li.dataset.i)]));
}

async function openEntry(e) {
  if (comp.items.some((i) => i.edits?.length) && !confirm('Open this page and replace the current one (and its edits)? Save it as a variant first if you want to keep it.')) return;
  msg($('#tplMsg'), `Reading ${e.url} (read-only)…`);
  try {
    const r = await post('/api/live/open', { url: e.url, templatePath: e.templatePath });
    secCache[r.templatePath] = { loaded: true, fetched_at: r.fetched_at, url: r.url, sections: r.sections };
    comp.sources = { ...(comp.sources || {}), [r.templatePath]: r.url };
    comp.items = r.sections.filter((s) => s.live).map((s) => ({ template_path: r.templatePath, instance_id: s.instance_id, edits: [] }));
    comp.title = short(r.templatePath) + ' prototype'; $('#title').value = comp.title;
    msg($('#tplMsg'), `Showing all ${comp.items.length} sections of ${short(r.templatePath)} in live order.`, 'ok');
    if (cat && !cat.loaded.includes(r.templatePath)) cat.loaded.push(r.templatePath);
    closeEditor(); await refreshTemplates(r.templatePath); renderCatalog(); fillAddSec(); update();
  } catch (err) { msg($('#tplMsg'), 'Could not open: ' + err.message, 'err'); }
}

/** Put back every live section of the base page, in live order. Edits on sections that stay are kept. */
async function showAll() {
  const base = comp.items[0]?.template_path || $('#addTpl').value;
  if (!base) return;
  const r = await sections(base);
  const kept = new Map(comp.items.filter((i) => i.template_path === base).map((i) => [i.instance_id, i.edits || []]));
  const extras = comp.items.filter((i) => i.template_path !== base);
  comp.items = r.sections.filter((s) => s.live).map((s) => ({ template_path: base, instance_id: s.instance_id, edits: kept.get(s.instance_id) || [] }));
  if (extras.length && confirm(`Keep the ${extras.length} section(s) you added from other pages (at the end)?`)) comp.items.push(...extras);
  msg($('#tplMsg'), `Showing all ${r.sections.filter((s) => s.live).length} sections of ${short(base)} in live order.`, 'ok');
  closeEditor(); update(); fillAddSec();
}

async function sections(t, force) {
  if (secCache[t] && !force) return secCache[t];
  let r = await j('/api/live/sections?t=' + encodeURIComponent(t));
  try {
    if (!r.loaded || force) r = await post('/api/live/load', { template_path: t, force: Boolean(force), url: comp.sources?.[t] });
  } catch (e) {
    if (!/not registered/.test(e.message)) throw e;
    // The server forgot this template (free hosting wipes its cache on restart/redeploy): re-read the page it came from.
    const src = comp.sources?.[t] || (t.includes('#') ? '/pages/' + t.split('#')[1] : null);
    if (!src) throw new Error(`The server restarted and no longer knows ${short(t)}. Open it again from the list on the left; your edits stay in this browser.`);
    const o = await post('/api/live/open', { url: src, templatePath: t.split('#')[0] });
    if (o.templatePath !== t) comp.items.forEach((i) => { if (i.template_path === t) i.template_path = o.templatePath; });
    r = { loaded: true, fetched_at: o.fetched_at, url: o.url, sections: o.sections };
    secCache[o.templatePath] = r;
  }
  secCache[t] = r;
  if (r.url) { comp.sources = comp.sources || {}; comp.sources[t] = r.url; saveDraft(); }
  return r;
}
const secMeta = (t, id) => secCache[t]?.sections.find((s) => s.instance_id === id) || {};
const label = (t, id) => { const m = secMeta(t, id); return m.name || human(id); };

async function refreshLive() {
  const t = comp.items[0]?.template_path; if (!t) return;
  msg($('#tplMsg'), 'Re-reading the published page…');
  try { const r = await sections(t, true); msg($('#tplMsg'), `Refreshed: ${r.sections.filter((s) => s.live).length} live sections. Edits whose live copy changed will be flagged, not re-targeted.`, 'ok'); update(); }
  catch (e) { msg($('#tplMsg'), 'Refresh failed: ' + e.message, 'err'); }
}

async function addSource(ev) {
  ev.preventDefault();
  const url = $('#addUrl').value.trim(); if (!url) return;
  await openEntry({ url, templatePath: null }); $('#addUrl').value = '';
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

let lastResults = [];
function renderList(results) {
  if (results) lastResults = results; else results = lastResults;
  $('#count').textContent = comp.items.length ? `(${comp.items.length})` : '';
  $('#compEmpty').hidden = comp.items.length > 0;
  const bt = comp.items[0]?.template_path, bm = bt && secCache[bt];
  const total = bm ? bm.sections.filter((s) => s.live).length : 0;
  $('#baseInfo').textContent = bt ? `Based on ${short(bt)}${bm?.url ? ' · ' + bm.url.replace(/^https?:\/\/[^/]+/, '') : ''}${total ? ` · showing ${comp.items.filter((i) => i.template_path === bt).length} of ${total} live sections` : ''}` : '';
  $('#showAll').hidden = !bt;
  const base = comp.items[0]?.template_path;
  $('#comp').innerHTML = comp.items.map((it, n) => {
    const m = secMeta(it.template_path, it.instance_id), r = results[n];
    const edits = it.edits?.length ? `<span class="pill">${it.edits.length} edit${it.edits.length > 1 ? 's' : ''}</span>` : '';
    const cross = it.template_path !== base ? `<span class="pill x">from ${esc(short(it.template_path))}</span>` : '';
    const an = analysis[n] && analysis[n].instance_id === it.instance_id ? analysis[n] : null;
    const role = an?.role ? `<span class="role ${an.rewritable ? '' : 'lock'}" title="${esc(an.purpose + ' (' + an.confidence + ': ' + an.evidence + ')')}">${esc(an.role)}</span>` : '';
    return `<li data-n="${n}" class="${r && !r.ok ? 'bad' : ''} ${n === selN ? 'selm' : ''}" title="${esc(an?.purpose || m.summary || '')}">
      <div class="nm"><b>${n + 1}. ${esc(label(it.template_path, it.instance_id))}${edits}${cross}</b><i>${role}${esc(m.type || r?.type || '')} · ${esc(it.instance_id)}</i></div>
      <div class="ctl"><button data-a="up" title="Move up">↑</button><button data-a="down" title="Move down">↓</button><button data-a="dup" title="Repeat this section">⧉</button><button data-a="del" title="Omit from page">✕</button></div></li>`;
  }).join('');
  $('#comp').querySelectorAll('li').forEach((li) => li.onclick = (e) => {
    const n = Number(li.dataset.n), a = e.target.dataset.a;
    if (!a) { frameMsg({ type: 'scroll', n }); return selectModule(n); }
    if (a === 'up' && n > 0) [comp.items[n - 1], comp.items[n]] = [comp.items[n], comp.items[n - 1]];
    if (a === 'down' && n < comp.items.length - 1) [comp.items[n + 1], comp.items[n]] = [comp.items[n], comp.items[n + 1]];
    if (a === 'dup') comp.items.splice(n + 1, 0, { ...comp.items[n], edits: [] });
    if (a === 'del') comp.items.splice(n, 1);
    selN = null; closeEditor(); update(); fillAddSec();
  });
  const story = analysis.filter((a) => a.ok).map((a) => a.role);
  $('#baseInfo').title = story.length ? 'Page story: ' + story.join(' → ') : '';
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
    const an = await post('/api/analyze', comp).catch(() => null);
    if (seq !== renderSeq || !an) return;
    analysis = an.modules; renderList(r.sections); renderStory();
    if (selN != null) renderModule();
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
  pick = { n: m.n, k: m.k, kind: m.kind, w: m.w, h: m.h, original: ex ? ex.original : (m.kind === 'img' ? m.src : m.text) };
  $('#edEmpty').hidden = true; $('#edBox').hidden = false; showPane('edit');
  const an = analysis[m.n];
  $('#edApply').disabled = Boolean(an && an.role === 'social proof' && m.kind === 'text');
  if ($('#edApply').disabled) $('#edWhere').textContent += ' — customer/expert words: not editable (would misrepresent a real review).';
  selN = m.n;
  $('#edWhere').textContent = `${m.n + 1}. ${label(item.template_path, item.instance_id)} · ${m.kind === 'img' ? 'image' : 'text'} #${m.k}`;
  const isImg = m.kind === 'img';
  $('#edTextWrap').hidden = isImg; $('#edImgWrap').hidden = !isImg;
  $('#edOrig').textContent = isImg ? pick.original : pick.original;
  if (isImg) { $('#edImg').value = ex ? ex.src : ''; $('#edImgInfo').textContent = m.w ? `Live image is ${m.w}×${m.h}px — use the same aspect ratio; the box will not resize.` : ''; $('#edImg').focus(); }
  else { $('#edText').value = ex ? ex.text : m.text; $('#edText').focus(); $('#edText').select(); }
}
function closeEditor() { pick = null; $('#edBox').hidden = true; $('#edEmpty').hidden = false; }

function onType() {
  if (!pick || pick.kind !== 'text' || $('#edApply').disabled) return;
  frameMsg({ type: 'set', n: pick.n, k: pick.k, text: $('#edText').value, original: pick.original });
  clearTimeout(applyTimer); applyTimer = setTimeout(applyEdit, 1200);
}

function applyEdit() {
  clearTimeout(applyTimer);
  if (!pick || $('#edApply').disabled) return;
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
    comp = { title: d.title || f.name, brief: d.brief || '', sources: d.sources || {}, items: d.items.map((i) => ({ template_path: i.template_path, instance_id: i.instance_id, purpose: i.purpose, edits: i.edits || [] })) };
    $('#title').value = comp.title; $('#brief').value = comp.brief; secCache = {};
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

// ---- panes, module view, brief rewrite ----
function showPane(p) {
  document.querySelectorAll('#ptabs button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
  ['brief', 'module', 'edit'].forEach((x) => { $('#pane-' + x).hidden = x !== p; });
}

function renderStory() {
  const el = $('#baseInfo'); if (!el || !analysis.length) return;
  let st = document.getElementById('story'); if (!st) { st = document.createElement('div'); st.id = 'story'; st.className = 'story'; el.after(st); }
  st.textContent = 'Page story: ' + analysis.filter((a) => a.ok).map((a) => a.role).join(' → ');
}

function selectModule(n) { selN = n; showPane('module'); renderModule(); renderList(); }

const SLOT_LABEL = { eyebrow: 'Eyebrow / badge', heading: 'Headline', subheading: 'Sub-headings', body: 'Body', cta: 'Buttons' };
function renderModule() {
  const a = analysis[selN], it = comp.items[selN];
  if (!a || !it || a.instance_id !== it.instance_id) { $('#modBox').hidden = true; $('#modEmpty').hidden = false; return; }
  $('#modBox').hidden = false; $('#modEmpty').hidden = true;
  $('#modTitle').textContent = `${selN + 1}. ${label(it.template_path, it.instance_id)}`;
  if (!a.ok) { $('#modRole').textContent = a.error; $('#modFields').innerHTML = ''; return; }
  $('#modRole').innerHTML = `<span class="role ${a.rewritable ? '' : 'lock'}">${esc(a.role)}</span> <span class="muted">${esc(a.confidence)} confidence · ${esc(a.evidence)}</span><div style="margin-top:4px">${esc(a.purpose)}</div>${a.note ? `<div class="msg err">${esc(a.note)}</div>` : ''}`;
  $('#modPurpose').value = it.purpose || '';
  const locked = a.role === 'social proof';
  const groups = Object.entries(a.slots).filter(([, us]) => us.length);
  $('#modFields').innerHTML = groups.length ? groups.map(([slot, us]) => `<div class="fgroup"><div class="lbl2">${SLOT_LABEL[slot]}${slot === 'heading' && us.length > 1 ? ' <span class="muted">(parts read as one headline)</span>' : ''}</div>${us.map((u) => `
      <div class="field ${u.edited ? 'ed' : ''}">${u.accent ? '<span class="acc">accent</span>' : ''}<textarea data-k="${u.k}" rows="${Math.min(6, Math.max(1, Math.ceil(u.text.length / 38)))}" ${locked ? 'readonly' : ''} title="Live: ${esc(u.original)}">${esc(u.text)}</textarea>${u.edited ? `<button class="rv" data-k="${u.k}" title="Revert to live: ${esc(u.original)}">↺</button>` : ''}</div>`).join('')}</div>`).join('')
    : `<div class="muted small">No editable text in this section's HTML${a.counts?.units === 0 ? ' (its content is loaded by script)' : ''}.</div>`;
  if (a.videos) $('#modFields').insertAdjacentHTML('beforeend', `<div class="muted small" style="margin-top:8px">This module also plays ${a.videos > 1 ? a.videos + ' videos' : 'a video'}. Videos can't be swapped yet; an image listed below may be the video's hidden poster frame, so if a swap doesn't show, that's why.</div>`);
  if (a.images?.length) {
    $('#modFields').insertAdjacentHTML('beforeend', `<div class="fgroup"><div class="lbl2">Images (${a.images.length})</div><div class="imgs">${a.images.map((i) => `
      <div class="imgc ${i.edited ? 'ed' : ''}"><img src="${esc(abs(i.src))}" alt="" loading="lazy"><div class="alt" title="${esc(i.alt)}">${esc(i.alt || i.original.split('?')[0].split('/').pop())}</div>
      <div class="row"><button class="btn small-btn" data-img="${i.k}">Replace…</button>${i.edited ? `<button class="btn small-btn" data-imgrv="${i.k}" title="Back to the live image">↺</button>` : ''}</div></div>`).join('')}</div></div>`);
    $('#modFields').querySelectorAll('[data-img]').forEach((b) => b.onclick = () => { const i = a.images.find((x) => x.k === Number(b.dataset.img)); openPicker({ n: selN, k: i.k, original: i.original, current: i.src, alt: i.alt, w: i.w, h: i.h }); });
    $('#modFields').querySelectorAll('[data-imgrv]').forEach((b) => b.onclick = () => { setImgEdit(selN, Number(b.dataset.imgrv), null, null); update(); });
  }
  $('#modRewrite').hidden = !a.rewritable;
  const orig = new Map(groups.flatMap(([, us]) => us.map((u) => [u.k, u.original])));
  $('#modFields').querySelectorAll('textarea').forEach((ta) => {
    const k = Number(ta.dataset.k);
    ta.oninput = () => frameMsg({ type: 'set', n: selN, k, text: ta.value, original: orig.get(k) });
    ta.onchange = () => { setEdit(selN, k, orig.get(k), ta.value); update(); };
    ta.onfocus = () => frameMsg({ type: 'scroll', n: selN });
  });
  $('#modFields').querySelectorAll('.rv').forEach((b) => b.onclick = () => { setEdit(selN, Number(b.dataset.k), orig.get(Number(b.dataset.k)), orig.get(Number(b.dataset.k))); update(); });
}

/** Upsert (or remove, when back to the live copy) a text edit on item n. */
function setEdit(n, k, original, text) {
  const it = comp.items[n]; if (!it) return;
  it.edits = (it.edits || []).filter((e) => !(e.kind === 'text' && e.k === k));
  if (String(text).replace(/\s+/g, ' ').trim() !== String(original).replace(/\s+/g, ' ').trim()) it.edits.push({ kind: 'text', k, original, text });
}

function rwBody(only) { return { items: comp.items, sources: comp.sources, brief: comp.brief || $('#brief').value, only: only || undefined }; }

async function runRewrite(only) {
  if (!aiOn) { msg($('#rwMsg'), 'The Claude API key is not set on the server. Use "Copy prompt" with a Claude chat instead.', 'err'); $('#manualBox').open = true; return; }
  msg($('#rwMsg'), `Claude is rewriting ${only ? 'this module' : 'the page'} for your brief… (can take a minute)`);
  $('#rwBtn').disabled = true;
  try { showProposals(await post('/api/rewrite', rwBody(only))); }
  catch (e) { msg($('#rwMsg'), 'Rewrite failed: ' + e.message, 'err'); }
  finally { $('#rwBtn').disabled = false; }
}
async function copyPrompt() {
  try {
    const r = await post('/api/rewrite/prompt', rwBody(null));
    await navigator.clipboard.writeText(r.prompt).catch(() => { $('#pasteAnswer').value = r.prompt; });
    $('#copyMsg').textContent = 'Copied. Paste it into a Claude chat, then paste the answer below.';
  } catch (e) { $('#copyMsg').textContent = e.message; }
}
async function checkAnswer() {
  try { showProposals(await post('/api/rewrite/import', { ...rwBody(null), answer: $('#pasteAnswer').value })); }
  catch (e) { msg($('#rwMsg'), 'Could not read that answer: ' + e.message, 'err'); }
}

function showProposals(r) {
  lastProposals = r;
  const total = r.proposals.reduce((a, p) => a + p.edits.length, 0), iflags = r.proposals.reduce((a, p) => a + (p.image_flags?.length || 0), 0);
  msg($('#rwMsg'), `${total} proposed change(s) across ${r.proposals.length} module(s)${iflags ? `, ${iflags} image(s) that may not fit the brief` : ''}.${r.usage ? ` Cost ≈ $${r.usage.est_cost_usd} (${r.usage.input_tokens} in / ${r.usage.output_tokens} out tokens).` : ''} Nothing is applied until you click Apply.`, 'ok');
  $('#proposals').innerHTML = (r.page_summary ? `<div class="prop"><h5>New page story</h5>${esc(r.page_summary)}</div>` : '') +
    (r.warnings?.length ? `<div class="prop bad">${r.warnings.map(esc).join('<br>')}</div>` : '') +
    r.proposals.map((p, pi) => `<div class="prop"><h5>${p.n + 1}. ${esc(label(comp.items[p.n]?.template_path || '', p.instance_id))} <span class="role">${esc(p.role)}</span></h5>
      <div class="np">${esc(p.new_purpose)}</div>${p.notes ? `<div class="muted">${esc(p.notes)}</div>` : ''}
      ${(p.image_flags || []).map((f) => `<div class="iflag"><img src="${esc(abs(f.src))}" alt=""><span class="bad" style="flex:1">Image may not fit: ${esc(f.reason)}</span><button class="btn small-btn" data-pn="${p.n}" data-fk="${f.k}">Replace…</button></div>`).join('')}
      ${p.edits.map((e, ei) => `<label><input type="checkbox" data-p="${pi}" data-e="${ei}" ${e.unsourced.length ? '' : 'checked'}><span><b>${esc(SLOT_LABEL[e.slot] || e.slot)}</b>: <s>${esc(e.current)}</s><br>${esc(e.text)}
        ${e.unsourced.length ? `<br><span class="bad">Not in live copy or brief: ${esc(e.unsourced.join(', '))}. Verify before using.</span>` : ''}${e.longer ? `<br><span class="long">${e.longer}% of the original length, may overflow</span>` : ''}</span></label>`).join('') || '<div class="muted">No changes proposed.</div>'}</div>`).join('') +
    (total ? '<div class="row"><button id="applyProps" class="btn small-btn primary">Apply selected</button><button id="clearProps" class="btn small-btn">Discard</button></div>' : '');
  const ap = $('#applyProps'); if (ap) ap.onclick = applyProposals;
  $('#proposals').querySelectorAll('[data-fk]').forEach((b) => b.onclick = () => {
    const p = r.proposals.find((x) => x.n === Number(b.dataset.pn)), f = p.image_flags.find((x) => x.k === Number(b.dataset.fk));
    const m = analysis[p.n]?.images?.find((i) => i.k === f.k) || {};
    openPicker({ n: p.n, k: f.k, original: m.original || f.src, current: m.src || f.src, alt: f.alt, w: m.w, h: m.h });
  });
  const cp = $('#clearProps'); if (cp) cp.onclick = () => { lastProposals = null; $('#proposals').innerHTML = ''; msg($('#rwMsg'), ''); };
}

function applyProposals() {
  let applied = 0, skipped = 0;
  $('#proposals').querySelectorAll('input[type=checkbox]:checked').forEach((cb) => {
    const p = lastProposals.proposals[Number(cb.dataset.p)], e = p.edits[Number(cb.dataset.e)];
    const it = comp.items[p.n];
    if (!it || it.instance_id !== p.instance_id) { skipped++; return; } // page changed since the rewrite
    setEdit(p.n, e.k, e.original, e.text); applied++;
  });
  if (comp.brief == null) comp.brief = $('#brief').value;
  msg($('#rwMsg'), `Applied ${applied} change(s)${skipped ? `; skipped ${skipped} because the page order changed since the rewrite` : ''}. Check the flags, at both widths.`, 'ok');
  lastProposals = null; $('#proposals').innerHTML = '';
  update();
}

// ---- image picker ----
let pkTarget = null, pkTab = 'files', pkLib = null, pkFiles = null, pkFilesLoading = false;
const abs = (u) => (String(u || '').startsWith('//') ? 'https:' + u : u);

/** Upsert (or remove, when src is null/back to live) an image swap on item n. */
function setImgEdit(n, k, original, src) {
  const it = comp.items[n]; if (!it) return;
  const prev = (it.edits || []).find((e) => e.kind === 'img' && e.k === k);
  it.edits = (it.edits || []).filter((e) => !(e.kind === 'img' && e.k === k));
  const orig = original || prev?.original;
  if (src && orig && src !== orig) it.edits.push({ kind: 'img', k, original: orig, src });
}

async function openPicker(t) {
  pkTarget = t;
  $('#picker').hidden = false;
  $('#pkCur').src = abs(t.current); $('#pkCurAlt').textContent = t.alt || t.current.split('?')[0].split('/').pop();
  $('#pkInfo').textContent = `${t.n + 1}. ${label(comp.items[t.n].template_path, comp.items[t.n].instance_id)} · image #${t.k}${t.w && t.h ? ` · live box ${t.w}×${t.h}px, pick a similar shape; the box won't resize` : ''}`;
  renderPicker();
  if (!pkLib) {
    $('#pkNote').textContent = 'Loading images…';
    try { pkLib = await j('/api/images'); } catch (e) { pkLib = { products: [], site: [], productsNote: e.message }; }
    renderPicker();
  }
}
function closePicker() { $('#picker').hidden = true; pkTarget = null; }

function ratioBadge(w, h) {
  const t = pkTarget; if (!t?.w || !t?.h || !w || !h) return '';
  const d = Math.abs(Math.log((w / h) / (t.w / t.h)));
  return d < 0.08 ? '<span class="ratio">same shape</span>' : `<span class="ratio off">${w > h * 1.15 ? 'wider' : h > w * 1.15 ? 'taller' : 'different shape'}, will be cropped or letterboxed</span>`;
}

function renderPicker() {
  if (!pkTarget) return;
  document.querySelectorAll('#pkTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === pkTab));
  const grid = pkTab === 'products' || pkTab === 'site' || pkTab === 'files';
  $('#pkRefresh').hidden = pkTab !== 'files';
  if (pkTab === 'files' && !pkFiles && !pkFilesLoading) loadFiles(false);
  $('#pkQ').hidden = !grid; $('#pkGrid').hidden = !grid; $('#pkLink').hidden = pkTab !== 'link'; $('#pkUpload').hidden = pkTab !== 'upload';
  if (!grid) { $('#pkNote').textContent = ''; return; }
  if (pkTab === 'files' ? !pkFiles : !pkLib) { $('#pkGrid').innerHTML = ''; if (pkTab === 'files') $('#pkNote').textContent = 'Reading the Shopify Files list (read-only; the first time can take a minute)…'; return; }
  const list = pkTab === 'files' ? pkFiles.images : pkTab === 'products' ? pkLib.products : pkLib.site;
  const words = $('#pkQ').value.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = list.filter((i) => { const hay = `${i.alt} ${i.product || ''} ${i.from || ''} ${i.file || ''} ${i.src.split('?')[0].split('/').pop()}`.toLowerCase().replace(/[_-]+/g, ' '); return words.every((w) => hay.includes(w)); });
  $('#pkNote').textContent = pkTab === 'files'
    ? (pkFiles.note || `${hits.length} of ${list.length} images in Shopify Files${pkFiles.fetched_at ? ` (list read ${pkFiles.fetched_at.slice(0, 16).replace('T', ' ')} UTC)` : ''}. Search matches alt text and file names; newest first.`)
    : pkTab === 'products'
    ? (pkLib.productsNote || `${hits.length} of ${list.length} product images (from Shopify, read-only). Search matches the image descriptions.`)
    : `${hits.length} of ${list.length} images from the firstday.com pages opened in this app. Open more pages to add theirs.`;
  $('#pkGrid').innerHTML = hits.slice(0, 120).map((i, x) => `<div class="it" data-x="${x}" title="${esc(i.alt)}"><img src="${esc(abs(i.src))}" loading="lazy" alt=""><div class="t">${esc(i.product || i.from || i.file || '')}</div>${i.created ? `<div class="muted">${esc(i.created)}</div>` : ''}${ratioBadge(i.w, i.h)}<div class="a">${esc(i.alt)}</div></div>`).join('') || '<div class="muted">No images match.</div>';
  $('#pkGrid').querySelectorAll('.it').forEach((el) => el.onclick = () => choosePicked(abs(hits[Number(el.dataset.x)].src)));
}

function choosePicked(src) {
  const t = pkTarget; if (!t) return;
  // The same picture often appears twice in a module (desktop + mobile copies): swap every copy together.
  const base = (u) => abs(u).split('?')[0].replace(/_\d+x\d*(?=\.\w+$)/, '');
  const twins = (analysis[t.n]?.images || []).filter((i) => i.k !== t.k && base(i.original) === base(t.original));
  setImgEdit(t.n, t.k, t.original, src);
  twins.forEach((i) => setImgEdit(t.n, i.k, i.original, src));
  closePicker(); closeEditor(); update();
  if (selN === t.n) setTimeout(renderModule, 50);
}

async function uploadPicked(ev) {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.85);
  if (data.length > 1.5e6) { $('#pkNote').textContent = 'That image is too large to keep in the browser even after shrinking. Try a smaller file.'; return; }
  choosePicked(data);
}

async function loadFiles(force) {
  pkFilesLoading = true; if (force) pkFiles = null; renderPicker();
  try { pkFiles = await j('/api/images/files' + (force ? '?refresh=1' : '')); }
  catch (e) { pkFiles = { images: [], note: 'Could not read Shopify Files: ' + e.message }; }
  pkFilesLoading = false; renderPicker();
}
