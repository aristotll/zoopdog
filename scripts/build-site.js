#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
// @ts-ignore -- pug ships no type declarations, and none are installed.
const pug = require('pug');
// @ts-ignore -- nor does stylus.
const stylus = require('stylus');
const {atomicWrite} = require('./lib/fsutil');
// The Look registry (docs/look.md): look-picker.pug lists its looks as the picker's options.
const {LOOKS} = require('../zd-extension/js/zd-look.js');

/** @typedef {{source: string, output: string, type: string, pretty?: boolean}} SiteInput */

/** @type {SiteInput[]} */
const pages = ['index', 'popupdict', 'pronunciation', 'homophones', 'pronguide', 'workspace']
  .map(name => ({source: `${name}.pug`, output: `${name}.html`, type: 'pug'}));
pages.push({source: 'zd-extension/frame.pug', output: 'zd-extension/frame.html', type: 'pug', pretty: true});
// css/look.styl imports its css/look-<id>.styl partials (docs/look.md); only look.css is written.
// css/workspace is the Workspace's own sheet (docs/2026-12-19-free-layout-shell-plan.md).
const styles = ['css/style', 'css/pronunciation', 'css/look', 'css/workspace', 'zd-extension/css/zoopdog',
  'zd-extension/css/zoopdog-frame', 'zd-extension/css/zd-pron']
  .map(name => ({source: `${name}.styl`, output: `${name}.css`, type: 'stylus'}));

/** @param {{root?: string, inputs?: SiteInput[], check?: boolean}} [options] */
async function buildSite({root = path.resolve(__dirname, '..'), inputs = [...pages, ...styles], check = false} = {}) {
  const differences = [];
  for (const input of inputs) {
    const source = path.join(root, input.source);
    const destination = path.join(root, input.output);
    let output;
    if (input.type === 'pug') {
      output = pug.renderFile(source, {pretty: Boolean(input.pretty), looks: LOOKS});
    } else if (input.type === 'stylus') {
      output = await new Promise((resolve, reject) => {
        stylus(fs.readFileSync(source, 'utf8')).set('filename', source).render((/** @type {Error | null} */ error, /** @type {string} */ css) => error ? reject(error) : resolve(css));
      });
    } else throw new Error(`Unknown input type: ${input.type}`);
    if (check) {
      if (!fs.existsSync(destination) || fs.readFileSync(destination, 'utf8') !== output) differences.push(input.output);
    } else {
      atomicWrite(destination, output);
    }
  }
  return differences;
}

async function main(argv = process.argv.slice(2)) {
  const check = argv.includes('--check');
  const selected = argv.includes('--pages') ? pages : argv.includes('--styles') ? styles : [...pages, ...styles];
  const differences = await buildSite({inputs: selected, check});
  if (differences.length) {
    console.error(`Generated files differ: ${differences.join(', ')}`);
    process.exitCode = 1;
  } else console.log(check ? 'Generated files match.' : 'Generated files written.');
}

module.exports = {buildSite, main};
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
