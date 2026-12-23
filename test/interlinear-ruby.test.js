'use strict';

// Interlinear ruby (docs/2026-12-20-style-ideas-research.md, T2): the nom-ruby and cjk-ruby userscripts set
// their readings by the W3C ruby rules: a multi-syllable reading spread over its base (space-around), the
// reading free of the host line's emphasis (italic, small caps, upper case, tracking), a thin paper halo. CSS
// only: the built userscripts' behaviour, settings, endpoints and markers are untouched (their own tests).

const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const { cascaded } = require('./support/css-cascade');

/** The `var <name> = [ ... ].join('\n')` CSS array of a userscript runtime source, evaluated (no site fix). */
function cssArray(source, name) {
  const start = source.indexOf(`var ${name} = [`);
  assert.ok(start >= 0, name);
  const end = source.indexOf("].join('\\n')", start);
  const literal = source.slice(start + `var ${name} = `.length, end + 1);
  return new Function('siteFix', 'NOM_FONT_FAMILY', `return ${literal}.join('\\n');`)(
    { css: '' },
    /** the readings' font list, from its own fragment */ /var NOM_FONT_FAMILY = "([^"]+)"/.exec(
      runtime('nom-ruby-font.js')
    )[1]
  );
}

// A host page that styles its paragraphs loudly: everything a reading must not inherit.
const HOST =
  'p.host { font-style: italic; font-variant: small-caps; text-transform: uppercase; letter-spacing: 0.3em; }';

// The runtime sources the builders inline verbatim (scripts/build-*-userscript.js); `make rebuild-userscripts`
// writes the installable files from them.
const runtime = (name) => fs.readFileSync(path.join(__dirname, '..', 'scripts/userscript', name), 'utf8');
const nomSource = () => runtime('nom-ruby.runtime.js');
const cjkSource = () => runtime('cjk-ruby.runtime.js');

test("nom-ruby: the reading spreads over its base and never takes the host line's emphasis", () => {
  const css = cssArray(nomSource(), 'rubyCss');
  const window = new JSDOM(
    `<style>${HOST}\n${css}</style><p class="host"><ruby class="zoopdog-nom-ruby">tình cảm<rt class="zoopdog-nom-rt">情感</rt></ruby></p>`
  ).window;
  const ruby = window.document.querySelector('ruby');
  const rt = window.document.querySelector('rt');
  assert.equal(cascaded(window, ruby, 'ruby-align'), 'space-around');
  assert.equal(cascaded(window, ruby, 'ruby-position'), 'over');
  for (const [property, value] of [
    ['font-style', 'normal'],
    ['font-variant', 'normal'],
    ['text-transform', 'none'],
    ['letter-spacing', 'normal'],
  ]) {
    assert.equal(cascaded(window, rt, property), value, property);
  }
  assert.equal(cascaded(window, rt, 'text-shadow'), '0 0 1px #FFFFFF, 0 0 2px #FFFFFF');
  // Earlier decisions stay: the AA plum, never under 10 px, the Nôm webfont.
  assert.equal(cascaded(window, rt, 'color'), '#8A3C66');
  assert.equal(cascaded(window, rt, 'font-size'), 'max(0.65em, 10px)');
  assert.match(cascaded(window, rt, 'font-family'), /Zoopdog Nom Na Tong/);
});

test("cjk-ruby: the readings take neither the host line's emphasis, and keep their colour and layout rules", () => {
  const css = cssArray(cjkSource(), 'STYLE');
  const window = new JSDOM(
    `<style>${HOST}\n${css}</style><p class="host"><ruby class="zd-cjk-ruby">中文<rt class="zd-cjk-rt" data-rt="zung1 man4"></rt></ruby></p>`
  ).window;
  const rt = window.document.querySelector('rt');
  for (const [property, value] of [
    ['font-style', 'normal'],
    ['font-variant', 'normal'],
    ['text-transform', 'none'],
    ['letter-spacing', 'normal'],
  ]) {
    assert.equal(cascaded(window, rt, property), value, property);
  }
  assert.equal(cascaded(window, rt, 'text-shadow'), '0 0 1px #FFFFFF, 0 0 2px #FFFFFF');
  assert.equal(cascaded(window, rt, 'color'), '#8A3C66');
  assert.equal(cascaded(window, window.document.querySelector('ruby'), 'ruby-align'), 'space-around');
});

test('the halo is the only paint added: no background, border or box on a reading, so the host layout is the same', () => {
  for (const css of [cssArray(nomSource(), 'rubyCss'), cssArray(cjkSource(), 'STYLE')]) {
    const { document } = new JSDOM(`<style>${css}</style>`).window;
    for (const rule of Array.from(document.styleSheets[0].cssRules)) {
      if (!/rt\b|-rt\b/.test(rule.selectorText || '')) continue;
      for (const name of ['background', 'background-color', 'border', 'padding', 'margin', 'outline']) {
        assert.equal(rule.style.getPropertyValue(name), '', `${rule.selectorText} { ${name} }`);
      }
    }
  }
});
