'use strict';

// M2, guide progress (docs/2026-12-20-style-ideas-research.md): on the notation guide the nav, its section
// bar, fills a thin line along its bottom edge as the page scrolls, by a scroll-driven animation of its own
// ::after. Only where scroll timelines exist and motion is allowed; Classic only; no element added.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const zdLook = require('./support/zd-look.js');
const { builtPage, cascaded, contrastRatio, parseColor } = require('./support/css-cascade');

const root = path.join(__dirname, '..');
const STYLE_CSS = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const SITE_PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];

/** Every style rule of css/style.css with its chain of conditions ('@supports …', '@media …'), and the keyframes. */
function styleSheet() {
  const { document } = new JSDOM(`<style>${STYLE_CSS.replace(/@import url\([^)]*\);?/g, '')}</style>`).window;
  const rules = [];
  const keyframes = {};
  const visit = (list, conditions) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push({ selector: rule.selectorText, style: rule.style, conditions });
      else if (rule.type === 7)
        keyframes[rule.name] = Array.from(rule.cssRules).map((frame) => ({ key: frame.keyText, style: frame.style }));
      else if (rule.media && rule.cssRules) visit(rule.cssRules, [...conditions, `@media ${rule.media.mediaText}`]);
      else if (rule.conditionText && rule.cssRules)
        visit(rule.cssRules, [...conditions, `@supports ${rule.conditionText}`]);
    }
  };
  visit(document.styleSheets[0].cssRules, []);
  return { rules, keyframes };
}

test("the guide's nav draws a progress line from a scroll timeline, only with scroll timelines and motion allowed", () => {
  const { rules, keyframes } = styleSheet();
  const progress = rules.filter((rule) => /nav::after$/.test(rule.selector) && /pronguide/.test(rule.selector));
  assert.equal(progress.length, 1, progress.map((rule) => rule.selector).join(' | '));
  const [rule] = progress;
  assert.deepEqual(rule.conditions, [
    '@supports (animation-timeline: scroll())',
    '@media (prefers-reduced-motion: no-preference)',
  ]);
  assert.equal(rule.style.getPropertyValue('content'), '""');
  assert.equal(rule.style.getPropertyValue('position'), 'absolute');
  assert.equal(rule.style.getPropertyValue('bottom'), '0');
  assert.equal(rule.style.getPropertyValue('pointer-events'), 'none');
  // The timeline is the page's own scroll, declared after the shorthand (which would reset it).
  assert.match(STYLE_CSS, /animation: zd-guide-progress linear both;\s*animation-timeline: scroll\(root block\);/);
  const frames = keyframes['zd-guide-progress'];
  assert.ok(frames, 'the keyframes exist');
  assert.deepEqual(
    frames.map((frame) => [frame.key, Array.from(frame.style).join(), frame.style.getPropertyValue('transform')]),
    [
      ['from', 'transform', 'scaleX(0)'],
      ['to', 'transform', 'scaleX(1)'],
    ]
  );
  // Nothing else in the sheet draws on the nav's ::after, so where the guard fails the bar is plain.
  assert.equal(rules.filter((other) => /(?:^|[\s>])nav::after/.test(other.selector)).length, 1);
});

test("the progress line is Classic's and the guide's only: no look and no other page gets it", () => {
  const { rules } = styleSheet();
  const selector = rules
    .find((rule) => /nav::after$/.test(rule.selector) && /pronguide/.test(rule.selector))
    .selector.replace(/::after$/, '');
  for (const page of SITE_PAGES) {
    const { document } = builtPage(page);
    const nav = document.querySelector('nav');
    assert.equal(nav.matches(selector), page === 'pronguide.html', page);
    for (const look of zdLook.LOOKS.map((entry) => entry.id).filter((id) => id !== 'classic')) {
      zdLook.apply(document.documentElement, look);
      assert.equal(nav.matches(selector), false, `${page} ${look}`);
    }
  }
});

test('the progress line reads on the plum nav (3:1 or more against both ends of its gradient)', () => {
  const { rules } = styleSheet();
  const line = parseColor(
    rules
      .find((rule) => /nav::after$/.test(rule.selector) && /pronguide/.test(rule.selector))
      .style.getPropertyValue('background-color')
  );
  const window = builtPage('pronguide.html');
  const nav = window.document.querySelector('nav');
  const gradient = cascaded(window, nav, 'background-image') || '';
  const stops = [...gradient.matchAll(/#[0-9a-f]{6}\b|rgb\([^)]*\)/gi)].map((match) => parseColor(match[0]));
  stops.push(parseColor(cascaded(window, nav, 'background-color')));
  assert.ok(stops.length >= 3, gradient);
  for (const stop of stops)
    assert.ok(contrastRatio(line, stop) >= 3, `${line} on ${stop}: ${contrastRatio(line, stop).toFixed(2)}`);
});
