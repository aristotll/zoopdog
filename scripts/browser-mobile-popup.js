/* global window, document, visualViewport, getComputedStyle, requestAnimationFrame */
'use strict';

// Synthetic news/thread fixture. Runs the assembled userscripts, not a reimplementation of the card.
// Optional: PLAYWRIGHT_MODULE, CHROMIUM_EXECUTABLE and ZOOPDOG_MOBILE_SCREENSHOTS.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildUserscript, readRuntimeSources, VARIANTS } = require('./build-popupdict-userscript');
const { loadPlaywright, GM_SHIM } = require('./lib/playwright');
const { atomicWrite } = require('./lib/fsutil');

const dictionary = {
  'sinh hoạt': [
    [
      ['sinh hoạt'],
      [
        ['生活 | 日常生活', ''],
        ['life, living; daily activity', 'noun'],
        ['to take part in a regular activity', 'verb'],
      ],
    ],
  ],
  bạn: [[['bạn'], [['friend', '']]]],
  tháng: [
    [
      ['tháng'],
      [
        ['𣎃', ''],
        ['month', 'noun'],
      ],
    ],
  ],
};
const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8">
<style>
* {box-sizing:border-box} body {margin:0;color:#23323c;background:#f4f5f6;font:18px/1.62 system-ui,sans-serif}
header {border-bottom:1px solid #d9e1e5;background:#fff;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:1}
header button {background:#ab3023;color:#fff;border:0;border-radius:30px;padding:8px 14px}
main {max-width:680px;margin:auto;padding:18px 18px 360px}
article {background:white;border:1px solid #e2e9ed;border-radius:18px;padding:15px}
h1 {font-size:25px;line-height:1.25;margin:6px 0 12px}
p {margin:15px 0}
small {font-size:12px;color:#657681}
rt {color:#934667}
a {color:#256d71}
</style>
<header><b>r/LanguageLearning</b><button><ruby class="zoopdog-nom-ruby">Mở ứng dụng<rt class="zoopdog-nom-rt">開應用</rt></ruby></button></header>
<main><article><small>BÀI VIẾT MẪU / SAMPLE THREAD</small><h1>Đi làm ở nước ngoài: tiền lương và chi phí</h1>
<p><ruby class="zd-cjk-ruby zd-cjk-stacked"><ruby class="zd-cjk-inner">生活<rt class="zd-cjk-rt zd-cjk-kana">セイカツ</rt></ruby><rt class="zd-cjk-rt zd-cjk-under">saang1 wut6</rt></ruby> 費が高すぎて、貯金はおろか、借金せずに贅沢品を買う余裕すらほとんどありません。</p>
<p id="text">Từng làm việc ở Mỹ, tôi cười vì điều đó quá đúng. Lương cao nhưng chi phí <span id="word">sinh hoạt</span> cũng cao. Tiền nhà và tiền ăn chiếm phần lớn thu nhập.</p>
<p id="reading">Ở thành phố, mỗi <ruby class="zoopdog-nom-ruby"><span id="annotation">tháng</span><rt class="zoopdog-nom-rt">𣎃</rt></ruby> tôi ghi lại các khoản phát sinh. <ruby id="foreign">語<rt>ご</rt></ruby></p>
<div><a href="#examples"><span id="unsafe">sinh hoạt</span> trong thẻ liên kết</a></div>
<p><span id="plain">bạn</span> bè cũng có trải nghiệm tương tự.</p></article>
<p id="examples">Các bình luận trong bài thử nghiệm này không đến từ Reddit.</p></main>`;

async function main() {
  const library = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : loadPlaywright();
  if (!library) throw new Error('Install optional Playwright or set PLAYWRIGHT_MODULE.');
  const launch = process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {};
  const browser = await library.chromium.launch(launch);
  const output = process.env.ZOOPDOG_MOBILE_SCREENSHOTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  const id = '#zoopdog-userscript-popup';
  try {
    for (const width of process.env.SCREEN_WIDTH ? [Number(process.env.SCREEN_WIDTH)] : [390, 320, 820, 1100]) {
      const desktop = width === 1100;
      const context = await browser.newContext({
        viewport: { width, height: 790 },
        isMobile: !desktop,
        hasTouch: !desktop,
      });
      const store = {};
      const errors = [];
      let lookups = 0;
      const variant = VARIANTS.find((v) => v.localMode === (width === 320));
      const boot =
        GM_SHIM +
        `
        window.GM_getValue = (key, fallback) => key in window.__gm ? window.__gm[key] : fallback;
        window.GM_setValue = (key, value) => {window.__gm[key] = value;};
        window.GM_xmlhttpRequest = request => {
          if (request.url.includes('/v1/zoopdog/lookup')) {
            window.__lookups++;
            const word = new URL(request.url).searchParams.get('context');
            const terms = ${JSON.stringify(dictionary)};
            const key = Object.keys(terms).find(k => word === k || word?.startsWith(k + ' '));
            const reply = key ? {key, wordCount: key.split(' ').length, results: terms[key]} : {};
            request.onload({status: 200, responseText: JSON.stringify(reply)});
          } else request.onerror?.();
          return {abort() {}};
        };
      ` +
        buildUserscript(dictionary, 2, readRuntimeSources(variant.localMode), variant);
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const cdp = await context.newCDPSession(page);
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', (route) =>
        route.request().url() === 'https://example.test/'
          ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
          : route.abort()
      );
      async function open() {
        await page.goto('https://example.test/');
        await page.evaluate((gm) => {
          window.__gm = gm;
          window.__lookups = 0;
        }, store);
        await page.addScriptTag({ content: boot });
        await page.locator('#unsafe').evaluate((el) => {
          el.closest('a').addEventListener('click', (event) => event.preventDefault());
        });
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        );
      }
      async function lookup(selector) {
        const target = page.locator(selector);
        // A wrapped phrase's bounding box can put the tap between lines.
        const rect = await target.evaluate((el) => el.getClientRects()[0].toJSON());
        const point = { x: rect.x + Math.min(8, rect.width / 2), y: rect.y + rect.height / 2 };
        if (desktop) await page.mouse.move(point.x, point.y);
        else await page.touchscreen.tap(point.x, point.y);
        await page
          .waitForFunction(
            (selector) => {
              const root = document.querySelector(selector);
              return root?.style.visibility === 'visible' && root.querySelector('.zd-definition');
            },
            id,
            { timeout: 8000 }
          )
          .catch(async (error) => {
            console.error(
              await page.evaluate((id) => {
                const el = document.querySelector(id);
                return {
                  body: document.body?.innerText.slice(0, 120),
                  data: el?.dataset && { ...el.dataset },
                  style: el?.style.cssText,
                  html: el?.textContent.slice(0, 350),
                  lookups: window.__lookups,
                };
              }, id),
              errors
            );
            throw error;
          });
        lookups = await page.evaluate(() => window.__lookups);
      }
      const card = page.locator(id);
      const gear = card.getByRole('button', { name: 'Appearance', exact: true });
      const settings = card.locator('summary', { hasText: 'Appearance' });
      const select = card.getByLabel('Mobile layout');
      async function screenshot(name) {
        if (output && (width === 390 || (name === 'compare' && width === 820))) {
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
          atomicWrite(path.join(output, `${width}-${name}.png`), Buffer.from(data, 'base64'));
        }
      }
      async function fits() {
        assert(
          await card.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const v = visualViewport;
            return (
              r.width > 0 &&
              r.left >= v.offsetLeft - 1 &&
              r.right <= v.offsetLeft + v.width + 1 &&
              r.top >= v.offsetTop - 1 &&
              r.bottom <= v.offsetTop + v.height + 1
            );
          })
        );
      }
      await open();
      await lookup('#word');
      assert.equal(await card.getAttribute('data-zd-placement'), null);
      if (desktop) {
        assert.equal(await select.count(), 0);
        await fits();
        await context.close();
        continue;
      }
      if (process.env.ZOOPDOG_LENS_ONLY) {
        await settings.tap();
        await select.selectOption('floating-lens');
        if (await select.isVisible()) await gear.tap();
        await fits();
        const anchor = await page.locator('#word').boundingBox();
        const lens = await card.boundingBox();
        assert.equal(await card.getAttribute('data-zd-placement'), 'lens');
        assert(lens.y + lens.height <= anchor.y + 1 || lens.y >= anchor.y + anchor.height - 1);
        await screenshot('floating-lens');
        await card.getByRole('button', { name: 'Pin lens beside the paragraph' }).tap();
        assert(['inline', 'dock'].includes(await card.getAttribute('data-zd-placement')));
        assert.equal(await page.evaluate(() => window.scrollY), 0);
        assert.equal(await page.evaluate(() => window.__lookups), lookups);
        await context.close();
        continue;
      }
      await screenshot('classic');
      await settings.tap();
      for (const mode of ['quick-sheet', 'inline-gloss', 'word-chip', 'study-card', 'compare']) {
        if (!(await select.isVisible())) await gear.tap();
        await select.selectOption(mode);
        if (await select.isVisible()) await gear.tap();
        assert.equal(await card.getAttribute('data-zd-mobile'), mode);
        assert.equal(await card.getAttribute('data-zd-placement'), mode === 'inline-gloss' ? 'inline' : 'dock');
        await fits();
        assert.equal(await page.evaluate(() => window.scrollY), 0, 'switching must not scroll the article');
        if (mode === 'inline-gloss') {
          assert.equal(await card.evaluate((el) => el.previousElementSibling.id), 'text');
        }
        if (mode === 'word-chip') assert((await card.boundingBox()).height < 72);
        if (mode === 'study-card') {
          assert.equal(await card.getByText('life, living;', { exact: false }).first().isVisible(), false);
        }
        await screenshot(mode);
        if (mode === 'compare' && width < 600) {
          await card.getByRole('button', { name: 'Script', exact: true }).tap();
          assert(await card.locator('.zoopdog-cjk-def').first().isVisible());
          assert.equal(await card.locator('li:not(.zoopdog-cjk-def)').first().isVisible(), false);
          await screenshot('compare-script');
        } else if (mode === 'compare') {
          assert.equal(
            await card
              .locator('.zoopdog-cjk-def')
              .first()
              .evaluate((el) => getComputedStyle(el).gridColumnStart),
            '1'
          );
        } else {
          await card.getByRole('button', { name: mode === 'study-card' ? 'Reveal' : 'More', exact: true }).tap();
          assert(await card.locator('.zd-definition').first().isVisible());
          assert(await card.getByText('to take part in a regular activity', { exact: false }).isVisible());
          if (variant.localMode) assert(await card.locator('[data-zd-action="add-nom"]').isVisible());
          if (mode === 'study-card') await screenshot('study-answer');
        }
        assert.equal(await page.evaluate(() => window.__lookups), lookups, 'no repeat network lookup on view change');
      }
      await gear.tap();
      await select.selectOption('floating-lens');
      if (await select.isVisible()) await gear.tap();
      assert.equal(await card.getAttribute('data-zd-placement'), 'lens');
      await fits();
      const anchor = await page.locator('#word').boundingBox();
      const lens = await card.boundingBox();
      assert(lens.y + lens.height <= anchor.y + 1 || lens.y >= anchor.y + anchor.height - 1);
      await screenshot('floating-lens');
      await card.getByRole('button', { name: 'Pin lens beside the paragraph' }).tap();
      assert(['inline', 'dock'].includes(await card.getAttribute('data-zd-placement')));
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await gear.tap();
      await select.selectOption('compare');
      if (!(await select.isVisible())) await gear.tap();
      const reading = card.getByLabel('Page annotations');
      const nom = page.locator('#reading .zoopdog-nom-rt');
      const kana = page.locator('.zd-cjk-kana');
      const jyutping = page.locator('.zd-cjk-under');
      await reading.selectOption('nom');
      assert(await nom.isVisible());
      assert(!(await kana.isVisible()));
      assert(!(await page.locator('header .zoopdog-nom-rt').isVisible()));
      await reading.selectOption('kana');
      assert(await kana.isVisible());
      assert(!(await jyutping.isVisible()));
      await reading.selectOption('jyutping');
      assert(await jyutping.isVisible());
      assert(!(await kana.isVisible()));
      await reading.selectOption('off');
      assert(!(await nom.isVisible()));
      assert(await page.locator('#foreign rt').isVisible());
      await reading.selectOption('tap');
      await gear.tap();
      await card.getByRole('button', { name: 'Close dictionary' }).tap();
      assert(await card.isHidden());
      await page.locator('#annotation').tap();
      await nom.waitFor({ state: 'visible' });
      await page.locator('article > h1').tap();
      await nom.waitFor({ state: 'hidden' });
      Object.assign(store, await page.evaluate(() => window.__gm));
      await open();
      await lookup('#word');
      assert.equal(await card.getAttribute('data-zd-mobile'), 'compare');
      assert.equal(await page.locator('#zoopdog-userscript-mobile-reading').getAttribute('data-zd-reading'), 'tap');
      await gear.tap();
      await select.selectOption('inline-gloss');
      await card.getByRole('button', { name: 'Close dictionary' }).tap();
      assert.equal(await card.evaluate((el) => el.parentNode === document.body), true);
      await lookup('#unsafe');
      assert.equal(await card.getAttribute('data-zd-placement'), 'dock');
      await card.getByRole('button', { name: 'Close dictionary' }).tap();
      await lookup('#word');
      await gear.tap();
      await select.selectOption('classic');
      assert.equal(await card.getAttribute('data-zd-placement'), null);
      assert.equal(await card.evaluate((el) => el.parentNode === document.body), true);
      if (!(await select.isVisible())) await settings.tap();
      await select.selectOption('context-lens');
      await gear.tap();
      const quote = card.locator('.zd-mobile-source');
      assert.equal(await quote.locator('mark').textContent(), 'sinh hoạt');
      assert.match(await quote.textContent(), /Lương cao nhưng chi phí sinh hoạt cũng cao\./u);
      assert(await card.locator('.zd-definition').first().isVisible());
      await fits();
      await screenshot('context-lens');

      await gear.tap();
      await select.selectOption('lookup-trail');
      await gear.tap();
      const close = card.getByRole('button', { name: 'Close dictionary' });
      await close.tap();
      await lookup('#plain');
      const history = card.getByRole('combobox', { name: 'Lookup history' });
      assert.equal(await history.locator('option').count(), 2);
      // The follow-up click from the page tap must not activate Previous.
      assert.equal(await history.inputValue(), '1');
      await card.getByRole('button', { name: 'Previous lookup' }).tap();
      assert.match(await card.locator('.zd-definition h1').first().textContent(), /^sinh hoạt$/);
      assert(await card.getByText('Earlier lookup · read only').isVisible());
      assert(!(await card.locator('[data-zd-action]').first().isVisible()));
      assert.equal(await page.evaluate(() => window.__lookups), lookups);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await screenshot('lookup-trail');
      await card.getByRole('button', { name: 'Next lookup' }).tap();
      assert.equal(await card.locator('.zd-definition h1').first().textContent(), 'bạn');
      assert(await card.locator('[data-zd-action]').first().isVisible());
      await history.selectOption('0');
      await gear.tap();
      await select.selectOption('quick-sheet');
      assert.equal(await card.locator('.zd-mobile-term').textContent(), 'bạn');
      if (await select.isVisible()) await gear.tap();
      await close.tap();
      await lookup('#annotation');
      const nomPreview = card.locator('.zd-mobile-script');
      assert.equal(await nomPreview.textContent(), '𣎃');
      assert.match(await nomPreview.evaluate((el) => getComputedStyle(el).fontFamily), /Nom Na Tong/);
      await screenshot('nom-fallback');
      assert.deepEqual(errors, []);
      console.log(`Mobile popup smoke: ${width}px, ${variant.localMode ? 'Local' : 'public'} passed`);
      await context.close();
    }
    console.log('Desktop fallback passed');
  } finally {
    await browser.close();
  }
}
module.exports = { main };
if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
