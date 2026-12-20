const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { localRepos, releaseLocalRepos } = require('../scripts/release-local-repos');

const quiet = () => {};
const present = () => true;

test('defaults to the sibling book-translator checkout; ZOOPDOG_LOCAL_REPOS replaces it', () => {
  assert.deepEqual(localRepos({}, '/w/zoopdog'), ['/w/book-translator']);
  assert.deepEqual(localRepos({ ZOOPDOG_LOCAL_REPOS: ['/a', '/b'].join(path.delimiter) }, '/w/zoopdog'), ['/a', '/b']);
  assert.deepEqual(localRepos({ ZOOPDOG_LOCAL_REPOS: '' }, '/w/zoopdog'), []);
});

test('runs make data-publish in each present repository and passes DRY_RUN on', () => {
  const calls = [];
  const run = (dir, args) => {
    calls.push([dir, args]);
    return 0;
  };
  const result = releaseLocalRepos({ env: {}, root: '/w/zoopdog', exists: present, run, log: quiet });
  assert.deepEqual(calls, [['/w/book-translator', ['data-publish']]]);
  assert.deepEqual(result.published, ['/w/book-translator']);
  releaseLocalRepos({
    env: { SKIP_LOCAL_REPOS: '0' },
    root: '/w/zoopdog',
    dryRun: true,
    exists: present,
    run,
    log: quiet,
  });
  assert.deepEqual(calls[1][1], ['data-publish', 'DRY_RUN=1']);
});

test('a missing checkout is skipped, SKIP_LOCAL_REPOS skips all, a failing publish is reported', () => {
  const run = () => {
    throw new Error('must not run');
  };
  assert.deepEqual(releaseLocalRepos({ env: {}, root: '/w/zoopdog', exists: () => false, run, log: quiet }).skipped, [
    '/w/book-translator',
  ]);
  assert.deepEqual(
    releaseLocalRepos({ env: { SKIP_LOCAL_REPOS: '1' }, root: '/w/zoopdog', exists: present, run, log: quiet }),
    { published: [], skipped: [], failed: [] }
  );
  assert.deepEqual(
    releaseLocalRepos({ env: {}, root: '/w/zoopdog', exists: present, run: () => 1, log: quiet }).failed,
    ['/w/book-translator']
  );
});

test('make separates public release and explicit sibling publication', () => {
  const recipe = (...targets) =>
    execFileSync('make', ['-n', ...targets], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });
  const publicOnly = recipe('release-userscripts', 'PUBLISH_LOCAL_REPOS=0', 'SKIP_LOCAL_REPOS=0', 'DRY_RUN=1');
  assert.match(publicOnly, /scripts\/release-userscripts\.js --dry-run/);
  assert.doesNotMatch(publicOnly, /scripts\/release-local-repos\.js/);
  const both = recipe('release-userscripts', 'PUBLISH_LOCAL_REPOS=1', 'SKIP_LOCAL_REPOS=0', 'DRY_RUN=1');
  assert.match(both, /scripts\/release-local-repos\.js --dry-run/);
  const localOnly = recipe('release-local-repos', 'DRY_RUN=true');
  assert.match(localOnly, /scripts\/release-local-repos\.js --dry-run/);
  assert.doesNotMatch(localOnly, /scripts\/release-userscripts\.js/);
});
