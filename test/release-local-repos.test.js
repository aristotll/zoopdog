const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {localRepos, releaseLocalRepos} = require('../scripts/release-local-repos');

const quiet = () => {};
const present = () => true;

test('defaults to the sibling book-translator checkout; ZOOPDOG_LOCAL_REPOS replaces it', () => {
  assert.deepEqual(localRepos({}, '/w/zoopdog'), ['/w/book-translator']);
  assert.deepEqual(localRepos({ZOOPDOG_LOCAL_REPOS: ['/a', '/b'].join(path.delimiter)}, '/w/zoopdog'), ['/a', '/b']);
  assert.deepEqual(localRepos({ZOOPDOG_LOCAL_REPOS: ''}, '/w/zoopdog'), []);
});

test('runs make data-publish in each present repository and passes DRY_RUN on', () => {
  const calls = [];
  const run = (dir, args) => { calls.push([dir, args]); return 0; };
  const result = releaseLocalRepos({env: {}, root: '/w/zoopdog', exists: present, run, log: quiet});
  assert.deepEqual(calls, [['/w/book-translator', ['data-publish']]]);
  assert.deepEqual(result.published, ['/w/book-translator']);
  releaseLocalRepos({env: {}, root: '/w/zoopdog', dryRun: true, exists: present, run, log: quiet});
  assert.deepEqual(calls[1][1], ['data-publish', 'DRY_RUN=1']);
});

test('a missing checkout is skipped, SKIP_LOCAL_REPOS skips all, a failing publish is reported', () => {
  const run = () => { throw new Error('must not run'); };
  assert.deepEqual(releaseLocalRepos({env: {}, root: '/w/zoopdog', exists: () => false, run, log: quiet}).skipped, ['/w/book-translator']);
  assert.deepEqual(releaseLocalRepos({env: {SKIP_LOCAL_REPOS: '1'}, root: '/w/zoopdog', exists: present, run, log: quiet}),
    {published: [], skipped: [], failed: []});
  assert.deepEqual(releaseLocalRepos({env: {}, root: '/w/zoopdog', exists: present, run: () => 1, log: quiet}).failed, ['/w/book-translator']);
});
