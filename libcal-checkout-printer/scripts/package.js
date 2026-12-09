#!/usr/bin/env node
/**
 * Build the Chrome Web Store upload: dist/libcal-checkout-<version>.zip
 *
 *   npm run package
 *
 * Refuses to build if manifest.json and package.json versions differ, if the
 * tests fail, or if the zip for this version already exists (the store rejects
 * an upload whose version isn't higher than the published one, so bump first).
 * The zip holds manifest.json, src/ and icons/ only.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function fail(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

if (manifest.version !== pkg.version) {
  fail(`Version mismatch: manifest.json is ${manifest.version}, package.json is ${pkg.version}. Make them the same.`);
}

const zipName = `libcal-checkout-${manifest.version}.zip`;
const zipPath = path.join(root, 'dist', zipName);
if (fs.existsSync(zipPath)) {
  fail(`dist/${zipName} already exists. Bump "version" in manifest.json and package.json first.`);
}

for (const f of manifest.content_scripts[0].js.concat(manifest.content_scripts[0].css, Object.values(manifest.icons))) {
  if (!fs.existsSync(path.join(root, f))) fail(`manifest.json points at a missing file: ${f}`);
}

console.log('Running tests…');
try {
  execFileSync(process.execPath, ['--test', ...fs.readdirSync(path.join(root, 'tests'))
    .filter((f) => f.endsWith('.test.js'))
    .map((f) => path.join('tests', f))], { cwd: root, stdio: 'inherit' });
} catch (err) {
  fail('Tests failed — not packaging.');
}

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Compress-Archive -Path manifest.json,src,icons -DestinationPath "dist\\${zipName}"`], { cwd: root, stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-X', '-q', `dist/${zipName}`, 'manifest.json', 'src', 'icons', '-x', '*.DS_Store'], { cwd: root, stdio: 'inherit' });
}
console.log(`\n✓ Built dist/${zipName} — upload it at https://chrome.google.com/webstore/devconsole\n`);
