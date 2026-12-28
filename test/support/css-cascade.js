'use strict';

// A small author-style cascade for jsdom documents, for the visual tests (contrast pairs, `[hidden]`).
// jsdom's getComputedStyle applies matching rules in source order and ignores specificity, so it
// cannot answer "which rule wins"; this does: !important first, then specificity, then order.
// Only screen rules with no media condition are read (the light, desktop cascade); `@media` blocks
// are skipped unless the caller passes `media: (conditionText) => boolean`.

const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('esbuild');
const { JSDOM } = require('jsdom');
// jsdom's own CSS parser.
const { parse: parseCss } = require(require.resolve('rrweb-cssom', { paths: [require.resolve('jsdom')] }));

const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000' };

/** @param {string} list a selector list; commas inside parentheses do not split it */
function splitSelectors(list) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of list) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** `selector` without its :where(...) groups, nested parentheses included. */
function dropWhere(selector) {
  let out = selector;
  for (let at = out.indexOf(':where('); at !== -1; at = out.indexOf(':where(')) {
    let depth = 0;
    let end = at + ':where'.length;
    for (; end < out.length; end += 1) {
      if (out[end] === '(') depth += 1;
      if (out[end] === ')' && --depth === 0) break;
    }
    out = out.slice(0, at) + ' ' + out.slice(end + 1);
  }
  return out;
}

/** `compute` remembered by its one string argument: the same few thousand selectors are asked about for every element. */
function remembered(compute) {
  const known = new Map();
  return (text) => {
    if (!known.has(text)) known.set(text, compute(text));
    return known.get(text);
  };
}

/** Specificity [ids, classes/attributes/pseudo-classes, types] of one complex selector. */
function specificity(selector) {
  let s = selector.replace(/::?(?:before|after|placeholder|selection|first-line|first-letter)\b/g, ' ');
  const counts = [0, 0, 0];
  // :not()/:is()/:has() count their most specific argument; :where() counts nothing, whatever it
  // nests (the Classic scope of css/design.styl is :where(html:not([data-zd-display]))).
  s = dropWhere(s);
  // Outermost group first, its arguments measured whole, so `:is(a:not(.b) #c, #d)` counts its best argument
  // (1,1,1) once, not each nested group on its own.
  for (let at = s.search(/:(?:not|is|has)\(/); at !== -1; at = s.search(/:(?:not|is|has)\(/)) {
    const open = s.indexOf('(', at);
    let depth = 0;
    let end = open;
    for (; end < s.length; end += 1) {
      if (s[end] === '(') depth += 1;
      if (s[end] === ')' && --depth === 0) break;
    }
    const best = splitSelectors(s.slice(open + 1, end))
      .map(specificity)
      .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] || [0, 0, 0];
    counts[0] += best[0];
    counts[1] += best[1];
    counts[2] += best[2];
    s = s.slice(0, at) + ' ' + s.slice(end + 1);
  }
  s = s.replace(/\[[^\]]*\]/g, () => {
    counts[1] += 1;
    return ' ';
  });
  s = s.replace(/#[\w-]+/g, () => {
    counts[0] += 1;
    return ' ';
  });
  s = s.replace(/\.[\w-]+/g, () => {
    counts[1] += 1;
    return ' ';
  });
  s = s.replace(/:[\w-]+(?:\([^)]*\))?/g, () => {
    counts[1] += 1;
    return ' ';
  });
  for (const token of s.split(/[\s>+~]+/)) if (/^[a-z][\w-]*$/i.test(token)) counts[2] += 1;
  return counts;
}

const selectorsOf = remembered((list) =>
  splitSelectors(list).map((selector) => ({
    plain: selector.replace(/::?(?:before|after)\b/g, ''),
    spec: specificity(selector),
  }))
);

function compare(a, b) {
  return (
    a.important - b.important ||
    a.spec[0] - b.spec[0] ||
    a.spec[1] - b.spec[1] ||
    a.spec[2] - b.spec[2] ||
    a.order - b.order
  );
}

/** @param {Window} window @param {{media?: (text: string) => boolean}} [options] */
function styleRules(window, options = {}) {
  const rules = [];
  const visit = (list) => {
    for (const rule of Array.from(list)) {
      if (rule.style && rule.selectorText) rules.push(rule);
      else if (rule.media && rule.cssRules && options.media && options.media(rule.media.mediaText))
        visit(rule.cssRules);
    }
  };
  for (const sheet of Array.from(window.document.styleSheets)) visit(sheet.cssRules);
  return rules;
}

/**
 * The winning author value of `property` on `element` (no inheritance), or null when no author
 * rule sets it. `background-color` also reads the colour in a `background` shorthand.
 */
function cascaded(window, element, property, options = {}) {
  let best = null;
  let order = 0;
  const names = property === 'background-color' ? ['background', 'background-color'] : [property];
  const consider = (style, spec) => {
    order += 1;
    for (const name of names) {
      const value = style.getPropertyValue(name);
      if (!value) continue;
      const candidate = {
        value: value.trim(),
        important: style.getPropertyPriority(name) === 'important' ? 1 : 0,
        spec,
        order,
      };
      if (!best || compare(candidate, best) >= 0) best = candidate;
    }
  };
  for (const rule of styleRules(window, options)) {
    // Asked first: matching is what costs time, and few of the thousands of rules set the property.
    if (!names.some((name) => rule.style.getPropertyValue(name))) continue;
    for (const { plain, spec } of selectorsOf(rule.selectorText)) {
      let matches = false;
      try {
        matches = element.matches(plain);
      } catch {
        matches = false;
      }
      if (matches) consider(rule.style, spec);
    }
  }
  if (element.style && element.style.length) consider(element.style, [1000, 0, 0]);
  return best ? best.value : null;
}

/** @param {string} value a CSS colour or a background shorthand; null when it names no opaque colour */
function parseColor(value) {
  if (!value) return null;
  const hex = value.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3)
      h = h
        .split('')
        .map((c) => c + c)
        .join('');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const rgb = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i);
  if (rgb) return rgb[4] !== undefined && Number(rgb[4]) < 1 ? null : [1, 2, 3].map((i) => Number(rgb[i]));
  for (const [name, hexValue] of Object.entries(NAMED))
    if (new RegExp(`\\b${name}\\b`, 'i').test(value)) return parseColor(hexValue);
  return null;
}

/** Text colour: the nearest author `color` up the tree (inherited), black by default. */
function textColor(window, element, options) {
  for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
    const color = parseColor(cascaded(window, node, 'color', options) || '');
    if (color) return color;
  }
  return [0, 0, 0];
}

/** Background: the nearest opaque author background up the tree, white by default. */
function backgroundColor(window, element, options) {
  for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
    const color = parseColor(cascaded(window, node, 'background-color', options) || '');
    if (color) return color;
  }
  return [255, 255, 255];
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The WCAG ratio between an element's text colour and the background it sits on. */
function elementContrast(window, element, options) {
  return contrastRatio(textColor(window, element, options), backgroundColor(window, element, options));
}

/**
 * A stylesheet of the repository as jsdom can read it. Its parser knows no nested rules and drops the whole sheet that has one
 * (with a page of the sheet's text on the console), so such a sheet is flattened first, as a browser reads it.
 */
const stylesheet = remembered((file) => {
  if (!fs.existsSync(file)) return '';
  const css = fs.readFileSync(file, 'utf8');
  try {
    parseCss(css);
    return css;
  } catch {
    const flat = transformSync(css, { loader: 'css', target: 'chrome100' }).code;
    parseCss(flat); // still unreadable: fail here, by name of the file, instead of testing a page without it
    return flat;
  }
});

/**
 * A jsdom document of `html` with the given CSS files (paths from the repository root) inlined as
 * <style> elements, in order. No script runs and nothing is fetched.
 */
function documentWithCss(html, cssFiles, root = path.join(__dirname, '..', '..')) {
  const styles = cssFiles.map((file) => `<style>${stylesheet(path.join(root, file))}</style>`).join('');
  const dom = new JSDOM(`<!doctype html><html><head>${styles}</head><body>${html}</body></html>`);
  return dom.window;
}

/** A built page (its generated .html) with the stylesheets it links, read from disk, inlined. */
function builtPage(page, root = path.join(__dirname, '..', '..')) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const dom = new JSDOM(html);
  const document = dom.window.document;
  for (const link of Array.from(document.querySelectorAll('link[rel="stylesheet"]'))) {
    const href = link.getAttribute('href') || '';
    const file = path.join(root, path.dirname(page), href);
    const style = document.createElement('style');
    style.textContent = stylesheet(file).replace(/@import url\([^)]*\);?/g, '');
    link.replaceWith(style);
  }
  return dom.window;
}

/**
 * A `media` option for cascaded(): the media blocks a screen `width` px wide matches (max-/min-width),
 * touch rules (pointer: coarse, hover: none) when `touch`, never reduced motion or print.
 * @param {number} width @param {{touch?: boolean}} [options]
 */
function viewport(width, { touch = false } = {}) {
  return {
    media: (text) => {
      if (/prefers-reduced-motion|print/.test(text)) return false;
      for (const m of text.matchAll(/max-width:\s*(\d+)px/g)) if (width > Number(m[1])) return false;
      for (const m of text.matchAll(/min-width:\s*(\d+)px/g)) if (width < Number(m[1])) return false;
      if (/pointer:\s*coarse|hover:\s*none/.test(text) && !touch) return false;
      if (/pointer:\s*fine|hover:\s*hover/.test(text) && touch) return false;
      return true;
    },
  };
}

module.exports = {
  viewport,
  splitSelectors,
  specificity,
  cascaded,
  parseColor,
  textColor,
  backgroundColor,
  contrastRatio,
  elementContrast,
  documentWithCss,
  builtPage,
};
