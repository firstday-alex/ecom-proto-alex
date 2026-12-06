---
name: brief-to-prototype
description: Turn a landing-page brief (ClickUp task, doc or pasted text) into a Module Preview prototype built only from real firstday.com theme sections — a .json to open in the app, a standalone HTML, and desktop/mobile screenshots. Use when someone shares a page brief and wants a prototype, mockup or "what would this page look like".
---

# Brief → prototype

This is the procedure, so every session does it the same way. The chat is the interface: you read the brief, write the copy, and validate it through the app's endpoints. No `ANTHROPIC_API_KEY` is needed.

## Hard rules (from the spec, never relax)
- **Shopify is read-only.** Only use the app's endpoints. They read the storefront and send Shopify only GraphQL queries. Never call a mutation or theme-write tool.
- **Reuse or omit, never invent.** Every module is a real section instance from a live firstday.com page. You may change copy and swap images. You may not change structure.
- **No made-up facts.** Copy comes from the brief or the live page. Any number, date, price or claim that isn't in the brief is flagged, not written. Keep ™ ® * † ‡ marks that were in the original.
- **Report flags, don't silently fix them.** This covers stale edits, unsourced numbers, overflow and CTA mismatches. Report link targets that still point at the old page.

## Steps

1. **Read the brief.** For ClickUp, call `clickup_get_task` (and comments if they exist). Note the audience, the offer, the page sections the brief asks for, its facts and numbers, and any CTA destinations.
2. **Start the app locally** (port 3999):
   ```bash
   cd <repo> && PORT=3999 DB_PATH=/tmp/mp-$(date +%s).db npm start
   ```
   Run it in the background. A fresh `DB_PATH` avoids stale state.
3. **Find reference pages.** Pick live pages whose modules match the brief's sections. For example, `/pages/healthcare-professionals` has a partner hero, How It Works, benefit cards and a CTA band, and `/pages/loyalty-program` has an editable FAQ. Open each one:
   `POST /api/live/open {"url":"https://firstday.com/pages/<handle>"}` returns `templatePath` and its sections in order.
4. **Get roles.** Send `POST /api/analyze` with a draft comp to see each module's role, its text slots (`k`) and its images. Skip modules with 0 text units (script-loaded content, such as the BTS FAQ) and modules whose citations or links you can't edit.
5. **Map the brief to modules.** Use one module per brief section, in the brief's order. You may borrow across templates; record each one in `sources`. Drop anything the brief doesn't need. Social proof, buy boxes, nav and code are never rewritten. Keep them only if they suit the page as is.
6. **Write the comp** (scratch `comp.json`):
   ```json
   {"title":"…","brief":"<brief text incl. facts>",
    "sources":{"templates/page.x.json#handle":"https://firstday.com/pages/handle"},
    "items":[{"template_path":"…","instance_id":"…","purpose":"…","edits":[]}]}
   ```
   Put every fact you'll rely on into `brief`, because the number check only trusts the brief and the live copy.
7. **Write the copy.** `POST /api/rewrite/prompt` (body = comp) returns the exact prompt with slots and limits. Answer it yourself as JSON in `answer.json`, using brief facts only. Match the original lengths (anything over 135% is flagged). Keep accent/bracket structure, and keep the original order within each module.
8. **Build:**
   ```bash
   node .claude/skills/brief-to-prototype/scripts/build.mjs comp.json answer.json --name <Name>
   ```
   This validates through `/api/rewrite/import`, merges edits, composes, prints flags, and writes `prototypes/<Name>.json` and `.html`. Fix any WARN, UNSOURCED or FLAG line by editing `answer.json`, then rerun. Never paper over one.
9. **Manual edits** (link text, images) go straight into `comp.items[i].edits`:
   - text: `{"kind":"text","k":5,"original":"<exact live text>","text":"Learn more"}`
   - image: `{"kind":"img","k":1,"original":"<live src>","src":"https://cdn.shopify.com/…"}`. Swap desktop and mobile twins together. Pick images from Shopify Files (`GET /api/images/files?q=school`), matching the box's aspect ratio.
   Rebuild without the answer file (`build.mjs comp.json --name <Name>`) once the edits are in the comp. Otherwise the answer is merged again, which is harmless but slower.
10. **Screenshots:**
    ```bash
    node .claude/skills/brief-to-prototype/scripts/shots.cjs prototypes/<Name>.html <scratchpad>
    ```
    Look at both. Check spacing, cropping, line wrap and overflow. Overflow is measured in the browser, so also open the .json in the app and read its Flags panel.
11. **Deliver.** Commit `prototypes/<Name>.json/.html` and send both, plus the screenshots. Tell the user:
    - which live section each module came from;
    - what was dropped and why;
    - any remaining flags;
    - **link/button targets that still point at the source page**, which the app can't change, so they go in the build spec;
    - any image alternatives you considered.

## Gotchas
- After a restart on Render, templates re-register from `sources`. Always fill `sources`.
- A hero backed by video can't have its image swapped. Say so instead of faking it.
- Use `Bio-Matched™`, not `Bio-Matched`: removing the mark is an error flag.
- `k` indexes come from `/api/analyze` or the prompt for the *current* live page. If the live copy changes, edits go stale and are flagged, not applied.

Example run: `prototypes/School-Partners.*`, from ClickUp task 1gaax8japaz.
