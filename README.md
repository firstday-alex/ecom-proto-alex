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

## Prototyping a page (how it works)
1. **Start from a live page.** Pick a template and click *Start page from this template*. The app reads the
   published page once (a public, read-only GET of firstday.com) and takes each template section's real
   rendered HTML plus the theme's CSS. Theme scripts are removed, so sliders, tabs and accordions show
   their initial state. Autoplay videos are started by a small, disclosed shim.
2. **Shape the page.** Reorder (↑↓), omit (✕), repeat (⧉), or add sections from any other loaded page
   (cross-template). Sections come only from live pages: reuse or omit, never invent.
3. **Change copy and images.** Click any text or image in the preview and type in the Edit panel. An edit
   replaces the text inside an existing text node, or swaps an existing image's src. Structure never changes.
   Every edit records the live copy it was made against. If the live page changes later, the edit is shown
   as stale and is not applied.
4. **Read the flags.** Removed footnote/compliance marks, unmarked stats, CTA vs copy conflicts and stale edits
   are checked on the server. Overflow and line growth are measured in the preview at the current width.
   Flags are reported, never fixed.
5. **Save / share.** *Save* keeps a named variant in your browser. Use *⋯ → Download prototype file* to share
   it, and *Export HTML* for a standalone preview with the "PREVIEW — not live" strip and the section manifest.

The Shopify Admin API (client ID + secret) is optional. It adds exact section names and types from the raw
template JSON. Without it, names are derived from the section ids.

## Module roles, copy editing and brief rewrites

- **Module roles.** Each section in the list gets a role badge, such as hero, problem / symptoms, education, mechanism / science, social proof or faq, and the page story is shown as a sequence of roles. Roles come from rules over the section's type and id, then its headline, then its copy, and every role shows the evidence it came from. They are inferences, not facts about anyone's intent.
- **Module tab.** Click a section to see its role and purpose, plus its texts grouped as Eyebrow, Headline parts (accent marked), Sub-headings, Body and Buttons. You can edit them in place: the preview updates as you type, edits are saved on blur, and ↺ reverts a field. Reviews and testimonials (social proof) are read-only.
- **Brief tab.** Describe the new page purpose, then:
  - **Rewrite with Claude:** needs `ANTHROPIC_API_KEY` on the server; optional `REWRITE_MODEL`, default `claude-opus-5-5`. Roughly $0.10–0.50 per page, and the cost is shown after each run.
  - **Copy prompt:** the manual, free route. Paste the prompt into a Claude chat, then paste the answer back and click Check answer.

  Either way the proposals are only suggestions. A change can only target the module's existing text slots, never reviews or functional UI. Numbers that appear in neither the live copy nor the brief are marked red and left unchecked, and copy that runs long is flagged. Nothing changes until you click Apply selected. After that, the usual flags apply, including `unsourced-number`.
