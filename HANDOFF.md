# LibCal Checkout — maintainer's guide

This is the Chrome extension the Makerspace and Studios desk uses on the LibCal
equipment checkout page. It:

- groups the checkout list by patron (collapse/expand, select a whole booking),
- lets staff change an item to another unit of the same equipment (e.g. Lumix G7 04 → 05),
- prints the Equipment Checkout & Return sheet with the five sign-offs
  (Pulled by → Checkout at desk → Patron → Return at desk → Inspected & reshelved).

Built by Kolade Abobarin (2026). You don't need to be a programmer to keep it running:
most changes are done by asking Claude, and this guide covers the rest.

---

## Where everything lives

| What | Where |
|---|---|
| The extension's code | `libcal-checkout-printer/` (the folder Chrome loads) |
| Source code online | https://github.com/Bobarinn/LibCal-checkout (to be transferred — see below) |
| Store listing | Chrome Web Store developer dashboard: https://chrome.google.com/webstore/devconsole |
| Equipment list (units, barcodes) | `libcal-checkout-printer/data/Makerspace_Equipment.csv` |
| Instructions Claude reads automatically | `CLAUDE.md` |
| What LibCal's page looks like (real markup, names faked) | `docs/libcal-reference/` |
| Original design documents + the Sep 2026 breakage write-up | `docs/history/` (historical; the code is the final word) |

**Never share or upload** the folders `libcal raw html/`, `Raw HTML Boostrap 5/` and
`real printed samples/`, or the files `Equipment Checkout Form.dc.html` /
`Equipment Checkout Sheet Redesign.pdf`. They contain real patron names. They are kept
out of GitHub automatically (`.gitignore`); keep it that way.

---

## One-time setup on your computer

1. **Node.js** (LTS version) from https://nodejs.org — needed to run the tests and build
   a release.
2. **Claude Code** — the Claude desktop app (Code tab) or the `claude` terminal app,
   on a Claude plan that includes Claude Code (or Baylor's plan, if it has one).
3. Copy this whole project folder to your computer (or clone it from GitHub).
4. In a terminal, inside `libcal-checkout-printer/`, run `npm install` once.

---

## Everyday use

**Staff install** the extension from the Chrome Web Store listing. Updates you publish
reach everyone's Chrome automatically within about a day.

**To try a change before publishing** (on your own computer):
1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. **Load unpacked** → choose the `libcal-checkout-printer` folder.
   If the store version is also installed, turn that one off while testing.
3. After any code change, click the ↻ reload arrow on the extension's card,
   then refresh the LibCal tab.

---

## When something breaks

Springshare updates LibCal without notice. In September 2026 they changed the page's
styling framework and the extension's list and selection stopped working until the
code was updated. The extension now checks the page every time it loads: if LibCal's
layout has changed, a **yellow banner** appears above the checkout list saying
"Checkout Sheet tools may be out of date — LibCal changed its page. Not found: …".

What to do:
1. Turn the extension **off** at `chrome://extensions`, reload the LibCal checkout
   page, press **Cmd+S** (Mac) / **Ctrl+S** (Windows), choose **Webpage, Complete**,
   and save it into a new folder inside this project named like `LibCal page YYYY-MM/`.
   That copy contains patron names: it must stay on your computer. Ask Claude to add
   the folder to `.gitignore` and to make a sanitized copy for
   `docs/libcal-reference/` (`npm run sanitize-page`), which is safe to share.
2. If the **Swap** dialog is what broke: open it, right-click inside it → **Inspect**,
   right-click the highlighted `modal-content` line → **Copy → Copy outerHTML**.
3. Open Claude Code in this project and say something like:
   > The extension broke after a LibCal update. The banner says "Not found: …".
   > I saved the current page in `LibCal page 2027-03/`. Please fix it, update the
   > tests, and tell me how to check it.

   Paste the swap dialog HTML too if you copied it.
4. Test it with **Load unpacked** (above), then release it (below).

## Asking Claude for other changes

Describe what you want in plain words, the way you'd tell a colleague. Examples:
- "On the printed sheet, rename step 1 to 'Packed by'."
- "Add a 'Date picked up' line under the patron's signature."
- "We bought four more Zoom H6 recorders; here's the new equipment export."

Ask Claude to **show you a PDF preview** of any printed-sheet change, and to run the
tests. When it's done, test it yourself with Load unpacked before releasing.

## Updating the equipment list

The unit picker (01, 02, 03…) comes from the equipment export. When units are added,
retired, lost or found:
1. Export the equipment list from LibCal with the columns
   `ID, Barcode, Name, Main Item Record, Status, Category` (same format as the current file).
2. Replace `libcal-checkout-printer/data/Makerspace_Equipment.csv` with it.
3. In `libcal-checkout-printer/`, run `npm run catalog`, then `npm test`.
4. Release (below). Only units with Status **Active** appear in the picker.

(Or hand the CSV to Claude and ask it to do these steps.)

## Releasing an update to the Chrome Web Store

1. Change `"version"` in **both** `libcal-checkout-printer/manifest.json` and
   `libcal-checkout-printer/package.json` to the next number (e.g. `0.4.10` → `0.4.11`).
   The store refuses a version that isn't higher than the published one.
2. In `libcal-checkout-printer/`, run `npm run package`. It runs the tests and creates
   `dist/libcal-checkout-<version>.zip`. If a test fails it stops — ask Claude why.
3. Go to https://chrome.google.com/webstore/devconsole → **LibCal Checkout** →
   **Package** → **Upload new package** → choose that zip.
4. If the extension now does something new with data, update `PRIVACY.md` and the
   store's **Privacy** tab to match.
5. **Submit for review.** Approval usually takes from a few hours to a few days.

---

## Accounts and access (handover checklist)

- [ ] **Chrome Web Store:** Kolade invites you as an **Admin** of the publisher
      (Dashboard → publisher **Settings** → **Invite member** → role **Admin**). You can
      then upload releases and edit the listing. Full ownership transfer, if wanted, is
      requested from Google via
      https://support.google.com/chrome_webstore/contact/one_stop_support .
- [ ] **Source code:** either Kolade transfers the GitHub repository to you or to a
      Baylor/library GitHub organization (GitHub → repo **Settings** → **Transfer
      ownership**), or you keep this folder locally / on a shared drive. Both work with
      Claude. A shared drive or GitHub also gives you a backup.
- [ ] **Claude:** Claude Code access on your computer (see setup above).

## Status at handover (December 2026)

- **0.4.10** is the latest version. It includes the fix for LibCal's September 2026
  update, the swap-dialog fixes, and the five-signature sheet.
- **Not yet confirmed on live LibCal:** that the Swap dialog shows only the
  Equipment/Unit dropdowns and closes by itself after **Swap Item**. Check this with
  Load unpacked before publishing 0.4.10.
- Check whether 0.4.10 has been uploaded to the store; if not, follow
  "Releasing an update" (the version number is already set).
- Open question from development: "Select all patrons" also ticks items LibCal has
  hidden because they're already checked out. Decide whether it should skip them.
