'use strict';

// Boots the built workspace.html in jsdom with its real scripts (docs/2026-12-19-free-layout-shell-plan.md):
// the page's own <script> tags do not run; this evaluates them in order in the window's context, then
// starts the board with a script loader that records every requested file and evaluates it from disk.
// Every request a test could make to the network is refused and recorded (jsdom loads no resources here,
// and fetch / XMLHttpRequest / sendBeacon / WebSocket are replaced by recorders).

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..', '..');
const WORKSPACE_SCRIPTS = [
  'zd-extension/js/zd-browser-runtime.js',
  'js/workspace/ws-layout.js',
  'js/workspace/ws-edit.js',
  'js/workspace/ws-data.js',
  'js/workspace/ws-widgets.js',
  'js/workspace/ws-tiles.js',
  'js/workspace/ws-board.js',
  'js/workspace/ws-names.js',
  'js/workspace/ws-drag.js',
  'js/workspace/ws-lookup.js',
  'js/workspace/ws-palette.js',
  'js/workspace/ws-skin.js',
  'js/workspace/ws-shell.js',
];

/** A canvas 2D context that accepts every call (jsdom has no canvas). */
function stubCanvas(window) {
  const context = new Proxy({}, { get: (_target, key) => (key === 'canvas' ? null : () => {}) });
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    return context;
  };
}

/** Replaces the window's network APIs by recorders. @returns {string[]} the recorded requests */
function guardNetwork(window) {
  const network = [];
  window.fetch = (url) => {
    network.push(`fetch ${url}`);
    return Promise.reject(new Error('network refused in tests'));
  };
  window.XMLHttpRequest = function XMLHttpRequest() {
    return {
      open: (method, url) => network.push(`xhr ${url}`),
      send() {},
      setRequestHeader() {},
      addEventListener() {},
    };
  };
  window.navigator.sendBeacon = (url) => {
    network.push(`beacon ${url}`);
    return false;
  };
  window.WebSocket = function WebSocket(url) {
    network.push(`websocket ${url}`);
    throw new Error('refused');
  };
  window.EventSource = function EventSource(url) {
    network.push(`eventsource ${url}`);
    throw new Error('refused');
  };
  return network;
}

/** A Storage-like object over a Map, or one whose every call throws. */
function memoryStorage(initial = {}, { throws = false } = {}) {
  const map = new Map(Object.entries(initial));
  const guard = () => {
    if (throws) throw new Error('storage denied');
  };
  return {
    getItem: (key) => {
      guard();
      return map.has(key) ? map.get(key) : null;
    },
    setItem: (key, value) => {
      guard();
      map.set(key, String(value));
    },
    removeItem: (key) => {
      guard();
      map.delete(key);
    },
    map,
  };
}

/**
 * Serves `files` (address → text, or an Error to fail it) to the window's fetch, recording each request
 * in `network` like guardNetwork; any other address is refused. For the Phase 2 tiles that read the
 * dictionary and the guide.
 */
function serveFiles(window, network, files) {
  window.fetch = (url) => {
    network.push(`fetch ${url}`);
    const body = Object.prototype.hasOwnProperty.call(files, url) ? files[url] : undefined;
    if (body === undefined || body instanceof Error)
      return Promise.reject(body || new Error('network refused in tests'));
    if (typeof body === 'function') return Promise.resolve(body());
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(body) });
  };
}

/**
 * @param {{storage?: object | null, url?: string, reducedMotion?: boolean, start?: boolean, failGroups?: boolean,
 *   files?: Record<string, string | Error | Function>, dictionary?: object}} [options]
 */
function bootWorkspace(options = {}) {
  const html = fs.readFileSync(path.join(root, 'workspace.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: options.url || 'https://zoopdog.test/workspace.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  stubCanvas(window);
  const network = guardNetwork(window);
  if (options.files) serveFiles(window, network, options.files);
  const animations = [];
  window.HTMLElement.prototype.animate = function animate(frames, timing) {
    animations.push({ element: this, frames, timing });
    return {};
  };
  window.matchMedia = (query) => ({
    matches: /prefers-reduced-motion:\s*no-preference/.test(query) ? !options.reducedMotion : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  window.zdWorkspaceManualStart = true;
  const context = dom.getInternalVMContext();
  const run = (file) =>
    new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file }).runInContext(context);
  for (const file of WORKSPACE_SCRIPTS) run(file);
  const requested = [];
  const loadScript = (src) => {
    requested.push(src);
    if (options.failGroups) return Promise.reject(new Error(`refused ${src}`));
    run(src);
    return Promise.resolve();
  };
  const startOptions = { loadScript };
  if (options.storage !== undefined) startOptions.storage = options.storage;
  if (options.dictionary) startOptions.dictionary = options.dictionary;
  const board = options.start === false ? null : window.zdWorkspace.start(window, startOptions);
  return { dom, window, document: window.document, board, requested, network, animations, run, startOptions };
}

/** Lets pending promises and timers (the 100 ms text debounce, the live region's 30 ms) run. */
function settle(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The ids of the tiles in DOM order. */
function tileOrder(document) {
  return Array.from(document.querySelectorAll('#zd-ws-board .zd-ws-tile')).map((tile) => tile.dataset.tileId);
}

/** A copy of `element`'s HTML without the tone canvases and their letter overlays (drawn after layout). */
function withoutDrawing(element) {
  const copy = element.cloneNode(true);
  copy.querySelectorAll('canvas, .blank-bg').forEach((node) => node.remove());
  copy.querySelectorAll('[style]').forEach((node) => node.removeAttribute('style'));
  return copy.innerHTML;
}

module.exports = {
  WORKSPACE_SCRIPTS,
  bootWorkspace,
  serveFiles,
  memoryStorage,
  settle,
  tileOrder,
  withoutDrawing,
  stubCanvas,
  guardNetwork,
  root,
};
