# Module Preview System

Prototype First Day landing-page / PDP modules with new copy or media and preview them faithfully —
built only from real theme section instances, read-only against Shopify.
Spec: "Module Preview System — App Spec for Claude Code" (Dec 4, 2026).

## Rules this code enforces
- **Read-only.** `src/shopify/client.js` exposes only `query()` and rejects any document containing a
  `mutation`/`subscription` operation before any network call (tested in `test/client.test.js`).
- **Harvest once.** A template's raw JSON is fetched at most once and cached in SQLite
  (`templates.raw_json`); later work reads the cache. `--force` re-fetches.
- **Seeded knowledge.** On first run the store is seeded from `seed/firstday-recipes.md` (the skill's
  harvested inventories, recipes, assets, standing corrections, render orders). When a template is raw-
  harvested, the live inventory replaces the seeded one and every drift (missing/new sections, resolved
  truncated ids, type/disabled/order changes) is reported.

## Run it locally
Needs Node.js 22.13+ (uses the built-in `node:sqlite`).
```
npm install
npm run setup             # asks for client ID / secret / team password, writes .env (never committed)
npm start                 # http://localhost:3000
npm test
```
Shopify access: a Dev Dashboard app installed on the store with **read-only** scopes
(`read_themes, read_content, read_online_store_pages, read_metaobjects, read_products, read_files`).
The app exchanges the client ID/secret for a 24h token and refreshes it itself. A legacy static
`SHOPIFY_ADMIN_TOKEN` also works.

On first use the store is seeded from `seed/firstday-recipes.md`; the first preview of a section
triggers the one-time raw harvest of its template and a read of its content metafields.

## Deploy on Render (free plan)
1. Render Dashboard → **New → Blueprint** → connect this repo. `render.yaml` defines a **free** web
   service — no payment card needed.
2. When prompted, set `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` and `APP_PASSWORD` (the shared
   team password). `SESSION_SECRET` is generated automatically.
3. Deploy, open the `onrender.com` URL, sign in with the team password.

Free-plan trade-offs: the service sleeps after ~15 min idle (first visit then takes 30–60 s), and
there is no persistent disk — the SQLite store is rebuilt after each restart, so the first preview
after a wake-up re-runs the read-only harvest. Upgrade path (persistent store, no sleep, ~$7/month,
needs pre-approval per First Day policy) is described at the top of `render.yaml`.

The app refuses to serve in production until `APP_PASSWORD` is set.

## Commands
| | |
|---|---|
| `npm run setup` | interactive: writes `.env` (Shopify client ID/secret, team password), values hidden |
| `npm run inventory` | list the template registry |
| `npm run inventory -- page.lp-BTS-master` | print a template's section inventory (works offline from the seed) |
| `npm run inventory -- "<firstday URL>"` | same, resolving the URL (`?view=` names the template directly) |
| `npm run harvest -- "<URL or template>" [--force]` | one-time raw template fetch → cache → inventory + drift report |
| `npm start` | web app + `GET /api/templates`, `GET /api/inventory?source=…`, `POST /api/harvest`, `GET /preview?t=…&i=…` |
| `npm run import -- "<URL or template>" <file>` | load a template body fetched elsewhere (e.g. via the Shopify connector) into the cache |
| `npm run import-metafield -- product:<handle> custom.<key> <file>` | same, for a content metafield |

## Layout
`src/shopify` read-only client, queries (from `seed/shopify-source.md`), URL resolution ·
`src/harvest` recipes seeder, harvest pipeline, inventory extraction/diff · `src/db` SQLite schema ·
`src/render` section renderers (one per section type), page composer, preview chrome · `src/auth.js` shared-password gate · `cli/` command-line entry points · `test/` node:test suites.
