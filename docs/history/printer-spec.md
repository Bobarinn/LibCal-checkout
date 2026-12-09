# LibCal Equipment Checkout — Print Sheet Chrome Extension

**Build specification for an AI coding agent**
Baylor Experiential Learning Commons — Creative Media / Equipment Checkout
Target page: `https://libcal.baylor.edu/admin/equipment/checkout`

---

## 1. Goal

Build a Manifest V3 Chrome extension that adds a **"Print Checkout Sheet"** button directly into the LibCal Check Out admin UI. When a staff member has selected (checked) one or more equipment items for checkout, clicking the button generates a printable sheet — **one sheet per patron booking** — listing the patron, the equipment, and the full component checklist ("Check Out Procedure") for each item, so staff can verify a camera bag is complete on checkout and returned complete on check-in.

The extension **reads data already rendered in the page** (DOM scraping). It does **not** call any LibCal API and does **not** submit LibCal's own checkout form. Generating a sheet is a read-only side effect.

### Scope priorities (per stakeholder)
1. **How to reliably retrieve the checkout data from the page** — most important.
2. **How to model and use that data.**
3. **How the extension integrates with / interacts with LibCal.**
4. Print-sheet visual layout is explicitly *low priority* — a clean, sensible default is fine; the stakeholder will refine styling later.

### Confirmed decisions
- **Staff name:** NOT captured programmatically. The printed sheet includes a blank `Checked out by: ______` line the staff member fills in by hand. (LibCal does not expose the logged-in staff name in the page DOM, so do not attempt to scrape it.)
- **Layout granularity:** One printed sheet per **patron booking group**. All of a single patron's selected items appear together on one sheet; if items from multiple patrons are selected, each patron gets their own sheet (page break between them).
- **No backend, no network calls, no data storage** beyond optional `chrome.storage` for user preferences.

### Explicit non-goals (future phases, do not build now)
- Auto-performing the checkout (submitting LibCal's form / POST).
- General LibCal UI improvements.
- Check-In flow (separate tab; same data model will apply later).

---

## 2. Target page & activation

| Property | Value |
|---|---|
| URL to match | `https://libcal.baylor.edu/admin/equipment/checkout*` |
| Rendering | Server-rendered HTML (Bootstrap 3 markup, Springshare LibCal). Booking cards are present in the initial DOM. |
| Location param | URL carries `?lid=<locationId>` (e.g. `lid=22441` = "Makerspace"). Filters (Category, "Show Bookings" time window, Search) reload/re-render the list. |
| Hash | Page uses `#s-lc-tab-checkout` for the active tab. |

**Activation:** Content script runs on the checkout URL. Because filtering can re-render the booking list without a full navigation in some cases, the injected button + logic must tolerate the list changing. Use a `MutationObserver` on the form container (`#s-lc-eq-coform`) to re-attach the button if it disappears and to keep working after re-renders. Also guard against double-injection (check for an existing button by a custom id before adding).

---

## 3. The LibCal DOM contract (the crux)

This is the exact structure the extension must read. **Verify each selector against the live page before relying on it** — Springshare can change markup on updates. Where a stable `data-*` attribute exists, prefer it over text parsing.

### 3.1 Container hierarchy

```
form#s-lc-eq-coform                         ← wraps the whole checkout list (method="post")
└── div.s-lc-check-in-out-row               ← ONE PER PATRON booking group  (repeats)
    ├── h2                                   ← patron header: "Full Name - email@baylor.edu (N Items )"
    │                                          (name + email + count are PLAIN TEXT — parse by regex, §5)
    └── div.s-lc-eq-itemco-cont             ← ONE PER BOOKED ITEM within that patron  (repeats)
        ├── div.thumbnail[aria-label="<Item Name>"]
        │   └── div.row
        │       ├── div.col-md-4
        │       │   └── div.caption.caption_name      ← pickup/return/booking id/location/category
        │       ├── div.col-md-2 > img.img-responsive ← item photo
        │       └── div.col-md-3                        ← details: item name + barcode/asset/serial
        │           ├── h3                              ← item name (e.g. "Lumix G7")
        │           └── p                               ← barcode / asset / serial block
        ├── div.alert.alert-info                        ← "Check Out Procedure:" component list
        └── div.s-lc-eq-checkoutcb#eid_<eid>_<itemId>   ← contains the checkbox
            └── div.checkbox > label > input.s-lc-eq-co-cb
```

> **Grouping rule:** A `div.s-lc-check-in-out-row` = one patron. Its first `<h2>` is the patron header; every `div.s-lc-eq-itemco-cont` that is a **direct child** of that row belongs to that patron. This is the natural unit for "one sheet per patron booking."
>
> Note a single patron row can contain items from **more than one booking ID** (different pick-up dates). If you want strictly one sheet per *booking* rather than per *patron*, sub-group the patron's items by `bookingId` (see §4). Per the confirmed decision, per-patron is the default; make the grouping key a single constant so it's easy to switch.

### 3.2 The checkout checkbox — the selection signal

Each checkable item has:

```html
<input type="checkbox"
       class="s-lc-eq-co-cb"
       id="swap_cb_9000101"
       data-orig="231801|9000101"
       name="eid_231801"
       value="231801|9000101|0">
```

- **`class="s-lc-eq-co-cb"`** — this is THE selector for "mark item for checkout" checkboxes. (Do **not** confuse with `#s-lc-all-locations`, the "Search All Locations" checkbox, which also exists on the page.)
- **`value`** = `"<eid>|<bookingItemId>|<swapFlag>"` → e.g. `231801|9000101|0`
  - `eid` (231801): equipment instance / asset id
  - `bookingItemId` (9000101): the reservation line-item id — **matches `data-id` in the caption (§3.4) and the container id `#eid_<eid>_<bookingItemId>`**
  - `swapFlag` (0): 0 = normal; non-zero indicates a swapped item (staff used "Swap item"). Treat any non-zero as "swapped" for display; exact semantics unconfirmed — verify if swap handling matters.
- **`data-orig`** = `"<eid>|<bookingItemId>"` — the original eid|itemId before any swap.
- **`name`** = `eid_<eid>`.

**"Selected for checkout" = `input.s-lc-eq-co-cb:checked`.** The extension reads these; it never toggles LibCal's own submit.

### 3.3 Item details column (`div.col-md-3`)

```html
<div class="col-md-3">
  <h3>Lumix G7</h3>
  <p>
    <strong> Barcode: </strong> 103110204<br>
    <strong> Asset Number: </strong> Lumix G7 04<br>
    <strong> Serial Number: </strong> WE2DF006513<br>
  </p>
  ... "Swap item" link ...
</div>
```

- **Item name:** `div.thumbnail[aria-label]` (cleanest) **or** the `<h3>` inside `.col-md-3`.
- **Barcode / Asset Number / Serial Number:** each is a **text node immediately following** its `<strong>` label, inside a `<p>`. Extraction helper: iterate the `<strong>` elements, match the label text, take `strong.nextSibling.textContent.trim()`. (`Serial Number` can be the literal string `NA`.)

### 3.4 Caption block (`div.caption.caption_name`) — booking metadata

```html
<div class="caption caption_name">
  <strong> Pick up: </strong> 2:00pm Thursday, August 27, 2026 <br>
  <strong> Return: </strong>
     <a class="s-lc-booking-edit-date" data-id="9000101" data-bookid="b00c00000001"> 10:00pm Thursday, August 27, 2026 </a><br><br>
  <strong> Booking ID: </strong>
     <a class="s-lc-view-booking" data-bookid="b00c00000001"> b00c00000001 </a>
     <a class="s-lc-eq-copybooking" data-bookid="b00c00000001"> ...Copy... </a>
  <br> <strong> Location: </strong> Makerspace
  <br> <strong> Category: </strong> AV Equipment
</div>
```

**Prefer data attributes over text parsing here:**
- **`bookingId`** ← `a.s-lc-view-booking[data-bookid]` (or any `[data-bookid]` in the item), value e.g. `b00c00000001`.
- **`bookingItemId`** ← `a.s-lc-booking-edit-date[data-id]` (e.g. `9000101`) — cross-checks the checkbox `value`'s middle field.
- **Pick up / Return / Location / Category** ← text after the matching `<strong>` label (same helper as §3.3). Return time is inside an `<a>`, so read the `<a>` text (or the strong's `nextElementSibling`).

### 3.5 Check Out Procedure (the component checklist — the whole point)

```html
<div class="alert alert-info">
  <strong> Check Out Procedure: </strong>
  Camera Body, Body Cap, 14-42mm Lens, 45-150mm Lens, Front Lens Cap 2x, Rear Lens Cap 2x,
  Lens Hood 2x, Battery 2x, Charging Dock, Charger Cable, USB Connection Cable,
  Shoulder Strap, Hot Shoe Cover, 64GB SD Card
</div>
```

- Selector: within each `div.s-lc-eq-itemco-cont`, `div.alert.alert-info`.
- Value: the container's text minus the `Check Out Procedure:` label.
- **Split into individual components on commas** → array of strings. Each becomes one tick-box row on the printed sheet. Preserve quantity suffixes exactly as written (e.g. `Battery 2x`, `Rear Lens Cap 2x`). Do not further parse quantities unless asked — keep the string verbatim so the physical checklist matches the source of truth.
- Trim whitespace on each; drop empty entries.

### 3.6 Status flags / notes (capture & surface)

Inside an item, LibCal may render advisory notes as free text, observed values include:
- `Note: This item is currently checked out!`
- `Note: An earlier booking exists today!`

Capture any `Note:` text in the item and include it on the sheet (and consider a visible warning), because it materially affects whether the item should actually go out. Selector: search the item's text for a node starting with `Note:` (e.g. an element whose `textContent` matches `/^\s*Note:/`). Treat as best-effort.

---

## 4. Data model

```ts
interface ComponentItem {
  label: string;          // verbatim, e.g. "Front Lens Cap 2x"
}

interface EquipmentItem {
  eid: string;            // "231801"  (from checkbox value field 1)
  bookingItemId: string;  // "9000101" (checkbox value field 2 == caption data-id)
  swapFlag: string;       // "0" | other
  name: string;           // "Lumix G7"
  barcode: string;        // "103110204"
  assetNumber: string;    // "Lumix G7 04"
  serialNumber: string;   // "WE2DF006513" | "NA"
  checkoutProcedure: ComponentItem[];
  notes: string[];        // ["This item is currently checked out!", ...]
  imageUrl?: string;      // from img.img-responsive (optional on sheet)
}

interface BookingMeta {
  bookingId: string;      // "b00c00000001"
  pickUp: string;         // "2:00pm Thursday, August 27, 2026"
  return: string;         // "10:00pm Thursday, August 27, 2026"
  location: string;       // "Makerspace"
  category: string;       // "AV Equipment"
}

interface PatronSheet {
  patronName: string;     // "Taylor Brooks"
  patronEmail: string;    // from mailto link
  bookings: {             // grouped by bookingId within the patron (a patron row may span bookings)
    meta: BookingMeta;
    items: EquipmentItem[];
  }[];
}
```

**Sheet unit = `PatronSheet`** (one printed sheet each). Within it, items are grouped by `bookingId` so pick-up/return times are correct per group even if a patron has two bookings selected.

---

## 5. Extraction algorithm

```
1. Query all selected checkboxes:   document.querySelectorAll('input.s-lc-eq-co-cb:checked')
2. If none selected → show a friendly inline message ("Select at least one item first") and stop.
3. For each checked checkbox:
   a. item   = checkbox.closest('.s-lc-eq-itemco-cont')
   b. row    = checkbox.closest('.s-lc-check-in-out-row')
   c. Parse EquipmentItem from `item` (§3.3, §3.5, §3.6) and BookingMeta (§3.4).
   d. Parse patron identity from `row`'s <h2> (name = text before " - "; email = mailto link).
4. Group results:  patronEmail → PatronSheet;  then bookingId → booking group.
5. Render one printable section per PatronSheet, page-break-after between them.
6. Trigger print (see §7).
```

### Robust field helpers (implement once, reuse)

```js
// Text immediately following a <strong>Label:</strong> within a scope element.
function valueAfterLabel(scope, labelText) {
  const strong = [...scope.querySelectorAll('strong')]
    .find(s => s.textContent.trim().toLowerCase().startsWith(labelText.toLowerCase()));
  if (!strong) return '';
  // value may be a text node OR wrapped in an <a> (e.g. Return, Booking ID)
  let n = strong.nextSibling;
  while (n && n.nodeType === Node.TEXT_NODE && !n.textContent.trim()) n = n.nextSibling;
  if (!n) return '';
  return (n.textContent || '').trim();
}

function parseCheckbox(cb) {
  const [eid, bookingItemId, swapFlag] = (cb.value || '').split('|');
  return { eid, bookingItemId, swapFlag };
}

function parseProcedure(item) {
  const alert = item.querySelector('.alert.alert-info');
  if (!alert) return [];
  const raw = alert.textContent.replace(/^\s*Check Out Procedure:\s*/i, '');
  return raw.split(',').map(s => s.trim()).filter(Boolean).map(label => ({ label }));
}

function parseBookingId(item) {
  const a = item.querySelector('[data-bookid]');
  return a ? a.getAttribute('data-bookid') : '';
}

function parsePatron(row) {
  const h2 = row.querySelector('h2');
  const text = h2 ? h2.textContent.replace(/\s+/g, ' ').trim() : ''; // "Name - email (N Items )"
  // Email is plain TEXT in the h2 (NOT a mailto link on this install) — parse by regex.
  const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.\w+/);
  const email = emailMatch ? emailMatch[0] : '';
  const name = text.split(' - ')[0].trim();
  const countMatch = text.match(/\((\d+)\s*Items?\s*\)/i);
  const itemCount = countMatch ? parseInt(countMatch[1], 10) : null;
  return { name, email, itemCount };
}
```

### Edge cases to handle
- **No selection** → message, no print.
- **Serial `NA`** → print as-is (don't blank it).
- **Multiple bookings per patron** → sub-group by `bookingId`; show each group's pick-up/return.
- **Swapped items** (`swapFlag !== '0'` or `data-orig` differs) → optionally badge "SWAPPED"; still print current asset details.
- **Notes present** → surface prominently; these often mean the item should not go out.
- **List re-rendered after filtering** → MutationObserver re-attaches button; extraction always re-queries live DOM at click time (never cache stale item references).
- **`.alert-info` missing** (item has no defined procedure) → render item with an empty checklist and a note "No checkout procedure defined."

---

## 6. Extension architecture (Manifest V3)

```
libcal-checkout-printer/
├── manifest.json
├── src/
│   ├── content.js        // injects button, orchestrates extraction on click
│   ├── extract.js        // pure DOM→data functions (§5); unit-testable
│   ├── sheet.js          // data→printable HTML string, opens print window (§7)
│   └── button.css        // styling for the injected button (match Bootstrap 3 .btn)
└── icons/ ...
```

### manifest.json (essentials)
```json
{
  "manifest_version": 3,
  "name": "ELC LibCal Checkout Sheet Printer",
  "version": "0.1.0",
  "description": "Generates printable equipment checkout sheets from the LibCal checkout page.",
  "permissions": [],
  "host_permissions": ["https://libcal.baylor.edu/*"],
  "content_scripts": [{
    "matches": ["https://libcal.baylor.edu/admin/equipment/checkout*"],
    "js": ["src/extract.js", "src/sheet.js", "src/content.js"],
    "css": ["src/button.css"],
    "run_at": "document_idle"
  }]
}
```
- No `tabs`, `scripting`, or broad host permissions needed — a plain content script on the one URL is enough for v1. (`activeTab`/`scripting` only if you later move to a popup-driven flow.)
- Printing uses `window.print()` on a generated document, so **no `downloads` permission** is required.

---

## 7. UI integration with LibCal

### 7.1 Where to inject the button
LibCal's own controls at the bottom of the list:
- `button#s-lc-eq-cosubbtn.btn.btn-primary` — "Check Out / Pick Up Selected Items" (LibCal's real checkout — **do not trigger**).
- `button#s-lc-eq-cocabtn.btn.btn-default.pull-right` — "Select/Deselect All".

**Inject the "Print Checkout Sheet" button next to these**, e.g. immediately after `#s-lc-eq-cosubbtn`, styled `class="btn btn-info"` so it fits the Bootstrap 3 theme. Give it a unique id (e.g. `id="elc-print-sheet-btn"`) and check for that id before injecting to avoid duplicates.

### 7.2 Critical: don't submit LibCal's form
The list lives inside `form#s-lc-eq-coform` (`method="post"`). A `<button>` inside a form defaults to `type="submit"`.
- Set the injected button `type="button"`, **or** append it outside the form, **or** call `event.preventDefault()` in the handler.
- The handler must **only read** the DOM and open the print view. It must never click `#s-lc-eq-cosubbtn`, never call `form.submit()`, and never POST.

### 7.3 Click handler flow
```js
btn.addEventListener('click', (e) => {
  e.preventDefault();
  const sheets = extractSelectedSheets();     // §5
  if (!sheets.length) { showInlineNotice('Select at least one item to print.'); return; }
  openPrintWindow(renderSheetsHtml(sheets));  // §7.4
});
```

### 7.4 Generating the printable output
Recommended: build a self-contained HTML string and open it in a new window, then print.
```js
function openPrintWindow(html) {
  const w = window.open('', '_blank');
  w.document.open();
  w.document.write(html);   // full <!doctype html> doc with inline <style>
  w.document.close();
  w.focus();
  // call w.print() after images/load settle:
  w.onload = () => w.print();
}
```
- Alternative if pop-ups are blocked: inject a hidden `<iframe>`, write into it, call `iframe.contentWindow.print()`. Provide this as a fallback.
- Use CSS `@media print` and `.patron-sheet { page-break-after: always; }` so each `PatronSheet` prints on its own page.
- Keep all CSS inline in the generated document (the print window has no access to the extension's CSS file).

### 7.5 Suggested sheet content (layout is low-priority; this is a sensible default)
Per `PatronSheet`:
- Header: Patron name + email; date printed; blank `Checked out by: __________` and `Checked in by: __________` lines.
- Per booking group: Booking ID, Pick up, Return, Location, Category.
- Per item: name, barcode, asset #, serial #; any `Note:` flags highlighted.
- **Check Out Procedure as a checklist**: render each component as a row with an empty checkbox `☐` (two columns — one for check-out tick, one for check-in tick — so the same sheet verifies return). Keep component labels verbatim.

---

## 8. Testing checklist
- [ ] Button appears on the checkout page and matches LibCal's styling.
- [ ] Clicking with **nothing selected** shows a notice, prints nothing, and does **not** submit the form.
- [ ] Selecting items across **one patron / multiple items** → single sheet, all items, correct procedures.
- [ ] Selecting items across **multiple patrons** → one sheet per patron, page breaks correct.
- [ ] A patron with **two bookings** selected → items sub-grouped by Booking ID with correct pick-up/return each.
- [ ] Barcode / Asset / Serial (including `NA`) extracted correctly.
- [ ] `Check Out Procedure` splits into the exact component list, quantities preserved.
- [ ] `Note:` flags surfaced on the sheet.
- [ ] After changing the **Category / Show Bookings** filter (list re-renders), the button still works and reads fresh data.
- [ ] Confirm the extension never issues a network request to LibCal and never triggers `#s-lc-eq-cosubbtn`.
- [ ] Unit tests for `extract.js` using a saved HTML fixture of the checkout page (see §9).

---

## 9. Notes for the agent
- **Capture a DOM fixture first.** Save the checkout page HTML (or the `#s-lc-eq-coform` outerHTML) as a test fixture and write `extract.js` against it with jsdom. This decouples parsing logic from the live site and makes selector regressions obvious.
- **Selectors are Springshare-controlled.** Wrap every selector in the helper layer (§5); if a selector returns nothing, fail soft (skip the field, log a console warning namespaced `[ELC-Printer]`) rather than throwing and breaking the page.
- **Read-only guarantee.** The entire feature is observation + a print window. No LibCal state is mutated. Preserve this invariant in review.
- **Reference values seen live (for test fixtures):** checkbox `value="231801|9000101|0"`, `data-orig="231801|9000101"`, `data-bookid="b00c00000001"`, procedure `"Camera Body, Body Cap, 14-42mm Lens, 45-150mm Lens, Front Lens Cap 2x, Rear Lens Cap 2x, Lens Hood 2x, Battery 2x, Charging Dock, Charger Cable, USB Connection Cable, Shoulder Strap, Hot Shoe Cover, 64GB SD Card"`.

## 10. Appendix — selector quick-reference

| Data | Selector (scope) | How to read |
|---|---|---|
| Selected items | `input.s-lc-eq-co-cb:checked` (document) | iterate |
| Item container | `.closest('.s-lc-eq-itemco-cont')` from checkbox | scope for item fields |
| Patron group | `.closest('.s-lc-check-in-out-row')` from checkbox | scope for patron |
| Patron name/email | `row > h2` (email is plain TEXT, parse by regex — not a mailto link) | name = text before " - " |
| Item name | `.thumbnail[aria-label]` or `.col-md-3 > h3` | attribute / text |
| Barcode | `<strong>Barcode:</strong>` in `.col-md-3 p` | `strong.nextSibling` text |
| Asset number | `<strong>Asset Number:</strong>` | `strong.nextSibling` text |
| Serial number | `<strong>Serial Number:</strong>` | `strong.nextSibling` text (may be `NA`) |
| Booking ID | `[data-bookid]` in item | attribute value |
| Booking item ID | `a.s-lc-booking-edit-date[data-id]` / checkbox value field 2 | attribute value |
| Pick up | `<strong>Pick up:</strong>` in `.caption_name` | value after label |
| Return | `<strong>Return:</strong> a` in `.caption_name` | `<a>` text |
| Location | `<strong>Location:</strong>` in `.caption_name` | value after label |
| Category | `<strong>Category:</strong>` in `.caption_name` | value after label |
| Check Out Procedure | `.alert.alert-info` in item | text minus label, split on `,` |
| Notes | text node matching `/^\s*Note:/` in item | capture string |
| LibCal checkout btn (DO NOT trigger) | `#s-lc-eq-cosubbtn` | — |
| Select/Deselect All | `#s-lc-eq-cocabtn` | inject beside |
| Wrapping form | `#s-lc-eq-coform` | MutationObserver target |

---

## 11. Feature 2 — Collapsible patron booking groups (highest-priority UX fix)

**Problem:** LibCal lists every patron's items in one long flat column, so it's hard to tell where one patron's booking ends and the next begins.

**Goal:** Turn each patron group into a **distinct, collapsible card** (accordion). Staff see a compact list of patron headers and expand one at a time. This is an in-page DOM enhancement layered on top of LibCal — the same content script as Feature 1, sharing the extraction helpers (§5).

### 11.1 What the DOM already gives us (verified live)
- Each patron group is exactly one `div.s-lc-check-in-out-row`.
- Its direct children are: **one `<h2>` (patron header) followed by N `div.s-lc-eq-itemco-cont` item cards** — nothing else interleaved. Confirmed across all rows, e.g. `H2 , ITEM , ITEM , ITEM`.
- The page **already loads jQuery 3.7.1 and Bootstrap 3 collapse** (`$.fn.collapse` present). You may reuse it, but a **self-contained vanilla toggle is recommended** (see 11.3) so the feature doesn't break if Springshare upgrades their JS.

### 11.2 The transform (non-destructive — this is critical)
For each un-processed row, restructure into a header + collapsible body **by MOVING the existing nodes**, never removing or cloning them:

```
div.s-lc-check-in-out-row[data-elc-enhanced="1"]
├── div.elc-group-header  (role="button" tabindex="0" aria-expanded="true")
│     ├── span.elc-chevron           ← ▸ / ▾ rotates
│     ├── (the original <h2>, moved in unchanged)
│     ├── span.elc-count-badge        ← "6 items"  /  "2 of 6 selected"
│     └── span.elc-warn-badge         ← shown only if any item has a Note: flag
└── div.elc-group-body   (id="elc-body-<key>", the collapsible region)
      ├── div.s-lc-eq-itemco-cont     ← moved in, UNTOUCHED (checkboxes intact)
      └── ...
```

**Why moving (not removing) matters:** collapsing must hide with `display:none`, **not** detach from the DOM. LibCal's real "Check Out Selected Items" submits `form#s-lc-eq-coform`; a checked checkbox that is merely `display:none` (collapsed) **still submits**. If you instead removed collapsed items from the DOM, a staffer who checks items, collapses the group, then clicks LibCal's checkout would silently lose those items. So: keep every original node inside the form; toggle visibility only.

**Idempotency:** stamp `row.dataset.elcEnhanced = '1'` and skip rows already stamped. The item cards keep all their original ids/classes/checkboxes so Feature 1 and LibCal both keep working.

### 11.3 Toggle mechanism (recommended: vanilla, self-contained)
```js
function toggleGroup(row, open) {
  const body = row.querySelector('.elc-group-body');
  const header = row.querySelector('.elc-group-header');
  const isOpen = open ?? row.classList.contains('elc-collapsed'); // if not forced, invert
  row.classList.toggle('elc-collapsed', !isOpen);
  header.setAttribute('aria-expanded', String(isOpen));
  groupState.set(patronKey(row), isOpen);  // persist (11.5)
}
```
```css
.elc-collapsed > .elc-group-body { display: none; }
.elc-group-header { cursor: pointer; display: flex; align-items: center; gap: .5rem;
  padding: .6rem .9rem; border-radius: 6px 6px 0 0; }
/* distinct card per patron */
.s-lc-check-in-out-row[data-elc-enhanced] { border: 1px solid #d0d7de; border-radius: 8px;
  margin-bottom: 14px; box-shadow: 0 1px 3px rgba(0,0,0,.08); overflow: hidden; }
.elc-group-header:hover { background: #f2f6fb; }
.elc-chevron { transition: transform .15s; }
.elc-collapsed .elc-chevron { transform: rotate(-90deg); }
```
- Bind `click` on `.elc-group-header`; also `keydown` for Enter/Space (accessibility).
- Do **not** toggle when the click target is an interactive element inside the header (guard: `if (e.target.closest('a,button,input')) return;`).

> **Bootstrap alternative (optional):** give the body `class="collapse in"` + `id`, and the header `data-toggle="collapse" data-target="#<id>"`. Fewer lines, but couples to LibCal's bundled JS — only use if you accept that risk.

### 11.4 Richer, scannable headers
Pull from the group's items (helpers in §5) to make each header self-describing while collapsed:
- **Patron name** (prominent) + **email** (muted) — reuse the original `<h2>` content.
- **Item count badge** — from `parsePatron().itemCount` or the number of item cards.
- **Pick-up / return summary** — from the first item's caption (§3.4): e.g. "Pick up Thu Aug 27, 2:00pm".
- **Warning badge** — if ANY item in the group has a `Note:` (e.g. "currently checked out", "earlier booking exists"), show a red/amber badge on the header so staff catch it without expanding.
- **Live selection count** — "2 of 6 selected", updated on checkbox `change` (delegate a listener on the form). Lets staff see a collapsed group still has items marked.

### 11.5 Global controls & default state
- Add **"Expand all" / "Collapse all"** buttons near the top of the list (or beside `#s-lc-eq-cocabtn`). They iterate rows calling `toggleGroup(row, true/false)`.
- **Default on load:** collapse all (show just headers) — matches the "collapsed, then opened one by one" workflow. Make this a preference in `chrome.storage.sync` (`defaultCollapsed: true`).
- Keep the Feature-1 "Print Checkout Sheet" button here too; collapsed state does not affect extraction (it reads `:checked` regardless of visibility).

### 11.6 Surviving re-renders (filters/search)
Changing **Category / Show Bookings / Search** re-renders the list, wiping your enhancements.
- Run `enhanceGroups()` on load, then on every relevant mutation via a **`MutationObserver` on `#s-lc-eq-coform`** (childList, subtree; debounce ~100ms). `enhanceGroups()` is idempotent (11.2).
- **Persist open/closed state** in a module-level `Map` keyed by a stable `patronKey(row)` — use the patron **email** (or the group's first `bookingId`). After re-enhancing, restore each group's state from the Map. (Re-render creates fresh nodes, so you can't rely on DOM state surviving.)

### 11.7 Safety invariants (same as Feature 1)
- Never remove item nodes from the form; never alter checkboxes, ids, names, or values.
- Never trigger `#s-lc-eq-cosubbtn` or POST the form; the enhancement is presentation-only.
- Fail soft: if a row doesn't match the expected `H2 + ITEM…` shape, leave it untouched and log `[ELC-Printer]`.

### 11.8 File additions
Add `src/accordion.js` (the `enhanceGroups`, `toggleGroup`, `patronKey`, observer setup) and load it in `content_scripts.js` order before `content.js`. Extend `button.css` (or add `src/enhance.css`) with the styles above. No new permissions required.

### 11.9 Testing additions
- [ ] Each patron becomes one visually distinct card; headers list name, email, item count.
- [ ] Click header (and Enter/Space) toggles; chevron rotates; `aria-expanded` updates.
- [ ] Expand all / Collapse all work; default-collapsed preference respected.
- [ ] A group with a `Note:` item shows the warning badge while collapsed.
- [ ] Check items, collapse the group, then click LibCal's real checkout → collapsed items **still submit** (proves display:none, not detach).
- [ ] Change a filter (list re-renders) → cards reappear and previously-open groups stay open.
- [ ] Print Checkout Sheet still reads all `:checked` items regardless of collapse state.

---

## 12. Fetching cross-page data (e.g. item status) without navigating

Sometimes a value the printout needs lives on a *different* LibCal page —
e.g. equipment status at `/admin/equipment/item/<eid>/status`. Because that
page is **same-origin** (`libcal.baylor.edu`) and behind the **same staff
login**, the extension can fetch it in the background; the session cookie is
sent automatically. (Verified live: a `fetch()` of an item/status URL returns
`200` authenticated HTML, no login redirect.)

You already have the `eid` per item — it's field 1 of the checkbox `value`
(`<eid>|<bookingItemId>|<swapFlag>`), so build the URL as
`/admin/equipment/item/${eid}/status`.

### 12.1 Do the fetch in the background service worker (important)
A content script's `fetch` runs in the **page's** context and is subject to
LibCal's Content-Security-Policy (`connect-src`), which may block it. The
background service worker is **not** bound by page CSP — only by the
extension's `host_permissions`. So route the request through the worker.

`manifest.json` additions:
```json
{
  "host_permissions": ["https://libcal.baylor.edu/*"],
  "background": { "service_worker": "src/background.js" }
}
```

`src/background.js`:
```js
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'fetchItemStatus') {
    fetch(`https://libcal.baylor.edu/admin/equipment/item/${encodeURIComponent(msg.eid)}/status`,
          { credentials: 'include' })
      .then(async res => sendResponse({ ok: res.ok, redirected: res.redirected, html: await res.text() }))
      .catch(err => sendResponse({ ok: false, error: String(err) }));
    return true; // keep the message channel open for the async response
  }
});
```

`src/content.js` (or extract.js):
```js
const statusCache = new Map(); // eid -> parsed status

async function getItemStatus(eid) {
  if (statusCache.has(eid)) return statusCache.get(eid);
  const resp = await chrome.runtime.sendMessage({ type: 'fetchItemStatus', eid });
  if (!resp || !resp.ok || resp.redirected) {           // redirected => session likely expired
    return null;                                         // caller prints "status unavailable"
  }
  const doc = new DOMParser().parseFromString(resp.html, 'text/html'); // parse, do NOT inject live
  const status = extractStatusFromDoc(doc);             // define selector per 12.3
  statusCache.set(eid, status);
  return status;
}

// Fetch statuses for all selected items in parallel:
const statuses = await Promise.all(selectedEids.map(getItemStatus));
```

### 12.2 Safety / correctness rules
- **Parse with `DOMParser`**, never `innerHTML` into the live page (avoids executing the fetched page's scripts).
- **GET only** — never POST or mutate through this path.
- **Handle session expiry:** if `res.redirected` is true or the HTML looks like a login page, degrade gracefully (print "status unavailable") rather than scraping garbage.
- **Cache by `eid`** and add a timeout; don't refetch on reprint.
- **Rate:** batch with `Promise.all`, but if printing many items, cap concurrency (e.g. 5 at a time) to be polite to the server.

### 12.3 VERIFY FIRST: is the status static HTML or JS-loaded?
When this spec was written, a raw fetch of an item/status page returned HTML
that did **not** contain plain "Available / Checked Out" text (it did contain
the item's "Active/Inactive" setting). That suggests the availability/status
may be rendered by client-side JS (e.g. a calendar/grid) rather than sitting
in the initial HTML.

**Before building 12.1's `extractStatusFromDoc`, confirm where the status
actually lives:**
1. Open `/admin/equipment/item/<eid>/status` in the browser, DevTools → Network.
2. If the status appears only after an XHR/fetch, note that **JSON/feed
   endpoint** and fetch *it* directly instead of scraping HTML — cleaner and
   more stable. Add its URL pattern to this spec.
3. If the status is in the initial HTML, pin the exact selector and put it in
   `extractStatusFromDoc`.

Either way the transport in 12.1 is the same; only the parse target changes.
