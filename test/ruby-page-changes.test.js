// What a page does to annotated text (removes it, moves it, rewrites it, streams it), for both ruby scripts, in jsdom.
// The same cases run in WebKit and Chromium with `make check-ruby-browsers`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { rubyPages } = require('../scripts/ruby-browser/pages');

for (const { name, url, html } of rubyPages({ layout: false })) {
  test(`${name}: text a page changes stays right`, async () => {
    const { JSDOM } = require('jsdom');
    const { window } = new JSDOM(html, { url, runScripts: 'dangerously', pretendToBeVisual: true });
    try {
      for (let i = 0; i < 300 && !window.__result; i++) await new Promise((resolve) => setTimeout(resolve, 100));
      const cases = Object.entries(JSON.parse(window.__result));
      assert.ok(cases.length > 8);
      const failed = cases.filter(([, { ok }]) => !ok).map(([label, { seen }]) => `${label}: ${JSON.stringify(seen)}`);
      assert.deepEqual(failed, []);
    } finally {
      window.close();
    }
  });
}

test('the (Local) build carries the whole Nôm font only when it is not installed', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { nomFontSrcFor, VARIANTS } = require('../scripts/build-nom-userscript');
  const paths = require('../scripts/lib/paths');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-fonts-'));
  const [release, local] = VARIANTS;
  try {
    const embedded = /url\('data:font\/otf;base64,/;
    const present = fs.existsSync(paths.absolute.nomFontLocal);
    assert.equal(
      embedded.test(nomFontSrcFor(local, [folder])),
      present,
      'not installed: embedded when the file is here'
    );
    assert.doesNotMatch(nomFontSrcFor(release, [folder]), /url\(/, 'the release build never embeds it');
    fs.writeFileSync(path.join(folder, 'NomNaTong-Regular.otf'), '');
    assert.doesNotMatch(nomFontSrcFor(local, [folder, '/no/such/folder']), /url\(/, 'installed: used from the system');
    assert.match(nomFontSrcFor(local, [folder]), /^local\('Nom Na Tong'\)/);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});
