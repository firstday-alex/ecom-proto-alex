// Current copy + media from page/product metafields. Read-only, cached per (owner, key).
// A failed read is recorded with its error and surfaces as "unavailable" — never filler copy.
import { getDb, now } from '../db/index.js';
import { query as defaultQuery } from '../shopify/client.js';
import { PAGE_METAFIELD, PRODUCT_METAFIELD } from '../shopify/queries.js';

/** Normalise a metaobject metafield into { slotKey: { type, value, media } }. */
export function normaliseMetafield(mf) {
  if (!mf) return { exists: false, slots: {} };
  const ref = mf.reference;
  if (ref?.__typename !== 'Metaobject' && !ref?.fields) {
    return { exists: true, metaobject: null, slots: { value: { type: mf.type, value: mf.value, media: mediaOf(ref) } } };
  }
  const slots = {};
  for (const f of ref.fields) slots[f.key] = { type: f.type, value: f.value, media: mediaOf(f.reference) };
  return { exists: true, metaobject: { id: ref.id, type: ref.type }, slots };
}

function mediaOf(ref) {
  if (!ref) return null;
  if (ref.__typename === 'MediaImage' && ref.image) return { kind: 'image', gid: ref.id, url: ref.image.url, width: ref.image.width, height: ref.image.height };
  if (ref.__typename === 'Video') {
    return {
      kind: 'video', gid: ref.id,
      poster: ref.preview?.image?.url || null,
      sources: (ref.sources || []).map((s) => ({ url: s.url, mime: s.mimeType, width: s.width, height: s.height })),
    };
  }
  return null;
}

export function cacheMetafield({ ownerKind, owner, key, response, error = null, db = getDb() }) {
  db.prepare(`INSERT OR REPLACE INTO metafield_cache (owner_kind, owner, key, json, error, fetched_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(ownerKind, owner, key, response ? JSON.stringify(response) : null, error, now());
  // Remember resolved media in the asset cache so it is never re-resolved or guessed.
  if (response) {
    const norm = normaliseMetafield(response);
    const ins = db.prepare(`INSERT OR REPLACE INTO assets (url, gid, filename, width, height, mime, note, source, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'api', ?)`);
    for (const [slot, s] of Object.entries(norm.slots)) {
      const m = s.media;
      if (m?.kind === 'image') ins.run(m.url, m.gid, m.url.split('/').pop().split('?')[0], m.width, m.height, null, `${owner} ${key}.${slot}`, now());
      if (m?.kind === 'video') for (const src of m.sources) ins.run(src.url, m.gid, src.url.split('/').pop(), src.width, src.height, src.mime, `${owner} ${key}.${slot}`, now());
    }
  }
}

/** Extract the metafield object from an Admin GraphQL response (page or product shape). */
export function metafieldFromResponse(data) {
  const node = (data?.data ?? data)?.products?.nodes?.[0] ?? (data?.data ?? data)?.pages?.nodes?.[0];
  return node ? node.metafield : undefined;
}

/**
 * Get a metafield's slots. Uses the cache unless refresh=true; fetches from Shopify when uncached.
 * Returns { ok, slots, error, fetchedAt, from }.
 */
export async function getMetafield({ ownerKind, owner, namespace = 'custom', key, refresh = false, q = defaultQuery, db = getDb() }) {
  const k = `${namespace}.${key}`;
  const row = db.prepare('SELECT * FROM metafield_cache WHERE owner_kind=? AND owner=? AND key=?').get(ownerKind, owner, k);
  if (row && !refresh && row.json) return { ok: true, ...normaliseMetafield(JSON.parse(row.json)), fetchedAt: row.fetched_at, from: 'cache' };
  try {
    const doc = ownerKind === 'page' ? PAGE_METAFIELD : PRODUCT_METAFIELD;
    const data = await q(doc, { q: `handle:${owner}`, ns: namespace, key });
    const mf = metafieldFromResponse(data);
    if (mf === undefined) throw new Error(`No ${ownerKind} with handle "${owner}"`);
    if (mf === null) throw new Error(`Metafield ${k} is not set on ${ownerKind} "${owner}"`);
    cacheMetafield({ ownerKind, owner, key: k, response: mf, db });
    return { ok: true, ...normaliseMetafield(mf), fetchedAt: now(), from: 'api' };
  } catch (e) {
    if (row?.json) return { ok: true, ...normaliseMetafield(JSON.parse(row.json)), fetchedAt: row.fetched_at, from: 'cache', refreshError: e.message };
    return { ok: false, exists: false, slots: {}, error: e.message, from: 'none' };
  }
}
