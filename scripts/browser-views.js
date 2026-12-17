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
  check('Sandbox Deep Dive expands the same word and remembers it in the parent',
    await popup.getByText('first synthetic gloss').isVisible() && await menu.inputValue() === 'deep-dive');
  await popup.getByRole('button', {name: 'Peek'}).press('Escape');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('zoopdog-popup')).visibility === 'hidden');
  check('Sandbox Escape dismisses and returns focus to the parent View control',
    await menu.evaluate(el => document.activeElement === el));
}

module.exports = {checkPageViews, checkFrameView};
