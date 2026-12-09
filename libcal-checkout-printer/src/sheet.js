/**
 * PatronSheet[] → printable HTML matching the Makerspace & Studios
 * Equipment Checkout & Return Form (Baylor green / gold).
 *
 * Print is border/structure-first so sheets still read if the browser
 * skips background colors. A repeating table header identifies every page
 * so multi-page bookings can be stapled together.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ELC = Object.assign(root.ELC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const MONTHS = {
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

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * LibCal: "2:00pm Thursday, August 27, 2026"
   * Sheet:  { date: "27 Aug 2026", time: "2:00 pm" }
   */
  function parseLibCalDateTime(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return { date: '', time: '' };
    const m = s.match(
      /(\d{1,2}:\d{2})\s*([ap]m)\s+(\w+day),?\s+(\w+)\s+(\d{1,2}),?\s+(\d{4})/i
    );
    if (!m) return { date: s, time: '' };
    const month = MONTHS[m[4].toLowerCase()] || m[4].slice(0, 3);
    return {
      date: `${m[5]} ${month} ${m[6]}`,
      time: `${m[1]} ${m[2].toLowerCase()}`,
    };
  }

  function formatCheckedOut(raw) {
    return parseLibCalDateTime(raw).date || '—';
  }

  function formatDueBack(raw) {
    const p = parseLibCalDateTime(raw);
    if (!p.date && !p.time) return '—';
    if (p.date && p.time) return `${p.date} · ${p.time}`;
    return p.date || p.time;
  }

  function flattenItems(sheet) {
    const bookings = (sheet && sheet.bookings) || [];
    const items = [];
    const ids = [];
    const pickUps = [];
    const returns = [];
    let location = '';
    for (const group of bookings) {
      const meta = group.meta || {};
      if (meta.bookingId) ids.push(meta.bookingId);
      if (meta.pickUp) pickUps.push(meta.pickUp);
      if (meta.return) returns.push(meta.return);
      if (!location && meta.location) location = meta.location;
      for (const item of group.items || []) items.push(item);
    }
    return {
      items,
      bookingRef: ids.filter(Boolean).join(' · ') || '—',
      itemCount: items.length,
      pickUp: pickUps[0] || '',
      return: returns[returns.length - 1] || returns[0] || '',
      location,
    };
  }

  function equipmentTitle(item) {
    const elc = root.ELC || {};
    if (typeof elc.displayEquipmentTitle === 'function') {
      return elc.displayEquipmentTitle(item);
    }
    const name = (item && item.name) || 'Untitled item';
    const n = ((item && item.checkoutProcedure) || []).length;
    return n ? `${name} - ${n} parts` : name;
  }

  function sheetCss() {
    return `
      @page {
        size: letter;
        margin: 0.42in 0.45in 0.5in;
      }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        color: #1B1B1B;
        font-family: "IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 10px;
        line-height: 1.3;
        background: #fff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .patron-sheet { page-break-after: always; break-after: page; }
      /* Each sheet is at least one page tall so Notes can grow into spare room:
         6 lines when there's space, down to 4 on a full page. Notes sits outside the
         repeating-header table so it can flex; its label repeats the booking ref in
         case it lands on a page alone. */
      .patron-sheet { display: flex; flex-direction: column; }
      .patron-sheet > .sheet-wrap { flex: 0 0 auto; }
      .patron-sheet:last-child { page-break-after: auto; break-after: auto; }

      table.sheet-wrap {
        width: 100%;
        border-collapse: collapse;
      }
      table.sheet-wrap > thead { display: table-header-group; }
      table.sheet-wrap > tbody { display: table-row-group; }
      table.sheet-wrap > thead > tr > td,
      table.sheet-wrap > tbody > tr > td {
        padding: 0;
        border: 0;
        vertical-align: top;
      }

      .page-banner {
        display: flex;
        align-items: baseline;
        gap: 10px;
        padding: 8px 12px;
        border: 1.5pt solid #154734;
        background: #154734;
        color: #fff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        box-shadow: inset 0 0 0 1000px #154734;
      }
      .page-banner .brand {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        font-size: 8.5px;
        letter-spacing: .12em;
        text-transform: uppercase;
        flex: 0 0 auto;
        color: #FFB81C;
      }
      .page-banner .who {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 600;
        font-size: 13px;
        flex: 1 1 auto;
        letter-spacing: -.01em;
        text-transform: none;
        color: #fff;
      }
      .page-banner .ids {
        font-size: 8.5px;
        letter-spacing: .04em;
        text-transform: uppercase;
        color: rgba(255,255,255,.78);
        white-space: nowrap;
      }

      .facts {
        display: grid;
        grid-template-columns: 1.5fr 1fr 1fr auto;
        border: 1.25pt solid #154734;
        border-top: 0;
        background: #F4F7F5;
      }
      .facts > div {
        padding: 8px 12px 9px;
        border-right: 0.75pt solid #154734;
      }
      .facts > div:last-child { border-right: 0; }
      .facts .k {
        font-size: 7.5px;
        letter-spacing: .12em;
        text-transform: uppercase;
        color: #5C6B63;
        font-weight: 600;
      }
      .facts .v {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 600;
        font-size: 12px;
        margin-top: 1px;
      }
      .facts .count { color: #FFB81C; }
      .facts .email {
        font-weight: 500;
        font-size: 9.5px;
        color: #5C6B63;
        margin-top: 1px;
      }

      .section-head {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin: 16px 0 8px;
      }
      .section-head h2 {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        font-size: 9px;
        letter-spacing: .14em;
        text-transform: uppercase;
        color: #154734;
        margin: 0;
      }
      .rule { flex: 1; height: 1px; background: #154734; opacity: .25; }
      .hint { font-size: 8px; color: #5C6B63; }

      table.eq { width: 100%; border-collapse: collapse; font-size: 9.5px; }
      table.eq th, table.eq td {
        border: 0.85pt solid #154734;
        vertical-align: top;
      }
      table.eq th {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 7.5px;
        letter-spacing: .1em;
        text-transform: uppercase;
        font-weight: 700;
        padding: 3px 7px;
        text-align: left;
        color: #154734;
        background: #F4F7F5;
      }
      table.eq th.num, table.eq td.num {
        width: 18px;
        text-align: center;
        padding: 3px 2px;
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        color: #154734;
      }
      table.eq td { padding: 5px 8px; }
      table.eq tr.alt td { background: #F4F7F5; }
      table.eq tr { break-inside: avoid; page-break-inside: avoid; }
      .eq-name {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 600;
        font-size: 11px;
      }
      .swapped {
        display: inline-block;
        font-size: 7.5px;
        letter-spacing: .08em;
        text-transform: uppercase;
        border: 0.75pt solid #154734;
        padding: 0 5px;
        margin-left: 6px;
        font-weight: 700;
      }
      .parts {
        display: flex;
        flex-wrap: wrap;
        gap: 2px 8px;
        margin-top: 3px;
      }
      .part {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 9px;
        color: #1B1B1B;
      }
      .box {
        width: 8px;
        height: 8px;
        border: 0.9pt solid #154734;
        border-radius: 1px;
        display: inline-block;
        flex: 0 0 auto;
        background: #fff;
      }
      .empty-proc { font-style: italic; color: #5C6B63; font-size: 9px; margin-top: 3px; }

      .block { break-inside: avoid; page-break-inside: avoid; }

      /* Sign-off log: one row per step, in workflow order. */
      /* Padding, not margin: margins collapse at a page break, so after a spill the
         heading would touch the repeated banner. */
      .signoff { padding-top: 12px; }
      .signoff .section-head { margin-top: 0; }
      table.so { width: 100%; border-collapse: collapse; table-layout: fixed; }
      table.so col.c-step { width: 40%; }
      table.so col.c-name { width: 21%; }
      table.so col.c-sig { width: 24%; }
      table.so col.c-date { width: 15%; }
      table.so th, table.so td { border: 0.85pt solid #154734; vertical-align: top; }
      table.so th {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-size: 7.5px;
        letter-spacing: .1em;
        text-transform: uppercase;
        font-weight: 700;
        padding: 3px 7px;
        text-align: left;
        background: #154734;
        color: #fff;
        box-shadow: inset 0 0 0 1000px #154734;
      }
      table.so tr.sign-row td { height: 34px; padding: 4px 7px; }
      table.so tr.phase-row td {
        padding: 2px 7px;
        background: #F4F7F5;
        box-shadow: inset 0 0 0 1000px #F4F7F5;
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        font-size: 7.5px;
        letter-spacing: .16em;
        text-transform: uppercase;
        color: #154734;
      }
      table.so tr.pledge-row td { padding: 5px 7px; border-bottom: 0; }
      .st { display: flex; align-items: center; gap: 6px; }
      .st-title {
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        font-size: 10px;
        color: #154734;
      }
      .st-detail { font-size: 8px; color: #5C6B63; margin: 2px 0 0 20px; }
      .cell-hint { font-size: 7px; letter-spacing: .08em; text-transform: uppercase; color: #8A968F; }
      .badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #FFB81C;
        color: #154734;
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 700;
        font-size: 8px;
        flex: 0 0 auto;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        box-shadow: inset 0 0 0 1000px #FFB81C;
      }
      .pledge {
        padding: 5px 9px;
        background: #FFF8E7;
        border: 0.85pt solid #E8D5A3;
        border-left: 3pt solid #FFB81C;
        font-size: 9px;
        line-height: 1.45;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .fill-name {
        display: inline-block;
        min-width: 140px;
        border-bottom: 1pt solid #1B1B1B;
        font-family: Archivo, "Helvetica Neue", Helvetica, Arial, sans-serif;
        font-weight: 600;
        padding: 0 4px;
      }
      .checks { display: flex; flex-wrap: wrap; gap: 3px 10px; margin: 3px 0 0 20px; font-size: 8.5px; }
      .check { display: inline-flex; align-items: center; gap: 4px; }
      .notes { margin-top: 10px; flex: 1 0 auto; display: flex; flex-direction: column; }
      .notes-label {
        display: flex;
        justify-content: space-between;
        font-size: 7.5px;
        letter-spacing: .12em;
        text-transform: uppercase;
        color: #5C6B63;
        font-weight: 600;
        margin-bottom: 4px;
      }
      .notes-lines {
        border: 0.85pt solid #154734;
        flex: 1 0 auto;
        min-height: 88px;  /* 4 lines */
        max-height: 132px; /* 6 lines */
        background: repeating-linear-gradient(to bottom,#fff 0,#fff 21px,#154734 21px,#154734 22px);
      }


      .print-hint {
        max-width: 8.5in;
        margin: 0 auto 12px;
        font-size: 12px;
        color: #33443C;
        background: #FFF8E7;
        border: 1px solid #154734;
        padding: 8px 12px;
      }

      @media screen {
        html { background: #e4ebe6; }
        body { padding: 20px 16px 40px; }
        .patron-sheet {
          max-width: 8.5in;
          margin: 0 auto 24px;
          background: #fff;
          /* Side padding matches the print margins so on-screen wrapping matches paper. */
          padding: 0.38in 0.45in;
          min-height: 11in;
          box-shadow: 0 2px 16px rgba(21,71,52,.12);
        }
        .page-banner { background: #154734; color: #fff; }
        .page-banner .brand { color: #FFB81C; }
        .page-banner .ids { color: rgba(255,255,255,.78); }
        table.eq th { background: #154734; color: #fff; }
        .facts .count { color: #FFB81C; }
      }
      @media print {
        html, body { background: #fff !important; padding: 0; }
        .print-hint { display: none !important; }
        .patron-sheet {
          max-width: none;
          margin: 0;
          padding: 0;
          box-shadow: none;
          background: #fff !important;
          /* Letter page minus @page margins (11 - 0.42 - 0.5 = 10.08in), with slack so
             rounding never pushes a blank extra page. */
          min-height: 10in;
        }
        .page-banner, .facts, table.eq th, table.so th, table.so tr.phase-row td, .badge, .pledge, .notes-lines {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        .page-banner {
          background: #154734 !important;
          color: #fff !important;
          box-shadow: inset 0 0 0 1000px #154734 !important;
        }
        .page-banner .brand { color: #FFB81C !important; }
        .page-banner .ids { color: rgba(255,255,255,.78) !important; }
        .facts { background: #F4F7F5 !important; box-shadow: inset 0 0 0 1000px #F4F7F5 !important; }
        .facts .count { color: #FFB81C !important; }
        table.so th {
          background: #154734 !important;
          color: #fff !important;
          box-shadow: inset 0 0 0 1000px #154734 !important;
        }
        table.so tr.phase-row td { background: #F4F7F5 !important; }
        .badge {
          background: #FFB81C !important;
          color: #154734 !important;
          box-shadow: inset 0 0 0 1000px #FFB81C !important;
        }
        .pledge {
          background: #FFF8E7 !important;
          box-shadow: inset 0 0 0 1000px #FFF8E7 !important;
          border-left: 3pt solid #FFB81C !important;
        }
        table.eq th {
          background: #154734 !important;
          color: #fff !important;
          box-shadow: inset 0 0 0 1000px #154734 !important;
        }
        table.eq tr.alt td { background: #F4F7F5 !important; }
        .notes-lines {
          background: repeating-linear-gradient(to bottom,#fff 0,#fff 21px,#154734 21px,#154734 22px) !important;
        }
      }
    `;
  }

  function renderParts(item) {
    const proc = item.checkoutProcedure || [];
    if (!proc.length) {
      return '<div class="empty-proc">No included-parts list on file — tick the item itself with the patron.</div>';
    }
    const chips = proc
      .map(
        (c) =>
          `<span class="part"><span class="box"></span>${escapeHtml(c.label)}</span>`
      )
      .join('');
    return `<div class="parts">${chips}</div>`;
  }

  function renderItem(item, index) {
    const alt = index % 2 === 0 ? ' class="alt"' : '';
    const swapped = item.swapped ? '<span class="swapped">Swapped</span>' : '';
    // LibCal "Note:" advisories ("currently checked out", "earlier booking exists today")
    // describe status at print time, which is often the night before pickup, so they
    // stay on screen (patron-row badge) and are left off the paper sheet.
    return `
      <tr${alt}>
        <td class="num">${index}</td>
        <td>
          <div class="eq-name">${escapeHtml(equipmentTitle(item))}${swapped}</div>
          ${renderParts(item)}
        </td>
      </tr>`;
  }

  function phaseRow(label) {
    return `<tr class="phase-row"><td colspan="4">${label}</td></tr>`;
  }

  /** One sign-off row: numbered step + who/what, then blank Name / Signature / Date cells. */
  function stepRow(n, title, detail, dateHint) {
    return `<tr class="sign-row">
                      <td class="step">
                        <div class="st"><span class="badge">${n}</span><span class="st-title">${title}</span></div>
                        <div class="st-detail">${detail}</div>
                      </td>
                      <td></td><td></td>
                      <td>${dateHint ? `<span class="cell-hint">${dateHint}</span>` : ''}</td>
                    </tr>`;
  }

  function checkBoxes(labels) {
    return `<span class="checks">${labels
      .map((l) => `<span class="check"><span class="box"></span>${l}</span>`)
      .join('')}</span>`;
  }

  function renderSheet(sheet) {
    const flat = flattenItems(sheet);
    const name = sheet.patronName || 'Patron';
    const email = sheet.patronEmail || '';
    const pickup = parseLibCalDateTime(flat.pickUp);
    const due = parseLibCalDateTime(flat.return);
    const dueText = due.date
      ? `${due.date}${due.time ? ' · ' + due.time : ''}`
      : '—';
    const rows = flat.items.map((item, i) => renderItem(item, i + 1)).join('');

    return `
      <article class="patron-sheet">
        <table class="sheet-wrap">
          <thead>
            <tr><td>
              <div class="page-banner">
                <div class="brand">Makerspace and Studios</div>
                <div class="who">Equipment Checkout &amp; Return</div>
                <div class="ids">Booking ${escapeHtml(flat.bookingRef)} · ${flat.itemCount} item${flat.itemCount === 1 ? '' : 's'}</div>
              </div>
            </td></tr>
          </thead>
          <tbody>
            <tr><td>
              <div class="facts">
                <div>
                  <div class="k">Patron</div>
                  <div class="v">${escapeHtml(name)}</div>
                  ${email ? `<div class="email">${escapeHtml(email)}</div>` : ''}
                </div>
                <div>
                  <div class="k">Checked out</div>
                  <div class="v">${escapeHtml(pickup.date || '—')}</div>
                </div>
                <div>
                  <div class="k">Due back</div>
                  <div class="v">${escapeHtml(dueText)}</div>
                </div>
                <div>
                  <div class="k">Items</div>
                  <div class="v count">${flat.itemCount}</div>
                </div>
              </div>

              <div class="section-head">
                <h2>Equipment in this booking</h2>
                <div class="rule"></div>
                <div class="hint">Tick each part when pulling; re-check at checkout and at return</div>
              </div>

              <table class="eq">
                <thead>
                  <tr>
                    <th class="num">#</th>
                    <th>Equipment &amp; included parts</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows || '<tr><td class="num"></td><td>No items selected.</td></tr>'}
                </tbody>
              </table>

              <div class="signoff block">
                <div class="section-head">
                  <h2>Sign-offs</h2>
                  <div class="rule"></div>
                  <div class="hint">Each person signs their own step</div>
                </div>
                <table class="so">
                  <colgroup><col class="c-step"><col class="c-name"><col class="c-sig"><col class="c-date"></colgroup>
                  <thead>
                    <tr><th>Step</th><th>Name</th><th>Signature</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    ${phaseRow('Going out')}
                    ${stepRow(1, 'Pulled by', 'Senior staff · tick every part as you pack it')}
                    ${stepRow(2, 'Checkout at desk', 'Staff on shift · check every part with the patron')}
                    <tr class="pledge-row"><td colspan="4">
                      <div class="pledge">
                        I, <span class="fill-name">&nbsp;</span> (patron name), confirm that every item and part listed above was handed to me, that it is present and in good working order, and that I am responsible for returning it complete by the due date.
                      </div>
                    </td></tr>
                    ${stepRow(3, 'Patron', 'Read the statement above, then sign')}
                    ${phaseRow('Coming back')}
                    ${stepRow(4, 'Return at desk', checkBoxes(['All returned', 'Missing — see notes']), 'Date &amp; time')}
                    ${stepRow(5, 'Inspected &amp; reshelved', checkBoxes(['Good condition', 'Issues — see notes']))}
                  </tbody>
                </table>
              </div>

            </td></tr>
          </tbody>
        </table>
        <div class="notes block">
          <div class="notes-label">
            <span>Notes — condition, damage, missing parts, extensions</span>
            <span class="notes-ref">Booking ${escapeHtml(flat.bookingRef)}</span>
          </div>
          <div class="notes-lines"></div>
        </div>
      </article>`;
  }

  function renderSheetsHtml(sheets) {
    const n = (sheets || []).length;
    const body = (sheets || []).map(renderSheet).join('\n');
    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>LibCal Checkout</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
  <style>${sheetCss()}</style>
</head>
<body>
<p class="print-hint">In the print dialog, turn off <strong>Headers and footers</strong> and turn on <strong>Background graphics</strong> so the green header prints.${n ? ` ${n} sheet${n === 1 ? '' : 's'} will print, one patron per page.` : ''}</p>
${body}
</body>
</html>`;
  }

  function whenDocumentReady(win, cb) {
    const run = () => setTimeout(cb, 80);
    const fonts = win.document.fonts;
    const fontsReady =
      fonts && fonts.ready
        ? Promise.race([fonts.ready.catch(() => {}), new Promise((r) => setTimeout(r, 1200))])
        : Promise.resolve();
    const start = () => fontsReady.then(run);
    if (win.document.readyState === 'complete') start();
    else win.onload = start;
  }

  function writeAndPrint(win, html) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    whenDocumentReady(win, () => {
      try {
        win.focus();
        win.print();
      } catch (err) {
        console.warn('[ELC-Printer] print failed', err);
      }
    });
  }

  function printViaIframe(html) {
    const existing = document.getElementById('elc-print-frame');
    if (existing) existing.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'elc-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    if (!win) return;
    writeAndPrint(win, html);
  }

  function openPrintWindow(html) {
    let w = null;
    try {
      w = window.open('', '_blank');
    } catch (err) {
      w = null;
    }
    if (!w) {
      printViaIframe(html);
      return;
    }
    writeAndPrint(w, html);
  }

  return {
    escapeHtml,
    parseLibCalDateTime,
    formatCheckedOut,
    formatDueBack,
    flattenItems,
    renderSheetsHtml,
    openPrintWindow,
    printViaIframe,
  };
});
