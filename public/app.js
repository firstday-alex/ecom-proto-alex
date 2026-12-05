const $ = (s) => document.querySelector(s);
let width = 1440, current = null;

async function j(url, opts) { const r = await fetch(url, opts); const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status); return d; }

async function init() {
  const st = await j('/api/status');
  $('#status').textContent = st.shopifyConfigured ? 'Shopify connected (read-only)' : 'No Shopify token — using cached harvests & content';
  const tpls = await j('/api/templates');
  $('#tpl').innerHTML = tpls.map((t) => `<option value="${t.path}">${t.path.replace('templates/', '')} — ${t.status}</option>`).join('');
  $('#tpl').onchange = loadTemplate;
  document.querySelectorAll('.seg button').forEach((b) => b.onclick = () => {
    document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    width = Number(b.dataset.w); $('#frame').style.width = width + 'px';
  });
  const pref = tpls.find((t) => t.path.includes('uniified')) || tpls[0];
  $('#tpl').value = pref.path; await loadTemplate();
  const dosage = document.querySelector('[data-i="pdp_v2_two_up_zBFdcp"]'); if (dosage) dosage.click();
}

async function loadTemplate() {
  const path = $('#tpl').value;
  const inv = await j('/api/inventory?source=' + encodeURIComponent(path));
  const t = inv.template;
  $('#tplmeta').textContent = `${t.status}${t.byte_size ? ` · ${t.byte_size.toLocaleString()} B` : ''} · content owner: ${t.kind} "${t.handle ?? '?'}"` + (inv.findings.length ? ` · ${inv.findings.length} drift finding(s) vs recipes` : '');
  $('#sections').innerHTML = inv.sections.map((s) => {
    const cls = [s.renderable && !s.disabled ? 'ok' : 'no', s.disabled ? 'dis' : ''].join(' ');
    const tag = s.disabled ? '<span class="tag">disabled</span>' : s.renderable ? '<span class="tag r">renderer</span>' : '<span class="tag">no renderer yet</span>';
    return `<li class="${cls}" data-i="${s.instance_id}" title="${(s.summary || '').replace(/"/g, '&quot;')}">${s.name || s.instance_id}${tag}<div class="t">${s.type} · ${s.instance_id}</div></li>`;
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
