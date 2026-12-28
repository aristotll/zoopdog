class Highlighter {
  constructor() {
    /** @type {DOMRect[]} the painted rectangles, in viewport coordinates */
    this.highlights = [];
    this.padding = 5;
    this.locked = false;

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'zoopdog-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.position = 'fixed';
    this.canvas.style.left = '0';
    this.canvas.style.top = '1px'; // slight offset required for precise positioning
    this.canvas.style.zIndex = '100000';
    this.canvas.style.pointerEvents = 'none'; //Make sure you can click 'through' the canvas
    document.body.appendChild(this.canvas); //Append canvas to body element
    this.context = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    this.resize();
  }

  // Matches the canvas's drawing buffer to the viewport; the page calls it on window resize
  // rather than building a new Highlighter (and a new canvas) each time.
  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  /** @param {Text | undefined} node @param {number} begin @param {number} howManyWords @param {boolean} [toDash] see zdWordSpans */
  on(node, begin, howManyWords, toDash) {
    // adapted from https://stackoverflow.com/a/31369978

    if (this.highlights.length) this.off();
    if (node === undefined) return true;

    var ranges = zdWordSpans(node, begin, howManyWords, toDash).map((span) => {
      var range = new Range();
      range.setStart(span.node, span.start);
      range.setEnd(span.node, span.end);
      return range;
    });

    if (!ranges.length) return true;

    this.highlights = ranges.flatMap((range) => Array.from(range.getClientRects()));
    // One path, filled once: a fill per rect would repaint the earlier rects darker.
    this.context.beginPath();
    for (var hl of this.highlights) {
      this.context.rect(
        hl.left - this.padding,
        hl.top - this.padding,
        hl.width + this.padding * 2,
        hl.height + this.padding * 2
      );
    }
    this.context.globalAlpha = 0.25;
    this.context.fillStyle = '#B6638F';
    this.context.fill();
  }

  off() {
    if (this.locked) return true;
    this.context.beginPath();
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.globalAlpha = 0;
    this.highlights = [];
  }

  toggleLock() {
    if (this.locked) {
      this.locked = false;
      this.off();
    } else if (this.highlights.length) {
      this.locked = true;
    }
  }
}

// Present only under Node, so the class is unit-testable without a browser -- see
// zd-words.js, which the class relies on for zdWordSpans
// as ambient globals exactly as the extension's manifest load order provides them.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Highlighter };
}
