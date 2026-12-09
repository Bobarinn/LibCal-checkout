# LibCal Checkout — Section HTML reference (for style matching)

Companion to the build spec. This is the **live markup** of the three sections
your agent asked about, so injected UI can match LibCal's existing styles.

- Framework: **Bootstrap 3** (jQuery 3.7.1 + bootstrap-select loaded on the page).
- All token/URL/value attributes and hidden CSRF inputs were stripped — they
  don't affect styling. Emails redacted. `bootstrap-select` generated dropdown
  internals are collapsed to `<!-- ... -->` comments so the real structure is legible.
- Where a value was stripped, the real one is noted inline (see the checkbox).

---

## 1) Filter box — the gray "Category / Show Bookings / Search" bar

**It's a standard Bootstrap 3 `.navbar.navbar-default`.** The "gray box" look is
just the navbar-default background + border. Match these computed values:

```
background-color: rgb(248, 248, 248)   /* Bootstrap $gray-lighter (#f8f8f8) */
border:           1px solid rgb(231, 231, 231)   /* #e7e7e7 */
border-radius:    4px
```

The filter/search form is **`#s-lc-eq-co-form`** — note this is a *different*
element from the item-list form `#s-lc-eq-coform` (the hyphen placement differs).
Submitting it (the **Go** button, `#s-lc-search-go`) reloads the list with the
chosen Category / time window / search query.

```html
<nav class="navbar navbar-default margin-bottom-med">
  <div class="container-fluid">
    <div class="navbar-header">
      <button type="button" class="navbar-toggle collapsed"
              data-toggle="collapse" data-target="#navbar-collapse-1" aria-expanded="false">
        <span class="sr-only">Toggle filters</span>
        <span class="icon-bar"></span>
        <span class="icon-bar"></span>
        <span class="icon-bar"></span>
      </button>
    </div>
    <div class="collapse navbar-collapse" id="navbar-collapse-1">
      <form class="navbar-form text-center admin-nav-form" id="s-lc-eq-co-form">

        <!-- Category -->
        <div class="form-group" id="gid_container">
          <label class="control-label" for="gid">Category</label>
          <div class="dropdown bootstrap-select bs3 fit-width">
            <select id="gid" name="gid" class="selectpicker">
              <!-- options: AV Equipment (etc.) -->
            </select>
            <!-- bootstrap-select generated toggle + menu omitted -->
          </div>
        </div>

        <!-- Show Bookings (time window) -->
        <div class="form-group">
          <label for="showrange">Show Bookings</label>
          <div class="dropdown bootstrap-select show-tick bs3">
            <select class="selectpicker show-tick" name="showrange" id="showrange">
              <!-- options: Start In Next 4 Hours (or before) | 48 Hours | 5 Days |
                   7 Days (default/selected) | 10 Days | All Future Bookings -->
            </select>
            <!-- bootstrap-select generated toggle + menu omitted -->
          </div>
        </div>

        <!-- Search -->
        <div class="form-group">
          <i class="fa fa-info-circle" data-toggle="popover" title=""></i>
          <input type="text" class="form-control" name="q" id="q"
                 placeholder="Search by barcode, name, email...">
        </div>

        <!-- Search All Locations -->
        <div class="form-group">
          <label class="checkbox-inline" for="s-lc-all-locations">
            <input type="checkbox" class="s-lc-checkbox-alignment-fix"
                   id="s-lc-all-locations" name="s-lc-all-locations">
            Search All Locations
          </label>
        </div>

        <!-- Go -->
        <div class="form-group" id="s-lc-search-go_container">
          <button class="btn btn-primary" type="submit" id="s-lc-search-go">Go</button>
        </div>

      </form>
    </div>
  </div>
</nav>
```

> **Matching tip:** since this is `.navbar-default`, any custom control you add
> here should use Bootstrap 3 form classes (`.form-group`, `.navbar-form`,
> `.btn`) to inherit the same spacing/typography automatically.

---

## 2) Equipment item listing — one `.s-lc-eq-itemco-cont` (repeats per item)

Each booked item is a Bootstrap `.thumbnail` inside `.s-lc-eq-itemco-cont`
(`role="listitem"`). Columns: `col-md-4` (booking meta) + `col-md-2` (photo)
+ `col-md-3` (identity) + `col-md-3` (swap + procedure + checkbox) = 12.

```html
<div class="s-lc-eq-itemco-cont" role="listitem">
  <div class="thumbnail" aria-label="Lumix G7">          <!-- aria-label = item name -->
    <div class="row">

      <!-- Booking metadata -->
      <div class="col-md-4">
        <div class="caption caption_name">
          <strong>Pick up:</strong> 2:00pm Thursday, August 27, 2026 <br>
          <strong>Return:</strong>
            <a class="s-lc-booking-edit-date" title="Edit Booking Date/Time"
               data-id="9000101" data-bookid="b00c00000001">
               10:00pm Thursday, August 27, 2026</a>
          <br><br>
          <strong>Booking ID:</strong>
            <a class="s-lc-view-booking" title="View/Edit Booking Details"
               data-bookid="b00c00000001">b00c00000001</a>
            <a class="btn btn-default btn-xs s-lc-eq-copybooking" data-bookid="b00c00000001">
              <i class="fa fa-copy" aria-hidden="true"></i>
              <span class="sr-only icon-label">Copy Booking Details to Create New Booking</span>
            </a>
          <br>
          <strong>Location:</strong> Makerspace <br>
          <strong>Category:</strong> AV Equipment <br>
        </div>
      </div>

      <!-- Photo -->
      <div class="col-md-2">
        <img alt="" class="img-responsive">          <!-- src carries a token; stripped here -->
      </div>

      <!-- Identity -->
      <div class="col-md-3">
        <div id="item-info-9000101">                 <!-- id = item-info-<bookingItemId> -->
          <h3>Lumix G7</h3>
          <p>
            <strong>Barcode:</strong> 103110204 <br>
            <strong>Asset Number:</strong> Lumix G7 04 <br>
            <strong>Serial Number:</strong> WE2DF006513 <br>
          </p>
        </div>
      </div>

      <!-- Swap + Check Out Procedure + selection checkbox -->
      <div class="col-md-3">
        <button class="btn btn-default btn-block s-lc-swap-item">
          <i class="fa fa-refresh" aria-hidden="true"></i> Swap item
        </button>

        <div class="alert alert-info">
          <strong>Check Out Procedure:</strong>
          Camera Body, Body Cap, 14-42mm Lens, 45-150mm Lens, Front Lens Cap 2x,
          Rear Lens Cap 2x, Lens Hood 2x, Battery 2x, Charging Dock, Charger Cable,
          USB Connection Cable, Shoulder Strap, Hot Shoe Cover, 64GB SD Card
        </div>

        <div class="s-lc-eq-checkoutcb" id="eid_231801_9000101">   <!-- id = eid_<eid>_<bookingItemId> -->
          <div class="checkbox">
            <label for="swap_cb_9000101">
              <input type="checkbox" class="s-lc-eq-co-cb" id="swap_cb_9000101"
                     name="eid_231801">
              <!-- REAL attributes stripped above for safety; on the live page this input also has:
                   value="231801|9000101|0"   (eid|bookingItemId|swapFlag)
                   data-orig="231801|9000101" -->
              Mark item for checkout
            </label>
          </div>
        </div>
      </div>

    </div><!-- /.row -->
  </div><!-- /.thumbnail -->
</div><!-- /.s-lc-eq-itemco-cont -->
```

Notes:
- Item name is available two ways: `.thumbnail[aria-label]` **or** the `<h3>` in the identity column.
- `.alert.alert-info` is the component checklist (comma-split it).
- Advisory notes (e.g. "This item is currently checked out!") render as extra text
  inside the item when present (not shown in this sample).
- For the accordion (spec §11), the collapsible unit is the **patron row**
  `.s-lc-check-in-out-row` that contains an `<h2>` + a run of these
  `.s-lc-eq-itemco-cont` blocks.

---

## 3) Select/Deselect-All + Check Out controls box

Element: **`<div class="form-actions">`**, the last block inside the item form
`#s-lc-eq-coform`. This is where to inject the custom buttons ("Print Checkout
Sheet", "Expand/Collapse all"). Match:

```
background-color: rgb(245, 245, 245)   /* #f5f5f5 */
padding:          19px 20px 20px
```

```html
<div class="form-actions">
  <button class="btn btn-primary" type="button" id="s-lc-eq-cosubbtn">
    Check Out / Pick Up Selected Items          <!-- LibCal's real checkout — DO NOT trigger -->
  </button>
  <button class="btn btn-default pull-right" type="button" id="s-lc-eq-cocabtn">
    Select/Deselect All
  </button>
</div>
```

**Injection guidance:** append custom buttons here using `.btn` classes so they
inherit the theme (e.g. `.btn.btn-info` for Print, `.btn.btn-default` for
Expand/Collapse). Keep them `type="button"` and `preventDefault()` on click so
they never submit `#s-lc-eq-coform`. Never programmatically click
`#s-lc-eq-cosubbtn`.
