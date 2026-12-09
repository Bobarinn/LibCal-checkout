'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { LAYOUTS } = require('./fixture');

const ELC = require('../src/extract');
const accordion = require('../src/accordion');
const sheet = require('../src/sheet');

function suite(layout, html) {
  function load() {
    accordion.groupState.clear();
    const dom = new JSDOM(html);
    const form = dom.window.document.querySelector('#s-lc-eq-coform');
    return { window: dom.window, document: dom.window.document, form };
  }

  function groups(form) {
    return ELC.patronGroups(form);
  }

  describe(`collapsible patron groups (${layout})`, () => {
    it('defaults to collapsed and keeps original checkboxes in the form', () => {
      const { form, document, window } = load();
      const cb = document.querySelector('#swap_cb_9000101');
      accordion.enhanceGroups(form);

      const rows = groups(form);
      assert.equal(rows.length, 2);
      for (const row of rows) {
        assert.equal(row.dataset.elcEnhanced, '1');
        assert.ok(row.classList.contains('elc-collapsed'));
        assert.equal(row.querySelector('.elc-group-header').getAttribute('aria-expanded'), 'false');
        assert.equal(row.querySelector('.elc-group-body').hidden, true);
      }

      const after = document.querySelector('#swap_cb_9000101');
      assert.equal(after, cb);
      assert.ok(form.contains(cb));
      assert.ok(cb.closest('.elc-group-body'));
      assert.equal(form.querySelectorAll('#swap_cb_9000101').length, 1);

      const data = new window.FormData(form);
      assert.ok([...data.values()].some((v) => String(v).startsWith('231801|')));
    });

    it('moves item nodes rather than cloning them', () => {
      const { form, document } = load();
      const item = document.querySelector('.s-lc-eq-itemco-cont');
      accordion.enhanceGroups(form);
      assert.equal(document.querySelector('.s-lc-eq-itemco-cont'), item);
      assert.equal(item.parentElement.classList.contains('elc-group-body'), true);
    });

    it('is idempotent across a second enhance pass', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      accordion.enhanceGroups(form);
      assert.equal(form.querySelectorAll('.elc-group-header').length, 2);
      assert.equal(form.querySelectorAll('h2').length, 2);
      assert.equal(form.querySelectorAll('#elc-group-toolbar').length, 1);
    });

    it('shows a warning badge when any item has a Note:', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      const taylor = groups(form)[0];
      const badge = taylor.querySelector('.elc-warn-badge');
      assert.equal(badge.hidden, false);
      assert.match(badge.textContent, /currently checked out/i);
    });

    it('updates the live selection count', () => {
      const { form, document } = load();
      accordion.enhanceGroups(form);
      const taylor = groups(form)[0];
      assert.match(taylor.querySelector('.elc-count-badge').textContent, /2 of 2 selected/);

      document.querySelector('#swap_cb_9000102').checked = false;
      accordion.updateHeaderMeta(taylor);
      assert.match(taylor.querySelector('.elc-count-badge').textContent, /1 of 2 selected/);
      assert.equal(taylor.querySelector('.elc-select-cb').indeterminate, true);
    });

    it('selects or clears a whole booking via the row checkbox', () => {
      const { form, document } = load();
      accordion.enhanceGroups(form);
      const jane = groups(form)[1];
      accordion.setRowSelected(jane, true);
      const janeBoxes = jane.querySelectorAll('input.s-lc-eq-co-cb');
      assert.equal([...janeBoxes].every((cb) => cb.checked), true);
      assert.ok(jane.classList.contains('elc-selected'));
      accordion.setRowSelected(jane, false);
      assert.equal([...janeBoxes].every((cb) => !cb.checked), true);
      assert.equal(document.querySelector('#swap_cb_1111111').checked, false);
    });

    it('Select all patrons checks every LibCal item box', () => {
      const { form, document } = load();
      accordion.enhanceGroups(form);
      accordion.setAllPatronsSelected(form, false);
      accordion.setAllPatronsSelected(form, true);
      const boxes = document.querySelectorAll('input.s-lc-eq-co-cb');
      assert.equal([...boxes].every((cb) => cb.checked), true);
    });

    it('Expand all / Collapse all toggle every group', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      accordion.setAllGroups(form, true);
      for (const row of groups(form)) {
        assert.equal(row.classList.contains('elc-collapsed'), false);
        assert.equal(row.querySelector('.elc-group-body').hidden, false);
      }
      accordion.setAllGroups(form, false);
      for (const row of groups(form)) {
        assert.ok(row.classList.contains('elc-collapsed'));
      }
    });

    it('restores open/closed state by patron email after a re-enhance', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      const taylor = groups(form)[0];
      accordion.toggleGroup(taylor, true);
      assert.equal(accordion.groupState.get('taylor_brooks@example.edu'), true);

      const h2 = taylor.querySelector('h2');
      const items = Array.from(taylor.querySelectorAll('.s-lc-eq-itemco-cont'));
      taylor.removeAttribute('data-elc-enhanced');
      taylor.classList.remove('elc-group', 'elc-collapsed', 'elc-selected');
      taylor.innerHTML = '';
      taylor.appendChild(h2);
      for (const item of items) taylor.appendChild(item);

      accordion.enhanceGroups(form);
      const taylor2 = groups(form)[0];
      assert.equal(taylor2.classList.contains('elc-collapsed'), false);
    });

    it('leaves a malformed row untouched', () => {
      const { form, document } = load();
      const bad = document.createElement('div');
      bad.innerHTML = '<h2>Not a patron</h2><p>no item cards here</p>';
      form.insertBefore(bad, form.firstChild);
      accordion.enhanceGroups(form);
      assert.equal(groups(form).includes(bad), false);
      assert.equal(bad.dataset.elcEnhanced, undefined);
      assert.equal(bad.querySelector('.elc-group-header'), null);
    });

    it('finds one group per patron without relying on wrapper classes', () => {
      const { form } = load();
      const rows = groups(form);
      assert.equal(rows.length, 2);
      for (const row of rows) {
        assert.equal(row.parentElement, form);
        assert.equal(row.querySelectorAll('h2').length, 1);
      }
      const item = form.querySelector('#swap_cb_1111111');
      assert.equal(ELC.patronGroupOf(item), rows[1]);
      accordion.enhanceGroups(form);
      assert.equal(ELC.patronGroupOf(item), rows[1]);
    });

    it('does not treat a container holding several patrons as one group', () => {
      const { form, document } = load();
      const flat = document.createElement('div');
      for (const row of groups(form)) {
        while (row.firstChild) flat.appendChild(row.firstChild);
        row.remove();
      }
      form.insertBefore(flat, form.firstChild);
      assert.deepEqual(groups(form), []);
    });

    it('lays out the item card from its contents, not grid classes', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      for (const item of form.querySelectorAll('.s-lc-eq-itemco-cont')) {
        assert.ok(item.querySelector('.elc-caption-col .caption_name'));
        assert.ok(item.querySelector('.elc-item-media img'));
        assert.ok(item.querySelector('.elc-item-details h3'));
        assert.ok(item.querySelector('.elc-item-actions .s-lc-swap-item'));
        assert.ok(item.querySelector('.elc-item-actions input.s-lc-eq-co-cb'));
        assert.ok(item.querySelector('.elc-cb-wrap[id^="eid_"]'));
        assert.ok(item.querySelector('.elc-item-row'));
      }
    });

    it('keeps the row checkbox in sync when LibCal checkboxes change', () => {
      const { form, document, window } = load();
      accordion.enhanceGroups(form);
      const jane = groups(form)[1];
      const boom = document.querySelector('#swap_cb_2222222');
      boom.checked = true;
      boom.dispatchEvent(new window.Event('change', { bubbles: true }));
      assert.match(jane.querySelector('.elc-count-badge').textContent, /2 of 2 selected/);
      assert.equal(jane.querySelector('.elc-select-cb').checked, true);
    });

    it('shows shared booking details once and keeps original item nodes', () => {
      const extract = require('../src/extract');
      const { form, document } = load();
      accordion.enhanceGroups(form);
      const taylor = groups(form)[0];
      const body = taylor.querySelector('.elc-group-body');
      assert.ok(body.classList.contains('elc-shared-meta'));
      assert.match(body.querySelector('.elc-booking-strip').textContent, /b00c00000001/);
      assert.match(body.querySelector('.elc-booking-strip').textContent, /Makerspace/);
      assert.ok(taylor.querySelector('.caption.caption_name'));
      assert.ok(taylor.querySelector('.alert.alert-info.elc-procedure-src'));
      assert.ok(taylor.querySelectorAll('.elc-part').length >= 14);
      assert.match(taylor.querySelector('.elc-parts-n').textContent, /14 parts/);
      assert.equal(taylor.querySelector('.elc-item').classList.contains('elc-show-parts'), false);
      assert.match(taylor.querySelector('.elc-id-meta').textContent, /103110204/);
      assert.equal(taylor.querySelector('h3 .elc-unit').value || taylor.querySelector('h3 .elc-unit').textContent.trim(), '04');

      const sheets = extract.extractSelectedSheets(document);
      const lumix = sheets[0].bookings[0].items[0];
      assert.equal(lumix.name, 'Lumix G7');
      assert.equal(lumix.barcode, '103110204');
      assert.equal(sheets[0].bookings[0].meta.bookingId, 'b00c00000001');
      assert.ok(lumix.checkoutProcedure.length >= 14);
    });

    it('keeps per-item captions when pickup times differ in a group', () => {
      const { form } = load();
      accordion.enhanceGroups(form);
      const jane = groups(form)[1];
      assert.ok(jane.querySelector('.elc-group-body').classList.contains('elc-mixed-meta'));
      assert.equal(jane.querySelector('.elc-booking-strip'), null);
    });
  });

  describe(`print sheet HTML (${layout})`, () => {
    it('matches the Makerspace checkout/return form', () => {
      const extract = require('../src/extract');
      const { document } = load();
      const sheets = extract.extractSelectedSheets(document);
      const html = sheet.renderSheetsHtml(sheets);
      assert.match(html, /Equipment Checkout &amp; Return/);
      // Five sign-offs, in workflow order.
      const steps = ['Pulled by', 'Checkout at desk', 'Patron', 'Return at desk', 'Inspected &amp; reshelved'];
      const at = steps.map((t) => html.indexOf(`title">${t}<`));
      assert.ok(at.every((i) => i > 0), 'all five steps present');
      assert.deepEqual([...at].sort((x, y) => x - y), at, 'steps in workflow order');
      assert.equal((html.match(/class="badge">\d</g) || []).length, 5 * 2, 'five numbered steps per sheet');
      assert.match(html, /Taylor Brooks/);
      assert.match(html, /class="email">taylor_brooks@example.edu/);
      // LibCal status notes stay on screen only, never on the printed sheet.
      assert.doesNotMatch(html, /currently checked out/i);
      assert.doesNotMatch(html, /earlier booking exists/i);
      assert.doesNotMatch(html, /Note:/);
      assert.match(html, /Lumix G7 - 04 - 14 parts/);
      assert.doesNotMatch(html, /Barcode 103110204/);
      assert.doesNotMatch(html, /SN WE2DF006513/);
      assert.match(html, /page-banner/);
      assert.doesNotMatch(html, /page-banner[\s\S]*?who">Taylor Brooks/);
      assert.match(html, /#FFB81C/);
      assert.match(html, /class="so"/);
      assert.match(html, /Headers and footers/);
      assert.match(html, /Background graphics/);
      assert.doesNotMatch(html, /staple additional pages/i);
      assert.match(html, /I, <span class="fill-name">&nbsp;<\/span> \(patron name\)/);
      assert.match(html, /Jane Doe/);
      assert.match(html, /27 Aug 2026/);
    });

    it('formats LibCal datetimes like the paper form', () => {
      assert.deepEqual(sheet.parseLibCalDateTime('2:00pm Thursday, August 27, 2026'), {
        date: '27 Aug 2026',
        time: '2:00 pm',
      });
      assert.equal(sheet.formatDueBack('10:00pm Thursday, August 27, 2026'), '27 Aug 2026 · 10:00 pm');
    });
  });
}

for (const [layout, html] of Object.entries(LAYOUTS)) suite(layout, html);

