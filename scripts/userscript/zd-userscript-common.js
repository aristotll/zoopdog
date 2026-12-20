// Small helpers shared by the nom-ruby and cjk-ruby userscripts. Both builders inline this file into
// their IIFE (placeholder in each runtime, filled by scripts/build-nom-userscript.js and
// scripts/build-cjk-ruby-userscript.js), so these are plain top-level declarations, not a module.
//
// Only logic that is provably the same in both runtimes lives here. The scan loops, queues and
// MutationObserver handling stay in each runtime: nom-ruby scans synchronously in time slices and
// tracks which nodes it owns, cjk-ruby scans asynchronously around network requests and a cache.

/**
 * @typedef {object} ZdBackoffPollOptions
 * @property {number} intervalMs Delay used while polls keep finding work, and the first delay.
 * @property {number} maxMs Longest delay the poll backs off to while polls find nothing.
 * @property {() => boolean} run One poll; returns whether it found work to do.
 * @property {(callback: () => void, ms: number) => unknown} setTimeout Timer function to arm with.
 * @property {(handle: unknown) => void} clearTimeout Cancels a handle returned by `setTimeout`.
 * @property {() => boolean} [isActive] Asked after each run; when it answers false the poll
 *   stops re-arming itself (it stays stopped until `start()`). Omit to keep polling for ever.
 */

// A self-rescheduling safety-net timer. It starts at `intervalMs`, doubles (up to `maxMs`) after
// every poll that finds nothing and drops back to `intervalMs` after one that does. `wake()` is for
// events that may bring work (a mutation): it only restarts a timer that has backed off, so a steady
// stream of events cannot keep postponing a poll that is already at the short interval. Nothing is
// scheduled until `start()`; `stop()` cancels the pending poll.
/** @param {ZdBackoffPollOptions} options */
function zdCreateBackoffPoll(options) {
  /** @type {unknown} */
  var timer = null;
  var delay = options.intervalMs;

  function poll() {
    var worked = options.run();
    delay = worked ? options.intervalMs : Math.min(delay * 2, options.maxMs);
    timer = !options.isActive || options.isActive() ? options.setTimeout(poll, delay) : null;
  }

  function start() {
    options.clearTimeout(timer);
    delay = options.intervalMs;
    timer = options.setTimeout(poll, delay);
  }

  function stop() {
    options.clearTimeout(timer);
    timer = null;
  }

  function wake() {
    if (timer !== null && delay > options.intervalMs) {
      start();
    }
  }

  return { start: start, stop: stop, wake: wake };
}

/**
 * @typedef {object} ZdSiteFix
 * @property {RegExp} [host] The hosts an entry applies to (absent on a merged result).
 * @property {string} [css] Rules appended to the stylesheet.
 * @property {string} [exclude] A selector whose subtree is never annotated.
 * @property {number} [maxRun] cjk-ruby: split Han runs into words of at most this many characters.
 * @property {boolean} [perWord] nom-ruby: annotate a multi-word match word by word.
 */

// The fix for `hostname`: every entry naming the host applies, merged in table order. `css` and
// `exclude` add up; any other field set by a later entry replaces an earlier one's. A -local rule
// for a host that has a built-in fix therefore extends it instead of being hidden behind it
// (review 2026-11-25, finding 11). An empty object when no entry names the host.
/**
 * @param {ZdSiteFix[]} fixes
 * @param {string} hostname
 * @returns {ZdSiteFix}
 */
function zdPickSiteFix(fixes, hostname) {
  /** @type {ZdSiteFix} */
  var fix = {};
  fixes.forEach(function (entry) {
    if (!entry.host || !entry.host.test(hostname)) return;
    if (entry.css) fix.css = fix.css ? fix.css + '\n' + entry.css : entry.css;
    if (entry.exclude) fix.exclude = fix.exclude ? fix.exclude + ', ' + entry.exclude : entry.exclude;
    if (entry.maxRun) fix.maxRun = entry.maxRun;
    if (entry.perWord) fix.perWord = entry.perWord;
  });
  return fix;
}

/**
 * @typedef {object} ZdModeRule
 * @property {RegExp} host The hosts the rule applies to.
 * @property {string} mode `ruby` or `overlay`.
 */

/**
 * @typedef {object} ZdModeOptions
 * @property {string} storageKey Per-host `localStorage` key prefix (`<storageKey>:<hostname>`).
 * @property {string} hostname The page's host.
 * @property {ZdModeRule[]} [rules] Built-in and -local mode rules, first match wins.
 * @property {string} [label] Menu label prefix (`Nom Ruby`, `CJK Ruby`).
 * @property {((caption: string, onClick: () => void) => unknown) | null} [registerMenuCommand]
 *   The manager's `GM_registerMenuCommand`, or null when it has none.
 */

// The renderer for this page: the choice stored for the host from the userscript menu, else the
// first rule naming the host, else `ruby`.
/** @param {ZdModeOptions} options @returns {string} */
function zdChooseMode(options) {
  try {
    var saved = window.localStorage.getItem(options.storageKey + ':' + options.hostname);
    if (saved === 'ruby' || saved === 'overlay') return saved;
  } catch (error) {
    /* storage blocked: use the rules */
  }
  var rules = options.rules || [];
  for (var i = 0; i < rules.length; i++) {
    if (rules[i].host.test(options.hostname)) return rules[i].mode;
  }
  return 'ruby';
}

// A userscript menu entry that switches this host to the other renderer and reloads the page.
/** @param {ZdModeOptions} options @param {string} mode the current renderer */
function zdRegisterModeMenu(options, mode) {
  var register = options.registerMenuCommand;
  if (typeof register !== 'function') return;
  var next = mode === 'ruby' ? 'overlay' : 'ruby';
  try {
    register(options.label + ' on ' + options.hostname + ': ' + mode + ' -> ' + next + ' (reloads)', function () {
      try {
        window.localStorage.setItem(options.storageKey + ':' + options.hostname, next);
      } catch (error) {
        /* storage blocked: the switch is not kept */
      }
      location.reload();
    });
  } catch (error) {
    /* the manager has no menu */
  }
}
