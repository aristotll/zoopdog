/* global document, window, getComputedStyle, visualViewport, requestAnimationFrame */
'use strict';

// Synthetic, no provider/network data. Exercises actual demo/MessagePort, assembled Public and Local runtimes.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { buildUserscript, readRuntimeSources, VARIANTS } = require('../../scripts/build-popupdict-userscript');
const { loadPlaywright, GM_SHIM } = require('../../scripts/lib/playwright');

const root = path.resolve(__dirname, '../..');
const origin = 'http://127.0.0.1:8789';
const variants = ['sense-mosaic', 'interlinear', 'anchor-reader'];
const headwords = ['sinh hoạt', 'Sinh Hoạt'];
const definitions = [
  ['daily life and ordinary activities', 'noun', 'Sinh Hoạt'],
  ['participate in recurring activities', 'verb'],
  ['life, living', ''],
  ['a group gathering or regular meeting', 'noun'],
  ['生活 | 𣎃', ''],
  ['a longer source gloss with enough text to exercise wrapping in a compact card', ''],
  ['anUnbrokenExampleForTestingOverflowWithoutCreatingNewDictionaryEntries', ''],
  ['an additional source sense for scroll testing', ''],
  ['one more sense for the sticky heading', ''],
];
const dictionary = { 'sinh hoạt': [[headwords, definitions]], sinh: [[['sinh'], [['life', 'noun']]]] };
const payload = JSON.stringify(
  Object.entries(dictionary).map(([key, entries]) => ({
    key,
    headwords: entries[0][0],
    en: entries[0][1].map(([def, pos, headword]) => ({ def, pos, ...(headword ? { headword } : {}) })),
  }))
);
const revision = crypto.createHash('sha256').update(payload).digest('hex');
const metadata = JSON.stringify({ schemaVersion: 2, entryCount: 2, revision, payload: `vnedict.${revision}.json` });
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};
const host =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:18px/1.65 system-ui,sans-serif;margin:0;padding:36px 24px;color:#20323a;background:#edf2f4} article{padding:20px;background:white;max-width:560px;margin:auto;border-radius:12px}</style><article><p>VÍ DỤ KIỂM THỬ / SYNTHETIC</p><h2>Đọc tiếng Việt</h2><p>Chi phí <span id="fixture">sinh hoạt</span> thường thay đổi theo hoàn cảnh.</p><p>Đây chỉ là văn bản mẫu để kiểm tra giao diện.</p><button id="outside">Focus target</button><ul id="host-list"><li>Host content unchanged</li></ul></article>';
const storeBoot =
  GM_SHIM +
  `
window.GM_getValue=(key,fallback)=>key in window.__gm?window.__gm[key]:fallback;
window.GM_setValue=(key,value)=>{window.__gm[key]=value;};
window.GM_xmlhttpRequest=request=>{
  if(request.url.includes('/v1/zoopdog/lookup')){
    window.__lookups++;
    const context=new URL(request.url).searchParams.get('context');
    const terms=${JSON.stringify(dictionary)};
    const key=Object.keys(terms).find(k=>context===k||context?.startsWith(k+' '));
    request.onload({status:200,responseText:JSON.stringify(key?{key,wordCount:key.split(' ').length,results:terms[key]}:{})});
  } else request.onerror?.();
  return {abort(){}};
};`;

async function run() {
  const playwright = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : loadPlaywright();
  if (!playwright) throw Error('Set PLAYWRIGHT_MODULE or install the optional Playwright package.');
  const browser = await playwright.chromium.launch(
    process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] } : {}
  );
  const screenshots = process.env.ZOOPDOG_POPUP_SCREENSHOTS;
  if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
  const tick = (page) =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const values = (scope) => scope.locator('.zd-definition > ul > li').allTextContents();
  let sequences = 0;
  const shot = async (page, name) => {
    if (screenshots) await page.screenshot({ path: path.join(screenshots, name + '.png') });
  };
  const createContext = (width, mobile = false) =>
    browser.newContext({
      viewport: { width, height: 790 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'reduce',
    });
  async function checkStyle(scope, name, requireScroll = false) {
    const list = scope.locator('.zd-definition > ul').first();
    if (name === 'sense-mosaic') {
      const style = await list.evaluate((el) => {
        const css = getComputedStyle(el);
        const rows = Array.from(el.children).map((li) => li.getBoundingClientRect().toJSON());
        const script = el.querySelector('.zoopdog-cjk-def');
        return {
          display: css.display,
          tracks: css.gridTemplateColumns,
          rows,
          width: el.clientWidth,
          script: getComputedStyle(script).gridColumn,
        };
      });
      assert.equal(style.display, 'grid');
      assert.equal(style.script, '1 / -1');
      assert(style.tracks.trim().split(/\s+/).length >= 2, JSON.stringify(style));
      assert(
        style.rows[0].left < style.rows[1].left && Math.abs(style.rows[0].top - style.rows[1].top) < 1,
        'row-major grid'
      );
      assert(style.rows.every((r) => r.width <= style.width + 1));
    } else if (name === 'interlinear') {
      assert.equal(
        await list
          .locator('.zoopdog-headword')
          .first()
          .evaluate((el) => getComputedStyle(el).display),
        'block'
      );
      assert.equal(
        await list
          .locator('.zoopdog-pos')
          .first()
          .evaluate((el) => getComputedStyle(el).display),
        'table'
      );
      const tiers = await list
        .locator('li')
        .first()
        .evaluate((li) => {
          const alias = li.querySelector('.zoopdog-headword').getBoundingClientRect();
          const pos = li.querySelector('.zoopdog-pos').getBoundingClientRect();
          const range = document.createRange();
          range.selectNode(li.lastChild);
          return [alias.bottom, pos.top, pos.bottom, range.getBoundingClientRect().top];
        });
      assert(tiers[0] <= tiers[1] + 1 && tiers[2] <= tiers[3] + 1, JSON.stringify(tiers));
    } else {
      assert.equal(
        await scope
          .locator('.zd-definition > h1')
          .first()
          .evaluate((el) => getComputedStyle(el).position),
        'sticky'
      );
      if (requireScroll) {
        const result = await scope
          .locator('.zd-definition > h1')
          .first()
          .evaluate((el) => {
            const popup = el.closest('#zoopdog-userscript-popup');
            const scroller = popup || document.scrollingElement;
            const originalMaxHeight = popup?.style.maxHeight;
            // Force a short scroll root if this particular desktop position has space for the whole fixture.
            if (popup && popup.scrollHeight <= popup.clientHeight + 30) popup.style.maxHeight = '180px';
            scroller.scrollTop = 0;
            const rootTop = popup ? popup.getBoundingClientRect().top : 0;
            const initial = el.getBoundingClientRect().top - rootTop;
            scroller.scrollTop = 90;
            const offset = scroller.scrollTop;
            const sticky = el.getBoundingClientRect().top - rootTop;
            scroller.scrollTop = 0;
            if (popup) popup.style.maxHeight = originalMaxHeight;
            return { initial, offset, sticky };
          });
        assert(result.offset > 30, 'fixture scrolls: ' + JSON.stringify(result));
        assert(
          result.sticky >= -1 && result.sticky < 20,
          'heading stays on its scroll root: ' + JSON.stringify(result)
        );
      }
    }
  }
  try {
    for (const width of [390, 1280]) {
      // Real site UI in an opaque sandbox, with only its dictionary request substituted by a verified fixture.
      const context = await createContext(width);
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.endsWith('/vnedict.meta.json'))
          return route.fulfill({ contentType: 'application/json', body: metadata });
        if (url.pathname.endsWith(`/vnedict.${revision}.json`))
          return route.fulfill({ contentType: 'application/json', body: payload });
        const file = path.resolve(root, '.' + url.pathname);
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile())
          return route.fulfill({ status: 404 });
        return route.fulfill({
          path: file,
          ...(mime[path.extname(file)] ? { contentType: mime[path.extname(file)] } : {}),
        });
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(origin + '/popupdict.html');
      await page.locator('#dictionary-status[data-state^="ready-"]').waitFor();
      const menu = page.locator('#popup-style-menu');
      assert.equal(await menu.inputValue(), 'standard');
      await page.locator('#textfield').evaluate((el) => {
        el.innerHTML = '<span id="fixture">sinh hoạt</span> thường ngày';
      });
      await page.locator('#fixture').hover({ position: { x: 8, y: 8 } });
      const popup = page.locator('#zoopdog-popup');
      await popup.waitFor({ state: 'visible' });
      const frame = page.frameLocator('#zoopdog-popup');
      await frame.locator('.zd-definition').first().waitFor();
      await page.keyboard.press('Shift');
      await frame.locator('#zoopdog-popup-lock-icon').waitFor({ state: 'visible' });
      const before = await values(frame);
      assert(before.some((v) => v.includes('daily life')) && before.some((v) => v.includes('𣎃')));
      for (const name of variants) {
        await menu.selectOption(name);
        await frame.locator(`html[data-zd-popup-style="${name}"]`).waitFor();
        await tick(page);
        await checkStyle(frame, name, width === 1280);
        assert.deepEqual(await values(frame), before);
        assert(
          await popup.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1
            );
          }),
          'frame fits viewport'
        );
        const bounds = await frame.locator('html').evaluate((el) => ({
          width: window.innerWidth,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          body: document.body.scrollWidth,
          parts: Array.from(
            document.querySelectorAll(
              '#zoopdog-popup-body, .zd-definition, .zd-definition > ul, .zd-definition > ul > li, .zd-pronunciation'
            )
          )
            .map((e) => ({
              text: e.textContent.slice(0, 40),
              left: e.getBoundingClientRect().left,
              right: e.getBoundingClientRect().right,
              scroll: e.scrollWidth,
              client: e.clientWidth,
            }))
            .filter((e) => e.right > window.innerWidth || e.scroll > e.client + 1),
        }));
        assert(
          bounds.scrollWidth <= bounds.width + 1,
          name + ' frame no horizontal overflow ' + JSON.stringify(bounds)
        );
        await shot(page, `${width}-demo-${name}`);
        sequences++;
      }
      await menu.selectOption('standard');
      await frame.locator('html[data-zd-popup-style="standard"]').waitFor();
      assert.deepEqual(await values(frame), before);
      await menu.selectOption('sense-mosaic');
      await page.reload();
      assert.equal(await menu.inputValue(), 'sense-mosaic');
      assert.deepEqual(errors, []);
      await context.close();

      // Both actual built userscripts, using a page carrying no private text and no external requests.
      for (const variant of VARIANTS) {
        const mobile = width === 390;
        const userCtx = await createContext(width, mobile);
        await userCtx.route('**/*', (route) =>
          route.request().url() === origin + '/'
            ? route.fulfill({ contentType: 'text/html', body: host })
            : route.abort()
        );
        const userPage = await userCtx.newPage();
        const userErrors = [];
        userPage.on('pageerror', (error) => userErrors.push(error.message));
        await userPage.goto(origin + '/');
        await userPage.evaluate(() => {
          window.__gm = {};
          window.__lookups = 0;
        });
        await userPage.addScriptTag({
          content: storeBoot + buildUserscript(dictionary, 2, readRuntimeSources(variant.localMode), variant),
        });
        if (mobile) await userPage.locator('#fixture').tap({ position: { x: 8, y: 8 } });
        else await userPage.locator('#fixture').hover({ position: { x: 8, y: 8 } });
        const card = userPage.locator('#zoopdog-userscript-popup');
        await card.waitFor({ state: 'visible' });
        if (!mobile) await userPage.keyboard.press('Shift');
        await card.locator('.zd-definition').first().waitFor();
        const select = card.locator('.zd-popup-style-choice select');
        const settings = card.locator('summary', { hasText: 'Appearance' });
        const beforeValues = await values(card);
        assert(beforeValues.some((v) => v.includes('daily life')) && beforeValues.some((v) => v.includes('𣎃')));
        const lookupCount = await userPage.evaluate(() => window.__lookups);
        const actionCount = await card.locator('[data-zd-action]').count();
        for (const name of variants) {
          if (!(await select.isVisible())) await (mobile ? settings.tap() : settings.click());
          await select.waitFor({ state: 'visible', timeout: 5000 });
          await select.selectOption(name);
          if (await select.isVisible()) await (mobile ? settings.tap() : settings.click());
          await tick(userPage);
          await checkStyle(card, name, width === 1280);
          assert.deepEqual(await values(card), beforeValues);
          assert.equal(await card.locator('[data-zd-action]').count(), actionCount);
          assert.equal(
            await userPage.evaluate(() => window.__lookups),
            lookupCount,
            'switch does not call local lookup'
          );
          assert.equal(await userPage.evaluate(() => window.__gm['zd.popup-style']), name);
          assert(
            await card.evaluate((el) => {
              const r = el.getBoundingClientRect();
              const viewport = visualViewport;
              return (
                r.left >= viewport.offsetLeft - 1 &&
                r.right <= viewport.offsetLeft + viewport.width + 1 &&
                r.top >= viewport.offsetTop - 1 &&
                r.bottom <= viewport.offsetTop + viewport.height + 1 &&
                el.scrollWidth <= el.clientWidth + 1
              );
            }),
            'popup fits without horizontal overflow'
          );
          assert.equal(await userPage.locator('#host-list').evaluate((el) => getComputedStyle(el).display), 'block');
          await card.evaluate((el) => {
            el.scrollTop = 0;
          });
          await shot(userPage, `${width}-${variant.localMode ? 'local' : 'public'}-${name}`);
          sequences++;
        }
        if (!(await select.isVisible())) await (mobile ? settings.tap() : settings.click());
        await select.waitFor({ state: 'visible', timeout: 5000 });
        await select.selectOption('standard');
        assert.deepEqual(await values(card), beforeValues);
        await select.focus();
        await userPage.keyboard.press('Escape');
        await card.waitFor({ state: 'hidden' });
        assert.deepEqual(userErrors, []);
        await userCtx.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(
    `${sequences} browser style sequences across demo, Public, Local, 390px + 1280px passed (synthetic fixture).`
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
