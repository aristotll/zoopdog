// Handles only search tabs explicitly opened by the local reader/Zoopdog search action.
//
// Any page can link to chat.qwen.ai/#zoopdog_search=..., so the marker alone does not prove that
// the user asked for this search. The term is always typed into the empty editor, but Send is
// pressed only when this userscript's own search button asked the reader for that same term a
// moment ago (zooNoteAiSearchRequest, kept in the userscript manager's storage, which no page can
// write), or when the reader server confirms that it opened this very tab: it puts a one-time
// `zoopdog_nonce` in the URLs it opens, and `POST /v1/web-search/claim` answers `own: true` once for it. A link
// from anywhere else has no nonce the server knows and leaves the prompt filled for the user to send.
var ZOO_AI_SEARCH_PENDING_KEY = 'zooAiSearchPending';
var ZOO_AI_SEARCH_PENDING_MS = 2 * 60 * 1000;

// Called by zooOpenGoogleSearch (local-requests.js) before it asks the reader to open the tabs.
/** @param {string} term */
function zooNoteAiSearchRequest(term) {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(ZOO_AI_SEARCH_PENDING_KEY, JSON.stringify({ text: String(term).trim(), at: Date.now() }));
    }
  } catch (error) {
    // The search still runs; its AI tabs get the prompt filled but not sent.
    console.warn('zoopdog: could not note the AI search request', error);
  }
}

/** @param {string} text */
function zooAiSearchWasRequested(text) {
  try {
    if (typeof GM_getValue !== 'function') return false;
    var note = JSON.parse(String(GM_getValue(ZOO_AI_SEARCH_PENDING_KEY, '') || 'null'));
    var age = note ? Date.now() - Number(note.at) : NaN;
    return Boolean(note) && note.text === text.trim() && age >= 0 && age <= ZOO_AI_SEARCH_PENDING_MS;
  } catch (error) {
    return false;
  }
}

/** @param {string} text @param {string} nonce @returns {Promise<boolean>} */
function zooAiSearchIsOwn(text, nonce) {
  if (zooAiSearchWasRequested(text)) return Promise.resolve(true);
  if (!nonce) return Promise.resolve(false);
  return zooPost('/v1/web-search/claim', { nonce: nonce, q: text }).then(
    function (answer) {
      return Boolean(answer && answer.own === true);
    },
    function () {
      return false; // the reader is down: the prompt stays filled, not sent
    }
  );
}

function zooStartAiSearchHandoff() {
  var host = window.location.hostname;
  var isQwen = host === 'chat.qwen.ai';
  var isYuanbao = host === 'yuanbao.tencent.com';
  if (!isQwen && !isYuanbao) return;
  var params = new URLSearchParams(window.location.hash.slice(1));
  var text = params.get('zoopdog_search');
  if (!text) return;
  var nonce = params.get('zoopdog_nonce') || '';
  var attempts = 0;
  function fill() {
    var editor = /** @type {(HTMLElement & {value?: string}) | null} */ (
      document.querySelector(isQwen ? 'textarea.message-input-textarea' : '.ql-editor[contenteditable="true"]')
    );
    if (!editor) {
      if (++attempts < 80) setTimeout(fill, 250);
      return;
    }
    if ((editor.value || editor.innerText || '').trim()) return;
    editor.focus();
    if (!document.execCommand('insertText', false, /** @type {string} */ (text))) return;
    // Consume before the click so a reload or SPA navigation cannot submit twice.
    params.delete('zoopdog_search');
    params.delete('zoopdog_nonce');
    var rest = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search + (rest ? '#' + rest : '')
    );
    var sendAttempts = 0;
    function send() {
      var button = /** @type {(HTMLElement & {disabled?: boolean}) | null} */ (
        document.querySelector(
          isQwen
            ? '.chat-prompt-send-button button.send-button'
            : '[data-new-input-control="send"] [aria-label="Send"], [data-new-input-control="send"] [aria-label="发送"]'
        )
      );
      if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true') {
        button.click();
        return;
      }
      if (++sendAttempts < 20) setTimeout(send, 250);
    }
    zooAiSearchIsOwn(/** @type {string} */ (text), nonce).then(function (own) {
      // The user may have edited the prompt while the reader was asked: then it is theirs to send.
      if (own && editor && text && (editor.value || editor.innerText || '').trim() === text.trim())
        setTimeout(send, 250);
    });
  }
  fill();
}
