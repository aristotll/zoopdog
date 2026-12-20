'use strict';

// The UI element inventory (test/ui-layout.test.js, test/look-styles.test.js): one line per control,
// heading, labelled or id'd element of a document's body, with the attributes that name or wire it
// and its own text. Two documents with equal inventories have the same controls, ids, labels and
// links, in the same (DOM, reading and tab) order.

const CONTROLS = 'a, button, input, select, option, textarea, label, h1, h2, nav, [id], [role], [aria-label], [title]';
const ATTRIBUTES = [
  'id',
  'href',
  'type',
  'name',
  'for',
  'role',
  'aria-label',
  'aria-pressed',
  'title',
  'dialect',
  'value',
  'placeholder',
  'hidden',
  'disabled',
];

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

module.exports = { CONTROLS, ATTRIBUTES, inventory };
