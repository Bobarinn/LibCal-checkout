'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { FIXTURE_HTML, FIXTURE_HTML_BS3, LUMIX_PROC } = require('./fixture');
const ELC = require('../src/extract');

function load() {
  const dom = new JSDOM(FIXTURE_HTML);
  return { window: dom.window, document: dom.window.document };
}

describe('parsePatron', () => {
  it('reads name, email, and count from plain-text h2 (no mailto)', () => {
    const { document } = load();
    const row = ELC.patronGroups(document)[0];
    const patron = ELC.parsePatron(row);
    assert.equal(patron.name, 'Taylor Brooks');
    assert.equal(patron.email, 'taylor_brooks@example.edu');
    assert.equal(patron.itemCount, 2);
    assert.equal(row.querySelector('a[href^="mailto:"]'), null);
  });
});

describe('field helpers', () => {
  it('parses barcode, asset, serial (including NA)', () => {
    const { document } = load();
    const items = document.querySelectorAll('.s-lc-eq-itemco-cont');
    const tripod = items[1];
    assert.equal(ELC.valueAfterLabel(tripod, 'Barcode:'), '103110999');
    assert.equal(ELC.valueAfterLabel(tripod, 'Asset Number:'), 'Tripod 02');
    assert.equal(ELC.valueAfterLabel(tripod, 'Serial Number:'), 'NA');
  });

  it('splits Check Out Procedure on commas and keeps quantity suffixes', () => {
    const { document } = load();
    const item = document.querySelector('.s-lc-eq-itemco-cont');
    const proc = ELC.parseProcedure(item).map((c) => c.label);
    assert.equal(proc[0], 'Camera Body');
    assert.ok(proc.includes('Front Lens Cap 2x'));
    assert.ok(proc.includes('Battery 2x'));
    assert.equal(proc.join(', '), LUMIX_PROC);
  });

  it('reads booking id and return time from data attributes / links', () => {
    const { document } = load();
    const item = document.querySelector('.s-lc-eq-itemco-cont');
    assert.equal(ELC.parseBookingId(item), 'b00c00000001');
    const caption = item.querySelector('.caption_name');
    assert.equal(ELC.valueAfterLabel(caption, 'Return:'), '10:00pm Thursday, August 27, 2026');
    assert.equal(ELC.valueAfterLabel(caption, 'Pick up:'), '2:00pm Thursday, August 27, 2026');
  });

  it('captures Note: flags', () => {
    const { document } = load();
    const item = document.querySelector('.s-lc-eq-itemco-cont');
    assert.deepEqual(ELC.parseNotes(item), ['This item is currently checked out!']);
  });

  it('parses checkbox value into eid | bookingItemId | swapFlag', () => {
    const { document } = load();
    const cb = document.querySelector('#swap_cb_9000101');
    assert.deepEqual(ELC.parseCheckbox(cb), {
      eid: '231801',
      bookingItemId: '9000101',
      swapFlag: '0',
    });
  });
});

describe('extractSelectedSheets', () => {
  it('returns empty when nothing is checked', () => {
    const { document } = load();
    for (const cb of document.querySelectorAll('input.s-lc-eq-co-cb')) cb.checked = false;
    assert.deepEqual(ELC.extractSelectedSheets(document), []);
  });

  it('groups one patron with multiple items onto a single sheet', () => {
    const { document } = load();
    const sheets = ELC.extractSelectedSheets(document);
    const taylor = sheets.find((s) => s.patronEmail === 'taylor_brooks@example.edu');
    assert.ok(taylor);
    assert.equal(taylor.patronName, 'Taylor Brooks');
    assert.equal(taylor.bookings.length, 1);
    assert.equal(taylor.bookings[0].items.length, 2);
    assert.equal(taylor.bookings[0].meta.bookingId, 'b00c00000001');
    assert.equal(taylor.bookings[0].items[0].name, 'Lumix G7');
    assert.equal(taylor.bookings[0].items[1].serialNumber, 'NA');
    assert.deepEqual(taylor.bookings[0].items[0].notes, ['This item is currently checked out!']);
  });

  it('emits a separate sheet per patron', () => {
    const { document } = load();
    const sheets = ELC.extractSelectedSheets(document);
    assert.equal(sheets.length, 2);
    assert.equal(sheets[0].patronEmail, 'taylor_brooks@example.edu');
    assert.equal(sheets[1].patronEmail, 'jane_doe@example.edu');
  });

  it('sub-groups a patron by bookingId and ignores unchecked items', () => {
    const { document } = load();
    const sheets = ELC.extractSelectedSheets(document);
    const jane = sheets.find((s) => s.patronEmail === 'jane_doe@example.edu');
    assert.equal(jane.bookings.length, 1);
    assert.equal(jane.bookings[0].meta.bookingId, 'aaa111booking');
    assert.equal(jane.bookings[0].items.length, 1);
    assert.equal(jane.bookings[0].items[0].name, 'Rode Mic');

    document.querySelector('#swap_cb_2222222').checked = true;
    const again = ELC.extractSelectedSheets(document);
    const jane2 = again.find((s) => s.patronEmail === 'jane_doe@example.edu');
    assert.equal(jane2.bookings.length, 2);
    assert.equal(jane2.bookings[1].meta.bookingId, 'bbb222booking');
    assert.equal(jane2.bookings[1].meta.pickUp, '1:00pm Saturday, August 29, 2026');
  });
});

describe('header summaries', () => {
  it('compacts pickup/return for collapsed headers', () => {
    assert.equal(
      ELC.formatPickupSummary(
        '2:00pm Thursday, August 27, 2026',
        '10:00pm Thursday, August 27, 2026'
      ),
      'Pick up Thu Aug 27, 2:00pm · Return Thu Aug 27, 10:00pm'
    );
  });

  it('uses the last two barcode digits as the unit number', () => {
    assert.equal(ELC.equipmentNumber({ barcode: '103110205' }), '05');
    assert.equal(ELC.equipmentNumber({ barcode: '103110204' }), '04');
    assert.equal(ELC.equipmentNumber({ barcode: '', assetNumber: 'Lumix G7 11' }), '11');
    assert.equal(
      ELC.displayEquipmentTitle({
        name: 'Lumix G7',
        barcode: '103110205',
        checkoutProcedure: new Array(14).fill({ label: 'x' }),
      }),
      'Lumix G7 - 05 - 14 parts'
    );
  });
});

describe('Bootstrap-agnostic selectors', () => {
  it('extracts identical sheets from the BS5 and BS3 layouts', () => {
    const bs5 = ELC.extractSelectedSheets(new JSDOM(FIXTURE_HTML).window.document);
    const bs3 = ELC.extractSelectedSheets(new JSDOM(FIXTURE_HTML_BS3).window.document);
    assert.equal(bs5.length, 2);
    assert.deepEqual(bs5, bs3);
  });

  it('reads the item photo whatever its image class (img-fluid / img-responsive)', () => {
    const { document } = load();
    const item = document.querySelector('.s-lc-eq-itemco-cont');
    const cb = item.querySelector('input.s-lc-eq-co-cb');
    assert.equal(ELC.parseEquipmentItem(item, cb).imageUrl, '/img/231801.jpg');
  });

  it('names items from the h3, ignoring injected unit/parts chips', () => {
    const { document } = load();
    const item = document.querySelector('.s-lc-eq-itemco-cont');
    const h3 = item.querySelector('h3');
    h3.insertAdjacentHTML(
      'beforeend',
      '<span class="elc-unit-wrap"><select class="elc-unit" aria-label="Change unit number"><option>04</option><option>05</option></select></span><button class="elc-parts-n">14 parts</button>'
    );
    assert.equal(ELC.parseItemName(item), 'Lumix G7');
    h3.remove();
    assert.equal(ELC.parseItemName(item), 'Lumix G7');
  });
});

describe('checkMarkup self-check', () => {
  it('reports nothing on the current page layout', () => {
    for (const html of [FIXTURE_HTML, FIXTURE_HTML_BS3]) {
      assert.deepEqual(ELC.checkMarkup(new JSDOM(html).window.document), { missing: [], soft: [] });
    }
  });

  it('stays quiet when the list is empty', () => {
    const { document } = load();
    for (const item of document.querySelectorAll('.s-lc-eq-itemco-cont')) item.remove();
    assert.deepEqual(ELC.checkMarkup(document).missing, []);
  });

  it('flags missing hooks when LibCal markup changes', () => {
    const { document } = load();
    for (const h2 of document.querySelectorAll('h2')) h2.remove();
    for (const el of document.querySelectorAll('[id^="eid_"]')) el.removeAttribute('id');
    const { missing } = ELC.checkMarkup(document);
    assert.ok(missing.some((m) => /patron groups/.test(m)));
    assert.ok(missing.some((m) => /checkbox wrappers/.test(m)));
  });

  it('keeps optional hooks out of the banner list', () => {
    const { document } = load();
    for (const el of document.querySelectorAll('.alert-info, .s-lc-swap-item')) el.remove();
    const result = ELC.checkMarkup(document);
    assert.deepEqual(result.missing, []);
    assert.equal(result.soft.length, 2);
  });
});
