'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const widgets = require('../js/workspace/ws-widgets');
const tile = require('../js/workspace/ws-dict-tile');
test('glyph graph only uses attested forms and shows original evidence', () => {
  const dom = new JSDOM('<main></main>');
  const root = dom.window.document.querySelector('main');
  tile.renderGalaxy(root, [
    {
      key: 'tháng',
      headwords: ['tháng'],
      en: [
        { def: '𣎃 | 月', pos: '' },
        { def: 'month', pos: 'noun' },
      ],
    },
  ]);
  assert.deepEqual(
    [...root.querySelectorAll('button')].map((x) => x.textContent),
    ['𣎃', '月']
  );
  root.querySelector('button').click();
  assert.match(root.querySelector('[role=status]').textContent, /𣎃 \| 月.*tháng.*month/);
  assert.equal(root.querySelector('button').getAttribute('aria-pressed'), 'true');
  tile.renderGalaxy(root, [{ key: 'test', headwords: ['test'], en: [{ def: 'text only', pos: 'noun' }] }]);
  assert.equal(root.querySelectorAll('button').length, 0);
  assert.match(root.textContent, /No attested/);
});
test('DAW lazily loads guide labels, does not fetch audio on its own, and owns three dialect rows', async () => {
  const dom = new JSDOM('<main></main>');
  const root = dom.window.document.querySelector('main');
  const doc = root.ownerDocument;
  const p = { zd: '<b>reading</b>', ipa: 'text' };
  const instance = widgets.get('pronunciation-daw').mount(root, {
    document: doc,
    text: () => 'tháng',
    pron: () => ({ hanoi: p, quangnam: p, saigon: p }),
    requestDraw() {},
    guidePage: async () =>
      '<div id="legend"><span audio="https://upload.wikimedia.org/a.ogg">a</span><span audio="https://invalid.test/b.ogg">b</span></div>',
  });
  await Promise.resolve();
  assert.equal(root.querySelectorAll('.zd-ws-daw-track').length, 3);
  assert.equal(root.querySelectorAll('option').length, 1);
  const audio = root.querySelector('audio');
  assert.equal(audio.getAttribute('src'), null);
  assert.equal(audio.hidden, true);
  const checkbox = root.querySelector('input[type=checkbox]');
  checkbox.click();
  assert.equal(audio.loop, true);
  audio.pause = () => {};
  audio.load = () => {};
  instance.unmount();
});
