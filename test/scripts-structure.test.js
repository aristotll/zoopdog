const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { makeRealBuildCopy } = require('./helpers/real-build-copy');
const { ensureUserscriptsBuilt } = require('./helpers/ensure-built');
const repoRoot = path.resolve(__dirname, '..');

ensureUserscriptsBuilt();
const scriptsDir = path.join(repoRoot, 'scripts');

function scriptFiles() {
  return fs
    .readdirSync(scriptsDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => path.relative(scriptsDir, path.join(entry.parentPath, entry.name)));
}

test('shared primitives are defined in exactly one place', () => {
  const forbidden = [
    { name: 'cleanText', pattern: /function\s+cleanText\s*\(|const\s+cleanText\s*=\s*function/ },
    { name: 'normalizeTerm', pattern: /function\s+normalizeTerm\s*\(|const\s+normalizeTerm\s*=\s*function/ },
    { name: 'stableUnique', pattern: /function\s+stableUnique\s*\(/ },
    { name: 'foldAccents', pattern: /function\s+foldAccents\s*\(/ },
    { name: 'isEmbeddableTerm', pattern: /function\s+isEmbeddableTerm\s*\(/ },
    { name: 'asTextArray', pattern: /function\s+asTextArray\s*\(/ },
    { name: 'splitCandidateText', pattern: /function\s+splitCandidateText\s*\(/ },
    { name: 'loadPlaywright', pattern: /function\s+loadPlaywright\s*\(/ },
    { name: 'parseCsv', pattern: /function\s+parseCsv\s*\(/ },
    { name: 'GM_SHIM', pattern: /\bGM_SHIM\s*=/ },
    { name: 'date pad', pattern: /\bpad\s*=\s*\(?[^)=]*\)?\s*=>\s*String\([^)]*\)\.padStart\(2/ },
  ];

  const offenders = [];
  for (const relative of scriptFiles()) {
    if (relative.startsWith(`lib${path.sep}`) || relative.startsWith('userscript' + path.sep)) {
      continue;
    }
    const source = fs.readFileSync(path.join(scriptsDir, relative), 'utf8');
    for (const { name, pattern } of forbidden) {
      if (pattern.test(source)) {
        offenders.push(`scripts/${relative} redefines ${name}`);
      }
    }
  }

  assert.deepEqual(offenders, [], 'shared primitives belong in scripts/lib/');
});

test('the CJK code-point range literal appears only in scripts/lib/cjk.js', () => {
  const rangePattern = /\\u3400-\\u4DBF|㐀-䶿/;
  const offenders = scriptFiles()
    .filter((relative) => relative !== `lib${path.sep}cjk.js`)
    .filter((relative) => rangePattern.test(fs.readFileSync(path.join(scriptsDir, relative), 'utf8')))
    // The extracted browser runtime is standalone code shipped to users; it cannot import
    // from scripts/lib, so it legitimately carries its own copy.
    .filter((relative) => !relative.startsWith(`userscript${path.sep}`));

  assert.deepEqual(offenders, []);
});

// A build or release output read by another step (dist/, the dictionary, the shards, canonical specs)
// must never be seen half-written, so scripts write through atomicWrite (scripts/lib/fsutil.js).
// Only fixtures of the test runners, which nothing else reads, may write in place.
test('scripts write files through atomicWrite, never a bare writeFileSync', () => {
  const allowed = new Set([`lib${path.sep}fsutil.js`, 'test-isolated.js']);
  const offenders = scriptFiles()
    .filter((relative) => !allowed.has(relative))
    .filter((relative) =>
      /\bfs\.writeFileSync\(|\bfs\.writeFile\(|\bfs\.promises\.writeFile\(/.test(
        fs.readFileSync(path.join(scriptsDir, relative), 'utf8')
      )
    )
    .map((relative) => `scripts/${relative}`);

  assert.deepEqual(offenders, []);
});

test('every executable script guards its command-line behaviour', () => {
  // A shebang is what marks a file as runnable; pure library modules have none and need no
  // guard. The import probe below is what proves neither kind acts on require().
  const executables = scriptFiles().filter((relative) =>
    fs.readFileSync(path.join(scriptsDir, relative), 'utf8').startsWith('#!')
  );

  assert.ok(executables.length >= 5, `expected the CLI scripts, found ${executables.length}`);

  const missing = executables.filter(
    (relative) => !/require\.main === module/.test(fs.readFileSync(path.join(scriptsDir, relative), 'utf8'))
  );

  assert.deepEqual(missing, [], 'executable scripts must not act on import');
});

test('importing any script performs no writes and spawns no process', () => {
  const probe = `
    const fs = require('node:fs');
    const cp = require('node:child_process');
    for (const name of ['writeFileSync', 'renameSync', 'unlinkSync', 'rmSync', 'appendFileSync']) {
      fs[name] = () => { throw new Error('import wrote a file via fs.' + name); };
    }
    for (const name of ['spawnSync', 'execSync', 'execFileSync', 'spawn', 'exec']) {
      cp[name] = () => { throw new Error('import spawned a process via child_process.' + name); };
    }
    for (const relative of process.argv.slice(1)) {
      require(relative);
    }
    console.log('clean');
  `;
  const probePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-probe-')), 'probe.js');
  fs.writeFileSync(probePath, probe);

  const targets = scriptFiles()
    .filter((relative) => !relative.startsWith(`userscript${path.sep}`))
    .map((relative) => path.join(scriptsDir, relative));

  const output = execFileSync(process.execPath, [probePath, ...targets], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  assert.match(output, /clean/);
});

test('builders assemble the runtime instead of inlining it', () => {
  for (const builder of ['build-nom-userscript.js', 'build-popupdict-userscript.js']) {
    const source = fs.readFileSync(path.join(scriptsDir, builder), 'utf8');
    assert.doesNotMatch(source, /==UserScript==/, `${builder} must not inline the userscript header`);
    assert.match(source, /readRuntime\(/, `${builder} reads its runtime from a source file`);
  }

  for (const runtime of ['nom-ruby.runtime.js', 'popupdict.runtime.js']) {
    const source = fs.readFileSync(path.join(scriptsDir, 'userscript', runtime), 'utf8');
    assert.match(source, /==UserScript==/);
    assert.doesNotMatch(
      source,
      /\\\\[sn]/,
      `${runtime} stores patterns as the browser sees them, with no doubled backslashes`
    );
    assert.doesNotThrow(
      () =>
        execFileSync(process.execPath, ['--check', path.join(scriptsDir, 'userscript', runtime)], { stdio: 'pipe' }),
      `${runtime} is syntax-checked as code`
    );
  }

  // popupdict-local.runtime.js is a fragment concatenated inside popupdict.runtime.js's IIFE
  // (see __ZOOPDOG_RUNTIME_SOURCES__), so it carries no header of its own -- wrap it in one to
  // check its syntax the same way as any other runtime source.
  const localFragmentPath = path.join(scriptsDir, 'userscript', 'popupdict-local.runtime.js');
  const localFragment = fs.readFileSync(localFragmentPath, 'utf8');
  assert.doesNotMatch(
    localFragment,
    /==UserScript==/,
    'popupdict-local.runtime.js is a fragment, not a standalone userscript'
  );
  const probePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-fragment-')), 'probe.js');
  fs.writeFileSync(probePath, `(function() {\n${localFragment}\n})();`);
  assert.doesNotThrow(
    () => execFileSync(process.execPath, ['--check', probePath], { stdio: 'pipe' }),
    'popupdict-local.runtime.js is syntax-checked as code'
  );

  // The popup-*.js files are fragments of the same IIFE, split out of popupdict.runtime.js, and the
  // local-*.js files listed here were split out of popupdict-local.runtime.js
  // (docs/runtime-boundaries.md): no userscript header, valid code once wrapped.
  for (const name of [
    'popup-report.js',
    'popup-targets.js',
    'popup-render.js',
    'popup-highlighter.js',
    'popup-result.js',
    'popup-nom-review.js',
    'local-server.js',
    'local-explored-engines.js',
    'local-explored-highlight.js',
    'local-requests.js',
    'local-form-helpers.js',
    'local-modal.js',
    'local-selection-bar.js',
    'local-nom-form.js',
    'local-nom-order-form.js',
    'local-modal-build.js',
    // Split out of nom-ruby.runtime.js and inlined by build-nom-userscript.js at placeholders.
    'nom-ruby-scan.js',
    'nom-ruby-annotate.js',
    'nom-ruby-lifecycle.js',
    // Split out of cjk-ruby.runtime.js and inlined by build-cjk-ruby-userscript.js at placeholders.
    ...Object.values(require('../scripts/build-cjk-ruby-userscript').FRAGMENTS),
  ]) {
    const fragment = fs.readFileSync(path.join(scriptsDir, 'userscript', name), 'utf8');
    assert.doesNotMatch(fragment, /==UserScript==/, `${name} is a fragment, not a standalone userscript`);
    fs.writeFileSync(probePath, `(function() {\n${fragment}\n})();`);
    assert.doesNotThrow(
      () => execFileSync(process.execPath, ['--check', probePath], { stdio: 'pipe' }),
      `${name} is syntax-checked as code`
    );
  }
});

test('every popup fragment on disk is concatenated by the popup builder', () => {
  const builder = fs.readFileSync(path.join(scriptsDir, 'build-popupdict-userscript.js'), 'utf8');
  const fragments = fs
    .readdirSync(path.join(scriptsDir, 'userscript'))
    .filter((name) => /^(local|popup)-.*\.js$/.test(name) || name === 'popupdict-local.runtime.js');
  assert.ok(fragments.length >= 20, 'the popup fragments are found');
  for (const name of fragments) {
    assert.equal(
      builder.split(`'scripts/userscript/${name}'`).length - 1,
      1,
      `${name} is listed exactly once in the popup builder's source lists`
    );
  }
});

test('every nom-ruby fragment is inlined by the nom builder at exactly one placeholder', () => {
  const builder = fs.readFileSync(path.join(scriptsDir, 'build-nom-userscript.js'), 'utf8');
  const runtime = fs.readFileSync(path.join(scriptsDir, 'userscript', 'nom-ruby.runtime.js'), 'utf8');
  const fragments = fs
    .readdirSync(path.join(scriptsDir, 'userscript'))
    .filter((name) => /^nom-ruby-.*\.js$/.test(name));
  assert.equal(fragments.length, 4);
  for (const name of fragments) {
    assert.equal(builder.split(`readRuntime('${name}')`).length - 1, 1, `${name} is read once by the nom builder`);
    assert.equal(
      runtime.split(`scripts/userscript/${name} =====`).length - 1,
      1,
      `${name} has one slot in the runtime`
    );
  }
});

test('every cjk-ruby fragment is inlined by the cjk builder at exactly one placeholder', () => {
  const { FRAGMENTS } = require('../scripts/build-cjk-ruby-userscript');
  const runtime = fs.readFileSync(path.join(scriptsDir, 'userscript', 'cjk-ruby.runtime.js'), 'utf8');
  const onDisk = fs.readdirSync(path.join(scriptsDir, 'userscript')).filter((name) => /^cjk-ruby-.*\.js$/.test(name));
  assert.deepEqual(Object.values(FRAGMENTS).sort(), onDisk.sort(), 'every cjk-ruby-*.js file is a listed fragment');
  for (const [placeholder, name] of Object.entries(FRAGMENTS)) {
    assert.equal(
      runtime.split(`// ===== scripts/userscript/${name} =====\n${placeholder}\n`).length - 1,
      1,
      `${name} has one slot in the runtime, under its marker`
    );
  }
  // Placeholders the builder fills per variant stay in the runtime, where a reader of the build looks for them.
  assert.match(runtime, /var LOCAL_SITE_RULES = __ZOOPDOG_LOCAL_SITE_RULES__;/);

  // The type check declares what the fragments read from the runtime (cjk-ruby-runtime.d.ts): each such
  // name must still be declared at the top of the runtime's IIFE, or the check vouches for a name that is gone.
  const declarations = fs.readFileSync(path.join(scriptsDir, 'userscript', 'cjk-ruby-runtime.d.ts'), 'utf8');
  const fromRuntime = [...declarations.matchAll(/^declare (?:var|function) ([\w$]+)/gm)]
    .map((match) => match[1])
    .filter((name) => !/^(?:GM_?\w*|ToJyutping|importScripts|__ZOOPDOG_\w+__)$/.test(name));
  assert.ok(fromRuntime.length >= 10, 'the runtime names are declared');
  for (const name of fromRuntime) {
    assert.match(
      runtime,
      new RegExp(`^    (?:var ${name} =|function ${name}\\()`, 'm'),
      `${name} is declared in cjk-ruby.runtime.js`
    );
  }
});

test('runtime placeholders must be replaced exactly once', () => {
  const { renderRuntime } = require('../scripts/lib/userscript');

  assert.equal(renderRuntime('var A = __X__;', { __X__: '1' }), 'var A = 1;');
  assert.throws(() => renderRuntime('var A = 1;', { __X__: '1' }), /exactly once, found 0/);
  assert.throws(() => renderRuntime('__X__ __X__', { __X__: '1' }), /exactly once, found 2/);
  assert.throws(() => renderRuntime('__ZOOPDOG_LEFTOVER__', {}), /Unreplaced runtime placeholder/);
});

test('an edit to a runtime source reaches the generated userscript', (t) => {
  const originalRuntime = fs.readFileSync(path.join(scriptsDir, 'userscript/nom-ruby.runtime.js'));
  const originalTarget = fs.readFileSync(path.join(repoRoot, 'zoopdog-nom-ruby.user.js'));

  const dir = makeRealBuildCopy(t, repoRoot);
  const runtimePath = path.join(dir, 'scripts/userscript/nom-ruby.runtime.js');
  const targetPath = path.join(dir, 'zoopdog-nom-ruby.user.js');
  const build = () => execFileSync(process.execPath, ['scripts/build-nom-userscript.js'], { cwd: dir, stdio: 'pipe' });
  // Seeded with the real current file so writeVersionedUserscript's version-continuity check
  // (it reads whatever is already at the target path) behaves exactly as a real in-place
  // rebuild would, without ever touching the original.
  fs.writeFileSync(targetPath, originalTarget);

  // The baseline is built from the same copy (same live Nôm data, same sources) without the probe, so the
  // comparison never depends on how fresh the committed generated file is: the repo's user Nôm entries change
  // whenever the reader server saves one, which used to fail this test on some runs.
  build();
  const original = fs.readFileSync(targetPath, 'utf8');

  const marker = '// zoopdog-runtime-edit-probe';
  fs.writeFileSync(runtimePath, `${marker}\n${originalRuntime.toString('utf8')}`);
  build();

  const {
    readUserscriptVersion,
    setUserscriptVersion,
    PENDING_VERSION,
    compareVersions,
  } = require('../scripts/lib/userscript');
  const rebuilt = fs.readFileSync(targetPath, 'utf8');
  assert.match(rebuilt, new RegExp(marker));
  assert.equal(
    setUserscriptVersion(rebuilt.replace(`${marker}\n`, ''), PENDING_VERSION),
    setUserscriptVersion(original, PENDING_VERSION),
    'the probe line and the version stamp are the only differences'
  );
  assert.ok(
    compareVersions(readUserscriptVersion(rebuilt), readUserscriptVersion(original)) > 0,
    'a changed runtime raises the version so installed copies update'
  );
});

test('generated userscripts declare a stamped version and their update location', () => {
  const repoPaths = require('../scripts/lib/paths');
  const { readUserscriptVersion, PENDING_VERSION } = require('../scripts/lib/userscript');

  for (const key of ['nomUserscript', 'popupUserscript']) {
    const source = fs.readFileSync(path.join(repoRoot, repoPaths.relative[key]), 'utf8');
    const url = repoPaths.releaseUrl(key);
    const version = readUserscriptVersion(source);

    assert.ok(version && version !== PENDING_VERSION, `${key} carries a real @version`);
    assert.match(source, new RegExp(`^// @updateURL\\s+${url}$`, 'm'));
    assert.match(source, new RegExp(`^// @downloadURL\\s+${url}$`, 'm'));
  }
});

test('the -local userscripts carry local-mode grants and update from their own file, not github', () => {
  const repoPaths = require('../scripts/lib/paths');
  const { readUserscriptVersion, PENDING_VERSION } = require('../scripts/lib/userscript');

  for (const builder of ['scripts/build-nom-userscript.js', 'scripts/build-popupdict-userscript.js']) {
    execFileSync(process.execPath, [builder], { cwd: repoRoot, stdio: 'pipe' });
  }

  for (const [mainKey, localKey] of [
    ['nomUserscript', 'nomLocalUserscript'],
    ['popupUserscript', 'popupLocalUserscript'],
  ]) {
    const mainSource = fs.readFileSync(repoPaths.absolute[mainKey], 'utf8');
    const localSource = fs.readFileSync(repoPaths.absolute[localKey], 'utf8');
    const localUrl = repoPaths.localFileUrl(localKey);
    const localVersion = readUserscriptVersion(localSource);

    assert.ok(localVersion && localVersion !== PENDING_VERSION, `${localKey} carries a real @version`);
    assert.match(localSource, /^\/\/ @name\s+.+\(Local\)$/m, `${localKey} names itself distinctly`);
    assert.doesNotMatch(mainSource, /\(Local\)/, `${mainKey} does not carry the -local suffix`);
    assert.match(localSource, new RegExp(`^// @updateURL\\s+${localUrl.replace(/\//g, '\\/')}$`, 'm'));
    assert.match(localSource, new RegExp(`^// @downloadURL\\s+${localUrl.replace(/\//g, '\\/')}$`, 'm'));
    assert.doesNotMatch(
      mainSource,
      new RegExp(localUrl.replace(/\//g, '\\/')),
      `${mainKey} never points at a local file:// URL`
    );
  }

  const popupLocalSource = fs.readFileSync(repoPaths.absolute.popupLocalUserscript, 'utf8');
  const popupMainSource = fs.readFileSync(repoPaths.absolute.popupUserscript, 'utf8');

  assert.match(
    popupLocalSource,
    /@grant\s+GM_xmlhttpRequest/,
    'popupdict-local grants GM_xmlhttpRequest for local mode'
  );
  assert.match(popupLocalSource, /@connect\s+127\.0\.0\.1/);
  assert.match(popupLocalSource, /function zooRenderLocalActions/, 'popupdict-local inlines the local-mode runtime');
  assert.doesNotMatch(
    popupMainSource,
    /GM_xmlhttpRequest/,
    'the github-hosted popupdict never asks for the local-mode grant'
  );
  assert.doesNotMatch(
    popupMainSource,
    /function zooRenderLocalActions/,
    'the github-hosted popupdict never inlines the local-mode runtime'
  );
});

test('both generated userscripts rebuild byte-identically', (t) => {
  const relativeTargets = ['zoopdog-nom-ruby.user.js', 'zoopdog-popupdict.user.js'];
  const before = relativeTargets.map((relative) => fs.readFileSync(path.join(repoRoot, relative)));

  const dir = makeRealBuildCopy(t, repoRoot);
  // Seeded with the real current files so writeVersionedUserscript's version-continuity check
  // (it reads whatever is already at the target path) behaves exactly as a real in-place
  // rebuild would, without ever touching the originals.
  relativeTargets.forEach((relative, index) => {
    fs.writeFileSync(path.join(dir, relative), before[index]);
  });

  for (const builder of ['scripts/build-nom-userscript.js', 'scripts/build-popupdict-userscript.js']) {
    execFileSync(process.execPath, [builder], { cwd: dir, stdio: 'pipe' });
  }

  relativeTargets.forEach((relative, index) => {
    assert.ok(fs.readFileSync(path.join(dir, relative)).equals(before[index]), `${relative} changed`);
  });
});

// Browser-facing sources: the extension content script, the website page script, and the
// userscript runtime. Third-party bundles under lib/ are excluded — they are not ours to edit.
function browserSources() {
  const roots = [
    { dir: path.join(repoRoot, 'js'), label: 'js' },
    { dir: path.join(repoRoot, 'zd-extension/js'), label: 'zd-extension/js' },
    { dir: path.join(repoRoot, 'scripts/userscript'), label: 'scripts/userscript' },
  ];

  const files = [];
  for (const { dir, label } of roots) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.js')) {
        continue;
      }
      files.push({ relative: `${label}/${entry.name}`, absolute: path.join(dir, entry.name) });
    }
  }
  return files;
}

test('the Vietnamese word primitives are defined in exactly one browser source', () => {
  const definitions = [
    { name: 'ZD_WORD_CHAR_RE', pattern: /(?:const|var|let)\s+ZD_WORD_CHAR_RE\s*=/ },
    { name: 'zdIsWordChar', pattern: /function\s+zdIsWordChar\s*\(|(?:const|var|let)\s+zdIsWordChar\s*=/ },
    {
      name: 'getWordAndContext',
      pattern: /function\s+getWordAndContext\s*\(|(?:const|var|let)\s+getWordAndContext\s*=/,
    },
    {
      name: 'generateCandidates',
      pattern: /function\s+generateCandidates\s*\(|(?:const|var|let)\s+generateCandidates\s*=/,
    },
    { name: 'mouseInRects', pattern: /function\s+mouseInRects\s*\(|(?:const|var|let)\s+mouseInRects\s*=/ },
    { name: 'zdNextTextNode', pattern: /function\s+zdNextTextNode\s*\(|(?:const|var|let)\s+zdNextTextNode\s*=/ },
    {
      name: 'zdContainerBoundary',
      pattern: /function\s+zdContainerBoundary\s*\(|(?:const|var|let)\s+zdContainerBoundary\s*=/,
    },
    {
      name: 'zdGatherFollowingContext',
      pattern: /function\s+zdGatherFollowingContext\s*\(|(?:const|var|let)\s+zdGatherFollowingContext\s*=/,
    },
  ];

  const sites = new Map(definitions.map(({ name }) => [name, []]));
  for (const { relative, absolute } of browserSources()) {
    const source = fs.readFileSync(absolute, 'utf8');
    for (const { name, pattern } of definitions) {
      if (pattern.test(source)) {
        sites.get(name).push(relative);
      }
    }
  }

  for (const [name, found] of sites) {
    assert.deepEqual(
      found,
      ['zd-extension/js/zd-words.js'],
      `${name} must be defined only in the shared source, found in: ${found.join(', ') || '(nowhere)'}`
    );
  }
});

test('no browser source carries a second copy of the word character class', () => {
  // Compared by code-point set, not by text. Other Vietnamese classes legitimately exist for
  // other jobs — the Nom ruby runtime matches digits and combining marks as well — and this
  // check must flag only a literal that means the same thing as the shared one.
  const expand = (body) => {
    const points = new Set();
    for (let i = 0; i < body.length; i++) {
      if (body[i + 1] === '-' && body[i + 2] && body[i] !== '\\') {
        for (let code = body.codePointAt(i); code <= body.codePointAt(i + 2); code++) {
          points.add(String.fromCodePoint(code));
        }
        i += 2;
        continue;
      }
      points.add(body[i]);
    }
    return points;
  };
  const sameSet = (a, b) => a.size === b.size && [...a].every((ch) => b.has(ch));

  const shared = require('../zd-extension/js/zd-words').ZD_WORD_CHAR_RE;
  const sharedSet = expand(shared.source.replace(/^\[|\]$/g, ''));

  const offenders = [];
  for (const { relative, absolute } of browserSources()) {
    if (relative === 'zd-extension/js/zd-words.js') {
      continue;
    }
    const source = fs.readFileSync(absolute, 'utf8');
    for (const match of source.matchAll(/\/\[([^\]]{40,})\]\/[a-z]*/g)) {
      if (sameSet(expand(match[1]), sharedSet)) {
        offenders.push(relative);
      }
    }
  }

  assert.deepEqual(offenders, [], 'the word character class lives only in zd-extension/js/zd-words.js');
});

// A file consumes the shared primitives if it calls one of them without declaring it. Load
// order matters for every such file, not just the obvious one: highlighter.js called the old
// global from a script the manifest happens to list last, and nothing caught it.
const SHARED_NAMES = [
  'zdIsWordChar',
  'getWordAndContext',
  'generateCandidates',
  'mouseInRects',
  'zdNextTextNode',
  'zdContainerBoundary',
];

function sharedConsumers() {
  return browserSources()
    .filter(({ relative }) => relative !== 'zd-extension/js/zd-words.js')
    .filter(({ absolute }) => {
      const source = fs.readFileSync(absolute, 'utf8');
      return SHARED_NAMES.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(source));
    })
    .map(({ relative }) => relative);
}

test('no browser source calls the retired global word character class', () => {
  const offenders = browserSources()
    .filter(({ absolute }) => {
      const source = fs.readFileSync(absolute, 'utf8');
      // `.match(chars)` / `.test(chars)` against a global that no longer exists. A local
      // `var chars = ...` for something unrelated is fine.
      return /\.(?:match|test)\(chars\)/.test(source);
    })
    .map(({ relative }) => relative);

  assert.deepEqual(offenders, [], 'use zdIsWordChar from zd-extension/js/zd-words.js instead of a global `chars`');
});

test('the website loads the shared primitives before every script that uses them', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'popupdict.pug'), 'utf8');
  const shared = source.indexOf('zd-extension/js/zd-words.js');
  assert.notEqual(shared, -1, 'popupdict.pug loads the shared source');

  for (const relative of sharedConsumers()) {
    if (!relative.startsWith('zd-extension/js/')) {
      continue;
    }
    const position = source.indexOf(relative);
    if (position === -1) {
      continue; // not loaded by this page; nothing to order
    }
    assert.ok(shared < position, `zd-words.js must precede ${relative} in popupdict.pug`);
  }
});

test('the website page loads the shared primitives before every script that uses them', () => {
  const consumers = sharedConsumers().map((relative) => relative.replace(/^zd-extension\/js\//, 'zd-extension/js/'));

  for (const file of ['popupdict.pug', 'popupdict.html']) {
    const source = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    const shared = source.indexOf('zd-extension/js/zd-words.js');
    assert.notEqual(shared, -1, `${file} references the shared source`);

    for (const consumer of consumers) {
      const position = source.indexOf(consumer);
      if (position === -1) {
        continue; // this page does not load that consumer
      }
      assert.ok(shared < position, `${file} loads zd-words.js before ${consumer}`);
    }
  }
});

test('the popup userscript builder inlines the shared primitives ahead of its runtime', () => {
  const builder = fs.readFileSync(path.join(repoRoot, 'scripts/build-popupdict-userscript.js'), 'utf8');
  assert.match(
    builder,
    /'zd-extension\/js\/zd-words\.js'/,
    'the builder lists the shared source among its runtime sources'
  );

  const generated = fs.readFileSync(path.join(repoRoot, 'zoopdog-popupdict.user.js'), 'utf8');
  const definition = generated.indexOf('function getWordAndContext');
  const call = generated.indexOf('origin = getWordAndContext(');

  assert.notEqual(definition, -1, 'the generated userscript carries the shared definition');
  assert.notEqual(call, -1, 'the generated userscript still calls it');
  assert.ok(definition < call, 'the definition is inlined before the call site');
});
