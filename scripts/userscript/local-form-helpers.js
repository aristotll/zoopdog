// A fragment of the -local popup build, moved out of popupdict-local.runtime.js verbatim.
// scripts/build-popupdict-userscript.js concatenates it (LOCAL_RUNTIME_SOURCES) inside the one IIFE of
// popupdict.runtime.js, so it shares that scope; nothing here is exported or imported.
// Holds: the clipboard helper, the "Refresh all" list and button wiring, the datalist / autofill helpers shared by
// the two modal forms and the engine rotator.
// Relies on shared-IIFE globals declared elsewhere:
// zooGetJSON (local-server.js), zooFetchNotesAll and ZOO_NOTES_ALL_REDRAW_MS (local-requests.js)
// and zooSetModalStatus (local-modal.js).

/** A datalist that matches anywhere in a rendering (zooWireContainingDatalist), with what it holds and its input. */
/** @typedef {HTMLElement & {_containingCandidates?: string[], _containingInput?: HTMLInputElement}} ZooContainingDatalist */
/** A field with an autofilled default; `_zooPointerFocus` is set while a mouse press focused it. */
/** @typedef {HTMLInputElement & {_zooPointerFocus?: boolean}} ZooAutofillInput */

// GM_setClipboard first (works on any page), then the async clipboard API,
// then a hidden textarea + the legacy copy command for plain-HTTP pages.
/** @param {string} text @returns {Promise<void>} */
function zooCopyText(text) {
  if (typeof GM_setClipboard === 'function') {
    GM_setClipboard(text);
    return Promise.resolve();
  }
  function legacy() {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok ? Promise.resolve() : Promise.reject(new Error('copy failed'));
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(legacy);
  }
  return legacy();
}

// The "Refresh all" list. Every row is finished by book-translator (notes_grouping.py, notes_merge_rules.py): label,
// text, the buttons (`actions`: label + GET; `choose` adds a pick list, `disabled` a reason) and a row's wordings
// (`variants`, each with its own label, Copy and buttons). Nothing is derived here. A button's reply that carries `rows`
// (a join/split/undo) is drawn at once; a wordings list the user opened stays open across redraws.
// Mirrors renderNotesRows in book-translator's shared/suggest.js.
// The pick lists a redraw replaces: whether each was open and which rows were ticked, by the join button's key. The answers
// keep streaming in while the user chooses, so every redraw rebuilds the list from the new rows and puts that choice back
// (a row that has vanished from the options drops out of the selection).
/** @type {Record<string, {open: boolean, ticked: string[]}>} */
var zooJoinMemory = {};
/** @param {HTMLElement} list @param {ZooNotesRow[]} rows @param {ZooNotesJoin | undefined} [onJoined] @param {(rows: ZooNotesRow[]) => void} [onReply] */
function zooRenderNotesAllRows(list, rows, onJoined, onReply) {
  /** @type {Record<string, boolean>} */
  var open = {};
  Array.prototype.forEach.call(
    list.querySelectorAll('details.zd-notes-all-variants'),
    function (/** @type {HTMLDetailsElement} */ d) {
      if (d.open) open[d.dataset.key || ''] = true;
    }
  );
  /** @type {Record<string, {open: boolean, ticked: string[]}>} */
  var memory = {};
  Array.prototype.forEach.call(list.querySelectorAll('.zd-notes-all-join'), function (/** @type {any} */ wrapper) {
    memory[wrapper.dataset.joinKey] = {
      open: !wrapper.querySelector('ul.zd-notes-all-pick').hidden,
      ticked: wrapper.joinTicked ? wrapper.joinTicked.slice() : [],
    };
  });
  if (!rows.length) rows = [{ engines: [], text: '' }];
  /** @type {ZooNotesHooks} */
  var hooks = {
    joined: onJoined,
    redraw: function (next) {
      if (onReply) onReply(next);
      zooRenderNotesAllRows(list, next, onJoined, onReply);
    },
  };
  list.textContent = '';
  /** @param {ZooNotesRow} row @returns {ZooNotesPick[]} */
  function otherPicks(row) {
    return /** @type {ZooNotesPick[]} */ (
      rows
        .filter(function (other) {
          return other !== row && other.pick;
        })
        .map(function (other) {
          return other.pick;
        })
    );
  }
  zooJoinMemory = memory;
  try {
    rows.forEach(function (row) {
      list.appendChild(zooNotesRowItem(row, open, hooks, otherPicks(row)));
    });
  } finally {
    zooJoinMemory = {};
  }
}

/** @param {ZooNotesRow} row @param {Record<string, boolean>} open @param {ZooNotesHooks} hooks @param {ZooNotesPick[]} picks @returns {HTMLLIElement} */
function zooNotesRowItem(row, open, hooks, picks) {
  var li = document.createElement('li');
  if (row.outlier) li.className = 'zd-notes-all-outlier';
  var label = document.createElement('strong');
  label.textContent = row.label ? row.label + (row.unsupported ? '' : ': ') : '';
  li.appendChild(label);
  li.appendChild(
    document.createTextNode(
      row.text ||
        row.message ||
        (row.unsupported
          ? ''
          : row.skipped
            ? '(skipped: limited quota)'
            : row.engines.length
              ? '(no answer)'
              : 'No engine answered.')
    )
  );
  if (row.text) {
    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'zd-notes-all-copy';
    copy.title = 'Copy this translation';
    copy.textContent = 'Copy';
    copy.addEventListener('click', function () {
      zooCopyText(String(row.text)).then(
        function () {
          copy.textContent = 'Copied';
        },
        function () {
          copy.textContent = 'Failed';
        }
      );
      setTimeout(function () {
        copy.textContent = 'Copy';
      }, 1200);
    });
    li.appendChild(document.createTextNode(' '));
    li.appendChild(copy);
  }
  (row.actions || []).forEach(function (action) {
    li.appendChild(document.createTextNode(' '));
    zooNotesActionNodes(action, hooks, picks).forEach(function (node) {
      li.appendChild(node);
    });
  });
  if (row.variants && row.variants.length) {
    var details = document.createElement('details');
    details.className = 'zd-notes-all-variants';
    details.dataset.key = row.text || '';
    details.open = !!open[details.dataset.key];
    var summary = document.createElement('summary');
    summary.textContent = row.variants_label || '';
    var inner = document.createElement('ul');
    row.variants.forEach(function (variant) {
      inner.appendChild(zooNotesRowItem(variant, open, hooks, []));
    });
    details.appendChild(summary);
    details.appendChild(inner);
    li.appendChild(details);
  }
  return li;
}

// One server-made button: a failing channel's toggles and the join/split/undo of a row alike; we only send the GET.
// A button with `choose` opens a pick list (the other rows): a click on a row's text decides at once; a row's check
// box only selects it, and the server's `choose.multi.buttons` (shown once a box is ticked) each send every ticked row in
// `multi.param` (a JSON list of the options' values, in the order they were ticked) with the button's own `params`.
// The options are the other rows' own `pick`. A reply's `joined.text` (made by the server) is copied and handed to
// `hooks.joined` (fills Notes).
// Mirrors notesActionNodes in book-translator's shared/suggest.js.
/** @param {ZooNotesAction} action @param {ZooNotesHooks} hooks @param {ZooNotesPick[]} options @returns {HTMLElement[]} */
function zooNotesActionNodes(action, hooks, options) {
  var button = document.createElement('button');
  button.type = 'button';
  button.className = 'zd-notes-all-copy';
  button.textContent = action.label;
  if (action.title) button.title = action.title;
  if (action.disabled) {
    button.disabled = true;
    button.title = action.disabled;
    return [button];
  }
  /** @param {Record<string, string | number>} extra @param {HTMLElement} trigger */
  function send(extra, trigger) {
    /** @type {Record<string, string>} */
    var params = {};
    var own = action.choose && hooks.joined && hooks.joined.own ? { own: hooks.joined.own() } : {};
    var given = Object.assign({}, action.params, own, extra);
    Object.keys(given).forEach(function (key) {
      params[key] = String(given[key]);
    });
    var label = trigger.textContent;
    /** @type {any} */ (trigger).disabled = true;
    zooGetJSON(action.path, params).then(
      function (/** @type {ZooNotesReply} */ reply) {
        var joined = reply && reply.joined;
        if (joined) {
          if (hooks.joined) hooks.joined(joined.text, joined.note);
          zooCopyText(joined.text).catch(function () {});
        }
        if (reply && reply.rows && reply.rows.length) hooks.redraw(reply.rows);
        else if (joined) {
          trigger.textContent = 'Added to note';
          setTimeout(function () {
            trigger.textContent = label;
            /** @type {any} */ (trigger).disabled = false;
          }, 1200);
        } else trigger.textContent = 'Done';
      },
      function (/** @type {Error} */ error) {
        trigger.textContent = 'Failed';
        trigger.title = (error && error.message) || '';
        /** @type {any} */ (trigger).disabled = false;
      }
    );
  }
  if (!action.choose) {
    button.addEventListener('click', function () {
      send({}, button);
    });
    return [button];
  }
  var picking = action.choose;
  var wrap = document.createElement('span');
  wrap.className = 'zd-notes-all-join';
  var panel = document.createElement('ul');
  panel.className = 'zd-notes-all-pick';
  panel.hidden = true;
  panel.setAttribute('aria-label', picking.prompt);
  var multi = picking.multi;
  /** @type {string[]} */
  var ticked = [];
  /** @type {HTMLInputElement[]} */
  var boxes = [];
  var allBox = document.createElement('input');
  var confirms = ((multi && multi.buttons) || []).map(function (choice) {
    var node = document.createElement('button');
    node.type = 'button';
    node.className = 'zd-notes-all-copy zd-notes-all-confirm';
    node.hidden = true;
    node.title = choice.title || '';
    node.addEventListener('click', function () {
      /** @type {Record<string, string>} */
      var extra = Object.assign({}, choice.params);
      extra[/** @type {any} */ (multi).param] = JSON.stringify(ticked);
      send(extra, node);
    });
    return { node: node, label: choice.label };
  });
  function syncConfirm() {
    /** @type {any} */ (wrap).joinTicked = ticked;
    confirms.forEach(function (confirm) {
      confirm.node.hidden = ticked.length === 0;
      confirm.node.textContent = confirm.label + ' (' + ticked.length + ')';
    });
    allBox.checked = boxes.length > 0 && ticked.length === boxes.length;
    allBox.indeterminate = ticked.length > 0 && ticked.length < boxes.length;
  }
  // Select / unselect all rows at once (the label is the server's `multi.all_label`).
  if (multi && options.length > 1) {
    var head = document.createElement('li');
    head.className = 'zd-notes-all-pick-all';
    allBox.type = 'checkbox';
    allBox.className = 'zd-notes-all-pick-box';
    allBox.title = 'Select or unselect every row';
    allBox.setAttribute('aria-label', multi.all_label || 'Select all');
    allBox.addEventListener('change', function () {
      boxes.forEach(function (box) {
        box.checked = allBox.checked;
      });
      ticked = allBox.checked
        ? options.map(function (o) {
            return o.value;
          })
        : [];
      syncConfirm();
    });
    var caption = document.createElement('span');
    caption.textContent = multi.all_label || 'Select all';
    head.appendChild(allBox);
    head.appendChild(document.createTextNode(' '));
    head.appendChild(caption);
    panel.appendChild(head);
  }
  options.forEach(function (item) {
    var li = document.createElement('li');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'zd-notes-all-pick-box';
    boxes.push(box);
    box.title = 'Select this row; tick several, then confirm';
    box.setAttribute('aria-label', 'Select: ' + item.label);
    box.addEventListener('change', function () {
      ticked = ticked.filter(function (v) {
        return v !== item.value;
      });
      if (box.checked) ticked.push(item.value);
      syncConfirm();
    });
    var text = document.createElement('span');
    text.className = 'zd-notes-all-pick-text';
    text.textContent = item.label;
    text.title = picking.item_title || '';
    text.addEventListener('click', function () {
      /** @type {Record<string, string>} */
      var extra = {};
      extra[picking.param] = item.value;
      send(extra, text);
    });
    li.appendChild(box);
    li.appendChild(document.createTextNode(' '));
    li.appendChild(text);
    panel.appendChild(li);
  });
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', function () {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  });
  panel.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    }
  });
  // `choose.open`: the server's list that starts open. It has one key, so what the user did with it (closed it,
  // ticked rows) holds while new answers change its row's wordings.
  wrap.dataset.joinKey = picking.open ? 'open' : action.label + '|' + ((action.params || {}).texts || '');
  var saved = zooJoinMemory[wrap.dataset.joinKey];
  if (!saved && picking.open) {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  }
  if (saved) {
    // In the order they were ticked: that is the order of the wordings in the note.
    saved.ticked.forEach(function (value) {
      options.forEach(function (item, index) {
        if (item.value !== value) return;
        boxes[index].checked = true;
        ticked.push(value);
      });
    });
    panel.hidden = !saved.open;
    button.setAttribute('aria-expanded', String(saved.open));
  }
  syncConfirm();
  wrap.appendChild(button);
  wrap.appendChild(document.createTextNode(' '));
  confirms.forEach(function (confirm) {
    wrap.appendChild(confirm.node);
    wrap.appendChild(document.createTextNode(' '));
  });
  wrap.appendChild(panel);
  return [wrap];
}

// The Notes field as the target of a join. What the user wrote (or the stored note an update starts from, see
// zooKeepNote) is never overwritten: the joined text goes behind it as one more note. A translated draft or the text of the
// join before is replaced. The undo button next to the field puts the former text back. `dataset.own` is the user's part of
// the field, `dataset.whole` the whole text that was said of (another text: a draft). Mirrors wireJoinedNote in book-translator's suggest.js.
/** @param {HTMLInputElement | HTMLTextAreaElement} notes @param {string} text */
function zooKeepNote(notes, text) {
  notes.value = notes.dataset.own = notes.dataset.whole = text;
}

// A button that rewrites the field (strip punctuation, clear) leaves it whose it was.
/** @param {HTMLInputElement | HTMLTextAreaElement} notes @param {string} text */
function zooRewriteNote(notes, text) {
  if (notes.dataset.whole === notes.value) zooKeepNote(notes, text);
  else notes.value = text;
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement} notes @param {HTMLButtonElement} undo
 * @returns {{join: ZooNotesJoin, forget: () => void}}
 */
function zooWireJoinedNote(notes, undo) {
  var writing = false;
  var former = { text: '', own: '' };
  /** @param {string} text @param {string} own */
  function write(text, own) {
    writing = true;
    notes.value = notes.dataset.whole = text;
    notes.dataset.own = own;
    // The same `input` event a keystroke fires, so the form's own edit tracking and preview reset see the change.
    if (typeof Event === 'function') notes.dispatchEvent(new Event('input', { bubbles: true }));
    writing = false;
  }
  notes.addEventListener('input', function () {
    if (writing) return;
    notes.dataset.own = notes.dataset.whole = notes.value;
    undo.hidden = true;
  });
  undo.addEventListener('click', function () {
    write(former.text, former.own);
    undo.hidden = true;
    notes.focus();
  });
  function ownPart() {
    return notes.dataset.whole === notes.value ? (notes.dataset.own || '').trim() : '';
  }
  /** @type {ZooNotesJoin} */
  var join = function (text, note) {
    var own = ownPart();
    former = { text: notes.value, own: own };
    write(note || (own ? own + ', ' + text : text), own);
    undo.title = former.text ? 'Undo: put back "' + former.text + '"' : 'Undo: empty Notes again';
    undo.hidden = false;
  };
  join.own = ownPart; // sent with a join: the server leaves out what the joined text would repeat
  return {
    join: join,
    forget: function () {
      undo.hidden = true;
    },
  };
}

// Wires a "Refresh all" button: results are listed under the note as
// "engines: translation" for reference, each with a Copy button. Returns
// { run } so the modal that owns this button can also trigger it itself --
// it auto-runs right after the modal opens (see zooOpenNomModal), without
// making the modal's own show wait on it.
/**
 * @param {HTMLButtonElement} button @param {HTMLElement} list @param {string} kind @param {() => string} getText
 * @param {string} statusId @param {HTMLInputElement | HTMLTextAreaElement} [notesInput]
 * @param {HTMLButtonElement} [notesUndo] @returns {{run: () => void, cancel: () => void, join?: ZooNotesJoin}}
 */
function zooWireNotesAll(button, list, kind, getText, statusId, notesInput, notesUndo) {
  // `notesInput`: the Notes field a join writes to (the user may edit it afterwards); `notesUndo`: its undo button.
  var joinedNote = notesInput && notesUndo ? zooWireJoinedNote(notesInput, notesUndo) : null;
  var onJoined = joinedNote ? joinedNote.join : undefined;
  var askedFor = '';
  // Closing the box that shows the answers cancels the ask (the modal backdrop gets `hidden`): the stream connection is
  // dropped and no further per-channel request is sent. The server stops the channels it has not started.
  // A cancelled run draws nothing more (late replies of channels already in flight included) and gives the button
  // back at once, so the box opened next for another word can run its own ask (review 2026-11-25, finding 2: the
  // old word's rows landed in the new word's list and the auto-run found the button still disabled).
  /** @type {ZooNotesControl | null} */
  var control = null;
  var backdrop = /** @type {HTMLElement | null} */ (list.closest && list.closest('.zd-modal-backdrop'));
  if (backdrop && typeof MutationObserver === 'function') {
    new MutationObserver(function () {
      if (backdrop && backdrop.hidden) cancel();
    }).observe(backdrop, { attributes: true, attributeFilter: ['hidden'] });
  }
  function cancel() {
    var current = control;
    if (!current || current.cancelled) return;
    current.cancelled = true;
    if (current.abort) current.abort();
    if (current.stop) current.stop();
  }
  function run() {
    var text = getText();
    if (!text || button.disabled) return;
    button.disabled = true;
    // Another word, or the form was opened again: the join there was to undo is gone.
    if (joinedNote && notesInput && (text !== askedFor || notesInput.value !== notesInput.dataset.whole))
      joinedNote.forget();
    askedFor = text;
    zooClearRequestError(statusId);
    /** @type {ZooNotesControl} */
    var mine = (control = { cancelled: false, abort: null, stop: null });
    list.hidden = false;
    list.textContent = '';
    var pending = document.createElement('li');
    pending.textContent = 'Asking every engine...';
    list.appendChild(pending);
    // Streamed replies can arrive dozens of times a second; redrawing on each one made the list flicker. Drawn at most once
    // per ZOO_NOTES_ALL_REDRAW_MS (first reply at once, the latest rows after the pause); the final rows always replace it.
    var lastDraw = 0;
    /** @type {ZooNotesRow[]} */
    var latest = [];
    /** @type {ReturnType<typeof setTimeout> | null} */
    var timer = null;
    mine.stop = function () {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      button.disabled = false;
    };
    function drawLatest() {
      timer = null;
      if (mine.cancelled) return;
      lastDraw = Date.now();
      zooRenderNotesAllRows(list, latest, onJoined, onReply);
    }
    // The rows a join/split/undo brought back are newer than those waiting to be drawn: drawing the waiting ones undid
    // the join on screen until another channel answered (2026-12-23 audit).
    /** @param {ZooNotesRow[]} replied */
    function onReply(replied) {
      latest = replied;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      lastDraw = Date.now();
    }
    /** @param {ZooNotesRow[]} shown */
    function onRows(shown) {
      if (mine.cancelled) return;
      latest = shown;
      var wait = lastDraw + ZOO_NOTES_ALL_REDRAW_MS - Date.now();
      if (wait <= 0) drawLatest();
      else if (timer === null) timer = setTimeout(drawLatest, wait);
    }
    zooFetchNotesAll(kind, text, onRows, mine)
      .then(
        function (finalRows) {
          if (timer !== null) clearTimeout(timer);
          if (!mine.cancelled) zooRenderNotesAllRows(list, finalRows, onJoined, onReply);
        },
        function () {
          if (timer !== null) clearTimeout(timer);
          if (mine.cancelled) return;
          list.textContent = '';
          zooSetModalStatus(statusId, zooLocalRequestRecoveryMessage(), true);
        }
      )
      .then(function () {
        // A cancelled run gave the button back already; a newer run owns it now.
        if (!mine.cancelled) button.disabled = false;
      });
  }
  button.addEventListener('click', run);
  return { run: run, cancel: cancel, join: onJoined };
}

// The "a-down" button beside a Vietnamese term: lower-cases it and reports that as typing would, so the suggestions and the
// preview follow. Disabled, with the reason, when there is nothing to change. Returns `syncButton` for a value set by code.
/** @param {HTMLInputElement} input @param {HTMLButtonElement} button */
function zooWireLowercase(input, button) {
  function lower() {
    return input.value.toLocaleLowerCase('vi');
  }
  function syncButton() {
    button.disabled = lower() === input.value;
    button.title = !button.disabled
      ? 'Convert to lower case'
      : input.value.trim()
        ? 'Already in lower case'
        : 'No term to convert';
  }
  button.addEventListener('click', function () {
    input.value = lower();
    if (typeof Event === 'function') input.dispatchEvent(new Event('input', { bubbles: true }));
    syncButton();
  });
  input.addEventListener('input', syncButton);
  syncButton();
  return syncButton;
}

// Drops punctuation from a machine-translated note. A hyphen or apostrophe
// between two letters/digits ("don't", "well-known") is part of the word and
// stays; every other punctuation mark (ASCII or CJK) is removed, and the
// whitespace it leaves behind is collapsed.
/** @param {unknown} text @returns {string} */
function zooStripPunctuation(text) {
  /** @param {string | undefined} ch */
  function isWordChar(ch) {
    return !!ch && /[\p{L}\p{N}]/u.test(ch);
  }
  return String(text)
    .replace(/\p{P}/gu, function (mark, offset, whole) {
      return (mark === "'" || mark === '\u2019' || mark === '-') &&
        isWordChar(whole[offset - 1]) &&
        isWordChar(whole[offset + 1])
        ? mark
        : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {string} engine @param {boolean} ok */
function zooNotesEngineMessage(engine, ok) {
  if (!engine) return ok ? 'Re-translated.' : 'Re-translate failed -- try again in a moment.';
  return ok ? 'Re-translated with ' + engine + '.' : engine + ': no answer -- click again to try the next engine.';
}

function zooCreateEngineRotator() {
  var index = 0;
  return function () {
    return index++;
  };
}

/** @param {HTMLElement} input */
function zooTrackEdits(input) {
  var edited = false;
  input.addEventListener('input', function () {
    edited = true;
  });
  return {
    get edited() {
      return edited;
    },
    isEdited: function () {
      return edited;
    },
    reset: function () {
      edited = false;
    },
    mark: function () {
      edited = true;
    },
  };
}

/** @param {string} id @param {unknown[] | null | undefined} candidates */
function zooFillDatalist(id, candidates) {
  var datalist = /** @type {ZooContainingDatalist | null} */ (document.getElementById(id));
  if (!datalist) return;
  var values = (candidates || []).map(String);
  datalist._containingCandidates = values;
  if (datalist.dataset.containingDatalist === 'true') {
    zooRenderContainingDatalist(datalist, values, datalist._containingInput ? datalist._containingInput.value : '');
    return;
  }
  var target = datalist;
  target.textContent = '';
  values.forEach(function (value) {
    var option = document.createElement('option');
    option.value = value;
    target.appendChild(option);
  });
}

// Browser datalists match prefixes only. The authoring picker instead
// matches anywhere in each Chữ Nôm rendering, so 𠊛 finds 𥪝𠊛.
// An unbroken match comes first, then the typed characters in order with others between them: deleting one
// character inside a rendering (大學伊河内 -> 大學河内) is how a reader asks for the other choices there.
// Mirrors filterContainingSuggestions in book-translator's shared/suggest.js.
/** @param {unknown[] | null | undefined} candidates @param {unknown} query @returns {string[]} */
function zooFilterContainingSuggestions(candidates, query) {
  var values = (candidates || []).map(String);
  var needle = String(query || '');
  var wanted = Array.from(needle);
  /** @param {string} candidate */
  var inOrder = function (candidate) {
    var found = 0;
    Array.from(candidate).forEach(function (character) {
      if (character === wanted[found]) found += 1;
    });
    return found === wanted.length;
  };
  var whole = values.filter(function (candidate) {
    return candidate.indexOf(needle) !== -1;
  });
  return whole.concat(
    values.filter(function (candidate) {
      return candidate.indexOf(needle) === -1 && inOrder(candidate);
    })
  );
}

/** @param {HTMLElement} datalist @param {string[]} candidates @param {string} query */
function zooRenderContainingDatalist(datalist, candidates, query) {
  var needle = String(query || '');
  var matches = zooFilterContainingSuggestions(candidates, query);
  datalist.textContent = '';
  matches.forEach(function (value) {
    var option = document.createElement('option');
    option.value = value;
    if (needle && value.indexOf(needle) !== 0) option.label = needle;
    datalist.appendChild(option);
  });
}

/** @param {HTMLInputElement} input @param {ZooContainingDatalist} datalist */
function zooWireContainingDatalist(input, datalist) {
  datalist.dataset.containingDatalist = 'true';
  datalist._containingInput = input;
  input.addEventListener('focus', function () {
    zooRenderContainingDatalist(datalist, datalist._containingCandidates || [], input.value);
  });
  input.addEventListener('input', function () {
    zooRenderContainingDatalist(datalist, datalist._containingCandidates || [], input.value);
  });
}

/** @param {HTMLInputElement} input @param {string} value */
function zooSetAutofillDefault(input, value) {
  input.value = value;
  input.dataset.autofillDefault = value;
}

// zooWireDatalistAutoClear's focus handler only fires once, at the moment
// the field is focused -- but suggestions arrive from an async fetch that
// can resolve *after* that moment (the reader clicked in, and only then
// did the network round-trip land). zooSetAutofillDefault still runs when
// it resolves, refilling the field with a full candidate while it is
// already focused, with no second 'focus' event to clear it again. The
// field is then left sitting at a value that exactly equals its own first
// datalist option, so the native dropdown -- opened before the data
// arrived, or reopened without a fresh focus -- filters to that one match
// (or shows nothing at all, if the browser cached an empty popup from
// before the options existed). Regression: "cứu người" --
// the field settled on "救人" post-fetch while focused, and the
// datalist never got a chance to show its other 79 candidates (including
// "救𠊛") until the input was blurred and refocused by
// hand. Setting the default and immediately clearing it back out
// (mirroring the focus handler's own condition) keeps the field blank
// whenever the reader is actively looking at it, so the dropdown --
// opened now or later -- always reflects the freshly-arrived, unfiltered
// list; zooWireDatalistAutoClear's blur handler still restores the
// default if nothing gets picked.
/** @param {ZooAutofillInput} input @param {string} value @param {() => boolean} isEdited */
function zooSetAutofillDefaultLive(input, value, isEdited) {
  zooSetAutofillDefault(input, value);
  if (document.activeElement === input && !isEdited() && !input._zooPointerFocus) input.value = '';
}

/** @param {Record<string, string>} ids */
function zooClearNomGeneratedState(ids) {
  zooFillDatalist(ids.suggestions, []);
  var nomInput = /** @type {HTMLInputElement} */ (document.getElementById(ids.nom));
  nomInput.value = '';
  delete nomInput.dataset.autofillDefault;
}

function zooNomStaleMessage() {
  return 'The reader server did not answer; showing the suggestions from the last successful lookup. Press \u21BB to retry.';
}

function zooNomFailedMessage() {
  return 'No Ch\u1EEF N\u00F4m suggestions yet (the reader server did not answer after retries). Press \u21BB next to the field to try again, or type the characters.';
}

function zooLocalRequestRecoveryMessage() {
  return 'Unable to contact the local reader server. Reload the page and try again.';
}

// A new request takes back the failure an earlier one reported; otherwise the line stays under answers that arrived
// since and reads as if the new request had failed too. Other status lines (validation, engine names) are left alone.
/** @param {string} statusId */
function zooClearRequestError(statusId) {
  var node = document.getElementById(statusId);
  if (node && node.textContent === zooLocalRequestRecoveryMessage()) zooSetModalStatus(statusId, '', false);
}

// The default is blanked only for keyboard focus. A mouse press means the reader is
// pointing at its characters to select or edit them: blanking the text under the caret
// (and again when a late suggestion refills it) left the browser's selection offsets on
// the wrong character, so "select 糖, delete" removed 蜜. Pointer focus keeps the text.
/** @param {ZooAutofillInput} input @param {() => boolean} isEdited */
function zooWireDatalistAutoClear(input, isEdited) {
  input.addEventListener('mousedown', function () {
    input._zooPointerFocus = true;
  });
  input.addEventListener('focus', function () {
    if (input._zooPointerFocus) return;
    if (!isEdited() && input.value && input.value === input.dataset.autofillDefault) input.value = '';
  });
  input.addEventListener('blur', function () {
    input._zooPointerFocus = false;
    if (!isEdited() && !input.value && input.dataset.autofillDefault) input.value = input.dataset.autofillDefault;
  });
}

/** @param {HTMLInputElement} input */
function zooWirePickerAutoClear(input) {
  var valueBeforeFocus = '';
  input.addEventListener('focus', function () {
    valueBeforeFocus = input.value;
    if (input.value) input.value = '';
  });
  input.addEventListener('blur', function () {
    if (!input.value) input.value = valueBeforeFocus;
  });
}
