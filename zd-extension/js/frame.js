'use strict';

// frame.pug declares these elements ahead of the scripts.
/** @param {string} id */
const frameNode = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const popupBody = frameNode('zoopdog-popup-body');
const viewButton = frameNode('zd-frame-view');

/** @param {string} view */
function paintFrameView(view) {
  document.documentElement.dataset.zdView = view;
  viewButton.hidden = view === 'classic';
  viewButton.textContent = view === 'peek' ? 'Deep Dive' : 'Peek';
}
viewButton.addEventListener('click', () => {
  const view = document.documentElement.dataset.zdView === 'peek' ? 'deep-dive' : 'peek';
  paintFrameView(view);
  postToParent({ type: 'view', view });
  if (popupBody.hasChildNodes()) sendSize(popupBody);
});

const myTemplate = Handlebars.compile(frameNode('zoopdog-popup-template').innerHTML);

/** @param {object} message a frame message (zdPopupProtocol.validateFrameMessage) */
function postToParent(message) {
  const port = frameBinding.getPort();
  if (port) {
    port.postMessage({ ...message, version: zdPopupProtocol.PROTOCOL_VERSION });
  }
}

function hasScriptMeaningPair() {
  const { zdPopupStyle, zdView } = document.documentElement.dataset;
  return (
    zdPopupStyle === 'script-meaning' &&
    zdView !== 'peek' &&
    Array.from(popupBody.querySelectorAll('.zd-definition > ul')).some(
      (list) =>
        list.querySelector(':scope > .zoopdog-cjk-def') && list.querySelector(':scope > li:not(.zoopdog-cjk-def)')
    )
  );
}

// Mosaic's first measurement also happens in a width-zero frame. Request its preferred reading width
// only for entries with several senses; the parent still caps it to the actual viewport.
function preferredGridWidth() {
  if (hasScriptMeaningPair()) return 338;
  const { zdPopupStyle, zdView } = document.documentElement.dataset;
  return zdPopupStyle === 'sense-mosaic' &&
    zdView !== 'peek' &&
    Array.from(popupBody.querySelectorAll('.zd-definition > ul')).some((list) => list.children.length > 1)
    ? 304
    : 0;
}

// The first frame measurement can occur while the parent iframe is still narrow. Only
// remeasure when its width actually changes, so height-only response messages don't loop.
let previousFrameWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (previousFrameWidth === window.innerWidth) return;
  previousFrameWidth = window.innerWidth;
  const style = document.documentElement.dataset.zdPopupStyle;
  if (preferredGridWidth() || style === 'interlinear' || style === 'anchor-reader') sendSize(popupBody);
});

/** @param {HTMLElement} ofWhat */
function sendSize(ofWhat) {
  const htmlStyle = window.getComputedStyle(document.documentElement);
  postToParent({
    type: 'resize',
    dimensions: {
      height: ofWhat.scrollHeight + (viewButton.hidden ? 0 : viewButton.offsetHeight),
      width: Math.max(preferredGridWidth(), ofWhat.scrollWidth),
      verticalPadding: parseInt(htmlStyle.marginTop, 10) * 2 || 0,
      horizontalPadding: parseInt(htmlStyle.marginLeft, 10) * 2 || 0,
    },
  });
  document.body.style.overflowY = ofWhat.scrollHeight > 300 ? 'scroll' : 'hidden';
}

/** @param {{results: unknown[], dialect?: unknown}} message a validated `populate` message */
function renderResults(message) {
  // Width 0 first, so the frame measures the content's own width (the senses' 200 px minimum, the
  // pronunciation line), not the width the parent gave the previous result.
  popupBody.style.width = '0px';
  // English senses first, the Hán/Nôm-only ones joined on one line (zd-frame-senses.js).
  const results = /** @type {{en: import('./zd-frame-senses').ZdFrameSense[]}[]} */ (message.results).map((result) => ({
    ...result,
    en: zdGroupFrameSenses(result.en),
  }));
  popupBody.innerHTML = myTemplate({ results });
  // Falls back to Hanoi for an unrecognized dialect (a malformed or stale message) instead of
  // dereferencing `.zd` off `undefined`, matching the total-result contract the pronunciation
  // core now guarantees for every entry it does return.
  /** @type {import('./zd-pron-data').Dialect[]} */
  const dialects = ['hanoi', 'quangnam', 'saigon'];
  const dialect = dialects.find((name) => name === message.dialect) || 'hanoi';
  Array.from(document.getElementsByClassName('zd-pronunciation')).forEach((element) => {
    const source = element.textContent || '';
    element.innerHTML = pronunciationGuide(source)[dialect].zd;
  });
  // Then lay it out at that width: left at 0, the headword (`overflow-wrap: anywhere`, so long compounds
  // wrap) would break after every letter and the height sent would be that column's. A frame with no
  // layout (hidden) measures 0 and keeps its natural width.
  const width = popupBody.scrollWidth;
  popupBody.style.width = width > 0 ? `${width}px` : '';
  drawTonesAndGradients();
  sendSize(popupBody);
}

/** @param {any} message what the parent page posted; validated before use */
function handleParentMessage(message) {
  if (!zdPopupProtocol.validateParentMessage(message)) return;
  if (message.type === 'populate') {
    renderResults(message);
  } else if (message.type === 'look') {
    zdLooks.paint(document.documentElement, message.look);
    if (popupBody.hasChildNodes()) sendSize(popupBody);
  } else if (message.type === 'view') {
    paintFrameView(message.view);
    if (popupBody.hasChildNodes()) sendSize(popupBody);
  } else if (message.type === 'popup-style') {
    zdLooks.paintPopupStyle(document.documentElement, message.style);
    if (popupBody.hasChildNodes()) sendSize(popupBody);
  } else if (message.type === 'text-size') {
    zdLooks.paintSize(document.documentElement, message.large);
    if (popupBody.hasChildNodes()) sendSize(popupBody);
  } else if (message.type === 'lock') {
    lockIcon.style.visibility = 'visible';
  } else if (message.type === 'unlock') {
    lockIcon.style.visibility = 'hidden';
  }
}

// The pin icon is the drag handle while locked; the parent moves the iframe by these deltas.
const lockIcon = frameNode('zoopdog-popup-lock-icon');
lockIcon.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  lockIcon.setPointerCapture(event.pointerId);
});
lockIcon.addEventListener('pointermove', (event) => {
  if (!lockIcon.hasPointerCapture(event.pointerId)) return;
  postToParent({ type: 'drag', dx: event.movementX, dy: event.movementY });
});
lockIcon.addEventListener('pointerup', (event) => {
  if (!lockIcon.hasPointerCapture(event.pointerId)) return;
  lockIcon.releasePointerCapture(event.pointerId);
  postToParent({ type: 'drag-end' });
});

const frameBinding = zdPopupProtocol.bindFramePort(window, window.parent, handleParentMessage);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    postToParent({ type: 'dismiss' });
  } else if (event.key === 'Shift' || event.which === 16) {
    postToParent({ type: 'toggle-lock' });
  }
});
