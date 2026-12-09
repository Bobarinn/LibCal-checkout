/**
 * Collapsible patron booking groups + whole-booking selection.
 * Moves existing nodes into wrappers; never clones or detaches items from the form.
 * Collapse uses display:none so checked boxes still submit with LibCal's form.
 */
(function (root, factory) {
  const api = factory(root.ELC || {});
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ELC = Object.assign(root.ELC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (ELC) {
  'use strict';

  const DEFAULT_COLLAPSED = true;
  const ENHANCED_ATTR = 'elcEnhanced';
  const TOOLBAR_ID = 'elc-group-toolbar';
  const ITEM_SEL = '.s-lc-eq-itemco-cont';
  const groupState = new Map();

  // Patron groups are found structurally (see ELC.patronGroupOf), never by wrapper class.
  function groupsIn(form) {
    return ELC.patronGroups ? ELC.patronGroups(form) : [];
  }

  function enhancedGroupsIn(form) {
    return groupsIn(form).filter((row) => row.dataset[ENHANCED_ATTR] === '1');
  }

  function patronKey(row) {
    const patron = ELC.parsePatron ? ELC.parsePatron(row) : { name: '', email: '' };
    if (patron.email) return patron.email.toLowerCase();
    const book = row.querySelector('[data-bookid]');
    if (book && book.getAttribute('data-bookid')) {
      return 'book:' + book.getAttribute('data-bookid');
    }
    return 'name:' + (patron.name || 'unknown').toLowerCase();
  }

  function expectedShape(row) {
    return Boolean(row.querySelector('h2') && row.querySelector(ITEM_SEL));
  }

  function rowCheckboxes(row) {
    return Array.from(row.querySelectorAll('input.s-lc-eq-co-cb'));
  }

  function setOpen(row, isOpen) {
    const header = row.querySelector('.elc-group-header');
    const body = row.querySelector('.elc-group-body');
    const expand = row.querySelector('.elc-expand');
    row.classList.toggle('elc-collapsed', !isOpen);
    if (header) header.setAttribute('aria-expanded', String(isOpen));
    if (body) body.hidden = !isOpen;
    if (expand) {
      expand.setAttribute('aria-label', isOpen ? 'Collapse booking' : 'Expand booking');
      expand.setAttribute('aria-expanded', String(isOpen));
    }
    groupState.set(patronKey(row), isOpen);
  }

  function toggleGroup(row, open) {
    const currentlyCollapsed = row.classList.contains('elc-collapsed');
    const isOpen = typeof open === 'boolean' ? open : currentlyCollapsed;
    setOpen(row, isOpen);
  }

  function setRowSelected(row, selected) {
    const boxes = rowCheckboxes(row);
    const Win = row.ownerDocument.defaultView;
    const EventCtor = Win && Win.Event ? Win.Event : Event;
    for (const cb of boxes) {
      if (cb.checked === selected) continue;
      cb.checked = selected;
      cb.dispatchEvent(new EventCtor('change', { bubbles: true }));
    }
    updateHeaderMeta(row);
  }

  function setAllPatronsSelected(form, selected) {
    for (const row of enhancedGroupsIn(form)) setRowSelected(row, selected);
  }

  // Rewriting identical text still fires childList mutations, which re-triggers
  // content.js's observer → enhance → rewrite, forever. Only write real changes.
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function updateHeaderMeta(row) {
    if (!ELC.summarizeRow) return;
    const summary = ELC.summarizeRow(row);
    const countEl = row.querySelector('.elc-count-badge');
    const warnEl = row.querySelector('.elc-warn-badge');
    const whenEl = row.querySelector('.elc-when');
    const selectCb = row.querySelector('.elc-select-cb');
    const total = summary.checkboxCount || summary.itemCount || 0;
    const selected = summary.selectedCount || 0;

    if (countEl) {
      setText(
        countEl,
        selected > 0 ? `${selected} of ${total} selected` : `${total} item${total === 1 ? '' : 's'}`
      );
    }
    if (warnEl) {
      if (summary.notes.length) {
        warnEl.hidden = false;
        setText(warnEl, summary.notes[0]);
        warnEl.title = summary.notes.join(' · ');
      } else {
        warnEl.hidden = true;
        setText(warnEl, '');
      }
    }
    if (whenEl && ELC.formatPickupSummary) {
      setText(whenEl, ELC.formatPickupSummary(summary.pickUp, summary.return));
    }
    if (selectCb) {
      selectCb.checked = total > 0 && selected === total;
      selectCb.indeterminate = selected > 0 && selected < total;
    }
    row.classList.toggle('elc-selected', selected > 0);
  }

  function bookingMetaKey(item) {
    const m = ELC.parseBookingMeta ? ELC.parseBookingMeta(item) : {};
    return [m.pickUp || '', m.return || '', m.location || '', m.category || '', m.bookingId || ''].join('\0');
  }

  function sharedBookingMeta(items) {
    if (!items.length || !ELC.parseBookingMeta) return null;
    const firstKey = bookingMetaKey(items[0]);
    if (!items.every((item) => bookingMetaKey(item) === firstKey)) return null;
    return ELC.parseBookingMeta(items[0]);
  }

  /**
   * Locate the card's columns by what they contain, not by grid class (.thumbnail /
   * .card / .row / .col-md-* all belong to Bootstrap). The layout row is the nearest
   * ancestor of the <h3> that also holds the booking caption; columns are its children.
   */
  function itemColumns(item) {
    const h3 = item.querySelector('h3');
    const caption = item.querySelector('.caption_name');
    if (!h3 || !caption) return null;
    let details = h3;
    while (details.parentElement && details.parentElement !== item && !details.parentElement.contains(caption)) {
      details = details.parentElement;
    }
    const row = details.parentElement;
    if (!row || !item.contains(row)) return null;
    const colOf = (el) => {
      while (el && el.parentElement !== row) el = el.parentElement;
      return el;
    };
    return {
      row,
      caption: colOf(caption),
      media: colOf(item.querySelector('img')),
      details: details === h3 ? null : details,
      actions: colOf(item.querySelector('.s-lc-swap-item, input.s-lc-eq-co-cb')),
    };
  }

  /** Mark every wrapper between `from` and `until` (exclusive) so CSS can flatten it. */
  function markWrappers(from, until, className) {
    if (!from || !until || from === until || !until.contains(from)) return;
    for (let el = from && from.parentElement; el && el !== until; el = el.parentElement) {
      el.classList.add(className);
    }
  }

  function enhanceItem(item) {
    if (item.dataset.elcItem === '1') return;
    item.dataset.elcItem = '1';
    item.classList.add('elc-item');

    const cbWrap = item.querySelector(ELC.CHECKBOX_WRAP_SEL || '[id^="eid_"]');
    if (cbWrap) cbWrap.classList.add('elc-cb-wrap');

    const cols = itemColumns(item);
    if (cols && cols.row !== item) {
      cols.row.classList.add('elc-item-row');
      markWrappers(cols.row, item, 'elc-item-thumb');
    }
    if (cols && cols.caption) cols.caption.classList.add('elc-caption-col');
    if (cols && cols.media) cols.media.classList.add('elc-item-media');
    if (cols && cols.details) cols.details.classList.add('elc-item-details');
    const actions = (cols && cols.actions) || cbWrap;
    if (actions) {
      actions.classList.add('elc-item-actions');
      // BS5 nests the swap button + checkbox in an extra stack; flatten it into the action row.
      markWrappers(item.querySelector('.s-lc-swap-item'), actions, 'elc-actions-inner');
      markWrappers(cbWrap, actions, 'elc-actions-inner');
    }

    const details =
      item.querySelector('.elc-item-details') || (ELC.itemDetails ? ELC.itemDetails(item) : item);
    const h3 = details.querySelector('h3');
    if (ELC.injectUnitPicker) {
      ELC.injectUnitPicker(item);
    } else if (h3 && !h3.querySelector('.elc-unit') && ELC.equipmentNumber) {
      const num = ELC.equipmentNumber({
        barcode: ELC.valueAfterLabel ? ELC.valueAfterLabel(details, 'Barcode:') : '',
        assetNumber: ELC.valueAfterLabel ? ELC.valueAfterLabel(details, 'Asset Number:') : '',
      });
      if (num) {
        const unit = item.ownerDocument.createElement('span');
        unit.className = 'elc-unit';
        unit.textContent = num;
        h3.appendChild(unit);
      }
    }

    const idP = details.querySelector('p');
    if (idP && !details.querySelector('.elc-id-meta')) {
      const barcode = ELC.valueAfterLabel ? ELC.valueAfterLabel(details, 'Barcode:') : '';
      const serial = ELC.valueAfterLabel ? ELC.valueAfterLabel(details, 'Serial Number:') : '';
      const meta = item.ownerDocument.createElement('div');
      meta.className = 'elc-id-meta';
      const bits = [];
      if (barcode) bits.push(barcode);
      if (serial && serial !== 'NA') bits.push('SN ' + serial);
      meta.textContent = bits.join('  ·  ');
      idP.classList.add('elc-id-meta-src');
      item.appendChild(meta);
    }

    const alert = item.querySelector('.alert-info');
    const parts = ELC.parseProcedure ? ELC.parseProcedure(item) : [];
    if (alert) alert.classList.add('elc-procedure-src');
    if (parts.length && !item.querySelector('.elc-parts')) {
      if (h3 && !h3.querySelector('.elc-parts-n')) {
        const countBtn = item.ownerDocument.createElement('button');
        countBtn.type = 'button';
        countBtn.className = 'elc-parts-n';
        countBtn.textContent = parts.length + (parts.length === 1 ? ' part' : ' parts');
        countBtn.title = 'Show included parts';
        countBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          item.classList.toggle('elc-show-parts');
        });
        h3.appendChild(countBtn);
      }
      const wrap = item.ownerDocument.createElement('div');
      wrap.className = 'elc-parts';
      wrap.setAttribute('aria-label', 'Check out procedure');
      for (const part of parts) {
        const chip = item.ownerDocument.createElement('span');
        chip.className = 'elc-part';
        chip.textContent = part.label;
        wrap.appendChild(chip);
      }
      item.appendChild(wrap);
    }

    const swap = item.querySelector('.s-lc-swap-item');
    if (swap) {
      swap.classList.remove('btn-block');
      swap.classList.add('btn-sm');
      if (swap.tagName === 'BUTTON') swap.type = 'button';
    }
    if (ELC.parseNotes && !item.querySelector('.elc-item-note')) {
      const notes = ELC.parseNotes(item);
      if (notes.length) {
        const noteEl = item.ownerDocument.createElement('div');
        noteEl.className = 'elc-item-note';
        noteEl.textContent = notes[0];
        item.appendChild(noteEl);
      }
    }
    if (ELC.noteHolders) {
      for (const el of ELC.noteHolders(item)) el.classList.add('elc-note-src');
    }
  }

  function decorateBookingMeta(body, items) {
    const shared = sharedBookingMeta(items);
    if (shared) {
      body.classList.add('elc-shared-meta');
      if (!body.querySelector('.elc-booking-strip')) {
        const strip = body.ownerDocument.createElement('div');
        strip.className = 'elc-booking-strip';
        const bits = [];
        if (shared.bookingId) bits.push('Booking ' + shared.bookingId);
        if (shared.location) bits.push(shared.location);
        if (shared.category) bits.push(shared.category);
        strip.textContent = bits.join(' · ');
        body.insertBefore(strip, body.firstChild);
      }
    } else {
      body.classList.add('elc-mixed-meta');
    }
  }

  function enhanceFilters(doc) {
    if (!doc) return;
    const filterForm = doc.querySelector('#s-lc-eq-co-form');
    const nav = filterForm && filterForm.closest('nav.navbar');
    if (nav) nav.classList.add('elc-filter-nav');
    const intro = Array.from(doc.querySelectorAll('p')).find((p) =>
      /check items out to patrons/i.test(p.textContent)
    );
    if (intro) intro.classList.add('elc-intro');
  }

  function enhanceExistingRowItems(row) {
    const body = row.querySelector('.elc-group-body');
    if (!body) return;
    const items = Array.from(row.querySelectorAll(ITEM_SEL));
    for (const item of items) {
      if (item.parentElement !== body) body.appendChild(item);
      enhanceItem(item);
    }
  }

  function enhanceRow(row) {
    if (row.dataset[ENHANCED_ATTR] === '1') {
      enhanceExistingRowItems(row);
      updateHeaderMeta(row);
      return;
    }
    if (!expectedShape(row)) {
      if (ELC.warn) {
        ELC.warn('skipping patron row — expected an h2 + item cards');
      }
      return;
    }

    const doc = row.ownerDocument;
    const h2 = row.querySelector('h2');
    const items = Array.from(row.querySelectorAll(ITEM_SEL));
    const patron = ELC.parsePatron ? ELC.parsePatron(row) : { name: '', email: '' };
    const key = patronKey(row);
    const bodyId = 'elc-body-' + key.replace(/[^a-z0-9]+/gi, '-');

    const header = doc.createElement('div');
    header.className = 'elc-group-header';
    header.setAttribute('aria-expanded', 'false');

    const selectWrap = doc.createElement('label');
    selectWrap.className = 'elc-select';
    selectWrap.title = 'Select this whole booking';
    const selectCb = doc.createElement('input');
    selectCb.type = 'checkbox';
    selectCb.className = 'elc-select-cb';
    selectCb.setAttribute('aria-label', 'Select booking for ' + (patron.name || 'patron'));
    selectWrap.appendChild(selectCb);
    selectCb.addEventListener('click', (e) => e.stopPropagation());
    selectCb.addEventListener('change', (e) => {
      e.stopPropagation();
      setRowSelected(row, selectCb.checked);
    });

    h2.classList.add('elc-h2-src');

    const identity = doc.createElement('div');
    identity.className = 'elc-identity';
    const nameEl = doc.createElement('div');
    nameEl.className = 'elc-name';
    nameEl.textContent = patron.name || 'Patron';
    const emailEl = doc.createElement('div');
    emailEl.className = 'elc-email';
    emailEl.textContent = patron.email || '';
    identity.appendChild(nameEl);
    identity.appendChild(emailEl);

    const meta = doc.createElement('div');
    meta.className = 'elc-header-meta';
    const countBadge = doc.createElement('span');
    countBadge.className = 'elc-count-badge';
    const when = doc.createElement('span');
    when.className = 'elc-when';
    const warnBadge = doc.createElement('span');
    warnBadge.className = 'elc-warn-badge';
    warnBadge.hidden = true;
    meta.appendChild(countBadge);
    meta.appendChild(when);
    meta.appendChild(warnBadge);

    const expand = doc.createElement('button');
    expand.type = 'button';
    expand.className = 'elc-expand';
    expand.setAttribute('aria-controls', bodyId);
    expand.innerHTML = '<span class="elc-chevron" aria-hidden="true"></span>';
    expand.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleGroup(row);
    });

    header.appendChild(selectWrap);
    header.appendChild(h2);
    header.appendChild(identity);
    header.appendChild(meta);
    header.appendChild(expand);

    header.addEventListener('click', (e) => {
      if (e.target.closest('a, button, input, label, select, textarea')) return;
      const boxes = rowCheckboxes(row);
      const allOn = boxes.length > 0 && boxes.every((cb) => cb.checked);
      setRowSelected(row, !allOn);
    });

    const body = doc.createElement('div');
    body.className = 'elc-group-body';
    body.id = bodyId;
    for (const item of items) {
      body.appendChild(item);
      enhanceItem(item);
    }
    decorateBookingMeta(body, items);

    row.insertBefore(header, row.firstChild);
    row.appendChild(body);
    row.classList.add('elc-group');
    row.dataset[ENHANCED_ATTR] = '1';

    updateHeaderMeta(row);
    const stored = groupState.get(key);
    const startOpen = stored !== undefined ? stored : !DEFAULT_COLLAPSED;
    setOpen(row, startOpen);
  }

  function bindSelectionListener(form) {
    if (!form || form.dataset.elcChangeBound === '1') return;
    form.dataset.elcChangeBound = '1';
    form.addEventListener('change', (e) => {
      const t = e.target;
      if (!t || !t.matches || !t.matches('input.s-lc-eq-co-cb')) return;
      const row = ELC.patronGroupOf ? ELC.patronGroupOf(t) : null;
      if (row && row.dataset[ENHANCED_ATTR] === '1') updateHeaderMeta(row);
    });
  }

  function injectToolbar(form) {
    if (!form) return null;
    let bar = form.querySelector('#' + TOOLBAR_ID);
    if (bar) return bar;
    const doc = form.ownerDocument;
    bar = doc.createElement('div');
    bar.id = TOOLBAR_ID;
    bar.className = 'elc-group-toolbar';

    function btn(id, label, extraClass) {
      const el = doc.createElement('button');
      el.type = 'button';
      el.id = id;
      el.className = extraClass || 'elc-tool-btn';
      el.textContent = label;
      return el;
    }

    const selectAll = btn('elc-select-all', 'Select all patrons');
    selectAll.addEventListener('click', (e) => {
      e.preventDefault();
      setAllPatronsSelected(form, true);
    });
    const clear = btn('elc-clear-sel', 'Clear');
    clear.addEventListener('click', (e) => {
      e.preventDefault();
      setAllPatronsSelected(form, false);
    });
    const expand = btn('elc-expand-all', 'Expand all');
    expand.addEventListener('click', (e) => {
      e.preventDefault();
      setAllGroups(form, true);
    });
    const collapse = btn('elc-collapse-all', 'Collapse all');
    collapse.addEventListener('click', (e) => {
      e.preventDefault();
      setAllGroups(form, false);
    });

    const actions = doc.createElement('div');
    actions.className = 'elc-tool-cluster';
    actions.appendChild(selectAll);
    actions.appendChild(clear);

    const view = doc.createElement('div');
    view.className = 'elc-tool-cluster';
    view.appendChild(expand);
    view.appendChild(collapse);

    const hint = doc.createElement('div');
    hint.className = 'elc-tool-hint';
    hint.textContent = 'Change the unit number if you grabbed a different copy, then print.';

    bar.appendChild(actions);
    bar.appendChild(view);
    bar.appendChild(hint);

    const firstRow = groupsIn(form)[0];
    if (firstRow && firstRow.parentNode) firstRow.parentNode.insertBefore(bar, firstRow);
    else form.insertBefore(bar, form.firstChild);
    return bar;
  }

  function setAllGroups(form, open) {
    for (const row of enhancedGroupsIn(form)) toggleGroup(row, open);
  }

  function enhanceGroups(form) {
    if (!form) return;
    bindSelectionListener(form);
    enhanceFilters(form.ownerDocument);
    for (const row of groupsIn(form)) enhanceRow(row);
    injectToolbar(form);
  }

  return {
    DEFAULT_COLLAPSED,
    groupState,
    patronKey,
    toggleGroup,
    enhanceGroups,
    enhanceRow,
    injectToolbar,
    setAllGroups,
    setRowSelected,
    setAllPatronsSelected,
    updateHeaderMeta,
    enhanceItem,
    enhanceFilters,
  };
});
