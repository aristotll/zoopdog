'use strict';

// Records what zd-extension/js/zd-pron-drawtones.js draws (docs/2026-12-20-style-ideas-research.md, D1):
// jsdom has no canvas, so each canvas gets a 2D context that logs every call and every property set, in
// order, numbers rounded to 1/1000 px. Canvases are 60 x 48 CSS px (jsdom lays nothing out).

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..', '..');
const DRAWTONES = path.join(root, 'zd-extension/js/zd-pron-drawtones.js');
const CANVAS = { width: 60, height: 48 };

/** @param {unknown} value */
function plain(value) {
  if (typeof value === 'number') return Math.round(value * 1000) / 1000;
  // Array.from in this realm: an array from the page's realm (setLineDash([1, 4])) compares unequal otherwise.
  if (Array.isArray(value)) return Array.from(value, plain);
  return value;
}

/**
 * A jsdom window with `html` in its body, `css` in a <style>, and the drawing script (`source`, today's
 * file by default) run in it. `log` collects every canvas call; `styleReads` counts getComputedStyle.
 * @param {string} html @param {{css?: string, source?: string}} [options]
 */
function drawingWindow(html, { css = '', source = fs.readFileSync(DRAWTONES, 'utf8') } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head><style>${css}</style></head><body>${html}</body></html>`, {
    runScripts: 'dangerously',
  });
  const { window } = dom;
  const log = [];
  for (const [name, value] of Object.entries(CANVAS)) {
    Object.defineProperty(window.HTMLCanvasElement.prototype, `offset${name[0].toUpperCase()}${name.slice(1)}`, {
      get: () => value,
      configurable: true,
    });
  }
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    log.push(['canvas']);
    const state = {};
    return new Proxy(state, {
      get(target, name) {
        if (typeof name !== 'string') return undefined;
        if (name in target) return target[name];
        return (...args) => {
          log.push([name, ...plain(args)]);
        };
      },
      set(target, name, value) {
        target[name] = value;
        log.push(['set', name, plain(value)]);
        return true;
      },
    });
  };
  const counter = { styleReads: 0 };
  const getComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = (element, pseudo) => {
    counter.styleReads += 1;
    return getComputedStyle(element, pseudo);
  };
  const script = window.document.createElement('script');
  script.textContent = source;
  window.document.head.appendChild(script);
  return { window, log, counter };
}

/** Words as zd-pron-core.js writes them, one per tone, in a Classic result block. @param {string[]} tones @param {string} [extra] */
function wordsHtml(tones, extra = '') {
  const words = tones
    .map(
      (tone) =>
        `<span class="zoopdog-word${extra}" tone="${tone}"><span class="phonemes"><span class="initial">b</span><span class="nucleus">a</span></span></span>`
    )
    .join(' ');
  return `<div class="block on"><div class="pron"><div>${words}</div></div></div>`;
}

module.exports = { CANVAS, DRAWTONES, drawingWindow, wordsHtml };
