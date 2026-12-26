'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { commitForRelease } = require('../scripts/release-commit');

test('release commits tracked and untracked changes as newrelease, and nothing when clean', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-commit-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  try {
    git('init', '--quiet');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    fs.writeFileSync(path.join(dir, '.gitignore'), 'ignored\n');
    fs.writeFileSync(path.join(dir, 'tracked'), 'one\n');
    git('add', '--all');
    git('commit', '--quiet', '--message', 'base');

    assert.equal(commitForRelease(dir), false);
    assert.equal(git('log', '-1', '--format=%s'), 'base');

    fs.writeFileSync(path.join(dir, 'tracked'), 'two\n');
    fs.writeFileSync(path.join(dir, 'untracked'), 'new\n');
    fs.writeFileSync(path.join(dir, 'ignored'), 'private\n');
    assert.equal(commitForRelease(dir), true);
    assert.equal(git('log', '-1', '--format=%s'), 'newrelease');
    assert.equal(git('status', '--porcelain'), '');
    assert.deepEqual(git('ls-files').split('\n'), ['.gitignore', 'tracked', 'untracked']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
