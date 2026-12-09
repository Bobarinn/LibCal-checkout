# LibCal Checkout

Chrome extension for Baylor University’s Experiential Learning Commons (Makerspace and Studios). On the LibCal equipment checkout page it groups bookings by patron, lets staff swap an item to another unit of the same equipment, and prints Equipment Checkout & Return sheets with pull, checkout, patron, return and inspection sign-offs.

It only runs on:

https://libcal.baylor.edu/admin/equipment/checkout

**Maintaining this project? Start with [HANDOFF.md](HANDOFF.md).** Instructions for Claude Code are in [CLAUDE.md](CLAUDE.md).

## Privacy

See [PRIVACY.md](PRIVACY.md). Patron and booking data stays in the browser; the only network request the extension makes is an equipment swap, sent to LibCal itself.

## Development

Inside `libcal-checkout-printer/`:

| Command | Does |
|---|---|
| `npm install` | one-time setup |
| `npm test` | run the tests |
| `npm run package` | test + build `dist/libcal-checkout-<version>.zip` for the Chrome Web Store |
| `npm run catalog` | rebuild the equipment list from `data/Makerspace_Equipment.csv` |
| `npm run preview` | write a sample printed sheet to `preview-sheet.html` |
| `npm run sanitize-page -- <saved.html> <out.html>` | make a public-safe copy of a saved LibCal page for `docs/libcal-reference/` |

Real (sanitized) LibCal markup lives in [`docs/libcal-reference/`](docs/libcal-reference/); the history of the September 2026 LibCal redesign is in [`docs/history/2026-09-bootstrap5-breakage.md`](docs/history/2026-09-bootstrap5-breakage.md).

Load unpacked: `chrome://extensions` → Developer mode → **Load unpacked** → select `libcal-checkout-printer/`.
