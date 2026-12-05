// Brief-driven copy rewrite. Claude proposes new copy for the existing text slots of each module;
// nothing is applied until the user accepts it. Every proposal is validated: only real slot units of the
// module, never reviews/quotes or functional UI, and numbers/claims not found in the live copy or the brief
// are marked for verification.
import Anthropic from '@anthropic-ai/sdk';
import { getDb } from '../db/index.js';
import { getLiveSection, loadLive } from '../storefront/live.js';
import { applyEdits, parseHtml, textUnits, norm } from '../storefront/dom.js';
import { inferRole, NO_REWRITE, numbersIn } from './modules.js';
import { secOf } from '../render/compose.js';
import { sectionImages } from '../images.js';

export const MODEL = process.env.REWRITE_MODEL || 'claude-opus-5-5';
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
const SLOT_ORDER = ['eyebrow', 'heading', 'subheading', 'body', 'cta'];
const MAX_UNITS_PER_MODULE = 40;

/** Analyse every item of a composition: role, purpose, evidence, and its slot texts (current, with edits). */
export async function analyseComposition(comp, { db = getDb() } = {}) {
  for (const t of new Set((comp.items || []).map((i) => i.template_path))) { try { await loadLive(t, { db }); } catch { /* reported per item */ } }
  return (comp.items || []).map((item, n) => {
    const live = getLiveSection(item.template_path, item.instance_id, db);
    const meta = secOf(item.template_path, db).find((s) => s.instance_id === item.instance_id) || {};
    if (!live) return { n, instance_id: item.instance_id, template_path: item.template_path, name: meta.name || null, ok: false, error: 'not on the live page' };
    const a = inferRole({ instance_id: item.instance_id, type: meta.type, html: live.html, index: n });
    const current = new Map(textUnits(parseHtml(applyEdits(live.html, item.edits || []).html)).map((u) => [u.k, u.text]));
    const imgEdits = new Map((item.edits || []).filter((e) => e.kind === 'img').map((e) => [e.k, e]));
    const images = sectionImages(live.html).map((i) => ({ ...i, original: i.src, src: imgEdits.get(i.k)?.src || i.src, edited: imgEdits.has(i.k) }));
    const slots = Object.fromEntries(SLOT_ORDER.map((s) => [s, a.slots[s].map((u) => ({ ...u, original: u.text, text: current.get(u.k) ?? u.text, edited: (current.get(u.k) ?? u.text) !== u.text }))]));
    return {
      n, ok: true, instance_id: item.instance_id, template_path: item.template_path, name: meta.name || null, type: meta.type || null, requested_purpose: item.purpose || null,
      role: a.role, purpose: a.purpose, evidence: a.evidence, confidence: a.confidence, counts: a.counts, slots, images, videos: (live.html.match(/<video[\s>]/gi) || []).length,
      rewritable: !NO_REWRITE.has(a.role) && SLOT_ORDER.some((s) => a.slots[s].length),
      note: NO_REWRITE.has(a.role) ? (a.role === 'social proof' ? 'Customer/expert words: never rewritten.' : 'Functional or code section: not rewritten.') : null,
    };
  });
}

/** Every number that appears in the live copy of the templates involved, plus the brief. */
export function sourceNumbers(comp, brief, db = getDb()) {
  const set = new Set(numbersIn(brief || ''));
  for (const t of new Set((comp.items || []).map((i) => i.template_path))) {
    for (const r of db.prepare('SELECT html FROM live_sections WHERE template_path=?').all(t)) {
      for (const u of textUnits(parseHtml(r.html))) numbersIn(u.text).forEach((x) => set.add(x));
    }
  }
  return set;
}

export const SYSTEM_PROMPT = `You are a senior direct-response copywriter for First Day, a children's and family vitamin brand.
You rewrite the copy of an existing landing page so it serves a new page purpose described in a brief.

The page is made of modules that already exist in the theme. You cannot add, remove or restructure modules or text slots;
you only replace the text inside the slots you are given. Each slot unit has an id k and a role (eyebrow, heading,
subheading, body, cta).

Rules:
- Rewrite only units listed for a module. Return the unit id k with the new text. Omit a unit to keep it unchanged.
- A heading split into several units reads as one headline when the units are joined in order; units marked accent are visually emphasised, so put the key phrase there.
- Keep each unit close to its original length (within about 25% of its character count); headlines and CTAs must stay short. The layout will not grow to fit longer copy.
- Keep the module's job on the page (its role) unless the brief clearly needs a different emphasis; explain the module's new purpose in one sentence.
- Never introduce numbers, statistics, percentages, prices, discounts, durations, ingredient amounts, clinical or medical claims, awards, guarantees or endorsements that do not appear in the source copy or in the brief. If the brief needs a claim the source does not support, keep the original wording for that unit and say so in notes.
- Keep footnote and legal marks (*, †, ‡, ®, ™) attached to any claim you keep.
- CTAs must match the offer the brief describes.
- Plain text only: no markdown, no HTML, no emoji unless the original unit has one.
- Write in First Day's voice: warm, parent-to-parent, clear, confident, never fear-mongering.
- Images are listed with their alt text and file name. You cannot change images, but list in image_flags any image whose content likely contradicts the brief (for example a discount, product or audience the new page does not have), with a short reason. Judge only from the alt text and file name; do not guess beyond them.`;

/** The user message: brief + modules (only rewritable ones), as JSON the model can index by n and k. */
export function buildUserPrompt(brief, modules) {
  const payload = modules.filter((m) => m.ok && m.rewritable).map((m) => ({
    n: m.n, role: m.role, current_purpose: m.purpose, requested_purpose: m.requested_purpose || undefined,
    units: SLOT_ORDER.flatMap((s) => m.slots[s].map((u) => ({ k: u.k, slot: s, accent: u.accent || undefined, text: u.text }))).slice(0, MAX_UNITS_PER_MODULE),
    images: (m.images || []).slice(0, 12).map((i) => ({ k: i.k, alt: i.alt || undefined, file: i.src.split('?')[0].split('/').pop() })),
  }));
  const kept = modules.filter((m) => m.ok && !m.rewritable).map((m) => `${m.n}: ${m.role}`);
  return `BRIEF FOR THE NEW PAGE:\n${brief}\n\nMODULES (in page order). Rewrite their units for the brief:\n${JSON.stringify(payload, null, 1)}\n\n` +
    (kept.length ? `These modules stay as they are (reviews, functional or code sections) — do not reference them as rewritten: ${kept.join('; ')}\n\n` : '') +
    'Return JSON matching the schema: a one-paragraph page_summary of the new page story, then one entry per module you were given (same n), with new_purpose, edits (k + text), notes and image_flags (k + reason, or an empty list).';
}

export const OUTPUT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['page_summary', 'modules'],
  properties: {
    page_summary: { type: 'string' },
    modules: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['n', 'new_purpose', 'edits', 'notes', 'image_flags'],
      properties: {
        n: { type: 'integer' }, new_purpose: { type: 'string' }, notes: { type: 'string' },
        edits: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['k', 'text'], properties: { k: { type: 'integer' }, text: { type: 'string' } } } },
        image_flags: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['k', 'reason'], properties: { k: { type: 'integer' }, reason: { type: 'string' } } } },
      },
    } },
  },
};

/** Validate a model answer against the modules: unknown units dropped, unsourced numbers marked. */
export function validateAnswer(answer, modules, numbers) {
  const byN = new Map(modules.map((m) => [m.n, m]));
  const warnings = [];
  const proposals = [];
  for (const pm of answer?.modules || []) {
    const m = byN.get(pm.n);
    if (!m || !m.ok) { warnings.push(`Ignored an answer for module ${pm.n}, which is not on the page.`); continue; }
    if (!m.rewritable) { warnings.push(`Ignored proposed changes to module ${pm.n + 1} (${m.role}): it is never rewritten.`); continue; }
    const units = new Map(SLOT_ORDER.flatMap((s) => m.slots[s].map((u) => [u.k, { ...u, slot: s }])));
    const edits = [];
    for (const e of pm.edits || []) {
      const u = units.get(e.k);
      if (!u) { warnings.push(`Module ${pm.n + 1}: dropped a change to text #${e.k}, which is not one of its slots.`); continue; }
      const text = String(e.text ?? '').replace(/\s+/g, ' ').trim();
      if (!text || norm(text) === norm(u.text)) continue;
      const unsourced = numbersIn(text).filter((x) => !numbers.has(x));
      const ratio = text.length / Math.max(1, u.original.length);
      edits.push({ k: e.k, slot: u.slot, original: u.original, current: u.text, text, unsourced, longer: ratio > 1.35 ? Math.round(ratio * 100) : null });
    }
    const imgs = new Map((m.images || []).map((i) => [i.k, i]));
    const image_flags = (pm.image_flags || []).filter((f) => imgs.has(f.k)).map((f) => ({ k: f.k, reason: String(f.reason || ''), src: imgs.get(f.k).src, alt: imgs.get(f.k).alt }));
    proposals.push({ n: m.n, instance_id: m.instance_id, role: m.role, new_purpose: String(pm.new_purpose || ''), notes: String(pm.notes || ''), edits, image_flags });
  }
  return { proposals, warnings };
}

/** Call Claude (requires ANTHROPIC_API_KEY). Returns {answer, usage, model}. */
export async function callClaude(brief, modules) {
  if (!aiConfigured()) { const e = new Error('ANTHROPIC_API_KEY is not set on the server.'); e.status = 503; throw e; }
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserPrompt(brief, modules) }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error(`Claude declined this request${msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : ''}.`);
  if (msg.stop_reason === 'max_tokens') throw new Error('The answer was cut off (too long). Try rewriting fewer modules at once.');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let answer;
  try { answer = JSON.parse(text); } catch { throw new Error('Claude returned an answer that is not valid JSON.'); }
  const u = msg.usage || {};
  const cost = ((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20) / 1e6; // claude-opus-5-5 list price per token
  return { answer, model: msg.model, usage: { input_tokens: u.input_tokens, output_tokens: u.output_tokens, est_cost_usd: Math.round(cost * 1000) / 1000 } };
}

/** Parse an answer pasted back from a Claude chat (manual path): tolerate code fences and surrounding text. */
export function parsePastedAnswer(text) {
  const s = String(text || '');
  const start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('No JSON object found in the pasted answer.');
  return JSON.parse(s.slice(start, end + 1));
}
