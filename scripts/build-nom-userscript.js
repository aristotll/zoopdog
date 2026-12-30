#!/usr/bin/env node

const fs = require('fs');
const os = require('os');
const path = require('path');
const { readUserNomEntries, mergeUserNomEntriesIntoNomMap } = require('./user-nom-entries');
const {
  applyUserNomOrderToNomMap,
  pinCaseSensitiveVariantsIntoNomMap,
  buildCaseSensitiveNomMap,
} = require('./user-nom-order');
const { cleanText, normalizeTerm, splitCandidateText } = require('./lib/text');
const { extractNomCandidates, isEmbeddableTerm } = require('./lib/cjk');
const { mdxEntries, readJson } = require('./lib/sources');
const { readMisspellings, forEachAlias } = require('./lib/vi-misspellings');
const { ownerLeads, joinToneTwinCandidates } = require('./lib/tone-twins');
const { loadChunomLayer } = require('./chunom-standard-layer');
const repoPaths = require('./lib/paths');
const {
  readRuntime,
  renderRuntime,
  readLocalSiteRules,
  jsonStringLiteral,
  PENDING_VERSION,
  VERSION_PLACEHOLDER,
  writeVersionedUserscript,
} = require('./lib/userscript');

const sourcePath = repoPaths.absolute.dictionary;
const extractedMdxPath = repoPaths.absolute.mdxNom;
const userNomPath = repoPaths.absolute.userNomEntries;
const userNomOrderPath = repoPaths.absolute.userNomOrder;
const chunomPath = repoPaths.absolute.chunomStandard;
const nomMatchEnginePath = path.join(repoPaths.rootDir, 'zd-extension/js/zd-nom-match.js');
const wordsPath = path.join(repoPaths.rootDir, 'zd-extension/js/zd-words.js');
const borrowedPath = path.join(repoPaths.rootDir, 'zd-extension/js/zd-borrowed.js');
const nomFontInstalled = "local('Nom Na Tong'), local('NomNaTong-Regular')";
const nomFontLocalPath = repoPaths.absolute.nomFontLocal;
const fontFolders = [path.join(os.homedir(), 'Library/Fonts'), '/Library/Fonts'];

// The -local variant is identical in every way except its update contract: it points at its
// own file on this machine (for Violentmonkey's "track local file") instead of the github raw
// URL, so rebuilding it never collides with the auto-updating github-hosted copy. It is never
// committed -- see .gitignore.
/** @typedef {import('./lib/nom-merge').NomEntry} NomEntry */
/** @typedef {{targetKey: 'nomUserscript' | 'nomLocalUserscript', nameSuffix: string}} NomVariant */

/** @type {NomVariant[]} */
const VARIANTS = [
  { targetKey: 'nomUserscript', nameSuffix: '' },
  { targetKey: 'nomLocalUserscript', nameSuffix: ' (Local)' },
];

/** @param {NomEntry[]} entries @returns {Record<string, string>} term -> candidates joined by ' / ' */
function buildNomMap(entries) {
  /** @type {Map<string, string[]>} */
  const map = new Map();

  for (const entry of entries) {
    const term = normalizeTerm(entry.vn);

    if (!isEmbeddableTerm(term)) {
      continue;
    }

    const candidates = [];
    for (const item of entry.en || []) {
      candidates.push(...extractNomCandidates(item.def));
    }

    if (!candidates.length) {
      continue;
    }

    const previous = map.get(term) || [];
    map.set(term, Array.from(new Set([...previous, ...candidates])));
  }

  // Plain code-unit order, like the shard writer (scripts/lib/nom-entries-csv.js): `localeCompare`
  // depends on the Node build's ICU data, so two machines could embed the same map in a different
  // key order and restamp the userscript for nothing. Nothing reads the keys in order.
  return Object.fromEntries(
    Array.from(map.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([term, candidates]) => [term, candidates.join(' / ')])
  );
}

// Term -> the dictionary's own definition lines (the candidates of each `en[].def`), which `buildNomMap` flattens: the order layer
// moves a preferred variant's whole line with it (`applyUserNomOrderToNomMap`).
/** @param {NomEntry[]} entries @returns {Map<string, string[][]>} */
function buildNomLines(entries) {
  /** @type {Map<string, string[][]>} */
  const lines = new Map();
  for (const entry of entries) {
    const term = normalizeTerm(entry.vn);
    const found = (entry.en || []).map((item) => extractNomCandidates(item.def)).filter((line) => line.length);
    if (isEmbeddableTerm(term) && found.length) {
      lines.set(term, [...(lines.get(term) || []), ...found]);
    }
  }
  return lines;
}

/** @param {Record<string, string>} nomMap @param {unknown} extractedPayload mdx-nom-data.json */
function mergeExtractedNomMap(nomMap, extractedPayload) {
  const extractedEntries = mdxEntries(extractedPayload);

  for (const [term, candidates] of Object.entries(extractedEntries)) {
    const normalizedTerm = normalizeTerm(term);

    if (!isEmbeddableTerm(normalizedTerm)) {
      continue;
    }

    const existing = splitCandidateText(nomMap[normalizedTerm]);
    const incoming = Array.isArray(candidates)
      ? candidates.map((value) => cleanText(value)).filter(Boolean)
      : splitCandidateText(candidates);

    if (!incoming.length) {
      continue;
    }

    nomMap[normalizedTerm] = Array.from(new Set([...existing, ...incoming])).join(' / ');
  }
}

// Both builds use Nom Na Tong when it is installed, and take rare characters from a CDN otherwise
// (scripts/userscript/nom-ruby-font.js). The (Local) build used to embed the whole font as a data: URI, 14 MB
// that every page and every frame paid for; it still does so when the font file is here but not installed, because
// nothing else draws rare characters on a site whose font-src refuses the CDN (YouTube). Installing the font
// (open zd-extension/db_src/fonts/NomNaTong-Regular.otf) makes the script small.
/** @param {NomVariant} variant @param {string[]} [folders] where installed fonts are looked for */
function nomFontSrcFor(variant, folders = fontFolders) {
  if (variant.targetKey !== 'nomLocalUserscript' || !fs.existsSync(nomFontLocalPath)) return nomFontInstalled;
  const installed = folders.some(
    (folder) => fs.existsSync(folder) && fs.readdirSync(folder).some((name) => /^NomNaTong.*\.(otf|ttf)$/i.test(name))
  );
  if (installed) return nomFontInstalled;
  const base64 = fs.readFileSync(nomFontLocalPath).toString('base64');
  return `${nomFontInstalled}, url('data:font/otf;base64,${base64}') format('opentype')`;
}

/** @param {Record<string, string>} nomMap @param {Record<string, string>} caseSensitiveNomMap @param {NomVariant} variant */
function buildUserscript(nomMap, caseSensitiveNomMap, variant) {
  const updateUrl =
    variant.targetKey === 'nomLocalUserscript'
      ? repoPaths.localFileUrl(variant.targetKey)
      : repoPaths.releaseUrl(variant.targetKey);

  return renderRuntime(readRuntime('nom-ruby.runtime.js'), {
    __ZOOPDOG_NOM_MATCH_ENGINE__: fs.readFileSync(nomMatchEnginePath, 'utf8'),
    __ZOOPDOG_BORROWED__: fs.readFileSync(borrowedPath, 'utf8'),
    '{"__ZOOPDOG_HAN_VIET__": true}': jsonStringLiteral(readJson(repoPaths.absolute.hanVietReadings)),
    __ZOOPDOG_WORDS__: fs.readFileSync(wordsPath, 'utf8'),
    __ZOOPDOG_OVERLAY_LABELS__: readRuntime('overlay-labels.js'),
    __ZOOPDOG_USERSCRIPT_COMMON__: readRuntime('zd-userscript-common.js'),
    __ZOOPDOG_ADD_STYLE__: readRuntime('zd-add-style.js'),
    // Moved out of nom-ruby.runtime.js verbatim; each sits at its original position (docs/runtime-boundaries.md).
    __ZOOPDOG_NOM_FONT__: readRuntime('nom-ruby-font.js'),
    __ZOOPDOG_NOM_SCAN__: readRuntime('nom-ruby-scan.js'),
    __ZOOPDOG_NOM_ANNOTATE__: readRuntime('nom-ruby-annotate.js'),
    __ZOOPDOG_NOM_LIFECYCLE__: readRuntime('nom-ruby-lifecycle.js'),
    __ZOOPDOG_LOCAL_SITE_RULES__: JSON.stringify(
      readLocalSiteRules('nom-ruby', variant.targetKey === 'nomLocalUserscript')
    ),
    '{"__ZOOPDOG_NOM_MAP__": true}': jsonStringLiteral(nomMap),
    '{"__ZOOPDOG_CASE_SENSITIVE_NOM_MAP__": true}': jsonStringLiteral(caseSensitiveNomMap),
    __ZOOPDOG_ENTRY_COUNT__: Object.keys(nomMap).length,
    __ZOOPDOG_NAME_SUFFIX__: variant.nameSuffix,
    __ZOOPDOG_UPDATE_URL__: updateUrl,
    __ZOOPDOG_DOWNLOAD_URL__: updateUrl,
    "'__ZOOPDOG_NOM_FONT_SRC__'": JSON.stringify(nomFontSrcFor(variant)),
    // The real stamp is decided on write, by comparing this draft with the committed file.
    [VERSION_PLACEHOLDER]: PENDING_VERSION,
  });
}

// The full merge pipeline -- base dictionary, extracted MDX data, hand-maintained entries,
// then display order -- in one place so the userscript builder and Node-side tooling
// (scripts/nom-inspect.js and its tests) can never see two different Chu Nom maps for the
// same repository state.
function buildFullNomMap() {
  const userNomEntries = readUserNomEntries(userNomPath);
  const chunom = loadChunomLayer({ chunomPath, orderPath: userNomOrderPath, userEntries: userNomEntries });
  // chunom.org's words join the base dictionary in memory (nothing is written back): behind its own Nom forms, none twice
  const entries = readJson(sourcePath);
  chunom.fold(entries);
  const nomMap = buildNomMap(entries);

  if (fs.existsSync(extractedMdxPath)) {
    mergeExtractedNomMap(nomMap, readJson(extractedMdxPath));
  }

  mergeUserNomEntriesIntoNomMap(nomMap, userNomEntries);

  // Last, after every layer that can *add* a candidate: this one only reorders what they
  // produced, and the userscript renders candidate 0 as the ruby.
  applyUserNomOrderToNomMap(nomMap, chunom.orderRows, buildNomLines(entries));
  // `caseSensitive` rows never reach the hoist above (see user-nom-order.js). Their variants
  // are still pinned into the shared entry so the exact spelling stays matchable, and the
  // exact-spelling override map is built from the result -- see zd-nom-match.js.
  const userNomOrder = chunom.userOrderRows;
  pinCaseSensitiveVariantsIntoNomMap(nomMap, userNomOrder);
  // Before the names are read from it, so "Hoà" and "Hòa" have the same candidates behind the preferred one.
  joinToneTwinCandidates(nomMap, ownerLeads(userNomOrder, userNomEntries));
  const caseSensitiveNomMap = buildCaseSensitiveNomMap(nomMap, userNomOrder);

  // Last, so a misspelling reads exactly as the finished correct phrase does.
  forEachAlias(
    readMisspellings(),
    (key) => Object.hasOwn(nomMap, key),
    (wrong, rightKey) => {
      if (!Object.hasOwn(nomMap, wrong)) nomMap[wrong] = nomMap[rightKey];
    }
  );

  return { nomMap, caseSensitiveNomMap, userNomEntries, userNomOrder, chunomOrderCount: chunom.chunomOrderRows.length };
}

function main(argv = process.argv.slice(2)) {
  const localOnly = argv.includes('--local-only');
  const variants = localOnly ? VARIANTS.filter((variant) => variant.targetKey === 'nomLocalUserscript') : VARIANTS;
  const { nomMap, caseSensitiveNomMap, userNomEntries, userNomOrder, chunomOrderCount } = buildFullNomMap();

  for (const variant of variants) {
    const targetPath = repoPaths.absolute[variant.targetKey];
    const { version, changed } = writeVersionedUserscript(
      targetPath,
      buildUserscript(nomMap, caseSensitiveNomMap, variant)
    );

    console.log(`Wrote ${targetPath}`);
    console.log(`Version ${version}${changed ? ' (content changed)' : ' (unchanged)'}`);
  }

  console.log(`Embedded ${Object.keys(nomMap).length} dictionary entries`);
  if (fs.existsSync(extractedMdxPath)) {
    console.log(`Merged extracted MDX data from ${extractedMdxPath}`);
  }
  if (userNomEntries.length) {
    console.log(`Merged ${userNomEntries.length} user Nom entries from ${userNomPath}`);
  }
  if (chunomOrderCount) {
    console.log(`Applied ${chunomOrderCount} chunom.org standard-character order rows`);
  }
  if (userNomOrder.length) {
    console.log(`Applied ${userNomOrder.length} display-order rows from ${userNomOrderPath}`);
  }
  if (Object.keys(caseSensitiveNomMap).length) {
    console.log(`Embedded ${Object.keys(caseSensitiveNomMap).length} case-sensitive display-order overrides`);
  }
}

module.exports = {
  isEmbeddableTerm,
  extractNomCandidates,
  buildNomMap,
  buildNomLines,
  mergeExtractedNomMap,
  buildFullNomMap,
  buildUserscript,
  nomFontSrcFor,
  VARIANTS,
  main,
};

if (require.main === module) {
  main(process.argv.slice(2));
}
