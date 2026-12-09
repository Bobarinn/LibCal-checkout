'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { FIXTURE_HTML } = require('./fixture');

require('../src/extract');
const catalog = require('../src/equipment-catalog');
const swap = require('../src/swap');
const accordion = require('../src/accordion');

// Mirrors LibCal's BS5 swap modal (Sep 2026): the native <select> is wrapped by
// bootstrap-multiselect (span.multiselect-native-select + its own dropdown button).
const SWAP_MODAL = `
<div id="dialog" class="modal fade show">
  <div class="modal-dialog s-lc-modal-medium">
    <div class="modal-content s-lc-admin-modal-content">
      <form id="s-lc-modal-form" method="post" action="" autocomplete="off">
      <div class="modal-header">
        <h2 class="modal-title">Swap Item</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
      </div>
      <div class="modal-body">
        <p>If the item listed in this reservation hasn't been returned or can't be found, you can swap it.</p>
        <input type="hidden" id="bookingId" name="bookingId" value="9000103">
        <input type="hidden" id="currentItemId" name="currentItemId" value="231801">
        <span class="multiselect-native-select">
          <select id="replacementItemId" name="replacementItemId" class="form-select" required>
            <option value="231801">Lumix G7 (BC 103110204)</option>
            <option value="231802">Lumix G7 (BC 103110205)</option>
            <option value="231144">Lumix G7 (BC 103110201)</option>
            <option value="231180">Magnus TR-13 Tripod (BC 101200101)</option>
          </select>
          <div class="btn-group"><button type="button" class="multiselect form-select dropdown-toggle">Lumix G7 (BC 103110204)</button></div>
        </span>
      </div>
      <div class="modal-footer justify-content-start">
        <div class="float-start">
          <button type="submit" class="btn btn-primary me-1" id="modalbtn">Swap Item</button>
        </div>
        <button type="button" id="modalbtnc" class="btn btn-default" data-bs-dismiss="modal">Cancel</button>
      </div>
      </form>
    </div>
  </div>
</div>`;

function load() {
  const dom = new JSDOM(FIXTURE_HTML);
  const { document, window } = dom.window;
  global.MutationObserver = window.MutationObserver;
  const form = document.querySelector('#s-lc-eq-coform');
  accordion.enhanceGroups(form);
  return { document, window, form };
}

function attachNativeSwap(document, opts) {
  const win = document.defaultView;
  if (!opts || opts.processSwapItem !== false) {
    win.processSwapItem = function () {
      win.__elcSwapConfirmed = (win.__elcSwapConfirmed || 0) + 1;
      return false;
    };
  }
  // BS5 ignores a dismiss while the modal is still fading in; simulate that.
  let ignoreDismiss = (opts && opts.ignoreDismiss) || 0;
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#dialog [data-bs-dismiss="modal"]')) {
      if (ignoreDismiss > 0) ignoreDismiss -= 1;
      else document.querySelector('#dialog').remove();
      return;
    }
    const btn = e.target.closest && e.target.closest('button.s-lc-swap-item');
    if (!btn) return;
    if (document.querySelector('#dialog')) return;
    document.body.insertAdjacentHTML('beforeend', SWAP_MODAL);
  });
}

describe('same-model unit catalog', () => {
  it('lists only Lumix G7 copies, by last two barcode digits', () => {
    const units = catalog.unitsForModel('Lumix G7');
    const nums = units.map((u) => u.unit);
    assert.ok(nums.includes('04'));
    assert.ok(nums.includes('05'));
    assert.ok(nums.includes('01'));
    assert.equal(
      units.every((u) => u.name === 'Lumix G7'),
      true
    );
    assert.equal(
      units.some((u) => /Tripod|GH6|GoPro/i.test(u.name)),
      false
    );
    assert.equal(catalog.unitNumberFromBarcode('103110204'), '04');
  });

  it('omits inactive and lost units', () => {
    const g7 = catalog.unitsForModel('Lumix G7');
    assert.equal(g7.some((u) => u.unit === '07'), false);
    const gopro = catalog.unitsForModel('GoPro HERO10');
    assert.equal(gopro.some((u) => u.barcode === '103040105'), false);
  });
});

describe('unit picker', () => {
  it('turns the unit badge into a dropdown of the same model', () => {
    const { form } = load();
    const lumix = form.querySelector('.s-lc-eq-itemco-cont');
    const select = lumix.querySelector('select.elc-unit');
    assert.ok(select);
    const values = [...select.options].map((o) => o.textContent);
    assert.ok(values.includes('04'));
    assert.ok(values.includes('05'));
    assert.equal(select.value, '103110204');
    assert.equal(form.querySelector('.elc-scan-input'), null);
  });

  it('keeps a static badge when there are no other copies', () => {
    const { form } = load();
    const boom = [...form.querySelectorAll('.s-lc-eq-itemco-cont')].find((el) =>
      /Boom Pole/i.test(el.textContent)
    );
    assert.ok(boom);
    assert.equal(boom.querySelector('select.elc-unit'), null);
    assert.match(boom.querySelector('span.elc-unit').textContent, /02/);
  });
});

describe('swapToBarcode drives the native modal', () => {
  it('confirms through LibCal processSwapItem without posting checkout', async () => {
    const { form, document, window } = load();
    attachNativeSwap(document);
    let checkoutPosted = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      checkoutPosted = true;
    });
    const item = form.querySelector('.s-lc-eq-itemco-cont');
    const result = await swap.swapToBarcode(item, '103110205');
    assert.equal(result.ok, true);
    assert.equal(result.hit.eid, '231802');
    assert.equal(document.querySelector('#replacementItemId').value, '231802');
    assert.equal(window.__elcSwapConfirmed, 1);
    assert.equal(checkoutPosted, false);
  });

  it('does not submit when the chosen unit is not in LibCal’s list', async () => {
    const { form, document } = load();
    attachNativeSwap(document);
    let confirmClicks = 0;
    document.addEventListener(
      'click',
      (e) => {
        if (e.target && e.target.id === 'modalbtn') confirmClicks += 1;
      },
      true
    );
    const item = form.querySelector('.s-lc-eq-itemco-cont');
    const result = await swap.swapToBarcode(item, '103110211');
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'no-match');
    assert.equal(confirmClicks, 0);
    assert.match(item.querySelector('.elc-unit-msg').textContent, /isn’t available/);
  });

  it('skips a swap when the unit is already assigned', async () => {
    const { form, document } = load();
    let swapClicks = 0;
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('button.s-lc-swap-item')) swapClicks += 1;
    });
    const item = form.querySelector('.s-lc-eq-itemco-cont');
    const result = await swap.swapToBarcode(item, '103110204');
    assert.equal(result.ok, true);
    assert.equal(result.skipped, true);
    assert.equal(swapClicks, 0);
  });

  it('POSTs swap-item when processSwapItem is not visible', async () => {
    const { form, document, window } = load();
    attachNativeSwap(document, { processSwapItem: false });
    let posted = null;
    window.fetch = async (url, opts) => {
      posted = { url: String(url), opts };
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 1 }),
      };
    };
    const item = form.querySelector('.s-lc-eq-itemco-cont');
    const result = await swap.swapToBarcode(item, '103110205', { timeout: 800 });
    assert.equal(result.ok, true);
    assert.match(posted.url, /\/admin\/equipment\/swap-item/);
    assert.equal(posted.opts.method, 'POST');
    assert.match(String(posted.opts.body), /replacementItemId=231802/);
    assert.equal(window.__elcSwapConfirmed, undefined);
    assert.equal(
      [...document.querySelectorAll('script')].some((s) => /refetchData/.test(s.textContent || '')),
      false
    );
  });

  it('closes the modal via data-bs-dismiss (BS5) or data-dismiss (BS3) when #modalbtnc is gone', () => {
    for (const attr of ['data-bs-dismiss', 'data-dismiss']) {
      const { document } = load();
      document.body.insertAdjacentHTML('beforeend', SWAP_MODAL);
      document.querySelector('#dialog .btn-close').remove();
      const cancel = document.querySelector('#modalbtnc');
      cancel.removeAttribute('id');
      cancel.removeAttribute('data-bs-dismiss');
      cancel.setAttribute(attr, 'modal');
      let clicks = 0;
      cancel.addEventListener('click', () => {
        clicks += 1;
        document.querySelector('#dialog').remove();
      });
      swap.closeSwapModal(document);
      assert.equal(clicks, 1, attr);
    }
  });

  it('hides LibCal’s own picker (BS5 multiselect button), not just the native select', () => {
    const { document } = load();
    document.body.insertAdjacentHTML('beforeend', SWAP_MODAL);
    swap.enhanceSwapModal(document);
    const hidden = document.querySelector('.elc-swap-native');
    assert.ok(hidden.classList.contains('multiselect-native-select'));
    assert.ok(hidden.querySelector('#replacementItemId'));
    assert.ok(hidden.querySelector('button.multiselect'));
    assert.equal(document.querySelector('.elc-swap-ui').closest('.elc-swap-native'), null);
  });

  it('closes the dialog after a manual Swap Item once the list shows the new unit', async () => {
    const { document, window } = load();
    attachNativeSwap(document);
    document.querySelector('button.s-lc-swap-item').click();
    swap.enhanceSwapModal(document);
    const unitSel = document.querySelector('.elc-swap-unit');
    unitSel.value = '231802';
    unitSel.dispatchEvent(new window.Event('change', { bubbles: true }));
    const form = document.querySelector('#s-lc-modal-form');
    form.addEventListener('submit', (e) => e.preventDefault()); // LibCal saves via AJAX

    const done = swap.closeAfterManualSwap(document, '231802', { interval: 5, timeout: 500 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(swap.isSwapModalOpen(document), true, 'must not close before the save lands');

    // LibCal's refetch re-renders the card with the swapped unit.
    document.querySelector('#swap_cb_9000101').value = '231802|9000101|1';
    assert.equal(await done, true);
    assert.equal(swap.isSwapModalOpen(document), false);
  });

  it('manual Swap Item submit starts the close watcher', () => {
    const { document } = load();
    attachNativeSwap(document);
    document.querySelector('button.s-lc-swap-item').click();
    swap.enhanceSwapModal(document);
    const form = document.querySelector('#s-lc-modal-form');
    let prevented = false;
    form.addEventListener('submit', (e) => {
      prevented = e.defaultPrevented;
      e.preventDefault();
    });
    form.dispatchEvent(new document.defaultView.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(prevented, false, 'extension must not block LibCal’s submit');
    document.querySelector('#dialog').remove(); // let the watcher finish
  });

  it('keeps retrying close until BS5 actually hides the modal', async () => {
    const { document } = load();
    attachNativeSwap(document, { ignoreDismiss: 2 });
    document.querySelector('button.s-lc-swap-item').click();
    assert.ok(swap.isSwapModalOpen(document));
    const closed = await swap.closeSwapModal(document, { interval: 5, timeout: 200 });
    assert.equal(closed, true);
    assert.equal(swap.isSwapModalOpen(document), false);
  });

  it('leaves no submit guard behind, so LibCal’s Swap Item still works by hand', async () => {
    const { document, window } = load();
    attachNativeSwap(document, { processSwapItem: false, ignoreDismiss: 99 });
    window.fetch = async () => ({ ok: true, json: async () => ({ status: 1 }) });
    const lumix = document.querySelector('#swap_cb_9000101').closest('.s-lc-eq-itemco-cont');
    await swap.swapToBarcode(lumix, '103110205', { timeout: 500 });

    // The dialog refused to close (simulated); staff now use it manually.
    const form = document.querySelector('#s-lc-modal-form');
    assert.ok(form);
    assert.equal(form.dataset.elcSubmitGuard, undefined);
    let libcalHandled = 0;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      libcalHandled += 1;
    });
    const evt = new window.Event('submit', { bubbles: true, cancelable: true });
    document.body.addEventListener('submit', () => (libcalHandled += 10));
    form.dispatchEvent(evt);
    assert.equal(libcalHandled, 11);
  });

  it('refreshes checkout by submitting LibCal’s search form, not an inline script', () => {
    const { document } = load();
    const search = document.createElement('form');
    search.id = 's-lc-eq-co-form';
    const go = document.createElement('button');
    go.type = 'submit';
    go.id = 's-lc-search-go';
    search.appendChild(go);
    document.body.appendChild(search);
    let clicks = 0;
    go.addEventListener('click', (e) => {
      e.preventDefault();
      clicks += 1;
    });
    swap.requestCheckoutRefresh(document);
    assert.equal(clicks, 1);
    assert.equal(
      [...document.querySelectorAll('script')].some((s) => /refetchData/.test(s.textContent || '')),
      false
    );
  });

  it('changing the dropdown does not submit checkout', async () => {
    const { form, document, window } = load();
    attachNativeSwap(document);
    let submitted = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitted = true;
    });
    const item = form.querySelector('.s-lc-eq-itemco-cont');
    const select = item.querySelector('select.elc-unit');
    select.value = '103110205';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    await swap.waitFor(() => document.querySelector('#modalbtn'), { timeout: 800 });
    assert.equal(submitted, false);
  });
});

describe('grouped swap modal', () => {
  it('collapses duplicate models and defaults the unit dropdown', () => {
    const dom = new JSDOM(`<!doctype html><form id="s-lc-modal-form">
      <div class="modal-body">
        <p>Help</p>
        <input type="hidden" id="currentItemId" value="231801">
        <select id="replacementItemId">
          <option value=""></option>
          <option value="231801">Lumix G7 (BC 103110204)</option>
          <option value="231802">Lumix G7 (BC 103110205)</option>
          <option value="231144">Lumix G7 (BC 103110201)</option>
          <option value="231180">Magnus TR-13 Tripod (BC 101200101)</option>
        </select>
      </div>
      <button type="submit" id="modalbtn" disabled="disabled">Swap Item</button>
    </form>`);
    const { document } = dom.window;
    const grouped = swap.groupReplacementOptions(document.querySelector('#replacementItemId'));
    assert.equal(grouped.order.length, 2);
    assert.equal(grouped.byName.get('Lumix G7').length, 3);

    const ui = swap.enhanceSwapModal(document);
    assert.ok(ui);
    const models = document.querySelector('.elc-swap-model');
    const units = document.querySelector('.elc-swap-unit');
    assert.equal(models.value, 'Lumix G7');
    assert.equal(units.options.length, 3);
    assert.equal(document.querySelector('#replacementItemId').value, units.value);
    assert.equal(document.querySelector('#modalbtn').disabled, false);
  });
});
