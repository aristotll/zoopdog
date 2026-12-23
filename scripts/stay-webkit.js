#!/usr/bin/env node
'use strict';

// The userscripts in WebKit (Safari's engine) on an emulated iPhone, run the way Stay runs them: in its content
// world, with Stay's GM functions as scripts/lib/stay-model.js models them from Stay's source. `make stay-webkit`;
// not part of `make verify`. Needs Playwright with its WebKit build (`npx playwright install webkit`), which
// runs on macOS and Linux; without it the script prints "skipped" and exits 0, unless `--require` is given.
//
// What it shows that jsdom (test/stay-compat.test.js) cannot: WebKit's own DOM, layout, touch and pointer events
// on a phone-sized touch screen, and a page whose CSP refuses inline scripts. What it cannot show: Stay itself,
// iOS Safari's own limits (audio, memory, background tabs) and a real finger; docs/stay-safari.md lists those.
//
// The scripts are rendered in memory with tiny stub dictionaries, as scripts/browser-smoke.js does.

const http = require('node:http');
const path = require('node:path');
const { loadPlaywright } = require('./lib/playwright');
const { CONTENT_GM_FACTORY, stayWorld, wrapForStayContent } = require('./lib/stay-model');

const root = path.resolve(__dirname, '..');
const requireBrowser = process.argv.includes('--require');

function renderUserscripts() {
  process.env.ZOOPDOG_LOCAL_SITE_RULES = path.join(root, 'does-not-exist.json');
  const popup = require('./build-popupdict-userscript');
  const nom = require('./build-nom-userscript');
  const cjk = require('./build-cjk-ruby-userscript');
  const { minifyUserscript } = require('./lib/minify');
  const dictionary = { bạn: [[['bạn'], [['friend', '']]]], bè: [[['bè'], [['friends', '']]]] };
  const popupVariant = popup.VARIANTS.find((variant) => !variant.localMode);
  const nomVariant = nom.VARIANTS.find((variant) => variant.targetKey === 'nomUserscript');
  const cjkVariant = cjk.VARIANTS.find((variant) => !variant.localMode);
  // The release builds are what the phone installs, and they are minified: run those.
  return {
    popup: minifyUserscript(popup.buildUserscript(dictionary, 3, popup.readRuntimeSources(false), popupVariant)),
    nom: minifyUserscript(nom.buildUserscript({ 'xin chào': '𠸦 / 𠳒', bạn: '伴' }, {}, nomVariant)),
    cjk: minifyUserscript(cjk.buildUserscript(cjkVariant, {})),
  };
}

// Pages served from a local port; `csp` adds a policy that refuses inline scripts, as many sites send.
function servePages(pages) {
  const server = http.createServer((request, response) => {
    const page = pages[new URL(request.url, 'http://localhost').pathname];
    if (!page) {
      response.writeHead(404).end();
      return;
    }
    /** @type {Record<string, string>} */
    const headers = { 'Content-Type': 'text/html; charset=utf-8' };
    if (page.csp) headers['Content-Security-Policy'] = "script-src 'self'";
    response.writeHead(200, headers).end(page.html);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const PHONE_PAGE = (body) =>
  '<!doctype html><html><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-size:22px">' +
  body +
  '</body></html>';

async function main() {
  const playwright = loadPlaywright();
  if (!playwright) {
    console.log('skipped: playwright not installed (pass --require to fail instead)');
    return requireBrowser ? 1 : 0;
  }
  let browser;
  try {
    browser = await playwright.webkit.launch();
  } catch (error) {
    console.log(
      `skipped: WebKit did not start (${String(error.message).split('\n')[0]}); ` +
        'run `npx playwright install webkit` (pass --require to fail instead)'
    );
    return requireBrowser ? 1 : 0;
  }

  const scripts = renderUserscripts();
  const failures = [];
  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${!ok && detail ? ` (${detail})` : ''}`);
    if (!ok) failures.push(name);
  };
  for (const [name, source] of Object.entries(scripts)) {
    const { world, reasons } = stayWorld(source);
    check(`${name}: Stay would run it in its content world`, world === 'content', reasons.join('; '));
  }

  const server = await servePages({
    '/popup': { html: PHONE_PAGE('<p id="t" style="margin:40px 20px">bạn bè ơi, chào các bạn</p>') },
    '/nom': { html: PHONE_PAGE('<p id="a">Xin chào bạn</p><div id="host"></div>') },
    '/nom-csp': { html: PHONE_PAGE('<p id="a">Xin chào bạn</p>'), csp: true },
    '/cjk': { html: PHONE_PAGE('<p id="h">廣東話</p>') },
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const device = playwright.devices['iPhone 15'] || playwright.devices['iPhone 13'];

  // A page on the emulated iPhone with one script in Stay's content world. Playwright's evaluate is not subject to
  // the page's CSP, like Stay's tabs.executeScript, so a CSP page shows the content world working where an inline
  // <script> (Stay's page world) would be refused.
  const open = async (pathname, source, { setup = '' } = {}) => {
    const context = await browser.newContext({ ...device });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto(base + pathname, { waitUntil: 'load' });
    await page.evaluate(CONTENT_GM_FACTORY);
    if (setup) await page.evaluate(setup);
    await page.evaluate(wrapForStayContent(source));
    const stayErrors = async () => (await page.evaluate(() => window.__stayErrors || [])).concat(errors);
    return { page, context, stayErrors };
  };

  try {
    // 1. Popup: a tap on a word shows the definition (iOS has no hover; the tap is the trigger).
    {
      const { page, context, stayErrors } = await open('/popup', scripts.popup);
      await page.waitForTimeout(500);
      const box = await page.locator('#t').boundingBox();
      await page.touchscreen.tap(box.x + 12, box.y + box.height / 2);
      const shown = await page
        .waitForFunction(
          () => {
            const popup = document.getElementById('zoopdog-userscript-popup');
            if (!popup) return false;
            const rect = popup.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && /friend/.test(popup.textContent || '');
          },
          null,
          { timeout: 10000 }
        )
        .then(
          () => true,
          () => false
        );
      check('popup: a tap on "bạn" shows its definition on the iPhone screen', shown);
      const fits = await page.evaluate(() => {
        const popup = document.getElementById('zoopdog-userscript-popup');
        if (!popup) return true;
        const rect = popup.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth + 1;
      });
      check("popup: the popup fits the phone's width", fits);
      const errors = await stayErrors();
      check('popup: no errors', errors.length === 0, errors.join(' | '));
      await context.close();
    }

    // 2. Nom ruby annotates text, also text added later.
    {
      const { page, context, stayErrors } = await open('/nom', scripts.nom);
      const annotated = await page.waitForSelector('#a ruby.zoopdog-nom-ruby', { timeout: 10000 }).then(
        () => true,
        () => false
      );
      check('nom-ruby: annotates a paragraph', annotated);
      await page.evaluate(() => {
        const p = document.createElement('p');
        p.id = 'b';
        p.textContent = 'Xin chào các bạn';
        document.getElementById('host').appendChild(p);
      });
      const later = await page.waitForSelector('#b ruby.zoopdog-nom-ruby', { timeout: 10000 }).then(
        () => true,
        () => false
      );
      check('nom-ruby: annotates text added later', later);
      const errors = await stayErrors();
      check('nom-ruby: no errors', errors.length === 0, errors.join(' | '));
      await context.close();
    }

    // 3. The same on a page whose CSP refuses inline scripts: Stay's content world still runs it.
    {
      const { page, context, stayErrors } = await open('/nom-csp', scripts.nom);
      const annotated = await page.waitForSelector('#a ruby.zoopdog-nom-ruby', { timeout: 10000 }).then(
        () => true,
        () => false
      );
      check('nom-ruby: annotates on a page whose CSP refuses inline scripts', annotated);
      const errors = (await stayErrors()).filter((line) => !/Content Security Policy|Refused/i.test(line));
      check('nom-ruby (CSP page): no errors from the script', errors.length === 0, errors.join(' | '));
      await context.close();
    }

    // 4. CJK ruby: Jyutping on Han text, with the to-jyutping @require stubbed (Stay injects it beside the script).
    {
      const { page, context, stayErrors } = await open('/cjk', scripts.cjk, {
        setup:
          'window.ToJyutping = {getJyutpingList: function (text) { return Array.from(text).map(function (c) { return [c, "gwong2"]; }); }};' +
          'window.fetch = function () { return Promise.reject(new Error("offline")); };',
      });
      const annotated = await page.waitForSelector('#h ruby', { timeout: 10000 }).then(
        () => true,
        () => false
      );
      check('cjk-ruby: puts Jyutping on Han text', annotated);
      const errors = await stayErrors();
      check('cjk-ruby: no errors', errors.length === 0, errors.join(' | '));
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.log(`\n${failures.length} check(s) failed:\n  - ${failures.join('\n  - ')}`);
    return 1;
  }
  console.log('\nall Stay/WebKit checks passed');
  return 0;
}

module.exports = { main, renderUserscripts };

if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error);
      process.exitCode = 1;
    }
  );
}
