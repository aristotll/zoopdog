'use strict';

// UI styles round (docs/2026-12-16-ui-styles.md, owner 2026-12-16): the layout may change, the UI
// elements may not. The inventory test pins every control, id, label and link of the website pages
// and of the -local modals to test/fixtures/ui-element-inventory.json, recorded before the round's
// layout refinements; the other tests check those refinements in the resolved cascade
// (test/support/css-cascade.js). Regenerate the fixture with ZD_WRITE_UI_INVENTORY=1 only when a
// change of elements was meant (and agreed by the owner).
// Agreed changes since: the Look picker (a labelled <select> at the end of each site page's nav;
// owner 2026-12-17, "Add a picker"; docs/look.md), the only element added.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const {cascaded, elementContrast, documentWithCss, builtPage} = require('./support/css-cascade');
const {localModalsHtml} = require('./support/local-modals-html');

const root = path.join(__dirname, '..');
const FIXTURE = path.join(__dirname, 'fixtures', 'ui-element-inventory.json');
const SITE_PAGES = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html',
  'zd-extension/frame.html'];
const CONTROLS = 'a, button, input, select, option, textarea, label, h1, h2, nav, [id], [role], [aria-label], [title]';
const ATTRIBUTES = ['id', 'href', 'type', 'name', 'for', 'role', 'aria-label', 'aria-pressed', 'title', 'dialect',
  'value', 'placeholder', 'hidden', 'disabled'];

/** One line per control, heading, labelled or id'd element: tag, the attributes above, its own text. */
function inventory(document) {
  return Array.from(document.body.querySelectorAll(CONTROLS)).map((element) => {
    const parts = [element.tagName.toLowerCase()];
    for (const name of ATTRIBUTES) if (element.hasAttribute(name)) parts.push(`${name}=${element.getAttribute(name)}`);
    const text = element.textContent.replace(/\s+/g, ' ').trim();
    if (text) parts.push(`"${text.slice(0, 120)}"`);
    return parts.join(' ');
  });
}

function currentInventory() {
  const result = {};
  for (const page of SITE_PAGES) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    result[page] = inventory(new JSDOM(html).window.document);
  }
  result['-local modals'] = inventory(new JSDOM(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`).window.document);
  return result;
}

test('the website pages and the -local modals keep exactly the same elements, ids, labels and links', () => {
  const current = currentInventory();
  if (process.env.ZD_WRITE_UI_INVENTORY === '1') fs.writeFileSync(FIXTURE, JSON.stringify(current, null, 2) + '\n');
  const recorded = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  assert.deepEqual(Object.keys(current), Object.keys(recorded));
  for (const key of Object.keys(recorded)) assert.deepEqual(current[key], recorded[key], key);
  // The inventory is not trivially empty: the pages' controls are in it.
  assert.ok(recorded['pronunciation.html'].some((line) => line.startsWith('button type=button') && line.includes('dialect=saigon')));
  assert.ok(recorded['-local modals'].some((line) => line.startsWith('button') && line.includes('type=submit')));
});

const phone = {media: (text) => /max-width:\s*480px/.test(text)};
const coarse = {media: (text) => /pointer:\s*coarse/.test(text)};

test('demo page: the mascot has its own gutter beside the instructions', () => {
  const window = builtPage('popupdict.html');
  const instructions = window.document.getElementById('instructions');
  assert.equal(cascaded(window, instructions, 'background-size'), '70px 70px');
  assert.equal(cascaded(window, instructions, 'background-position'), 'right');
  assert.ok(parseFloat(cascaded(window, instructions, 'padding-right')) >= 70 + 8);
  assert.equal(cascaded(window, window.document.getElementById('dictionary-retry'), 'min-height', coarse), '44px');
});

test('homophones: the result count sits in the flow above the IPA box (no longer floating over it)', () => {
  const window = builtPage('homophones.html');
  const pron = window.document.querySelector('.pron');
  pron.innerHTML = '<div class="total">179 homophones</div><div class="ipa">ɣaːm˧˩</div>';
  const total = pron.querySelector('.total');
  assert.notEqual(cascaded(window, total, 'position'), 'absolute');
  assert.equal(cascaded(window, total, 'display'), 'table');
  assert.equal(cascaded(window, total, 'margin'), '-20px 0 8px auto');
  pron.innerHTML = '<div class="total">12000 homophones</div><div class="warning">The number of results is too large to show.</div>';
  assert.notEqual(cascaded(window, pron.querySelector('.warning'), 'position'), 'absolute');
});

test('pronunciation and homophones: dialect toggles and "Show all" are 44 px touch targets on touch screens', () => {
  for (const page of ['pronunciation.html', 'homophones.html']) {
    const window = builtPage(page);
    const document = window.document;
    const toggle = document.querySelector('#toggle-row .button');
    assert.equal(cascaded(window, toggle, 'min-height', coarse), '44px', page);
    assert.equal(cascaded(window, document.getElementById('toggle-row'), 'gap', coarse), '6px', page);
    // A mouse keeps the compact toggles.
    assert.equal(cascaded(window, toggle, 'min-height'), null, page);
    document.querySelector('.pron').innerHTML = '<button type="button" class="show-all">Show all 179</button>';
    assert.equal(cascaded(window, document.querySelector('.show-all'), 'min-height', coarse), '44px', page);
  }
});
test('-local modals on a phone: the modal fits the screen width and Cancel/Confirm share the row', () => {
  const window = documentWithCss(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`,
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const document = window.document;
  const modal = document.querySelector('.zd-modal');
  const diff = document.querySelector('.zd-entry-diff-list');
  const action = document.querySelector('.zd-modal-actions button');
  // Desktop is unchanged.
  assert.equal(cascaded(window, modal, 'min-width'), '336px');
  assert.equal(cascaded(window, diff, 'min-width'), 'min(480px, 78vw)');
  assert.equal(cascaded(window, action, 'flex'), null);
  // Phones.
  assert.equal(cascaded(window, modal, 'min-width', phone), '0');
  assert.equal(cascaded(window, modal, 'width', phone), 'calc(100vw - 16px)');
  assert.equal(cascaded(window, modal, 'max-width', phone), 'calc(100vw - 16px)');
  assert.equal(cascaded(window, diff, 'min-width', phone), '0');
  assert.equal(cascaded(window, action, 'flex', phone), '1 1 0');
});

test('-local modals: "Confirm update" is displayed as the main action, like the submit button it replaces', () => {
  const window = documentWithCss(`<div id="zoopdog-userscript-modals">${localModalsHtml()}</div>`,
    ['scripts/userscript/popupdict.css', 'scripts/userscript/popupdict-local.css']);
  const document = window.document;
  for (const id of ['zoopdog-nom-confirm-update-btn', 'zoopdog-nom-order-confirm-btn']) {
    const confirm = document.getElementById(id);
    const submit = confirm.parentElement.querySelector('button[type="submit"]');
    const cancel = confirm.parentElement.querySelector('[data-zd-modal-cancel]');
    for (const property of ['background-color', 'border-color', 'color']) {
      assert.equal(cascaded(window, confirm, property), cascaded(window, submit, property), `${id} ${property}`);
    }
    assert.notEqual(cascaded(window, confirm, 'background-color'), cascaded(window, cancel, 'background-color'), id);
    assert.ok(elementContrast(window, confirm) >= 4.5, id);
  }
});
