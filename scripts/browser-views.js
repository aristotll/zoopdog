'use strict';

const fs = require('node:fs');
const path = require('node:path');

async function checkPageViews({ browser, base, check }) {
  await checkStudyLayouts({ browser, base, check });
  for (const width of [390, 1100]) {
    const context = await browser.newContext({ viewport: { width, height: 840 }, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(base + '/workspace.html');
      await page.locator('.zd-ws-text').fill('Xin chào bạn');
      await page.locator('[data-tile-id="reading-1"] .pron').waitFor();
      await page.getByRole('button', { name: 'Homophones', exact: true }).click();
      check(
        'Workspace switches to homophones at ' + width,
        (await page.locator('[data-zd-ws-preset="homophones"]').getAttribute('aria-pressed')) === 'true'
      );
      await page.reload();
      check(
        'Workspace restores its selected layout at ' + width,
        (await page.locator('[data-zd-ws-preset="homophones"]').getAttribute('aria-pressed')) === 'true'
      );
      await page.locator('[data-zd-ws-preset="reading"]').click();
      // The state is the completion signal. The limit only ends a run that hangs: writing 188,774 rows and their
      // index took 52 s on a busy Mac (measured 2026-12-23), and a few seconds on the Linux runner.
      await page.locator('.zd-ws-dict-status[data-state^="ready-"]').waitFor({ timeout: 180000 });
      const workspaceCache = await page.evaluate(
        async () => (await indexedDB.databases()).find((db) => db.name === 'zoopdog-website-dictionary')?.version
      );
      await page.goto(base + '/popupdict.html');
      await page.locator('#dictionary-status').waitFor();
      const classicCache = await page.evaluate(
        async () => (await indexedDB.databases()).find((db) => db.name === 'zoopdog-website-dictionary')?.version
      );
      check(
        'Workspace and Classic share the grouped dictionary cache at ' + width,
        workspaceCache > 0 && classicCache === workspaceCache
      );
      check('Workspace has no runtime errors at ' + width, errors.length === 0, JSON.stringify(errors));
    } finally {
      await context.close();
    }
  }

  const folder = process.env.ZOOPDOG_VIEW_SCREENSHOTS;
  if (folder) fs.mkdirSync(folder, { recursive: true });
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
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const select = page.getByRole('combobox', { name: 'View', exact: true });
      const checkViewport = async (name, id) => {
        const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
        check(name + ' fits at ' + width + 'px', noOverflow);
        if (folder)
          await page.screenshot({
            path: path.join(folder, name.replaceAll(' ', '-') + '-' + id + '-' + width + '.png'),
          });
      };
      for (const name of ['index', 'popupdict', 'pronunciation', 'homophones', 'pronguide']) {
        await page.goto(base + '/' + name + '.html');
        const heights = await page
          .locator('nav :is(.zd-site-look select, .zd-view-choice select, .zd-large-type)')
          .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
        check(
          name + ' preference controls align at ' + width + 'px',
          heights.length === 3 &&
            Math.max(...heights) - Math.min(...heights) <= 1 &&
            Math.min(...heights) >= (width === 390 ? 44 : 32),
          JSON.stringify(heights)
        );
      }
      await page.goto(base + '/index.html');
      check('View defaults to Classic at ' + width + 'px', (await select.inputValue()) === 'classic');
      await select.selectOption('launchpad');
      check(
        'Launchpad provides four real navigation targets at ' + width + 'px',
        (await page.locator('.zd-launchpad-links a').count()) === 4
      );
      await checkViewport('Home', 'Launchpad');
      const requests = [];
      page.on('request', (request) => requests.push(request.url()));
      await page.getByRole('textbox', { name: 'Try Vietnamese text' }).fill('Xin chào 12 bạn');
      await page.getByRole('button', { name: 'See pronunciation' }).click();
      await page.getByRole('combobox', { name: 'View', exact: true }).waitFor();
      check(
        'Launchpad opens the typed sample without retaining it in the active URL at ' + width + 'px',
        (await page.locator('#input').inputValue()) === 'Xin chào 12 bạn' &&
          !page.url().includes('sample=') &&
          requests.every((url) => !url.includes('sample='))
      );
      await page.getByRole('button', { name: 'Quảng Nam' }).click();
      await select.selectOption('dialect-compare');
      await page.locator('.zd-compare tbody tr').first().waitFor();
      check(
        'Dialect Compare aligns two active dialects across four source segments at ' + width + 'px',
        (await page.locator('.zd-compare tbody tr').count()) === 4 &&
          (await page.locator('.zd-compare th[scope="col"]').count()) === 3 &&
          (await page.locator('.zd-compare tbody th').nth(2).textContent()) === '12'
      );
      const narrow = page.getByRole('combobox', { name: 'Dialect on a narrow screen' });
      if (width < 650) {
        await narrow.selectOption('quangnam');
        check(
          'Narrow comparison switches column without disabling dialects',
          (await page.locator('.zd-compare tbody tr').first().locator('td:visible').count()) === 1 &&
            (await page
              .locator('.zd-compare tbody tr')
              .first()
              .locator('td:visible')
              .getAttribute('data-zd-dialect')) === 'quangnam' &&
            (await page.getByRole('button', { name: 'Hà Nội' }).getAttribute('aria-pressed')) === 'true'
        );
      } else {
        check(
          'Wide comparison keeps both dialects visible',
          (await page.locator('.zd-compare tbody tr').first().locator('td:visible').count()) === 2
        );
      }
      await page.getByRole('combobox', { name: 'Look', exact: true }).selectOption('ledger');
      await page.getByRole('button', { name: 'Large Type' }).click();
      await checkViewport('Pronunciation', 'Dialect-Compare');
      await select.selectOption('classic');
      check(
        'Classic restores the original pronunciation with input and dialects unchanged at ' + width + 'px',
        (await page.locator('#input').inputValue()) === 'Xin chào 12 bạn' &&
          (await page.getByRole('button', { name: 'Quảng Nam' }).getAttribute('aria-pressed')) === 'true' &&
          (await page.locator('#output-row').isVisible())
      );
      await page.getByRole('button', { name: 'Large Type' }).click();
      await page.goto(base + '/homophones.html');
      await page.locator('#input').fill('giảm giá');
      await select.selectOption('sound-map');
      const map = page.getByRole('combobox', { name: 'Explore one dialect sound' });
      await map.selectOption('saigon');
      await page.locator('.block[dialect="saigon"] .ipa').waitFor();
      check(
        'Sound Map isolates one existing dialect result at ' + width + 'px',
        (await page.locator('.block.on:visible').count()) === 1 &&
          (await page.locator('.block.on:visible').getAttribute('dialect')) === 'saigon'
      );
      await checkViewport('Homophones', 'Sound-Map');
      await select.selectOption('word-list');
      await page.getByRole('searchbox', { name: 'Filter shown homophones' }).fill('a term not present');
      check(
        'Word List filter never changes the source or engine total at ' + width + 'px',
        (await page.locator('#input').inputValue()) === 'giảm giá' &&
          (await page.locator('.block.on .total:visible').count()) === 2 &&
          (await page.locator('.block.on p.homophone:visible').count()) === 0
      );
      // Re-entering the query schedules a debounced rebuild. Read the lists only once it finishes.
      await page.evaluate(() => {
        window.pairResultsReady = new Promise((resolve) =>
          document.addEventListener('zd:homophones-rendered', () => resolve(true), { once: true })
        );
      });
      await page.locator('#input').fill('giảm giá');
      await page.evaluate(() => window.pairResultsReady);
      const shownTotals = await page.locator('.block.on .total').allTextContents();
      const requestsBeforePair = requests.length;
      await select.selectOption('contrast-pairs');
      const dialectChoice = page.getByRole('combobox', { name: 'Comparison dialect' });
      const matchChoice = page.getByRole('combobox', { name: 'Existing homophone' });
      await dialectChoice.selectOption('saigon');
      await matchChoice.locator('option').nth(1).waitFor({ state: 'attached' });
      await matchChoice.focus();
      // Both candidates start with g. Type-ahead cycles them even on macOS where ArrowDown
      // opens the native menu without selecting the next option.
      const previous = await matchChoice.inputValue();
      await matchChoice.press('g');
      const chosen = await matchChoice.inputValue();
      const sourceMatches = await page.locator('.block.on[dialect="saigon"] p.homophone').allTextContents();
      check(
        'Contrast Pairs compares a keyboard-selected shown word without re-querying at ' + width + 'px',
        sourceMatches.includes(chosen) &&
          chosen !== previous &&
          chosen !== 'giảm giá' &&
          (await page.locator('.zd-contrast-pair dd').nth(0).textContent()) === 'giảm giá' &&
          (await page.locator('.zd-contrast-pair dd').nth(1).textContent()) === chosen &&
          JSON.stringify(shownTotals) === JSON.stringify(await page.locator('.block.on .total').allTextContents()) &&
          requests.length === requestsBeforePair,
        JSON.stringify({ previous, chosen, sourceMatches, extraRequests: requests.slice(requestsBeforePair) })
      );
      await select.selectOption('classic');
      await select.selectOption('contrast-pairs');
      check(
        'Contrast Pairs restores its in-page selection and keeps existing results at ' + width + 'px',
        (await matchChoice.inputValue()) === chosen && (await page.locator('#output-row').isVisible())
      );
      await checkViewport('Homophone pair', 'Contrast-Pairs');
      // Fire the real input event and inspect immediately, before the renderer's debounce.
      check(
        'Contrast Pairs never pairs a newly typed query with stale matches at ' + width + 'px',
        await page.locator('#input').evaluate((node) => {
          node.value = 'new sample';
          node.dispatchEvent(new Event('input', { bubbles: true }));
          return (
            document.querySelector('.zd-contrast-panel [role=status]')?.textContent ===
              'Waiting for the current results…' &&
            document.querySelector('.zd-contrast-pair dd:last-child') !== null &&
            document.querySelector('.zd-contrast-pair > div:last-child dd')?.textContent === '—'
          );
        })
      );
      await page.goto(base + '/popupdict.html');
      await page.waitForFunction(() => typeof window.popup?.populate === 'function');
      await select.selectOption('deep-dive');
      // This test supplies synthetic results directly; don't depend on the independent
      // dictionary download/Pace gate that normally reveals the instructions.
      await page.locator('#popup-style-menu').selectOption('script-meaning', { force: true });
      await page.evaluate(async () => {
        await window.popup.populate([
          {
            key: 'bạn',
            headwords: ['bạn'],
            en: [
              { def: 'first synthetic gloss', pos: 'noun' },
              { def: 'second synthetic gloss', pos: '' },
              { def: '伴', pos: '' },
            ],
          },
        ]);
        await window.popup.show(new DOMRect(90, 110, 20, 20));
      });
      const frame = page.frameLocator('#zoopdog-popup');
      await frame.getByText('伴', { exact: true }).waitFor();
      // The frame sends the mixed-content width after rendering the glosses. Its
      // media query must see the resize before we measure the two columns.
      const popupFrame = await (await page.locator('#zoopdog-popup').elementHandle()).contentFrame();
      await popupFrame.waitForFunction(
        (wide) => window.innerWidth > 0 && matchMedia('(min-width: 360px)').matches === wide,
        width > 390
      );
      const cjk = frame.locator('li.zoopdog-cjk-def');
      const gloss = frame.getByText('second synthetic gloss', { exact: true });
      check(
        'Script & Meaning keeps all actual senses, stacking only when narrow at ' + width + 'px',
        (await gloss.isVisible()) &&
          (await cjk.evaluate((el, wide) => {
            const first = el.parentElement.querySelector('li:not(.zoopdog-cjk-def)');
            const script = el.getBoundingClientRect();
            const text = first.getBoundingClientRect();
            return wide
              ? getComputedStyle(el.parentElement).display === 'grid' &&
                  script.right < text.left &&
                  Math.abs(script.top - text.top) < 5
              : getComputedStyle(el.parentElement).display === 'block' && script.top > text.top;
          }, width > 390))
      );
      if (folder)
        await page
          .locator('#zoopdog-popup')
          .screenshot({ path: path.join(folder, 'Script-Meaning-' + width + '.png') });
      await frame.getByRole('button', { name: 'Peek' }).click();
      await frame.getByRole('button', { name: 'Deep Dive' }).waitFor();
      check(
        'Script & Meaning preserves Peek rather than expanding hidden senses at ' + width + 'px',
        !(await cjk.isVisible()) && !(await gloss.isVisible())
      );
      await page.goto(base + '/pronguide.html#vowels');
      await select.selectOption('explore');
      const guide = page.getByRole('combobox', { name: 'Explore a symbol group' });
      check(
        'Explore honors the existing direct Vowels link at ' + width + 'px',
        (await guide.inputValue()) === 'vowels' && (await page.locator('#legend h2:visible').count()) === 1
      );
      await guide.selectOption('consonants');
      check(
        'Explore keeps original sound examples in the chosen group at ' + width + 'px',
        (await page.locator('#legend dt:visible [audio]').count()) > 0
      );
      await checkViewport('Notation', 'Explore');
      await page.reload();
      check('Explore persists on reload at ' + width + 'px', (await select.inputValue()) === 'explore');
      await select.selectOption('reference');
      check(
        'Reference shows all original section headings at ' + width + 'px',
        (await page.locator('#legend h2:visible').count()) === 4
      );
      await checkViewport('Notation', 'Reference');
      await page.goto(base + '/index.html');
      check('Each page keeps its own view preference at ' + width + 'px', (await select.inputValue()) === 'launchpad');
      check('View entrypoints raised no page errors at ' + width + 'px', errors.length === 0, errors.join(' / '));
    } finally {
      await context.close();
    }
  }
}

async function checkFrameView({ page, check }) {
  const menu = page.getByRole('combobox', { name: 'View', exact: true });
  await menu.selectOption('peek');
  // Use the actual website's frame constructor/bound channel, and isolate presentation from
  // which senses the pinned dictionary currently happens to return for the hovered word.
  await page.evaluate(async () => {
    await window.popup.populate([
      {
        key: 'bạn',
        headwords: ['bạn'],
        en: [
          { def: 'first synthetic gloss', pos: 'noun' },
          { def: 'second synthetic gloss', pos: '' },
        ],
      },
    ]);
    await window.popup.show(new DOMRect(90, 110, 20, 20));
  });
  const popup = page.frameLocator('#zoopdog-popup');
  await popup.getByRole('button', { name: 'Deep Dive' }).waitFor();
  await popup.getByText('first synthetic gloss').waitFor();
  check(
    'Sandbox Peek keeps pronunciation and one actual gloss',
    (await popup.locator('.zd-pronunciation .zoopdog-word').count()) > 0 &&
      !(await popup.getByText('second synthetic gloss').isVisible())
  );
  await popup.getByRole('button', { name: 'Deep Dive' }).click();
  await popup.getByText('second synthetic gloss').waitFor();
  // The child paints immediately. The parent receives the postMessage on a later turn.
  await page.waitForFunction(() => document.documentElement.dataset.zdView === 'deep-dive');
  check(
    'Sandbox Deep Dive expands the same word and remembers it in the parent',
    (await popup.getByText('first synthetic gloss').isVisible()) && (await menu.inputValue()) === 'deep-dive'
  );
  await popup.getByRole('button', { name: 'Peek' }).press('Escape');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('zoopdog-popup')).visibility === 'hidden');
  check(
    'Sandbox Escape dismisses and returns focus to the parent View control',
    await menu.evaluate((el) => document.activeElement === el)
  );
}

async function checkStudyLayouts({ browser, base, check }) {
  const folder = process.env.ZOOPDOG_VIEW_SCREENSHOTS;
  if (folder) fs.mkdirSync(folder, { recursive: true });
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
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.studyPlayed = [];
        HTMLMediaElement.prototype.play = function () {
          window.studyPlayed.push(this.getAttribute('src'));
          return Promise.resolve();
        };
      });
      const view = page.getByRole('combobox', { name: 'View', exact: true });
      const look = page.getByRole('combobox', { name: 'Look', exact: true });
      const screenshot = async (name) => {
        check(
          name + ' has no page overflow at ' + width,
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
        );
        if (folder) await page.screenshot({ path: path.join(folder, name + '-' + width + '.png') });
      };
      await page.goto(base + '/pronunciation.html');
      check('Dialect Deck is opt-in at ' + width, (await view.inputValue()) === 'classic');
      await page.locator('#input').fill('Chào bạn hôm nay');
      const dialect = page.getByRole('button', { name: 'Quảng Nam' });
      if ((await dialect.getAttribute('aria-pressed')) !== 'true') await dialect.click();
      await view.selectOption('dialect-deck');
      const deck = page.getByRole('region', { name: 'Dialect deck' });
      await deck.locator('canvas').first().waitFor({ state: 'attached' });
      const source = deck.locator('.zd-deck-source');
      const next = deck.getByRole('button', { name: 'Next segment' });
      const back = deck.getByRole('button', { name: 'Previous segment' });
      check(
        'Deck shows all enabled dialects and real notation at ' + width,
        (await source.textContent()) === 'Chào' &&
          (await deck.getByRole('heading', { name: 'Quảng Nam' }).isVisible()) &&
          (await deck.locator('canvas').count()) > 0
      );
      await next.press('Space');
      check(
        'Deck can advance with keyboard without moving focus at ' + width,
        (await source.textContent()) === 'bạn' && (await next.evaluate((node) => document.activeElement === node))
      );
      await back.click();
      check(
        'Deck returns to first segment without losing source at ' + width,
        (await source.textContent()) === 'Chào' &&
          (await page.locator('#input').inputValue()) === 'Chào bạn hôm nay' &&
          (await back.getAttribute('aria-disabled')) === 'true'
      );
      await page.locator('#input').fill(' ');
      check(
        'Blank input has no stale card at ' + width,
        (await deck.getByRole('status').textContent()) === 'Type Vietnamese text above to start the deck.' &&
          (await deck.locator('.zd-deck-cards > section').count()) === 0
      );
      await page.locator('#input').fill('Chào bạn hôm nay');
      await look.selectOption('split');
      check(
        'Split leaves only one pronunciation result interface at ' + width,
        !(await page.locator('#output-row').isVisible()) && (await deck.isVisible())
      );
      await screenshot('Dialect-Deck');
      await page.reload();
      check('Deck preference reloads at ' + width, (await view.inputValue()) === 'dialect-deck');
      await view.selectOption('classic');
      check('Original dialect output is restored at ' + width, await page.locator('#output-row').isVisible());

      await page.goto(base + '/pronguide.html');
      const canonical = await page.locator('#vowels').elementHandle();
      await view.selectOption('guide-panels');
      const panels = page.locator('.zd-guide-panels > section:visible');
      const vowels = page.getByRole('checkbox', { name: 'Vowels' });
      await vowels.uncheck();
      await page.getByRole('checkbox', { name: 'Length', exact: true }).check();
      await page.waitForFunction(
        () => document.querySelectorAll('.zd-guide-panels > section:not([hidden])').length === 2
      );
      const boxes = await panels.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y } = node.getBoundingClientRect();
          return { x, y };
        })
      );
      check(
        'Guide panels actually split on desktop and stack on phone at ' + width,
        width === 390
          ? boxes[1].y > boxes[0].y && boxes[1].x === boxes[0].x
          : boxes[1].x > boxes[0].x && boxes[1].y === boxes[0].y
      );
      await page.getByRole('link', { name: 'Vowels', exact: true }).click();
      await page.waitForFunction(
        () => document.querySelector('#vowels').parentElement.getBoundingClientRect().height > 0
      );
      check(
        'Link reveals a closed panel with its original node at ' + width,
        (await vowels.isChecked()) &&
          (await canonical.evaluate((node) => node === document.getElementById('vowels'))) &&
          page.url().endsWith('#vowels')
      );
      const phoneme = page.locator('.zd-guide-panels > section[aria-label="Vowels"] span[audio]').first();
      const audioUrl = await phoneme.getAttribute('audio');
      await phoneme.click();
      check(
        'One native phoneme click plays one unchanged URL at ' + width,
        await page.evaluate((url) => window.studyPlayed.length === 1 && window.studyPlayed[0] === url, audioUrl)
      );
      await page.getByRole('checkbox', { name: 'Length', exact: true }).uncheck();
      await page.evaluate(() => window.scrollTo(0, 0));
      await screenshot('Guide-Panels');
      await page.reload();
      check(
        'Guide choice and open groups survive reload and a deep link at ' + width,
        (await view.inputValue()) === 'guide-panels' && (await vowels.isChecked()) && (await panels.count()) === 2
      );
      await view.selectOption('classic');
      check(
        'Classic restores the native guide sequence at ' + width,
        (await page.locator('#legend > #vowels + h2 + dl').count()) === 1
      );

      // Replace only the offline engine response. The real native renderer and View own the
      // numeric suppression marker and distinguish it from an ordinary empty result.
      await page.route('**/zd-pron-functions.js', async (route) => {
        const response = await route.fetch();
        // Layout-independent: Prettier owns the spacing of the source line.
        const body = (await response.text()).replace(
          /const getMultiWordHomophones\s*=\s*ZDPronCore\.getMultiWordHomophones/,
          'const getMultiWordHomophones = () => ({hanoi: 10001, quangnam: [], saigon: ["khác"]})'
        );
        await route.fulfill({ response, body });
      });
      await page.goto(base + '/homophones.html');
      await page.locator('#input').fill('giảm giá');
      await view.selectOption('contrast-pairs');
      await page.waitForFunction(() =>
        document.querySelector('.zd-contrast-panel [role="status"]')?.textContent.includes('Too many')
      );
      const match = page.getByRole('combobox', { name: 'Existing homophone' });
      const comparisonDialect = page.getByRole('combobox', { name: 'Comparison dialect' });
      check(
        'Suppressed results explain how to recover without a selectable match at ' + width,
        (await match.isDisabled()) &&
          (await page.locator('.block[dialect="hanoi"] [data-zd-results-suppressed]').isVisible())
      );
      for (const name of ['Quảng Nam', 'Sài Gòn']) {
        const button = page.getByRole('button', { name });
        if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
      }
      await comparisonDialect.selectOption('quangnam');
      check(
        'Genuinely empty and suppressed dialects stay distinct at ' + width,
        (await match.isDisabled()) &&
          (await page.getByRole('status').textContent()) === 'No distinct homophone is shown for this dialect.'
      );
      await comparisonDialect.selectOption('saigon');
      check(
        'A normal dialect still offers its existing match at ' + width,
        !(await match.isDisabled()) && (await match.inputValue()) === 'khác'
      );
      check('No runtime errors in study views at ' + width, errors.length === 0, JSON.stringify(errors));
    } finally {
      await context.close();
    }
  }
}

module.exports = { checkPageViews, checkFrameView, checkStudyLayouts };
