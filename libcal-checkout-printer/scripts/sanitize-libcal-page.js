#!/usr/bin/env node
/**
 * Turn a saved copy of the LibCal checkout page into a reference file that is
 * safe to commit (the GitHub repo is public).
 *
 *   npm run sanitize-page -- "<saved page>.html" ../docs/libcal-reference/<name>.html
 *
 * Save the page in Chrome with File → Save Page As → "Webpage, Complete", with the
 * LibCal Checkout extension TURNED OFF (chrome://extensions), so the markup is
 * LibCal's own.
 *
 * Keeps only what the extension works with: the filter bar, the checkout list
 * (#borrower_cont) and, if it was open, the Swap dialog (#dialog). Drops
 * LibCal's navigation (it shows the logged-in staff member), all scripts and
 * anything the extension injected. Replaces every patron name, email and
 * booking ID with consistent fakes, then refuses to write the file if any
 * original name or email survives.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: npm run sanitize-page -- "<saved page>.html" <output.html>');
  process.exit(1);
}

const raw = fs.readFileSync(input, 'utf8');
const doc = new JSDOM(raw).window.document;
// Bounded: saved pages hold long base64 runs that make an unbounded pattern crawl.
const EMAIL_RE = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g;
const FAKE_DOMAIN = '@example.edu';
const FIRST = ['Alex', 'Blair', 'Casey', 'Devon', 'Emery', 'Finley', 'Gray', 'Harper', 'Indy', 'Jordan', 'Kai', 'Lane'];
const LAST = ['Rivera', 'Chen', 'Okafor', 'Novak', 'Patel', 'Larsen', 'Moreau', 'Silva', 'Tanaka', 'Brooks', 'Kowalski', 'Haddad'];

// --- 1. Pick the sections the extension uses ---------------------------------
const filterForm = doc.querySelector('#s-lc-eq-co-form');
const sections = [
  ['Filter bar (wraps #s-lc-eq-co-form)', filterForm && (filterForm.closest('nav') || filterForm)],
  ['Checkout list (#borrower_cont)', doc.querySelector('#borrower_cont') ||
    (doc.querySelector('#s-lc-eq-coform') && doc.querySelector('#s-lc-eq-coform').parentElement)],
  ['Swap dialog (#dialog) — only present if it was open when saved', doc.querySelector('#dialog')],
].filter(([, el]) => el);
if (!sections.some(([label]) => label.startsWith('Checkout list'))) {
  console.error('No #s-lc-eq-coform found — is this a saved LibCal equipment checkout page?');
  process.exit(1);
}
if (doc.querySelector('.elc-group-header')) {
  console.error('This page was saved with the LibCal Checkout extension ON (it rearranges the list).\n' +
    'Turn the extension off at chrome://extensions, reload LibCal, and save again.');
  process.exit(1);
}

// --- 2. Remove scripts and anything the extension injected --------------------
for (const [, root] of sections) {
  for (const el of root.querySelectorAll('script, noscript, [id^="elc-"]')) el.remove();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const cls of Array.from(el.classList)) if (cls.startsWith('elc-')) el.classList.remove(cls);
    if (el.getAttribute('class') === '') el.removeAttribute('class');
    for (const attr of Array.from(el.attributes)) if (attr.name.startsWith('data-elc')) el.removeAttribute(attr.name);
    // Local copies of LibCal images: keep just the file name as a hint.
    if (el.tagName === 'IMG' && el.getAttribute('src')) {
      el.setAttribute('src', path.basename(el.getAttribute('src')));
    }
  }
}

// --- 3. Build replacement maps ---------------------------------------------------
const replacements = new Map(); // original string -> fake
const realNames = [];
let n = 0;
for (const h2 of doc.querySelectorAll('#s-lc-eq-coform h2')) {
  const text = h2.textContent.replace(/\s+/g, ' ').trim();
  const name = text.split(' - ')[0].trim();
  const email = (text.match(EMAIL_RE) || [])[0];
  if (!name || replacements.has(name)) continue;
  const fake = `${FIRST[n % FIRST.length]} ${LAST[n % LAST.length]}`;
  replacements.set(name, fake);
  realNames.push(name);
  if (email) replacements.set(email, fake.toLowerCase().replace(' ', '_') + FAKE_DOMAIN);
  n++;
}
// Any other email in the kept sections (staff, etc.).
let other = 0;
for (const [, root] of sections) {
  for (const email of root.outerHTML.match(EMAIL_RE) || []) {
    if (!replacements.has(email)) replacements.set(email, `staff${++other}${FAKE_DOMAIN}`);
  }
}
// Booking IDs (12 hex characters): consistent fakes.
let b = 0;
for (const [, root] of sections) {
  for (const el of root.querySelectorAll('[data-bookid]')) {
    const id = el.getAttribute('data-bookid');
    if (id && !replacements.has(id)) replacements.set(id, (0xb00c00000000 + ++b).toString(16));
  }
}
// Booking line-item numbers (7 digits, e.g. data-id="9000001"; also inside
// swap_cb_…, item-info-…, eid_<eid>_…, checkbox values and #bookingId): consistent
// fakes 9000001, 9000002… Equipment ids (eid, 6 digits) are not patron data and stay.
const itemIds = new Map();
for (const [, root] of sections) {
  const found = [
    ...Array.from(root.querySelectorAll('[data-id]'), (el) => el.getAttribute('data-id')),
    ...Array.from(root.querySelectorAll('#bookingId'), (el) => el.getAttribute('value')),
  ];
  for (const id of found) {
    if (/^\d{5,}$/.test(id || '') && !itemIds.has(id)) itemIds.set(id, String(9000000 + itemIds.size + 1));
  }
}

// --- 4. Apply replacements to the serialized sections ---------------------------
function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// Longest first so "Ann Lee-Smith" is replaced before "Ann Lee".
const ordered = Array.from(replacements.keys()).sort((x, y) => y.length - x.length);
let body = sections
  .map(([label, el]) => `<!-- ===== ${label} ===== -->\n${el.outerHTML}`)
  .join('\n\n');
for (const from of ordered) body = body.replace(new RegExp(escapeRe(from), 'g'), replacements.get(from));
for (const [from, to] of itemIds) body = body.replace(new RegExp(`(?<!\\d)${from}(?!\\d)`, 'g'), to);

// --- 5. Safety check before writing -------------------------------------------------
const leftovers = [];
for (const name of realNames) if (body.includes(name)) leftovers.push(name);
for (const word of realNames.flatMap((nm) => nm.split(/\s+/)).filter((s) => s.length > 2)) {
  if (new RegExp(`\\b${escapeRe(word)}\\b`, 'i').test(body)) leftovers.push(word);
}
for (const id of [...replacements.keys(), ...itemIds.keys()]) {
  if (new RegExp(`(?<![\\w])${escapeRe(id)}(?![\\w])`).test(body)) leftovers.push(id);
}
for (const email of body.match(EMAIL_RE) || []) if (!email.endsWith(FAKE_DOMAIN)) leftovers.push(email);
if (leftovers.length) {
  console.error(`Refusing to write: real data still present: ${[...new Set(leftovers)].join(', ')}`);
  process.exit(1);
}

const bootstrap = (raw.match(/bootstrap(\d)\.min\.css/) || [])[1];
const out = `<!doctype html>
<!--
  LibCal equipment checkout page — SANITIZED REFERENCE COPY (safe to commit).
  Source file: ${path.basename(input)}
  Created:     ${new Date().toISOString().slice(0, 10)} by scripts/sanitize-libcal-page.js
  LibCal CSS:  ${bootstrap ? `Bootstrap ${bootstrap}` : 'unknown'}
  Patron names, emails, booking IDs and booking line-item numbers are fake
  (consistent within this file). Equipment ids, names and barcodes are real.
  LibCal's navigation, scripts and stylesheets are removed; markup is otherwise
  exactly as LibCal served it.
-->
<html>
<head><meta charset="utf-8"><title>LibCal checkout — sanitized reference</title></head>
<body>
${body}
</body>
</html>
`;
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
fs.writeFileSync(output, out);
console.log(`Wrote ${output}`);
console.log(`  sections: ${sections.map(([l]) => l.split(' (')[0]).join(', ')}`);
console.log(`  replaced ${realNames.length} patron(s), ${other} other email(s), ${b} booking ID(s), ${itemIds.size} booking item number(s)`);
