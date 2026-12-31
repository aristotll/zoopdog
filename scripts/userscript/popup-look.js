// One manager-level preference per installed script variant. No host localStorage or page writes
// outside Zoopdog's own surfaces.
/** @type {ReturnType<typeof zdLooks.create> | null} */
let zooPopupLook = null;
/** @type {ReturnType<typeof zdLooks.createSize> | null} */
let zooPopupType = null;
/** @type {(() => void) | null} */
let zooReflowPopupLook = null;
const ZOO_LOOK_KEY = 'app.look';
const ZOO_TYPE_KEY = 'app.text-size';
const ZOO_LOOK_ROOTS = [
  'zoopdog-userscript-popup',
  'zoopdog-userscript-modals',
  'zoopdog-userscript-selection-bar',
  'zoopdog-nom-review-selection-bar',
  'zoopdog-nom-review-export',
];

function zooReadPopupLook() {
  return typeof GM_getValue === 'function' ? GM_getValue(ZOO_LOOK_KEY, null) : null;
}

function zooStartPopupLook() {
  if (zooPopupLook) return;
  zooPopupLook = zdLooks.create(
    {
      read: zooReadPopupLook,
      write(id) {
        if (typeof GM_setValue === 'function') GM_setValue(ZOO_LOOK_KEY, id);
      },
      subscribe(receive) {
        if (typeof GM_addValueChangeListener !== 'function') return;
        GM_addValueChangeListener(ZOO_LOOK_KEY, () => {
          try {
            receive(zooReadPopupLook());
          } catch {
            /* keep current look */
          }
        });
      },
    },
    (id) => {
      // No host classes, styles, storage, or dataset attributes: only overlay roots we created.
      for (const name of ZOO_LOOK_ROOTS) {
        const root = document.getElementById(name);
        if (root) zdLooks.paint(root, id);
      }
      zooReflowPopupLook?.();
    }
  );
  const readSize = () => typeof GM_getValue === 'function' && GM_getValue(ZOO_TYPE_KEY, '') === 'large';
  zooPopupType = zdLooks.createSize(
    {
      read: readSize,
      write(enabled) {
        if (typeof GM_setValue === 'function') GM_setValue(ZOO_TYPE_KEY, enabled ? 'large' : '');
      },
      subscribe(receive) {
        if (typeof GM_addValueChangeListener !== 'function') return;
        GM_addValueChangeListener(ZOO_TYPE_KEY, () => {
          try {
            receive(readSize());
          } catch {
            /* keep current text size */
          }
        });
      },
    },
    (enabled) => {
      for (const name of ZOO_LOOK_ROOTS) {
        const root = document.getElementById(name);
        if (root) zdLooks.paintSize(root, enabled);
      }
      zooReflowPopupLook?.();
    }
  );
}

/** @param {HTMLElement} root */
function zooPaintPopupLook(root) {
  zdLooks.paint(root, zooPopupLook?.id);
  zdLooks.paintSize(root, zooPopupType?.enabled ?? false);
}

/** @param {HTMLElement} popup @param {() => void} reflow @returns {HTMLElement} where more choices can be added */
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
  const settings = document.createElement('details');
  settings.className = 'zd-popup-settings';
  const summary = document.createElement('summary');
  summary.textContent = 'Appearance';
  settings.appendChild(summary);
  const appearance = document.createElement('div');
  appearance.className = 'zd-popup-appearance';
  settings.appendChild(appearance);
  popup.appendChild(settings);
  settings.addEventListener('toggle', reflow);
  appearance.appendChild(label);
  zooPopupType?.mountAfter(label);

  const styleLabel = document.createElement('label');
  styleLabel.className = 'zd-popup-look zd-popup-style-choice';
  styleLabel.textContent = 'Popup style';
  const style = document.createElement('select');
  styleLabel.appendChild(style);
  appearance.appendChild(styleLabel);
  const key = zdLooks.popupStyleKey;
  const readStyle = () => (typeof GM_getValue === 'function' ? GM_getValue(key, null) : null);
  const styles = zdLooks.create(
    {
      read: readStyle,
      write(id) {
        if (typeof GM_setValue === 'function') GM_setValue(key, id);
      },
      subscribe(receive) {
        if (typeof GM_addValueChangeListener !== 'function') return;
        GM_addValueChangeListener(key, () => {
          try {
            receive(readStyle());
          } catch {
            /* optional live synchronization */
          }
        });
      },
    },
    (id) => {
      zdLooks.paintPopupStyle(popup, id);
      reflow();
    },
    zdLooks.popupStyles
  );
  styles.bind(style);

  const viewLabel = document.createElement('label');
  viewLabel.className = 'zd-popup-view-choice';
  viewLabel.textContent = 'View ';
  const view = document.createElement('select');
  const names = new Map([
    ['classic', 'Classic'],
    ['peek', 'Peek'],
    ['deep-dive', 'Deep Dive'],
  ]);
  const viewKey = 'zd.popup-view';
  names.forEach((name, id) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    view.appendChild(option);
  });
  /** @param {unknown} value */
  const applyView = (value) => {
    const id = typeof value === 'string' && names.has(value) ? value : 'classic';
    view.value = id;
    popup.dataset.zdView = id;
    reflow();
  };
  const refreshView = () => {
    try {
      applyView(typeof GM_getValue === 'function' ? GM_getValue(viewKey, 'classic') : 'classic');
    } catch {
      /* Optional storage. */
    }
  };
  viewLabel.appendChild(view);
  appearance.appendChild(viewLabel);
  refreshView();
  view.addEventListener('change', () => {
    applyView(view.value);
    try {
      if (typeof GM_setValue === 'function') GM_setValue(viewKey, view.value);
    } catch {
      /* current popup still usable */
    }
  });
  if (typeof GM_addValueChangeListener === 'function') {
    try {
      GM_addValueChangeListener(viewKey, refreshView);
    } catch {
      /* optional live synchronization */
    }
  }
  return appearance;
}
