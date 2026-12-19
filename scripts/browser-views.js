'use strict';

const fs = require('node:fs');
const path = require('node:path');

async function checkPageViews({browser, base, check}) {
  const folder = process.env.ZOOPDOG_VIEW_SCREENSHOTS;
  if (folder) fs.mkdirSync(folder, {recursive: true});
  for (const width of [390, 1100]) {
    const context = await browser.newContext({viewport: {width, height: 840}, hasTouch: width === 390, reducedMotion: 'reduce'});
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === base
        ? route.continue() : route.fulfill({status: 204, body: ''}));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const select = page.getByRole('combobox', {name: 'View', exact: true});
      const checkViewport = async (name, id) => {
        const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        check(name + ' fits at ' + width + 'px', noOverflow);
        if (folder) await page.screenshot({path: path.join(folder, name.replaceAll(' ', '-') + '-' + id + '-' + width + '.png')});
      };
      for (const name of ['index', 'popupdict', 'pronunciation', 'homophones', 'pronguide']) {
        await page.goto(base + '/' + name + '.html');
        const heights = await page.locator('nav :is(.zd-site-look select, .zd-view-choice select, .zd-large-type)')
          .evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
        check(name + ' preference controls align at ' + width + 'px', heights.length === 3
          && Math.max(...heights) - Math.min(...heights) <= 1 && Math.min(...heights) >= (width === 390 ? 44 : 32),
        JSON.stringify(heights));
      }
      await page.goto(base + '/index.html');
      check('View defaults to Classic at ' + width + 'px', await select.inputValue() === 'classic');
      await select.selectOption('launchpad');
      check('Launchpad provides four real navigation targets at ' + width + 'px', await page.locator('.zd-launchpad-links a').count() === 4);
      await checkViewport('Home', 'Launchpad');
      const requests = [];
      page.on('request', request => requests.push(request.url()));
      await page.getByRole('textbox', {name: 'Try Vietnamese text'}).fill('Xin chào 12 bạn');
      await page.getByRole('button', {name: 'See pronunciation'}).click();
      await page.getByRole('combobox', {name: 'View', exact: true}).waitFor();
      check('Launchpad opens the typed sample without retaining it in the active URL at ' + width + 'px',
        await page.locator('#input').inputValue() === 'Xin chào 12 bạn' && !page.url().includes('sample=')
        && requests.every(url => !url.includes('sample=')));
      await page.getByRole('button', {name: 'Quảng Nam'}).click();
      await select.selectOption('dialect-compare');
      await page.locator('.zd-compare tbody tr').first().waitFor();
      check('Dialect Compare aligns two active dialects across four source segments at ' + width + 'px',
        await page.locator('.zd-compare tbody tr').count() === 4
        && await page.locator('.zd-compare th[scope="col"]').count() === 3
        && await page.locator('.zd-compare tbody th').nth(2).textContent() === '12');
      const narrow = page.getByRole('combobox', {name: 'Dialect on a narrow screen'});
      if (width < 650) {
        await narrow.selectOption('quangnam');
        check('Narrow comparison switches column without disabling dialects',
          await page.locator('.zd-compare tbody tr').first().locator('td:visible').count() === 1
          && await page.locator('.zd-compare tbody tr').first().locator('td:visible').getAttribute('data-zd-dialect') === 'quangnam'
          && await page.getByRole('button', {name: 'Hà Nội'}).getAttribute('aria-pressed') === 'true');
      } else {
        check('Wide comparison keeps both dialects visible',
          await page.locator('.zd-compare tbody tr').first().locator('td:visible').count() === 2);
      }
      await page.getByRole('combobox', {name: 'Look', exact: true}).selectOption('ledger');
      await page.getByRole('button', {name: 'Large Type'}).click();
      await checkViewport('Pronunciation', 'Dialect-Compare');
      await select.selectOption('classic');
      check('Classic restores the original pronunciation with input and dialects unchanged at ' + width + 'px',
        await page.locator('#input').inputValue() === 'Xin chào 12 bạn'
        && await page.getByRole('button', {name: 'Quảng Nam'}).getAttribute('aria-pressed') === 'true'
        && await page.locator('#output-row').isVisible());
      await page.getByRole('button', {name: 'Large Type'}).click();
      await page.goto(base + '/homophones.html');
      await page.locator('#input').fill('giảm giá');
      await select.selectOption('sound-map');
      const map = page.getByRole('combobox', {name: 'Explore one dialect sound'});
      await map.selectOption('saigon');
      await page.locator('.block[dialect="saigon"] .ipa').waitFor();
      check('Sound Map isolates one existing dialect result at ' + width + 'px',
        await page.locator('.block.on:visible').count() === 1 &&
        await page.locator('.block.on:visible').getAttribute('dialect') === 'saigon');
      await checkViewport('Homophones', 'Sound-Map');
      await select.selectOption('word-list');
      await page.getByRole('searchbox', {name: 'Filter shown homophones'}).fill('a term not present');
      check('Word List filter never changes the source or engine total at ' + width + 'px',
        await page.locator('#input').inputValue() === 'giảm giá'
        && await page.locator('.block.on .total:visible').count() === 2
        && await page.locator('.block.on p.homophone:visible').count() === 0);
      // Re-entering the query schedules a debounced rebuild. Read the lists only once it finishes.
      await page.evaluate(() => {
        window.pairResultsReady = new Promise(resolve =>
          document.addEventListener('zd:homophones-rendered', () => resolve(true), {once: true}));
      });
      await page.locator('#input').fill('giảm giá');
      await page.evaluate(() => window.pairResultsReady);
      const shownTotals = await page.locator('.block.on .total').allTextContents();
      const requestsBeforePair = requests.length;
      await select.selectOption('contrast-pairs');
      const dialectChoice = page.getByRole('combobox', {name: 'Comparison dialect'});
      const matchChoice = page.getByRole('combobox', {name: 'Existing homophone'});
      await dialectChoice.selectOption('saigon');
      await matchChoice.locator('option').nth(1).waitFor({state: 'attached'});
      await matchChoice.focus();
      // Both candidates start with g. Type-ahead cycles them even on macOS where ArrowDown
      // opens the native menu without selecting the next option.
      const previous = await matchChoice.inputValue();
      await matchChoice.press('g');
      const chosen = await matchChoice.inputValue();
      const sourceMatches = await page.locator('.block.on[dialect="saigon"] p.homophone').allTextContents();
      check('Contrast Pairs compares a keyboard-selected shown word without re-querying at ' + width + 'px',
        sourceMatches.includes(chosen) && chosen !== previous && chosen !== 'giảm giá'
        && await page.locator('.zd-contrast-pair dd').nth(0).textContent() === 'giảm giá'
        && await page.locator('.zd-contrast-pair dd').nth(1).textContent() === chosen
        && JSON.stringify(shownTotals) === JSON.stringify(await page.locator('.block.on .total').allTextContents())
        && requests.length === requestsBeforePair,
        JSON.stringify({previous, chosen, sourceMatches, extraRequests: requests.slice(requestsBeforePair)}));
      await select.selectOption('classic');
      await select.selectOption('contrast-pairs');
      check('Contrast Pairs restores its in-page selection and keeps existing results at ' + width + 'px',
        await matchChoice.inputValue() === chosen && await page.locator('#output-row').isVisible());
      await checkViewport('Homophone pair', 'Contrast-Pairs');
      // Fire the real input event and inspect immediately, before the renderer's debounce.
      check('Contrast Pairs never pairs a newly typed query with stale matches at ' + width + 'px',
        await page.locator('#input').evaluate(node => {
          node.value = 'new sample';
          node.dispatchEvent(new Event('input', {bubbles: true}));
          return document.querySelector('.zd-contrast-panel [role=status]')?.textContent === 'Waiting for the current results…'
            && document.querySelector('.zd-contrast-pair dd:last-child') !== null
            && document.querySelector('.zd-contrast-pair > div:last-child dd')?.textContent === '—';
        }));
      await page.goto(base + '/popupdict.html');
      await page.waitForFunction(() => typeof window.popup?.populate === 'function');
      await select.selectOption('deep-dive');
      // This test supplies synthetic results directly; don't depend on the independent
      // dictionary download/Pace gate that normally reveals the instructions.
      await page.locator('#popup-style-menu').selectOption('script-meaning', {force: true});
      await page.evaluate(async () => {
        await window.popup.populate([{key: 'bạn', headwords: ['bạn'], en: [
          {def: 'first synthetic gloss', pos: 'noun'}, {def: 'second synthetic gloss', pos: ''},
          {def: '伴', pos: ''}
        ]}]);
        await window.popup.show(new DOMRect(90, 110, 20, 20));
      });
      const frame = page.frameLocator('#zoopdog-popup');
      await frame.getByText('伴', {exact: true}).waitFor();
      // The frame sends the mixed-content width after rendering the glosses. Its
      // media query must see the resize before we measure the two columns.
      const popupFrame = await (await page.locator('#zoopdog-popup').elementHandle()).contentFrame();
      await popupFrame.waitForFunction(wide =>
        window.innerWidth > 0 && matchMedia('(min-width: 360px)').matches === wide, width > 390);
      const cjk = frame.locator('li.zoopdog-cjk-def');
      const gloss = frame.getByText('second synthetic gloss', {exact: true});
      check('Script & Meaning keeps all actual senses, stacking only when narrow at ' + width + 'px',
        await gloss.isVisible() && await cjk.evaluate((el, wide) => {
          const first = el.parentElement.querySelector('li:not(.zoopdog-cjk-def)');
          const script = el.getBoundingClientRect();
          const text = first.getBoundingClientRect();
          return wide ? getComputedStyle(el.parentElement).display === 'grid'
            && script.right < text.left && Math.abs(script.top - text.top) < 5
            : getComputedStyle(el.parentElement).display === 'block' && script.top > text.top;
        }, width > 390));
      if (folder) await page.locator('#zoopdog-popup').screenshot({path: path.join(folder, 'Script-Meaning-' + width + '.png')});
      await frame.getByRole('button', {name: 'Peek'}).click();
      await frame.getByRole('button', {name: 'Deep Dive'}).waitFor();
      check('Script & Meaning preserves Peek rather than expanding hidden senses at ' + width + 'px',
        !await cjk.isVisible() && !await gloss.isVisible());
      await page.goto(base + '/pronguide.html#vowels');
      await select.selectOption('explore');
      const guide = page.getByRole('combobox', {name: 'Explore a symbol group'});
      check('Explore honors the existing direct Vowels link at ' + width + 'px',
        await guide.inputValue() === 'vowels' && await page.locator('#legend h2:visible').count() === 1);
      await guide.selectOption('consonants');
      check('Explore keeps original sound examples in the chosen group at ' + width + 'px',
        await page.locator('#legend dt:visible [audio]').count() > 0);
      await checkViewport('Notation', 'Explore');
      await page.reload();
      check('Explore persists on reload at ' + width + 'px', await select.inputValue() === 'explore');
      await select.selectOption('reference');
      check('Reference shows all original section headings at ' + width + 'px', await page.locator('#legend h2:visible').count() === 4);
      await checkViewport('Notation', 'Reference');
      await page.goto(base + '/index.html');
      check('Each page keeps its own view preference at ' + width + 'px', await select.inputValue() === 'launchpad');
      check('View entrypoints raised no page errors at ' + width + 'px', errors.length === 0, errors.join(' / '));
    } finally {
      await context.close();
    }
  }
}

async function checkFrameView({page, check}) {
  const menu = page.getByRole('combobox', {name: 'View', exact: true});
  await menu.selectOption('peek');
  // Use the actual website's frame constructor/bound channel, and isolate presentation from
  // which senses the pinned dictionary currently happens to return for the hovered word.
  await page.evaluate(async () => {
    await window.popup.populate([{key: 'bạn', headwords: ['bạn'], en: [
      {def: 'first synthetic gloss', pos: 'noun'}, {def: 'second synthetic gloss', pos: ''}
    ]}]);
    await window.popup.show(new DOMRect(90, 110, 20, 20));
  });
  const popup = page.frameLocator('#zoopdog-popup');
  await popup.getByRole('button', {name: 'Deep Dive'}).waitFor();
  await popup.getByText('first synthetic gloss').waitFor();
  check('Sandbox Peek keeps pronunciation and one actual gloss', await popup.locator('.zd-pronunciation .zoopdog-word').count() > 0
    && !await popup.getByText('second synthetic gloss').isVisible());
  await popup.getByRole('button', {name: 'Deep Dive'}).click();
  await popup.getByText('second synthetic gloss').waitFor();
  // The child paints immediately. The parent receives the postMessage on a later turn.
  await page.waitForFunction(() => document.documentElement.dataset.zdView === 'deep-dive');
  check('Sandbox Deep Dive expands the same word and remembers it in the parent',
    await popup.getByText('first synthetic gloss').isVisible() && await menu.inputValue() === 'deep-dive');
  await popup.getByRole('button', {name: 'Peek'}).press('Escape');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('zoopdog-popup')).visibility === 'hidden');
  check('Sandbox Escape dismisses and returns focus to the parent View control',
    await menu.evaluate(el => document.activeElement === el));
}

module.exports = {checkPageViews, checkFrameView};
