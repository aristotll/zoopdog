const colors = {
  blue: { light: '#5BB1B7', dark: '#0685AA', verylight: '#96CDD1' },
  red: { light: '#B6638F', dark: '#9B2966' },
  neutral: { light: '#ECE2D0', dark: '#BFB5AF', halo: '#F2ECE1' },
};

// The tone staff (docs/2026-12-20-style-ideas-research.md, D1): how the contours are drawn comes from CSS
// custom properties on the words, read once per render (zdToneStyle), not once per word, so typing stays
// as fast. A page that sets none draws exactly as before: no staff, the plum line on its beige halo.
//   --zd-tone-staff        `lines`: five hairlines at the five Chao levels and a start tick; anything else: none
//   --zd-tone-staff-color  the staff's colour (decoration only)
//   --zd-tone-line         the contour; --zd-tone-dot its start / end dots (the line's colour when unset)
//   --zd-tone-halo         the band under the contour that keeps it readable across the phoneme chips
/** @typedef {{staff: 'lines' | 'none', staffColor: string, line: string, dot: string, halo: string}} ToneStyle */
/** @type {Readonly<ToneStyle>} */
const ZD_TONE_DEFAULT_STYLE = Object.freeze({
  staff: /** @type {'none'} */ ('none'),
  staffColor: colors.neutral.dark,
  line: colors.red.light,
  dot: colors.red.light,
  halo: colors.neutral.halo,
});

/** The drawing style set on `element` (and inherited by it); today's when nothing is set. @param {Element | null | undefined} element @returns {Readonly<ToneStyle>} */
const zdToneStyle = (element) => {
  if (!element) return ZD_TONE_DEFAULT_STYLE;
  var computed = window.getComputedStyle(element),
    read = (/** @type {string} */ name, /** @type {string} */ fallback) =>
      (computed.getPropertyValue(name) || '').trim() || fallback,
    line = read('--zd-tone-line', ZD_TONE_DEFAULT_STYLE.line);
  return {
    staff: read('--zd-tone-staff', 'none') === 'lines' ? 'lines' : 'none',
    staffColor: read('--zd-tone-staff-color', ZD_TONE_DEFAULT_STYLE.staffColor),
    line: line,
    dot: read('--zd-tone-dot', line),
    halo: read('--zd-tone-halo', ZD_TONE_DEFAULT_STYLE.halo),
  };
};

// A canvas laid over a `.zoopdog-word`, sized to it, for its tone contour.
class ToneCanvas {
  /** @param {HTMLElement} el */
  constructor(el) {
    var rect = el.getBoundingClientRect();
    this.canvas = document.createElement('canvas');
    this.canvas.classList.add('zd-tone-canvas');
    this.canvas.style.position = 'absolute';
    this.canvas.style.left = '0';
    this.canvas.style.top = `-${rect.height / 2}px`;
    this.canvas.style.zIndex = '100000';
    this.canvas.style.pointerEvents = 'none'; //Make sure you can click 'through' the canvas
    el.appendChild(this.canvas);
    this.context = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext('2d'));
    // https://stackoverflow.com/questions/28142351/canvas-lineto-drawing-y-coordinate-in-wrong-place
    this.canvas.width = this.canvas.offsetWidth;
    this.canvas.height = this.canvas.offsetHeight;
    this.context.globalAlpha = 1;
  }
}

/** @typedef {{x: number, y: number}} TonePoint */

/** @param {TonePoint} center @param {CanvasRenderingContext2D} context @param {Readonly<ToneStyle>} style */
const drawCircleX = (center, context, style) => {
  context.beginPath();
  context.fillStyle = colors.neutral.light;
  context.strokeStyle = style.dot;
  context.lineWidth = 1;
  context.setLineDash([]);
  context.arc(center.x, center.y, 4, 0, 2 * Math.PI);
  context.fill();
  context.stroke();

  context.beginPath();
  context.moveTo(center.x - 3, center.y - 3);
  context.lineTo(center.x + 3, center.y + 3);
  context.stroke();
  context.beginPath();
  context.moveTo(center.x + 3, center.y - 3);
  context.lineTo(center.x - 3, center.y + 3);
  context.stroke();
};

/** @param {TonePoint} center @param {CanvasRenderingContext2D} context @param {Readonly<ToneStyle>} style */
const drawDot = (center, context, style) => {
  context.fillStyle = style.dot;
  context.beginPath();
  context.arc(center.x, center.y, 4, 0, 2 * Math.PI);
  context.fill();
};

/** @param {Element} word a `.zoopdog-word` */
const drawGradients = (word) => {
  // make the tone lines appear on top of the bg colors but underneath the letters
  var chars = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (word.querySelector('.phonemes')).cloneNode(true));
  chars.classList.add('blank-bg');
  chars.style.zIndex = '100001';
  word.appendChild(chars);

  // ========================================================
  // GRADIENTS FOR GLIDES & MINOR VOWELS
  // ========================================================

  // The phonemic units are adjacent spans (zd-pron-core.js writes no whitespace between them).
  Array.from(/** @type {NodeListOf<HTMLElement>} */ (word.querySelectorAll('.phonemes:not(.blank-bg) .glide'))).forEach(
    (phoneme) => {
      var startColor = phoneme.previousSibling
          ? window.getComputedStyle(/** @type {Element} */ (phoneme.previousSibling)).backgroundColor
          : colors.neutral.light,
        endColor = phoneme.nextSibling
          ? window.getComputedStyle(/** @type {Element} */ (phoneme.nextSibling)).backgroundColor
          : colors.neutral.light,
        gradient = chroma.scale([startColor, endColor]).mode('lab').colors(5),
        res = 'linear-gradient(to right, ';
      gradient.forEach((color, i) => {
        var rgb = chroma(color).rgb();
        res += `rgb(${rgb[0]},${rgb[1]},${rgb[2]}) ${i * 20}%, `;
      });
      res = res.substring(0, res.length - 2) + ')';
      phoneme.style.background = res;
    }
  );
};

// Gives the canvas a backing store at the screen's pixel ratio, so the line is not blurry.
// https://stackoverflow.com/a/27878480/4210855
// http://community.openfl.org/t/html5-canvas-and-blurry-rendering-devicepixelratio-is-needed/7135/6
/** @param {ToneCanvas} toneCanvas @param {number} w @param {number} h */
const scaleToDevicePixels = (toneCanvas, w, h) => {
  var ctx = toneCanvas.context,
    // Old WebKit/Gecko/Trident contexts named their backing store's ratio; no current one does.
    legacy = /** @type {Record<string, number | undefined>} */ (/** @type {unknown} */ (ctx)),
    devicePixelRatio = window.devicePixelRatio || 1,
    backingStoreRatio =
      legacy.webkitBackingStorePixelRatio ||
      legacy.mozBackingStorePixelRatio ||
      legacy.msBackingStorePixelRatio ||
      legacy.oBackingStorePixelRatio ||
      legacy.backingStorePixelRatio ||
      1,
    ratio = devicePixelRatio / backingStoreRatio;
  if (ratio > 1) {
    toneCanvas.canvas.height = h * ratio;
    toneCanvas.canvas.width = w * ratio;
    ctx.scale(ratio, ratio);
  }
};

// The staff of the tone letters under a contour: a hairline at each of the five Chao levels (the
// heights the contour itself uses), and a short tick at the left edge, beside the start dot, at the
// level the contour starts on.
/** @param {CanvasRenderingContext2D} ctx @param {number[]} yCoords @param {number} w @param {number} startY @param {Readonly<ToneStyle>} style */
const drawStaff = (ctx, yCoords, w, startY, style) => {
  ctx.beginPath();
  ctx.setLineDash([]);
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = style.staffColor;
  yCoords.forEach((y) => {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  });
  ctx.moveTo(0.5, startY - 4);
  ctx.lineTo(0.5, startY + 4);
  ctx.stroke();
};

// The tone contour of one word (its `tone` attribute, e.g. "˨˩ʔ_") on a fresh canvas over it, in `style`
// (zdToneStyle, read once by the caller for all its words; today's drawing when left out).
/** @param {HTMLElement} word @param {string} tone @param {Readonly<ToneStyle>} [style] */
const drawTone = (word, tone, style = ZD_TONE_DEFAULT_STYLE) => {
  var previous = word.querySelector('canvas');
  if (previous) {
    word.removeChild(previous);
    // A word drawn without its letter overlay (the Workspace's Tones tile) has none to remove.
    var overlay = word.querySelector('.blank-bg');
    if (overlay) word.removeChild(overlay);
  }

  var toneCanvas = new ToneCanvas(word);

  var glottalStop = /ʔ/.test(tone) ? true : false,
    short = /_/.test(tone) ? true : false,
    h = toneCanvas.canvas.height,
    w = toneCanvas.canvas.width,
    startX = 5,
    middleX = w / 2,
    endX = short ? middleX : w - 5,
    middleY = h / 2,
    levels = tone
      .replace(/[^˩˨˧˦˥]/gi, '')
      .split('')
      .map((x) => (x.charCodeAt(0) - 740) * -1 + 5),
    yCoords = [h - 5, middleY + h / 4, middleY, middleY - h / 4, 5],
    ctx = toneCanvas.context;

  if (!ctx.setLineDash) ctx.setLineDash = function () {}; // https://www.rgraph.net/blog/html5-canvas-dashed-lines.html

  scaleToDevicePixels(toneCanvas, w, h);

  // (The Hà Nội ngã midpoint added below never changes the first level, where the tick goes.)
  if (style.staff === 'lines') drawStaff(ctx, yCoords, w, yCoords[levels[0]], style);

  // ========================================================
  // TONE LINE
  // ========================================================

  ctx.beginPath();
  ctx.lineWidth = 2;

  if (/\u0330/.test(tone)) ctx.setLineDash([1, 4]); // "harsh voice" phonation
  if (/\u0324/.test(tone)) ctx.lineWidth = 5; // "breathy voice" phonation

  // special case - hanoi nga tone - add midpoint for readability
  if (glottalStop && !short && levels.length === 2) levels.splice(1, 0, (levels[0] + levels[1]) / 2);

  ctx.moveTo(startX, yCoords[levels[0]]);
  var yCoordAtMidpoint;
  if (levels.length === 3) {
    ctx.quadraticCurveTo(middleX - middleX / 2, yCoords[levels[0]], middleX, yCoords[levels[1]]);
    ctx.quadraticCurveTo(middleX + middleX / 2, yCoords[levels[2]], endX, yCoords[levels[2]]);
    yCoordAtMidpoint = yCoords[levels[1]];
  } else {
    var s = short ? middleX / 2 : middleX;
    ctx.quadraticCurveTo(s, yCoords[levels[0]], endX, yCoords[levels[levels.length - 1]]);
    // https://stackoverflow.com/questions/5634460/quadratic-b%C3%A9zier-curve-calculate-points
    yCoordAtMidpoint = short
      ? yCoords[levels[1]]
      : 0.5 * 0.5 * yCoords[levels[0]] +
        2 * 0.5 * 0.5 * yCoords[levels[0]] +
        0.5 * 0.5 * yCoords[levels[levels.length - 1]];
  }
  ctx.lineCap = 'round';
  // A beige halo under the plum line, so the contour stays readable where it crosses the (dark)
  // phoneme chips: plum on the halo is 3.45:1, plum straight on a chip was as low as 1.05:1.
  var lineWidth = ctx.lineWidth;
  ctx.strokeStyle = style.halo;
  ctx.lineWidth = lineWidth + 3;
  ctx.stroke();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = style.line;
  ctx.stroke();

  // ========================================================
  // POINTS
  // ========================================================

  // start point
  if (word.classList.contains('preglottalized')) drawCircleX({ x: startX, y: yCoords[levels[0]] }, ctx, style);
  else drawDot({ x: startX, y: yCoords[levels[0]] }, ctx, style);
  // midpoint for glottal stop words (hanoi nga / nang)
  if (glottalStop) drawCircleX({ x: middleX, y: yCoordAtMidpoint }, ctx, style);
  // endpoint (for all tones except Hanoi nang, because it ends on a stop)
  if (!(glottalStop && short)) drawDot({ x: endX, y: yCoords[levels[levels.length - 1]] }, ctx, style);
};

const drawTonesAndGradients = () => {
  var words = Array.from(
      /** @type {NodeListOf<HTMLElement>} */ (
        document.querySelectorAll(
          '.block.on .pron .zoopdog-word, .zd-compare:not([hidden]) .zoopdog-word, .zd-dialect-deck:not([hidden]) .zoopdog-word, dt.zd .zoopdog-word, .zd-pronunciation .zoopdog-word'
        )
      )
    ),
    style = words.length ? zdToneStyle(words[0]) : ZD_TONE_DEFAULT_STYLE;
  words.forEach((word) => {
    drawGradients(word);
    var tone = word.getAttribute('tone');
    if (tone) drawTone(word, tone, style);
  });
};
