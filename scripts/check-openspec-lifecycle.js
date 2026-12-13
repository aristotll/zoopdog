#!/usr/bin/env node
'use strict';

// Lifecycle hygiene for the OpenSpec changes under openspec/. Inspecting is the default and
// never writes; archiving is opt-in, and a change only leaves the active set once it has
// passed the same structural gate that would have caught it there.

const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const repoPaths = require('./lib/paths');
const {pad2} = require('./lib/text');
const {atomicWrite, isFile, isDirectory, walkFiles, walkDirectories} = require('./lib/fsutil');

const REQUIRED_FILES = ['proposal.md', 'design.md', 'tasks.md'];

// Indentation and list marker are both free: a sub-task a reader can see must be a task the
// completeness gate can see, or a checked parent silently archives its unchecked children.
const CHECKBOX_RE = /^([ \t]*)([-*]) \[([ xX])\][ \t]+(.+)$/gm;

// Headings are matched as whole lines. Substring containment lets `### Purpose blurb` satisfy
// a `## Purpose` requirement, and lets `### Requirements overview` stand in for the real
// `## Requirements` anchor when locating misplaced requirements.
const DELTA_HEADER_RE = /^## (?:ADDED|MODIFIED|REMOVED|RENAMED) Requirements[ \t]*$/m;
const PURPOSE_HEADER_RE = /^## Purpose[ \t]*$/m;
const REQUIREMENTS_HEADER_RE = /^## Requirements[ \t]*$/m;
const REQUIREMENT_RE = /^### Requirement:/m;

// A task only an operator can finish carries this tag, written by the task's author. Inferring
// it from prose makes the false-negative rate a function of vocabulary.
const OPERATOR_ONLY_RE = /\(operator-only\)/i;

// Task text that merely documents the deferral syntax, e.g. "(deferred: <reason>)", is a
// template rather than an outstanding verification.
const PLACEHOLDER_REASON_RE = /^(?:<[^>]*>|\.{3}|…|\s)*$/;

const OPERATOR_QUEUE_LIMIT = 40;
const OPERATOR_QUEUE_REASON_CHARS = 160;

/** One checkbox line of a tasks.md. @typedef {{indent: number, checked: boolean, text: string, line: number}} TaskRow */
/**
 * A spec delta's promotion to the canonical spec it would create.
 * @typedef {{capability: string, delta: string, destination: string}} Promotion
 */
/**
 * One active change, as lifecycleReport sees it.
 * @typedef {object} ChangeState
 * @property {string} dir
 * @property {string} name
 * @property {string[]} issues
 * @property {TaskRow[]} openTasks
 * @property {boolean} complete every task is checked
 * @property {boolean} eligible complete and structurally sound: archiving would take it
 * @property {boolean} deferralCandidate only operator-only tasks remain open
 */
/** @typedef {{change: ChangeState, destination: string, promotions: Promotion[]}} ArchivePlan */
/** @typedef {{change: string, summary: string, reason: string}} OperatorQueueRow */

/** @param {string} value */
function toPosix(value) {
  return value.split(path.sep).join('/');
}

/** @param {string} root @param {string} target */
function rel(root, target) {
  return toPosix(path.relative(root, target));
}

/** @param {unknown} error */
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function todayStamp(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

// --- parsing ---------------------------------------------------------------

/** @param {string} text @returns {TaskRow[]} */
function parseTaskRows(text) {
  const rows = [];
  for (const match of text.matchAll(CHECKBOX_RE)) {
    rows.push({
      indent: match[1].length,
      checked: match[3].toLowerCase() === 'x',
      text: match[4].trim(),
      line: text.slice(0, match.index).split('\n').length
    });
  }
  return rows;
}

// A marker inside an inline code span documents the syntax; it does not record a deferral.
// Masking preserves length, so offsets found in the mask still index the original text.
/** @param {string} text */
function maskCodeSpans(text) {
  return text.replace(/`[^`]*`/g, (span) => ' '.repeat(span.length));
}

// Walks from `(<name>:` to the parenthesis that closes it. A regex cannot do this: a greedy
// one runs to the last `)` on the line and eats the text after the marker, and a `[^)]+` one
// stops at the first `(` inside the reason and truncates it mid-phrase. `scan` is what the
// marker is located in; the returned strings are always sliced from `text`.
/** @param {string} text @param {string} name @param {string} [scan] */
function parseMarker(text, name, scan = maskCodeSpans(text)) {
  const opener = new RegExp(`\\(${name}:`, 'i');
  const found = opener.exec(scan);
  if (!found) {
    return null;
  }
  const start = found.index;
  let depth = 0;
  let end = -1;
  for (let index = start; index < scan.length; index += 1) {
    if (scan[index] === '(') {
      depth += 1;
    } else if (scan[index] === ')') {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end === -1) {
    return null;
  }
  const rest = `${text.slice(0, start)} ${text.slice(end + 1)}`;
  return {
    reason: text.slice(start + found[0].length, end).trim(),
    rest: rest.replace(/\s+/g, ' ').trim().replace(/^[-—\s]+|[-—\s]+$/g, '')
  };
}

/** @param {string} text */
function isOperatorOnly(text) {
  return OPERATOR_ONLY_RE.test(text);
}

/** @param {string} changeDir @returns {TaskRow[] | null} null when the change has no tasks.md */
function readTaskRows(changeDir) {
  const tasksPath = path.join(changeDir, 'tasks.md');
  if (!isFile(tasksPath)) {
    return null;
  }
  return parseTaskRows(fs.readFileSync(tasksPath, 'utf8'));
}

// --- structural checks -----------------------------------------------------

/** @param {string} root */
function activeChangeDirs(root) {
  const changesDir = repoPaths.resolveIn(root, 'openspecChanges');
  if (!isDirectory(changesDir)) {
    return [];
  }
  return fs.readdirSync(changesDir, {withFileTypes: true})
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
    .map((entry) => path.join(changesDir, entry.name))
    .sort();
}

/** @param {string} changeDir */
function specDeltas(changeDir) {
  return walkFiles(path.join(changeDir, 'specs'))
    .filter((file) => path.basename(file) === 'spec.md')
    .sort();
}

/** @param {string} root @param {string} changeDir @param {TaskRow[] | null} [rows] */
function checkChange(root, changeDir, rows = readTaskRows(changeDir)) {
  const issues = [];
  const name = rel(root, changeDir);

  if (!isFile(path.join(changeDir, '.openspec.yaml'))) {
    issues.push(`${name}: missing .openspec.yaml`);
  }
  for (const filename of REQUIRED_FILES) {
    if (!isFile(path.join(changeDir, filename))) {
      issues.push(`${name}: missing ${filename}`);
    }
  }

  const specsDir = path.join(changeDir, 'specs');
  if (specDeltas(changeDir).length === 0) {
    issues.push(`${name}: missing specs/**/spec.md`);
  }
  for (const directory of walkDirectories(specsDir)) {
    if (walkFiles(directory).length === 0) {
      issues.push(`${rel(root, directory)}: empty specs directory`);
    }
  }

  if (rows && rows.length === 0) {
    issues.push(`${name}: tasks.md has no checkbox tasks`);
  }
  return issues;
}

/** @param {string} root */
function canonicalSpecFiles(root) {
  return walkFiles(repoPaths.resolveIn(root, 'openspecSpecs'))
    .filter((file) => path.basename(file) === 'spec.md')
    .sort();
}

/** @param {string} root */
function checkCanonicalSpecs(root) {
  const issues = [];
  for (const file of canonicalSpecFiles(root)) {
    const name = rel(root, file);
    const text = fs.readFileSync(file, 'utf8');

    if (DELTA_HEADER_RE.test(text)) {
      issues.push(`${name}: contains change-delta Requirements header`);
    }
    if (!PURPOSE_HEADER_RE.test(text)) {
      issues.push(`${name}: missing main ## Purpose section`);
    }

    const requirementsMatch = REQUIREMENTS_HEADER_RE.exec(text);
    if (!requirementsMatch) {
      issues.push(`${name}: missing main ## Requirements section`);
    }
    const requirementMatch = REQUIREMENT_RE.exec(text);
    if (requirementMatch && (!requirementsMatch || requirementMatch.index < requirementsMatch.index)) {
      issues.push(`${name}: requirement appears outside main ## Requirements section`);
    }
  }
  return issues;
}

// --- promotion -------------------------------------------------------------

/** @param {string} root @param {string} changeDir @returns {Promotion[]} */
function promotionPlan(root, changeDir) {
  const specsDir = path.join(changeDir, 'specs');
  return specDeltas(changeDir).map((delta) => {
    const capability = toPosix(path.relative(specsDir, path.dirname(delta)));
    return {
      capability,
      delta,
      destination: path.join(repoPaths.resolveIn(root, 'openspecSpecs'), capability, 'spec.md')
    };
  });
}

// Materialises a canonical spec from a delta: the delta's requirement blocks, under the
// `## Purpose` / `## Requirements` structure the canonical checks require. Merging a delta
// into an existing canonical spec changes meaning, so promotion refuses that case instead.
/** @param {string} text @param {{capability: string, changeName: string}} names */
function promoteDeltaText(text, {capability, changeName}) {
  const withoutDeltaHeaders = text
    .split('\n')
    .filter((line) => !/^## (?:ADDED|MODIFIED|REMOVED|RENAMED) Requirements[ \t]*$/.test(line))
    .join('\n');

  const purposeMatch = /^## Purpose[ \t]*$([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(withoutDeltaHeaders);
  const purpose = purposeMatch
    ? purposeMatch[1].trim()
    : `Canonical specification for the \`${capability}\` capability, promoted from change \`${changeName}\`.`;

  const lines = withoutDeltaHeaders.split('\n');
  const firstRequirement = lines.findIndex((line) => /^### Requirement:/.test(line));
  const requirements = firstRequirement === -1 ? '' : lines.slice(firstRequirement).join('\n').trim();

  return `# ${capability}\n\n## Purpose\n\n${purpose}\n\n## Requirements\n\n${requirements}\n`;
}

// --- operator queue --------------------------------------------------------

/** @param {string} root */
function queueSources(root) {
  const entries = activeChangeDirs(root).map((dir) => ({name: path.basename(dir), dir}));
  const archiveRoot = repoPaths.resolveIn(root, 'openspecArchive');
  if (isDirectory(archiveRoot)) {
    for (const entry of fs.readdirSync(archiveRoot, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        entries.push({name: entry.name, dir: path.join(archiveRoot, entry.name)});
      }
    }
  }
  return entries.filter(({dir}) => isFile(path.join(dir, 'tasks.md')));
}

/** @param {string} root @param {{includeResolved?: boolean}} [options] */
function operatorQueue(root, {includeResolved = false} = {}) {
  /** @type {OperatorQueueRow[]} */
  const rows = [];
  for (const {name, dir} of queueSources(root)) {
    // queueSources keeps only the changes that have a tasks.md
    for (const task of /** @type {TaskRow[]} */ (readTaskRows(dir))) {
      const deferred = parseMarker(task.text, 'deferred');
      if (!deferred || PLACEHOLDER_REASON_RE.test(deferred.reason)) {
        continue;
      }
      const resolved = parseMarker(deferred.rest, 'resolved');
      if (resolved && !includeResolved) {
        continue;
      }
      let reason = deferred.reason.replace(/\s+/g, ' ');
      if (reason.length > OPERATOR_QUEUE_REASON_CHARS) {
        reason = `${reason.slice(0, OPERATOR_QUEUE_REASON_CHARS - 1).trimEnd()}…`;
      }
      rows.push({change: name, summary: resolved ? resolved.rest : deferred.rest, reason});
    }
  }
  return rows;
}

/** @param {OperatorQueueRow[]} rows */
function printOperatorQueue(rows) {
  if (rows.length === 0) {
    console.log('Operator queue is empty: no deferred verifications outstanding');
    return;
  }
  console.log(`Operator queue (${rows.length} deferred verification(s)):`);
  for (const {change, summary, reason} of rows.slice(0, OPERATOR_QUEUE_LIMIT)) {
    console.log(`  [${change}] ${summary}`);
    console.log(`      reason: ${reason}`);
  }
  const remaining = rows.length - OPERATOR_QUEUE_LIMIT;
  if (remaining > 0) {
    console.log(`  ... and ${remaining} more (output bounded to ${OPERATOR_QUEUE_LIMIT})`);
  }
}

// --- report ----------------------------------------------------------------

/** @param {string} root */
function lifecycleReport(root) {
  const changes = activeChangeDirs(root).map(/** @returns {ChangeState} */ (dir) => {
    // Read once per change and thread the rows through every pass that needs them.
    const parsed = readTaskRows(dir);
    const rows = parsed || [];
    const issues = checkChange(root, dir, parsed);
    const openTasks = rows.filter((row) => !row.checked);
    return {
      dir,
      name: path.basename(dir),
      issues,
      openTasks,
      complete: rows.length > 0 && openTasks.length === 0,
      eligible: issues.length === 0 && rows.length > 0 && openTasks.length === 0,
      deferralCandidate: openTasks.length > 0 && openTasks.every((row) => isOperatorOnly(row.text))
    };
  });
  return {
    changes,
    issues: [...changes.flatMap((change) => change.issues), ...checkCanonicalSpecs(root)]
  };
}

// --- archiving -------------------------------------------------------------

/** @param {string} archiveRoot @param {string} name @param {string} stamp */
function archiveDestination(archiveRoot, name, stamp) {
  let target = path.join(archiveRoot, `${stamp}-${name}`);
  let suffix = 2;
  while (fs.existsSync(target)) {
    target = path.join(archiveRoot, `${stamp}-${name}-${suffix}`);
    suffix += 1;
  }
  return target;
}

// Total or absent: a rename that crosses a device boundary falls back to copy-then-remove
// rather than leaving the change half-moved.
/** @param {string} source @param {string} destination */
function moveDirectory(source, destination) {
  fs.mkdirSync(path.dirname(destination), {recursive: true});
  try {
    fs.renameSync(source, destination);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EXDEV') {
      throw error;
    }
    fs.cpSync(source, destination, {recursive: true});
    fs.rmSync(source, {recursive: true, force: true});
  }
}

/** @param {string} root @param {ChangeState[]} changes @param {string} stamp @returns {ArchivePlan[]} */
function archivePlan(root, changes, stamp) {
  const archiveRoot = repoPaths.resolveIn(root, 'openspecArchive');
  return changes.map((change) => ({
    change,
    destination: archiveDestination(archiveRoot, change.name, stamp),
    promotions: promotionPlan(root, change.dir)
  }));
}

// Every destination a batch would write to or move a change directory to, checked against
// both the filesystem (an already-existing canonical spec, an already-archived change) and
// every other plan in the same batch -- two eligible changes proposing the same absent
// capability would otherwise both pass the filesystem check (neither destination exists yet
// when it runs) and the second write would silently clobber the first during execution.
// Paths in the reasons are relative to `root`.
/** @param {ArchivePlan[]} plans @param {string} [root] */
function batchDestinationConflicts(plans, root = repoPaths.rootDir) {
  /** @type {Map<string, string>} */
  const seenBy = new Map();
  /** @type {{source: string, destination: string, kind: string, reason: string}[]} */
  const conflicts = [];
  /** @param {string} destination @param {string} source @param {'promotion' | 'archive-move'} kind */
  const record = (destination, source, kind) => {
    if (fs.existsSync(destination)) {
      conflicts.push({source, destination, kind, reason: 'already exists'});
      return;
    }
    const prior = seenBy.get(destination);
    if (prior) {
      conflicts.push({source, destination, kind, reason: `also targeted by ${rel(root, prior)}`});
      return;
    }
    seenBy.set(destination, source);
  };
  for (const {change, destination, promotions} of plans) {
    for (const {delta, destination: specPath} of promotions) {
      record(specPath, delta, 'promotion');
    }
    record(destination, change.dir, 'archive-move');
  }
  return conflicts;
}

// Applies every promotion write and directory move in the batch, recording each completed
// step so a failure partway through can be undone in reverse -- the batch is total or absent,
// never a partial archive with some changes moved and others not, or some canonical specs
// written and others missing.
/** @param {string} root @param {ArchivePlan[]} plans @param {{dryRun: boolean}} options */
function runArchive(root, plans, {dryRun}) {
  if (dryRun) {
    for (const {change, destination, promotions} of plans) {
      for (const {delta, destination: specPath} of promotions) {
        console.log(`Would promote ${rel(root, delta)} -> ${rel(root, specPath)}`);
      }
      console.log(`Would archive ${rel(root, change.dir)} -> ${rel(root, destination)}`);
    }
    return;
  }

  // Removes `dir` and then each now-empty parent, up to and including `stopAt` itself but
  // never above it, so a rollback leaves no directory behind that this run alone created.
  /** @param {string} dir @param {string} stopAt */
  const pruneEmptyAncestors = (dir, stopAt) => {
    let current = dir;
    while (current === stopAt || current.startsWith(`${stopAt}${path.sep}`)) {
      if (!fs.existsSync(current) || fs.readdirSync(current).length > 0) {
        return;
      }
      fs.rmdirSync(current);
      if (current === stopAt) {
        return;
      }
      current = path.dirname(current);
    }
  };

  /** @type {({kind: 'promotion', specPath: string} | {kind: 'archive-move', source: string, destination: string})[]} */
  const completed = [];
  const rollback = () => {
    for (const step of completed.reverse()) {
      try {
        if (step.kind === 'promotion') {
          fs.rmSync(step.specPath, {force: true});
          pruneEmptyAncestors(path.dirname(step.specPath), repoPaths.resolveIn(root, 'openspecSpecs'));
        } else {
          moveDirectory(step.destination, step.source);
          pruneEmptyAncestors(path.dirname(step.destination), repoPaths.resolveIn(root, 'openspecArchive'));
        }
      } catch (rollbackError) {
        const at = step.kind === 'promotion' ? step.specPath : step.destination;
        console.error(`Rollback step failed for ${step.kind} at ${rel(root, at)}: ${errorMessage(rollbackError)}`);
      }
    }
  };

  try {
    for (const {change, destination, promotions} of plans) {
      for (const {capability, delta, destination: specPath} of promotions) {
        const text = promoteDeltaText(fs.readFileSync(delta, 'utf8'), {capability, changeName: change.name});
        // Recorded before the write: the destination did not exist (batchDestinationConflicts), so
        // a write that fails partway is undone like a finished one, directory included.
        completed.push({kind: 'promotion', specPath});
        atomicWrite(specPath, text);
        console.log(`Promoted spec delta to ${rel(root, specPath)}`);
      }
      moveDirectory(change.dir, destination);
      completed.push({kind: 'archive-move', source: change.dir, destination});
      console.log(`Archived completed OpenSpec change: ${rel(root, destination)}`);
    }
  } catch (error) {
    console.error(`Archive step failed: ${errorMessage(error)}`);
    console.error('Rolling back the batch to its pre-archive state...');
    rollback();
    throw error;
  }
}

// --- cli -------------------------------------------------------------------

const USAGE = [
  'Usage: check-openspec-lifecycle.js [options]',
  '',
  '  (no options)        Report lifecycle state. Writes nothing.',
  '  --archive           Archive every eligible change and promote its spec deltas.',
  '  --dry-run           With --archive, print the planned moves without performing them.',
  '  --operator-queue    List deferred operator verifications, then exit.',
  '  --include-resolved  With --operator-queue, also show entries marked (resolved: ...).',
  '  --root <dir>        Repository root to inspect. Defaults to this repository.'
].join('\n');

// Archives `eligible` as one batch: 0 when done (or rehearsed), 1 when refused or rolled back.
/** @param {string} base @param {ChangeState[]} eligible @param {boolean} dryRun */
function archiveEligible(base, eligible, dryRun) {
  const plans = archivePlan(base, eligible, todayStamp());
  const conflicts = batchDestinationConflicts(plans, base);
  if (conflicts.length > 0) {
    console.error('Refusing to archive: destination conflicts found across the batch.');
    for (const {source, destination, reason} of conflicts) {
      console.error(`  ${rel(base, source)} -> ${rel(base, destination)} (${reason})`);
    }
    console.error('  Merge the delta into the canonical spec by hand, or resolve the batch, then re-run.');
    return 1;
  }
  try {
    runArchive(base, plans, {dryRun});
  } catch (_error) {
    return 1;
  }
  return 0;
}

/** @param {TaskRow[]} tasks */
function printTasks(tasks) {
  for (const task of tasks) {
    console.log(`  - ${task.text.replace(/\s+/g, ' ').slice(0, 200)}`);
  }
}

// Why each change that is not archived stays where it is.
/** @param {ReturnType<typeof lifecycleReport>} report @param {{archive: boolean}} options */
function printBlockedChanges(report, {archive}) {
  for (const change of report.changes) {
    if (archive && !change.eligible && change.openTasks.length > 0) {
      console.log(`Not archived: ${change.name} has ${change.openTasks.length} outstanding task(s):`);
      printTasks(change.openTasks.slice(0, 10));
    }
  }
  for (const change of report.changes) {
    if (change.deferralCandidate) {
      console.log(`Deferral candidate: ${change.name} (only operator-only tasks remain)`);
      printTasks(change.openTasks);
      console.log("  Convert to '- [x] ... (deferred: <accurate reason>)' to make it archive-eligible.");
    }
  }
  for (const change of report.changes) {
    if (change.complete && change.issues.length > 0) {
      console.log(`Not archived: ${change.name} has structural issues (listed below).`);
    }
  }
}

/** @param {string[]} argv @param {string} [root] */
function run(argv, root = repoPaths.rootDir) {
  let values;
  try {
    ({values} = parseArgs({
      args: argv,
      options: {
        archive: {type: 'boolean', default: false},
        'dry-run': {type: 'boolean', default: false},
        'operator-queue': {type: 'boolean', default: false},
        'include-resolved': {type: 'boolean', default: false},
        root: {type: 'string'}
      },
      strict: true,
      allowPositionals: false
    }));
  } catch (error) {
    console.error(`${errorMessage(error)}\n\n${USAGE}`);
    return 2;
  }

  const base = values.root ? path.resolve(values.root) : root;

  if (values['dry-run'] && !values.archive) {
    console.error(`--dry-run rehearses --archive and does nothing on its own.\n\n${USAGE}`);
    return 2;
  }

  if (values['operator-queue']) {
    printOperatorQueue(operatorQueue(base, {includeResolved: values['include-resolved']}));
    return 0;
  }

  const report = lifecycleReport(base);
  const eligible = report.changes.filter((change) => change.eligible);
  if (values.archive) {
    if (archiveEligible(base, eligible, values['dry-run']) !== 0) {
      return 1;
    }
  } else {
    for (const change of eligible) {
      console.log(`Archive-eligible: ${change.name}`);
      console.log('  Run `make check-openspec ARCHIVE=1` to archive it and promote its spec deltas.');
    }
  }
  printBlockedChanges(report, {archive: values.archive});

  if (report.issues.length > 0) {
    console.log('OpenSpec lifecycle issues found:');
    for (const issue of report.issues) {
      console.log(`  ${issue}`);
    }
    return 1;
  }
  console.log('OK: OpenSpec active changes are structurally actionable');
  return 0;
}

module.exports = {
  parseTaskRows,
  parseMarker,
  maskCodeSpans,
  isOperatorOnly,
  checkChange,
  checkCanonicalSpecs,
  promotionPlan,
  promoteDeltaText,
  operatorQueue,
  lifecycleReport,
  archiveDestination,
  archivePlan,
  batchDestinationConflicts,
  runArchive,
  todayStamp,
  run
};

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2));
}
