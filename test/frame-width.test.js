'use strict';

// The popup frame's headword (zd-extension/js/frame.js, zoopdog-frame.styl): frame.js sets
// #zoopdog-popup-body to width 0 to measure the content's own width, and the h1 wraps with
// `overflow-wrap: anywhere` (3e8c466). Left at width 0, a browser breaks the headword after every
// letter (the h1's line box is 0 px wide) and the height sent to the parent is that column's. These
// tests drive the real frame scripts in jsdom with a stand-in for layout: the body's scrollWidth is the
// content's width while the body is 0 px wide, and the body's own width once it has one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');

function frameWindow() {
  const inline = (code) => `<script>${code}</script>`;
  const html = fs
    .readFileSync(path.join(root, 'zd-extension/frame.html'), 'utf8')
    .replace(/<script src="js\/([^"]+)"[^>]*><\/script>/gu, (tag, file) => {
      if (file === 'lib/chroma.min.js') return '';
      // The contours are drawn over the words where they sit: record the body's width at that moment.
      if (file === 'zd-pron-drawtones.js')
        return inline(
          "window.drawnAt = []; function drawTonesAndGradients() { window.drawnAt.push(document.getElementById('zoopdog-popup-body').style.width); }"
        );
      const capture =
        file === 'frame.js'
          ? inline(
              "window.messageListeners = []; const realAdd = window.addEventListener; window.addEventListener = function(type, listener, options) { if (type === 'message') window.messageListeners.push(listener); return realAdd.call(this, type, listener, options); };"
            )
          : '';
      return capture + inline(fs.readFileSync(path.join(root, 'zd-extension/js', file), 'utf8'));
    });
  const { window } = new JSDOM(html, { runScripts: 'dangerously' });
  const sent = [];
  const port = {
    postMessage(message) {
      sent.push(message);
    },
    onmessage: null,
  };
  window.messageListeners[0]({
    source: window.parent,
    data: { type: 'zd:init', version: window.zdPopupProtocol.PROTOCOL_VERSION },
    ports: [port],
  });
  const populate = (results) =>
    port.onmessage({
      data: { type: 'populate', dialect: 'hanoi', results, version: window.zdPopupProtocol.PROTOCOL_VERSION },
    });
  return { window, sent, populate, body: window.document.getElementById('zoopdog-popup-body') };
}

/** Layout stand-in: `natural` px wide while the body is 0 px wide, else the body's own width. */
function layout(body, natural) {
  Object.defineProperty(body, 'scrollWidth', {
    configurable: true,
    get: () => {
      const width = body.style.width;
      if (width === '0px') return natural;
      return width ? parseFloat(width) : 640;
    },
  });
}

const RESULTS = [{ key: 'buổi sáng', headwords: ['buổi sáng', 'Buổi Sáng'], en: [{ def: 'morning', pos: 'n' }] }];

test('the frame lays the entries out at their measured width, not at the 0 px it measured them with', () => {
  const { window, sent, populate, body } = frameWindow();
  layout(body, 236);
  populate(RESULTS);
  assert.equal(
    body.style.width,
    '236px',
    'the body keeps the measured width (at 0 px the headword breaks after every letter)'
  );
  assert.deepEqual(Array.from(window.drawnAt), ['236px'], 'the contours are drawn once the words sit where they stay');
  const resize = sent.filter((message) => message.type === 'resize').at(-1);
  assert.equal(resize.dimensions.width, 236);
  // The next result is measured afresh (width 0 again), not at the previous one's width.
  layout(body, 300);
  populate(RESULTS);
  assert.equal(body.style.width, '300px');
});

test('a frame with no layout (hidden, scrollWidth 0) keeps its natural width instead of 0 px', () => {
  const { populate, body } = frameWindow();
  layout(body, 0);
  populate(RESULTS);
  assert.equal(body.style.width, '');
});

test('why width 0 cannot stay: the headword wraps anywhere, so a 0 px line box stacks its letters', () => {
  const css = fs.readFileSync(path.join(root, 'zd-extension/css/zoopdog-frame.css'), 'utf8');
  const h1 = css.match(/#zoopdog-popup-body h1\s*\{([^}]*)\}/u);
  assert.ok(h1, 'the frame styles its headword');
  assert.match(h1[1], /overflow-wrap:\s*anywhere/u);
  assert.match(h1[1], /white-space:\s*normal/u);
});
