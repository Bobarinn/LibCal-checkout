#!/usr/bin/env node
/**
 * Rebuild the equipment list inside src/equipment-catalog.js from a LibCal
 * equipment export (CSV).
 *
 *   npm run catalog                 # reads data/Makerspace_Equipment.csv
 *   npm run catalog -- path/to.csv  # or any other export
 *
 * Expected columns (header row required, order doesn't matter):
 *   ID, Barcode, Name, Status   (Main Item Record / Category are ignored)
 * Rows without a barcode are skipped. Only Status "Active" units are offered
 * in the unit picker; Inactive / Lost/Broken stay in the list so a scanned
 * barcode can still be named.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const csvPath = path.resolve(process.argv[2] || path.join(root, 'data', 'Makerspace_Equipment.csv'));
const outPath = path.join(root, 'src', 'equipment-catalog.js');

/** Minimal CSV parser: handles quoted fields containing commas or quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

function main() {
  if (!fs.existsSync(csvPath)) {
    console.error(`CSV not found: ${csvPath}`);
    process.exit(1);
  }
  const [header, ...rows] = parseCsv(fs.readFileSync(csvPath, 'utf8').replace(/^﻿/, ''));
  const col = (name) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const idx = { id: col('ID'), barcode: col('Barcode'), name: col('Name'), status: col('Status') };
  const missing = Object.entries(idx).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) {
    console.error(`CSV is missing column(s): ${missing.join(', ')}. Header was: ${header.join(', ')}`);
    process.exit(1);
  }

  const catalog = {};
  let skipped = 0;
  for (const r of rows) {
    const barcode = (r[idx.barcode] || '').replace(/\s+/g, '');
    if (!barcode) {
      skipped++;
      continue;
    }
    catalog[barcode] = {
      eid: (r[idx.id] || '').trim(),
      name: (r[idx.name] || '').trim(),
      status: (r[idx.status] || '').trim(),
    };
  }

  const src = fs.readFileSync(outPath, 'utf8');
  const re = /const EQUIPMENT_BY_BARCODE = \{.*?\};\n/s;
  if (!re.test(src)) {
    console.error(`Could not find the EQUIPMENT_BY_BARCODE line in ${outPath}`);
    process.exit(1);
  }
  const next = src.replace(re, `const EQUIPMENT_BY_BARCODE = ${JSON.stringify(catalog)};\n`);
  fs.writeFileSync(outPath, next);

  const statuses = {};
  for (const rec of Object.values(catalog)) statuses[rec.status] = (statuses[rec.status] || 0) + 1;
  console.log(`Wrote ${Object.keys(catalog).length} units to src/equipment-catalog.js`);
  console.log(`  by status: ${Object.entries(statuses).map(([s, n]) => `${s} ${n}`).join(', ')}`);
  if (skipped) console.log(`  skipped ${skipped} row(s) with no barcode`);
}

main();
