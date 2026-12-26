'use strict';

const fs = require('node:fs');
const path = require('node:path');

const layoutLooks = ['focus', 'reading-desk', 'compact', 'gallery', 'ledger'];
const websitePages = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];
const paper = 'rgb(247, 239, 227)';
const card = 'rgb(255, 251, 244)';
const rootLook = (page) => page.locator('html').getAttribute('data-app-look');
async function lookLabelContrast(menu) {
  return menu.evaluate((select) => {
    const label = select.closest('label');
    const style = getComputedStyle(label);
    const background = getComputedStyle(label.closest('nav')).backgroundColor;
    const luminance = (color) => {
      const channels = color
        .match(/[0-9]+/gu)
        .map((value) => Number(value) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const values = [luminance(style.color), luminance(background)].sort((a, b) => b - a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  });
}

async function checkWebsiteLooks({ browser, base, check }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    // The local-app styling tests do not depend on fonts, assets or services on other origins.
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.fulfill({ status: 204, body: '' })
    );
    const page = await context.newPage();
    await page.goto(base + '/index.html');
    const menu = page.getByRole('combobox', { name: 'Look' });
    check(
      'fresh site defaults to Classic',
      (await menu.inputValue()) === 'classic' && (await rootLook(page)) === 'classic'
    );
    const classicContrast = await lookLabelContrast(menu);
    // Exercise the real native select with keyboard, not only setter calls.
    // Type-ahead, not End: on macOS a closed native select ignores End/arrows (they open the popup there),
    // so End passed on Linux and failed every later check on a Mac (retest 2026-12-15).
    await menu.focus();
    await menu.press('R');
    check(
      'website Look is operable by keyboard',
      (await menu.inputValue()) === 'reading-room' &&
        (await menu.evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'))
    );
    check(
      'new Look label meets 4.5:1 contrast in both styles',
      classicContrast >= 4.5 && (await lookLabelContrast(menu)) >= 4.5
    );
    for (const name of websitePages) {
      await page.goto(base + '/' + name);
      const valid = await page.evaluate(
        ({ paper }) =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          getComputedStyle(document.body).backgroundColor === paper,
        { paper }
      );
      check(
        name + ' remembers Reading Room and fits a 390px viewport',
        valid && (await menu.inputValue()) === 'reading-room'
      );
    }
    const other = await context.newPage();
    await other.goto(base + '/index.html');
    await other.getByRole('combobox', { name: 'Look' }).selectOption('classic');
    const synced = await page
      .waitForFunction(() => document.documentElement.dataset.appLook === 'classic')
      .then(
        () => true,
        () => false
      );
    check('site tabs synchronize back to Classic', synced && (await menu.inputValue()) === 'classic');
    await other.evaluate(() => window.localStorage.setItem('app.look', 'unsupported'));
    await page.reload();
    check('unknown site look falls back to Classic', (await menu.inputValue()) === 'classic');
  } finally {
    await context.close();
  }
  const blocked = await browser.newContext();
  try {
    await blocked.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    });
    const page = await blocked.newPage();
    await page.goto(base + '/index.html');
    const menu = page.getByRole('combobox', { name: 'Look' });
    const fallback = (await menu.inputValue()) === 'classic';
    await menu.selectOption('reading-room');
    // A picked look may cross-fade in (View Transitions): the page's change lands a frame later.
    const switched = await page
      .waitForFunction(() => document.documentElement.dataset.appLook === 'reading-room', null, { timeout: 2000 })
      .then(
        () => true,
        () => false
      );
    check('blocked storage does not prevent a current-page switch', fallback && switched);
  } finally {
    await blocked.close();
  }
}

async function checkWebsiteLayouts({ browser, base, check }) {
  const evidence = process.env.ZOOPDOG_LOOK_SCREENSHOTS;
  if (evidence) fs.mkdirSync(evidence, { recursive: true });
  for (const width of [390, 1100]) {
    const context = await browser.newContext({
      viewport: { width, height: 840 },
      hasTouch: width === 390,
      reducedMotion: 'reduce',
    });
    try {
      await context.route('**/*', (route) =>
        new URL(route.request().url()).origin === base ? route.continue() : route.fulfill({ status: 204, body: '' })
      );
      const page = await context.newPage();
      const menu = page.getByRole('combobox', { name: 'Look' });
      for (const name of websitePages) {
        await page.goto(base + '/' + name);
        if (name === 'popupdict.html') {
          await page.waitForFunction(
            () =>
              /^Dictionary (ready|refreshed)/u.test(document.querySelector('#dictionary-status')?.textContent || '') &&
              Number(getComputedStyle(document.querySelector('#textfield')).opacity) > 0.99,
            null,
            // The page's own text is the signal; writing 188,774 rows took over a minute on a busy Mac (2026-12-23).
            { timeout: 180000 }
          );
        }
        const editor = page.locator('#input');
        if (await editor.count()) await editor.fill('Xin chào các bạn');
        await menu.selectOption('split');
        const rail = await page.locator('nav').evaluate((nav) => {
          const rect = nav.getBoundingClientRect();
          const main = document.querySelector('#main,#container,#legend').getBoundingClientRect();
          return { left: rect.left, right: rect.right, main: main.left, bottom: rect.bottom, top: main.top };
        });
        check(
          name + ' Split navigation leaves room for the content at ' + width,
          width > 700 ? rail.left === 0 && rail.right <= rail.main + 1 : rail.bottom <= rail.top + 1,
          JSON.stringify(rail)
        );
        const measures = {};
        for (const look of ['classic', ...layoutLooks]) {
          await menu.selectOption(look);
          const state = await page.evaluate(async () => {
            // Even reduced-motion transitions can start on the following frame. Wait until
            // the layout and palette have actually settled before checking geometry and contrast.
            await document.fonts.ready;
            await Promise.allSettled(
              document
                .getAnimations()
                .filter((animation) => animation instanceof CSSTransition)
                .map((animation) => animation.finished)
            );
            const query = (selector) => document.querySelector(selector);
            const widthOf = (selector) => query(selector)?.getBoundingClientRect().width || 0;
            return {
              noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
              placement: query('#main')
                ? getComputedStyle(query('#main')).display
                : query('.notation-guide')
                  ? getComputedStyle(document.body).display
                  : query('#textfield')
                    ? getComputedStyle(query('#container')).display
                    : 'none',
              canvas: Math.round(widthOf('#main,#container,#legend')),
              panel: getComputedStyle(query('#main,#container,#legend')).getPropertyValue('--zd-card-space').trim(),
              tapHeight: query('#toggle-row button')?.getBoundingClientRect().height ?? null,
              editorValue: query('#input')?.value ?? null,
            };
          });
          measures[look] = state;
          check(
            `${name} ${look} fits ${width}px with Look contrast and retained text`,
            state.noOverflow &&
              (await lookLabelContrast(menu)) >= 4.5 &&
              (await rootLook(page)) === look &&
              (!(await editor.count()) || state.editorValue === 'Xin chào các bạn') &&
              (width !== 390 || state.tapHeight === null || look === 'classic' || state.tapHeight >= 44)
          );
          if (evidence && look !== 'classic') {
            await page.screenshot({ path: path.join(evidence, `${name.replace('.html', '')}-${look}-${width}.png`) });
          }
        }
        const ledger = await page.evaluate(() => {
          const pair = document.querySelector(
            '#get-started .cta-card > span, #output-row .block.on > h1, #legend dl > dt, #container #textfield'
          );
          if (!pair) return null;
          if (pair.id === 'textfield') return { rule: getComputedStyle(pair).borderTopWidth !== '0px' };
          const one = pair.getBoundingClientRect();
          const two = pair.nextElementSibling.getBoundingClientRect();
          return {
            rule: getComputedStyle(pair.matches('dt') ? pair : pair.parentElement).borderTopWidth !== '0px',
            sideBySide: two.left >= one.right - 1 && two.bottom > one.top && two.top < one.bottom,
            stacked: two.top >= one.bottom - 1,
          };
        });
        check(
          `${name} Ledger uses ruled rows with responsive label placement at ${width}px`,
          !!ledger?.rule && (name === 'popupdict.html' || (width === 1100 ? ledger.sideBySide : ledger.stacked)),
          JSON.stringify(ledger)
        );
        if (name === 'index.html') {
          const readable = await page.locator('#get-started .cta-card.primary .cta-text').evaluate((el) => {
            const luminance = (color) => {
              const channels = color
                .match(/[0-9]+/gu)
                .slice(0, 3)
                .map((value) => Number(value) / 255)
                .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
              return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
            };
            let parent = el.parentElement;
            while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)')
              parent = parent.parentElement;
            const values = [
              luminance(getComputedStyle(el).color),
              luminance(getComputedStyle(parent).backgroundColor),
            ].sort((a, b) => b - a);
            return (values[0] + 0.05) / (values[1] + 0.05) >= 4.5;
          });
          check(`Ledger primary description meets contrast at ${width}px`, readable);
        }
        if (name === 'pronguide.html' && width === 390) {
          await page.getByRole('link', { name: 'Length', exact: true }).click();
          check(
            'Ledger guide links clear the wrapped sticky navigation on mobile',
            await page.evaluate(() => {
              const nav = document.querySelector('nav');
              const target = document.querySelector('#length + h2');
              return (
                location.hash === '#length' && target.getBoundingClientRect().top >= nav.getBoundingClientRect().bottom
              );
            })
          );
        }

        const size = page.getByRole('button', { name: 'Large Type' });
        const beforeFont = await page.locator('html').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        await size.press('Space');
        // The new size itself, not a number of frames: on a busy machine two frames were too few (retest 2026-12-26).
        // A size that never grows is reported by the check below, which says whether this wait ran out.
        let grewInTime = true;
        await page
          .waitForFunction((was) => parseFloat(getComputedStyle(document.documentElement).fontSize) > was, beforeFont, {
            timeout: 5000,
          })
          .catch(() => {
            grewInTime = false;
          });
        const sized = await page.evaluate(async () => {
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const { scrollWidth } = document.documentElement;
          const font = parseFloat(getComputedStyle(document.documentElement).fontSize);
          return {
            scrollWidth,
            width: innerWidth,
            font,
            big: document.documentElement.hasAttribute('data-large-type'),
          };
        });
        check(
          `${name} Large Type combines with Ledger without overflow at ${width}px`,
          (await size.getAttribute('aria-pressed')) === 'true' &&
            (await menu.inputValue()) === 'ledger' &&
            sized.big &&
            sized.scrollWidth <= sized.width &&
            sized.font > beforeFont,
          JSON.stringify({ ...sized, beforeFont, grewInTime, pressed: await size.getAttribute('aria-pressed') })
        );
        await page.reload();
        check(
          `${name} restores its typography independently at ${width}px`,
          (await size.getAttribute('aria-pressed')) === 'true' && (await menu.inputValue()) === 'ledger'
        );
        await size.click();
        const hasRail = !['index.html'].includes(name);
        check(
          `${name} changes density and lays its desktop rail out responsively at ${width}px`,
          measures.focus.panel !== measures.compact.panel &&
            measures.gallery.panel !== measures.compact.panel &&
            (!hasRail || (measures['reading-desk'].placement === 'grid') === (width === 1100)) &&
            (width !== 1100 || measures.focus.canvas < measures['reading-desk'].canvas),
          JSON.stringify({
            focus: measures.focus,
            desk: measures['reading-desk'],
            compact: measures.compact.panel,
            gallery: measures.gallery.panel,
          })
        );
      }

      await page.goto(base + '/pronunciation.html');
      await menu.selectOption('gallery');
      const input = page.locator('#input');
      await input.fill('Xin chào');
      const saigon = page.getByRole('button', { name: 'Sài Gòn' });
      const initial = await saigon.getAttribute('aria-pressed');
      await saigon.click();
      check(
        `Gallery preserves existing dialect button semantics at ${width}px`,
        initial === 'false' &&
          (await saigon.getAttribute('aria-pressed')) === 'true' &&
          (await input.inputValue()) === 'Xin chào' &&
          (await menu.inputValue()) === 'gallery'
      );
      await page.reload();
      check(`new layout persists across navigation and reload at ${width}px`, (await menu.inputValue()) === 'gallery');
      await menu.selectOption('focus');
      await input.fill('Xin chào');
      await saigon.click();
      await saigon.click();
      // Wait for the app’s existing off animation to finish before turning it back on.
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('#output-row .block[dialect="saigon"]')).display === 'none'
      );
      await saigon.click();
      const restored = await page
        .locator('#output-row .block[dialect="saigon"]')
        .evaluate(
          (block) =>
            Math.abs(block.getBoundingClientRect().width - block.parentElement.getBoundingClientRect().width) < 1
        );
      check(
        `Focus restores full-width dialect results when a dialect is turned back on at ${width}px`,
        restored && (await saigon.getAttribute('aria-pressed')) === 'true'
      );

      const dialect = page.locator('#output-row .block[dialect="saigon"]');
      await menu.selectOption('ledger');
      await saigon.evaluate((button) => {
        button.click();
        button.click();
      });
      // Cross the previous hide's timeout, not just the new show animation.
      await page.waitForTimeout(800);
      const ledgerVisible = (await dialect.isVisible()) && (await saigon.getAttribute('aria-pressed')) === 'true';
      await menu.selectOption('classic');
      check(
        `rapid off/on leaves dialect visible when Ledger is switched to Classic at ${width}px`,
        ledgerVisible && (await dialect.isVisible()) && (await saigon.getAttribute('aria-pressed')) === 'true'
      );
      await saigon.click();
      await dialect.waitFor({ state: 'hidden' });
      await menu.selectOption('ledger');
      check(
        `Ledger preserves disabled dialects and input across Look changes at ${width}px`,
        !(await dialect.isVisible()) &&
          (await saigon.getAttribute('aria-pressed')) === 'false' &&
          (await input.inputValue()) === 'Xin chào'
      );
    } finally {
      await context.close();
    }
  }
}

async function checkWebsiteFrameLook({ page, check }) {
  const frame = page.frameLocator('#zoopdog-popup');
  const html = frame.locator('html');
  const menu = page.getByRole('combobox', { name: 'Look' });
  const initial = await html.getAttribute('data-app-look', { timeout: 5000 });
  await menu.selectOption('classic');
  const innerFrame = page.frames().find((candidate) => candidate.url().endsWith('/zd-extension/frame.html'));
  if (innerFrame) {
    await innerFrame.waitForFunction(() => document.documentElement.dataset.appLook === 'classic', null, {
      timeout: 5000,
    });
  }
  await menu.selectOption('reading-room');
  if (innerFrame) {
    await innerFrame.waitForFunction(
      () =>
        document.documentElement.dataset.appLook === 'reading-room' &&
        getComputedStyle(document.body).backgroundColor === 'rgb(255, 251, 244)',
      null,
      { timeout: 5000 }
    );
  }
  for (const look of layoutLooks) {
    await menu.selectOption(look);
    if (innerFrame) {
      await innerFrame.waitForFunction((id) => document.documentElement.dataset.appLook === id, look, {
        timeout: 5000,
      });
    }
    check(
      `sandboxed popup follows the parent’s ${look} layout while open`,
      !!innerFrame &&
        (await html.getAttribute('data-app-look')) === look &&
        (await frame.locator('#zoopdog-popup-body h1').count()) > 0 &&
        (look !== 'ledger' ||
          (await frame
            .locator('#zoopdog-popup-body h1')
            .first()
            .evaluate((el) => getComputedStyle(el).borderBottomWidth === '1px')))
    );
  }
  await menu.selectOption('reading-room');
  if (innerFrame) {
    await innerFrame.waitForFunction(() => document.documentElement.dataset.appLook === 'reading-room', null, {
      timeout: 5000,
    });
  }
  const size = page.getByRole('button', { name: 'Large Type' });
  await size.click();
  const textSizeReceived =
    innerFrame &&
    (await innerFrame.waitForFunction(() => document.documentElement.hasAttribute('data-large-type'), null, {
      timeout: 5000,
    }));
  check(
    'sandboxed popup receives Large Type without changing its Look',
    !!textSizeReceived && (await html.getAttribute('data-app-look')) === 'reading-room'
  );
  await size.click();
  if (innerFrame) await innerFrame.waitForFunction(() => !document.documentElement.hasAttribute('data-large-type'));
  const style = page.getByRole('combobox', { name: 'Popup style' });
  const heading = frame.locator('.zd-definition h1').first();
  const title = await heading.textContent();
  for (const [id, selector, property, expected] of [
    ['pocket', '.zd-definition', 'borderInlineStartWidth', '3px'],
    ['flashcard', '.zd-definition h1', 'textAlign', 'center'],
    ['glossary', '.zd-definition ul', 'listStyleType', 'decimal'],
  ]) {
    await style.selectOption(id);
    if (innerFrame)
      await innerFrame.waitForFunction((value) => document.documentElement.dataset.zdPopupStyle === value, id);
    check(
      `sandboxed card applies ${id} without changing its palette or entry`,
      !!innerFrame &&
        (await heading.textContent()) === title &&
        (await html.getAttribute('data-app-look')) === 'reading-room' &&
        (await frame
          .locator(selector)
          .first()
          .evaluate((el, key) => getComputedStyle(el)[key], property)) === expected
    );
  }
  check(
    'website saves popup style without changing the page Look',
    (await page.evaluate(() => localStorage.getItem('zd.popup-style'))) === 'glossary' &&
      (await html.getAttribute('data-app-look')) === 'reading-room'
  );
  await style.selectOption('standard');
  check(
    'sandboxed website popup inherits and updates the look without un-sandboxing',
    initial === 'reading-room' &&
      !!innerFrame &&
      (await page.locator('#zoopdog-popup').getAttribute('sandbox')) === 'allow-scripts' &&
      (await html.getAttribute('data-app-look')) === 'reading-room'
  );
}

async function checkUserscriptLook({ page, newPageUrl, script, hover, check }) {
  await page.addInitScript(() => {
    window.GM_addStyle = (css) => {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    };
    // Simulate manager persistence, not host localStorage.
    window.GM_getValue = (key, fallback) => window.sessionStorage.getItem('gm:' + key) ?? fallback;
    window.GM_setValue = (key, value) => {
      window.sessionStorage.setItem('gm:' + key, value);
    };
  });
  const load = async () => {
    await page.goto(newPageUrl);
    await page.addScriptTag({ content: script });
    await hover(page, '#fixture-vn');
    await page
      .locator('#zoopdog-userscript-popup')
      .filter({ hasText: /friend/ })
      .waitFor();
  };
  const popup = page.locator('#zoopdog-userscript-popup');
  // Open by keyboard so the pointer stays over the originally hovered word. This matters
  // when the existing corner check deliberately moves the floating card later.
  const openAppearance = () => popup.locator('summary').filter({ hasText: 'Appearance' }).press('Enter');
  await load();
  await openAppearance();
  const menu = popup.getByRole('combobox', { name: 'Look' });
  const fallback = (await menu.inputValue()) === 'classic';
  const hostBefore = await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
  const view = popup.getByRole('combobox', { name: 'View', exact: true });
  await view.selectOption('peek');
  check(
    'public popup Peek preserves first gloss and does not restyle the host',
    (await popup.getByText('friend', { exact: true }).isVisible()) &&
      !(await popup.getByText('second synthetic gloss').isVisible()) &&
      (await page.locator('html').getAttribute('data-zd-view')) === null
  );
  await view.selectOption('deep-dive');
  check(
    'public popup Deep Dive shows additional real glosses',
    await popup.getByText('second synthetic gloss').isVisible()
  );
  const style = popup.getByRole('combobox', { name: 'Popup style' });
  const heading = popup.locator('.zd-definition h1').first();
  const title = await heading.textContent();
  for (const [id, selector, property, expected] of [
    ['pocket', '.zd-definition', 'borderInlineStartWidth', '3px'],
    ['flashcard', '.zd-definition h1', 'textAlign', 'center'],
    ['glossary', '.zd-definition ul', 'listStyleType', 'decimal'],
  ]) {
    await style.selectOption(id);
    check(
      `userscript popup applies ${id} without changing its View or entry`,
      (await popup.getAttribute('data-zd-popup-style')) === id &&
        (await popup.getAttribute('data-zd-view')) === 'deep-dive' &&
        (await heading.textContent()) === title &&
        (await popup
          .locator(selector)
          .first()
          .evaluate((el, key) => getComputedStyle(el)[key], property)) === expected &&
        (await page.locator('html').getAttribute('data-zd-popup-style')) === null
    );
    const evidence = process.env.ZOOPDOG_LOOK_SCREENSHOTS;
    if (evidence) await popup.screenshot({ path: path.join(evidence, `userscript-style-${id}.png`) });
  }
  await style.selectOption('script-meaning');
  check(
    'public Script & Meaning separates the actual script row only inside the popup',
    (await popup.locator('li.zoopdog-cjk-def').getAttribute('lang')) === 'vi-Hani' &&
      (await popup
        .locator('.zd-definition > ul')
        .first()
        .evaluate((el) => getComputedStyle(el).display)) === 'grid' &&
      (await page.locator('html').getAttribute('data-zd-popup-style')) === null
  );
  await style.selectOption('glossary');
  check(
    'userscript writes popup style to the manager only',
    await page.evaluate(
      () =>
        sessionStorage.getItem('gm:zd.popup-style') === 'glossary' && localStorage.getItem('zd.popup-style') === null
    )
  );
  await view.selectOption('classic');
  await menu.selectOption('reading-room');
  check(
    'userscript changes only its popup and not the host document',
    fallback &&
      (await popup.evaluate((el, color) => getComputedStyle(el).backgroundColor === color, card)) &&
      (await rootLook(page)) === null &&
      (await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor)) === hostBefore &&
      (await page.evaluate(() => window.localStorage.getItem('app.look') === null))
  );
  for (const look of layoutLooks) {
    await menu.selectOption(look);
    const fits = await popup.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
    });
    check(
      `userscript ${look} keeps its own visible card in bounds and leaves the host unchanged`,
      fits &&
        (await popup.getAttribute('data-app-look')) === look &&
        (await rootLook(page)) === null &&
        (look !== 'ledger' ||
          (await popup
            .locator('h1')
            .first()
            .evaluate((el) => getComputedStyle(el).borderBottomWidth === '1px'))) &&
        (await page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor)) === hostBefore
    );
    const evidence = process.env.ZOOPDOG_LOOK_SCREENSHOTS;
    if (evidence) await popup.screenshot({ path: path.join(evidence, `userscript-${look}.png`) });
  }
  const size = popup.getByRole('button', { name: 'Large Type' });
  const before = await popup
    .locator('#zoopdog-userscript-popup-body h1')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await size.click();
  const after = await popup
    .locator('#zoopdog-userscript-popup-body h1')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check(
    'userscript Large Type enlarges only the popup, persists through manager storage, and retains its look',
    after > before &&
      (await size.getAttribute('aria-pressed')) === 'true' &&
      (await popup.getAttribute('data-app-look')) === 'ledger' &&
      (await page.locator('html').getAttribute('data-large-type')) === null &&
      (await page.evaluate(
        () => sessionStorage.getItem('gm:app.text-size') === 'large' && localStorage.getItem('app.text-size') === null
      ))
  );
  await load();
  await openAppearance();
  check('userscript restores its independent popup style after navigation', (await style.inputValue()) === 'glossary');
  check(
    'userscript restores Large Type and its Look from manager storage on navigation',
    (await size.getAttribute('aria-pressed')) === 'true' && (await menu.inputValue()) === 'ledger'
  );
  await size.press('Space');
  await load();
  await openAppearance();
  check(
    'userscript can reset typography without resetting its Look',
    (await size.getAttribute('aria-pressed')) === 'false' && (await menu.inputValue()) === 'ledger'
  );
  await menu.selectOption('compact');
  await popup.evaluate((el) => {
    const box = el.getBoundingClientRect();
    el.style.left = innerWidth - box.width - 1 + 'px';
    el.style.top = innerHeight - box.height - 5 + 'px';
  });
  await menu.selectOption('gallery');
  check(
    'switching a visible compact popup near the viewport corner keeps the larger Gallery card in bounds',
    await popup.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
    })
  );
  await load();
  await openAppearance();
  check(
    'userscript Look is restored from manager storage after a page load',
    (await menu.inputValue()) === 'gallery' && (await popup.getAttribute('data-app-look')) === 'gallery'
  );
}

module.exports = { checkWebsiteLooks, checkWebsiteLayouts, checkWebsiteFrameLook, checkUserscriptLook };
