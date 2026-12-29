// A fragment of nom-ruby.runtime.js, moved out of it verbatim (no renames, no body changes).
// scripts/build-nom-userscript.js inlines it where it used to sit, inside the one IIFE of
// nom-ruby.runtime.js, so it shares that scope; nothing is exported.
// Holds: the mutation handler and changed-node refresh, the scan roots and excluded tags, the
// time-sliced scan job (scanTextNodes ... scheduleScanContinuation) and the adaptive safety-net poll.
// Relies on shared-IIFE names declared elsewhere:
// state and settings declared in nom-ruby.runtime.js (SETTINGS, doc, newNodes, changedNodes,
// injections, enabled, rescanNow, scanJob, scanGeneration, scanPasses, scanContinuation),
// shadowRoots, watchShadowRootFor (nom-ruby.runtime.js), annotateTextNode (nom-ruby-annotate.js) and
// the walk, the rewrite guard and zdCreateBackoffPoll (zd-userscript-common.js).

// A preceding line can be reconciled for delayed widgets, but a sibling may itself be an
// entire feed. Limit both inspection and the subsequent scan to a small connected region.
var MAX_NEIGHBOR_NODES = 64;
function isBoundedNeighbor(root) {
  var pending = [root],
    visited = 0;
  while (pending.length) {
    var node = pending.pop();
    if (++visited > MAX_NEIGHBOR_NODES) return false;
    if (node.shadowRoot) pending.push(node.shadowRoot);
    for (var child = node.firstChild; child; child = child.nextSibling) {
      if (visited + pending.length >= MAX_NEIGHBOR_NODES) return false;
      pending.push(child);
    }
  }
  return true;
}

function mutationHandler(mutationList) {
  mutationList.forEach(function (mutationRecord) {
    if (mutationRecord.type === 'characterData') {
      changedNodes.add(mutationRecord.target);
      return;
    }

    function markRemoved(node) {
      var pending = [node];
      while (pending.length) {
        var current = pending.pop();
        if (injections.has(current)) changedNodes.add(current);
        for (var child = current.firstChild; child; child = child.nextSibling) pending.push(child);
      }
    }
    Array.prototype.forEach.call(mutationRecord.removedNodes || [], markRemoved);
    if (
      mutationRecord.target.nodeType === Node.DOCUMENT_FRAGMENT_NODE &&
      mutationRecord.removedNodes &&
      mutationRecord.removedNodes.length
    ) {
      shadowRoots.style(mutationRecord.target);
    }
    if (
      mutationRecord.removedNodes &&
      mutationRecord.removedNodes.length &&
      zdScanIsInside(scanJob, mutationRecord.target)
    ) {
      newNodes.add(mutationRecord.target);
    }

    // Reconcile the addition and at most its previous sibling. This preserves recovery of a
    // silently attached preceding line without rescanning a whole feed on each insertion.
    Array.prototype.forEach.call(mutationRecord.addedNodes || [], function (added) {
      newNodes.add(added);
      if (
        (added.nodeType === Node.TEXT_NODE ? added.nodeValue : added.firstChild) &&
        added.previousSibling &&
        isBoundedNeighbor(added.previousSibling)
      ) {
        newNodes.add(added.previousSibling);
      }
    });
  });
}

// A page that puts its own text back whenever it finds it annotated: after a few rounds it wins (zd-userscript-common.js).
var rewriteGuard = zdCreateRewriteGuard({
  max: 3,
  windowMs: 2000,
  recheck: function (node) {
    newNodes.add(node);
    poll.wake();
  },
});

// The text of `part` as it reads now, including what later annotations added behind it.
function currentText(part, owner, seen) {
  if (!part || !part.parentNode || seen.has(part)) return '';
  seen.add(part);
  if (part.nodeType === Node.TEXT_NODE) {
    var value = part.nodeValue;
    var nested = injections.get(part);
    if (nested && nested !== owner) {
      nested.nodes.forEach(function (child) {
        value += currentText(child, owner, seen);
      });
    }
    return value;
  }
  if (part.nodeType === Node.ELEMENT_NODE && /^(rt|rp)$/i.test(part.tagName)) return '';
  var text = '';
  for (var child = part.firstChild; child; child = child.nextSibling) text += currentText(child, owner, seen);
  return text;
}

// Splitting a text node and rewriting its tail are character data changes of this
// script's own making, so a node still holding the text left behind by the last pass has
// nothing new to annotate -- unless the page took the node away from what was added behind it
// (zdTakenAway). A node that left the page together with its rubies (a cached view) is untouched.
function refreshChangedNode(node) {
  var injection = injections.get(node);

  if (injection) {
    var segments = injection.segments;
    var connected = segments[0].node.isConnected;
    var taken = segments.filter(function (segment) {
      return zdTakenAway(segment.node, segment.marker);
    });
    if (
      !taken.length &&
      segments.every(function (segment) {
        return segment.node.isConnected === connected && segment.node.nodeValue === segment.text;
      })
    ) {
      return;
    }

    segments.forEach(function (segment) {
      injections.delete(segment.node);
    });
    if (
      taken.some(function (segment) {
        return zdTranslatorReplaced(segment.first);
      })
    ) {
      return;
    }

    segments.forEach(function (segment) {
      if (segment.node.nodeValue !== segment.text) {
        // Only a page that restores the very text it had is in a fight; a caption or a streamed answer moves on.
        if (segment.node.nodeValue.normalize('NFC') === segment.original) rewriteGuard.note(segment.node);
        return;
      }
      // A page may edit a trailing node created by our split. Preserve its current visible
      // content, including any later annotations, instead of restoring a stale snapshot.
      segment.node.nodeValue = segment.tail
        ? segment.original.substring(0, segment.tailBase) + currentText(segment.tail, injection, new Set())
        : segment.original;
      newNodes.add(segment.node);
    });
    function removeInserted(inserted) {
      var nested = injections.get(inserted);
      if (nested && nested !== injection) {
        injections.delete(inserted);
        nested.nodes.forEach(removeInserted);
      }
      if (inserted.parentNode) {
        inserted.parentNode.removeChild(inserted);
      }
    }
    injection.nodes.forEach(removeInserted);
  }

  newNodes.add(node);
}

var MAX_RESCAN_PASSES = 8;

// A page translator (Immersive Translate, Trancy) appends its translation INSIDE the element that holds a block's
// whole text -- here our own <ruby>. The base of that ruby then spans the translation (a second line), so the
// reading is centred over both and drifts away from the word. Move the translator's <font> wrapper out, right
// behind the ruby (cjk-ruby does the same for its rubies). Bounded per ruby so a translator that moves it back
// cannot loop forever.
// Google Translate puts its <font> in the place of the word instead: the reading then belongs to nothing, so the ruby goes
// and the <font> stays where the word was.
var HOIST_LIMIT = 6;
/** @param {Element} ruby */
function hasOwnWord(ruby) {
  for (var child = ruby.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === Node.TEXT_NODE && child.nodeValue.trim()) return true;
  }
  return false;
}

function hoistForeignFromRubies() {
  var moved = 0;
  if (typeof doc.querySelectorAll !== 'function') return 0;
  var found = doc.querySelectorAll(
    'ruby.zoopdog-nom-ruby > font, ruby.zoopdog-nom-ruby > [class*="immersive-translate"], ruby.zoopdog-nom-ruby > [class*="trancy"]'
  );
  if (!found) return 0;
  Array.prototype.forEach.call(found, function (child) {
    var ruby = child.parentNode;
    if (!ruby || !ruby.parentNode || !/(?:^|\s)zoopdog-nom-ruby(?:\s|$)/.test(String(ruby.className))) return;
    if (!hasOwnWord(ruby)) {
      unwrapRuby(ruby);
      moved++;
      return;
    }
    var count = Number(ruby.dataset.zdHoisted || 0);
    if (count >= HOIST_LIMIT) return;
    ruby.dataset.zdHoisted = String(count + 1);
    ruby.parentNode.insertBefore(child, ruby.nextSibling);
    moved++;
  });
  return moved;
}

// Drops every queued node that an also-queued ancestor's scan would reach anyway. A node under
// an excluded element is kept: scanning the ancestor stops at the exclusion, so only a direct
// scan of the node itself ever looks at it.
function outermostNodes(nodes) {
  if (nodes.length < 2) {
    return nodes;
  }

  var queued = new Set(nodes);
  return nodes.filter(function (node) {
    for (var el = node.parentNode; el; el = el.parentNode) {
      if (el.nodeType === Node.ELEMENT_NODE && isExcludedElement(el)) {
        return true;
      }
      if (queued.has(el)) {
        return false;
      }
    }
    return true;
  });
}

// Not the same list as EXCLUDED_TAGS in cjk-ruby.runtime.js; they are not unified because changing
// either changes what that script annotates. Compared with it, this one also skips rp, button,
// option, code, pre, kbd and samp, and lacks template; it tests `tag in EXCLUDED_TAGS`, which also
// matches inherited property names, where cjk-ruby indexes the object.
var EXCLUDED_TAGS = {
  ruby: true,
  rt: true,
  rp: true,
  script: true,
  style: true,
  noscript: true,
  select: true,
  textarea: true,
  input: true,
  button: true,
  option: true,
  code: true,
  pre: true,
  kbd: true,
  samp: true,
};

function isExcludedElement(element) {
  var tag = element.tagName.toLowerCase();
  // Only this script's own ruby and other scripts' annotation text (rt/rp) are off limits. The
  // base text of a foreign <ruby> can be Vietnamese too: a translator replaces text nodes that
  // another script (zoopdog-cjk-ruby) had wrapped, leaving the translation inside its <ruby>.
  // The popup dictionary and the other zoopdog panels are not page text: annotating them put ruby inside
  // the entries and drew overlay labels over the popup.
  // The popup's own body is the exception (ruby mode only): its dictionary text and async translation are
  // ordinary text in any language and get the same Nom annotation as page text. Its action buttons and the
  // other zoopdog panels stay excluded.
  if (element.id && element.id.indexOf('zoopdog-') === 0) {
    return overlay || (element.id !== 'zoopdog-userscript-popup' && element.id !== 'zoopdog-userscript-popup-body');
  }
  if (element.className && /(?:^|\s)zd-local-actions(?:\s|$)/.test(String(element.className))) return true;
  if (tag === 'ruby') return /(?:^|\s)zoopdog-nom-ruby(?:\s|$)/.test(String(element.className || ''));
  return tag in EXCLUDED_TAGS || element.isContentEditable;
}

// Entry point for a synchronous scan of one root (a shadow root that has just appeared).
function scanTextNodes(node) {
  runScanJob(createScanJob([node]), Infinity);
}

// The job owns a zdContainerBoundary cache for its whole life (every slice of it). The first boundary
// the scan needs fills it from all the roots in one go: reads made later, one at a time between two
// <ruby> insertions, each force a style recalculation (zdPrefillBoundaryCache).
function createScanJob(roots) {
  return { roots: roots, index: 0, stack: [], boundaryCache: zdCreateBoundaryCache(roots) };
}

// The time a slice that starts now may run until. Without timers there is nowhere to continue,
// so the scan then stays fully synchronous.
// A hidden document is not sliced either: nobody is watching it stutter, and a background tab
// throttles timers to about one a second, which would stretch a long scan to minutes.
function scanDeadline() {
  if (doc.hidden === true || typeof window.setTimeout !== 'function') {
    return Infinity;
  }
  return zdScanClock() + SETTINGS.scanSliceMs;
}

function runScanJob(job, deadline) {
  boundaryCache = job.boundaryCache;
  return zdRunScanJob(job, deadline, scanHooks);
}

var scanHooks = {
  // A mutation can queue a descendant directly, bypassing the tree walk from the body, so the
  // ancestors are checked here -- once per root -- and the descent only ever looks at the node it is on.
  canStart: function (node) {
    for (var ancestor = node.parentNode; ancestor; ancestor = ancestor.parentNode || ancestor.host) {
      if (ancestor.nodeType === Node.ELEMENT_NODE && isExcludedElement(ancestor)) return false;
    }
    return true;
  },
  enter: function (node) {
    // `isConnected` is true for a node reachable from the document either directly or through
    // an attached shadow tree, unlike `doc.body.contains(node)` -- which a ShadowRoot always
    // fails, since a shadow tree is a separate root, not a descendant in the light-DOM sense.
    if (!node.isConnected) return false;
    if (node.nodeType === Node.TEXT_NODE) {
      if (mode === 'overlay' || zdTakesRuby(node)) annotateTextNode(node);
    } else if (node.nodeType === Node.ELEMENT_NODE) return !isExcludedElement(node);
    return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
  },
  enterShadow: watchShadowRootFor,
  requeue: function (parent) {
    newNodes.add(parent);
  },
};

function cancelScanContinuation() {
  if (scanContinuation) {
    scanContinuation();
    scanContinuation = null;
  }
}

// Drops an in-flight sliced scan and its pending continuation.
function cancelScan() {
  scanGeneration++;
  scanJob = null;
  scanPasses = 0;
  cancelScanContinuation();
}

// Continues a paused scan in a later task.
function scheduleScanContinuation() {
  var generation = scanGeneration;
  scanContinuation = zdScheduleSlice(function () {
    scanContinuation = null;
    if (generation === scanGeneration && enabled && rescanNow) rescanNow();
  }, SETTINGS.scanIdleTimeoutMs);
}

// A ShadowRoot is itself a DocumentFragment, so scanTextNodes already knows how to walk its
// childNodes once handed one -- what it does not get for free is future observation, which
// needs its own explicit observe() call per shadow root (see the comment on `observer` above).
// The safety net behind the MutationObserver and the frame callback: a self-rescheduling timer
// for what they miss (a hidden tab never runs frame callbacks, leftovers of a bounded pass, text a
// page translator rewrites where nothing is observed). It starts at rescanIntervalMs, doubles up
// to rescanIdleMaxMs while polls find nothing, and drops back as soon as a poll finds work or a
// mutation is observed (poll.wake). A backed-off poll would leave a mutation waiting for seconds;
// one already at the short interval is left alone, so a steady stream of mutations cannot keep
// postponing it (zdCreateBackoffPoll, zd-userscript-common.js). It stops re-arming once disabled.
var poll = zdCreateBackoffPoll({
  intervalMs: SETTINGS.rescanIntervalMs,
  maxMs: SETTINGS.rescanIdleMaxMs,
  run: function () {
    return rescanNow();
  },
  isActive: function () {
    return enabled;
  },
  setTimeout: function (callback, ms) {
    return window.setTimeout(callback, ms);
  },
  clearTimeout: function (handle) {
    zdClearTimer(handle);
  },
});
