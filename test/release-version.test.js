'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseReleaseVersion, stampReleaseAssets } = require('../scripts/release-userscripts');
const { readUserscriptVersion, compareVersions } = require('../scripts/lib/userscript');

const template = '// ==UserScript==\n// @name test\n// @version 2020.01.01\n// ==/UserScript==\nconsole.log(1);\n';

test('release versions advance from published metadata on clean builds', () => {
  const day = '2026.10.28';
  const first = chooseReleaseVersion(['2026.10.27', '2026.10.27.3'], day);
  const second = chooseReleaseVersion([first, first], day);
  assert.equal(first, '2026.10.28');
  assert.equal(second, '2026.10.28.1');
  assert.ok(compareVersions(second, first) > 0);
  assert.equal(chooseReleaseVersion([first, first], day), second);
  assert.throws(() => chooseReleaseVersion([second], day, first), /newer/);
  assert.throws(() => chooseReleaseVersion([second], day, second), /newer/);
  assert.throws(() => chooseReleaseVersion([], day), /published/i);
  assert.throws(() => chooseReleaseVersion(['bad'], day), /version/i);
});

test('release stamping is deterministic and preserves script content', () => {
  const assets = [
    { name: 'a.user.js', source: template },
    { name: 'b.user.js', source: template },
  ];
  const first = stampReleaseAssets(assets, '2026.10.28.1');
  assert.deepEqual(first, stampReleaseAssets(assets, '2026.10.28.1'));
  assert.equal(readUserscriptVersion(first[0].source), '2026.10.28.1');
  assert.ok(first[0].source.endsWith('console.log(1);\n'));
});

test('published versions come from assets of one selected latest release', () => {
  const { readPublishedRelease } = require('../scripts/release-userscripts');
  const calls = [];
  const fakeGh = (args) => {
    calls.push(args);
    if (args[0] === 'view') return JSON.stringify({ tagName: 'release-42' });
    return template.replace('2020.01.01', args.includes('a.user.js') ? '2026.10.28.1' : '2026.10.28.2');
  };
  const result = readPublishedRelease(['a.user.js', 'b.user.js'], fakeGh);
  assert.deepEqual(result, { tag: 'release-42', versions: ['2026.10.28.1', '2026.10.28.2'] });
  assert.ok(calls.slice(1).every((args) => args[1] === 'release-42'));
  assert.throws(
    () =>
      readPublishedRelease(['a.user.js'], () => {
        throw new Error('offline');
      }),
    /offline/
  );
});

test('release preflight rejects mismatched dictionary generations and invalid metadata', () => {
  const crypto = require('node:crypto');
  const { validateDictionaryPair } = require('../scripts/release-userscripts');
  const payload = '[{"key":"bạn","headwords":["bạn"],"en":[]}]';
  const { METADATA_SCHEMA_VERSION } = require('../scripts/build-extension-vnedict-json');
  const metadata = {
    schemaVersion: METADATA_SCHEMA_VERSION,
    revision: crypto.createHash('sha256').update(payload).digest('hex'),
    entryCount: 1,
  };
  assert.doesNotThrow(() => validateDictionaryPair(payload, JSON.stringify(metadata)));
  assert.throws(() => validateDictionaryPair(payload + ' ', JSON.stringify(metadata)), /revision/i);
  assert.throws(() => validateDictionaryPair(payload, JSON.stringify({ ...metadata, entryCount: 2 })), /count/i);
  assert.throws(() => validateDictionaryPair(payload, JSON.stringify({ ...metadata, schemaVersion: 99 })), /schema/i);
});

test('release preflight validates revision-specific payload name', () => {
  const { buildMetadata } = require('../scripts/build-extension-vnedict-json');
  const { validateDictionaryPair } = require('../scripts/release-userscripts');
  const payload = '[{"key":"bạn","headwords":["bạn"],"en":[]}]';
  const metadata = buildMetadata(payload);
  assert.doesNotThrow(() => validateDictionaryPair(payload, JSON.stringify(metadata)));
  assert.throws(
    () => validateDictionaryPair(payload, JSON.stringify({ ...metadata, payload: '../other.json' })),
    /payload/i
  );
});

test('dry-run preflights and stamps a complete release using mocked GitHub metadata', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const { buildMetadata } = require('../scripts/build-extension-vnedict-json');
  const { verifyReleaseManifest } = require('../scripts/lib/release-manifest');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-release-dry-'));
  const previousCompanion = process.env.BOOK_TRANSLATOR_DIR;
  try {
    fs.cpSync(path.join(__dirname, '../scripts'), path.join(root, 'scripts'), { recursive: true });
    fs.symlinkSync(path.join(__dirname, '../node_modules'), path.join(root, 'node_modules'), 'dir');
    for (const dir of ['dist', 'bin', 'zd-extension/js', 'zd-extension/db_src'])
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
    fs.writeFileSync(path.join(root, 'zd-extension/js/zd-words.js'), '');
    fs.writeFileSync(path.join(root, 'zd-extension/js/zd-nom-match.js'), '');
    fs.writeFileSync(path.join(root, 'zd-extension/js/zd-borrowed.js'), '');
    const companion = path.join(root, 'companion');
    fs.mkdirSync(path.join(companion, 'memory'), { recursive: true });
    fs.writeFileSync(path.join(companion, 'memory/japanese_loanword_learned.csv'), 'katakana,english\nテスト,test\n');
    process.env.BOOK_TRANSLATOR_DIR = companion;
    for (const name of ['zoopdog-nom-ruby.user.js', 'zoopdog-popupdict.user.js', 'zoopdog-cjk-ruby.user.js'])
      fs.writeFileSync(path.join(root, 'dist', name), template);
    const payload = '[{"key":"bạn","headwords":["bạn"],"en":[]}]';
    const metadata = buildMetadata(payload);
    fs.writeFileSync(path.join(root, 'zd-extension/db_src/vnedict2.json'), JSON.stringify([{ vn: 'bạn', en: [] }]));
    fs.writeFileSync(path.join(root, 'zd-extension/js/vnedict.json'), payload);
    fs.writeFileSync(path.join(root, 'zd-extension/js', metadata.payload), payload);
    fs.writeFileSync(path.join(root, 'zd-extension/js/vnedict.meta.json'), JSON.stringify(metadata));
    const gh = path.join(root, 'bin/gh');
    fs.writeFileSync(
      gh,
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$EVENTS"\ncase "$2" in\nview) printf \'{"tagName":"published"}\';;\ndownload) printf \'// ==UserScript==\\n// @version 2026.10.27\\n// ==/UserScript==\\n\';;\n*) exit 2;;\nesac\n'
    );
    fs.chmodSync(gh, 0o755);
    const git = path.join(root, 'bin/git');
    fs.writeFileSync(git, '#!/bin/sh\nprintf "abcdef\\n"\n');
    fs.chmodSync(git, 0o755);
    const events = path.join(root, 'events');
    const env = {
      ...process.env,
      PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
      EVENTS: events,
      RELEASE_VERSION: '2026.10.28.2',
    };
    const capture = spawnSync(process.execPath, ['scripts/release-inputs.js'], { cwd: root, env, encoding: 'utf8' });
    assert.equal(capture.status, 0, capture.stdout + capture.stderr);
    const result = spawnSync(process.execPath, ['scripts/release-userscripts.js', '--dry-run'], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(
      fs.readFileSync(events, 'utf8'),
      /^(release (view|download) [^\n]+\n)+$/u,
      'dry run makes only read-only release queries and never acquires a lock'
    );
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/zoopdog-release-manifest.json'), 'utf8'));
    assert.equal(manifest.commit, 'abcdef');
    assert.equal(manifest.assets['dist/zoopdog-nom-ruby.user.js'].version, '2026.10.28.2');
    assert.ok(manifest.assets[`zd-extension/js/${metadata.payload}`]);
    assert.ok(manifest.assets['zd-extension/db_src/vnedict2.json']);
    assert.doesNotThrow(() => verifyReleaseManifest(root, manifest));
    fs.writeFileSync(path.join(root, 'zd-extension/db_src', 'changed.json'), '{}');
    const changed = spawnSync(process.execPath, ['scripts/release-userscripts.js', '--dry-run'], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    assert.notEqual(changed.status, 0);
    assert.match(changed.stderr, /inputs changed/i);
  } finally {
    if (previousCompanion === undefined) delete process.env.BOOK_TRANSLATOR_DIR;
    else process.env.BOOK_TRANSLATOR_DIR = previousCompanion;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('release rejects a version outside a complete userscript metadata header', () => {
  const { validateUserscriptHeader } = require('../scripts/release-userscripts');
  assert.equal(validateUserscriptHeader(template), '2020.01.01');
  assert.throws(() => validateUserscriptHeader('// @version 2020.01.01\nconsole.log(1)'), /header/i);
  assert.throws(
    () => validateUserscriptHeader('// ==UserScript==\n// ==/UserScript==\n// @version 2020.01.01\n'),
    /version/i
  );
  assert.throws(() => validateUserscriptHeader('// ==UserScript==\n// @version 2020.01.01\n'), /header/i);
});

test('semantically equivalent version strings reserve the same unique tag', () => {
  const { releaseTag } = require('../scripts/release-userscripts');
  assert.equal(releaseTag('2026.10.08'), 'userscripts-v2026.10.8');
  assert.equal(releaseTag('2026.10.8.00'), releaseTag('2026.10.08'));
  assert.notEqual(releaseTag('2026.10.8.1'), releaseTag('2026.10.8'));
  assert.throws(() => releaseTag('1.10000000000000000'), /numeric userscript version/);
});

function makePublishFixture(changes = {}) {
  const { publishRelease } = require('../scripts/release-userscripts');
  const commit = 'a'.repeat(40);
  const refs = new Map(),
    calls = [];
  const base = {
    repo: 'example/repo',
    version: '2026.12.08',
    commit,
    files: ['dist/asset.js'],
    notes: 'version note',
    previousTag: 'old',
    checkAssets() {},
    lock: { assertOwned() {}, beginPublication() {} },
  };
  const fixture = {
    refs,
    calls,
    latest: 'old',
    api(args) {
      calls.push(['api', ...args]);
      if (args[1] === 'POST') {
        assert.equal(args[2], 'repos/example/repo/git/refs');
        const ref = args[4].slice('ref='.length);
        assert.match(ref, /^refs\/tags\/userscripts-v2026\.12\.8$/u);
        assert.equal(args[6], 'sha=' + commit);
        // Reentrant second writer can start after the first's latest check, but only
        // this atomic operation may claim the version. There is still one latest release.
        if (refs.has(ref)) throw new Error('Reference already exists');
        refs.set(ref, changes.wrongCommit ? 'b'.repeat(40) : commit);
        if (fixture.interleave) fixture.interleave();
        return '{}';
      }
      assert.equal(args[2], 'repos/example/repo/git/ref/tags/userscripts-v2026.12.8');
      const ref = 'refs/tags/userscripts-v2026.12.8';
      return JSON.stringify({ ref, object: { type: 'commit', sha: refs.get(ref) } });
    },
    gh(args) {
      calls.push(['release', ...args]);
      if (args[0] === 'view') return JSON.stringify({ tagName: fixture.latest });
      if (args[0] === 'create' && changes.advanceLatest) fixture.latest = 'newer';
      if (args[0] === 'edit') fixture.latest = args[1];
      if (args[0] === 'create' && changes.moveTag) refs.set('refs/tags/userscripts-v2026.12.8', 'b'.repeat(40));
      return '';
    },
    publish(opts = {}) {
      return publishRelease({ ...base, api: fixture.api, gh: fixture.gh, ...opts });
    },
  };
  return fixture;
}

test('two publishers that saw the same latest cannot reserve equal versions even for the same commit', () => {
  const f = makePublishFixture();
  f.interleave = () => assert.throws(() => f.publish({ version: '2026.12.8.0' }), /could not reserve/i);
  const tag = f.publish();
  assert.equal(tag, 'userscripts-v2026.12.8');
  assert.equal(f.refs.size, 1);
  const writes = f.calls.filter((call) => call[0] === 'release' && call[1] !== 'view');
  assert.deepEqual(writes, [
    ['release', 'create', tag, 'dist/asset.js', '--title', tag, '--notes', 'version note', '--verify-tag', '--draft'],
    ['release', 'edit', tag, '--draft=false', '--latest'],
  ]);
});

test('a wrong claim is never drafted and a moved claim is never published', () => {
  const f = makePublishFixture({ wrongCommit: true });
  assert.throws(() => f.publish(), /manifest commit/);
  assert.ok(f.calls.every((call) => call[0] !== 'release' || call[1] === 'view'));
  const moved = makePublishFixture({ moveTag: true });
  assert.throws(() => moved.publish(), /manifest commit/);
  assert.ok(moved.calls.some((call) => call[1] === 'create'));
  assert.ok(!moved.calls.some((call) => call[1] === 'edit'));
});

test('a newer latest release leaves the prepared release as a draft', () => {
  const f = makePublishFixture({ advanceLatest: true });
  assert.throws(() => f.publish(), /latest release changed/i);
  assert.ok(f.calls.some((call) => call[1] === 'create'));
  assert.ok(!f.calls.some((call) => call[1] === 'edit'));
  assert.ok(!f.calls.some((call) => call.includes('DELETE')));
});

test('release target and tag verification derive from the same GitHub origin', () => {
  const { githubOriginRepository } = require('../scripts/release-userscripts');
  for (const remote of [
    'https://github.com/example/fork.git',
    'ssh://git@github.com/example/fork.git',
    'git@github.com:example/fork.git',
  ]) {
    assert.equal(githubOriginRepository(remote), 'example/fork');
  }
  assert.throws(() => githubOriginRepository('https://example.org/example/fork.git'), /GitHub/u);
});

test('release uploads immutable staging bytes and refuses a changed or differently stamped asset', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const { withStagedAssets } = require('../scripts/release-userscripts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-stage-test-'));
  try {
    const asset = 'demo.user.js';
    const local = path.join(root, asset);
    fs.writeFileSync(local, template);
    const manifest = {
      assets: {
        [asset]: {
          bytes: Buffer.byteLength(template),
          sha256: crypto.createHash('sha256').update(template).digest('hex'),
        },
      },
    };
    assert.throws(
      () =>
        withStagedAssets(root, manifest, '2020.1.2', () => {
          assert.fail('the different version must not be staged');
        }),
      /different version/
    );
    let uploaded;
    withStagedAssets(root, manifest, '2020.01.01', ([file, manifestFile]) => {
      assert.notEqual(file, local);
      fs.writeFileSync(local, 'replacement during draft upload');
      assert.equal(fs.readFileSync(file, 'utf8'), template);
      assert.deepEqual(JSON.parse(fs.readFileSync(manifestFile, 'utf8')), manifest);
      uploaded = file;
    });
    assert.equal(fs.existsSync(uploaded), false, 'temporary staging was removed');
    assert.throws(
      () =>
        withStagedAssets(root, manifest, '2020.01.01', () => {
          assert.fail('the changed bytes must not be staged');
        }),
      /changed while preparing upload/
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('release pruning picks the userscripts-* releases beyond the newest N, never the latest or another tag', () => {
  const { selectReleasesToPrune } = require('../scripts/release-userscripts');
  const { DICTIONARY_SOURCE } = require('../scripts/fetch-dictionary');
  const at = (day) => `2026-${day}T00:00:00Z`;
  const releases = [
    { tagName: 'userscripts-20261201-090000', publishedAt: at('12-01') },
    // Text order would put v2026.12.9 after v2026.12.20: only the date orders them.
    { tagName: 'userscripts-v2026.12.9', publishedAt: at('12-09') },
    { tagName: 'userscripts-v2026.12.20.1', publishedAt: at('12-21'), isLatest: true },
    { tagName: 'userscripts-v2026.12.20', publishedAt: at('12-20') },
    { tagName: 'archive-2026', publishedAt: at('01-01') },
    { tagName: 'userscripts-20261102-235959', publishedAt: at('11-02') },
    { tagName: DICTIONARY_SOURCE.tag, publishedAt: at('12-06') },
    { tagName: 'userscripts-2026-bad', publishedAt: at('01-01') },
    { tagName: 'userscripts-v2026.1.1', publishedAt: at('01-01'), isDraft: true },
  ];
  assert.deepEqual(selectReleasesToPrune(releases, 2), [
    'userscripts-v2026.12.9',
    'userscripts-20261201-090000',
    'userscripts-20261102-235959',
  ]);
  assert.deepEqual(selectReleasesToPrune(releases, 5), ['userscripts-20261102-235959']);
  assert.deepEqual(selectReleasesToPrune(releases, 6), []);
  for (let keep = 1; keep <= releases.length; keep++) {
    const chosen = selectReleasesToPrune(releases, keep);
    for (const kept of [DICTIONARY_SOURCE.tag, 'userscripts-v2026.12.20.1', 'archive-2026', 'userscripts-2026-bad'])
      assert.ok(!chosen.includes(kept), `${kept} survives --keep ${keep}`);
  }
  // an older release marked latest (a re-pointed latest) is kept even beyond N
  const repointed = releases.map((release) => ({ ...release, isLatest: release.tagName.endsWith('235959') }));
  assert.ok(!selectReleasesToPrune(repointed, 1).includes('userscripts-20261102-235959'));
  assert.throws(() => selectReleasesToPrune([{ tagName: 'userscripts-v2026.12.1' }], 1), /no publication date/);
  assert.throws(() => selectReleasesToPrune(releases, 0), /at least 1/);
});

test('release pruning parses --keep, defaults to 5, and deletes only with --apply', () => {
  const { parseKeep, pruneOldReleases } = require('../scripts/release-userscripts');
  assert.equal(parseKeep([]), 5);
  assert.equal(parseKeep(['--prune', '--keep', '3']), 3);
  assert.equal(parseKeep(['--keep=7']), 7);
  assert.throws(() => parseKeep(['--keep']), /needs a number/);
  assert.throws(() => parseKeep(['--keep', 'all']), /needs a number/);

  const list = JSON.stringify(
    ['20261214-101500', '20261213-000000', '20261212-000000', '20261211-000000'].map((stamp, i) => ({
      tagName: `userscripts-${stamp}`,
      publishedAt: `2026-12-${14 - i}T00:00:00Z`,
      isLatest: i === 0,
    }))
  );
  for (const apply of [false, true]) {
    const calls = [];
    const lines = [];
    const gh = (args) => {
      calls.push(args);
      return args[0] === 'list' ? list : '';
    };
    const tags = pruneOldReleases({ keep: 2, apply, gh, log: (line) => lines.push(line) });
    assert.deepEqual(tags, ['userscripts-20261212-000000', 'userscripts-20261211-000000']);
    assert.deepEqual(calls[0], ['list', '--limit', '1000', '--json', 'tagName,isLatest,isDraft,publishedAt']);
    if (apply) {
      assert.deepEqual(
        calls.slice(1),
        tags.map((tag) => ['delete', tag, '--yes', '--cleanup-tag'])
      );
      assert.match(lines.join('\n'), /deleted userscripts-20261211-000000/);
    } else {
      assert.equal(calls.length, 1, 'a dry run only lists');
      assert.match(lines.join('\n'), /dry run; --apply deletes them[\s\S]*would delete userscripts-20261212-000000/);
    }
  }
});

test('ensureCommitPushed pushes a commit that is not on the remote, once, and leaves a pushed one alone', () => {
  const { ensureCommitPushed } = require('../scripts/release-userscripts');
  const run = (remoteBranches, branch) => {
    const calls = [];
    const git = (args) => {
      calls.push(args.join(' '));
      if (args[0] === 'branch' && args[1] === '-r') return remoteBranches;
      if (args[0] === 'branch') return branch;
      return '';
    };
    const pushed = ensureCommitPushed('.', git);
    return { pushed, calls };
  };
  assert.deepEqual(run('  origin/main\n', 'main\n'), {
    pushed: false,
    calls: ['fetch --quiet origin', 'branch -r --contains HEAD'],
  });
  const local = run('', 'main\n');
  assert.equal(local.pushed, true);
  assert.equal(local.calls.at(-1), 'push origin HEAD');
  assert.throws(() => run('', ''), /detached/u);
});
