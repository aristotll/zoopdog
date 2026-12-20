'use strict';

// Stand-ins for the Workspace's dictionary in jsdom (test/workspace-dictionary.test.js,
// test/workspace-phase3.test.js): a small dictionary served as the site's files, an in-memory `entries`
// database, a recording MessageChannel and the frame's load event.

const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./workspace-dom');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// A two-entry dictionary, its metadata naming a revision-specific payload (no digest needed).
const REVISION = 'a'.repeat(64);
const PAYLOAD = `vnedict.${REVISION}.json`;
const ENTRIES = [
  { key: 'bạn', headwords: ['bạn'], en: [{ def: 'friend; you', pos: 'n' }] },
  { key: 'buổi sáng', headwords: ['buổi sáng'], en: [{ def: 'morning', pos: 'n' }] },
  { key: 'buổi', headwords: ['buổi'], en: [{ def: 'session; part of the day', pos: 'n' }] },
];
const META = JSON.stringify({ schemaVersion: 2, revision: REVISION, entryCount: ENTRIES.length, payload: PAYLOAD });
const files = (extra = {}) => ({
  'zd-extension/js/vnedict.meta.json': META,
  [`zd-extension/js/${PAYLOAD}`]: JSON.stringify(ENTRIES),
  'pronguide.html': read('pronguide.html'),
  ...extra,
});

/** An in-memory stand-in for the Dexie `entries` database: the calls createDexieAdapter and the lookup make. */
function fakeDatabase() {
  const rows = [];
  const meta = new Map();
  const lower = (text) => String(text).toLocaleLowerCase('vi');
  const entries = {
    count: async () => rows.length,
    clear: async () => {
      rows.length = 0;
    },
    bulkAdd: async (items) => {
      rows.push(...items);
    },
    where: () => ({
      startsWithIgnoreCase: (prefix) => ({
        uniqueKeys: async () =>
          rows.flatMap((row) => row.headwords).filter((word) => lower(word).startsWith(lower(prefix))),
      }),
      anyOfIgnoreCase: (words) => ({
        distinct: () => ({
          toArray: async () =>
            rows.filter((row) => row.headwords.some((word) => words.map(lower).includes(lower(word)))),
        }),
      }),
    }),
  };
  const metadata = {
    get: async (key) => meta.get(key),
    put: async (value) => {
      meta.set(value.key, value);
    },
  };
  return { entries, metadata, rows, transaction: (_mode, _a, _b, work) => work() };
}

/** A MessageChannel stand-in whose first port records what is posted (jsdom has none). */
function recordChannels(window) {
  const channels = [];
  window.MessageChannel = function MessageChannel() {
    const sent = [];
    const channel = {
      sent,
      port1: { postMessage: (message) => sent.push(message), start() {}, close() {}, onmessage: null },
      port2: { postMessage() {} },
    };
    channels.push(channel);
    return channel;
  };
  return channels;
}

/** jsdom loads no frame: fire the load event the browser fires when frame.html has loaded. */
function loadFrame(iframe) {
  iframe.dispatchEvent(new iframe.ownerDocument.defaultView.Event('load'));
}

module.exports = { REVISION, PAYLOAD, ENTRIES, META, files, fakeDatabase, recordChannels, loadFrame };
