# LibCal page reference (sanitized)

Real markup of the LibCal pages the extension works on, so whoever maintains it
(and Claude) can see exactly what LibCal serves without logging in. Each file is
also loaded by `libcal-checkout-printer/tests/libcal-reference.test.js`, so a
change that breaks real LibCal markup fails `npm test`.

| File | What | LibCal UI |
|---|---|---|
| `checkout-page-2026-08-bootstrap3.html` | Checkout list + filter bar, before the Sep 2026 redesign | Bootstrap 3 |
| `checkout-page-2026-09-bootstrap5.html` | Checkout list + filter bar, after the redesign | Bootstrap 5 |
| `swap-dialog-2026-10-bootstrap5.html` | The "Swap Item" dialog (loaded on demand, so not in the page saves) | Bootstrap 5 |

**Privacy:** patron names, emails and booking IDs are replaced with consistent fakes
(`Alex Rivera`, `alex_rivera@example.edu`, …). LibCal's navigation (which shows the
logged-in staff member), scripts and stylesheets are removed. Everything else is
LibCal's markup exactly as served. The original saves stay on the maintainer's
computer in gitignored folders and must never be committed — the repo is public.

## Adding a new capture (after LibCal changes)

1. Turn the LibCal Checkout extension **off** at `chrome://extensions` (otherwise the
   saved list is rearranged by the extension), reload the LibCal checkout page with a
   few bookings showing, then **Cmd/Ctrl+S → Webpage, Complete** into a new folder
   outside git, e.g. `LibCal page 2027-03/` (add it to `.gitignore`).
2. In `libcal-checkout-printer/`:

   ```
   npm run sanitize-page -- "../LibCal page 2027-03/LibCal_ Equipment Booking Management.html" ../docs/libcal-reference/checkout-page-2027-03.html
   ```

   It refuses to write the file if any real name or email would remain.
3. For the Swap dialog: open it, right-click inside → Inspect → right-click the
   `modal-content` element → Copy outerHTML, and save it as a new
   `swap-dialog-YYYY-MM.html` following the existing file (remove nothing else; the
   dialog contains no patron data).
4. Add the new file to `PAGES` in `tests/libcal-reference.test.js` and run `npm test`.
