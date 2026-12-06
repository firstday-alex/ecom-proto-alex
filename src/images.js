// Replacement-image library: product images from the Admin API (read_products, read-only) and every image on the
// live pages opened in the app. Nothing is uploaded anywhere; a chosen image is only referenced by URL in a preview.
import { getDb, now } from './db/index.js';
import { hasShopify } from './config.js';
import { query } from './shopify/client.js';
import { PRODUCT_IMAGES, FILES_IMAGES } from './shopify/queries.js';
import { allPages } from './catalog.js';
import { parseHtml } from './storefront/dom.js';

/** Canonical form for comparing image URLs: https, no query string, no Shopify size suffix. */
export const imgKey = (src) => String(src || '').replace(/^\/\//, 'https://').split('?')[0].replace(/_(\d+x\d*|\d*x\d+|pico|icon|thumb|small|compact|medium|large|grande|master)(?=\.\w+$)/, '').replace(/^https?:\/\/[^/]+\/cdn\/shop\/files\//, 'files/').replace(/^https:\/\/cdn\.shopify\.com\/s\/files\/[\d/]+\/files\//, 'files/');

/** Images of one section's HTML, in the same order as imageUnits / the browser picker. */
export function sectionImages(html) {
  return parseHtml(html).querySelectorAll('img').map((img, k) => ({
    k, src: img.getAttribute('src') || img.getAttribute('data-src') || '', alt: img.getAttribute('alt') || '',
    w: Number(img.getAttribute('width')) || null, h: Number(img.getAttribute('height')) || null,
  })).filter((i) => i.src && !i.src.startsWith('data:'));
}

function siteImages(db) {
  const seen = new Map();
  for (const r of db.prepare('SELECT ls.template_path, ls.instance_id, ls.html, lp.url FROM live_sections ls JOIN live_pages lp USING (template_path)').all()) {
    for (const i of sectionImages(r.html)) {
      const key = imgKey(i.src); if (seen.has(key) || /\.svg$|icon|logo|badge|star/i.test(key)) continue;
      seen.set(key, { src: i.src.replace(/^\/\//, 'https://'), alt: i.alt, w: i.w, h: i.h, from: r.url.replace(/^https?:\/\/[^/]+/, ''), section: r.instance_id });
    }
  }
  return [...seen.values()];
}

export async function productImages({ db = getDb(), force = false, q = query } = {}) {
  if (!hasShopify()) return { images: [], note: 'Product images need the Shopify Admin connection.' };
  const row = db.prepare('SELECT * FROM image_library WHERE id=1').get();
  if (row && !force) return { images: JSON.parse(row.json), fetched_at: row.fetched_at };
  const products = await allPages(PRODUCT_IMAGES, (d) => d.products, q);
  const images = products.flatMap((p) => (p.media?.nodes || []).filter((m) => m.image).map((m) => ({ src: m.image.url, alt: m.image.altText || '', w: m.image.width, h: m.image.height, product: p.title, handle: p.handle })));
  db.prepare('INSERT INTO image_library (id,json,fetched_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, fetched_at=excluded.fetched_at').run(JSON.stringify(images), now());
  return { images, fetched_at: now() };
}

export async function imageLibrary({ db = getDb(), force = false } = {}) {
  let products = { images: [] };
  try { products = await productImages({ db, force }); } catch (e) { products = { images: [], note: `Product images could not be read: ${e.message}` }; }
  return { products: products.images, productsNote: products.note || null, site: siteImages(db) };
}

/** Every image in Shopify Files, newest first, cached (read-only). Searched by alt text and file name in the app. */
export async function filesImages({ db = getDb(), force = false, q = query } = {}) {
  if (q === query && !hasShopify()) return { images: [], note: 'Shopify Files needs the Shopify Admin connection.' };
  const row = db.prepare('SELECT * FROM files_library WHERE id=1').get();
  if (row && !force) return { images: JSON.parse(row.json), fetched_at: row.fetched_at };
  const nodes = await allPages(FILES_IMAGES, (d) => d.files, q, { maxPages: 200 });
  const images = nodes.filter((n) => n.image?.url).map((n) => ({
    src: n.image.url, alt: n.alt || '', w: n.image.width, h: n.image.height,
    file: decodeURIComponent(n.image.url.split('?')[0].split('/').pop()), created: (n.createdAt || '').slice(0, 10),
  }));
  const t = now();
  db.prepare('INSERT INTO files_library (id,json,fetched_at) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, fetched_at=excluded.fetched_at').run(JSON.stringify(images), t);
  return { images, fetched_at: t };
}
