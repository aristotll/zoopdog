'use strict';

// The Workspace tile styles of the 2026-12-26 round, from GitHub (docs/2026-12-20-style-ideas-research.md, "2026-12-26
// round", G7-G10): Pixel (nostalgic-css/NES.css), Dashboard (homer-dashboard/homer), Callout (GitHub's Markdown
// alerts as sindresorhus/github-markdown-css draws them) and Luna window (botoxparty/XP.css). The menu, storage
// and the rules every style keeps are tested in test/workspace-tile-style.test.js; these check each drawing and the
// real-browser faults the WebKit check found (a head pushed past its tile at 390 px).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const { contrastRatio, parseColor } = require('./support/css-cascade');
const { root } = require('./support/workspace-dom');

const CSS = fs.readFileSync(path.join(root, 'css/workspace.css'), 'utf8');
const STYL = fs.readFileSync(path.join(root, 'css/workspace.styl'), 'utf8');
const SKIN = fs.readFileSync(path.join(root, 'js/workspace/ws-skin.js'), 'utf8');

/** Every rule of workspace.css (with its media text) whose selector names `style`. */
function rulesOf(style) {
  const { document } = new JSDOM(`<style>${CSS}</style>`).window;
  const rules = [];
  const visit = (list, media) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push({ rule, media });
      else if (rule.cssRules) visit(rule.cssRules, rule.media ? rule.media.mediaText : media);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  return rules.filter(({ rule }) => rule.selectorText.includes(`[data-zd-ws-skin="${style}"]`));
}

/** The rule of `style` (in `media`, '' for none) one of whose selectors ends with `end`. */
function find(style, end, media = '') {
  const hit = rulesOf(style).find(
    (entry) => entry.media === media && entry.rule.selectorText.split(',').some((part) => part.trim().endsWith(end))
  );
  return hit ? hit.rule : undefined;
}

const colour = (name) => parseColor(STYL.match(new RegExp(`^\\$${name} = (#[0-9A-Fa-f]{6})`, 'm'))[1]);
const WHITE = parseColor('#FFFFFF');

test('the round adds Pixel, Dashboard, Callout and Luna window after Folder; Board stays first', () => {
  const ids = Array.from(SKIN.matchAll(/id: '([a-z-]+)', label: '([^']+)'/g), (m) => `${m[1]}:${m[2]}`);
  assert.equal(ids[0], 'board:Board');
  assert.deepEqual(ids.slice(ids.indexOf('folder:Folder') + 1, ids.indexOf('luna:Luna window') + 1), [
    'pixel:Pixel',
    'dashboard:Dashboard',
    'callout:Callout',
    'luna:Luna window',
  ]);
});

test('pixel: a 4 px ink frame with open corners from four one-sided shadows, square corners, an ink rule under the head', () => {
  const tile = find('pixel', '.zd-ws-tile');
  assert.match(tile.style.getPropertyValue('border-radius'), /^0(px)?$/);
  assert.equal(
    tile.style.getPropertyValue('box-shadow').replace(/\s+/g, ' '),
    '0 -4px 0 0 #141b2d, 0 4px 0 0 #141b2d, -4px 0 0 0 #141b2d, 4px 0 0 0 #141b2d'
  );
  assert.equal(find('pixel', '.zd-ws-tile-head').style.getPropertyValue('border-bottom'), '4px solid #141b2d');
  // The shadows sit outside the tile: the board's gap must hold both neighbours' 4 px.
  assert.ok(Number(STYL.match(/^\$ws-gap = (\d+)px/m)[1]) >= 8);
});

test("dashboard: soft round cards and a status dot per kind of tile, in the head's padding, out of the row", () => {
  const tile = find('dashboard', '.zd-ws-tile');
  assert.equal(tile.style.getPropertyValue('border-radius'), '12px');
  const dot = find('dashboard', '.zd-ws-tile-head::before');
  assert.equal(dot.style.getPropertyValue('content'), '""');
  // Positioned, not a flex item: a dot in the row pushed the ⋯ of a two-chip head past the tile at 390 px (WebKit).
  assert.equal(dot.style.getPropertyValue('position'), 'absolute');
  assert.equal(find('dashboard', '.zd-ws-tile-head').style.getPropertyValue('position'), 'relative');
  // Inside the head's 16 px left padding.
  assert.ok(parseFloat(dot.style.getPropertyValue('left')) + parseFloat(dot.style.getPropertyValue('width')) <= 16);
  const kinds = ['reading', 'ipa', 'homophones', 'dictionary', 'guide', 'tones', 'pronunciation-daw'];
  const fills = new Set();
  for (const kind of kinds) {
    const rule = find('dashboard', `.zd-ws-tile[data-widget="${kind}"] .zd-ws-tile-head::before`);
    assert.ok(rule, kind);
    fills.add(rule.style.getPropertyValue('background'));
    assert.ok(contrastRatio(parseColor(rule.style.getPropertyValue('background')), WHITE) >= 4.5, kind);
  }
  assert.equal(fills.size, kinds.length, 'one colour per kind');
});

test("callout: a 4 px alert-coloured rule down the left and the tile's name in the same colour, 4.5:1 on white", () => {
  const pairs = {
    reading: 'tip',
    guide: 'tip',
    ipa: 'important',
    tones: 'important',
    homophones: 'warning',
    'pronunciation-daw': 'warning',
    dictionary: 'caution',
    'glyph-galaxy': 'caution',
  };
  assert.equal(find('callout', '.zd-ws-tile').style.getPropertyValue('border-left'), '4px solid #0969da');
  assert.ok(contrastRatio(colour('ws-alert-note'), WHITE) >= 4.5, 'note');
  for (const [kind, alert] of Object.entries(pairs)) {
    const value = colour(`ws-alert-${alert}`);
    assert.ok(contrastRatio(value, WHITE) >= 4.5, alert);
    const edge = find('callout', `.zd-ws-tile[data-widget="${kind}"]`);
    const title = find('callout', `.zd-ws-tile[data-widget="${kind}"] .zd-ws-tile-title`);
    assert.deepEqual(parseColor(edge.style.getPropertyValue('border-left-color')), value, kind);
    assert.deepEqual(parseColor(title.style.getPropertyValue('color')), value, kind);
  }
});

test("luna: a blue frame, a glossy title bar with the name in white (4.5:1 behind the text), XP's beige face", () => {
  const head = find('luna', '.zd-ws-tile-head');
  assert.match(head.style.getPropertyValue('background'), /^linear-gradient\(180deg, #0997ff 0%, #0053ee 8%/);
  // The name sits in the bar's middle (8%-88% of a 50 px head): white on every stop there.
  for (const stop of ['#0053EE', '#0050EE', '#0066FF']) assert.ok(contrastRatio(WHITE, parseColor(stop)) >= 4.5, stop);
  assert.match(find('luna', '.zd-ws-tile-title').style.getPropertyValue('color'), /^#fff(fff)?$/);
  const face = colour('ws-luna-face');
  for (const ink of ['ws-ink', 'ws-muted']) assert.ok(contrastRatio(colour(ink), face) >= 4.5, `${ink} on the face`);
  assert.ok(contrastRatio(WHITE, colour('ws-luna-button')) >= 4.5, 'icon glyphs on the title-bar buttons');
  assert.ok(contrastRatio(colour('ws-luna-frame'), parseColor('#F4F6FA')) >= 3, 'the frame on the page');
});

test('window on phones: thinner islands and gap, so a two-chip head keeps its ⋯ inside the tile (WebKit: cut at 390 px)', () => {
  const media = '(max-width: 599px)';
  assert.equal(find('window', '.zd-ws-tile-head', media).style.getPropertyValue('gap'), '6px');
  for (const part of ['.zd-ws-tile-title', '.zd-ws-tile-tools'])
    assert.match(find('window', part, media).style.getPropertyValue('padding'), /^0(px)? 3px$/, part);
});
