// Popup userscript: the Shift relay between the script instances of one frame tree.
// A fragment, not a standalone script: scripts/build-popupdict-userscript.js concatenates it into
// the popup userscript's single IIFE (PUBLIC_RUNTIME_SOURCES), so it shares that scope. It relies
// on no other fragment. Moved out of zd-extension/js/zd-words.js (body unchanged): only the popup
// userscript relays Shift, so the website and the nom-ruby userscript no longer carry it.

// Shift pins the popup, but the key press goes to whichever window has keyboard focus while the
// popup on screen belongs to the script instance running in the frame under the pointer (115.com
// renders its whole file list in an iframe and keeps focus in the parent page). Every window of a
// frame tree runs its own instance, so a press is relayed to the other instances by postMessage.
// A nonce per press keeps a message that comes back around the tree from toggling twice.
// A relayed press only ever arrives from a direct neighbour (the parent or one of this window's
// own frames), so a message from anywhere else -- the page posting to its own window, an opener,
// a popup -- is ignored. A cross-origin child frame can still toggle the pin; nothing in a message
// tells it apart from the script instance running in that frame.
/** @param {Window} win @param {() => void} onShift */
function zdCreateShiftRelay(win, onShift) {
  const TYPE = 'zoopdog-shift-relay';
  /** @type {Set<string>} */
  const seen = new Set();

  /** @param {Window} target @param {string} nonce */
  function post(target, nonce) {
    try {
      target.postMessage({ type: TYPE, nonce: nonce }, '*');
    } catch (error) {
      // A frame that is being torn down: nothing to relay to.
    }
  }

  /** @param {string} nonce */
  function relay(nonce) {
    if (win.parent && win.parent !== win) {
      post(win.parent, nonce);
    }
    for (let i = 0; i < win.frames.length; i++) {
      post(win.frames[i], nonce);
    }
  }

  /** @param {string} nonce */
  function accept(nonce) {
    if (seen.has(nonce)) {
      return false;
    }
    seen.add(nonce);
    if (seen.size > 64) {
      seen.delete(/** @type {string} */ (seen.values().next().value));
    }
    return true;
  }

  /** @param {MessageEventSource | null} source */
  function fromNeighbour(source) {
    if (!source) {
      return false;
    }
    if (win.parent && win.parent !== win && source === win.parent) {
      return true;
    }
    for (let i = 0; i < win.frames.length; i++) {
      if (source === win.frames[i]) {
        return true;
      }
    }
    return false;
  }

  win.addEventListener('message', function (/** @type {MessageEvent} */ event) {
    const data = event.data;
    if (
      !data ||
      data.type !== TYPE ||
      typeof data.nonce !== 'string' ||
      !fromNeighbour(event.source) ||
      !accept(data.nonce)
    ) {
      return;
    }
    onShift();
    relay(data.nonce);
  });

  return {
    press: function () {
      const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
      accept(nonce);
      onShift();
      relay(nonce);
    },
  };
}
