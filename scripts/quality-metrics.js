#!/usr/bin/env node
'use strict';

// Prints the code-quality counts the 2026-12-12 quality pass tracks
// (docs/2026-12-12-quality-pass-plan.md), so a later pass can rerun them:
//
//   node scripts/quality-metrics.js [root] [--json] [--z8]
//
// `root` defaults to this checkout; pass an exported tree (`git archive <rev> | tar -x -C dir`,
// with node_modules linked in) to measure an older revision. Z7 (known defects open) is counted by
// hand: the plan's defect lists are prose with no marker a script could count. Z8 (test-fast
// failures without a sibling book-translator checkout) is measured only with `--z8`, because it
// runs the fast tests (about a minute): in a `git archive HEAD` copy of `root` (committed files
// only), with node_modules linked in, the fetched dictionary (gitignored, `make fetch-dictionary`) copied
// in, and BOOK_TRANSLATOR_DIR unset. With `--z8` the exit status is 1 when that run failed, so CI can use
// it as a gate.
//
// `--check` compares Z1-Z6 with the ceilings recorded in quality-ratchet.json and exits 1 when one rose
// (part of `make verify`); it writes nothing. `--update` records the counts that fell, never one that rose.
//
// "Source files" are the tracked (or new, not ignored) .js files outside test/, the vendored
// js/lib/ and zd-extension/js/lib/, and the repository root (eslint.config.js). The scans are
// heuristics over comment- and string-blanked text, good for trends, not a parser.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { atomicWrite } = require('./lib/fsutil');

const LONG_FUNCTION_LINES = 80;
const LARGE_FILE_LINES = 600;
// The one file the build needs that is not in git (`make fetch-dictionary` puts it in place). Z8 exists to catch files that were
// forgotten in git, so it copies this one by name and never "everything ignored".
const FETCHED_DICTIONARY = 'zd-extension/db_src/vnedict2.json';
const RATCHET_FILE = 'quality-ratchet.json';
// Same-name helpers that are expected in many files, not duplication worth sharing.
const GENERIC_HELPER_NAMES = new Set(['main', 'run', 'start', 'stop', 'fail']);

/** @param {string} root @returns {string[]} */
function projectFiles(root) {
  let gitRoot;
  try {
    gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (_error) {
    // A Git archive deliberately has no .git directory.
  }
  if (gitRoot && fs.realpathSync(gitRoot) === fs.realpathSync(root)) {
    return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean);
  }
  const ignored = new Set(['.git', 'node_modules', 'dist', 'coverage', '.cache', '.claude', '.openidea']);
  /** @type {string[]} */
  const files = [];
  /** @param {string} relative */
  const walk = (relative) => {
    for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
      if (ignored.has(entry.name)) continue;
      const file = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) files.push(file);
    }
  };
  walk('');
  return files;
}

/** @param {string} root @returns {string[]} */
function sourceFiles(root) {
  return projectFiles(root)
    .filter(
      (file) =>
        file.endsWith('.js') &&
        file.includes('/') &&
        !file.startsWith('test/') &&
        !/^(?:js|zd-extension\/js)\/lib\//.test(file) &&
        fs.existsSync(path.join(root, file))
    )
    .sort();
}

const REGEX_AFTER_WORD = new Set([
  'return',
  'typeof',
  'case',
  'in',
  'of',
  'void',
  'delete',
  'new',
  'throw',
  'else',
  'do',
  'yield',
  'await',
]);
const REGEX_AFTER_PUNCTUATION = '(,=:[!&|?{};+-*%<>~^';

/** End (exclusive) of the comment starting at `i`. @param {string} source @param {number} i */
function commentEnd(source, i) {
  const end = source[i + 1] === '/' ? source.indexOf('\n', i) : source.indexOf('*/', i + 2);
  if (end < 0) return source.length;
  return source[i + 1] === '/' ? end : end + 2;
}

/** Index of the closing quote of the string starting at `i`. @param {string} source @param {number} i */
function stringEnd(source, i) {
  let k = i + 1;
  while (k < source.length && source[k] !== source[i] && source[k] !== '\n') k += source[k] === '\\' ? 2 : 1;
  return k;
}

/** Index of the closing slash of the regex literal starting at `i`. @param {string} source @param {number} i */
function regexEnd(source, i) {
  let k = i + 1;
  let inClass = false;
  while (k < source.length && source[k] !== '\n') {
    if (source[k] === '\\') {
      k += 2;
      continue;
    }
    if (source[k] === '[') inClass = true;
    else if (source[k] === ']') inClass = false;
    else if (source[k] === '/' && !inClass) break;
    k++;
  }
  return k;
}

/**
 * Replaces comments, string and template literal text and regex literal bodies with spaces (newlines
 * kept), so braces and keywords left in the result are code. `${...}` inside templates stays code.
 * @param {string} source
 */
function blankLiterals(source) {
  const out = source.split('');
  /** @type {Array<'template' | 'code'>} */
  const stack = [];
  let i = 0;
  let lastSignificant = '';
  let lastWord = '';
  /** @param {number} from @param {number} to */
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  /** Scans template text from `i` (after the backtick or a closing `}`) to its end or the next `${`. */
  const scanTemplate = () => {
    const begin = i;
    while (i < source.length && source[i] !== '`' && !(source[i] === '$' && source[i + 1] === '{'))
      i += source[i] === '\\' ? 2 : 1;
    blank(begin, i);
    if (source[i] === '`') {
      i++;
      stack.pop();
    } else if (i < source.length) {
      i += 2;
      stack.push('code');
    }
  };
  const regexMayStart = () =>
    lastSignificant === '' || REGEX_AFTER_PUNCTUATION.includes(lastSignificant) || REGEX_AFTER_WORD.has(lastWord);
  while (i < source.length) {
    const ch = source[i];
    if (ch === '/' && (source[i + 1] === '/' || source[i + 1] === '*')) {
      const end = commentEnd(source, i);
      blank(i, end);
      i = end;
      continue;
    }
    if (ch === "'" || ch === '"' || (ch === '/' && regexMayStart())) {
      const end = ch === '/' ? regexEnd(source, i) : stringEnd(source, i);
      blank(i + 1, end);
      i = end + 1;
      lastSignificant = ch;
      lastWord = '';
      continue;
    }
    if (ch === '`') {
      i++;
      stack.push('template');
      scanTemplate();
      lastSignificant = ch;
      continue;
    }
    if (ch === '{' && stack.length) stack.push('code');
    if (ch === '}' && stack.length && stack[stack.length - 1] === 'code') {
      stack.pop();
      i++;
      lastSignificant = ch;
      if (stack.length && stack[stack.length - 1] === 'template') scanTemplate();
      continue;
    }
    const word = /^[\w$]+/.exec(source.slice(i, i + 64));
    if (word) {
      lastWord = word[0];
      lastSignificant = 'a';
      i += word[0].length;
      continue;
    }
    if (!/\s/.test(ch)) {
      lastSignificant = ch;
      lastWord = '';
    }
    i++;
  }
  return out.join('');
}

const NOT_A_METHOD = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'function']);

/**
 * The line spans of every function body (declarations, expressions, arrows with a block, methods).
 * @param {string} code literal-blanked source
 * @returns {Array<{line: number, lines: number}>}
 */
function functionSpans(code) {
  /** @type {Array<{index: number, isFunction: boolean}>} */
  const open = [];
  const spans = [];
  const lineAt = (/** @type {number} */ index) => code.slice(0, index).split('\n').length;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '{') {
      open.push({ index: i, isFunction: opensFunction(code, i) });
    } else if (code[i] === '}') {
      const start = open.pop();
      if (start && start.isFunction) {
        const line = lineAt(start.index);
        spans.push({ line, lines: lineAt(i) - line + 1 });
      }
    }
  }
  return spans;
}

/** @param {string} code @param {number} brace */
function opensFunction(code, brace) {
  const before = code.slice(0, brace).trimEnd();
  if (before.endsWith('=>')) return true;
  if (!before.endsWith(')')) return false;
  let depth = 0;
  let k = before.length - 1;
  for (; k >= 0; k--) {
    if (before[k] === ')') depth++;
    else if (before[k] === '(' && --depth === 0) break;
  }
  const head = before.slice(0, Math.max(k, 0));
  if (/\bfunction\s*\*?\s*[\w$]*\s*$/.test(head)) return true;
  const method = /(?:^|[^.\w$])([\w$]+)\s*$/.exec(head);
  return Boolean(
    method && !NOT_A_METHOD.has(method[1]) && /[\n{};,]\s*(?:(?:static|async|get|set)\s+)*[\w$]+\s*$/.test(head)
  );
}

/** @param {string} code */
function emptyCatchCount(code) {
  return (
    (code.match(/(?<!\.)\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g) || []).length +
    (code.match(/\.catch\(\s*(?:(?:\([^)]*\)|[\w$]+)\s*=>|function\s*\([^)]*\))\s*\{\s*\}\s*\)/g) || []).length
  );
}

/** @param {string} code @returns {Set<string>} */
function topLevelHelperNames(code) {
  const names = new Set();
  const pattern =
    /^(?: {2})?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|^(?: {2})?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)|^(?:const|let|var)\s+([A-Z][A-Z0-9_]+)\s*=/gm;
  for (const match of code.matchAll(pattern)) {
    const name = match[1] || match[2] || match[3];
    if (!GENERIC_HELPER_NAMES.has(name)) names.add(name);
  }
  return names;
}

/** @param {string} root @param {string[]} files */
function typeCheckedFiles(root, files) {
  const tsc = require.resolve('typescript/bin/tsc', { paths: [root, __dirname] });
  const listed = execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json', '--listFilesOnly'], {
    cwd: root,
    encoding: 'utf8',
  });
  const covered = new Set(listed.split('\n').map((file) => path.relative(root, file.trim())));
  return files.filter((file) => covered.has(file));
}

/**
 * scripts/lib exports that no other file (code, tests, Makefile, specs) names. docs/ is left out of
 * the scan: a note that lists an export (the quality-pass plan names the ones kept on purpose) is
 * not a use of it.
 * @param {string} root
 */
function unusedLibExports(root) {
  const files = projectFiles(root).filter(
    (file) =>
      /\.(?:js|md|json|jsonc)$|(?:^|\/)Makefile$/.test(file) &&
      !/^(?:js|zd-extension\/js)\/lib\//.test(file) &&
      !file.startsWith('docs/') &&
      fs.existsSync(path.join(root, file))
  );
  const texts = new Map(files.map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
  const unused = [];
  const libDir = path.join(root, 'scripts/lib');
  for (const name of fs
    .readdirSync(libDir)
    .filter((entry) => entry.endsWith('.js'))
    .sort()) {
    const own = `scripts/lib/${name}`;
    for (const key of Object.keys(require(path.join(libDir, name)))) {
      const word = new RegExp(`\\b${key.replace(/\$/g, '\\$')}\\b`);
      if (![...texts].some(([file, text]) => file !== own && word.test(text))) unused.push(`${own}:${key}`);
    }
  }
  return unused;
}

/** @param {string} root */
function measure(root) {
  const files = sourceFiles(root);
  const longFunctions = [];
  const largeFiles = [];
  let emptyCatches = 0;
  /** @type {Map<string, string[]>} */
  const helpers = new Map();
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const code = blankLiterals(source);
    const lines = source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
    if (lines > LARGE_FILE_LINES) largeFiles.push(`${file} (${lines})`);
    for (const span of functionSpans(code)) {
      if (span.lines > LONG_FUNCTION_LINES) longFunctions.push(`${file}:${span.line} (${span.lines})`);
    }
    emptyCatches += emptyCatchCount(code);
    for (const name of topLevelHelperNames(code)) helpers.set(name, [...(helpers.get(name) || []), file]);
  }
  const duplicateHelpers = [...helpers]
    .filter(([, where]) => where.length > 1)
    .map(([name, where]) => `${name}: ${where.join(', ')}`);
  const covered = typeCheckedFiles(root, files);
  const unused = unusedLibExports(root);
  return {
    Z1: {
      label: 'source JS files outside the JSDoc type check',
      value: files.length - covered.length,
      of: files.length,
    },
    Z2: { label: `functions over ${LONG_FUNCTION_LINES} lines`, value: longFunctions.length, items: longFunctions },
    Z3: { label: `source files over ${LARGE_FILE_LINES} lines`, value: largeFiles.length, items: largeFiles },
    Z4: { label: 'empty catch blocks (and .catch(() => {}))', value: emptyCatches },
    Z5: {
      label: 'same-name helpers defined in 2+ source files',
      value: duplicateHelpers.length,
      items: duplicateHelpers,
    },
    Z6: { label: 'scripts/lib exports nothing else names', value: unused.length, items: unused },
  };
}

/**
 * The failure count in the summary of a `node --test` run (TAP `# fail N` or spec `ℹ fail N`; the
 * last one wins), or null when the output has none.
 * @param {string} output
 */
function testFailureCount(output) {
  const counts = [...output.matchAll(/^(?:# |ℹ )fail (\d+)\s*$/gm)];
  return counts.length ? Number(counts[counts.length - 1][1]) : null;
}

/**
 * Z8: runs `scripts/test-fast.js` in a `git archive HEAD` copy of `root`, with `root`'s node_modules
 * linked in, the fetched dictionary copied in and BOOK_TRANSLATOR_DIR unset, at most two test files at a time. `ok` is false when
 * the run failed, also when it failed without a count (the count is then null).
 * @param {string} root
 * @returns {{label: string, value: number | null, ok: boolean, summary: string}}
 */
function testFastWithoutSibling(root) {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'zoopdog-z8-'));
  try {
    const archive = path.join(copy, 'head.tar');
    const tree = path.join(copy, 'tree');
    fs.mkdirSync(tree);
    execFileSync('git', ['archive', '--format=tar', '--output', archive, 'HEAD'], { cwd: root });
    execFileSync('tar', ['-xf', archive, '-C', tree]);
    if (fs.existsSync(path.join(root, 'node_modules')))
      fs.symlinkSync(path.join(root, 'node_modules'), path.join(tree, 'node_modules'), 'dir');
    const dictionary = path.join(root, FETCHED_DICTIONARY);
    if (fs.existsSync(dictionary)) fs.copyFileSync(dictionary, path.join(tree, FETCHED_DICTIONARY));
    const env = { ...process.env };
    delete env.BOOK_TRANSLATOR_DIR;
    const run = spawnSync(process.execPath, ['scripts/test-fast.js', '--test-concurrency=2'], {
      cwd: tree,
      env,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${run.stdout || ''}${run.stderr || ''}`;
    const failures = testFailureCount(output);
    const summary = (output.match(/^test-fast: .*$/m) || [''])[0];
    return {
      label: 'test-fast failures in a `git archive HEAD` copy without BOOK_TRANSLATOR_DIR',
      value: failures,
      ok: run.status === 0 && failures === 0,
      summary,
    };
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
}

/**
 * Compares measured counts with the recorded ceilings.
 * @param {Record<string, {value: number | null}>} metrics @param {Record<string, number>} ceilings
 * @returns {{rose: string[], fell: string[], next: Record<string, number>}} `next`: the ceilings with the falls recorded
 */
function compareWithRatchet(metrics, ceilings) {
  const rose = [];
  const fell = [];
  const next = { ...ceilings };
  for (const [id, ceiling] of Object.entries(ceilings)) {
    const value = metrics[id] && metrics[id].value;
    if (typeof value !== 'number') rose.push(`${id}: not measured (recorded ${ceiling})`);
    else if (value > ceiling) rose.push(`${id}: ${value}, recorded ceiling ${ceiling}`);
    else if (value < ceiling) {
      fell.push(`${id}: ${value}, recorded ceiling ${ceiling}`);
      next[id] = value;
    }
  }
  return { rose, fell, next };
}

/** @param {string} root @param {ReturnType<typeof measure>} metrics @param {boolean} update @returns {number} exit status */
function runRatchet(root, metrics, update) {
  const file = path.join(root, RATCHET_FILE);
  const { rose, fell, next } = compareWithRatchet(metrics, JSON.parse(fs.readFileSync(file, 'utf8')));
  if (update && fell.length) atomicWrite(file, `${JSON.stringify(next, null, 2)}\n`);
  for (const line of fell) console.log(`fell  ${line}${update ? ' (recorded)' : ' (make quality-ratchet records it)'}`);
  for (const line of rose) console.error(`ROSE  ${line}`);
  if (rose.length)
    console.error('Lower it again; `make quality-metrics VERBOSE=1` names the places. Ceilings are never raised.');
  else console.log(`Quality ratchet: ${Object.keys(next).length} counts at or under their ceilings`);
  return rose.length ? 1 : 0;
}

module.exports = {
  measure,
  compareWithRatchet,
  blankLiterals,
  functionSpans,
  emptyCatchCount,
  topLevelHelperNames,
  unusedLibExports,
  testFailureCount,
  testFastWithoutSibling,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const root = path.resolve(args.find((arg) => !arg.startsWith('--')) || path.join(__dirname, '..'));
  /** @type {Record<string, {label: string, value: number | null, of?: number, items?: string[]}>} */
  const metrics = measure(root);
  if (args.includes('--check') || args.includes('--update')) {
    process.exit(runRatchet(root, measure(root), args.includes('--update')));
  }
  const z8 = args.includes('--z8') ? testFastWithoutSibling(root) : null;
  if (z8) metrics.Z8 = { label: z8.label, value: z8.value };
  if (args.includes('--json')) {
    console.log(JSON.stringify(metrics, null, 2));
  } else {
    for (const [id, metric] of Object.entries(metrics)) {
      const shown = metric.value === null ? 'no count' : String(metric.value);
      const value = 'of' in metric ? `${shown} of ${metric.of}` : shown;
      console.log(`${id}  ${value.padEnd(9)} ${metric.label}`);
      if (args.includes('--verbose') && 'items' in metric)
        for (const item of metric.items || []) console.log(`      ${item}`);
    }
    if (z8 && z8.summary) console.log(`      ${z8.summary}`);
  }
  if (z8 && !z8.ok) process.exitCode = 1;
}
