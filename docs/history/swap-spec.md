# LibCal Checkout — Barcode-Scan Equipment Swap (Feature spec)

**Specialized build doc for the AI coding agent.**
Extends the main extension (`libcal-checkout-printer-spec.md`). Same MV3 extension,
same checkout page. This feature is about **correcting which physical unit goes out**.

---

## 1. The problem (why this feature exists)

LibCal auto-assigns a *specific* physical unit to a booking when the reservation is
made. Example: there are 8 identical **Lumix G7** bodies (units 01–08). A patron books
"a Lumix G7"; LibCal silently pins, say, **unit 02** to that booking.

At checkout, staff physically pull a camera from the storage room. Nothing forces the
unit they grab to be the one LibCal pinned. If a staffer grabs **unit 03** but the
booking says **unit 02**, and they check out as-is, LibCal's record now disagrees with
physical reality. That mismatch is invisible at the time but causes real problems later:
if something goes missing from a unit, the trail points at the wrong patron, and
inventory can't be trusted.

**The old system got this right:** unit selection wasn't finalized at booking. At
checkout the staffer simply **scanned the barcode of the unit in their hand**, and the
system replaced whatever unit was pinned to the booking with the scanned one — fast,
one motion, no dropdown hunting. This feature recreates that flow inside LibCal.

## 2. Goal

At checkout, let a staffer **scan the barcode of the physical unit** they're sending
out; the extension reassigns the booking to that exact unit through LibCal's own swap
mechanism. Seamless: focus a field, scan, done — mirroring the old workflow. No manual
dropdown selection, no navigating away.

---

## 3. How LibCal's native "Swap item" works (verified live — the foundation)

Every booked item on the checkout page has a **"Swap item"** button
(`button.s-lc-swap-item`). Clicking it opens a modal and loads its contents over the
network. Details captured from the live admin page:

| Piece | Value |
|---|---|
| Modal element | `div#dialog.modal.fade` (Bootstrap 3 modal) |
| Modal loads via | `GET https://libcal.baylor.edu/admin/equipment/swap-item?bookingId=<bookingItemId>` |
| `bookingId` param | the **booking line-item id** (e.g. `9000103`) — same value as checkbox `value` field 2 / caption `data-id` (see main spec §3.2–3.4) |
| Replacement picker | `select#replacementItemId.selectpicker.show-tick` with `data-live-search="true"` (~139 options — all available units) |
| **Option format** | text = **`"<Item Name> (BC <barcode>)"`**, e.g. `"7artisans 7.5mm Fisheye Lens (BC 103010101)"`; option **`value` = the equipment id (eid)** e.g. `231133` |
| Confirm button | `button#modalbtn.btn.btn-primary` — label "Swap Item" |
| Cancel button | `button#modalbtnc` (also `[data-dismiss="modal"]`) |
| Submit | Clicking `#modalbtn` POSTs the chosen `replacementItemId` (LibCal reassigns the unit and refreshes) |

**The critical detail:** the barcode is embedded in each option's *text* as `(BC <barcode>)`.
That's the bridge from a physical scan to LibCal's internal equipment id.

---

## 4. Design principle — DRIVE the native modal, do NOT replicate the POST

The swap **mutates a real booking**. The safe, robust way to do it is to let LibCal
perform the mutation through its own confirmed flow, and have the extension merely
**automate the selection + confirmation** in response to a scan:

```
scan barcode
   → (ensure the native Swap modal for THIS bookingItemId is loaded)
   → find the option whose text contains "(BC <barcode>)"
   → set #replacementItemId to that option's value (the eid)
   → click LibCal's own #modalbtn ("Swap Item")
```

Do **not** hand-roll a POST to `/admin/equipment/swap-item` unless the UI-driving
approach proves impossible — replicating it is fragile (CSRF, param names, response
handling) and bypasses LibCal's own validation. The endpoint is documented in §8 only
as a fallback/reference.

Because the modal is loaded **per booking item** (the `bookingId` query param), driving
the native modal guarantees the swap targets the correct booking — the extension never
has to construct that association itself.

---

## 5. Barcode → unit matching

Build the mapping from the live `#replacementItemId` options:

```js
// Parse "(BC 103010101)" out of each option's text.
function buildBarcodeMap(selectEl) {
  const map = new Map(); // barcode -> { eid, label }
  for (const opt of selectEl.options) {
    const m = opt.textContent.match(/\(BC\s*([0-9]+)\)\s*$/i);
    if (m) map.set(m[1], { eid: opt.value, label: opt.textContent.trim() });
  }
  return map;
}

function findByBarcode(selectEl, scanned) {
  return buildBarcodeMap(selectEl).get(scanned.trim()) || null;
}
```

- The scanned barcode is the **full barcode** (e.g. `103110203`), exactly what the
  scanner emits. (The printed sheet shows only the last two digits / asset number — the
  scan uses the full code, so match on the full barcode, not the suffix.)
- **No match → do not submit.** Give clear negative feedback (red flash + optional beep)
  and let the staffer rescan.
- **Sanity guard (soft):** compare the scanned unit's model name to the booking's item
  name (main spec: item name from `.thumbnail[aria-label]`). If they differ (e.g. a
  tripod barcode scanned for a camera booking), warn before submitting — swapping to a
  *different model* is usually a mistake, though allow override for legitimate cases.

---

## 6. The scan workflow & hardware

A USB/Bluetooth barcode scanner behaves as a **HID keyboard**: on scan it "types" the
barcode digits followed by an **Enter** (carriage return) — this is the default for
virtually all scanners and matches the old system's behavior ("scan populates the number,
then it submits"). So the extension needs only a focused text input; the scanner does the
rest.

Two triggering patterns — pick per §7:
- **Enter-terminated (simplest, recommended):** listen for `keydown` Enter on the scan
  input; on Enter, read the value and run the swap. Works with default scanner config.
- **Rapid-keystroke detection (no Enter needed):** buffer keystrokes; if many arrive
  within ~50ms of each other and then a pause, treat the buffer as a scan. More complex;
  only needed if scanners are configured without an Enter suffix.

Always also allow **manual typing** into the same field (staffer types the barcode and
presses Enter) as a fallback when a scanner isn't handy.

---

## 7. UX integration (recommended: inline per-item scan)

Add a compact **"Scan to swap"** control to each item card, next to LibCal's existing
"Swap item" button (main spec §3, the second `.col-md-3`). Recommended because at
checkout the staffer is working one patron/one item at a time.

```
[ 🔦 Scan unit to assign: [ __________ ] ]   ← extension-injected, per item
```

Flow when a barcode is entered/scanned for item with `bookingItemId`:

```js
async function scanSwap(itemEl, bookingItemId, scanned) {
  // 1. Open LibCal's native swap modal for THIS item (loads options for this booking).
  itemEl.querySelector('button.s-lc-swap-item').click();

  // 2. Wait for the modal + options to populate (GET completes).
  const select = await waitFor('#replacementItemId', { timeout: 8000, minOptions: 2 });

  // 3. Match scanned barcode -> option value (eid).
  const hit = findByBarcode(select, scanned);
  if (!hit) { closeSwapModal(); feedbackError(`No unit with barcode ${scanned}`); return; }

  // 4. (Optional soft guard) confirm model matches the booking item name.
  // 5. Set the value via bootstrap-select and confirm through LibCal's own button.
  window.jQuery('#replacementItemId').selectpicker('val', hit.eid);   // BS-select present
  // fallback if needed: select.value = hit.eid; select.dispatchEvent(new Event('change',{bubbles:true}));

  document.querySelector('#modalbtn').click();   // LibCal performs the real swap
  feedbackSuccess(`Assigned ${hit.label}`);
  // 6. LibCal refreshes the item; re-run the extension's enhancers (main spec §11.6).
}
```

Helpers:
- `waitFor(selector, opts)` — poll or MutationObserver until `#replacementItemId` exists
  and has `>= minOptions` options (the modal content is loaded async by the GET).
- `closeSwapModal()` — click `#modalbtnc` to dismiss on error paths.
- Feedback: brief inline colour + text (and optional `AudioContext` beep) so the staffer
  gets a physical-world confirmation without reading closely.

**Seamlessness option:** the native modal will visibly open for a moment. To keep it
invisible, add a CSS rule to hide `#dialog` while an extension-driven scan-swap is in
flight (e.g. toggle a `body.elc-swapping` class that sets `#dialog{opacity:0}` /
`.modal-backdrop{opacity:0}`), then remove it after submit. Start WITHOUT hiding
(so behavior is observable during testing); add the hide once it's reliable.

Alternative UX (single global scan field) is possible but requires the extension to infer
which booking a scan belongs to — avoid it; per-item is unambiguous.

---

## 8. Endpoint reference (fallback/advanced only — prefer §4/§7)

If UI-driving is ever infeasible, the underlying calls (verify param names & method by
watching DevTools → Network during ONE real manual swap before relying on these):

- **Load available units:** `GET /admin/equipment/swap-item?bookingId=<bookingItemId>`
  → returns the modal HTML containing `select#replacementItemId`. You can fetch this in
  the background (main spec §12 pattern) and parse options without opening the modal.
- **Perform swap:** `POST /admin/equipment/swap-item` with (confirmed keys: `replacementItemId`;
  also send `bookingId=<bookingItemId>`). Session cookie authenticates it. **Only GET is
  side-effect-free — treat the POST as a real mutation.**

Even in the advanced path, prefer: background-GET to read options/preview the match, but
**still confirm the actual swap through the visible `#modalbtn`** so a human action stands
behind every record change.

---

## 9. Interaction with the printed sheet (minor — per stakeholder)

The printed checkout sheet shows the unit's asset number (the barcode's last two digits).
If a swap changes the unit *after* a sheet was printed, that number is stale.

Keep this light. Recommended workflow + optional nicety:
- **Recommended:** do scan-swaps **before** printing, so the sheet reflects the true unit.
  (Natural order: pull gear → scan-swap to correct units → print → hand off.)
- **Optional:** after a swap, the extension can flag that item ("unit changed since print —
  reprint or pen-correct"). Nice-to-have, not required.
- Manual pen correction on the sheet remains an acceptable fallback and needs no code.

---

## 10. Safety & correctness (this feature WRITES — unlike printing)

- **Never auto-swap on page load or on selection** — only in direct response to a staffer's
  scan/enter action.
- **Confirm every change through LibCal's own `#modalbtn`** (§4); don't silently POST.
- **Show what changed:** surface "old unit → new unit (barcode)" so the staffer can catch a
  bad scan immediately.
- **No match ⇒ no submit.** Fail loud, don't guess-select a nearby option.
- **One scan = one swap for one item.** No batch/auto-swapping across items.
- Leave LibCal's checkbox/selection state untouched; the swap only changes the assigned unit.

---

## 11. Testing checklist
- [ ] Scan field appears per item; focus/scanner Enter triggers a swap.
- [ ] Scanning the barcode of a *different unit of the same model* reassigns correctly and
      LibCal's record shows the new unit (verify in Booking Explorer / item details).
- [ ] Scanning an **unknown / unavailable** barcode → clear error, no submit, modal closed.
- [ ] Scanning a **different-model** barcode → soft warning before proceeding.
- [ ] After swap, the item card reflects the new unit and the extension's other features
      (print, accordion) still work (re-enhance after LibCal's refresh).
- [ ] Manual typing + Enter works identically to a hardware scan.
- [ ] Confirm the swap goes through LibCal's own confirm button (network shows LibCal's swap
      request, not a hand-rolled one).
- [ ] `#replacementItemId` option parsing handles all observed formats of `(BC <barcode>)`.
- [ ] (If modal-hiding enabled) modal stays hidden during scan-swap and no stray backdrop remains.

---

## 12. Notes for the agent
- The whole feature hinges on the `(BC <barcode>)` text in `#replacementItemId` options and
  on `#modalbtn`. **Re-verify both against the live modal before building** (open a Swap
  modal, inspect) — Springshare markup can change.
- Capture a saved HTML fixture of the loaded swap modal for unit-testing `buildBarcodeMap`
  and `findByBarcode`.
- Everything here is namespaced `[ELC-Swap]` in logs; fail soft if selectors go missing.
