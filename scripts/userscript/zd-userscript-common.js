// Small helpers shared by the nom-ruby and cjk-ruby userscripts. Both builders inline this file into
// their IIFE (placeholder in each runtime, filled by scripts/build-nom-userscript.js and
// scripts/build-cjk-ruby-userscript.js), so these are plain top-level declarations, not a module.
//
// Only logic that is provably the same in both runtimes lives here: the timer, the walk of a scan in time
// slices, and the judgement of what a page did to an annotated text node. The queues and MutationObserver
// handling stay in each runtime: nom-ruby tracks which nodes it owns across text nodes, cjk-ruby works
// around network requests and a cache.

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

// ----- a scan in time slices -----------------------------------------------------------------------
/**
 * @typedef {{parent: Node, element: Element | null, next: ChildNode | null}} ZdScanFrame
 * @typedef {{roots: Node[], index: number, stack: ZdScanFrame[]}} ZdScanJob
 * @typedef {object} ZdScanHooks
 * @property {(node: Node) => boolean} canStart Whether a root (a queued node) may be scanned: its ancestors are checked here.
 * @property {(node: Node) => boolean} enter Handles one node; true when its children are to be walked.
 * @property {(root: ShadowRoot) => boolean} enterShadow Registers a shadow root; true when it is new and to be walked.
 * @property {(parent: Node) => void} requeue Queues a parent whose children the page moved while the scan was paused.
 */

function zdScanClock() {
  return typeof performance !== 'undefined' && performance && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** @param {ZdScanJob} job @param {Node} node @param {ZdScanHooks} hooks */
function zdVisitScanNode(job, node, hooks) {
  if (!hooks.enter(node)) return;
  job.stack.push({
    parent: node,
    element: node.nodeType === Node.ELEMENT_NODE ? /** @type {Element} */ (node) : null,
    next: node.firstChild,
  });
}

// A slice also ends after this many annotated words. The script's own time is short; what the page then waits for is
// the browser laying the new <ruby>s out, 70-150 ms for the 2,000 that fit in 12 ms (2026-12-24). Safari runs about
// three slices between two frames, so the number is small.
var ZD_SLICE_WORDS = 250;
var zdWordsAdded = 0; // counted up by whatever builds a <ruby>

// Walks the roots of `job` depth-first with an explicit stack instead of recursion, so it can
// stop between two nodes and resume later. Returns true when the job is done, false when the
// deadline passed or enough words were annotated first (at least one node is always handled, so a slice makes progress).
// The next sibling is read *before* a child is handled, because handling a text node inserts
// its ruby and remaining text right after it and those are the script's own output, not
// something to visit again in this pass.
/** @param {ZdScanJob} job @param {number} deadline @param {ZdScanHooks} hooks */
function zdRunScanJob(job, deadline, hooks) {
  var stack = job.stack;
  var wordsBefore = zdWordsAdded;
  for (;;) {
    var frame = stack[stack.length - 1];
    if (!frame) {
      if (job.index >= job.roots.length) return true;
      var root = job.roots[job.index++];
      if (root && root.isConnected && hooks.canStart(root)) zdVisitScanNode(job, root, hooks);
    } else if (frame.next) {
      var child = frame.next;
      if (child.parentNode !== frame.parent) {
        // The page moved or removed the next sibling while the scan was paused, so the
        // rest of this parent's children can no longer be reached from it: scan the parent again.
        hooks.requeue(frame.parent);
        stack.pop();
      } else {
        frame.next = child.nextSibling;
        zdVisitScanNode(job, child, hooks);
      }
    } else {
      stack.pop();
      // An element's shadow root is scanned after its light children.
      var shadow = frame.element && frame.element.shadowRoot;
      if (shadow && hooks.enterShadow(shadow)) zdVisitScanNode(job, shadow, hooks);
    }
    if (deadline === Infinity) continue;
    if (zdScanClock() >= deadline || zdWordsAdded - wordsBefore >= ZD_SLICE_WORDS) return false;
  }
}

// A paused scan resumes from a saved "next sibling". When the page takes a child out of a parent the
// scan is inside (a removal, or a move within that same parent), that pointer may now skip siblings
// that were never visited, so the caller scans the parent again.
/** @param {ZdScanJob | null} job @param {Node} target */
function zdScanIsInside(job, target) {
  return (
    !!job &&
    job.stack.some(function (frame) {
      return frame.parent === target;
    })
  );
}

var ZD_FRAME_MS = 16;

// Continues a paused scan in a later task, when the browser is idle if it can tell (Safari cannot).
// Returns a function that cancels it.
/** @param {() => void} resume @param {number} timeoutMs */
function zdScheduleSlice(resume, timeoutMs) {
  // Through a variable that holds window: see zdClearTimer (nom-ruby.runtime.js) for Stay's rule.
  var host = window;
  if (typeof host.requestIdleCallback === 'function') {
    var idle = host.requestIdleCallback(resume, { timeout: timeoutMs });
    return function () {
      if (typeof host.cancelIdleCallback === 'function') host.cancelIdleCallback(idle);
    };
  }
  // Not 0: Safari runs several such timers before it draws once, and then the first use of the Nôm font, the layout of
  // every slice so far and the script's start were one freeze of 125-170 ms (2026-12-24).
  var timer = host.setTimeout(resume, ZD_FRAME_MS);
  return function () {
    host.clearTimeout(timer);
  };
}

// Whether a <ruby> can stand beside this text node. In SVG and MathML (the labels of a chart, a formula) the browser draws
// no HTML element, so the word itself would vanish; HTML inside an SVG <foreignObject> is ordinary text again.
/** @param {Node} node */
function zdTakesRuby(node) {
  var parent = /** @type {Element | null} */ (node.parentNode);
  var space = parent && parent.namespaceURI;
  return !space || !/\/(?:svg|Math\/MathML)$/.test(space);
}

// ----- what a page did to a text node we annotated ---------------------------------------------------
// Annotating leaves the page's own text node in place with the text before the first word, and adds nodes
// behind it, the last of them an empty text node: the marker. When the page takes its node away (what a
// framework does with conditional text) the marker stays behind in the old parent, and so does everything
// else we added: a ghost of text that is no longer on the page. The other ways to lose the node do not leave
// it there: emptying or detaching the parent takes both, and parent.normalize() drops every empty text node.
/** @param {Node} node @param {Node} marker */
function zdTakenAway(node, marker) {
  return !!marker.parentNode && marker.parentNode !== node.parentNode;
}

// A page translator also takes the text node away, but puts its own wrapper where it was and goes on to
// translate the words behind it one by one. Removing those would lose part of the sentence.
/** @param {Node | undefined} first the first node we added behind the page's node */
function zdTranslatorReplaced(first) {
  var before = first && first.previousSibling;
  return (
    !!before &&
    before.nodeType === Node.ELEMENT_NODE &&
    /** @type {Element} */ (before).matches('font, [class*="immersive-translate"], [class*="trancy"]')
  );
}

// Stops a fight with a page that keeps rewriting a text node we annotate. After `max` rewrites in quick
// succession (each within `windowMs` of the previous) the node is frozen: left as the page wants it. It is
// looked at once more after it has been quiet for `windowMs`, so a finished text is annotated; a node frozen
// again after that second chance stays frozen. The count is per text node, so new text beside it is unaffected.
// The caller decides which rewrites count.
/** @param {{max: number, windowMs: number, recheck: (node: Text) => void}} options */
function zdCreateRewriteGuard(options) {
  /** @type {WeakMap<Text, {count: number, last: number, retried: boolean, waiting: boolean}>} */
  var states = new WeakMap();
  return {
    /** @param {Text} node */
    note: function (node) {
      var now = Date.now();
      var state = states.get(node) || { count: 0, last: 0, retried: false, waiting: false };
      if (state.count < options.max && now - state.last > options.windowMs) state.count = 0;
      state.count++;
      state.last = now;
      states.set(node, state);
    },
    /** @param {Text} node */
    isFrozen: function (node) {
      var state = states.get(node);
      if (!state || state.count < options.max) return false;
      if (Date.now() - state.last >= options.windowMs && !state.retried) {
        state.retried = true;
        state.count = 0;
        return false;
      }
      if (!state.retried && !state.waiting) {
        var waiting = state;
        waiting.waiting = true;
        window.setTimeout(function () {
          waiting.waiting = false;
          options.recheck(node);
        }, options.windowMs + 50);
      }
      return true;
    },
  };
}
