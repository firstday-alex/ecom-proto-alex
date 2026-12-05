import { esc } from '../content/richtext.js';

export const META_CSS = `
.mp-meta{font:12px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#5b6573;background:#f4f5f7;letter-spacing:0}
.mp-meta a{color:inherit}
.mp-strip{padding:8px 16px;border-bottom:1px solid #e3e6ea;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.mp-strip b{color:#b42318;letter-spacing:.08em}
.mp-manifest{padding:20px 16px 28px;border-top:1px solid #e3e6ea}
.mp-manifest h4{margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#3b4350}
.mp-manifest ul{margin:0 0 12px;padding-left:18px}
.mp-manifest li{margin:2px 0}
.mp-manifest code{font:11px ui-monospace,Menlo,monospace;background:#e9ecf0;padding:0 3px;border-radius:3px}
.mp-unavailable{display:block;padding:10px 12px;border:1px dashed #b42318;color:#b42318;font:12px/1.4 system-ui,sans-serif;letter-spacing:0;
  background:repeating-linear-gradient(45deg,#fff5f5,#fff5f5 8px,#ffe9e9 8px,#ffe9e9 16px);border-radius:4px}`;

export function previewStrip({ title, generatedAt }) {
  return `<div class="mp-meta mp-strip" data-mp-chrome><b>PREVIEW — not live</b><span>${esc(title)}</span><span>Rendered ${esc(generatedAt)} from live theme settings · read-only</span></div>`;
}

/** Visible section manifest — the build spec. */
export function manifest({ sections, omitted = [], additions = [], notes = [] }) {
  const li = (s, i) => `<li>${i + 1}. <strong>${esc(s.name || '(no editor name)')}</strong> — <code>${esc(s.type)}</code> — <code>${esc(s.instance_id)}</code> — source template <code>${esc(s.template_path)}</code>${s.slotNotes?.length ? `<ul>${s.slotNotes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}</li>`;
  return `<div class="mp-meta mp-manifest" data-mp-chrome>
  <h4>Section manifest</h4><ul style="list-style:none;padding-left:0">${sections.map(li).join('')}</ul>
  <h4>Omitted</h4><ul>${omitted.length ? omitted.map((o) => `<li>${esc(o)}</li>`).join('') : '<li>None</li>'}</ul>
  <h4>Non-native additions</h4><ul>${additions.length ? additions.map((o) => `<li>${esc(o)}</li>`).join('') : '<li>None</li>'}</ul>
  <h4>Substitutions &amp; unverified</h4><ul>${notes.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
</div>`;
}

export const unavailable = (slot, error) => `<span class="mp-unavailable" data-mp-unavailable="${esc(slot)}">Unavailable: <strong>${esc(slot)}</strong> — ${esc(error || 'read failed')}. Not filled with placeholder copy.</span>`;
