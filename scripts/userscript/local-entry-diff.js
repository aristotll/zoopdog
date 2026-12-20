// Renders server-provided preview rows using an injected document.
/** @param {Document} document */
function createZooEntryDiffRenderer(document) {
  /** @param {string} tag @param {string} [className] @param {string} [text] */
  function zooDiffEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** @param {string} kind @param {string} mark @param {{changed?: boolean, text: string}[]} segments */
  function zooDiffLine(kind, mark, segments) {
    var line = zooDiffEl('div', 'zd-entry-diff-line zd-entry-diff-' + kind);
    var markEl = zooDiffEl('span', 'zd-entry-diff-mark', mark);
    markEl.setAttribute('aria-hidden', 'true');
    var text = zooDiffEl(kind === 'old' ? 'del' : 'ins');
    if (!segments.length) text.appendChild(zooDiffEl('span', 'zd-entry-diff-empty', '(empty)'));
    segments.forEach(function (segment) {
      text.appendChild(segment.changed ? zooDiffEl('mark', '', segment.text) : document.createTextNode(segment.text));
    });
    line.appendChild(markEl);
    line.appendChild(text);
    return line;
  }

  /** @param {any} row */
  function zooEntryDiffRow(row) {
    var item = zooDiffEl('li', 'zd-entry-diff-row');
    var head = zooDiffEl('div', 'zd-entry-diff-field', row.field);
    if (row.badge) {
      var kind = row.badge === 'locked' || row.badge === 'new' ? ' zd-entry-diff-badge-' + row.badge : '';
      head.appendChild(zooDiffEl('span', 'zd-entry-diff-badge' + kind, row.badge));
    }
    item.appendChild(head);
    if (row.kind === 'change') {
      if (row.old) item.appendChild(zooDiffLine('old', '\u2212', row.old));
      item.appendChild(zooDiffLine('new', '+', row.new));
      return item;
    }
    item.className += row.kind === 'key' ? ' zd-entry-diff-key' : ' zd-entry-diff-context';
    var line = zooDiffEl('div', 'zd-entry-diff-line');
    var mark = zooDiffEl('span', 'zd-entry-diff-mark', '\u00B7');
    mark.setAttribute('aria-hidden', 'true');
    var value = zooDiffEl('span', row.kind === 'key' ? 'zd-entry-diff-keyterm' : '');
    if (row.value) value.textContent = row.value;
    else value.appendChild(zooDiffEl('span', 'zd-entry-diff-empty', '(empty)'));
    line.appendChild(mark);
    line.appendChild(value);
    item.appendChild(line);
    return item;
  }

  /** @param {HTMLElement} list */
  function zooScrollEntryDiffToHead(list) {
    list.scrollTop = 0;
    var modal = list.closest ? list.closest('.zd-modal') : null;
    if (!modal) return;
    modal.scrollTop = Math.max(0, list.offsetTop - 12);
  }

  // Returns the number of *changes* drawn; neither the key nor a context row is something to confirm.
  /** @param {HTMLElement} list @param {any} diff */
  function zooRenderEntryDiff(list, diff) {
    list.textContent = '';
    var rows = diff && Array.isArray(diff.rows) ? diff.rows : [];
    rows.forEach(function (/** @type {any} */ row) {
      list.appendChild(zooEntryDiffRow(row));
    });
    list.hidden = !list.childElementCount;
    zooScrollEntryDiffToHead(list);
    return diff && diff.changed ? diff.changed : 0;
  }

  return zooRenderEntryDiff;
}

// Confirm only the pending preview's exact request. Editing or reopening increments the generation.
function createZooPreviewState() {
  var generation = 0;
  /** @type {Readonly<Record<string, string>> | null} */
  var confirmed = null;
  /** @type {string | undefined} */
  var confirmedRevision;
  return {
    reset: function () {
      generation++;
      confirmed = null;
    },
    revision: function () {
      return generation;
    },
    /** @param {Record<string, string>} query */
    start: function (query) {
      confirmed = null;
      return { generation: ++generation, query: Object.freeze(Object.assign({}, query)) };
    },
    /** @param {number} ticket @param {Readonly<Record<string, string>>} query @param {string} [revision] */
    accept: function (ticket, query, revision) {
      if (ticket !== generation) return;
      confirmed = query;
      confirmedRevision = revision;
    },
    /** @param {number} ticket */
    current: function (ticket) {
      return generation === ticket;
    },
    /** @param {Record<string, string>} current */
    query: function (current) {
      var snapshot = confirmed;
      if (!snapshot) return null;
      var keys = Object.keys(snapshot);
      if (keys.length !== Object.keys(current).length) return null;
      for (var key of keys) {
        if (snapshot[key] !== current[key]) return null;
      }
      return confirmedRevision === undefined
        ? snapshot
        : Object.freeze(Object.assign({}, snapshot, { revision: confirmedRevision }));
    },
  };
}

// Only older readers omit the token. Invalid tokens must not silently turn a protected save
// into a legacy save, and opaque tokens are forwarded exactly as observed in the preview.
/** @param {any} payload @returns {string | undefined} */
function zooNomPreviewRevision(payload) {
  var revision = payload.revision;
  if (revision !== undefined && (typeof revision !== 'string' || !revision.trim() || revision.length > 1024)) {
    throw new Error('Reader did not return a usable preview revision.');
  }
  return revision;
}

/** @param {any} error */
function zooNomPreviewConflict(error) {
  return error?.status === 409 && error.payload?.code === 'stale_nom_revision';
}

// The server already returns the status and term for confirmed writes in both Nôm routes.
/** @param {any} response @param {string} term @param {string} fallback */
function zooNomWriteNote(response, term, fallback) {
  if (
    !response ||
    response.error ||
    response.vi !== term ||
    !['added', 'updated', 'unchanged'].includes(response.status)
  ) {
    throw new Error('Reader did not confirm the write; refresh the entry before retrying.');
  }
  var message =
    response.status === 'unchanged'
      ? 'No change needed.'
      : (typeof response.note === 'string' && response.note) || fallback;
  if (response.audit !== 'failed') return message;
  var warning =
    (typeof response.warning === 'string' && response.warning.trim()) ||
    'The change was saved, but the reader could not record its audit history.';
  return message.includes(warning) ? message : message + ' ' + warning;
}

// The current reader returns semantic preview rows; earlier versions return diff rows.
/** @param {any} payload @param {string} term */
function zooReadNomPreview(payload, term) {
  function invalid() {
    return new Error('Reader did not return a usable preview.');
  }
  if (!payload || payload.error) throw invalid();
  if (payload.diff) {
    var diff = payload.diff;
    /** @param {any} line */
    var validLine = function (line) {
      return (
        Array.isArray(line) &&
        line.every(function (segment) {
          return (
            typeof segment?.text === 'string' && (segment.changed === undefined || typeof segment.changed === 'boolean')
          );
        })
      );
    };
    if (!Array.isArray(diff.rows) || !Number.isInteger(diff.changed) || diff.changed < 0) throw invalid();
    var count = 0;
    for (var row of diff.rows) {
      if (!row || typeof row.field !== 'string' || (row.badge !== undefined && typeof row.badge !== 'string'))
        throw invalid();
      if (row.kind === 'change') {
        if (!validLine(row.new) || (row.old != null && !validLine(row.old))) throw invalid();
        count++;
      } else if (
        (row.kind !== 'key' && row.kind !== 'context') ||
        typeof row.value !== 'string' ||
        (row.kind === 'key' && row.value !== term)
      ) {
        throw invalid();
      }
    }
    if (count !== diff.changed) throw invalid();
    return diff;
  }
  if (
    payload.key?.field !== 'vi' ||
    payload.key?.value !== term ||
    !Array.isArray(payload.changes) ||
    !Array.isArray(payload.unchanged)
  )
    throw invalid();
  /** @type {Array<{kind: string, field: string, value?: string, badge?: string,
   * old?: Array<{text: string, changed: boolean}>, new?: Array<{text: string, changed: boolean}>}>} */
  var rows = [{ kind: 'key', field: 'vi', value: term }];
  for (var change of payload.changes) {
    if (typeof change?.field !== 'string' || typeof change.from !== 'string' || typeof change.to !== 'string') {
      throw invalid();
    }
    rows.push({
      kind: 'change',
      field: change.field,
      badge: change.locked ? 'locked' : '',
      old: change.from ? [{ text: change.from, changed: true }] : [],
      new: change.to ? [{ text: change.to, changed: true }] : [],
    });
  }
  for (var context of payload.unchanged) {
    if (typeof context?.field !== 'string' || typeof context.value !== 'string') {
      throw invalid();
    }
    rows.push({ kind: 'context', field: context.field, value: context.value });
  }
  return { rows: rows, changed: payload.changes.length };
}
