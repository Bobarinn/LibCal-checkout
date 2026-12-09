# LibCal Checkout — notes for Claude

Chrome extension (Manifest V3, plain JS, no build step) used by Baylor Makerspace and
Studios staff on one page only: `https://libcal.baylor.edu/admin/equipment/checkout`.
The maintainer is library staff, not a developer: explain changes in plain language,
and verify things yourself rather than asking them to.

## Layout

- `libcal-checkout-printer/` — the extension (this is the folder Chrome loads).
  - `src/extract.js` — reads LibCal's DOM into data. Shared selectors live here
    (`FORM_SEL`, `ITEM_SEL`, `patronGroupOf`, `patronGroups`, `checkMarkup`).
  - `src/accordion.js` — collapsible patron groups, selection, item-card layout.
  - `src/swap.js` — unit picker + driving LibCal's Swap modal.
  - `src/sheet.js` — the printed Checkout & Return sheet (HTML + print CSS).
  - `src/content.js` — boots everything, MutationObserver, self-check banner.
  - `src/equipment-catalog.js` — GENERATED from `data/Makerspace_Equipment.csv`
    by `npm run catalog`. Never hand-edit the data line.
  - `tests/` — node:test + jsdom. `tests/fixture.js` holds synthetic LibCal markup in
    two layouts (`bs5` = current page, `bs3` = pre-Sep-2026) with fake people only.
- `docs/libcal-reference/` — REAL LibCal markup (sanitized): the checkout page before
  (Bootstrap 3) and after (Bootstrap 5) the Sep 2026 redesign, and the Swap dialog.
  Read these first when touching selectors. `tests/libcal-reference.test.js` runs the
  extension against them.
- `docs/history/` — the original build specs and `2026-09-bootstrap5-breakage.md`.
  Historical: the code is the source of truth where they disagree (e.g. notes are no
  longer printed; the sheet has 5 sign-offs).
- `HANDOFF.md` — the human maintainer's guide. Keep it accurate when workflows change.

## Commands (run inside `libcal-checkout-printer/`)

- `npm install` once, then `npm test` — must pass before any release.
- `npm run package` — checks versions match, runs tests, builds `dist/libcal-checkout-<version>.zip`.
- `npm run catalog` — rebuild the equipment list from `data/Makerspace_Equipment.csv`.
- `npm run preview` — writes `preview-sheet.html` from the test fixture.
- `npm run sanitize-page -- "<saved page>.html" ../docs/libcal-reference/<name>.html` —
  make a public-safe copy of a saved LibCal page (fakes names/emails/booking IDs,
  strips nav and scripts, refuses to write if real data remains).
- Every release: bump `"version"` in BOTH `manifest.json` and `package.json`.

## Hard rules (each one learned from a real breakage)

1. **Never select on Bootstrap classes** (`col-md-*`, `thumbnail`, `card`, `vstack`,
   `d-flex`, `form-check*`, `.in`/`.show`, `btn-*`, `alert-warning`, `img-responsive`…).
   In Sep 2026 Springshare moved LibCal from Bootstrap 3 to 5 and every such selector
   broke. Use only stable hooks: ids (`#s-lc-eq-coform`, `#eid_<eid>_<itemId>`,
   `#replacementItemId`, `#modalbtn`, `#modalbtnc`), `s-lc-*` classes, `data-*`
   attributes, semantic tags (`h2` patron, `h3` item name, `strong` labels), and
   structure (a patron group = nearest ancestor of an item with exactly one `<h2>`).
   Hide or style LibCal widgets by structure too (e.g. the swap picker is "whatever
   wraps `#replacementItemId` directly under the modal body").
2. **Content scripts run in an isolated world.** Page globals (`jQuery`,
   `processSwapItem`, `bootstrap`) are NOT reachable in production; code paths that
   use them exist only for tests. DOM events are shared, so trigger LibCal by clicking
   its real buttons / dispatching native `change` events. LibCal's CSP blocks inline
   scripts, including in the print window.
3. **Don't rewrite unchanged DOM.** `content.js` re-enhances on every mutation; setting
   identical `textContent` still fires a mutation and caused an endless re-render loop.
   Write only when the value differs (see `setText` in accordion.js).
4. **Respect LibCal's own state.** LibCal hides the checkbox of an already-checked-out
   item with inline `display:none` (BS5's `d-flex !important` overrides it; our CSS
   restores it). Never leave a submit guard on LibCal's swap form after a silent swap.
5. **Patron data never enters git.** Saved LibCal pages and real printed samples live
   in gitignored folders (`libcal raw html/`, `Raw HTML Boostrap 5/`,
   `real printed samples/`). Only `npm run sanitize-page` output goes in
   `docs/libcal-reference/`. Fixtures use made-up names. The GitHub repo is public.
   Before committing, check new files for real names/emails.
6. **Print layout budget:** a booking of up to 9 items must fit on one letter page with
   all 5 sign-offs and 4–6 note lines. LibCal "Note:" advisories are not printed.

## When LibCal changes its page

1. Ask the maintainer to save the checkout page with the extension turned OFF
   (Chrome → Save as → Webpage, Complete) into a NEW gitignored folder, and to paste
   the swap dialog's HTML if swapping broke. Steps: `docs/libcal-reference/README.md`.
2. `npm run sanitize-page` it into `docs/libcal-reference/`, then diff its structure
   against the previous capture there; the self-check banner text ("Not found: …")
   names the hooks that disappeared.
3. Update selectors to new stable hooks, add the capture to
   `tests/libcal-reference.test.js` and the new layout to `tests/fixture.js` (fake data),
   keep the older captures' tests passing. Also run the real content scripts against
   the saved page in jsdom (load `manifest.json`'s script list into a JSDOM window) and
   click the toolbar buttons to confirm selection works.

## Verifying the printed sheet

Don't trust jsdom for layout. Render with real Chrome and inspect the PDF:
`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new
--virtual-time-budget=5000 --no-pdf-header-footer --print-to-pdf=out.pdf file:///…/sheet.html`
then read the PDF / count pages. Test 2, 5, 9 and 11+ item bookings.
