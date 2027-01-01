'use strict';

// Optional real Chromium cascade/regression: an isolated fixture, no host pages or providers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { spawnSync } = require('node:child_process');

const chromium = process.env.ZOOPDOG_TEST_CHROMIUM;
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const fixture = `
<main>
<p id=p1>
<ruby class=zoopdog-nom-ruby title=abc>học sinh<rt>學生</rt>
</ruby> <ruby class=zoopdog-nom-ruby title=abc>học sinh<rt>學生</rt>
</ruby>
</p>
<p id=p2>
<ruby class=zoopdog-nom-ruby title=abc>học sinh<rt>學生</rt>
</ruby> <ruby class=zoopdog-nom-ruby title=def>mưa<rt>𩄎</rt>
</ruby> <ruby class=zoopdog-nom-ruby title=abc>học sinh<rt>學生</rt>
</ruby>
</p>
<p id=cjk>
<ruby class="zd-cjk-ruby zd-cjk-stacked" title=x>
<ruby class=zd-cjk-inner>日本<rt>にほん</rt>
</ruby>
<rt>jat6 bun2</rt>
</ruby> <ruby class="zd-cjk-ruby zd-cjk-stacked" title=x>
<ruby class=zd-cjk-inner>日本<rt>にほん</rt>
</ruby>
<rt>jat6 bun2</rt>
</ruby>
</p>
</main>
<div id=zoopdog-userscript-popup>
<div class=zd-popup-appearance>
</div>
</div>
<output id=result>RUNNING</output>
`;
const checks = `
  const assert = (v, m) => {
    if (!v) throw Error(m);
  };
  const vis = (el) => getComputedStyle(el).display !== 'none';
  const count = (q) => Array.from(document.querySelectorAll(q)).filter(vis).length;
  const root = document.querySelector('main'),
    original = root.textContent,
    out = document.getElementById('result');
  const select = (index, value) => {
    const e = document.querySelectorAll('.zd-page-words-choice select')[index];
    e.value = value;
    e.dispatchEvent(new Event('change'));
  };
  try {
    zooStartPageWords();
    zooBindPageWords(document.querySelector('.zd-popup-appearance'));
    zooStartMobileReading();
    const width = innerWidth;
    assert(count('main rt') === 9, 'original count ' + count('main rt'));
    const ruby = document.querySelector('main ruby');
    const display0 = getComputedStyle(ruby).display;
    select(1, 'inline');
    assert(getComputedStyle(ruby).display === 'inline', 'inline ruby');
    assert(getComputedStyle(ruby.querySelector('rt')).display === 'inline', 'inline rt');
    assert(getComputedStyle(ruby.querySelector('rt'), '::before').content.includes('('), 'brackets');
    assert(document.documentElement.scrollWidth <= innerWidth, 'inline overflow');
    select(0, 'paragraph');
    assert(count('#p1 rt') === 1, 'p1 paragraph first');
    assert(count('#p2 rt') === 2, 'p2 paragraph first');
    assert(count('#cjk rt') === 2, 'nested readings both retained on first');
    select(0, 'rare');
    assert(count('#p1 rt') === 0, 'rare duplicate hidden');
    assert(count('#p2 rt') === 1, 'rare singleton visible');
    assert(count('#cjk rt') === 0, 'nested repeat both hidden');
    document.querySelector('#p1 ruby').setAttribute('data-zd-revealed', '');
    assert(count('#p1 rt') === 1, 'explicit reveal wins density');
    document.querySelector('#p1 ruby').removeAttribute('data-zd-revealed');
    select(0, 'always');
    assert(count('main rt') === 9, 'all restored');
    select(1, 'ruby');
    assert(getComputedStyle(ruby).display === display0, 'original ruby restored');
    assert(root.textContent === original, 'DOM text invariant');
    assert(document.documentElement.scrollWidth <= innerWidth, 'restored overflow');
    const finish = () => {
      out.textContent = 'PASS width=' + width + ' coarse=' + matchMedia('(pointer: coarse)').matches;
    };
    if (matchMedia('(pointer: coarse)').matches) {
      const mobile = document.createElement('select');
      document.querySelector('#zoopdog-userscript-popup').appendChild(mobile);
      zooMobileReading.bind(mobile);
      const chooseMobile = (value) => {
        mobile.value = value;
        mobile.dispatchEvent(new Event('change'));
      };
      select(1, 'inline');
      chooseMobile('off');
      assert(count('main rt') === 0, 'phone off overrides inline');
      chooseMobile('nom');
      assert(count('main rt') === 5, 'phone nom hides both CJK tiers');
      chooseMobile('tap');
      assert(count('main rt') === 0, 'tap mode starts hidden');
      select(0, 'rare');
      // Run queued frame callbacks deterministically in --dump-dom's virtual time.
      const frames = [];
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = (cb) => {
        frames.push(cb);
        return frames.length;
      };
      ruby.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
      window.requestAnimationFrame = raf;
      assert(frames.length > 0, 'tap queued a frame');
      frames.forEach((cb) => cb(performance.now()));
      assert(count('#p1 rt') === 1, 'actual tap reveals repeated reading');
      assert(count('#p2 rt') === 0, 'tap reveals no other reading');
      chooseMobile('classic');
      select(0, 'always');
      select(1, 'ruby');
      assert(count('main rt') === 9, 'mobile reset');
      finish();
    } else finish();
  } catch (e) {
    out.textContent = 'FAIL ' + e.message;
  }
})();
`;
const fragments = [
  'zd-extension/js/zd-looks.js',
  'scripts/userscript/popup-mobile.js',
  'scripts/userscript/popup-page-tones.js',
  'scripts/userscript/popup-page-sentence.js',
  'scripts/userscript/popup-page-notebook.js',
  'scripts/userscript/popup-page-words.js',
];
const css = read('scripts/userscript/popup-mobile.css') + '\n' + read('scripts/userscript/popup-page-words.css');
const html =
  '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><style>' +
  'body{margin:12px;font:18px system-ui} main{max-width:100%} p{margin:0 0 18px;line-height:2.1}' +
  css +
  '</style>' +
  fixture +
  '<script>(() => { var ZOO_SETTINGS = {}, zooLocal = null; ' +
  'window.GM_getValue = (id, fallback) => fallback; window.GM_setValue = () => {};\n' +
  fragments.map(read).join('\n') +
  '\n' +
  checks +
  '</script>';

for (const width of [390, 1280]) {
  test('actual page reading styles in Chromium at ' + width + 'px', { skip: !chromium }, (t) => {
    // Keep sandboxing by default. This opt-out is for an already isolated, synthetic-only container.
    const isolated = process.env.ZOOPDOG_TEST_CHROMIUM_NO_SANDBOX === '1';
    const args = [
      '--headless',
      '--disable-gpu',
      '--disable-background-networking',
      '--disable-component-update',
      '--window-size=' + width + ',844',
      '--virtual-time-budget=1500',
      '--dump-dom',
    ];
    if (isolated) args.push('--no-sandbox');
    if (width === 390) args.push('--blink-settings=primaryPointerType=2,availablePointerTypes=2');
    // The growing assembled fixture can exceed Linux's per-argument size ceiling. Use a disposable local file.
    const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-page-words-'));
    t.after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));
    const fixtureFile = path.join(fixtureDir, 'fixture.html');
    fs.writeFileSync(fixtureFile, html);
    args.push(pathToFileURL(fixtureFile).href);
    const result = spawnSync(chromium, args, { encoding: 'utf8', timeout: 25000, maxBuffer: 4 * 1024 * 1024 });
    const outcome = result.stdout?.match(/<output id="result">([^<]*)<\/output>/)?.[1];
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr?.slice(-500));
    assert.equal(outcome, 'PASS width=' + width + ' coarse=' + (width === 390));
  });
}
