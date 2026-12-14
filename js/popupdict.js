// ===============================
// https://stackoverflow.com/a/17694760

var saveSelection, restoreSelection;

if (window.getSelection && document.createRange) {
  saveSelection = function(containerEl) {
    var doc = containerEl.ownerDocument, win = doc.defaultView;
    var range = win.getSelection().getRangeAt(0);
    var preSelectionRange = range.cloneRange();
    preSelectionRange.selectNodeContents(containerEl);
    preSelectionRange.setEnd(range.startContainer, range.startOffset);
    var start = preSelectionRange.toString().length;

    return {
      start: start,
      end: start + range.toString().length
    };
  };

  restoreSelection = function(containerEl, savedSel) {
      var doc = containerEl.ownerDocument, win = doc.defaultView;
      var charIndex = 0, range = doc.createRange();
      range.setStart(containerEl, 0);
      range.collapse(true);
      var nodeStack = [containerEl], node, foundStart = false, stop = false;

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
  saveSelection = function(containerEl) {
    var doc = containerEl.ownerDocument;
    var selectedTextRange = doc.selection.createRange();
    var preSelectionTextRange = doc.body.createTextRange();
    preSelectionTextRange.moveToElementText(containerEl);
    preSelectionTextRange.setEndPoint("EndToStart", selectedTextRange);
    var start = preSelectionTextRange.text.length;

    return {
      start: start,
      end: start + selectedTextRange.text.length
    };
  };

  restoreSelection = function(containerEl, savedSel) {
    var doc = containerEl.ownerDocument;
    var textRange = doc.body.createTextRange();
    textRange.moveToElementText(containerEl);
    textRange.collapse(true);
    textRange.moveEnd("character", savedSel.end);
    textRange.moveStart("character", savedSel.start);
    textRange.select();
  };
}

// ===============================

var textField = document.getElementById('textfield')
var mySel
textField.addEventListener('focus', function(){
  var range = document.createRange()
  range.selectNodeContents(this)
  var sel = window.getSelection()
  sel.removeAllRanges()
  sel.addRange(range)
  mySel = saveSelection(this)
})

textField.addEventListener('blur', function(){
  if (window.getSelection) {
    window.getSelection().removeAllRanges();
  } else if (document.selection) {
    document.selection.empty();
  }
})

var stripHTML = (el) => {
  el.innerHTML = zdBrowserRuntime.cleanPastedHtml(el.innerHTML)
  restoreSelection(el, mySel)
}

// `paste` fires before the browser inserts the pasted markup, so the field is cleaned once the
// insertion is done: the `input` event that follows a paste or a drop.
textField.addEventListener('input', function(e) {
  if (e.inputType !== 'insertFromPaste' && e.inputType !== 'insertFromDrop') return
  mySel = saveSelection(this)
  stripHTML(this)
})

textField.addEventListener('keyup', function(e) {

  // adapted from https://stackoverflow.com/a/35761139
  //if the last character is a zero-width space, remove it
  var lastCharCode = this.innerHTML.charCodeAt(this.innerHTML.length - 1)
  if (lastCharCode == 8203) {
    this.innerHTML = this.innerHTML.slice(0, -1)
  }

  mySel = saveSelection(this)
  if (e.which === 13) {
    var selection = window.getSelection();
    var range = selection.getRangeAt(0);
    var zwsp = document.createTextNode("\u200B");
    var textNodeParent = document.getSelection().anchorNode.parentNode;
    var inSpan = textNodeParent.nodeName == "SPAN";
    var span = document.createElement("span");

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
    zwsp.parentNode.removeChild(zwsp)
    return false;

  } else if (e.which === 8) {

    this.innerHTML = this.innerHTML.replace(/(<br>)*$/iu, "")
    stripHTML(this)
    this.innerHTML = this.innerHTML.replace(/(<br>)*$/iu, "")
    stripHTML(this)

  } else {

    stripHTML(this)

  }

})

// getWordAndContext, generateCandidates, zdMostWords and mouseInRects come from
// zd-extension/js/zd-words.js, loaded by popupdict.html before this file.

const dunzo = () => {
  window.setTimeout(function(){
    var dunzo = document.createElement('div')
    dunzo.classList.add('dunzo')
    document.body.append(dunzo)
  }, 2000)
}

// The demo's IndexedDB store. Schema v4: rows moved from one-per-source-headword ({vn, en}) to one
// grouped row per normalized key ({key, headwords, en}); see zd-dictionary-runtime.js's
// ZD_DICTIONARY_METADATA_SCHEMA_VERSION bump. `key` is the unique lookup identity; the
// multi-entry `*headwords` index lets a prefix/exact search match any display variant.
function openEntriesDatabase() {
  const db = new Dexie("entries")
  db.version(2).stores({
    entries: '++,vn,en',
  })
  db.version(3).stores({
    entries: '++,vn,en',
    metadata: '&key',
  })
  db.version(4).stores({
    entries: '&key,*headwords',
    metadata: '&key',
  })
  return db
}

// A text file of the site, also from a page opened as file:// (where fetch is refused).
const loadText = (url) => {
  if (location.protocol === 'file:') {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest()
      request.open('GET', url)
      request.onload = () => {
        if (request.status === 0 || (request.status >= 200 && request.status < 300)) {
          resolve(request.responseText)
        } else {
          reject(new Error(`HTTP ${request.status} loading ${url}`))
        }
      }
      request.onerror = () => reject(new Error(`Unable to load ${url}`))
      request.send()
    })
  }
  return fetch(url).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status} loading ${url}`)
    return response.text()
  })
}

// Installs or refreshes the dictionary in `db`, shows its state under the text field, and wires the
// Retry button. `ready()` is the latest install's outcome, which every lookup waits for.
function startDictionary(db) {
  const jsonURL = 'zd-extension/js/vnedict.json'
  const metadataURL = 'zd-extension/js/vnedict.meta.json'
  const status = document.getElementById('dictionary-status')
  const retry = document.getElementById('dictionary-retry')

  const digest = (globalThis.crypto && globalThis.crypto.subtle) ? async (text) => {
    const bytes = new TextEncoder().encode(text)
    const result = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('')
  } : null
  const renderState = (readiness) => {
    const remedy = readiness.error ? readiness.error.remedy : ''
    const labels = {
      'ready-current': `Dictionary ready (${readiness.entryCount} entries).`,
      'ready-refreshed': `Dictionary refreshed (${readiness.entryCount} entries).`,
      'ready-stale': `Using the previous dictionary. ${remedy}`,
      unavailable: `Dictionary unavailable. ${remedy}`
    }
    status.textContent = labels[readiness.state] || `Dictionary state: ${readiness.state}`
    status.dataset.state = readiness.state // style.styl colours the line by state
    retry.hidden = !['ready-stale', 'unavailable'].includes(readiness.state)
  }
  const coordinator = zdDictionaryRuntime.createCoordinator({
    adapter: zdDictionaryRuntime.createDexieAdapter(db),
    fetchMetadata: async () => {
      const text = await loadText(metadataURL)
      try {
        return JSON.parse(text)
      } catch (error) {
        throw new zdDictionaryRuntime.RuntimeError(
          zdDictionaryRuntime.ERRORS.METADATA_INVALID,
          'Runtime dictionary metadata is not valid JSON',
          error
        )
      }
    },
    fetchDictionaryText: (metadata) => loadText(metadata.payload ? `zd-extension/js/${metadata.payload}` : jsonURL),
    digest: digest,
    onState: renderState
  })
  let dictionaryReady = coordinator.ensureReady().then((readiness) => {
    renderState(readiness)
    dunzo()
    return readiness
  })
  retry.addEventListener('click', () => {
    retry.disabled = true
    dictionaryReady = coordinator.ensureReady({force: true}).then((readiness) => {
      retry.disabled = false
      renderState(readiness)
      return readiness
    })
  })
  return {ready: () => dictionaryReady}
}

// The page around the text field: the Safari warning and what shows once Pace finished loading.
function wireDemoPage() {
  if (!/Chrome|Firefox/.test(navigator.userAgent)) {
    alert("This demo page is not compatible with Safari.\nPlease use Chrome instead.")
  }

  Pace.on('done', function(){
    textField.style.opacity = 1
    Array.from(document.getElementsByClassName('pace')).forEach(function(el){
      el.style.pointerEvents = 'auto'
    })
    document.getElementById('loading-message').style.display = 'none'
    document.getElementById('instructions').style.display = 'block'
  })
}

function initializePopupDictionary() {
  const db = openEntriesDatabase()
  const dictionary = startDictionary(db)
  wireDemoPage()

  window.highlighter = new Highlighter()
  window.popup = new ResultFrame('zd-extension/frame.html')
  const dialectMenu = document.getElementById('dialect-menu')
  window.popup.dialect = dialectMenu.value
  dialectMenu.addEventListener('change', () => {
    window.popup.dialect = dialectMenu.value
  })
  window.zoopdogIsOn = true
  wireHoverLookup(createHover(db, dictionary))
}

// The hover lookup's state: the latest lookup task, the word it was for, and the latest
// unprocessed mousemove point with its animation-frame request (see the mousemove handler).
function createHover(db, dictionary) {
  return {db, dictionary, lookupTasks: zdBrowserRuntime.createLatestTask(), oldWord: null, pendingMouse: null, pendingFrame: 0}
}

function invalidateLookup(hover) {
  hover.pendingMouse = null
  hover.lookupTasks.invalidate()
  hover.oldWord = null
}

function hideResult() {
  window.highlighter.off()
  window.popup.hide()
}

function wireHoverLookup(hover) {
  const self = window
  const toggleLock = () => {
    self.highlighter.toggleLock()
    self.popup.toggleLock()
  }
  self.popup.onToggleLock = toggleLock

  window.addEventListener('resize', function(e){
    invalidateLookup(hover)
    hideResult()
    self.highlighter.resize()
  })

  textField.addEventListener('scroll', function(e){
    invalidateLookup(hover)
    hideResult()
  })

  textField.addEventListener('mouseout', function(e){
    invalidateLookup(hover)
    hideResult()
  })

  window.addEventListener('keydown', e => {
    if (e.key === 'Shift' || e.which === 16) toggleLock()
  })

  // Touch and pen have no hover: a tap looks the word under it up, as the userscript does.
  textField.addEventListener('pointerup', function(e){
    if (e.pointerType === 'mouse') return
    hoverAtPoint(hover, {x: e.clientX, y: e.clientY})
  })

  // mousemove can fire many times per frame and each lookup walks the DOM around the pointer, so
  // moves are coalesced: only the latest point is looked up, once per animation frame. The event
  // is not kept, just its coordinates. Without requestAnimationFrame the move runs immediately.
  textField.addEventListener('mousemove', function(e){
    const mouse = {x: e.clientX, y: e.clientY}
    if (typeof window.requestAnimationFrame !== 'function') {
      hoverAtPoint(hover, mouse)
      return
    }
    hover.pendingMouse = mouse
    if (hover.pendingFrame) return
    hover.pendingFrame = window.requestAnimationFrame(() => {
      const latest = hover.pendingMouse
      hover.pendingFrame = 0
      hover.pendingMouse = null
      if (latest) hoverAtPoint(hover, latest)
    })
  })
}

async function hoverAtPoint(hover, mouse){
  const self = window

  if (self.popup.locked || !self.zoopdogIsOn) return true

  if (self.highlighter.highlights.length && mouseInRects(mouse, self.highlighter.highlights)) return true

  var origin = getWordAndContext(mouse)
  var el = document.elementFromPoint(mouse.x, mouse.y)

  if (!origin || !origin.word || !el) {
    invalidateLookup(hover)
    hideResult()
    return true
  }

  hideResult()

  if (Array.from(el.childNodes).indexOf(origin.node) === -1) {
    invalidateLookup(hover)
    return true
  }
  if (origin.word === hover.oldWord) return true
  hover.oldWord = origin.word
  const task = hover.lookupTasks.begin()

  const readiness = await hover.dictionary.ready()
  if (!hover.lookupTasks.isCurrent(task)) return false
  if (readiness.state === zdDictionaryRuntime.STATES.UNAVAILABLE) {
    hover.oldWord = null
    return false
  }

  try {
    return await showEntries(hover, origin, task)
  } catch (error) {
    if (hover.lookupTasks.isCurrent(task)) hover.oldWord = null
    console.error('Dictionary lookup failed:', error)
  }
}

// Looks the hovered word and the words after it up in the store and shows the longest match;
// false when nothing matched or a newer hover took over meanwhile.
async function showEntries(hover, origin, task) {
  const self = window
  const {db, lookupTasks} = hover
  var searchTerm = origin.word.replace(/[Đ\u00D0]/ug, "đ")
  const keysArray = await db.entries.where('headwords').startsWithIgnoreCase(`${searchTerm} `).uniqueKeys()
  if (!lookupTasks.isCurrent(task)) return false
  const candidates = generateCandidates(origin.context, zdMostWords(keysArray))
  const results = await db.entries.where('headwords').anyOfIgnoreCase(candidates).distinct().toArray()
  if (!lookupTasks.isCurrent(task)) return false
  if (!results.length) {
    hover.oldWord = null
    return false
  }
  results.sort((a, b) => b.headwords[0].split(' ').length - a.headwords[0].split(' ').length)
  const numOfWordsToHighlight = results[0].headwords[0].split(' ').length
  await self.popup.inject()
  if (!lookupTasks.isCurrent(task)) return false
  self.highlighter.on(origin.node, origin.begin, numOfWordsToHighlight)
  await self.popup.populate(results)
  if (!lookupTasks.isCurrent(task)) return false
  if (self.highlighter.highlights.length) await self.popup.show(self.highlighter.highlights[0])
  setTimeout(() => {
    if (lookupTasks.isCurrent(task)) hover.oldWord = null
  }, 500)
  return true
}

zdBrowserRuntime.runWhenReady(document, initializePopupDictionary)
