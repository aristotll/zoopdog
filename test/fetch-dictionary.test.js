'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { fetchDictionary: fetchReal } = require('../scripts/fetch-dictionary');

// No test touches the network: HTTPS "fails" unless the test gives its own, so the gh fallback is what runs.
const offline = () => {
  throw new Error('offline');
};
const fetchDictionary = (options) => fetchReal({ https: offline, ...options });

const fixture = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-fetch-dict-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'vnedict2.json');
};
const sourceFor = (body) => ({
  repository: 'aristotll/zoopdog',
  tag: 'userscripts-test',
  sha256: createHash('sha256').update(body).digest('hex'),
});
const publish = (body, source) => (args) => {
  assert.equal(args[0], 'download');
  assert.equal(args[1], source.tag, 'the GitHub release tag is explicit');
  assert.equal(args[args.indexOf('--repo') + 1], source.repository, 'forks also use the pinned upstream');
  fs.writeFileSync(path.join(args[args.indexOf('--dir') + 1], 'vnedict2.json'), body);
  return '';
};
const rows = (vn) => JSON.stringify([{ vn, en: [] }]);

test('an existing dictionary is left alone and nothing is downloaded', (t) => {
  const target = fixture(t);
  fs.writeFileSync(target, rows('local'));
  assert.equal(fetchDictionary({ target, gh: () => assert.fail('must not call gh') }), 'present');
  assert.equal(fs.readFileSync(target, 'utf8'), rows('local'));
});

test('a missing dictionary is restored from the pinned release; force replaces a local one', (t) => {
  const target = fixture(t);
  for (const [vn, force] of [
    ['a', false],
    ['b', true],
  ]) {
    const body = rows(vn);
    const source = sourceFor(body);
    assert.equal(fetchDictionary({ target, force, source, gh: publish(body, source) }), 'downloaded');
    assert.equal(fs.readFileSync(target, 'utf8'), body);
  }
});

test('missing, changed, or malformed release assets cannot replace unpublished local data', (t) => {
  const target = fixture(t);
  const local = rows('local');
  fs.writeFileSync(target, local);
  const official = sourceFor(rows('a'));
  assert.throws(
    () => fetchDictionary({ target, force: true, source: official, gh: () => '' }),
    /no vnedict2.json asset/
  );
  assert.throws(
    () => fetchDictionary({ target, force: true, source: official, gh: publish(rows('other'), official) }),
    /pinned SHA-256/
  );
  const malformed = JSON.stringify([{ vn: 'a', en: [] }, null]);
  const source = sourceFor(malformed);
  assert.throws(
    () => fetchDictionary({ target, force: true, source, gh: publish(malformed, source) }),
    /not a dictionary/
  );
  assert.equal(fs.readFileSync(target, 'utf8'), local);
});

test('HTTPS is asked first and gh only when it fails; the pinned hash decides either way', (t) => {
  const target = fixture(t);
  const body = rows('a');
  const source = sourceFor(body);
  const https = (from, file) => {
    assert.deepEqual([from.repository, from.tag], [source.repository, source.tag]);
    fs.writeFileSync(file, body);
  };
  assert.equal(fetchReal({ target, source, https, gh: () => assert.fail('gh is not needed') }), 'downloaded');
  assert.equal(fs.readFileSync(target, 'utf8'), body);
  fs.rmSync(target);

  const warnings = [];
  t.mock.method(console, 'warn', (line) => warnings.push(line));
  const partial = (_from, file) => {
    fs.writeFileSync(file, 'half');
    throw Object.assign(new Error('Command failed'), { stderr: 'curl: (22) 403\n' });
  };
  assert.equal(fetchReal({ target, source, https: partial, gh: publish(body, source) }), 'downloaded');
  assert.match(warnings[0], /curl: \(22\) 403.*trying gh/, 'the reason is said');
  fs.rmSync(target);

  // A wrong file is refused, not replaced by a second opinion from gh.
  const other = (_from, file) => fs.writeFileSync(file, rows('other'));
  assert.throws(() => fetchReal({ target, source, https: other, gh: () => assert.fail('no gh') }), /pinned SHA-256/);
  assert.equal(fs.existsSync(target), false);
});

test('make fetch-dictionary only passes --force for FORCE=1', () => {
  const targets = ['', '0', '0 1', '1'];
  for (const value of targets) {
    const recipe = execFileSync('make', ['-n', 'fetch-dictionary', 'FORCE=' + value], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });
    assert.equal(recipe.includes('--force'), value === '1', recipe);
  }
});

test('a local dictionary created during download wins unless FORCE was chosen', (t) => {
  const target = fixture(t);
  const local = rows('new local');
  const downloaded = rows('from release');
  const source = sourceFor(downloaded);
  const gh = (args) => {
    fs.writeFileSync(target, local);
    return publish(downloaded, source)(args);
  };
  assert.equal(fetchDictionary({ target, source, gh }), 'present');
  assert.equal(fs.readFileSync(target, 'utf8'), local);
});
