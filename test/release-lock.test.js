'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { LOCK_REF, LOCK_TAG, withPublishLock } = require('../scripts/lib/release-lock');
const {
  chooseReleaseVersion,
  publishRelease,
  readPublishedRelease,
  releaseTag,
} = require('../scripts/release-userscripts');

function makePublishHost() {
  const repo = 'example/repo';
  const git = `repos/${repo}/git`;
  const commit = 'a'.repeat(40);
  const refs = new Map(),
    drafts = new Set(),
    versions = new Map([['initial', '2026.12.07']]);
  const markers = new Map();
  const events = [];
  const hooks = {};
  let latest = 'initial';
  const emit = (publisher, event, data) => {
    events.push({ publisher, event, data });
    if (hooks[event]) hooks[event](publisher, data);
  };

  function publish(publisher, requested) {
    const api = ([option, method, url, ...args], input) => {
      assert.equal(option, '--method');
      const response = (data) => JSON.stringify(data);
      const refReply = (ref) => {
        const sha = refs.get(ref);
        if (!sha) throw new Error('missing ref');
        return { ref, object: { type: ref === LOCK_REF ? 'tag' : 'commit', sha } };
      };
      if (method === 'POST' && url === `${git}/tags`) {
        assert.deepEqual(args, ['--input', '-']);
        const marker = JSON.parse(input);
        assert.equal(marker.tag, LOCK_TAG);
        assert.equal(marker.type, 'commit');
        assert.equal(marker.object, commit);
        const sha = createHash('sha1').update(input).digest('hex');
        markers.set(sha, marker);
        emit(publisher, 'marker', sha);
        return response({ ...marker, sha, object: { type: 'commit', sha: commit } });
      }
      if (method === 'POST' && url === `${git}/refs`) {
        const ref = args[1].slice('ref='.length);
        const sha = args[3].slice('sha='.length);
        assert.deepEqual(args, ['--raw-field', `ref=${ref}`, '--raw-field', `sha=${sha}`]);
        if (ref === LOCK_REF) assert.ok(markers.has(sha));
        emit(publisher, 'claim attempted', ref);
        if (refs.has(ref)) throw new Error('Reference already exists');
        refs.set(ref, sha);
        emit(publisher, ref === LOCK_REF ? 'locked' : 'version claimed', sha);
        return response(refReply(ref));
      }
      if (method === 'GET' && url.startsWith(`${git}/ref/`)) {
        const ref = 'refs/' + url.slice(`${git}/ref/`.length);
        emit(publisher, 'ref read', ref);
        return response(refReply(ref));
      }
      assert.equal(method, 'DELETE');
      assert.equal(url, `${git}/refs/tags/${LOCK_TAG}`, 'automatic deletion targets only the owner lock');
      emit(publisher, 'delete requested', refs.get(LOCK_REF));
      refs.delete(LOCK_REF);
      emit(publisher, 'delete acknowledged', null);
      return '';
    };
    const gh = ([action, tag, ...args]) => {
      assert.ok(refs.has(LOCK_REF), 'every release read and write is inside the lock');
      if (action === 'view') {
        emit(publisher, 'latest read', latest);
        return JSON.stringify({ tagName: latest, assets: [{ name: 'demo.user.js' }] });
      }
      if (action === 'download') {
        emit(publisher, 'download', tag);
        return `// ==UserScript==\n// @version ${versions.get(tag)}\n// ==/UserScript==\n`;
      }
      if (action === 'create') {
        assert.ok(args.includes('--draft'));
        drafts.add(tag);
        versions.set(tag, requested);
        emit(publisher, 'draft uploaded', tag);
        return '';
      }
      assert.equal(action, 'edit');
      assert.ok(drafts.has(tag));
      emit(publisher, 'promotion requested', tag);
      drafts.delete(tag);
      latest = tag;
      emit(publisher, 'promotion acknowledged', tag);
      return '';
    };
    return withPublishLock({ repo, commit, api }, (lock) => {
      const previous = readPublishedRelease(['demo.user.js'], gh);
      const version = chooseReleaseVersion(previous.versions, '2026.12.08', requested);
      return publishRelease({
        repo,
        commit,
        api,
        gh,
        lock,
        previousTag: previous.tag,
        version,
        files: ['dist/demo.user.js'],
        notes: version,
        checkAssets() {
          emit(publisher, 'verified local assets');
        },
      });
    });
  }

  return {
    publish,
    refs,
    drafts,
    markers,
    events,
    hooks,
    get latest() {
      return latest;
    },
  };
}

for (const [label, first, second] of [
  ['same numeric version', '2026.12.08', '2026.12.8.0'],
  ['different versions', '2026.12.08.2', '2026.12.08.1'],
]) {
  test(`one repository lock serializes ${label} even after the last prepromotion version check`, () => {
    const f = makePublishHost();
    f.hooks['promotion requested'] = (publisher) => {
      if (publisher === 'first') {
        assert.equal(f.latest, 'initial');
        assert.throws(() => f.publish('contender', second), /Could not confirm acquisition/);
      }
    };
    assert.equal(f.publish('first', first), releaseTag(first));
    assert.equal(f.latest, releaseTag(first));
    // The losing publisher never reads or mutates releases; the lock also distinguishes
    // two writers on the same source commit, rather than accepting the commit as identity.
    assert.deepEqual(
      f.events.filter((event) => event.publisher === 'contender').map(({ event }) => event),
      ['marker', 'claim attempted']
    );
    assert.equal(f.markers.size, 2);
    assert.ok(!f.refs.has(LOCK_REF));
    assert.throws(() => f.publish('later contender', second), /must be newer/);
    assert.ok(!f.refs.has(LOCK_REF), 'definite preflight failures leave no lock');
  });
}

test('the publisher acquires before reading latest and releases after reading back the promoted tag', () => {
  const f = makePublishHost();
  const tag = f.publish('owner', '2026.12.08');
  const events = f.events.map(({ event }) => event);
  assert.ok(events.indexOf('locked') < events.indexOf('latest read'));
  assert.ok(events.indexOf('promotion acknowledged') < events.lastIndexOf('latest read'));
  assert.ok(events.lastIndexOf('latest read') < events.indexOf('delete requested'));
  assert.equal(f.latest, tag);
  assert.ok(!f.refs.has(LOCK_REF));
});

test('a lock acquired by the server but with a lost acknowledgement never publishes or unlocks', () => {
  const f = makePublishHost();
  f.hooks.locked = () => {
    throw new Error('connection reset after lock creation');
  };
  assert.throws(() => f.publish('uncertain', '2026.12.08'), /Could not confirm acquisition/);
  assert.deepEqual([...f.refs.keys()], [LOCK_REF]);
  assert.equal(f.latest, 'initial');
  assert.ok(!f.events.some(({ event }) => event === 'latest read' || event === 'delete requested'));
  delete f.hooks.locked;
  assert.throws(() => f.publish('contender', '2026.12.09'), /Could not confirm acquisition/);
});

test('read-only preflight failure clears its own lock without ever claiming a release version', () => {
  const f = makePublishHost();
  f.hooks['verified local assets'] = () => {
    throw new Error('local inputs changed');
  };
  assert.throws(() => f.publish('owner', '2026.12.08'), /local inputs changed/);
  assert.deepEqual([...f.refs.keys()], []);
  assert.equal(f.events.filter(({ event }) => event === 'delete requested').length, 1);
  assert.ok(!f.events.some(({ event }) => event === 'version claimed'));
});

test('an interruption after creating a draft leaves a stale lock for manual inspection', () => {
  const f = makePublishHost();
  f.hooks['draft uploaded'] = () => {
    throw new Error('child process exited on SIGTERM');
  };
  assert.throws(() => f.publish('interrupted', '2026.12.08'), /was not removed.*SIGTERM/);
  const held = f.refs.get(LOCK_REF);
  assert.ok(held);
  assert.ok(f.drafts.has(releaseTag('2026.12.08')));
  assert.equal(f.latest, 'initial');
  assert.throws(() => f.publish('still blocked', '2026.12.09'), /Could not confirm acquisition/);
  assert.equal(f.refs.get(LOCK_REF), held);
  assert.ok(!f.events.some(({ event }) => event === 'delete requested'));
  // Simulate a human verifying the stopped publisher and removing ONLY the stale lock.
  delete f.hooks['draft uploaded'];
  f.refs.delete(LOCK_REF);
  assert.equal(f.publish('recovered', '2026.12.09'), releaseTag('2026.12.09'));
  assert.ok(f.drafts.has(releaseTag('2026.12.08')), 'recovery does not rewrite a draft or version tag');
});

test('an acknowledged promotion without reliable latest readback retains the lock', () => {
  const f = makePublishHost();
  let edited = false;
  f.hooks['promotion acknowledged'] = () => {
    edited = true;
  };
  f.hooks['latest read'] = () => {
    if (edited) throw new Error('latest query unavailable');
  };
  assert.throws(() => f.publish('owner', '2026.12.08'), /was not removed.*latest query unavailable/);
  assert.equal(f.latest, releaseTag('2026.12.08'), 'GitHub may already have published');
  assert.ok(f.refs.has(LOCK_REF));
  assert.ok(!f.events.some(({ event }) => event === 'delete requested'));
});

test('a replaced marker halts before promotion and is never deleted by the old publisher', () => {
  const f = makePublishHost();
  const newOwner = 'b'.repeat(40);
  f.hooks['draft uploaded'] = () => f.refs.set(LOCK_REF, newOwner);
  assert.throws(() => f.publish('old owner', '2026.12.08'), /does not match this publisher/);
  assert.equal(f.latest, 'initial');
  assert.equal(f.refs.get(LOCK_REF), newOwner);
  assert.ok(!f.events.some(({ event }) => event === 'promotion requested' || event === 'delete requested'));
});

test('a lost lock deletion acknowledgement never deletes a successor even if the first deletion succeeded', () => {
  const f = makePublishHost();
  let successor;
  f.hooks['delete acknowledged'] = (publisher) => {
    assert.equal(publisher, 'original');
    f.hooks['draft uploaded'] = (name) => {
      assert.equal(name, 'successor');
      throw new Error('draft status unknown');
    };
    assert.throws(() => f.publish('successor', '2026.12.09'), /was not removed/);
    successor = f.refs.get(LOCK_REF);
    throw new Error('connection reset after delete');
  };
  assert.throws(() => f.publish('original', '2026.12.08'), /cleanup .*unconfirmed.*Do not retry deletion/i);
  assert.ok(successor);
  assert.equal(f.refs.get(LOCK_REF), successor);
  assert.equal(f.latest, releaseTag('2026.12.08'));
  assert.equal(f.events.filter(({ event }) => event === 'delete requested').length, 1);
});
