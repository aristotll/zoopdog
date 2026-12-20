'use strict';

// Readers of css/look.css for the per-look tests: its rules with their media condition, one look's tokens, and
// the winning value a look sets on an element (or on its ::before / ::after) among look.css's own rules.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const zdLook = require('./zd-look.js');
const { builtPage, contrastRatio, parseColor, splitSelectors, specificity } = require('./css-cascade');

const LOOK_CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'css/look.css'), 'utf8');
const PHONE_MEDIA = /max-width:\s*700px/;

let cache = null;
/** Each style rule of look.css: {selector, style, media} ('' for none; @supports as '@supports …'). */
function lookRules() {
  if (cache) return cache;
  const { document } = new JSDOM(`<style>${LOOK_CSS}</style>`).window;
  const rules = [];
  const visit = (list, media) => {
    for (const rule of Array.from(list)) {
      if (rule.selectorText) rules.push({ selector: rule.selectorText, style: rule.style, media });
      else if (rule.cssRules && rule.media) visit(rule.cssRules, rule.media.mediaText);
      else if (rule.cssRules && rule.conditionText) visit(rule.cssRules, `@supports ${rule.conditionText}`);
    }
  };
  visit(document.styleSheets[0].cssRules, '');
  cache = rules;
  return rules;
}

/** {token: value} of one look's token block. */
function tokens(id) {
  const block = LOOK_CSS.match(new RegExp(`html\\[data-app-look="${id}"\\] \\{([^}]*)\\}`));
  assert.ok(block, id);
  return Object.fromEntries(
    [...block[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()])
  );
}

const ratio = (a, b) => contrastRatio(parseColor(a), parseColor(b));

/**
 * The winning value of `property` that look.css's rules give `element` (`pseudo` '' for the element itself, else
 * '::before' or '::after'): screen rules, plus the phone block when `phone`. Page rules are left out: a look's
 * scoped rule outranks them, and this is what the look sets.
 */
function lookValue(element, property, { phone = false, pseudo = '' } = {}) {
  let best = null;
  lookRules().forEach((rule, order) => {
    if (rule.media && !(phone && PHONE_MEDIA.test(rule.media))) return;
    const value = rule.style.getPropertyValue(property);
    if (!value) return;
    for (const selector of splitSelectors(rule.selector)) {
      const own = selector.match(/::?(before|after|first-letter)$/);
      if (pseudo ? !own || `::${own[1]}` !== pseudo : own) continue;
      const plain = pseudo ? selector.replace(/::?(?:before|after)$/, '') : selector;
      if (!element.matches(plain)) continue;
      const spec = specificity(selector);
      const candidate = { value: value.trim(), spec, order };
      const wins =
        !best || spec[0] - best.spec[0] || spec[1] - best.spec[1] || spec[2] - best.spec[2] || order - best.order;
      if (!best || wins > 0) best = candidate;
    }
  });
  return best ? best.value : null;
}

/** A built page under `look`, its dialect blocks shown as the page script shows them. */
function lookPage(file, look) {
  const window = builtPage(file);
  zdLook.apply(window.document.documentElement, look);
  for (const block of Array.from(window.document.querySelectorAll('#output-row .block'))) block.classList.add('on');
  return window;
}

/** The rules of one look. */
const rulesOf = (id) => lookRules().filter((rule) => rule.selector.includes(`[data-app-look="${id}"]`));

module.exports = { LOOK_CSS, lookRules, lookValue, lookPage, ratio, rulesOf, tokens };
