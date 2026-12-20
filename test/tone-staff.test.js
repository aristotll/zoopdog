'use strict';

// The tone staff (docs/2026-12-20-style-ideas-research.md, D1, "How the pick ships", Part 1): the
// contours of zd-pron-drawtones.js take their style from CSS custom properties read once per render;
// without them the drawing is the one recorded before the change (test/fixtures), call for call.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { CANVAS, DRAWTONES, drawingWindow, wordsHtml } = require('./support/canvas-recorder');
const { cascaded, builtPage, contrastRatio, parseColor } = require('./support/css-cascade');
const zdLook = require('./support/zd-look.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const BEFORE = JSON.parse(read('test/fixtures/tone-contours-before-staff.json'));
const { width: W, height: H } = CANVAS;
// The five Chao levels, bottom (1) to top (5), as drawTone places them.
const LEVELS = [H - 5, H / 2 + H / 4, H / 2, H / 2 - H / 4, 5];

/** The recorded calls of one render of `tones` (Classic markup) under `css`. */
function render(tones, css = '', extra = '') {
  const drawing = drawingWindow(wordsHtml(tones, extra), { css });
  drawing.window.eval('drawTonesAndGradients()');
  return drawing;
}

/** The calls of each canvas, split at ['canvas']. */
function perCanvas(log) {
  const canvases = [];
  for (const entry of log) {
    if (entry[0] === 'canvas') canvases.push([]);
    else canvases[canvases.length - 1].push(entry);
  }
  return canvases;
}

test('unset: the drawing is exactly the one before the staff (every call, every colour)', () => {
  assert.deepEqual(render(BEFORE.tones).log, BEFORE.words);
  assert.deepEqual(render(['˧˥'], '', ' preglottalized').log, BEFORE.preglottalized);
  // drawTone called alone, as before, with no style.
  const alone = drawingWindow(wordsHtml(['˨˩˦']));
  alone.window.eval('drawTone(document.querySelector(".zoopdog-word"), "˨˩˦")');
  assert.deepEqual(alone.log, [['canvas'], ...perCanvas(BEFORE.words)[1]]);
  // Values other than `lines` draw no staff either.
  assert.deepEqual(render(BEFORE.tones, '.zoopdog-word { --zd-tone-staff: none; }').log, BEFORE.words);
});

test('--zd-tone-staff: lines draws five level hairlines and a start tick before each contour', () => {
  const tones = ['˧˥', '˨˩˦', '˧ʔ˥', '˨˩\u0330ʔ_'];
  const { log } = render(tones, '.zoopdog-word { --zd-tone-staff: lines; --zd-tone-staff-color: rgba(1, 2, 3, 0.3); }');
  const canvases = perCanvas(log);
  assert.equal(canvases.length, tones.length);
  canvases.forEach((calls, index) => {
    const before = perCanvas(BEFORE.words)[index];
    // The staff is one path and one stroke, before anything of the contour.
    const end = calls.findIndex((call) => call[0] === 'stroke');
    const staff = calls.slice(0, end + 1);
    assert.deepEqual(staff.slice(0, 3), [['set', 'globalAlpha', 1], ['beginPath'], ['setLineDash', []]], tones[index]);
    assert.deepEqual(
      staff.filter((call) => call[0] === 'set'),
      [
        ['set', 'globalAlpha', 1],
        ['set', 'lineWidth', 0.5],
        ['set', 'strokeStyle', 'rgba(1, 2, 3, 0.3)'],
      ]
    );
    const lines = staff.filter((call) => call[0] === 'moveTo' || call[0] === 'lineTo');
    const levels = [];
    for (let at = 0; at < 10; at += 2) {
      assert.deepEqual(
        [lines[at], lines[at + 1]],
        [
          ['moveTo', 0, lines[at][2]],
          ['lineTo', W, lines[at][2]],
        ],
        `horizontal ${tones[index]}`
      );
      levels.push(lines[at][2]);
    }
    assert.deepEqual(levels, LEVELS, 'at the five heights the contour uses');
    // The tick beside the start dot, at the level the contour starts on (the first moveTo of the contour).
    const startY = calls.slice(end + 1).find((call) => call[0] === 'moveTo')[2];
    assert.deepEqual(
      lines.slice(10),
      [
        ['moveTo', 0.5, startY - 4],
        ['lineTo', 0.5, startY + 4],
      ],
      'the start tick'
    );
    assert.ok(LEVELS.includes(startY));
    // After the staff, the contour is drawn exactly as before.
    assert.deepEqual(calls.slice(end + 1), before.slice(1), tones[index]);
  });
});

test('the colours come from the variables; the dots take the line colour unless set', () => {
  const css = '.zoopdog-word { --zd-tone-line: #123456; --zd-tone-halo: #FEDCBA; }';
  const sets = (log, name) => log.filter((call) => call[0] === 'set' && call[1] === name).map((call) => call[2]);
  const { log } = render(['˧˥'], css);
  assert.deepEqual(sets(log, 'strokeStyle'), ['#FEDCBA', '#123456']);
  assert.deepEqual(sets(log, 'fillStyle'), ['#123456', '#123456']);
  const dots = render(['˧˥'], css.replace('}', '--zd-tone-dot: #0A0B0C; }')).log;
  assert.deepEqual(sets(dots, 'fillStyle'), ['#0A0B0C', '#0A0B0C']);
  // The glottal mark (circle with a cross) is stroked in the dot colour, filled as before.
  const glottal = render(['˧ʔ˥'], css.replace('}', '--zd-tone-dot: #0A0B0C; }')).log;
  assert.ok(sets(glottal, 'strokeStyle').includes('#0A0B0C'));
  assert.ok(sets(glottal, 'fillStyle').includes('#ECE2D0'));
});

test('the style is read once per render, not once per word (typing stays as fast)', () => {
  const css = '.zoopdog-word { --zd-tone-staff: lines; }';
  assert.equal(render(['˧˥', '˨˩˦', '˧ʔ˥', '˨˩\u0330ʔ_', '˧', '˧˥'], css).counter.styleReads, 1);
  assert.equal(render([], css).counter.styleReads, 0);
  const source = read('zd-extension/js/zd-pron-drawtones.js');
  assert.equal(
    source.match(/zdToneStyle\(words\[0\]\)/g).length,
    1,
    'read from the first word, in drawTonesAndGradients alone'
  );
  assert.doesNotMatch(
    source.slice(source.indexOf('const drawTone =')),
    /getComputedStyle/,
    'drawTone reads no style itself'
  );
});

test('Classic opts in from css/design.styl; the Workspace from css/workspace.styl; neither through the other', () => {
  assert.match(read('css/design.styl'), /^\$tone-staff = lines$/m);
  assert.match(read('css/workspace.styl'), /^\$ws-tone-staff = lines\b/m);
  for (const page of ['pronunciation.html', 'homophones.html', 'pronguide.html', 'zd-extension/frame.html']) {
    const window = builtPage(page);
    const word = window.document.createElement('span');
    word.className = 'zoopdog-word';
    window.document.body.appendChild(word);
    assert.equal(cascaded(window, word, '--zd-tone-staff'), 'lines', page);
    assert.equal(cascaded(window, word, '--zd-tone-line'), '#b6638f', page);
    assert.equal(cascaded(window, word, '--zd-tone-halo'), '#f2ece1', page);
  }
  const workspace = builtPage('workspace.html');
  const word = workspace.document.createElement('span');
  word.className = 'zoopdog-word';
  workspace.document.body.appendChild(word);
  assert.equal(cascaded(workspace, word, '--zd-tone-staff'), 'lines');
  assert.equal(cascaded(workspace, word, '--zd-tone-line'), '#9b2966');
  assert.equal(cascaded(workspace, word, '--zd-tone-halo'), '#fff');
  // Classic's rule does not reach the Workspace page (its own switch alone turns the staff off there).
  const css = read('css/workspace.css').replace(/--zd-tone-staff: lines/, '--zd-tone-staff: none');
  const off = documentWithWorkspaceCss(css);
  assert.equal(cascaded(off.window, off.word, '--zd-tone-staff'), 'none');
});

/** The Workspace page's sheets (zd-pron.css, then `workspaceCss`) on a workspace-like page with one word. */
function documentWithWorkspaceCss(workspaceCss) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(
    `<!doctype html><html data-zd-page="workspace"><head><style>${read('zd-extension/css/zd-pron.css')}</style><style>${workspaceCss}</style></head><body><span class="zoopdog-word"></span></body></html>`
  );
  return { window: dom.window, word: dom.window.document.querySelector('.zoopdog-word') };
}

test('the page as the script sees it: Classic and the Workspace draw their staff and colours', () => {
  const classic = render(['˧˥'], read('zd-extension/css/zd-pron.css'));
  const strokes = (log) => log.filter((call) => call[0] === 'set' && call[1] === 'strokeStyle').map((call) => call[2]);
  assert.deepEqual(strokes(classic.log), ['rgba(95,87,79,0.32)', '#f2ece1', '#b6638f']);
  const workspaceCss = `${read('zd-extension/css/zd-pron.css')}\n${read('css/workspace.css')}`;
  const ws = drawingWindow(wordsHtml(['˧˥']), { css: workspaceCss });
  ws.window.document.documentElement.setAttribute('data-zd-page', 'workspace');
  ws.window.eval('drawTonesAndGradients()');
  assert.deepEqual(strokes(ws.log), ['rgba(75,85,106,0.3)', '#fff', '#9b2966']);
});

test('the contour stays a readable graphic: 3:1 on its halo and on every surface it is drawn over', () => {
  const tokens = Object.fromEntries(
    Array.from(read('css/design.styl').matchAll(/^\$([a-z0-9-]+) = (#[0-9A-Fa-f]{6})/gm), (m) => [m[1], m[2]])
  );
  const ws = Object.fromEntries(
    Array.from(read('css/workspace.styl').matchAll(/^\$([a-z0-9-]+) = (#[0-9A-Fa-f]{6})/gm), (m) => [m[1], m[2]])
  );
  const ratio = (a, b) => contrastRatio(parseColor(a), parseColor(b));
  const failing = [];
  const check = (label, fg, bg) => {
    if (ratio(fg, bg) < 3) failing.push(`${label}: ${ratio(fg, bg).toFixed(2)}`);
  };
  check('Classic line on its halo', tokens['tone-line'], tokens['tone-halo']);
  for (const surface of ['page', 'page-top', 'page-tool', 'surface', 'paper', 'sunken'])
    check(`Classic line on ${surface}`, tokens['tone-line'], tokens[surface]);
  // The looks inherit Classic's contour: every result surface of every look.
  // A look's surfaces are in look.css (--bg, --surface, --surface2) or, for the shared palette looks, in
  // look-tokens.css (--zd-look-paper, --zd-look-card, --zd-look-panel).
  const look = read('css/look.css');
  const palette = read('css/look-tokens.css');
  for (const id of zdLook.LOOKS.map((entry) => entry.id).filter((id) => id !== 'classic')) {
    const own = look.match(new RegExp(`html\\[data-app-look="${id}"\\] \\{([^}]*)\\}`));
    const shared = palette.match(new RegExp(`\\[data-app-look="${id}"\\] \\{([^}]*)\\}`));
    assert.ok(own || shared, `${id} has surface tokens`);
    const block = own ? own[1] : shared[1];
    const names = own ? ['bg', 'surface', 'surface2'] : ['zd-look-paper', 'zd-look-card', 'zd-look-panel'];
    for (const name of names) {
      const value = block.match(new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`));
      if (value) check(`${id} ${name}`, tokens['tone-line'], value[1]);
    }
  }
  check('Workspace line on its halo', ws['ws-tone-line'], ws['ws-tone-halo']);
  for (const surface of ['ws-page', 'ws-surface', 'ws-sunken', 'ws-wash'])
    check(`Workspace line on ${surface}`, ws['ws-tone-line'], ws[surface]);
  assert.deepEqual(failing, []);
});

test('the drawing script still parses and declares the names other scripts call', () => {
  const source = read('zd-extension/js/zd-pron-drawtones.js');
  for (const name of ['drawTonesAndGradients', 'drawTone', 'zdToneStyle', 'ZD_TONE_DEFAULT_STYLE'])
    assert.match(source, new RegExp(`^const ${name} =`, 'm'), name);
  assert.equal(path.basename(DRAWTONES), 'zd-pron-drawtones.js');
});
