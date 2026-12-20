'use strict';

const ZD_SITE_LOOK_KEY = 'app.look';
const zdSiteLook = zdLooks.create(
  {
    read() {
      return window.localStorage.getItem(ZD_SITE_LOOK_KEY);
    },
    write(id) {
      window.localStorage.setItem(ZD_SITE_LOOK_KEY, id);
    },
    subscribe(receive) {
      window.addEventListener('storage', (event) => {
        try {
          if (event.storageArea !== window.localStorage || (event.key !== ZD_SITE_LOOK_KEY && event.key !== null))
            return;
          // Read the current value, not the event's possibly superseded queued value.
          receive(window.localStorage.getItem(ZD_SITE_LOOK_KEY));
        } catch {
          /* storage became unavailable */
        }
      });
      window.addEventListener('pageshow', (event) => {
        if (event.persisted) {
          try {
            receive(window.localStorage.getItem(ZD_SITE_LOOK_KEY));
          } catch {
            /* keep current look */
          }
        }
      });
    },
  },
  (id) => {
    zdLooks.paint(document.documentElement, id);
    document.dispatchEvent(new Event('zd:look-change'));
  }
);

const ZD_SITE_SIZE_KEY = 'app.text-size';
const zdSiteSize = zdLooks.createSize(
  {
    read() {
      return window.localStorage.getItem(ZD_SITE_SIZE_KEY) === 'large';
    },
    write(enabled) {
      if (enabled) window.localStorage.setItem(ZD_SITE_SIZE_KEY, 'large');
      else window.localStorage.removeItem(ZD_SITE_SIZE_KEY);
    },
    subscribe(receive) {
      const refresh = () => receive(window.localStorage.getItem(ZD_SITE_SIZE_KEY) === 'large');
      window.addEventListener('storage', (event) => {
        try {
          if (event.storageArea === window.localStorage && (event.key === ZD_SITE_SIZE_KEY || event.key === null)) {
            refresh();
          }
        } catch {
          /* storage became unavailable */
        }
      });
      window.addEventListener('pageshow', (event) => {
        try {
          if (event.persisted) refresh();
        } catch {
          /* keep current layout */
        }
      });
    },
  },
  (enabled) => {
    zdLooks.paintSize(document.documentElement, enabled);
    document.dispatchEvent(new Event('zd:text-size-change'));
  }
);

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-zd-look-control]').forEach((control) => {
    const menu = control.querySelector('select');
    if (!menu) return;
    zdSiteLook.bind(menu);
    control.removeAttribute('hidden');
    zdSiteSize.mountAfter(/** @type {HTMLElement} */ (control));
  });
});
