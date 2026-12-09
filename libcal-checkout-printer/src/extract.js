/**
 * LibCal checkout DOM → data. Pure helpers; no LibCal mutation.
 * Content-script global: ELC.*  |  Node: module.exports
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ELC = Object.assign(root.ELC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TEXT_NODE = 3;
  const LOG = '[ELC-Printer]';

  // Stable LibCal hooks only (ids, s-lc-* classes, data-*, semantic tags). Never Bootstrap
  // layout/utility classes — LibCal swapped BS3 → BS5 in Sep 2026 and those all changed.
  const FORM_SEL = '#s-lc-eq-coform';
  const ITEM_SEL = '.s-lc-eq-itemco-cont';
  const CHECKBOX_SEL = 'input.s-lc-eq-co-cb';
  const CHECKBOX_WRAP_SEL = '[id^="eid_"]';

  function warn(msg, extra) {
    if (typeof extra === 'undefined') {
      console.warn(LOG, msg);
    } else {
      console.warn(LOG, msg, extra);
    }
  }

  function collapseWs(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Text immediately following a <strong>Label:</strong> within a scope element.
   * Value may be a text node or wrapped in an <a> (Return, Booking ID).
   */
  function valueAfterLabel(scope, labelText) {
    if (!scope) return '';
    const needle = labelText.toLowerCase();
    const strong = Array.from(scope.querySelectorAll('strong')).find((el) =>
      collapseWs(el.textContent).toLowerCase().startsWith(needle)
    );
    if (!strong) return '';
    let n = strong.nextSibling;
    while (n && n.nodeType === TEXT_NODE && !collapseWs(n.textContent)) {
      n = n.nextSibling;
    }
    if (!n) return '';
    return collapseWs(n.textContent);
  }

  function parseCheckbox(cb) {
    const parts = String((cb && cb.value) || '').split('|');
    return {
      eid: parts[0] || '',
      bookingItemId: parts[1] || '',
      swapFlag: parts.length > 2 ? parts[2] : '0',
    };
  }

  function parseProcedure(item) {
    if (!item) return [];
    const alert = item.querySelector('.alert-info');
    if (!alert) return [];
    const raw = collapseWs(alert.textContent).replace(/^Check Out Procedure:\s*/i, '');
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((label) => ({ label }));
  }

  function parseBookingId(item) {
    if (!item) return '';
    const a = item.querySelector('[data-bookid]');
    return a ? a.getAttribute('data-bookid') || '' : '';
  }

  function parseBookingItemId(item, fallback) {
    if (!item) return fallback || '';
    const a = item.querySelector('a.s-lc-booking-edit-date[data-id]');
    const id = a ? a.getAttribute('data-id') : '';
    return id || fallback || '';
  }

  /**
   * The patron group an item (or any node inside one) belongs to: the nearest ancestor
   * holding exactly one <h2>. Purely structural — BS3 wrapped groups in
   * .s-lc-check-in-out-row, BS5 in .vstack; neither class is relied on.
   * An ancestor with several <h2>s is a shared container, not a group → null.
   */
  function patronGroupOf(el) {
    if (!el || !el.closest) return null;
    const form = el.closest(FORM_SEL);
    const item = el.closest(ITEM_SEL) || el;
    let node = item.parentElement;
    while (node && node !== form) {
      const heads = node.querySelectorAll('h2');
      if (heads.length === 1) return node;
      if (heads.length > 1) return null;
      node = node.parentElement;
    }
    return null;
  }

  /** Distinct patron groups under root, in page order. */
  function patronGroups(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope) return [];
    const groups = [];
    for (const item of scope.querySelectorAll(ITEM_SEL)) {
      const group = patronGroupOf(item);
      if (group && !groups.includes(group)) groups.push(group);
    }
    return groups;
  }

  /**
   * Patron header: "Full Name - email@baylor.edu (N Items )". The email may be plain text
   * or an <a class="s-lc-email-patron" href="#"> (BS5) — never a mailto: link.
   */
  function parsePatron(row) {
    const empty = { name: '', email: '', itemCount: null };
    if (!row) return empty;
    const h2 = row.querySelector('h2');
    const text = h2 ? collapseWs(h2.textContent) : '';
    const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.\w+/);
    const email = emailMatch ? emailMatch[0] : '';
    const name = text.split(' - ')[0].trim();
    const countMatch = text.match(/\((\d+)\s*Items?\s*\)/i);
    const itemCount = countMatch ? parseInt(countMatch[1], 10) : null;
    return { name, email, itemCount };
  }

  function isNoteEl(el) {
    return /^Note:\s*\S/i.test(collapseWs(el.textContent));
  }

  /**
   * Innermost elements whose text reads "Note: …". LibCal renders these as
   * <div id="already_co_warn_…"><strong>Note:</strong> text</div> (label and text in
   * separate nodes), or as <p>Note: text</p>.
   */
  function noteHolders(item) {
    if (!item) return [];
    return Array.from(item.querySelectorAll('*')).filter(
      (el) => isNoteEl(el) && !Array.from(el.children).some(isNoteEl)
    );
  }

  function parseNotes(item) {
    const notes = [];
    for (const el of noteHolders(item)) {
      const body = collapseWs(el.textContent).replace(/^Note:\s*/i, '');
      if (!notes.includes(body)) notes.push(body);
    }
    return notes;
  }

  /** <h3> first (ignoring our injected unit picker / parts chip), then LibCal's aria-label. */
  function parseItemName(item) {
    if (!item) return '';
    const h3 = item.querySelector('h3');
    if (h3) {
      const clone = h3.cloneNode(true);
      for (const extra of clone.querySelectorAll('.elc-unit-wrap, .elc-unit, .elc-parts-n')) {
        extra.remove();
      }
      const name = collapseWs(clone.textContent);
      if (name) return name;
    }
    const labelled = item.querySelector('[aria-label]:not(.elc-parts):not(.elc-unit)');
    return labelled ? collapseWs(labelled.getAttribute('aria-label')) : '';
  }

  /** Element holding the Barcode / Asset / Serial <strong> labels (the h3's container). */
  function itemDetails(item) {
    const h3 = item && item.querySelector('h3');
    return (h3 && h3.parentElement) || item;
  }

  function parseImageUrl(item) {
    const img = item.querySelector('img');
    return img ? img.getAttribute('src') || '' : '';
  }

  function parseBookingMeta(item) {
    const caption = item.querySelector('.caption.caption_name') || item;
    return {
      bookingId: parseBookingId(item),
      pickUp: valueAfterLabel(caption, 'Pick up:'),
      return: valueAfterLabel(caption, 'Return:'),
      location: valueAfterLabel(caption, 'Location:'),
      category: valueAfterLabel(caption, 'Category:'),
    };
  }

  function parseEquipmentItem(item, cb) {
    const parsed = parseCheckbox(cb);
    const details = itemDetails(item);
    const orig = cb && cb.getAttribute('data-orig');
    const swapped =
      (parsed.swapFlag && parsed.swapFlag !== '0') ||
      (orig && parsed.eid && orig.split('|')[0] !== parsed.eid);
    return {
      eid: parsed.eid,
      bookingItemId: parseBookingItemId(item, parsed.bookingItemId),
      swapFlag: parsed.swapFlag,
      swapped: Boolean(swapped),
      name: parseItemName(item),
      barcode: valueAfterLabel(details, 'Barcode:'),
      assetNumber: valueAfterLabel(details, 'Asset Number:'),
      serialNumber: valueAfterLabel(details, 'Serial Number:'),
      checkoutProcedure: parseProcedure(item),
      notes: parseNotes(item),
      imageUrl: parseImageUrl(item),
    };
  }

  /**
   * Unit number is the last two digits of the barcode (e.g. 103110205 → "05").
   * Falls back to a trailing number on the asset name.
   */
  function equipmentNumber(item) {
    const digits = String((item && item.barcode) || '').replace(/\D/g, '');
    if (digits.length >= 2) return digits.slice(-2);
    const asset = String((item && item.assetNumber) || '').trim();
    const m = asset.match(/(\d{1,2})\s*$/);
    return m ? m[1].padStart(2, '0') : '';
  }

  function displayEquipmentTitle(item) {
    const name = (item && item.name) || 'Untitled item';
    const num = equipmentNumber(item);
    const n = ((item && item.checkoutProcedure) || []).length;
    const parts = n ? `${n} part${n === 1 ? '' : 's'}` : '';
    if (num && parts) return `${name} - ${num} - ${parts}`;
    if (num) return `${name} - ${num}`;
    if (parts) return `${name} - ${parts}`;
    return name;
  }

  function patronGroupKey(patron) {
    const email = (patron.email || '').trim().toLowerCase();
    if (email) return email;
    const name = (patron.name || '').trim().toLowerCase();
    return name || 'unknown';
  }

  /**
   * @param {ParentNode} [root]
   * @returns {object[]} PatronSheet[]
   */
  function extractSelectedSheets(root) {
    const doc = root && root.querySelectorAll ? root : (typeof document !== 'undefined' ? document : null);
    if (!doc) return [];
    const checked = Array.from(doc.querySelectorAll(CHECKBOX_SEL + ':checked'));
    if (!checked.length) return [];

    const sheetsByKey = new Map();
    const sheetOrder = [];

    for (const cb of checked) {
      const itemEl = cb.closest(ITEM_SEL);
      const row = patronGroupOf(itemEl);
      if (!itemEl || !row) {
        warn('checked checkbox missing item/row ancestor', cb.id || cb.value);
        continue;
      }
      const patron = parsePatron(row);
      const key = patronGroupKey(patron);
      let sheet = sheetsByKey.get(key);
      if (!sheet) {
        sheet = {
          patronName: patron.name,
          patronEmail: patron.email,
          bookings: [],
          _bookingMap: new Map(),
        };
        sheetsByKey.set(key, sheet);
        sheetOrder.push(sheet);
      }
      const meta = parseBookingMeta(itemEl);
      const bookingKey = meta.bookingId || '__none__';
      let group = sheet._bookingMap.get(bookingKey);
      if (!group) {
        group = { meta, items: [] };
        sheet._bookingMap.set(bookingKey, group);
        sheet.bookings.push(group);
      }
      group.items.push(parseEquipmentItem(itemEl, cb));
    }

    for (const sheet of sheetOrder) {
      delete sheet._bookingMap;
    }
    return sheetOrder;
  }

  /**
   * Summaries used by the accordion header (reads all items in a row, not just checked).
   */
  function summarizeRow(row) {
    const patron = parsePatron(row);
    const items = Array.from(row.querySelectorAll(ITEM_SEL));
    const checkboxes = Array.from(row.querySelectorAll(CHECKBOX_SEL));
    const selected = checkboxes.filter((cb) => cb.checked).length;
    const notes = [];
    const seen = new Set();
    let firstMeta = null;
    const bookingIds = new Set();
    for (const item of items) {
      if (!firstMeta) firstMeta = parseBookingMeta(item);
      const bid = parseBookingId(item);
      if (bid) bookingIds.add(bid);
      for (const n of parseNotes(item)) {
        if (!seen.has(n)) {
          seen.add(n);
          notes.push(n);
        }
      }
    }
    return {
      patron,
      itemCount: patron.itemCount != null ? patron.itemCount : items.length,
      selectedCount: selected,
      checkboxCount: checkboxes.length,
      notes,
      pickUp: firstMeta ? firstMeta.pickUp : '',
      return: firstMeta ? firstMeta.return : '',
      bookingCount: bookingIds.size,
    };
  }

  /**
   * Startup self-check so the next LibCal markup change surfaces loudly.
   * `missing` = hooks the extension can't work without (show a banner);
   * `soft` = hooks that can legitimately be absent (console only).
   * An empty list (or one still loading) has nothing to verify.
   */
  function checkMarkup(doc) {
    const missing = [];
    const soft = [];
    const form = doc && doc.querySelector(FORM_SEL);
    if (!form) return { missing: ['checkout form (' + FORM_SEL + ')'], soft };
    const items = Array.from(form.querySelectorAll(ITEM_SEL));
    if (!items.length) return { missing, soft };

    const required = [
      ['checkboxes', CHECKBOX_SEL],
      ['checkbox wrappers', CHECKBOX_WRAP_SEL],
      ['booking details', '.caption_name'],
      ['booking ids', '[data-bookid]'],
    ];
    for (const [label, sel] of required) {
      if (!form.querySelector(sel)) missing.push(label + ' (' + sel + ')');
    }
    if (!doc.querySelector('#s-lc-eq-cosubbtn')) missing.push('Check Out button (#s-lc-eq-cosubbtn)');
    if (items.some((item) => !patronGroupOf(item))) missing.push('patron groups (h2 + items)');
    if (items.some((item) => !parseItemName(item))) missing.push('item names (h3)');

    if (!form.querySelector('.s-lc-swap-item')) soft.push('Swap item buttons (.s-lc-swap-item)');
    if (!form.querySelector('.alert-info')) soft.push('Check Out Procedure (.alert-info)');
    return { missing, soft };
  }

  function formatPickupSummary(pickUp, ret) {
    const compact = compactLibCalDate(pickUp);
    const compactRet = compactLibCalDate(ret);
    if (!compact && !compactRet) return '';
    if (compact && compactRet) return `Pick up ${compact} · Return ${compactRet}`;
    if (compact) return `Pick up ${compact}`;
    return `Return ${compactRet}`;
  }

  function compactLibCalDate(raw) {
    const s = collapseWs(raw);
    if (!s) return '';
    const m = s.match(
      /(\d{1,2}:\d{2}\s*[ap]m)\s+(\w+day),?\s+(\w+)\s+(\d{1,2}),?\s+(\d{4})/i
    );
    if (!m) return s;
    const days = {
      sunday: 'Sun',
      monday: 'Mon',
      tuesday: 'Tue',
      wednesday: 'Wed',
      thursday: 'Thu',
      friday: 'Fri',
      saturday: 'Sat',
    };
    const months = {
      january: 'Jan',
      february: 'Feb',
      march: 'Mar',
      april: 'Apr',
      may: 'May',
      june: 'Jun',
      july: 'Jul',
      august: 'Aug',
      september: 'Sep',
      october: 'Oct',
      november: 'Nov',
      december: 'Dec',
    };
    const day = days[m[2].toLowerCase()] || m[2].slice(0, 3);
    const month = months[m[3].toLowerCase()] || m[3].slice(0, 3);
    return `${day} ${month} ${m[4]}, ${m[1].replace(/\s+/g, '').toLowerCase()}`;
  }

  return {
    FORM_SEL,
    ITEM_SEL,
    CHECKBOX_SEL,
    CHECKBOX_WRAP_SEL,
    valueAfterLabel,
    parseCheckbox,
    parseProcedure,
    parseBookingId,
    patronGroupOf,
    patronGroups,
    parsePatron,
    parseNotes,
    noteHolders,
    parseItemName,
    itemDetails,
    checkMarkup,
    parseBookingMeta,
    parseEquipmentItem,
    extractSelectedSheets,
    summarizeRow,
    formatPickupSummary,
    patronGroupKey,
    equipmentNumber,
    displayEquipmentTitle,
    warn,
  };
});
