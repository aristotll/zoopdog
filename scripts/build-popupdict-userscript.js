#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { readUserNomEntries, toDictionaryEntries } = require('./user-nom-entries');
const { applyUserNomOrderToDefinitions } = require('./user-nom-order');
const { readUserViWords, toSourceEntries } = require('./lib/user-vi-words');
const { readMisspellings, forEachAlias } = require('./lib/vi-misspellings');
const { loadChunomLayer } = require('./chunom-standard-layer');
const { CJK_SEQUENCE_PATTERN: cjkSequence, foldGlyphVariant, isNomDefinition } = require('./lib/cjk');
const { readJson } = require('./lib/sources');
const { atomicWrite } = require('./lib/fsutil');
const { groupEntries } = require('./lib/dictionary-identity');
const { ownerLeads, joinToneTwins } = require('./lib/tone-twins');
const repoPaths = require('./lib/paths');
const {
  readRuntime,
  renderRuntime,
  jsonStringLiteral,
  PENDING_VERSION,
  VERSION_PLACEHOLDER,
  writeVersionedUserscript,
} = require('./lib/userscript');

const rootDir = repoPaths.rootDir;
const dictionaryPath = repoPaths.absolute.dictionary;
const userNomPath = repoPaths.absolute.userNomEntries;
const userNomOrderPath = repoPaths.absolute.userNomOrder;
const chunomPath = repoPaths.absolute.chunomStandard;

/** @typedef {[string, string] | [string, string, string]} PopupSenseTuple */
/** @typedef {[string[], PopupSenseTuple[]]} PopupEntryTuple */

const PUBLIC_RUNTIME_SOURCES = [
  // Shared word primitives, inlined ahead of the runtime that calls them. The popup shows no
  // auto-generated pronunciation, so the pron/chroma code is deliberately not embedded.
  'zd-extension/js/zd-words.js',
  'zd-extension/js/zd-looks.js',
  'scripts/userscript/popup-look.js',
  'scripts/userscript/popup-mobile.js',
  'scripts/userscript/popup-page-tones.js',
  'scripts/userscript/popup-page-sentence.js',
  'scripts/userscript/popup-page-notebook.js',
  'scripts/userscript/popup-page-words.js',
  'scripts/userscript/popup-shift-relay.js',
  'scripts/userscript/nom-review-store.js',
  'scripts/userscript/safe-html.js',
  'scripts/userscript/zd-add-style.js',
  // Moved out of popupdict.runtime.js (docs/runtime-boundaries.md). They only declare functions
  // and a few `var`s that nothing reads before main() runs at the end of popupdict.runtime.js,
  // so their order among themselves is free; they stay ahead of it like every other source.
  'scripts/userscript/popup-report.js',
  'scripts/userscript/popup-targets.js',
  'scripts/userscript/popup-render.js',
  'scripts/userscript/popup-highlighter.js',
  'scripts/userscript/popup-result.js',
  'scripts/userscript/popup-nom-review.js',
];

// Runtime sources the -local variant appends after `PUBLIC_RUNTIME_SOURCES`, in concatenation order
// (docs/runtime-boundaries.md).
const LOCAL_RUNTIME_SOURCES = [
  'scripts/userscript/local-transport.js',
  'scripts/userscript/local-selection.js',
  'scripts/userscript/local-modal-geometry.js',
  'scripts/userscript/local-entry-diff.js',
  'scripts/userscript/local-modal-guard.js',
  'scripts/userscript/local-explored-tools.js',
  'scripts/userscript/local-metaso-sources.js',
  'scripts/userscript/local-ai-search.js',
  // Moved out of popupdict-local.runtime.js verbatim, in their original order (docs/runtime-boundaries.md).
  // Top-level `var x = expr;` in these read each other while being concatenated (ZOO_LOCAL_BASE
  // feeds zooHttpRequest, ZOO_SEARCH_ENGINES feeds ZOO_ENGINE, the factories above feed the
  // instances in local-modal.js), so keep this order.
  'scripts/userscript/local-server.js',
  'scripts/userscript/local-explored-engines.js',
  'scripts/userscript/local-explored-highlight.js',
  'scripts/userscript/local-requests.js',
  'scripts/userscript/local-form-helpers.js',
  'scripts/userscript/local-modal.js',
  'scripts/userscript/local-selection-bar.js',
  'scripts/userscript/local-nom-form.js',
  'scripts/userscript/local-nom-order-form.js',
  'scripts/userscript/local-modal-build.js',
  // Last: assigns `zooLocal`, the seam the core runtime reads.
  'scripts/userscript/popupdict-local.runtime.js',
];

// The -local variant adds the "add/edit Chu Nom entries" ability (docs/local-mode.md) by
// concatenating its runtime + stylesheet into the same build; the github-hosted variant never
// inlines that code, so it never asks for the GM_xmlhttpRequest / 127.0.0.1 grants either. It
// is never committed -- see .gitignore -- and updates from its own file on this machine.
/** @typedef {[def: string, pos: string, headword?: string]} PopupSense */
/** key -> [[headwords, senses]], the userscript's compact encoding. @typedef {Record<string, [[string[], PopupSense[]]]>} PopupDictionary */
/**
 * @typedef {{targetKey: 'popupUserscript' | 'popupLocalUserscript', nameSuffix: string, localMode: boolean,
 *   serverLookup?: boolean}} PopupVariant
 */

/** @type {PopupVariant[]} */
const VARIANTS = [
  { targetKey: 'popupUserscript', nameSuffix: '', localMode: false },
  { targetKey: 'popupLocalUserscript', nameSuffix: ' (Local)', localMode: true },
];

/** @param {[string, ...unknown[]]} definition */
function isCjkDefinition(definition) {
  return isNomDefinition(definition[0]);
}

// The popup lists every Chu Nom token of a term side by side, so a Japanese or old-print shape of a character already
// listed reads as a repeat (富戶 | 富户 | 富戸): write it as the standard one and drop the sense that then says nothing new.
/** @param {PopupSense[]} senses CJK-only senses */
function foldGlyphRepeats(senses) {
  const present = new Set(senses.flatMap((sense) => sense[0].match(cjkSequence) || []));
  const seen = new Set();
  return senses.flatMap((sense) => {
    const [def, ...rest] = sense;
    const folded = /** @type {PopupSense} */ ([
      def.replace(cjkSequence, (token) => foldGlyphVariant(token, present)),
      ...rest,
    ]);
    const key = JSON.stringify(folded);
    if (seen.has(key)) return [];
    seen.add(key);
    return [folded];
  });
}

// The compact senses of one entry, its CJK-only (Chu Nom) definitions ahead of the glosses.
/** @param {import('./lib/dictionary-identity').GroupedSense[]} en @returns {PopupSense[]} */
function popupSenses(en) {
  /** @param {import('./lib/dictionary-identity').GroupedSense} sense @returns {PopupSense} */
  const asTuple = (sense) => (sense.headword ? [sense.def, sense.pos, sense.headword] : [sense.def, sense.pos]);
  /** @param {import('./lib/dictionary-identity').GroupedSense} sense */
  const isCjk = (sense) => isCjkDefinition([sense.def, sense.pos]);

  return foldGlyphRepeats(en.filter(isCjk).map(asTuple)).concat(en.filter((sense) => !isCjk(sense)).map(asTuple));
}

// Grouping/collision resolution is centralized in scripts/lib/dictionary-identity.js so this
// builder and the extension's (scripts/build-extension-vnedict-json.js) can never disagree
// about which normalized key a headword collision like `Ba Lê` / `ba lê` belongs to, or which
// senses survive it. What stays private to this builder is presentation: floating CJK-only
// (Chu Nom) definitions ahead of glosses, and the userscript's compact array encoding --
// `dictionary[key] = [[headwords, senses]]`, where each sense is `[def, pos]` or
// `[def, pos, headword]` (headword present only when it differs from `headwords[0]`).
/** @param {import('./lib/dictionary-identity').SourceEntry[]} entries */
function buildDictionary(entries) {
  /** @type {PopupDictionary} */
  const dictionary = {};
  let maxWords = 1;

  for (const group of groupEntries(entries)) {
    maxWords = Math.max(maxWords, group.key.split(/\s+/).length);

    dictionary[group.key] = [[group.headwords, popupSenses(group.en)]];
  }

  return { dictionary, maxWords };
}

// `buildDictionary` has already floated every CJK-only definition ahead of the glosses, so
// the popup leads with a term's Chu Nom renderings. Which of *those* comes first is still
// whatever vnedict2.json happened to list first, and this is where that is corrected --
// stably, so the CJK-before-gloss grouping above survives untouched.
/** @param {PopupDictionary} dictionary @param {import('./user-nom-order').NomOrderSource[]} orderEntries */
function applyUserNomOrderToDictionary(dictionary, orderEntries) {
  applyUserNomOrderToDefinitions(orderEntries, {
    rowsFor: (key) => (dictionary[key] ? dictionary[key][0][1] : undefined),
    setRows: (key, rows) => {
      dictionary[key][0][1] = rows;
    },
    getText: (definition) => definition[0],
    makeRow: (value) => /** @type {PopupSense} */ ([value, '']),
  });
}

// "hoà bình" and "hòa bình" say the same (scripts/lib/tone-twins.js).
/** @param {PopupDictionary} dictionary @param {import('./lib/tone-twins').OwnerLeads} leads */
function joinToneTwinsInDictionary(dictionary, leads) {
  /** @param {string} key */
  const entryOf = (key) => {
    if (!Object.hasOwn(dictionary, key)) return undefined;
    const [headwords, senses] = dictionary[key][0];
    const en = senses.map(([def, pos, headword]) => (headword ? { def, pos, headword } : { def, pos }));
    return { key, headwords, en };
  };
  for (const [key, { headwords, en }] of joinToneTwins(Object.keys(dictionary), entryOf, leads)) {
    dictionary[key] = [[headwords, popupSenses(en)]];
  }
}

/** @param {boolean} localMode */
function readRuntimeSources(localMode) {
  const names = localMode ? PUBLIC_RUNTIME_SOURCES.concat(LOCAL_RUNTIME_SOURCES) : PUBLIC_RUNTIME_SOURCES;

  return names
    .map((relativePath) =>
      [`// ===== ${relativePath} =====`, fs.readFileSync(path.join(rootDir, relativePath), 'utf8')].join('\n')
    )
    .join('\n\n');
}

// GM_setValue/GM_getValue are granted to both builds (see
// __ZOOPDOG_CSS__'s sibling grant line in popupdict.runtime.js): the non-local build uses them
// for the offline Nom-review queue (docs/superpowers/specs/2026-09-23-offline-nom-review-queue-design.md),
// which needs no network access. Only GM_xmlhttpRequest/@connect stay local-only.
const LOCAL_GRANT_LINES =
  '\n' + ['// @grant       GM_xmlhttpRequest', '// @connect     127.0.0.1', '// @connect     localhost'].join('\n');

// A common misspelling shows the correct phrase's entry: its headword is the right spelling, and a last sense says so.
// A wrong form with a Chu Nom of its own is left alone; one with only a gloss keeps it, after the correct senses.
/** @param {PopupDictionary} dictionary @param {import('./lib/vi-misspellings').Misspelling[]} rows */
function addMisspellings(dictionary, rows) {
  forEachAlias(
    rows,
    (key) => Object.hasOwn(dictionary, key),
    (wrong, rightKey, right) => {
      const own = dictionary[wrong]?.[0][1] || [];
      if (own.some((sense) => isCjkDefinition([sense[0], sense[1]]))) return;
      const [headwords, senses] = dictionary[rightKey][0];
      /** @type {PopupSense} */
      const note = [`common misspelling of “${right}”`, ''];
      dictionary[wrong] = [[headwords, [...senses, note, ...own]]];
    }
  );
}

// The -local build embeds no dictionary: its popup asks the book-translator server
// (GET /v1/zoopdog/lookup, docs/local-mode.md), which reads this file. The public build still embeds
// the whole dictionary. The file is the finished `{maxWords, dictionary}` the server matches against.
/** @param {PopupDictionary} dictionary @param {number} maxWords */
function writeLocalDictionary(dictionary, maxWords) {
  atomicWrite(repoPaths.absolute.popupLocalDictionary, JSON.stringify({ maxWords, dictionary }));
}

/** @param {PopupDictionary} dictionary @param {number} maxWords @param {string} runtimeSources @param {PopupVariant} variant */
function buildUserscript(dictionary, maxWords, runtimeSources, variant) {
  // Only the -local build asks the server; `variant.serverLookup === false` embeds the dictionary anyway (tests).
  const serverLookup = variant.localMode && variant.serverLookup !== false;
  const css = [
    readRuntime('popupdict.css'),
    variant.localMode ? readRuntime('popupdict-local.css') : '',
    fs.readFileSync(path.join(rootDir, 'css/look-tokens.css'), 'utf8'),
    fs.readFileSync(path.join(rootDir, 'css/look-popup.css'), 'utf8'),
    readRuntime('popup-mobile.css'),
    readRuntime('popup-page-words.css'),
  ].join('\n');
  const updateUrl = variant.localMode
    ? repoPaths.localFileUrl(variant.targetKey)
    : repoPaths.releaseUrl(variant.targetKey);

  return renderRuntime(readRuntime('popupdict.runtime.js'), {
    '"__ZOOPDOG_CSS__"': JSON.stringify(css),
    __ZOOPDOG_RUNTIME_SOURCES__: runtimeSources,
    '{"__ZOOPDOG_DICTIONARY__": true}': jsonStringLiteral(serverLookup ? {} : dictionary),
    __ZOOPDOG_SERVER_LOOKUP__: String(serverLookup),
    __ZOOPDOG_MAX_WORDS__: maxWords,
    __ZOOPDOG_KEY_COUNT__: Object.keys(dictionary).length,
    __ZOOPDOG_NAME_SUFFIX__: variant.nameSuffix,
    __ZOOPDOG_LOCAL_GRANTS__: variant.localMode ? LOCAL_GRANT_LINES : '',
    __ZOOPDOG_UPDATE_URL__: updateUrl,
    __ZOOPDOG_DOWNLOAD_URL__: updateUrl,
    // The real stamp is decided on write, by comparing this draft with the committed file.
    [VERSION_PLACEHOLDER]: PENDING_VERSION,
  });
}

// The full merge pipeline -- base dictionary, hand-maintained entries, then display order --
// in one place so the popup userscript builder and Node-side tooling (scripts/nom-inspect.js
// and its tests) can never see two different popup dictionaries for the same repository state.
function buildFullDictionary() {
  const userNomEntries = readUserNomEntries(userNomPath);
  const base = readJson(dictionaryPath);
  const chunom = loadChunomLayer({ chunomPath, orderPath: userNomOrderPath, userEntries: userNomEntries });
  chunom.fold(base); // in memory, behind the dictionary's own Nom forms
  // The owner's own meaning of a word comes before the dictionary's.
  const userViWords = readUserViWords();
  const entries = toSourceEntries(userViWords).concat(base, toDictionaryEntries(userNomEntries));
  const { dictionary, maxWords } = buildDictionary(entries);
  // Local entries are an implicit preference layer even when a rendering was already
  // present in the base dictionary. The explicit order file runs last and can override it.
  applyUserNomOrderToDictionary(dictionary, userNomEntries);
  applyUserNomOrderToDictionary(dictionary, chunom.orderRows);
  joinToneTwinsInDictionary(dictionary, ownerLeads(chunom.userOrderRows, userNomEntries, userViWords));
  // Last, so a misspelling reads exactly as the finished correct phrase does.
  addMisspellings(dictionary, readMisspellings());

  return {
    dictionary,
    maxWords,
    userNomEntries,
    userNomOrder: chunom.userOrderRows,
    chunomOrderCount: chunom.chunomOrderRows.length,
  };
}

function main(argv = process.argv.slice(2)) {
  const localOnly = argv.includes('--local-only');
  const variants = localOnly ? VARIANTS.filter((variant) => variant.localMode) : VARIANTS;
  const { dictionary, maxWords, userNomEntries, userNomOrder, chunomOrderCount } = buildFullDictionary();

  for (const variant of variants) {
    if (variant.localMode) writeLocalDictionary(dictionary, maxWords);
    const targetPath = repoPaths.absolute[variant.targetKey];
    const runtimeSources = readRuntimeSources(variant.localMode);
    const { version, changed } = writeVersionedUserscript(
      targetPath,
      buildUserscript(dictionary, maxWords, runtimeSources, variant)
    );

    console.log(`Wrote ${targetPath}`);
    console.log(`Version ${version}${changed ? ' (content changed)' : ' (unchanged)'}`);
  }

  console.log(`Embedded ${Object.keys(dictionary).length} dictionary keys`);
  if (userNomEntries.length) {
    console.log(`Merged ${userNomEntries.length} user Nom entries from ${userNomPath}`);
  }
  if (chunomOrderCount) {
    console.log(`Applied ${chunomOrderCount} chunom.org standard-character order rows`);
  }
  if (userNomOrder.length) {
    console.log(`Applied ${userNomOrder.length} display-order rows from ${userNomOrderPath}`);
  }
  console.log(`Maximum term length: ${maxWords} words`);
}

module.exports = {
  buildDictionary,
  addMisspellings,
  applyUserNomOrderToDictionary,
  joinToneTwinsInDictionary,
  isCjkDefinition,
  readRuntimeSources,
  buildUserscript,
  writeLocalDictionary,
  buildFullDictionary,
  VARIANTS,
  main,
};

if (require.main === module) {
  main(process.argv.slice(2));
}
