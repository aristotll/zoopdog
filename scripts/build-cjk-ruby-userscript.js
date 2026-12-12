#!/usr/bin/env node

// Builds the CJK Ruby userscript (Jyutping + katakana, replacing the separate Jyutping and Katakana Terminator scripts) in its two variants, like the nom-ruby and popup
// builders: the github-hosted release build (updates from the latest GitHub Release) and the
// never-committed (Local) build that updates from its own file on this machine
// (`--local-only`, see docs/build.md). The source is scripts/userscript/cjk-ruby.runtime.js, with the
// cjk-ruby-*.js fragments (FRAGMENTS) inlined at their placeholders inside its IIFE.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const repoPaths = require('./lib/paths');
const {
  readRuntime,
  renderRuntime,
  readLocalSiteRules,
  PENDING_VERSION,
  VERSION_PLACEHOLDER,
  writeVersionedUserscript,
  jsonStringLiteral
} = require('./lib/userscript');

// The English of katakana words that book-translator has learned (memory/japanese_loanword_learned.csv) is built
// into the script, in every variant. There is ONE copy of that file, in book-translator; this repository reads it
// from the sibling checkout (BOOK_TRANSLATOR_DIR overrides ../book-translator) and fails loudly when it is missing.

/** @param {string} text */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function jaLoanwordsPath() {
  return path.join(
    process.env.BOOK_TRANSLATOR_DIR || path.join(repoPaths.rootDir, '..', 'book-translator'),
    'memory', 'japanese_loanword_learned.csv'
  );
}

function readJaLoanwords() {
  const file = jaLoanwordsPath();
  if (!fs.existsSync(file)) {
    throw new Error(`${file} not found: check out book-translator beside this repository or set BOOK_TRANSLATOR_DIR`);
  }
  const [header = [], ...rows] = parseCsv(fs.readFileSync(file, 'utf8'));
  // Columns are read by header name: book-translator owns the file and may add or reorder columns.
  const names = header.map((name, index) => (index === 0 ? name.replace(/^\uFEFF/, '') : name).trim());
  /** @param {string} name */
  const column = (name) => {
    const index = names.indexOf(name);
    if (index < 0) throw new Error(`${file}: no "${name}" column in the header (found: ${names.join(', ') || 'none'})`);
    return index;
  };
  const katakanaColumn = column('katakana');
  const englishColumn = column('english');
  /** @type {Record<string, string>} */
  const words = {};
  for (const row of rows) {
    const katakana = row[katakanaColumn];
    const english = row[englishColumn];
    if (katakana && english) words[katakana] = english;
  }
  return words;
}

// Groups moved out of cjk-ruby.runtime.js verbatim, inlined where they used to sit (docs/runtime-boundaries.md).
// They come first in the replacements: cjk-ruby-translate.js carries __ZOOPDOG_JA_LOANWORDS__, filled after.
const FRAGMENTS = {
  '__ZOOPDOG_CJK_TRANSPORT__': 'cjk-ruby-transport.js',
  '__ZOOPDOG_CJK_ENDPOINTS__': 'cjk-ruby-endpoints.js',
  '__ZOOPDOG_CJK_JYUTPING__': 'cjk-ruby-jyutping.js',
  '__ZOOPDOG_CJK_LABEL_STORE__': 'cjk-ruby-label-store.js',
  '__ZOOPDOG_CJK_TRANSLATE__': 'cjk-ruby-translate.js',
  '__ZOOPDOG_CJK_DOM__': 'cjk-ruby-dom.js'
};

const VARIANTS = [
  {targetKey: 'cjkRubyUserscript', nameSuffix: '', localMode: false},
  {targetKey: 'cjkRubyLocalUserscript', nameSuffix: ' (Local)', localMode: true}
];

/** @param {{targetKey: string, nameSuffix: string, localMode: boolean}} variant @param {Record<string, string>} [loanwords] */
function buildUserscript(variant, loanwords) {
  const updateUrl = variant.localMode
    ? repoPaths.localFileUrl(variant.targetKey)
    : repoPaths.releaseUrl(variant.targetKey);

  // The suffix decorates every localized @name, so it legitimately occurs more than once.
  const source = readRuntime('cjk-ruby.runtime.js')
    .split('__ZOOPDOG_NAME_SUFFIX__').join(variant.nameSuffix);

  /** @type {Record<string, string>} */
  const fragments = {};
  for (const [placeholder, name] of Object.entries(FRAGMENTS)) fragments[placeholder] = readRuntime(name);

  return renderRuntime(source, {
    ...fragments,
    '__ZOOPDOG_OVERLAY_LABELS__': readRuntime('overlay-labels.js'),
    '__ZOOPDOG_USERSCRIPT_COMMON__': readRuntime('zd-userscript-common.js'),
    '__ZOOPDOG_JA_LOANWORDS__': jsonStringLiteral(loanwords === undefined ? readJaLoanwords() : loanwords),
    '__ZOOPDOG_LOCAL_CONNECT__': variant.localMode ? '\n// @connect     127.0.0.1' : '',
    '__ZOOPDOG_LOCAL_SITE_RULES__': JSON.stringify(readLocalSiteRules('cjk-ruby', variant.localMode)),
    '__ZOOPDOG_UPDATE_URL__': updateUrl,
    '__ZOOPDOG_DOWNLOAD_URL__': updateUrl,
    [VERSION_PLACEHOLDER]: PENDING_VERSION
  });
}

function main(argv = process.argv.slice(2)) {
  const variants = argv.includes('--local-only')
    ? VARIANTS.filter((variant) => variant.localMode)
    : VARIANTS;

  for (const variant of variants) {
    const targetPath = repoPaths.absolute[variant.targetKey];
    const {version, changed} = writeVersionedUserscript(targetPath, buildUserscript(variant));
    console.log(`Wrote ${targetPath}`);
    console.log(`Version ${version}${changed ? ' (content changed)' : ' (unchanged)'}`);
  }
}

module.exports = {VARIANTS, FRAGMENTS, buildUserscript, main, parseCsv, readJaLoanwords, jaLoanwordsPath};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(/** @type {Error} */ (error).message);
    process.exit(1);
  }
}
