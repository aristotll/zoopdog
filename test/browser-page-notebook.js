/* global window, document, innerWidth, innerHeight, visualViewport */
'use strict';

// Exercise the assembled public/local popup entry point against a synthetic article. No host/provider requests.
// PLAYWRIGHT_MODULE=/path/to/playwright-core CHROMIUM_EXECUTABLE=/path/to/chromium ZOOPDOG_NOTEBOOK_SCREENSHOTS=/tmp/...
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildUserscript, readRuntimeSources, VARIANTS } = require('../scripts/build-popupdict-userscript');
const { loadPlaywright, GM_SHIM } = require('../scripts/lib/playwright');
const { atomicWrite } = require('../scripts/lib/fsutil');

const dictionary = {
  'sinh hoạt': [[['sinh hoạt'], [['生活', ''], ['daily life; routine activity', 'noun']]]],
  mưa: [[['mưa'], [['rain; to rain', 'noun']]]],
  mua: [[['mua'], [['to buy', 'verb']]]],
  tháng: [[['tháng'], [['𣎃', ''], ['month', 'noun']]]],
}; // prettier-ignore
const html = `<!doctype html><html lang=vi><meta name=viewport content="width=device-width,initial-scale=1"><meta charset=utf-8>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f3f4ea;color:#243831;font:19px/1.7 Georgia,serif}
header{position:sticky;top:0;background:#24493b;color:white;padding:10px 20px;z-index:2;text-transform:uppercase}
main{max-width:780px;margin:auto;padding:14px 16px 120px}
article{border:1px solid #d4ddcf;border-radius:12px;background:#fffefa;padding:16px 20px}
h1{font-size:31px;line-height:1.15;margin:9px 0 12px}
h2{font-size:23px}p{margin:16px 0}a{color:#286342}
small{font:600 11px system-ui;letter-spacing:.15em}
rt{color:#a54e42;font-size:.65em}
</style><header>ĐỌC / BÀI MẪU</header><main><article>
<small>FICTIONAL ARTICLE · VIETNAMESE</small><h1>Buổi sáng bên dòng sông</h1>
<p>Tôi bắt đầu một ngày mới khi trời <span id=rain>mưa</span> nhẹ. Mùi đất trong khu vườn thật dễ chịu.</p>
<p>Ở thành phố nhỏ ấy, mỗi <ruby class="zoopdog-nom-ruby"><span id=month>tháng</span><rt>𣎃</rt></ruby> có một ngày hội sách. Tôi thường <span id=buy>mua</span> vài cuốn để đọc.</p>
<p>Người dân có nếp <span id=life>sinh hoạt</span> khá giản dị. Họ đi bộ, trò chuyện và ngồi uống trà bên bờ sông.</p>
<p>Khi trời <span id=rain2>mưa</span>, quán cà phê trở nên yên tĩnh hơn. Mọi người mở sách ra thay vì nhìn điện thoại.</p>
<h2>Một buổi chiều khác</h2><p>Tôi đứng trên cầu, nghe tiếng nước chảy và nhìn những con thuyền trôi qua.</p>
<p><a href=# id=unsafe>mưa</a> là một từ trong văn bản liên kết, không tự lưu vào sổ.</p>
</article></main></html>`;

async function main() {
  const library = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : loadPlaywright();
  if (!library) throw new Error('Install optional Playwright or set PLAYWRIGHT_MODULE.');
  const launch = process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {};
  const browser = await library.chromium.launch(launch);
  const output = process.env.ZOOPDOG_NOTEBOOK_SCREENSHOTS;
  if (output) fs.mkdirSync(output, { recursive: true });
  try {
    for (const width of [320, 390, 1280]) {
      const touch = width < 1280;
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: touch, hasTouch: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', (route) =>
        route.request().url() === 'https://example.test/'
          ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
          : route.abort()
      );
      await page.goto('https://example.test/');
      const variant = VARIANTS.find((entry) => entry.localMode === touch);
      const source = buildUserscript(dictionary, 4, readRuntimeSources(variant.localMode), variant);
      await page.addScriptTag({
        content:
          GM_SHIM +
          `
        window.__saved = {'zd.page-notes':'folio'};
        window.__requests = 0;
        window.GM_getValue = (k, fallback) => k in window.__saved ? window.__saved[k] : fallback;
        window.GM_setValue = (k, v) => { window.__saved[k] = v; };
        window.GM_xmlhttpRequest = request => {
          if (request.url.includes('/v1/zoopdog/lookup')) {
            window.__requests++;
            const word = new URL(request.url).searchParams.get('context');
            const terms = ${JSON.stringify(dictionary)};
            const key = Object.keys(terms).find(k => word === k || word?.startsWith(k + ' '));
            request.onload({status: 200, responseText: JSON.stringify(key ? {key, wordCount:key.split(' ').length, results:terms[key]} : {})});
          } else request.onerror?.();
          return {abort() {}};
        };` +
          source,
      });
      const notebook = page.locator('#zoopdog-userscript-notebook');
      const popup = page.locator('#zoopdog-userscript-popup');
      const initial = await page.locator('article').evaluate((el) => el.innerHTML);
      const capture = async (name) => {
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          name + ' page overflow'
        );
        const dimensions = await notebook.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const viewport = visualViewport || { width: innerWidth, height: innerHeight };
          return {
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: viewport.width,
            height: viewport.height,
            controls: Array.from(el.querySelectorAll('button,input'), (b) => b.getBoundingClientRect().height),
            wide: el.scrollWidth - el.clientWidth,
          };
        });
        assert.ok(
          dimensions.left >= 0 &&
            dimensions.right <= dimensions.width + 1 &&
            dimensions.bottom <= dimensions.height + 1,
          JSON.stringify(dimensions)
        );
        assert.ok(
          dimensions.controls.every((height) => height >= 44),
          name + ' targets'
        );
        assert.ok(dimensions.wide <= 1, name + ' notebook overflow');
        if (output) atomicWrite(path.join(output, width + '-' + name + '.png'), await page.screenshot());
      };
      async function tapWord(id) {
        const target = page.locator(id);
        await target.scrollIntoViewIfNeeded();
        const rect = await target.evaluate((el) => el.getClientRects()[0].toJSON());
        const x = rect.x + Math.min(6, rect.width / 2);
        const y = rect.y + rect.height / 2;
        if (touch) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
        await page.waitForFunction(
          () => document.querySelector('#zoopdog-userscript-popup')?.style.visibility === 'visible'
        );
      }
      async function dismissResult() {
        const close = popup.getByRole('button', { name: 'Close', exact: true });
        if (await close.isVisible()) await close.click();
        await page.keyboard.press('Escape');
        // Simulate scrolling the host page rather than the notebook, which dismisses any unpinned card.
        await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
      }
      async function collect(id, count) {
        await tapWord(id);
        await notebook.getByRole('button', { name: 'Page folio · ' + count, exact: true }).waitFor();
        await dismissResult();
      }
      async function setMode(mode) {
        await tapWord('#rain');
        const select = popup.getByLabel('Page notes');
        if (!(await select.isVisible())) {
          const appearance = popup.locator('summary', { hasText: 'Appearance' });
          const gear = popup.getByRole('button', { name: 'Appearance', exact: true });
          if (!(await appearance.isVisible()) && (await gear.isVisible())) await gear.click();
          if (!(await select.isVisible())) await appearance.click();
        }
        await select.selectOption(mode);
        assert.equal(await page.evaluate(() => window.__saved['zd.page-notes']), mode);
        await dismissResult();
      }
      // Out-of-order collection must still show folio in actual source order.
      await collect('#month', 1);
      await collect('#rain', 2);
      await collect('#buy', 3);
      await collect('#life', 4);
      await collect('#rain2', 5);
      assert.equal(await page.locator('article').evaluate((el) => el.innerHTML), initial);
      // Open notebook from its persistent chip after result is dismissed.
      await notebook.getByRole('button', { name: 'Page folio · 5' }).click();
      assert.deepEqual(await notebook.locator('li strong').allTextContents(), [
        'mưa',
        'tháng',
        'mua',
        'sinh hoạt',
        'mưa',
      ]);
      await capture('folio');
      await notebook.getByRole('button', { name: 'Close', exact: true }).click();
      // Switch through the real visible Appearance control.
      await setMode('register');
      const register = notebook.getByRole('button', { name: 'Word register · 5' });
      await register.click();
      const beforeRequests = await page.evaluate(() => window.__requests);
      assert.equal(await notebook.locator('h4').count(), 4);
      const search = notebook.getByRole('searchbox', { name: 'Find saved spelling' });
      await search.fill('mưa');
      const lockIcon = popup.locator('#zoopdog-userscript-popup-lock-icon');
      const oldLock = await lockIcon.evaluate((el) => el.style.visibility);
      await search.press('Shift');
      assert.equal(await lockIcon.evaluate((el) => el.style.visibility), oldLock, 'typing never pins the result');
      assert.deepEqual(await notebook.locator('h4').allTextContents(), ['mưa2 saved places']);
      assert.equal(await page.evaluate(() => window.__requests), beforeRequests, 'no lookup on register search');
      await capture('register-search');
      if (touch) {
        // Smaller visual workspace simulates the on-screen keyboard without claiming a native keyboard test.
        await page.setViewportSize({ width, height: 500 });
        assert.equal(await search.evaluate((el) => el === document.activeElement), true);
        await capture('register-keyboard-space');
        await page.setViewportSize({ width, height: 844 });
      }
      await search.fill('');
      await search.blur();
      await capture('register');
      await notebook.getByRole('button', { name: 'Close', exact: true }).click();
      await setMode('recall');
      await notebook.getByRole('button', { name: 'Recall deck · 5' }).click();
      assert.equal(await notebook.locator('.zd-notebook-recall p').textContent(), 'Meaning hidden');
      await capture('recall');
      await notebook.getByRole('button', { name: 'Reveal meaning' }).click();
      assert.equal(await notebook.locator('.zd-notebook-recall p').textContent(), 'month');
      await capture('recall-revealed');
      await notebook.getByRole('button', { name: 'Next', exact: true }).click();
      assert.equal(await notebook.locator('.zd-notebook-recall p').textContent(), 'Meaning hidden');
      await notebook.getByRole('button', { name: 'Return to source' }).click();
      assert.equal(await notebook.getAttribute('data-open'), null, 'return closes only the notebook');
      assert.equal(await page.evaluate(() => window.getSelection().toString()), '', 'native selection stays untouched');
      await setMode('off');
      assert.equal(await notebook.count(), 0);
      assert.equal(await page.locator('article').evaluate((el) => el.innerHTML), initial);
      assert.deepEqual(errors, []);
      console.log('PASS', width, touch ? 'Local touch' : 'Public desktop');
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
