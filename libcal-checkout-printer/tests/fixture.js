/**
 * Synthetic LibCal checkout markup matching the documented DOM contract.
 * Used by unit tests; not loaded by the extension.
 *
 * Two layouts with identical data:
 *  - bs5: current page (Bootstrap 5, Sep 2026). Mirrors
 *         "Raw HTML Boostrap 5/LibCal_ Equipment Booking Management.html".
 *  - bs3: the pre-Sep-2026 page (Bootstrap 3), kept to prove selectors are framework-agnostic.
 * Refresh bs5 from a fresh page save whenever LibCal changes its markup.
 */
function captionHtml(o) {
  return `
          <strong> Pick up: </strong> ${o.pickUp} <br>
          <strong> Return: </strong>
            <a href="#" class="s-lc-booking-edit-date" data-id="${o.bookingItemId}" data-bookid="${o.bookingId}"> ${o.returnTime} </a><br><br>
          <strong> Booking ID: </strong>
            <a href="#" class="s-lc-view-booking" data-bookid="${o.bookingId}"> ${o.bookingId} </a>
            <a href="#" class="btn btn-default btn-sm s-lc-eq-copybooking" data-bookid="${o.bookingId}"> Copy </a>
          <br> <strong> Location: </strong> ${o.location}
          <br> <strong> Category: </strong> ${o.category} <br>`;
}

function idsHtml(o) {
  return `
          <p>
            <strong> Barcode: </strong> ${o.barcode}<br>
            <strong> Asset Number: </strong> ${o.assetNumber}<br>
            <strong> Serial Number: </strong> ${o.serialNumber}<br>
          </p>`;
}

// Same on both layouts: label and text are separate nodes, so "Note:" alone is one text node.
function noteBlock(o) {
  if (!o.note) return '';
  return `<div class="alert alert-warning" id="already_co_warn_${o.bookingItemId}">
            <i class="fa fa-exclamation-triangle" aria-hidden="true"></i>
            <strong> Note: </strong>
            ${o.note}
          </div>`;
}

function withDefaults(opts) {
  return Object.assign(
    { location: 'Makerspace', category: 'AV Equipment', checked: false, swapFlag: '0' },
    opts
  );
}

function itemCardBs5(opts) {
  const o = withDefaults(opts);
  const proc = o.procedure
    ? `<div class="alert alert-info"><strong> Check Out Procedure: </strong> ${o.procedure}</div>`
    : '';
  const noteHtml = noteBlock(o);
  const checkedAttr = o.checked ? ' checked' : '';
  return `
<div class="s-lc-eq-itemco-cont" role="listitem">
  <div class="card shadow p-2" aria-label="${o.name}">
    <div class="row">
      <div class="col-md-4">
        <div class="caption caption_name p-2" tabindex="0">${captionHtml(o)}
        </div>
      </div>
      <div class="col-md-2">
        <img loading="lazy" src="/img/${o.eid}.jpg" alt="" class="img-fluid">
      </div>
      <div class="col-md-3">
        <div id="item-info-${o.bookingItemId}" class="p-2" tabindex="0">
          <h3>${o.name}</h3>${idsHtml(o)}
        </div>
      </div>
      <div class="col-md-3">
        <div class="vstack gap-2">
          <button class="btn btn-default w-100 s-lc-swap-item" data-id="${o.bookingItemId}">
            <i class="fa fa-refresh" aria-hidden="true"></i> Swap item
          </button>
          ${proc}
          ${noteHtml}
          <div class="d-flex bg-body-tertiary border rounded-3 align-items-center justify-content-center p-1" id="eid_${o.eid}_${o.bookingItemId}">
            <div class="form-check fs-6">
              <input type="checkbox" class="form-check-input s-lc-eq-co-cb"
                     id="swap_cb_${o.bookingItemId}"
                     data-orig="${o.eid}|${o.bookingItemId}"
                     name="eid_${o.eid}"
                     value="${o.eid}|${o.bookingItemId}|${o.swapFlag}"${checkedAttr}>
              <label class="form-check-label" for="swap_cb_${o.bookingItemId}"> Mark item for checkout </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`;
}

function itemCardBs3(opts) {
  const o = withDefaults(opts);
  const proc = o.procedure
    ? `<div class="alert alert-info"><strong> Check Out Procedure: </strong> ${o.procedure}</div>`
    : '';
  const noteHtml = noteBlock(o);
  const checkedAttr = o.checked ? ' checked' : '';
  return `
<div class="s-lc-eq-itemco-cont">
  <div class="thumbnail" aria-label="${o.name}">
    <div class="row">
      <div class="col-md-4">
        <div class="caption caption_name">${captionHtml(o)}
        </div>
      </div>
      <div class="col-md-2"><img class="img-responsive" src="/img/${o.eid}.jpg" alt=""></div>
      <div class="col-md-3">
        <h3>${o.name}</h3>${idsHtml(o)}
      </div>
      <div class="col-md-3">
        <button type="button" class="btn btn-default btn-block s-lc-swap-item" data-id="${o.bookingItemId}">
          Swap item
        </button>
        ${proc}
        ${noteHtml}
        <div class="s-lc-eq-checkoutcb" id="eid_${o.eid}_${o.bookingItemId}">
          <div class="checkbox">
            <label>
              <input type="checkbox"
                     class="s-lc-eq-co-cb"
                     id="swap_cb_${o.bookingItemId}"
                     data-orig="${o.eid}|${o.bookingItemId}"
                     name="eid_${o.eid}"
                     value="${o.eid}|${o.bookingItemId}|${o.swapFlag}"${checkedAttr}>
            </label>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`;
}

const LUMIX_PROC =
  'Camera Body, Body Cap, 14-42mm Lens, 45-150mm Lens, Front Lens Cap 2x, Rear Lens Cap 2x, Lens Hood 2x, Battery 2x, Charging Dock, Charger Cable, USB Connection Cable, Shoulder Strap, Hot Shoe Cover, 64GB SD Card';

const PATRONS = [
  {
    name: 'Taylor Brooks',
    email: 'taylor_brooks@example.edu',
    items: [
      {
        eid: '231801',
        bookingItemId: '9000101',
        bookingId: 'b00c00000001',
        name: 'Lumix G7',
        barcode: '103110204',
        assetNumber: 'Lumix G7 04',
        serialNumber: 'WE2DF006513',
        pickUp: '2:00pm Thursday, August 27, 2026',
        returnTime: '10:00pm Thursday, August 27, 2026',
        procedure: LUMIX_PROC,
        note: 'This item is currently checked out!',
        checked: true,
      },
      {
        eid: '231802',
        bookingItemId: '9000102',
        bookingId: 'b00c00000001',
        name: 'Tripod',
        barcode: '103110999',
        assetNumber: 'Tripod 02',
        serialNumber: 'NA',
        pickUp: '2:00pm Thursday, August 27, 2026',
        returnTime: '10:00pm Thursday, August 27, 2026',
        procedure: 'Tripod, Quick-release plate, Carrying case',
        checked: true,
      },
    ],
  },
  {
    name: 'Jane Doe',
    email: 'jane_doe@example.edu',
    items: [
      {
        eid: '100001',
        bookingItemId: '1111111',
        bookingId: 'aaa111booking',
        name: 'Rode Mic',
        barcode: '200000001',
        assetNumber: 'Rode 01',
        serialNumber: 'SN111',
        pickUp: '9:00am Friday, August 28, 2026',
        returnTime: '5:00pm Friday, August 28, 2026',
        procedure: 'Microphone, Shock mount, Windscreen, XLR cable',
        note: 'An earlier booking exists today!',
        checked: true,
      },
      {
        eid: '100002',
        bookingItemId: '2222222',
        bookingId: 'bbb222booking',
        name: 'Boom Pole',
        barcode: '200000002',
        assetNumber: 'Boom 01',
        serialNumber: 'NA',
        pickUp: '1:00pm Saturday, August 29, 2026',
        returnTime: '9:00pm Saturday, August 29, 2026',
        procedure: 'Boom pole, Cable wrap',
        checked: false,
      },
    ],
  },
];

function countLabel(n) {
  return `(${n} Item${n === 1 ? '' : 's'} )`;
}

function buildBs5() {
  const groups = PATRONS.map(
    (p) => `
  <div class="vstack gap-2 mb-3" role="group">
    <h2>
      ${p.name} -
      <a href="#" title="Email Patron" class="s-lc-email-patron" data-email="${p.email}"> ${p.email} </a>
      <small> ${countLabel(p.items.length)} </small>
    </h2>
    ${p.items.map(itemCardBs5).join('')}
  </div>`
  ).join('');
  return `
<nav class="navbar navbar-expand-md bg-body-tertiary border rounded-3 py-3 mb-3">
  <form id="s-lc-eq-co-form" onsubmit="return refetchData()">
    <input id="q" name="q"><select id="gid"></select>
  </form>
</nav>
<div id="borrower_cont" class="mt-2">
<form name="s-lc-eq-coform" id="s-lc-eq-coform" method="post" autocomplete="off" action="/admin/equipment/checkout">
  <input name="dyn" type="hidden" id="dyn" value="">
  ${groups}
  <div class="form-actions">
    <button class="btn btn-primary" type="button" id="s-lc-eq-cosubbtn" disabled>Check Out / Pick Up Selected Items</button>
    <button class="btn btn-default float-end" type="button" id="s-lc-eq-cocabtn">Select/Deselect All</button>
  </div>
</form>
</div>
`;
}

function buildBs3() {
  const groups = PATRONS.map(
    (p) => `
  <div class="s-lc-check-in-out-row">
    <h2>${p.name} - ${p.email} ${countLabel(p.items.length)}</h2>
    ${p.items.map(itemCardBs3).join('')}
  </div>`
  ).join('');
  return `
<form id="s-lc-eq-coform" method="post" action="/admin/equipment/checkout">
  ${groups}
  <div>
    <button type="submit" id="s-lc-eq-cosubbtn" class="btn btn-primary">Check Out / Pick Up Selected Items</button>
    <button type="button" id="s-lc-eq-cocabtn" class="btn btn-default pull-right">Select/Deselect All</button>
  </div>
</form>
`;
}

const FIXTURE_HTML = buildBs5();
const FIXTURE_HTML_BS3 = buildBs3();
const LAYOUTS = { bs5: FIXTURE_HTML, bs3: FIXTURE_HTML_BS3 };

module.exports = { FIXTURE_HTML, FIXTURE_HTML_BS3, LAYOUTS, LUMIX_PROC };
