# LibCal Extension — Breakage Fix (Bootstrap 3 → 5 migration)

> Diagnosis written at the time of the break (inspected 2026-09-30) and used to fix
> the extension in version 0.4.3+. Kept as history: it explains why `CLAUDE.md`
> forbids selecting on Bootstrap classes. Two corrections found while fixing:
> `col-md-*` classes did survive in Bootstrap 5 (the code no longer relies on them
> anyway), and item photos moved from `img.img-responsive` to `img.img-fluid`.
> The real markup before and after is in `docs/libcal-reference/`.

Page: `https://libcal.baylor.edu/admin/equipment/checkout`

## TL;DR — what happened

Springshare upgraded LibCal's admin UI from Bootstrap 3 to Bootstrap 5. The extension's
injection still worked (its toolbar `#elc-group-toolbar` with buttons `elc-select-all`,
`elc-clear-sel`, `elc-expand-all`, `elc-collapse-all`, `elc-print-sheet-btn-top` were all
present, and it tagged the filter nav `.elc-filter-nav`). What broke is that several
selectors keyed on Bootstrap 3 class names that no longer exist.

Stable hooks survived (element ids, `s-lc-*` semantic classes, `data-*` attributes,
`<h2>`/`<h3>`/`<strong>` tags). The fix is to re-point the broken selectors at those stable
hooks and stop depending on Bootstrap layout classes.

Evidence from the live page: `.s-lc-check-in-out-row` → 0 found; `.s-lc-eq-checkoutcb` → 0;
`.thumbnail[aria-label]` → 0; `.navbar-default` → 0. But `.s-lc-eq-itemco-cont` → 9,
`input.s-lc-eq-co-cb` → 9, `.alert-info` → 9, `.s-lc-swap-item` → 9, `[data-bookid]` → 27,
`#s-lc-eq-coform`, `#s-lc-eq-cosubbtn`, `#s-lc-eq-cocabtn`, `#gid` all still present. Item
wrappers are now `div.vstack.gap-2.mb-3` (BS5 utilities); checkboxes now also carry
`form-check-input`; the filter bar is now `nav.navbar.navbar-expand-md.bg-body-tertiary`.

## Broken selectors → fixes

### 1. Patron group wrapper `.s-lc-check-in-out-row` → GONE (biggest break)

Was the per-patron container (breaks BOTH the print grouping and the accordion). Now
rendered as `div.vstack.gap-2.mb-3`, but do not hard-code `vstack` — it's a utility class
that can change again. Use a structural, framework-agnostic rule: a patron group = a direct
child of the form that contains both an `<h2>` and item(s).

```js
// All patron groups:
function patronGroups() {
  return Array.from(document.querySelectorAll('#s-lc-eq-coform > *'))
    .filter(el => el.querySelector('h2') && el.querySelector('.s-lc-eq-itemco-cont'));
}
// The group an item belongs to (replaces item.closest('.s-lc-check-in-out-row')):
function patronGroupOf(item) {
  let el = item;
  while (el.parentElement && el.parentElement.id !== 's-lc-eq-coform') el = el.parentElement;
  return el; // the form's direct child = the patron group
}
```

Verified: 6 groups, each with an `<h2>` + 1–2 items (9 items total).

*(As implemented: `patronGroupOf` = nearest ancestor of the item holding exactly one
`<h2>`, which also survives a future extra wrapper. See `src/extract.js`.)*

### 2. Checkbox container `.s-lc-eq-checkoutcb` → GONE

The div is now BS5-classed (`d-flex bg-body-tertiary border rounded-3 …`). The stable hook
survived: the id pattern `#eid_<eid>_<itemId>` (e.g. `#eid_231923_9000001`).

```js
document.querySelectorAll('[id^="eid_"]');
// per item: item.querySelector('[id^="eid_"]')
```

### 3. Item name `.thumbnail[aria-label]` → GONE

The `aria-label` moved to the card wrapper `div.card.shadow.p-2[aria-label]`. The `<h3>`
still holds the name too. Use h3 first (most stable), aria-label as fallback.

### 4. BS3 grid columns `.col-md-4 / .col-md-2 / .col-md-3`

Any extraction that navigated by column will break. Re-point field extraction at labels and
semantic elements that survived, never at grid classes:

- Barcode / Asset / Serial: find the `<strong>` whose text is the label, read the text after it.
- Pick up / Return / Location / Category: from `.caption_name` (survived).
- Booking ID + booking item id: `[data-bookid]` and `[data-id]` (survived).
- Checkout procedure: `.alert-info` (survived).

### 5. Filter bar `.navbar.navbar-default` → `.navbar` (BS5)

Now `nav.navbar.navbar-expand-md.bg-body-tertiary.border.rounded-3.py-3.mb-3`.

### 6. Swap modal — mostly intact, two BS5 conventions changed

`#dialog` present (class now `modal fade show`), `#replacementItemId` present with ~120
options in the same format `"<Name> (BC <barcode>)" => value=<eid>`, `#modalbtn` and
`#modalbtnc` present. But:

- Visible-modal class: BS3 `.modal.in` → BS5 `.modal.show`.
- Dismiss attribute: BS3 `data-dismiss="modal"` → BS5 `data-bs-dismiss="modal"`
  (same for `data-toggle` → `data-bs-toggle`).
- `selectpicker`: don't rely on `$('#replacementItemId').selectpicker('val', …)` — set the
  native value and dispatch `change`. The `<select>` is the source of truth.

*(Found later: BS5 LibCal wraps the select in bootstrap-multiselect, whose own dropdown
button must be hidden too; and LibCal's dialog sometimes stays open after a successful
swap, so the extension closes it once the refreshed list shows the new unit.)*

### 7. Checkbox class — no change needed

`input.s-lc-eq-co-cb` survived (now also has `form-check-input`).

## The real lesson — harden against the next redesign

This break happened because selectors leaned on Bootstrap classes, which are styling, not
structure, and Springshare swaps frameworks. Depend ONLY on stable hooks:

- **Prefer:** element ids (`#s-lc-*`, `#eid_*`, `#gid`, `#q`, `#modalbtn`), `s-lc-*`
  semantic classes, `data-*` attributes (`data-bookid`, `data-id`), semantic tags (`h2`,
  `h3`, `strong`), and structural relationships.
- **Avoid:** `thumbnail`, `col-md-*`, `navbar-default`, `vstack`, `gap-*`, `mb-*`, `card`,
  `form-check*`, `rounded-3`, `bg-body-tertiary`, `d-flex`, `.in`/`.show`, and any other
  Bootstrap class — BS3 and BS5 names alike.

Add a startup self-check so the next change surfaces loudly instead of silently breaking,
with a small non-blocking banner when a required selector is missing. *(Implemented:
`checkMarkup` in `src/extract.js`, banner in `src/content.js`.)*

Keep a saved HTML fixture of the checkout page (and the loaded swap modal) and refresh it
whenever LibCal changes. *(Implemented: `docs/libcal-reference/` + `npm run sanitize-page`,
tested by `tests/libcal-reference.test.js`.)*
