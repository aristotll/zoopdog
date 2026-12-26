// A fragment of the -local popup build, moved out of popupdict-local.runtime.js verbatim.
// scripts/build-popupdict-userscript.js concatenates it (LOCAL_RUNTIME_SOURCES) inside the one IIFE of
// popupdict.runtime.js, so it shares that scope; nothing here is exported or imported.
// Holds: the blacklist modal (zooOpenBlacklistModal, zooWireBlacklistForm), the three modals' markup
// (zooNomModalHtml, zooOrderModalHtml, zooBlacklistModalHtml) and zooBuildModals, which creates them
// and the toast once and wires their forms.
// Relies on shared-IIFE globals declared elsewhere:
// modal mechanics and ZOO_MODAL_IDS (local-modal.js), zooPost (local-server.js), zooWireNomForm,
// zooWireNomOrderForm (local-nom-form.js, local-nom-order-form.js), zooGuard, zooUserSubmitOnly (local-modal-guard.js)
// and zooSetHTML (core runtime).

// The "blacklist" button next to an uncoloured Google link: the modal asks for the site (pre-filled with the link's
// host, editable) and a reason (default "no search"), POSTs it, and tells the caller which answer to paint.
var ZOO_BLACKLIST_DEFAULT_REASON = 'no search';
/** @type {((answer: ZooBlacklistAnswer) => void) | null} */
var zooBlacklistDone = null;

// A field of a modal zooBuildModals made: it is in the page whenever this runs.
/** @param {string} id */
function zooModalField(id) {
  return /** @type {HTMLInputElement} */ (document.getElementById(id));
}

/** @param {string} host @param {(answer: ZooBlacklistAnswer) => void} [done] */
function zooOpenBlacklistModal(host, done) {
  zooBuildModals();
  var ids = ZOO_MODAL_IDS.blacklist;
  zooModalField(ids.host).value = host || '';
  zooModalField(ids.reason).value = ZOO_BLACKLIST_DEFAULT_REASON;
  zooSetModalStatus(ids.status, '');
  zooBlacklistDone = done || null;
  zooOpenModal(ids.backdrop);
  var input = zooModalField(ids.host);
  if (input.focus) input.focus();
}

function zooWireBlacklistForm() {
  var ids = ZOO_MODAL_IDS.blacklist;
  var formNode = /** @type {HTMLFormElement} */ (document.getElementById(ids.form));
  formNode.addEventListener(
    'submit',
    zooUserSubmitOnly(
      formNode,
      zooGuard(function (/** @type {Event} */ event) {
        event.preventDefault();
        var host = zooModalField(ids.host).value.trim();
        if (!host) {
          zooSetModalStatus(ids.status, 'The site is required.', true);
          return undefined;
        }
        var reason = zooModalField(ids.reason).value.trim() || ZOO_BLACKLIST_DEFAULT_REASON;
        zooSetModalStatus(ids.status, 'Saving...');
        return zooPost('/v1/explored-sites/blacklist', { host: host, reason: reason }).then(
          function (/** @type {ZooBlacklistAnswer} */ data) {
            zooCloseModal(ids.backdrop);
            zooShowToast('Blacklisted ' + data.domain + ': ' + data.reason);
            var done = zooBlacklistDone;
            zooBlacklistDone = null;
            if (done) done(data);
          },
          function (/** @type {Error & {payload?: {error?: string}}} */ error) {
            var payload = error.payload || {};
            zooSetModalStatus(ids.status, payload.error || error.message || 'Could not reach the reader server', true);
          }
        );
      })
    )
  );
}

// The "Add Chữ Nôm entry" form (wired by zooWireNomForm).
function zooNomModalHtml() {
  var nomIds = ZOO_MODAL_IDS.nom;
  return [
    '<div id="',
    nomIds.backdrop,
    '" class="zd-modal-backdrop" hidden>',
    '<form id="',
    nomIds.form,
    '" class="zd-modal" role="dialog" aria-labelledby="',
    nomIds.title,
    '">',
    '<h2 id="',
    nomIds.title,
    '">Add Ch\u1EEF N\u00F4m entry</h2>',
    '<p id="',
    nomIds.existingInfo,
    '" class="zd-modal-hint" hidden></p>',
    '<label>Vietnamese term',
    '<span class="zd-field-row">',
    '<input id="',
    nomIds.vi,
    '" type="text" required>',
    '<button type="button" id="',
    nomIds.viSearch,
    '" class="zd-field-button" title="Search this term on Google (new tab)" aria-label="Search on Google">\uD83D\uDD0D</button>',
    '<button type="button" id="',
    nomIds.viLower,
    '" class="zd-field-button" aria-label="Convert to lower case">a\u2193</button>',
    '</span>',
    '</label>',
    '<label>Ch\u1EEF N\u00F4m',
    '<span class="zd-field-row">',
    '<input id="',
    nomIds.nom,
    '" type="text" required list="',
    nomIds.suggestions,
    '">',
    '<button type="button" id="',
    nomIds.nomRefresh,
    '" class="zd-field-button" title="Suggest in zoopdog dictionary order" aria-label="Suggest Ch\u1EEF N\u00F4m">\u21BB</button>',
    '</span>',
    '<datalist id="',
    nomIds.suggestions,
    '"></datalist>',
    '</label>',
    '<label id="',
    nomIds.replaceRow,
    '" class="zd-modal-checkbox-row" hidden>',
    '<input id="',
    nomIds.replace,
    '" type="checkbox">',
    'Replace the stored spelling instead of adding a variant',
    '</label>',
    '<label>Notes',
    '<span class="zd-field-row">',
    '<input id="',
    nomIds.explain,
    '" type="text">',
    '<button type="button" id="',
    nomIds.notesRefresh,
    '" class="zd-field-button" title="Re-translate -- each click asks the next engine in turn" aria-label="Translate again">\u21BB</button>',
    '<button type="button" id="',
    nomIds.notesClear,
    '" class="zd-field-button" title="Clear notes" aria-label="Clear notes">\u2715</button>',
    '<button type="button" id="',
    nomIds.notesStrip,
    '" class="zd-field-button" title="Remove punctuation from notes" aria-label="Remove punctuation">!?</button>',
    '<button type="button" id="',
    nomIds.notesUndo,
    '" class="zd-field-button" title="Undo the join in Notes" aria-label="Undo the join in Notes" hidden>Undo</button>',
    '</span>',
    '</label>',
    '<button type="button" id="',
    nomIds.notesAll,
    '" class="zd-field-button zd-notes-all-button" title="Ask every engine at once, for reference">Refresh all</button>',
    '<ul id="',
    nomIds.notesAllList,
    '" class="zd-notes-all-list" hidden></ul>',
    '<ul id="',
    nomIds.diffPreview,
    '" class="zd-entry-diff-list" hidden></ul>',
    '<p id="',
    nomIds.status,
    '" class="zd-modal-status" hidden></p>',
    '<div class="zd-modal-actions">',
    '<button type="button" data-zd-modal-cancel>Cancel</button>',
    '<button type="submit" id="',
    nomIds.saveBtn,
    '">Save</button>',
    '<button type="button" id="',
    nomIds.confirmBtn,
    '" hidden>Confirm update</button>',
    '</div>',
    '</form>',
    '</div>',
  ].join('');
}

// The "Set Chữ Nôm order" form (wired by zooWireNomOrderForm).
function zooOrderModalHtml() {
  var orderIds = ZOO_MODAL_IDS.order;
  return [
    '<div id="',
    orderIds.backdrop,
    '" class="zd-modal-backdrop" hidden>',
    '<form id="',
    orderIds.form,
    '" class="zd-modal" role="dialog" aria-labelledby="',
    orderIds.title,
    '">',
    '<h2 id="',
    orderIds.title,
    '">Set Ch\u1EEF N\u00F4m order</h2>',
    '<p class="zd-modal-hint">The rendering picked here leads the list, so it is the one shown as ruby.</p>',
    '<p id="',
    orderIds.existingInfo,
    '" class="zd-modal-hint" hidden></p>',
    '<label>Vietnamese term<input id="',
    orderIds.vi,
    '" type="text" required autocomplete="off"></label>',
    '<p id="',
    orderIds.words,
    '" class="zd-nom-order-words" hidden></p>',
    '<label>Preferred rendering',
    '<input id="',
    orderIds.nom,
    '" type="text" class="zd-nom-order-pick" required list="',
    orderIds.suggestions,
    '" autocomplete="off">',
    '<datalist id="',
    orderIds.suggestions,
    '"></datalist>',
    '</label>',
    '<p id="',
    orderIds.current,
    '" class="zd-modal-hint" hidden></p>',
    '<label class="zd-modal-checkbox-row">',
    '<input id="',
    orderIds.caseSensitive,
    '" type="checkbox">',
    'Only for this exact capitalization (e.g. a name)',
    '</label>',
    '<ul id="',
    orderIds.diffPreview,
    '" class="zd-entry-diff-list" hidden></ul>',
    '<p id="',
    orderIds.status,
    '" class="zd-modal-status" hidden></p>',
    '<div class="zd-modal-actions">',
    '<button type="button" data-zd-modal-cancel>Cancel</button>',
    '<button type="submit" id="',
    orderIds.saveBtn,
    '">Preview</button>',
    '<button type="button" id="',
    orderIds.confirmBtn,
    '" hidden>Confirm update</button>',
    '</div>',
    '</form>',
    '</div>',
  ].join('');
}

// The explored-sites blacklist form (wired by zooWireBlacklistForm).
function zooBlacklistModalHtml() {
  var blIds = ZOO_MODAL_IDS.blacklist;
  return [
    '<div id="',
    blIds.backdrop,
    '" class="zd-modal-backdrop" hidden>',
    '<form id="',
    blIds.form,
    '" class="zd-modal" role="dialog" aria-labelledby="',
    blIds.title,
    '">',
    '<h2 id="',
    blIds.title,
    '">Blacklist a site: no need to explore</h2>',
    '<p class="zd-modal-hint">Appended to book-translator\'s docs/explored_sites_blacklist.json; links to it are then shown in grey.</p>',
    '<label>Site (host or link; the registrable domain is stored)',
    '<input id="',
    blIds.host,
    '" type="text" required autocomplete="off">',
    '</label>',
    '<label>Reason',
    '<input id="',
    blIds.reason,
    '" type="text" autocomplete="off">',
    '</label>',
    '<p id="',
    blIds.status,
    '" class="zd-modal-status" hidden></p>',
    '<div class="zd-modal-actions">',
    '<button type="button" data-zd-modal-cancel>Cancel</button>',
    '<button type="submit" id="',
    blIds.saveBtn,
    '">Add to blacklist</button>',
    '</div>',
    '</form>',
    '</div>',
  ].join('');
}

function zooBuildModals() {
  if (document.getElementById(ZOO_MODAL_IDS.nom.backdrop)) return;

  var toastHtml = '<div id="zoopdog-toast" class="zd-toast" role="status" aria-live="polite" hidden></div>';

  var container = document.createElement('div');
  container.id = 'zoopdog-userscript-modals';
  zooPaintPopupLook(container);
  zooSetHTML(container, zooNomModalHtml() + zooOrderModalHtml() + zooBlacklistModalHtml() + toastHtml);
  document.body.appendChild(container);
  container.addEventListener('mousedown', function (event) {
    event.stopPropagation();
  });

  zooBindModalDismiss();
  zooMakeModalDraggable(ZOO_MODAL_IDS.nom.backdrop);
  zooMakeModalDraggable(ZOO_MODAL_IDS.order.backdrop);
  zooMakeModalDraggable(ZOO_MODAL_IDS.blacklist.backdrop);
  zooMakeModalResizable(ZOO_MODAL_IDS.nom.backdrop);
  zooMakeModalResizable(ZOO_MODAL_IDS.order.backdrop);
  zooWireNomForm();
  zooWireNomOrderForm();
  zooWireBlacklistForm();
}
