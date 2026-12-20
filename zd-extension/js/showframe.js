'use strict';

const PIN_POSITION_KEY = 'zoopdogPopupPinPosition';

/** @typedef {{left: number, top: number}} PinPosition */
/**
 * @typedef {object} PinPositionStorage
 * @property {(callback: (position: any) => void) => void} get hands the stored value, unchecked, to `callback`
 * @property {(position: PinPosition) => void} set
 */

// Where a pinned popup is remembered: the page's localStorage. A caller (or a test) can pass any
// object with the same get(callback)/set(position) shape instead.
/** @returns {PinPositionStorage} */
function createPinPositionStorage() {
  return {
    get(callback) {
      callback(JSON.parse(window.localStorage.getItem(PIN_POSITION_KEY) || 'null'));
    },
    set(position) {
      window.localStorage.setItem(PIN_POSITION_KEY, JSON.stringify(position));
    },
  };
}

// The popup's sandboxed iframe. `srcUrl` is the frame page (the website passes
// 'zd-extension/frame.html').
class ResultFrame {
  /** @param {string} srcUrl @param {PinPositionStorage} [pinStorage] */
  constructor(srcUrl, pinStorage = createPinPositionStorage()) {
    if (!srcUrl) throw new Error('ResultFrame needs the URL of its frame page');
    this.container = document.createElement('iframe');
    this.container.id = 'zoopdog-popup';
    this.container.addEventListener('mousedown', (event) => event.stopPropagation());
    this.container.addEventListener('scroll', (event) => event.stopPropagation());
    this.container.setAttribute('sandbox', 'allow-scripts');
    this.container.setAttribute('src', srcUrl);
    this.container.style.width = '0px';
    this.container.style.height = '0px';
    /** @type {Promise<void> | null} */
    this.injected = null;
    this.locked = false;
    /** @type {MessagePort | null} */
    this.port = null;
    this.dialect = 'hanoi';
    /** @type {(() => string) | null} website look for this sandboxed iframe */
    this.getLook = null;
    /** @type {(() => string) | null} */
    this.getPopupStyle = null;
    /** @type {(() => boolean) | null} website text size for this sandboxed iframe */
    this.getLargeType = null;
    /** @type {(() => string) | null} */
    this.getView = null;
    /** @type {((view: string) => void) | null} */
    this.onView = null;
    /** @type {(() => void) | null} */
    this.onDismiss = null;
    /** @type {(() => void) | null} called when the frame asks to toggle the lock (Shift) */
    this.onToggleLock = null;
    /** @type {PinPosition | null} */
    this.pinPosition = null;
    this.pinStorage = pinStorage;
    this.loadPinPosition();
  }

  initializeChannel() {
    this.closeChannel();
    const channel = new MessageChannel();
    const port = channel.port1;
    this.port = port;
    port.onmessage = (event) => this.handleFrameMessage(event.data);
    if (port.start) port.start();
    // Called on the frame's load event, so the iframe has its window.
    /** @type {Window} */ (this.container.contentWindow).postMessage(
      { type: 'zd:init', version: zdPopupProtocol.PROTOCOL_VERSION },
      '*',
      [channel.port2]
    );
    if (this.getLook) {
      const message = { type: 'look', version: zdPopupProtocol.PROTOCOL_VERSION, look: this.getLook() };
      if (zdPopupProtocol.validateParentMessage(message)) port.postMessage(message);
    }
    if (this.getPopupStyle) {
      const message = { type: 'popup-style', version: zdPopupProtocol.PROTOCOL_VERSION, style: this.getPopupStyle() };
      if (zdPopupProtocol.validateParentMessage(message)) port.postMessage(message);
    }
    if (this.getView) {
      const message = { type: 'view', version: zdPopupProtocol.PROTOCOL_VERSION, view: this.getView() };
      if (zdPopupProtocol.validateParentMessage(message)) port.postMessage(message);
    }
    if (this.getLargeType) {
      const message = { type: 'text-size', version: zdPopupProtocol.PROTOCOL_VERSION, large: this.getLargeType() };
      if (zdPopupProtocol.validateParentMessage(message)) port.postMessage(message);
    }
  }

  /** @param {any} message what the frame posted; validated before use */
  handleFrameMessage(message) {
    if (!zdPopupProtocol.validateFrameMessage(message)) return;
    if (message.type === 'resize') {
      this.resize(message.dimensions);
    } else if (message.type === 'view') {
      this.onView?.(message.view);
    } else if (message.type === 'dismiss') {
      this.onDismiss?.();
    } else if (message.type === 'toggle-lock' && typeof this.onToggleLock === 'function') {
      this.onToggleLock();
    } else if (message.type === 'drag' && this.locked) {
      const box = this.container.getBoundingClientRect();
      this.moveTo(box.left + message.dx, box.top + message.dy);
    } else if (message.type === 'drag-end' && this.locked) {
      this.savePinPosition();
    }
  }

  /** @param {number} left @param {number} top */
  moveTo(left, top) {
    const box = this.container.getBoundingClientRect();
    const style = this.container.style;
    style.left = `${Math.max(0, Math.min(left, window.innerWidth - box.width))}px`;
    style.top = `${Math.max(0, Math.min(top, window.innerHeight - box.height))}px`;
    style.bottom = 'auto';
  }

  savePinPosition() {
    const box = this.container.getBoundingClientRect();
    this.pinPosition = { left: box.left, top: box.top };
    try {
      this.pinStorage.set(this.pinPosition);
    } catch (error) {
      /* position just is not remembered */
    }
  }

  loadPinPosition() {
    try {
      this.pinStorage.get((pos) => {
        if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
          this.pinPosition = pos;
          if (this.locked) this.moveTo(pos.left, pos.top);
        }
      });
    } catch (error) {
      /* no stored position */
    }
  }

  closeChannel() {
    if (this.port) this.port.close();
    this.port = null;
  }

  inject() {
    if (!this.injected) {
      this.injected = new Promise(
        /** @param {(value: void) => void} resolve */ (resolve) => {
          this.container.addEventListener('load', () => {
            this.initializeChannel();
            resolve();
          });
          document.body.appendChild(this.container);
        }
      );
    }
    return this.injected;
  }

  /** @param {{type: string, results?: unknown[], dialect?: string, look?: string, style?: string, large?: boolean, view?: string}} message a parent message without its version */
  send(message) {
    const envelope = { ...message, version: zdPopupProtocol.PROTOCOL_VERSION };
    if (!zdPopupProtocol.validateParentMessage(envelope)) return Promise.resolve(false);
    return this.inject().then(() => {
      if (!this.port) return false;
      this.port.postMessage(envelope);
      return true;
    });
  }

  /** @param {unknown[]} results dictionary results (zdPopupProtocol's populate message) */
  populate(results) {
    return this.send({ type: 'populate', results, dialect: this.dialect });
  }

  /** @param {DOMRect} rect the highlighted word's rectangle, in viewport coordinates */
  show(rect) {
    return this.inject().then(() => {
      this.container.style.visibility = 'visible';
      this.container.style.position = 'fixed';
      this.container.style.zIndex = '100000';
      this.container.style.left = `${rect.left - 20}px`;
      this.container.style.top = `${rect.bottom}px`;
      this.container.style.bottom = 'auto';

      const popupDimensions = this.container.getBoundingClientRect();
      if (popupDimensions.right > window.innerWidth) {
        const difference = popupDimensions.right - window.innerWidth;
        this.container.style.left = `${parseInt(this.container.style.left, 10) - difference - 20}px`;
      }
      if (rect.top > window.innerHeight / 2) {
        const difference = window.innerHeight - rect.top;
        this.container.style.top = 'auto';
        this.container.style.bottom = `${difference + 10}px`;
      }
      if (popupDimensions.left < 20) this.container.style.left = '20px';
    });
  }

  hide() {
    if (this.locked) return true;
    this.container.style.visibility = 'hidden';
    return false;
  }

  toggleLock() {
    if (this.locked) {
      this.locked = false;
      this.send({ type: 'unlock' });
      this.hide();
    } else if (this.container.style.visibility === 'visible') {
      this.locked = true;
      this.send({ type: 'lock' });
      if (this.pinPosition) this.moveTo(this.pinPosition.left, this.pinPosition.top);
    }
  }

  /** @param {{height: number, width: number, verticalPadding: number, horizontalPadding: number}} dimensions */
  resize(dimensions) {
    const size = zdPopupProtocol.clampDimensions(dimensions);
    const style = this.container.style;
    style.height = `${Math.min(size.height, window.innerHeight)}px`;
    const compactWidth = this.getPopupStyle?.() === 'script-meaning' && window.innerWidth <= 650 ? 350 : Infinity;
    style.width = `${Math.min(size.width, window.innerWidth, compactWidth)}px`;
    if (style.visibility !== 'visible' || style.position !== 'fixed') return;
    // A new Look can resize an already positioned frame. Keep it on screen without saving
    // a new pin position or changing whether it opens above/below the hovered item.
    const box = this.container.getBoundingClientRect();
    const overRight = box.right - window.innerWidth;
    const overBottom = box.bottom - window.innerHeight;
    const view = this.getView?.();
    const navBottom =
      view === 'peek' || view === 'deep-dive'
        ? Math.max(0, document.querySelector('body > nav')?.getBoundingClientRect().bottom || 0)
        : 0;
    if (navBottom > 0 && box.top < navBottom) {
      // The site's navigation deliberately layers above the iframe. Keep the View control
      // reachable when expansion grows a card that originally opened above the target.
      style.top = `${navBottom}px`;
      style.bottom = 'auto';
      style.height = `${Math.min(size.height, Math.max(0, window.innerHeight - navBottom))}px`;
    } else if (overBottom > 0 && style.bottom === 'auto') {
      style.top = `${Math.max(navBottom, (parseFloat(style.top) || 0) - overBottom)}px`;
    }
    if (overRight > 0) style.left = `${Math.max(0, box.left - overRight)}px`;
  }
}
