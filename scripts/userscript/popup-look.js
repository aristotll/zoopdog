// One manager-level preference per installed script variant. No host localStorage or page writes
// outside Zoopdog's own surfaces.
/** @type {ReturnType<typeof zdLooks.create> | null} */
let zooPopupLook = null;
/** @type {(() => void) | null} */
let zooReflowPopupLook = null;
const ZOO_LOOK_KEY = 'app.look';
const ZOO_LOOK_ROOTS = [
  'zoopdog-userscript-popup', 'zoopdog-userscript-modals', 'zoopdog-userscript-selection-bar',
  'zoopdog-nom-review-selection-bar', 'zoopdog-nom-review-export'
];

function zooReadPopupLook() {
  return typeof GM_getValue === 'function' ? GM_getValue(ZOO_LOOK_KEY, null) : null;
}

function zooStartPopupLook() {
  if (zooPopupLook) return;
  zooPopupLook = zdLooks.create({
    read: zooReadPopupLook,
    write(id) { if (typeof GM_setValue === 'function') GM_setValue(ZOO_LOOK_KEY, id); },
    subscribe(receive) {
      if (typeof GM_addValueChangeListener !== 'function') return;
      GM_addValueChangeListener(ZOO_LOOK_KEY, () => {
        try { receive(zooReadPopupLook()); } catch { /* keep current look */ }
      });
    }
  }, (id) => {
    // No host classes, styles, storage, or dataset attributes: only overlay roots we created.
    for (const name of ZOO_LOOK_ROOTS) {
      const root = document.getElementById(name);
      if (root) zdLooks.paint(root, id);
    }
    zooReflowPopupLook?.();
  });
}

/** @param {HTMLElement} root */
function zooPaintPopupLook(root) { zdLooks.paint(root, zooPopupLook?.id); }

/** @param {HTMLElement} popup @param {() => void} reflow */
function zooBindPopupLook(popup, reflow) {
  zooReflowPopupLook = reflow;
  zooStartPopupLook();
  zooPaintPopupLook(popup);
  const label = document.createElement('label');
  label.className = 'zd-popup-look';
  label.textContent = 'Look';
  const select = document.createElement('select');
  label.appendChild(select);
  zooPopupLook?.bind(select);
  popup.appendChild(label);
}
