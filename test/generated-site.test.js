'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('generated-site check detects drift without modifying tracked output', async () => {
  const { buildSite } = require('../scripts/build-site');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-site-'));
  try {
    fs.mkdirSync(path.join(root, 'css'));
    fs.writeFileSync(path.join(root, 'page.pug'), 'doctype html\nhtml\n  body Hello\n');
    fs.writeFileSync(path.join(root, 'css', 'page.styl'), 'body\n  color red\n');
    const inputs = [
      { source: 'page.pug', output: 'page.html', type: 'pug' },
      { source: 'css/page.styl', output: 'css/page.css', type: 'stylus' },
    ];
    await buildSite({ root, inputs });
    assert.deepEqual(await buildSite({ root, inputs, check: true }), []);
    const target = path.join(root, 'page.html');
    fs.writeFileSync(target, 'stale');
    assert.deepEqual(await buildSite({ root, inputs, check: true }), ['page.html']);
    assert.equal(fs.readFileSync(target, 'utf8'), 'stale');
    fs.unlinkSync(path.join(root, 'css/page.css'));
    assert.deepEqual(await buildSite({ root, inputs, check: true }), ['page.html', 'css/page.css']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// Regression: every page linked its web-app manifest at images/favicon/manifest.json, a folder this
// site does not have (the icons are under img/), and the manifest named its icons from the site
// root (/android-icon-*.png), which is not where they are either. Both were 404s.
test('every local file the built pages and the web-app manifest name exists', () => {
  const root = path.join(__dirname, '..');
  const missing = [];
  for (const page of [
    'index.html',
    'popupdict.html',
    'pronunciation.html',
    'homophones.html',
    'pronguide.html',
    'workspace.html',
    'zd-extension/frame.html',
  ]) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    for (const match of html.matchAll(/\b(?:href|src)=["']?([^"' >]+)/g)) {
      const link = match[1];
      if (/^(?:[a-z]+:|#|\/\/)/i.test(link)) continue;
      const file = path.join(root, path.dirname(page), link.split(/[?#]/)[0]);
      if (!fs.existsSync(file)) missing.push(`${page}: ${link}`);
    }
  }
  const manifestPath = path.join(root, 'img/favicon/manifest.json');
  for (const icon of JSON.parse(fs.readFileSync(manifestPath, 'utf8')).icons) {
    // A manifest's icon URLs resolve against the manifest's own URL.
    if (icon.src.startsWith('/') || !fs.existsSync(path.join(path.dirname(manifestPath), icon.src))) {
      missing.push(`manifest.json: ${icon.src}`);
    }
  }
  assert.deepEqual(missing, []);
});
