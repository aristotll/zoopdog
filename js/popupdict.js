// ===============================
// https://stackoverflow.com/a/17694760

var saveSelection, restoreSelection;

if (window.getSelection && document.createRange) {
  saveSelection = function (containerEl) {
    var doc = containerEl.ownerDocument,
      win = doc.defaultView;
    var range = win.getSelection().getRangeAt(0);
    var preSelectionRange = range.cloneRange();
    preSelectionRange.selectNodeContents(containerEl);
    preSelectionRange.setEnd(range.startContainer, range.startOffset);
    var start = preSelectionRange.toString().length;

    return {
      start: start,
      end: start + range.toString().length,
    };
  };

  restoreSelection = function (containerEl, savedSel) {
    var doc = containerEl.ownerDocument,
      win = doc.defaultView;
    var charIndex = 0,
      range = doc.createRange();
    range.setStart(containerEl, 0);
    range.collapse(true);
    var nodeStack = [containerEl],
      node,
      foundStart = false,
      stop = false;

    while (!stop && (node = nodeStack.pop())) {
      if (node.nodeType == 3) {
        var nextCharIndex = charIndex + node.length;
        if (!foundStart && savedSel.start >= charIndex && savedSel.start <= nextCharIndex) {
          range.setStart(node, savedSel.start - charIndex);
          foundStart = true;
        }
        if (foundStart && savedSel.end >= charIndex && savedSel.end <= nextCharIndex) {
          range.setEnd(node, savedSel.end - charIndex);
          stop = true;
        }
        charIndex = nextCharIndex;
      } else {
        var i = node.childNodes.length;
        while (i--) {
          nodeStack.push(node.childNodes[i]);
        }
      }
    }

    var sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };
} else if (document.selection) {
  saveSelection = function (containerEl) {
    var doc = containerEl.ownerDocument;
    var selectedTextRange = doc.selection.createRange();
    var preSelectionTextRange = doc.body.createTextRange();
    preSelectionTextRange.moveToElementText(containerEl);
    preSelectionTextRange.setEndPoint('EndToStart', selectedTextRange);
    var start = preSelectionTextRange.text.length;

    return {
      start: start,
      end: start + selectedTextRange.text.length,
    };
  };

  restoreSelection = function (containerEl, savedSel) {
    var doc = containerEl.ownerDocument;
    var textRange = doc.body.createTextRange();
    textRange.moveToElementText(containerEl);
    textRange.collapse(true);
    textRange.moveEnd('character', savedSel.end);
    textRange.moveStart('character', savedSel.start);
    textRange.select();
  };
}

// ===============================

var textField = document.getElementById('textfield');
var mySel;
textField.addEventListener('focus', function () {
  var range = document.createRange();
  range.selectNodeContents(this);
  var sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  mySel = saveSelection(this);
});

textField.addEventListener('blur', function () {
  if (window.getSelection) {
    window.getSelection().removeAllRanges();
  } else if (document.selection) {
    document.selection.empty();
  }
});

var stripHTML = (el) => {
  el.innerHTML = zdBrowserRuntime.cleanPastedHtml(el.innerHTML);
  restoreSelection(el, mySel);
};

// `paste` fires before the browser inserts the pasted markup, so the field is cleaned once the
// insertion is done: the `input` event that follows a paste or a drop.
textField.addEventListener('input', function (e) {
  if (e.inputType !== 'insertFromPaste' && e.inputType !== 'insertFromDrop') return;
  mySel = saveSelection(this);
  stripHTML(this);
});

textField.addEventListener('keyup', function (e) {
  // adapted from https://stackoverflow.com/a/35761139
  //if the last character is a zero-width space, remove it
  var lastCharCode = this.innerHTML.charCodeAt(this.innerHTML.length - 1);
  if (lastCharCode == 8203) {
    this.innerHTML = this.innerHTML.slice(0, -1);
  }

  mySel = saveSelection(this);
  if (e.which === 13) {
    var selection = window.getSelection();
    var range = selection.getRangeAt(0);
    var zwsp = document.createTextNode('\u200B');
    var textNodeParent = document.getSelection().anchorNode.parentNode;
    var inSpan = textNodeParent.nodeName == 'SPAN';
    var span = document.createElement('span');

    // if the carat is inside a <span>, move it out of the <span> tag
    if (inSpan) {
      range.setStartAfter(textNodeParent);
      range.setEndAfter(textNodeParent);
      // create a new span on the next line
      range.insertNode(span);
      range.setStart(span, 0);
      range.setEnd(span, 0);
    }

    // add a zero-width character
    range.insertNode(zwsp);
    range.setStartBefore(zwsp);
    range.setEndBefore(zwsp);

    // insert the new range
    selection.removeAllRanges();
    selection.addRange(range);
    zwsp.parentNode.removeChild(zwsp);
    return false;
  } else if (e.which === 8) {
    this.innerHTML = this.innerHTML.replace(/(<br>)*$/iu, '');
    stripHTML(this);
    this.innerHTML = this.innerHTML.replace(/(<br>)*$/iu, '');
    stripHTML(this);
  } else {
    stripHTML(this);
  }
});

// getWordAndContext, zdDashFallback, generateCandidates, zdMostWords and mouseInRects come from
// zd-extension/js/zd-words.js, loaded by popupdict.html before this file.

const dunzo = () => {
  window.setTimeout(function () {
    var dunzo = document.createElement('div');
    dunzo.classList.add('dunzo');
    document.body.append(dunzo);
  }, 2000);
};

function initializePopupDictionary() {
  // Dexie cannot change an existing store's primary key. The legacy "entries"
  // cache used a different auto-incrementing key, so leave it untouched and
  // rebuild the grouped dictionary in its own database.
  const db = new Dexie('zoopdog-website-dictionary');
  db.version(1).stores({
    entries: '&key,*headwords',
    metadata: '&key',
  });

  const jsonURL = 'zd-extension/js/vnedict.json';
  const metadataURL = 'zd-extension/js/vnedict.meta.json';
  const status = document.getElementById('dictionary-status');
  const retry = document.getElementById('dictionary-retry');

  const loadText = (url, mutable = false, signal) => {
    if (location.protocol === 'file:') {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', url);
        const abort = () => request.abort();
        if (signal?.aborted) return reject(signal.reason);
        signal?.addEventListener('abort', abort, { once: true });
        request.onloadend = () => signal?.removeEventListener('abort', abort);
        request.onabort = () => reject(new Error('Dictionary fetch aborted'));
        request.onload = () => {
          if (request.status === 0 || (request.status >= 200 && request.status < 300)) {
            resolve(request.responseText);
          } else {
            reject(new Error(`HTTP ${request.status} loading ${url}`));
          }
        };
        request.onerror = () => reject(new Error(`Unable to load ${url}`));
        request.send();
      });
    }
    return fetch(url, { signal, ...(mutable ? { cache: 'no-store' } : {}) }).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} loading ${url}`);
      return response.text();
    });
  };
  const digest =
    globalThis.crypto && globalThis.crypto.subtle
      ? async (text) => {
          const bytes = new TextEncoder().encode(text);
          const result = await globalThis.crypto.subtle.digest('SHA-256', bytes);
          return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
        }
      : null;
  const renderState = (readiness) => {
    const remedy = readiness.error ? readiness.error.remedy : '';
    const labels = {
      'checking-cache': 'Using the saved dictionary while checking for updates…',
      'ready-current': `Dictionary ready (${readiness.entryCount} entries).`,
      'ready-refreshed': `Dictionary refreshed (${readiness.entryCount} entries).`,
      'ready-stale': `Using the previous dictionary. ${remedy}`,
      unavailable: `Dictionary unavailable. ${remedy}`,
    };
    status.textContent = labels[readiness.state] || `Dictionary state: ${readiness.state}`;
    status.dataset.state = readiness.state;
    retry.hidden = !['ready-stale', 'unavailable'].includes(readiness.state);
  };
  let resolveLookup;
  let lookupReady;
  const coordinator = zdDictionaryRuntime.createCoordinator({
    adapter: zdDictionaryRuntime.createDexieAdapter(db),
    fetchMetadata: async (signal) => {
      const text = await loadText(metadataURL, true, signal);
      try {
        return JSON.parse(text);
      } catch (error) {
        throw new zdDictionaryRuntime.RuntimeError(
          zdDictionaryRuntime.ERRORS.METADATA_INVALID,
          'Runtime dictionary metadata is not valid JSON',
          error
        );
      }
    },
    fetchDictionaryText: (metadata, signal) =>
      loadText(metadata.payload ? `zd-extension/js/${metadata.payload}` : jsonURL, !metadata.payload, signal),
    digest: digest,
    onState: renderState,
    onCached: () => {
      resolveLookup(true);
      renderState({ state: 'checking-cache' });
      dunzo();
    },
  });
  function startDictionaryCheck(force = false) {
    let ready;
    lookupReady = new Promise((resolve) => {
      ready = resolve;
    });
    resolveLookup = ready;
    return coordinator.ensureReady({ force }).then(
      (readiness) => {
        renderState(readiness);
        ready(readiness.state !== zdDictionaryRuntime.STATES.UNAVAILABLE);
        if (!force) dunzo();
      },
      () => {
        ready(false);
        renderState({ state: 'unavailable', error: { remedy: 'Try loading the dictionary again.' } });
      }
    );
  }
  startDictionaryCheck();
  retry.addEventListener('click', () => {
    retry.disabled = true;
    startDictionaryCheck(true).finally(() => {
      retry.disabled = false;
    });
  });

  if (!/Chrome|Firefox/.test(navigator.userAgent)) {
    alert('This demo page is not compatible with Safari.\nPlease use Chrome instead.');
  }

  Pace.on('done', function () {
    textField.style.opacity = 1;
    Array.from(document.getElementsByClassName('pace')).forEach(function (el) {
      el.style.pointerEvents = 'auto';
    });
    document.getElementById('loading-message').style.display = 'none';
    document.getElementById('instructions').style.display = 'block';
  });

  window.highlighter = new Highlighter();
  window.popup = new ResultFrame('zd-extension/frame.html');
  // The sandbox has an opaque origin and cannot read our storage. Send only the look ID
  // and size flag over the existing bound MessagePort, including when the iframe is first opened.
  window.popup.getLook = () => zdSiteLook.id;
  const styleKey = zdLooks.popupStyleKey;
  const popupStyle = zdLooks.create(
    {
      read: () => localStorage.getItem(styleKey),
      write: (id) => localStorage.setItem(styleKey, id),
      subscribe: (receive) =>
        window.addEventListener('storage', (event) => {
          if (event.storageArea === localStorage && (event.key === styleKey || event.key === null))
            receive(event.newValue);
        }),
    },
    (style) => {
      if (window.popup.port) void window.popup.send({ type: 'popup-style', style });
    },
    zdLooks.popupStyles
  );
  popupStyle.bind(/** @type {HTMLSelectElement} */ (document.getElementById('popup-style-menu')));
  window.popup.getPopupStyle = () => popupStyle.id;
  window.popup.getLargeType = () => zdSiteSize.enabled;
  window.popup.getView = () => document.documentElement.dataset.zdView || 'classic';
  window.popup.onView = (view) => document.dispatchEvent(new CustomEvent('zd:popup-view', { detail: view }));
  document.addEventListener('zd:view-change', () => {
    if (window.popup.port) void window.popup.send({ type: 'view', view: window.popup.getView() });
  });
  document.addEventListener('zd:text-size-change', () => {
    if (window.popup.port) void window.popup.send({ type: 'text-size', large: zdSiteSize.enabled });
  });
  document.addEventListener('zd:look-change', () => {
    if (window.popup.port) void window.popup.send({ type: 'look', look: zdSiteLook.id });
  });
  const dialectMenu = document.getElementById('dialect-menu');
  window.popup.dialect = dialectMenu.value;
  dialectMenu.addEventListener('change', () => {
    window.popup.dialect = dialectMenu.value;
  });
  window.zoopdogIsOn = true;
  const lookupTasks = zdBrowserRuntime.createLatestTask();
  const self = window;
  let oldWord = null;
  let oldOrigin = null;
  // Latest unprocessed mousemove point and its animation-frame request (see the mousemove handler).
  let pendingMouse = null;
  let pendingFrame = 0;

  const toggleLock = () => {
    self.highlighter.toggleLock();
    self.popup.toggleLock();
  };
  self.popup.onToggleLock = toggleLock;
  const invalidateLookup = () => {
    pendingMouse = null;
    lookupTasks.invalidate();
    oldWord = null;
    oldOrigin = null;
  };

  const dismissPopup = () => {
    if (self.popup.container.style.visibility !== 'visible') return;
    const returnFocus = document.activeElement === self.popup.container;
    if (self.popup.locked) toggleLock();
    invalidateLookup();
    self.highlighter.off();
    self.popup.hide();
    if (returnFocus) document.querySelector('.zd-view-choice select')?.focus({ preventScroll: true });
  };
  self.popup.onDismiss = dismissPopup;

  window.addEventListener('resize', function (e) {
    invalidateLookup();
    self.highlighter.off();
    self.popup.hide();
    self.highlighter.resize();
  });

  textField.addEventListener('scroll', function (e) {
    invalidateLookup();
    self.highlighter.off();
    self.popup.hide();
  });

  textField.addEventListener('mouseout', function (e) {
    if (
      e.relatedTarget === self.popup.container ||
      (e.relatedTarget instanceof Node && textField.contains(e.relatedTarget))
    )
      return;
    invalidateLookup();
    self.highlighter.off();
    self.popup.hide();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') dismissPopup();
    else if (e.key === 'Shift' || e.which === 16) toggleLock();
  });

  // Touch and pen have no hover.
  textField.addEventListener('pointerup', function (e) {
    if (e.pointerType !== 'mouse') {
      invalidateLookup();
      hoverAtPoint({ x: e.clientX, y: e.clientY });
    }
  });

  // mousemove can fire many times per frame and each lookup walks the DOM around the pointer, so
  // moves are coalesced: only the latest point is looked up, once per animation frame. The event
  // is not kept, just its coordinates. Without requestAnimationFrame the move runs immediately.
  textField.addEventListener('mousemove', function (e) {
    const mouse = { x: e.clientX, y: e.clientY };
    if (typeof window.requestAnimationFrame !== 'function') {
      hoverAtPoint(mouse);
      return;
    }
    pendingMouse = mouse;
    if (pendingFrame) return;
    pendingFrame = window.requestAnimationFrame(() => {
      const latest = pendingMouse;
      pendingFrame = 0;
      pendingMouse = null;
      if (latest) hoverAtPoint(latest);
    });
  });

  async function hoverAtPoint(mouse) {
    if (self.popup.locked || !self.zoopdogIsOn) return true;

    if (self.highlighter.highlights.length && mouseInRects(mouse, self.highlighter.highlights)) return true;

    var origin = getWordAndContext(mouse);
    var el = document.elementFromPoint(mouse.x, mouse.y);

    if (!origin || !origin.word || !el) {
      invalidateLookup();
      self.highlighter.off();
      self.popup.hide();
      return true;
    }

    if (Array.from(el.childNodes).indexOf(origin.node) === -1) {
      invalidateLookup();
      self.highlighter.off();
      self.popup.hide();
      return true;
    }
    if (
      origin.word === oldWord &&
      oldOrigin &&
      origin.node === oldOrigin.node &&
      origin.begin === oldOrigin.begin &&
      origin.context === oldOrigin.context &&
      origin.part?.begin === oldOrigin.part?.begin
    )
      return true;
    self.highlighter.off();
    self.popup.hide();
    oldWord = origin.word;
    oldOrigin = origin;
    const task = lookupTasks.begin();

    const canLookup = await lookupReady;
    if (!lookupTasks.isCurrent(task)) return false;
    if (!canLookup) {
      oldWord = null;
      return false;
    }

    try {
      let results = [];
      // A hyphenated word without an entry of its own is looked up again by its parts (zdDashFallback).
      for (let next = origin; next; next = zdDashFallback(origin, results.length ? results[0].key : '')) {
        origin = next;
        const searchTerm = origin.word.replace(/[Đ\u00D0]/gu, 'đ');
        const keysArray = await db.entries.where('headwords').startsWithIgnoreCase(`${searchTerm} `).uniqueKeys();
        if (!lookupTasks.isCurrent(task)) return false;
        const candidates = generateCandidates(origin.context, zdMostWords(keysArray));
        results = await db.entries.where('headwords').anyOfIgnoreCase(candidates).distinct().toArray();
        if (!lookupTasks.isCurrent(task)) return false;
        results.sort((a, b) => b.headwords[0].split(' ').length - a.headwords[0].split(' ').length);
      }
      if (!results.length) {
        oldWord = null;
        return false;
      }
      const numOfWordsToHighlight = results[0].headwords[0].split(' ').length;
      await self.popup.inject();
      if (!lookupTasks.isCurrent(task)) return false;
      self.highlighter.on(origin.node, origin.begin, numOfWordsToHighlight, !results[0].key.includes('-'));
      await self.popup.populate(results);
      if (!lookupTasks.isCurrent(task)) return false;
      if (self.highlighter.highlights.length) await self.popup.show(self.highlighter.highlights[0]);
      setTimeout(() => {
        if (lookupTasks.isCurrent(task)) oldWord = null;
      }, 500);
    } catch (error) {
      if (lookupTasks.isCurrent(task)) oldWord = null;
      console.error('Dictionary lookup failed:', error);
    }
  }
}

zdBrowserRuntime.runWhenReady(document, initializePopupDictionary);
