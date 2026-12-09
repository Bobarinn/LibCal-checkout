'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { FIXTURE_HTML } = require('./fixture');
const extract = require('../src/extract');
const sheet = require('../src/sheet');

const dom = new JSDOM(FIXTURE_HTML);
const sheets = extract.extractSelectedSheets(dom.window.document);
const html = sheet.renderSheetsHtml(sheets);
const out = path.join(__dirname, '..', 'preview-sheet.html');
fs.writeFileSync(out, html);
process.stdout.write(out + '\n');
