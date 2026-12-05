import { seed } from '../src/harvest/seed.js';
const p = seed();
const by = (t) => p.sections.filter((s) => s.template_path === t);
console.log(`Seeded from seed/firstday-recipes.md:`);
for (const t of p.templates) console.log(`  ${t.path}: ${by(t.path).length} section rows (${by(t.path).filter((s) => !s.disabled).length} enabled)`);
console.log(`  recipe values: ${p.recipeValues.length}, assets: ${p.assets.length}, corrections: ${p.corrections.length + 1}, render orders: ${p.renderOrders.length}`);
