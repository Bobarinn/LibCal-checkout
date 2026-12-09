/**
 * Content-script orchestrator: inject UI, enhance groups, survive LibCal re-renders.
 */
(function () {
  'use strict';

  const FORM_SEL = '#s-lc-eq-coform';
  const PRINT_BTN_ID = 'elc-print-sheet-btn';
  const NOTICE_ID = 'elc-print-notice';
  const BANNER_ID = 'elc-markup-banner';
  const DEBOUNCE_MS = 100;

  let observer = null;
  let debounceTimer = null;
  let enhancing = false;
  let loggedMarkupKey = '';
  let dismissedBannerKey = '';

  function formEl() {
    return document.querySelector(FORM_SEL);
  }

  function showInlineNotice(msg) {
    const form = formEl();
    if (!form) {
      window.alert(msg);
      return;
    }
    let el = document.getElementById(NOTICE_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = NOTICE_ID;
      el.className = 'alert alert-warning elc-print-notice';
      el.setAttribute('role', 'status');
      const btn = document.getElementById(PRINT_BTN_ID);
      if (btn && btn.parentNode) {
        btn.parentNode.insertBefore(el, btn.nextSibling);
      } else {
        form.appendChild(el);
      }
    }
    el.hidden = false;
    el.textContent = msg;
    clearTimeout(showInlineNotice._t);
    showInlineNotice._t = setTimeout(() => {
      el.hidden = true;
    }, 4000);
  }

  function onPrintClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const sheets = ELC.extractSelectedSheets(document);
    if (!sheets.length) {
      showInlineNotice('Select at least one patron (checkbox on the row, or Select all), then print.');
      return;
    }
    ELC.openPrintWindow(ELC.renderSheetsHtml(sheets));
  }

  function injectPrintButton(form) {
    if (!document.getElementById(PRINT_BTN_ID)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = PRINT_BTN_ID;
      btn.className = 'btn btn-info';
      btn.textContent = 'Print selected sheets';
      btn.addEventListener('click', onPrintClick);

      const checkoutBtn = form.querySelector('#s-lc-eq-cosubbtn');
      if (checkoutBtn && checkoutBtn.parentNode) {
        checkoutBtn.parentNode.insertBefore(btn, checkoutBtn.nextSibling);
      } else {
        form.appendChild(btn);
      }
    }

    const bar = form.querySelector('#elc-group-toolbar');
    if (bar && !document.getElementById('elc-print-sheet-btn-top')) {
      const top = document.createElement('button');
      top.type = 'button';
      top.id = 'elc-print-sheet-btn-top';
      top.className = 'elc-tool-btn-primary';
      top.textContent = 'Print selected sheets';
      top.addEventListener('click', onPrintClick);
      bar.appendChild(top);
    }
  }

  function renderMarkupBanner(form, missing) {
    const key = missing.join('|');
    let el = document.getElementById(BANNER_ID);
    if (!missing.length || key === dismissedBannerKey) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = BANNER_ID;
      el.className = 'elc-markup-banner';
      el.setAttribute('role', 'status');
      const msg = document.createElement('span');
      msg.className = 'elc-markup-banner-msg';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'elc-markup-banner-close';
      close.setAttribute('aria-label', 'Dismiss');
      close.textContent = '×';
      close.addEventListener('click', () => {
        dismissedBannerKey = el.dataset.key || '';
        el.remove();
      });
      el.appendChild(msg);
      el.appendChild(close);
      if (form.parentNode) form.parentNode.insertBefore(el, form);
      else document.body.insertBefore(el, document.body.firstChild);
    }
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.querySelector('.elc-markup-banner-msg').textContent =
        'Checkout Sheet tools may be out of date — LibCal changed its page. Not found: ' +
        missing.join(', ') +
        '.';
    }
  }

  function selfCheck(form) {
    if (!ELC.checkMarkup) return;
    const { missing, soft } = ELC.checkMarkup(document);
    const key = missing.concat(soft).join('|');
    if (key !== loggedMarkupKey) {
      loggedMarkupKey = key;
      for (const m of missing) {
        console.warn(`[ELC] ${m} not found — LibCal markup may have changed.`);
      }
      for (const s of soft) console.info(`[ELC] ${s} not found on this page.`);
    }
    renderMarkupBanner(form, missing);
  }

  function enhance(form) {
    if (!form || enhancing) return;
    enhancing = true;
    try {
      ELC.enhanceGroups(form);
      injectPrintButton(form);
      selfCheck(form);
    } catch (err) {
      console.warn('[ELC-Printer] enhance failed', err);
    } finally {
      enhancing = false;
    }
  }

  function observe(form) {
    if (observer) observer.disconnect();
    observer = new MutationObserver(() => {
      if (enhancing) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const live = formEl();
        if (!live) return;
        if (live !== form) observe(live);
        enhance(live);
      }, DEBOUNCE_MS);
    });
    observer.observe(form, { childList: true, subtree: true });
    if (form.parentNode) {
      observer.observe(form.parentNode, { childList: true });
    }
  }

  function boot() {
    const form = formEl();
    if (!form) return false;
    if (window.ELC && typeof ELC.bindSwapModalWatcher === 'function') {
      ELC.bindSwapModalWatcher(document);
    }
    enhance(form);
    observe(form);
    return true;
  }

  if (boot()) return;

  const waiting = new MutationObserver(() => {
    if (boot()) waiting.disconnect();
  });
  waiting.observe(document.documentElement, { childList: true, subtree: true });
})();
