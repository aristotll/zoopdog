#!/usr/bin/env node
// `make check-ruby-browsers`: the cases of scripts/ruby-browser/cases.js for nom-ruby and cjk-ruby in real engines. WebKit is
// the Mac's own (compiled runner, kept in ~/Library/Caches/zoopdog); Chromium runs when Playwright can be found (NODE_PATH). `make stay-webkit` is the
// companion for Stay's content world on an emulated iPhone.
// `--root <checkout>` checks the scripts of another checkout, e.g. a worktree of an older commit.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');
const { atomicWrite } = require('./lib/fsutil');
const { loadPlaywright } = require('./lib/playwright');
const { rubyPages } = require('./ruby-browser/pages');

/** @typedef {{name: string, url: string, html: string}} Page */

/** @param {Page[]} pages @returns {Record<string, string>} page name -> its result */
function inWebKit(pages) {
  const source = path.join(__dirname, 'ruby-browser/webkit.swift');
  const hash = createHash('sha256').update(fs.readFileSync(source)).digest('hex').slice(0, 12);
  const runner = path.join(os.homedir(), 'Library/Caches/zoopdog', `webkit-runner-${hash}`);
  if (!fs.existsSync(runner)) {
    fs.mkdirSync(path.dirname(runner), { recursive: true });
    execFileSync('swiftc', ['-O', source, '-o', runner], { stdio: 'inherit' });
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zd-ruby-'));
  try {
    const file = path.join(dir, 'pages.json');
    atomicWrite(file, JSON.stringify(pages));
    const lines = execFileSync(runner, [file], { encoding: 'utf8' }).trim().split('\n');
    return Object.fromEntries(lines.map((line) => JSON.parse(line)).map(({ name, result }) => [name, result]));
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

/** @param {Page[]} pages @param {any} chromium */
async function inChromium(pages, chromium) {
  const browser = await chromium.launch();
  try {
    /** @type {Record<string, string>} */
    const results = {};
    for (const { name, url, html } of pages) {
      const page = await browser.newPage();
      await page.route('**/*', (/** @type {any} */ route) =>
        route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()
      );
      await page.goto(url);
      results[name] = await page.waitForFunction('window.__result', null, { timeout: 45000 }).then(
        (/** @type {any} */ handle) => handle.jsonValue(),
        () => ''
      );
      await page.close();
    }
    return results;
  } finally {
    await browser.close();
  }
}

/** @param {string} engine @param {Record<string, string>} results @returns {number} how many cases failed */
function printCases(engine, results) {
  let failed = 0;
  for (const [page, text] of Object.entries(results)) {
    const cases = text ? JSON.parse(text) : { 'the page answered in time': { ok: false } };
    for (const [name, { ok, seen }] of Object.entries(cases)) {
      if (!ok) failed++;
      const detail = ok && !/freeze/.test(name) ? '' : `  ${JSON.stringify(seen)}`;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${engine} ${page}: ${name}${detail}`);
    }
  }
  return failed;
}

async function main(argv = process.argv.slice(2)) {
  const at = argv.indexOf('--root');
  const pages = rubyPages({ layout: true, root: at < 0 ? undefined : path.resolve(argv[at + 1]) });
  let failed = 0;
  if (process.platform === 'darwin') failed += printCases('WebKit', inWebKit(pages));
  else console.log('WebKit: skipped, it needs a Mac.');
  const playwright = loadPlaywright();
  if (!playwright)
    console.log('Chromium: skipped, Playwright was not found (NODE_PATH may name a node_modules that has it).');
  if (playwright) failed += printCases('Chromium', await inChromium(pages, playwright.chromium));
  if (failed) process.exitCode = 1;
}

if (require.main === module) main();
