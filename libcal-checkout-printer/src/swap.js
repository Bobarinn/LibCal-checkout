/**
 * Same-model unit picker. Changing 04 → 05 drives LibCal's native Swap modal.
 * Different equipment still uses LibCal's own Swap item button.
 */
(function (root, factory) {
  const api = factory(root.ELC || {});
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ELC = Object.assign(root.ELC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (ELC) {
  'use strict';

  const LOG = '[ELC-Swap]';
  const WAIT_MS = 8000;
  const POLL_MS = 50;

  function warn(msg, extra) {
    if (typeof extra === 'undefined') console.warn(LOG, msg);
    else console.warn(LOG, msg, extra);
  }

  function normalizeBarcode(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '').trim();
  }

  function optionLabel(opt) {
    return String((opt && (opt.textContent || opt.label)) || '').replace(/\s+/g, ' ').trim();
  }

  function barcodeFromOptionText(text) {
    const m = String(text || '').match(/\(BC\s*([0-9]+)\)\s*$/i);
    return m ? m[1] : '';
  }

  function buildBarcodeMap(selectEl) {
    const map = new Map();
    if (!selectEl || !selectEl.options) return map;
    for (const opt of Array.from(selectEl.options)) {
      const label = optionLabel(opt);
      const bc = barcodeFromOptionText(label);
      if (!bc || !opt.value) continue;
      map.set(bc, { eid: String(opt.value), label: label });
    }
    return map;
  }

  function findByBarcode(selectEl, scanned) {
    const key = normalizeBarcode(scanned);
    if (!key) return null;
    return buildBarcodeMap(selectEl).get(key) || null;
  }

  function bookedItemName(itemEl) {
    if (!itemEl) return '';
    if (ELC.parseItemName) return ELC.parseItemName(itemEl);
    const h3 = itemEl.querySelector('h3');
    if (!h3) return '';
    const clone = h3.cloneNode(true);
    for (const extra of clone.querySelectorAll('.elc-unit-wrap, .elc-unit, .elc-parts-n')) {
      extra.remove();
    }
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }

  function currentAssignment(itemEl) {
    const cb = itemEl && itemEl.querySelector('input.s-lc-eq-co-cb');
    const parsed = ELC.parseCheckbox ? ELC.parseCheckbox(cb) : { eid: '', bookingItemId: '' };
    const details = itemEl.querySelector('.elc-item-details') || itemEl;
    const barcode = ELC.valueAfterLabel ? ELC.valueAfterLabel(details, 'Barcode:') : '';
    const unit = ELC.unitNumberFromBarcode
      ? ELC.unitNumberFromBarcode(barcode)
      : normalizeBarcode(barcode).slice(-2);
    return {
      eid: parsed.eid || '',
      bookingItemId: parsed.bookingItemId || '',
      barcode: normalizeBarcode(barcode),
      unit: unit,
    };
  }

  function siblingUnits(itemEl) {
    const current = currentAssignment(itemEl);
    const rec =
      ELC.lookupEquipment && current.barcode ? ELC.lookupEquipment(current.barcode) : null;
    const model = (rec && rec.name) || bookedItemName(itemEl);
    const list = ELC.unitsForModel && model ? ELC.unitsForModel(model).slice() : [];
    if (current.barcode && !list.some((u) => u.barcode === current.barcode)) {
      list.unshift({
        barcode: current.barcode,
        eid: current.eid,
        name: model,
        unit: current.unit || '—',
        status: 'Assigned',
      });
      list.sort((a, b) =>
        String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true })
      );
    }
    return { current: current, model: model, units: list };
  }

  function waitFor(predicate, opts) {
    const timeout = (opts && opts.timeout) || WAIT_MS;
    const interval = (opts && opts.interval) || POLL_MS;
    const now =
      typeof performance !== 'undefined' && performance.now
        ? () => performance.now()
        : () => Date.now();
    return new Promise((resolve, reject) => {
      const start = now();
      function tick() {
        let result;
        try {
          result = predicate();
        } catch (err) {
          reject(err);
          return;
        }
        if (result) {
          resolve(result);
          return;
        }
        if (now() - start >= timeout) {
          reject(new Error('timeout'));
          return;
        }
        setTimeout(tick, interval);
      }
      tick();
    });
  }

  function jq(doc) {
    const win = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
    return win && win.jQuery ? win.jQuery : null;
  }

  function modelNameFromLabel(label) {
    return String(label || '')
      .replace(/\s*\(BC\s*[0-9]+\)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function groupReplacementOptions(selectEl) {
    const order = [];
    const byName = new Map();
    if (!selectEl || !selectEl.options) return { order: order, byName: byName };
    for (const opt of Array.from(selectEl.options)) {
      if (!opt.value) continue;
      const label = optionLabel(opt);
      const barcode = barcodeFromOptionText(label);
      const name = modelNameFromLabel(label);
      if (!name) continue;
      const unit = ELC.unitNumberFromBarcode
        ? ELC.unitNumberFromBarcode(barcode)
        : barcode.slice(-2);
      if (!byName.has(name)) {
        byName.set(name, []);
        order.push(name);
      }
      byName.get(name).push({
        eid: String(opt.value),
        barcode: barcode,
        unit: unit || '—',
        label: label,
        name: name,
      });
    }
    for (const units of byName.values()) {
      units.sort((a, b) =>
        String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true })
      );
    }
    return { order: order, byName: byName };
  }

  function nameForEid(eid) {
    const cat = ELC.EQUIPMENT_BY_BARCODE || {};
    const want = String(eid || '');
    for (const rec of Object.values(cat)) {
      if (String(rec.eid) === want) return rec.name;
    }
    return '';
  }

  function setSilentSwap(doc, on) {
    const root = doc.documentElement;
    if (!root) return;
    root.classList.toggle('elc-silent-swap', Boolean(on));
  }

  /** Open = present and not display:none. Avoids .in (BS3) vs .show (BS5). */
  function isSwapModalOpen(doc) {
    const dialog = doc.querySelector('#dialog');
    if (!dialog || !dialog.isConnected || dialog.hidden) return false;
    const win = doc.defaultView;
    return !(win && win.getComputedStyle && win.getComputedStyle(dialog).display === 'none');
  }

  /**
   * Ask LibCal to close the modal, then keep asking until it is really hidden: BS5
   * ignores a dismiss while the fade-in is still running, which used to leave the
   * silent-swap dialog open (and later visible, with a stale form).
   */
  function closeSwapModal(doc, opts) {
    requestModalClose(doc);
    const timeout = (opts && opts.timeout) || 2000;
    const interval = (opts && opts.interval) || 250;
    const later = (doc.defaultView && doc.defaultView.setTimeout) || setTimeout;
    return new Promise((resolve) => {
      let waited = 0;
      function check() {
        if (!isSwapModalOpen(doc)) return resolve(true);
        if (waited >= timeout) {
          warn('swap modal did not close');
          return resolve(false);
        }
        waited += interval;
        requestModalClose(doc);
        later(check, interval);
      }
      later(check, interval);
    });
  }

  function requestModalClose(doc) {
    // #modalbtnc is the stable hook; BS5 renamed data-dismiss → data-bs-dismiss.
    const cancel = doc.querySelector(
      '#modalbtnc, #dialog [data-bs-dismiss="modal"], #dialog [data-dismiss="modal"]'
    );
    if (cancel) {
      cancel.click();
      return;
    }
    const dialog = doc.querySelector('#dialog');
    if (!dialog) return;
    const $ = jq(doc);
    if ($ && $.fn && $.fn.modal) {
      $(dialog).modal('hide');
      return;
    }
    const win = doc.defaultView;
    const Modal = win && win.bootstrap && win.bootstrap.Modal;
    if (Modal && Modal.getOrCreateInstance) Modal.getOrCreateInstance(dialog).hide();
  }

  function enableSwapButton(doc, select) {
    const btn = doc.querySelector('#modalbtn');
    const chosen = select && select.value;
    const enabled = Boolean(chosen) && chosen !== '0';
    if (!btn) return enabled;
    btn.disabled = !enabled;
    if (enabled) btn.removeAttribute('disabled');
    else btn.setAttribute('disabled', 'disabled');
    const $ = jq(doc);
    if ($ && btn) {
      try {
        $(btn).prop('disabled', !enabled);
      } catch (err) {
        warn('jquery disable failed', err);
      }
    }
    return enabled;
  }

  function chooseReplacement(select, eid) {
    const doc = select.ownerDocument;
    const $ = jq(doc);
    const value = String(eid);
    // The native <select> is the source of truth. The BS5 page no longer loads
    // bootstrap-select, so the selectpicker sync below is optional.
    select.value = value;
    if ($ && $.fn && $.fn.selectpicker) {
      try {
        $(select).selectpicker('val', value);
      } catch (err) {
        warn('selectpicker val failed', err);
      }
    }
    let triggered = false;
    if ($) {
      try {
        $(select).trigger('change');
        triggered = true;
      } catch (err) {
        warn('jquery change failed', err);
      }
    }
    if (!triggered) {
      const Win = doc.defaultView;
      const EventCtor = Win && Win.Event ? Win.Event : Event;
      select.dispatchEvent(new EventCtor('change', { bubbles: true }));
    }
    return enableSwapButton(doc, select);
  }

  async function waitForSwapSelect(doc, timeout) {
    return waitFor(() => {
      const el = doc.querySelector('#replacementItemId');
      if (!el || !el.options) return null;
      if (!Array.from(el.options).some((o) => o.value)) return null;
      return el;
    }, { timeout: timeout });
  }

  function blockSubmit(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  /**
   * Block native submits only while a silent swap is in flight. Must be removed
   * afterwards (unguardModalForm): a guard left on the form made LibCal's own
   * Swap Item button do nothing when that dialog was later used by hand.
   */
  function guardModalForm(doc) {
    const form = doc.querySelector('#s-lc-modal-form');
    if (!form || form.dataset.elcSubmitGuard === '1') return form;
    form.dataset.elcSubmitGuard = '1';
    form.addEventListener('submit', blockSubmit, true);
    return form;
  }

  function unguardModalForm(doc) {
    for (const form of doc.querySelectorAll('form[data-elc-submit-guard]')) {
      form.removeEventListener('submit', blockSubmit, true);
      delete form.dataset.elcSubmitGuard;
    }
  }

  function serializeSwapForm(form, eid) {
    const params = new URLSearchParams();
    if (!form) {
      if (eid) params.set('replacementItemId', String(eid));
      return params;
    }
    const fields = form.querySelectorAll('input[name], select[name], textarea[name]');
    for (const el of fields) {
      if (el.disabled) continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      params.append(el.name, el.value);
    }
    if (eid) params.set('replacementItemId', String(eid));
    return params;
  }

  function requestCheckoutRefresh(doc) {
    // LibCal's search form already has onsubmit="return refetchData()".
    // Clicking that submit control runs page JS; injecting a <script> is blocked by CSP.
    const go = doc.querySelector('#s-lc-search-go');
    if (go) {
      go.click();
      return true;
    }
    const search = doc.querySelector('#s-lc-eq-co-form');
    if (search && typeof search.requestSubmit === 'function') {
      try {
        search.requestSubmit();
        return true;
      } catch (err) {
        warn('requestSubmit failed', err);
      }
    }
    if (search) {
      search.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return true;
    }
    return false;
  }

  async function postSwapRequest(doc, eid) {
    const form = guardModalForm(doc);
    const replacement = form && form.querySelector('#replacementItemId');
    if (replacement) replacement.value = String(eid);
    const params = serializeSwapForm(form, eid);
    if (!params.get('replacementItemId')) {
      return { ok: false, reason: 'no-form' };
    }

    const win = doc.defaultView;
    const fetchFn = (win && win.fetch) || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) return { ok: false, reason: 'no-fetch' };

    const res = await fetchFn.call(win || globalThis, '/admin/equipment/swap-item', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01',
      },
      body: params.toString(),
      credentials: 'same-origin',
    });
    if (!res || !res.ok) {
      return { ok: false, reason: 'http', status: res && res.status };
    }
    try {
      const data = typeof res.json === 'function' ? await res.json() : null;
      if (data && typeof data.status === 'number' && data.status <= 0) {
        return { ok: false, reason: 'libcal', message: data.error_msg || '' };
      }
    } catch (err) {
      // Non-JSON 200 is still a completed swap.
    }
    return { ok: true };
  }

  async function confirmLibCalSwap(doc, eid) {
    guardModalForm(doc);
    const win = doc.defaultView;
    // Tests (and any non-isolated world) can call LibCal's helper directly.
    if (win && typeof win.processSwapItem === 'function') {
      win.processSwapItem();
      return true;
    }
    try {
      const posted = await postSwapRequest(doc, eid);
      if (!posted.ok) {
        warn('swap POST failed', posted);
        return false;
      }
    } catch (err) {
      warn('swap POST failed', err);
      return false;
    }
    await closeSwapModal(doc);
    requestCheckoutRefresh(doc);
    return true;
  }

  function checkboxesForEid(doc, eid) {
    return doc.querySelectorAll('input.s-lc-eq-co-cb[value^="' + String(eid).replace(/"/g, '') + '|"]')
      .length;
  }

  /**
   * Manual Swap Item: LibCal saves the swap and refreshes the list, but on the BS5 page
   * its dialog can stay open. Once the refreshed list shows the new unit (one more
   * checkbox for that eid than before), close the dialog if LibCal hasn't.
   */
  function closeAfterManualSwap(doc, eid, opts) {
    if (!eid) return Promise.resolve(false);
    const before = checkboxesForEid(doc, eid);
    return waitFor(() => checkboxesForEid(doc, eid) > before || !isSwapModalOpen(doc), {
      timeout: (opts && opts.timeout) || 15000,
      interval: (opts && opts.interval) || 200,
    })
      .then(() => (isSwapModalOpen(doc) ? closeSwapModal(doc) : true))
      .catch(() => false);
  }

  function fillUnitSelect(unitSel, units, preferredEid) {
    unitSel.innerHTML = '';
    for (const u of units) {
      const opt = unitSel.ownerDocument.createElement('option');
      opt.value = u.eid;
      opt.textContent = u.unit;
      unitSel.appendChild(opt);
    }
    if (preferredEid && units.some((u) => u.eid === preferredEid)) {
      unitSel.value = preferredEid;
    } else if (units[0]) {
      unitSel.value = units[0].eid;
    }
  }

  function enhanceSwapModal(doc) {
    const form = doc.querySelector('#s-lc-modal-form');
    const select = doc.querySelector('#replacementItemId');
    if (!form || !select || form.querySelector('.elc-swap-ui')) return null;
    if (doc.documentElement.classList.contains('elc-silent-swap')) return null;
    // Staff will use this dialog by hand; never let a leftover guard eat Swap Item.
    unguardModalForm(doc);

    const grouped = groupReplacementOptions(select);
    if (!grouped.order.length) return null;

    const body = form.querySelector('.modal-body') || form;
    const help = body.querySelector(':scope > p');
    if (help) help.classList.add('elc-swap-help');

    // Hide LibCal's picker along with the native <select>. The picker library changes
    // (BS3 bootstrap-select, BS5 bootstrap-multiselect with its own dropdown button), so
    // hide whatever wraps the select directly under the modal body, not a plugin class.
    let picker = select;
    while (picker.parentElement && picker.parentElement !== body && body.contains(picker.parentElement)) {
      picker = picker.parentElement;
    }
    picker.classList.add('elc-swap-native');

    const ui = doc.createElement('div');
    ui.className = 'elc-swap-ui';

    const modelLab = doc.createElement('label');
    modelLab.className = 'elc-swap-field';
    const modelCap = doc.createElement('span');
    modelCap.textContent = 'Equipment';
    const modelSel = doc.createElement('select');
    modelSel.className = 'elc-swap-model';
    modelSel.setAttribute('form', 'elc-unbound');
    for (const name of grouped.order) {
      const opt = doc.createElement('option');
      opt.value = name;
      const n = grouped.byName.get(name).length;
      opt.textContent = n > 1 ? name + '  ·  ' + n + ' units' : name;
      modelSel.appendChild(opt);
    }
    modelLab.appendChild(modelCap);
    modelLab.appendChild(modelSel);

    const unitLab = doc.createElement('label');
    unitLab.className = 'elc-swap-field elc-swap-field-unit';
    const unitCap = doc.createElement('span');
    unitCap.textContent = 'Unit';
    const unitSel = doc.createElement('select');
    unitSel.className = 'elc-swap-unit';
    unitSel.setAttribute('form', 'elc-unbound');
    unitLab.appendChild(unitCap);
    unitLab.appendChild(unitSel);

    ui.appendChild(modelLab);
    ui.appendChild(unitLab);
    body.appendChild(ui);

    const currentEid = (doc.querySelector('#currentItemId') || {}).value || '';
    const currentName = nameForEid(currentEid);
    if (currentName && grouped.byName.has(currentName)) modelSel.value = currentName;

    function apply() {
      const units = grouped.byName.get(modelSel.value) || [];
      unitLab.hidden = units.length <= 1;
      fillUnitSelect(unitSel, units, unitSel.value);
      chooseReplacement(select, unitSel.value);
    }

    modelSel.addEventListener('change', apply);
    unitSel.addEventListener('change', () => chooseReplacement(select, unitSel.value));
    // Observe only; LibCal's own submit handler does the save.
    form.addEventListener('submit', () => closeAfterManualSwap(doc, select.value));
    apply();
    return ui;
  }

  function bindSwapModalWatcher(doc) {
    if (!doc || doc.documentElement.dataset.elcSwapWatch === '1') return;
    const Win = doc.defaultView;
    const Observer = Win && Win.MutationObserver;
    if (!Observer) return;
    doc.documentElement.dataset.elcSwapWatch = '1';
    const mo = new Observer(() => {
      if (doc.querySelector('#replacementItemId') && !doc.querySelector('.elc-swap-ui')) {
        try {
          enhanceSwapModal(doc);
        } catch (err) {
          warn('enhance swap modal failed', err);
        }
      }
    });
    mo.observe(doc.documentElement, { childList: true, subtree: true });
  }

  function unitWrap(itemEl) {
    return itemEl.querySelector('.elc-unit-wrap');
  }

  function setFeedback(itemEl, kind, message) {
    const wrap = unitWrap(itemEl);
    if (!wrap) return;
    wrap.classList.remove('elc-unit-ok', 'elc-unit-err', 'elc-unit-busy');
    if (kind) wrap.classList.add('elc-unit-' + kind);
    const msg = wrap.querySelector('.elc-unit-msg');
    if (msg) {
      msg.hidden = !message;
      msg.textContent = message || '';
    }
    const select = wrap.querySelector('select.elc-unit');
    if (select) select.title = message || 'Change unit';
  }

  async function swapToBarcode(itemEl, barcodeRaw, opts) {
    const timeout = (opts && opts.timeout) || WAIT_MS;
    const doc = itemEl.ownerDocument;
    const barcode = normalizeBarcode(barcodeRaw);
    const swapBtn = itemEl.querySelector('button.s-lc-swap-item');
    if (!swapBtn) {
      warn('no Swap item button on this card');
      setFeedback(itemEl, 'err', 'Use Swap item');
      return { ok: false, reason: 'no-swap-button' };
    }
    if (swapBtn.tagName === 'BUTTON') swapBtn.type = 'button';
    if (!barcode) {
      setFeedback(itemEl, 'err', 'Pick a unit');
      return { ok: false, reason: 'empty' };
    }

    const current = currentAssignment(itemEl);
    if (current.barcode && current.barcode === barcode) {
      return { ok: true, reason: 'already-assigned', skipped: true };
    }

    setFeedback(itemEl, 'busy', '');
    setSilentSwap(doc, true);

    try {
      swapBtn.click();
      const select = await waitForSwapSelect(doc, timeout);

      const hit = findByBarcode(select, barcode);
      if (!hit) {
        await closeSwapModal(doc);
        const unit = barcode.slice(-2);
        setFeedback(itemEl, 'err', 'Unit ' + unit + ' isn’t available');
        return { ok: false, reason: 'no-match', scanned: barcode };
      }

      if (current.eid && current.eid === hit.eid) {
        await closeSwapModal(doc);
        return { ok: true, reason: 'already-assigned', skipped: true, hit: hit };
      }

      chooseReplacement(select, hit.eid);
      enableSwapButton(doc, select);
      const confirmed = await confirmLibCalSwap(doc, hit.eid);
      if (!confirmed) {
        await closeSwapModal(doc);
        setFeedback(itemEl, 'err', 'Couldn’t confirm in LibCal');
        warn('swap confirm failed');
        return { ok: false, reason: 'no-confirm' };
      }
      setFeedback(itemEl, 'ok', '');
      return { ok: true, hit: hit, from: current };
    } catch (err) {
      warn('unit swap failed', err);
      await closeSwapModal(doc);
      setFeedback(itemEl, 'err', 'Couldn’t load units');
      return { ok: false, reason: 'timeout', error: err };
    } finally {
      unguardModalForm(doc);
      const later = doc.defaultView && doc.defaultView.setTimeout ? doc.defaultView.setTimeout : setTimeout;
      later(() => setSilentSwap(doc, false), 800);
    }
  }

  function renderStaticBadge(doc, unit) {
    const badge = doc.createElement('span');
    badge.className = 'elc-unit';
    badge.textContent = unit;
    return badge;
  }

  function injectUnitPicker(item) {
    if (!item || item.querySelector('.elc-unit-wrap, h3 > .elc-unit')) return null;
    bindSwapModalWatcher(item.ownerDocument);
    const h3 = item.querySelector('.elc-item-details h3, h3');
    if (!h3) return null;
    const doc = item.ownerDocument;
    const { current, units } = siblingUnits(item);
    const unit = current.unit || '';
    if (!unit && !units.length) return null;

    const wrap = doc.createElement('span');
    wrap.className = 'elc-unit-wrap';

    if (units.length <= 1) {
      wrap.appendChild(renderStaticBadge(doc, unit || '—'));
      h3.appendChild(wrap);
      return wrap;
    }

    const select = doc.createElement('select');
    select.className = 'elc-unit';
    select.setAttribute('aria-label', 'Change unit number');
    select.setAttribute('form', 'elc-unbound');
    select.title = 'Change unit';
    for (const u of units) {
      const opt = doc.createElement('option');
      opt.value = u.barcode;
      opt.textContent = u.unit;
      if (u.barcode === current.barcode || u.unit === current.unit) opt.selected = true;
      select.appendChild(opt);
    }
    if (current.barcode) select.value = current.barcode;

    const msg = doc.createElement('span');
    msg.className = 'elc-unit-msg';
    msg.hidden = true;
    msg.setAttribute('role', 'status');

    let inflight = false;
    select.addEventListener('click', (e) => e.stopPropagation());
    select.addEventListener('mousedown', (e) => e.stopPropagation());
    wrap.addEventListener('click', (e) => e.stopPropagation());
    select.addEventListener('change', async (e) => {
      e.stopPropagation();
      if (inflight) return;
      const next = select.value;
      const prev = currentAssignment(item).barcode;
      if (!next || next === prev) return;
      inflight = true;
      select.disabled = true;
      try {
        const result = await swapToBarcode(item, next);
        if (!result.ok) select.value = prev;
      } finally {
        inflight = false;
        select.disabled = false;
      }
    });

    wrap.appendChild(select);
    wrap.appendChild(msg);
    h3.appendChild(wrap);
    return wrap;
  }

  return {
    normalizeBarcode,
    barcodeFromOptionText,
    buildBarcodeMap,
    findByBarcode,
    bookedItemName,
    siblingUnits,
    groupReplacementOptions,
    waitFor,
    closeSwapModal,
    isSwapModalOpen,
    unguardModalForm,
    closeAfterManualSwap,
    chooseReplacement,
    enableSwapButton,
    swapToBarcode,
    enhanceSwapModal,
    bindSwapModalWatcher,
    injectUnitPicker,
    injectScanField: injectUnitPicker,
    confirmLibCalSwap,
    requestCheckoutRefresh,
  };
});
