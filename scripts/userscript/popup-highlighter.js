// Popup userscript: the Highlighter, the fixed full-viewport canvas that paints the looked-up
// word.
// A fragment, not a standalone script: scripts/build-popupdict-userscript.js concatenates it into
// the popup userscript's single IIFE (PUBLIC_RUNTIME_SOURCES), so it shares that scope. It relies
// on zdWordSpans (zd-words.js), the word walk it shares with the website's highlighter.js. Moved out
// of popupdict.runtime.js; see docs/runtime-boundaries.md.

  function Highlighter() {
    /** @type {DOMRect[]} the painted rectangles, in viewport coordinates */
    this.highlights = [];
    this.padding = 5;
    this.locked = false;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'zoopdog-userscript-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.position = 'fixed';
    this.canvas.style.left = '0';
    this.canvas.style.top = '1px';
    this.canvas.style.zIndex = '2147483645';
    this.canvas.style.pointerEvents = 'none';
    document.body.appendChild(this.canvas);
    this.context = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    this.resize();
  }

  Highlighter.prototype.resize = function() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  };

  /** @param {Text | undefined} node @param {number} begin @param {number} howManyWords */
  Highlighter.prototype.on = function(node, begin, howManyWords) {
    if (this.highlights.length) {
      this.off();
    }
    if (node === undefined) {
      return true;
    }
    // Remembered so the window-level scroll listener can tell "the article
    // scrolled, this highlight is stale" from "some unrelated widget on the
    // page fired a scroll event" -- see that listener below.
    this.node = node;
    this.begin = begin;

    var ranges = zdWordSpans(node, begin, howManyWords).map(function(span) {
      var range = new Range();
      range.setStart(span.node, span.start);
      range.setEnd(span.node, span.end);
      return range;
    });

    if (!ranges.length) {
      return true;
    }

    this.highlights = ranges.flatMap(function(range) { return Array.from(range.getClientRects()); });

    this.context.beginPath();
    for (var j = 0; j < this.highlights.length; j++) {
      var hl = this.highlights[j];
      this.context.rect(
        hl.left - this.padding,
        hl.top - this.padding,
        hl.width + (this.padding * 2),
        hl.height + (this.padding * 2)
      );
    }
    // One path, filled once: a fill per rect would repaint the earlier rects darker.
    this.context.globalAlpha = 0.25;
    this.context.fillStyle = '#B6638F';
    this.context.fill();
  };

  Highlighter.prototype.off = function() {
    if (this.locked) {
      return true;
    }
    this.context.beginPath();
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.globalAlpha = 0;
    this.highlights = [];
    this.node = null;
  };

  Highlighter.prototype.toggleLock = function() {
    if (this.locked) {
      this.locked = false;
      this.off();
    } else if (this.highlights.length) {
      this.locked = true;
    }
  };
