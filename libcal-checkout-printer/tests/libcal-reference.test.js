'use strict';

/**
 * Runs the extension against real (sanitized) LibCal markup saved in
 * docs/libcal-reference/. When LibCal changes its page again, add the new
 * sanitized save here (npm run sanitize-page) and keep the old ones passing.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ELC = require('../src/extract');
require('../src/equipment-catalog');
const accordion = require('../src/accordion');
const swap = require('../src/swap');

const REF = path.join(__dirname, '..', '..', 'docs', 'libcal-reference');

function loadRef(file) {
  const dom = new JSDOM(fs.readFileSync(path.join(REF, file), 'utf8'));
  global.MutationObserver = dom.window.MutationObserver;
  return dom.window;
}

const PAGES = [
  { file: 'checkout-page-2026-09-bootstrap5.html', groups: 6, items: 9, notes: 1 },
  { file: 'checkout-page-2026-08-bootstrap3.html', groups: 5, items: 10, notes: 5 },
];

for (const page of PAGES) {
  describe(`real LibCal page: ${page.file}`, () => {
    it('passes the startup self-check', () => {
      const { document } = loadRef(page.file);
      assert.deepEqual(ELC.checkMarkup(document), { missing: [], soft: [] });
    });

    it('finds every patron group and item', () => {
      const { document } = loadRef(page.file);
      const form = document.querySelector('#s-lc-eq-coform');
      const groups = ELC.patronGroups(form);
      assert.equal(groups.length, page.groups);
      assert.equal(form.querySelectorAll('.s-lc-eq-itemco-cont').length, page.items);
      for (const g of groups) {
        const p = ELC.parsePatron(g);
        assert.ok(p.name && p.email.endsWith('@example.edu'), JSON.stringify(p));
      }
    });

    it('builds the collapsible list and Select all ticks every box', () => {
      const { document } = loadRef(page.file);
      const form = document.querySelector('#s-lc-eq-coform');
      accordion.groupState.clear();
      accordion.enhanceGroups(form);
      const groups = ELC.patronGroups(form);
      assert.equal(groups.filter((g) => g.dataset.elcEnhanced === '1').length, page.groups);
      for (const item of form.querySelectorAll('.s-lc-eq-itemco-cont')) {
        assert.ok(item.querySelector('.elc-item-details h3'), 'item card laid out');
        assert.ok(item.querySelector('.elc-item-actions input.s-lc-eq-co-cb'), 'checkbox in actions');
      }
      accordion.setAllPatronsSelected(form, true);
      assert.equal(form.querySelectorAll('input.s-lc-eq-co-cb:checked').length, page.items);
      assert.ok(groups.every((g) => g.classList.contains('elc-selected')));
    });

    it('extracts a printable sheet for every selected patron', () => {
      const { document } = loadRef(page.file);
      for (const cb of document.querySelectorAll('input.s-lc-eq-co-cb')) cb.checked = true;
      const sheets = ELC.extractSelectedSheets(document);
      assert.equal(sheets.length, page.groups);
      const items = sheets.flatMap((s) => s.bookings.flatMap((b) => b.items));
      assert.equal(items.length, page.items);
      for (const it of items) {
        assert.ok(it.name, 'name');
        assert.match(it.barcode, /^\d{9}$/);
        assert.ok(it.imageUrl, 'photo');
      }
      assert.equal(items.filter((it) => it.notes.length).length, page.notes);
    });
  });
}

describe('real LibCal swap dialog (Bootstrap 5)', () => {
  it('hides LibCal’s picker and offers Equipment + Unit dropdowns', () => {
    const { document } = loadRef('swap-dialog-2026-10-bootstrap5.html');
    swap.enhanceSwapModal(document);
    const hidden = document.querySelector('.elc-swap-native');
    assert.ok(hidden.querySelector('#replacementItemId'));
    assert.ok(hidden.querySelector('button.multiselect'), 'multiselect button hidden too');
    const models = [...document.querySelectorAll('.elc-swap-model option')].map((o) => o.value);
    assert.ok(models.includes('Lumix G7') && models.includes('Magnus TR-13 Tripod'));
    const units = [...document.querySelectorAll('.elc-swap-unit option')].map((o) => o.textContent);
    assert.ok(units.length >= 1);
    assert.ok(document.querySelector('#replacementItemId').value, 'a replacement is chosen');
  });
});
