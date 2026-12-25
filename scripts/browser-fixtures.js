'use strict';

// Offline browser regressions. The Local userscript receives a mocked GM transport; the
// website exercises real Dexie/IndexedDB in two tabs using synthetic dictionary generations.
const assert = require('node:assert/strict');
const { buildMetadata } = require('./build-extension-vnedict-json');

async function checkLocalPopup({ newPage, hover, check, localPopup, gmShim }) {
  // The built local variant must keep a late reply for the same word at
  // another location from overwriting the currently hovered phrase.
  const { page, errors, context } = await newPage();
  try {
    await page.route(/^https?:\/\//u, (route) => route.fulfill({ status: 204, body: '' }));
    await page.goto('about:blank');
    await page.setContent(
      '<body style="font:28px sans-serif"><p id="old" style="margin:40px">bạn bè</p>' +
        '<p id="current" style="margin:40px">bạn thân</p></body>'
    );
    await page.addScriptTag({
      content:
        gmShim +
        [
          'window.fixtureLookups = [];',
          'window.GM_getValue = function(key, fallback) { return fallback; };',
          'window.GM_xmlhttpRequest = function(options) {',
          '  var request = new URL(options.url);',
          '  if (request.pathname === "/v1/zoopdog/lookup") {',
          '    fixtureLookups.push({text:request.searchParams.get("context"), options:options});',
          '  } else options.onerror();',
          '};',
        ].join('\n') +
        '\n' +
        localPopup,
    });
    await hover(page, '#old');
    const pendingOld = await page
      .waitForFunction(() => globalThis.fixtureLookups.some((x) => x.text === 'bạn bè'), null, { timeout: 5000 })
      .then(
        () => true,
        () => false
      );
    await hover(page, '#current');
    const pendingCurrent = await page
      .waitForFunction(() => globalThis.fixtureLookups.some((x) => x.text === 'bạn thân'), null, { timeout: 5000 })
      .then(
        () => true,
        () => false
      );
    if (pendingOld && pendingCurrent) {
      await page.evaluate(() => {
        function reply(text, definition) {
          for (const record of globalThis.fixtureLookups.filter((x) => x.text === text)) {
            record.options.onload({
              status: 200,
              responseText: JSON.stringify({
                key: 'bạn',
                wordCount: 1,
                results: [
                  [
                    ['bạn'],
                    [
                      [definition, ''],
                      ['second synthetic gloss', ''],
                      ['伴', ''],
                    ],
                  ],
                ],
              }),
            });
          }
        }
        reply('bạn thân', 'current local definition');
        reply('bạn bè', 'obsolete local definition');
      });
    }
    const result = await page
      .locator('#zoopdog-userscript-popup')
      .textContent({ timeout: 5000 })
      .catch(() => '');
    check(
      'local popup ignores a late same-word response from another location',
      pendingOld &&
        pendingCurrent &&
        /current local definition/.test(result) &&
        !/obsolete local definition/.test(result),
      result
    );
    const popup = page.locator('#zoopdog-userscript-popup');
    await popup.locator('summary').filter({ hasText: 'Appearance' }).click();
    const menu = popup.getByRole('combobox', { name: 'Look' });
    await menu.selectOption('reading-room');
    check(
      'local popup uses the shared Look switch for its own card',
      await popup.evaluate(
        (el) =>
          el.dataset.appLook === 'reading-room' &&
          el.ownerDocument.defaultView.getComputedStyle(el).backgroundColor === 'rgb(255, 251, 244)'
      )
    );
    for (const look of ['focus', 'reading-desk', 'compact', 'gallery', 'ledger']) {
      await menu.selectOption(look);
      check(
        `local popup ${look} keeps the same lookup result and its existing actions`,
        (await popup.getAttribute('data-app-look')) === look &&
          (await popup.textContent()).includes('current local definition') &&
          (await popup.locator('.zd-local-actions button').count()) > 0
      );
    }
    const view = popup.getByRole('combobox', { name: 'View' });
    await view.selectOption('peek');
    check(
      'local popup Peek uses the first genuine gloss',
      !(await popup.getByText('second synthetic gloss').isVisible())
    );
    await view.selectOption('deep-dive');
    check(
      'local popup Deep Dive restores secondary gloss and local actions',
      (await popup.getByText('second synthetic gloss').isVisible()) &&
        (await popup.locator('.zd-local-actions button').first().isVisible())
    );
    const style = popup.getByRole('combobox', { name: 'Popup style' });
    const requestCount = await page.evaluate(() => globalThis.fixtureLookups.length);
    for (const id of [
      'pocket',
      'flashcard',
      'glossary',
      'script-meaning',
      'hanging',
      'chips',
      'sense-line',
      'receipt',
      'standard',
    ]) {
      await style.selectOption(id);
      check(
        `local popup ${id} keeps both glosses, actions and request count`,
        (await popup.getAttribute('data-zd-popup-style')) === id &&
          (await popup.getByText('current local definition').isVisible()) &&
          (await popup.getByText('second synthetic gloss').isVisible()) &&
          (await popup.locator('.zd-local-actions button').first().isVisible()) &&
          (id !== 'script-meaning' || (await popup.locator('li.zoopdog-cjk-def').isVisible())) &&
          (await page.evaluate(() => globalThis.fixtureLookups.length)) === requestCount
      );
    }
    check('local popup had no page errors', errors.length === 0, errors.join(' | '));
  } finally {
    await context.close();
  }
}

const metaPath = '**/vnedict.meta.json';
const definition = (text) => JSON.stringify([{ key: 'chó', headwords: ['chó'], en: [{ def: text, pos: '' }] }]);
const json = (body) => ({ status: 200, contentType: 'application/json', body });
const metadataFor = (bytes) => JSON.stringify(buildMetadata(bytes));

function deadline(promise, label) {
  let timer;
  const expired = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out waiting for ' + label)), 8000);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

async function withSharedTabs(browser, base, run) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  try {
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.fulfill({ status: 204, body: '' })
    );
    const pages = [await context.newPage(), await context.newPage()];
    const errors = [];
    for (const page of pages) page.on('pageerror', (error) => errors.push(error.message));
    await run(...pages);
    assert.deepEqual(errors, [], 'the two tabs run without uncaught errors');
  } finally {
    await context.close();
  }
}

function gotoPopup(page, base) {
  return page.goto(`${base}/popupdict.html`, { waitUntil: 'domcontentloaded', timeout: 8000 });
}

async function waitForStatus(page, text) {
  await page.locator('#dictionary-status').filter({ hasText: text }).waitFor({
    state: 'attached',
    timeout: 8000,
  });
}

async function checkDictionaryTabs({ browser, base, check }) {
  const oldBytes = definition('older fixture definition');
  const newBytes = definition('current fixture definition');
  const oldMeta = buildMetadata(oldBytes),
    newMeta = buildMetadata(newBytes);

  await withSharedTabs(browser, base, async (oldTab, newTab) => {
    const revalidatingOlder = Promise.withResolvers();
    const newReadFromEmpty = Promise.withResolvers();
    const letOldInstall = Promise.withResolvers();
    const letNewContinue = Promise.withResolvers();
    let oldReads = 0,
      newReads = 0,
      downloads = 0;

    await oldTab.route(metaPath, async (route) => {
      if (++oldReads === 2) {
        // Hold the already-snapshotted old pointer response after the old tab
        // validated its payload, until the newer tab has read the empty DB.
        revalidatingOlder.resolve();
        await letOldInstall.promise;
      }
      await route.fulfill(json(JSON.stringify(oldMeta)));
    });
    await oldTab.route('**/' + oldMeta.payload, (route) => route.fulfill(json(oldBytes)));
    await newTab.route(metaPath, async (route) => {
      if (++newReads === 1) {
        newReadFromEmpty.resolve();
        await letNewContinue.promise;
      }
      await route.fulfill(json(JSON.stringify(newMeta)));
    });
    await newTab.route('**/' + newMeta.payload, (route) => {
      downloads++;
      return route.fulfill(json(newBytes));
    });

    try {
      await gotoPopup(oldTab, base);
      await deadline(revalidatingOlder.promise, 'old tab preflight');
      await gotoPopup(newTab, base);
      await deadline(newReadFromEmpty.promise, 'new tab empty snapshot');
      letOldInstall.resolve();
      await waitForStatus(oldTab, 'Dictionary refreshed');
      letNewContinue.resolve();
      await waitForStatus(newTab, 'Dictionary refreshed');
      assert.equal(downloads, 2, 'the new tab fetches and validates again after losing CAS');
      assert.equal(await newTab.locator('#dictionary-retry').isHidden(), true);
      const savedRevision = await newTab.evaluate(async () => {
        const db = new globalThis.Dexie('zoopdog-website-dictionary');
        await db.open();
        try {
          return (await db.table('metadata').get('dictionary')).revision;
        } finally {
          db.close();
        }
      });
      assert.equal(savedRevision, newMeta.revision);
    } finally {
      letOldInstall.resolve();
      letNewContinue.resolve();
    }
  });
  check('the newer browser tab installs the authoritative revision after losing CAS', true);

  await withSharedTabs(browser, base, async (failing, healthy) => {
    const started = Promise.withResolvers();
    const sendInvalid = Promise.withResolvers();
    await failing.route(metaPath, async (route) => {
      started.resolve();
      await sendInvalid.promise;
      await route.fulfill(json('invalid metadata'));
    });
    await healthy.route(metaPath, (route) => route.fulfill(json(metadataFor(newBytes))));
    await healthy.route('**/' + newMeta.payload, (route) => route.fulfill(json(newBytes)));

    try {
      await gotoPopup(failing, base);
      await deadline(started.promise, 'first tab metadata request');
      await gotoPopup(healthy, base);
      await waitForStatus(healthy, 'Dictionary refreshed');
      sendInvalid.resolve();
      await waitForStatus(failing, 'Using the previous dictionary');
      // Wait for the site's normal loading overlay to enable pointer events.
      await failing.locator('#instructions').waitFor({ state: 'visible', timeout: 8000 });
      const textPoint = await failing.locator('#textfield').evaluate((field) => {
        field.textContent = 'chó';
        const range = field.ownerDocument.createRange();
        range.selectNodeContents(field);
        const box = range.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      await failing.mouse.move(textPoint.x - 2, textPoint.y);
      await failing.mouse.move(textPoint.x, textPoint.y);
      // A stale status can offer Retry for the network but lookups must already work.
      await failing
        .frameLocator('#zoopdog-popup')
        .getByText('current fixture definition', { exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
    } finally {
      sendInvalid.resolve();
    }
  });
  check('a first-load failure still lets the tab look up data installed by another tab', true);

  await withSharedTabs(browser, base, async (seed, checking) => {
    await seed.route(metaPath, (route) => route.fulfill(json(metadataFor(newBytes))));
    await seed.route('**/' + newMeta.payload, (route) => route.fulfill(json(newBytes)));
    await gotoPopup(seed, base);
    await waitForStatus(seed, 'Dictionary refreshed');
    const held = Promise.withResolvers();
    const observed = Promise.withResolvers();
    await checking.route(metaPath, async (route) => {
      observed.resolve();
      await held.promise;
      await route.fulfill(json(metadataFor(newBytes)));
    });
    try {
      await gotoPopup(checking, base);
      await deadline(observed.promise, 'checking requests metadata');
      await waitForStatus(checking, 'Using the saved dictionary while checking for updates');
      await checking.locator('#instructions').waitFor({ state: 'visible', timeout: 8000 });
      const textPoint = await checking.locator('#textfield').evaluate((field) => {
        field.textContent = 'chó';
        const range = field.ownerDocument.createRange();
        range.selectNodeContents(field);
        const box = range.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      await checking.mouse.move(textPoint.x - 2, textPoint.y);
      await checking.mouse.move(textPoint.x, textPoint.y);
      await checking
        .frameLocator('#zoopdog-popup')
        .getByText('current fixture definition', { exact: true })
        .waitFor({ state: 'visible', timeout: 8000 });
      await waitForStatus(checking, 'Using the saved dictionary while checking for updates');
    } finally {
      held.resolve();
    }
  });
  check('cached website lookup works before its metadata request settles', true);

  await withSharedTabs(browser, base, async (page) => {
    await page.route(metaPath, (route) => route.fulfill(json(metadataFor(newBytes))));
    await page.route('**/' + newMeta.payload, (route) => route.fulfill(json(newBytes)));
    await page.route('**/js/popupdict.js', async (route) => {
      const response = await route.fetch();
      const injection = `
        {
          const runtime = globalThis.zdDictionaryRuntime;
          const createAdapter = runtime.createDexieAdapter;
          const createCoordinator = runtime.createCoordinator;
          let first = true;
          runtime.createCoordinator = options => createCoordinator({...options, deadlineMs: 600});
          runtime.createDexieAdapter = db => {
            const adapter = createAdapter(db);
            const read = adapter.readState;
            adapter.readState = () => {
              if (!first) return read();
              first = false;
              return new Promise(() => {});
            };
            return adapter;
          };
        }
      `;
      await route.fulfill({ response, body: injection + (await response.text()) });
    });
    await gotoPopup(page, base);
    await waitForStatus(page, 'Dictionary unavailable');
    await page.locator('#dictionary-retry').click();
    await waitForStatus(page, 'Dictionary refreshed');

    const result = await page.evaluate(
      async ({ oldMeta, newMeta, oldBytes, newBytes }) => {
        const db = new globalThis.Dexie('abort-fixture');
        db.version(1).stores({ entries: '&key,*headwords', metadata: '&key' });
        const adapter = globalThis.zdDictionaryRuntime.createDexieAdapter(db);
        try {
          await adapter.replace(JSON.parse(oldBytes), oldMeta);
          const controller = new AbortController();
          const originalAdd = globalThis.IDBObjectStore.prototype.add;
          globalThis.IDBObjectStore.prototype.add = function (value, key) {
            const request = key === undefined ? originalAdd.call(this, value) : originalAdd.call(this, value, key);
            if (this.name === 'entries' && value.key === 'new-only') {
              request.addEventListener('success', () =>
                controller.abort(new Error('synthetic abort after a row was staged'))
              );
            }
            return request;
          };
          const fixtureRows = [...JSON.parse(newBytes), { key: 'new-only', headwords: ['new-only'], en: [] }];
          let abortMessage = '';
          try {
            await adapter.replace(fixtureRows, { ...newMeta, entryCount: 2 }, oldMeta, controller.signal);
          } catch (error) {
            abortMessage = error.message;
          } finally {
            globalThis.IDBObjectStore.prototype.add = originalAdd;
          }
          const state = await adapter.readState();
          const row = await db.entries.get('chó');
          return {
            abortMessage,
            revision: state.metadata.revision,
            definition: row.en[0].def,
            newAbsent: !(await db.entries.get('new-only')),
          };
        } finally {
          db.close();
        }
      },
      { oldMeta, newMeta, oldBytes, newBytes }
    );
    assert.match(result.abortMessage, /synthetic abort after a row was staged/);
    assert.equal(result.revision, oldMeta.revision);
    assert.equal(result.definition, 'older fixture definition');
    assert.equal(result.newAbsent, true);
  });
  check('a held IndexedDB read exposes Retry, and native write abort retains the old cache', true);
}

async function checkDictionaryMigration({ browser, base, check }) {
  const bytes = definition('grouped replacement definition');
  const meta = buildMetadata(bytes);
  for (const oldVersion of [2, 3, 4, null]) {
    await withSharedTabs(browser, base, async (page) => {
      if (oldVersion !== null) {
        await page.route('**/seed-old-dictionary', (route) =>
          route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
        );
        await page.goto(base + '/seed-old-dictionary');
        await page.evaluate(async (version) => {
          await new Promise((resolve, reject) => {
            // Dexie stores its logical version multiplied by ten in IndexedDB.
            const request = globalThis.indexedDB.open('entries', version * 10);
            request.onerror = () => reject(request.error);
            request.onupgradeneeded = () => {
              if (version <= 3) {
                const entries = request.result.createObjectStore('entries', { autoIncrement: true });
                entries.createIndex('vn', 'vn');
                entries.createIndex('en', 'en');
                entries.add({ vn: 'old only', en: [{ def: 'legacy row' }] });
              } else {
                const entries = request.result.createObjectStore('entries', { keyPath: 'key' });
                entries.createIndex('headwords', 'headwords', { multiEntry: true });
                entries.add({ key: 'old only', headwords: ['old only'], en: [{ def: 'legacy row', pos: '' }] });
              }
              if (version >= 3) request.result.createObjectStore('metadata', { keyPath: 'key' });
            };
            request.onsuccess = () => {
              request.result.close();
              resolve();
            };
          });
        }, oldVersion);
      }
      await page.route(metaPath, (route) => route.fulfill(json(JSON.stringify(meta))));
      await page.route('**/' + meta.payload, (route) => route.fulfill(json(bytes)));
      await gotoPopup(page, base);
      await waitForStatus(page, 'Dictionary refreshed');
      const result = await page.evaluate(async () => {
        const db = new globalThis.Dexie('zoopdog-website-dictionary');
        await db.open();
        try {
          return {
            row: await db.table('entries').get('chó'),
            revision: (await db.table('metadata').get('dictionary')).revision,
            oldDatabase:
              (await globalThis.indexedDB.databases()).find((item) => item.name === 'entries')?.version ?? null,
          };
        } finally {
          db.close();
        }
      });
      assert.equal(result.row.en[0].def, 'grouped replacement definition');
      assert.equal(result.revision, meta.revision);
      assert.equal(result.oldDatabase, oldVersion === null ? null : oldVersion * 10, 'old database was not modified');
    });
    check(
      'grouped dictionary loads with ' +
        (oldVersion === null ? 'no legacy database' : 'legacy IndexedDB v' + oldVersion),
      true
    );
  }
}

module.exports = { checkDictionaryMigration, checkDictionaryTabs, checkLocalPopup };
