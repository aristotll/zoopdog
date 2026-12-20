'use strict';

// `make nom-annotate TEXT=...` and `make nom-popup TERM=...` hand their value to
// scripts/nom-inspect.js. The value is the user's text (quotes, backticks and `$` included), so it
// must arrive as one argument, byte for byte, and never be read by a shell.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function withMockNode(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-make-inspect-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const mock = path.join(dir, 'node-mock');
  const args = path.join(dir, 'args');
  // One argument per line, so a value split into several words shows as several lines.
  fs.writeFileSync(mock, `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${args}"\n`);
  fs.chmodSync(mock, 0o755);
  const make = (/** @type {string[]} */ makeArgs, env = {}) => {
    if (fs.existsSync(args)) fs.rmSync(args);
    const result = spawnSync('make', ['--no-print-directory', ...makeArgs, `NODE=${mock}`], {
      cwd: root,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });
    return { ...result, args: fs.existsSync(args) ? fs.readFileSync(args, 'utf8').split('\n').slice(0, -1) : null };
  };
  return make;
}

const HOSTILE = 'nói "xin chào" `echo pwned` $(echo pwned) $$HOME \'x\'';

test('make nom-annotate passes TEXT through verbatim, unread by the shell', (t) => {
  const make = withMockNode(t);
  const result = make(['nom-annotate', `TEXT=${HOSTILE}`]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.args, ['scripts/nom-inspect.js', 'annotate', HOSTILE]);
});

test('make nom-popup passes TERM through verbatim, unread by the shell', (t) => {
  const make = withMockNode(t);
  const result = make(['nom-popup', `TERM=${HOSTILE}`]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.args, ['scripts/nom-inspect.js', 'popup', HOSTILE]);
});

test('make nom-popup without TERM= does not look up the terminal type', (t) => {
  const make = withMockNode(t);
  const result = make(['nom-popup'], { TERM: 'xterm-256color' });
  assert.notEqual(result.status, 0);
  assert.equal(result.args, null, 'nom-inspect.js must not run');
  assert.match(result.stderr, /TERM is required/);
});

test('make nom-annotate without TEXT stops before running anything', (t) => {
  const make = withMockNode(t);
  const result = make(['nom-annotate'], { TEXT: '' });
  assert.notEqual(result.status, 0);
  assert.equal(result.args, null);
  assert.match(result.stderr, /TEXT is required/);
});
