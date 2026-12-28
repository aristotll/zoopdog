// What a page may do to the text the two ruby scripts annotate, and how the text must look afterwards. One file, run in
// three places: jsdom (test/ruby-page-changes.test.js), and Chromium and WebKit, Safari's engine (`make
// check-ruby-browsers`, scripts/check-ruby-browsers.js). Runs inside the page; no imports.

/**
 * @typedef {{ruby: string, reading: string, text: string, more: string, layout: boolean}} RubyCaseOptions
 * `ruby` and `reading` are selectors, `text` is what gets annotated, `more` is appended to it as a streamed answer does;
 * `layout`: the engine computes positions (jsdom does not).
 * @typedef {{ok: boolean, seen: unknown}} RubyVerdict
 * @typedef {(name: string, ok: unknown, seen: unknown) => void} RubyJudge
 * @typedef {{box: HTMLElement, node: Text}} RubyHolder
 */

/** @param {number} ms */
function zdCaseWait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @param {string} html @returns {HTMLElement} */
function zdCaseBox(html) {
  const box = document.createElement('div');
  box.innerHTML = html;
  document.body.appendChild(box);
  return box;
}

/** @param {string} value @returns {RubyHolder} */
function zdCaseHolder(value) {
  const box = zdCaseBox('');
  const node = document.createTextNode(value);
  box.appendChild(node);
  return { box, node };
}

/** The words themselves: what the reader sees with the readings taken out. @param {Node} root */
function zdCaseWords(root) {
  const copy = /** @type {HTMLElement} */ (root.cloneNode(true));
  copy.querySelectorAll('rt, rp, style').forEach((node) => node.remove());
  return copy.textContent;
}

/** Text the page removes, moves, empties, rewraps or takes out for a while. @param {RubyCaseOptions} options @param {RubyJudge} judge */
function zdRemovalCases({ ruby, text }, judge) {
  const removed = zdCaseHolder(text);
  const moved = zdCaseHolder(text);
  const target = zdCaseBox('');
  const normalized = zdCaseHolder(text);
  const detached = zdCaseHolder(text);
  const emptied = zdCaseHolder(text);
  const translated = zdCaseHolder(text);
  /** @type {number[]} */
  let before = [];
  let behind = '';
  return {
    act() {
      const all = [removed, moved, normalized, detached, emptied, translated];
      before = all.map(({ box }) => box.querySelectorAll(ruby).length);
      removed.node.remove();
      target.appendChild(moved.node);
      normalized.box.normalize();
      detached.box.remove();
      setTimeout(() => document.body.appendChild(detached.box), 1000);
      emptied.box.textContent = '';
      const font = document.createElement('font');
      font.textContent = 'translated ';
      behind = (zdCaseWords(translated.box) || '').slice((translated.node.nodeValue || '').length);
      translated.node.replaceWith(font);
    },
    look() {
      const annotated = before.every((count) => count > 0);
      judge('every text is annotated first', annotated, before);
      judge('text the page removed is gone', removed.box.textContent === '', removed.box.textContent);
      const whole = zdCaseWords(target) === text && target.querySelectorAll(ruby).length > 0;
      judge(
        'text the page moved is whole in its new place and gone from the old one',
        moved.box.textContent === '' && whole,
        [moved.box.textContent, target.innerHTML]
      );
      const kept = zdCaseWords(normalized.box);
      judge('normalize() on the parent loses and doubles nothing', kept === text, kept);
      judge(
        'a view that was taken out and put in again keeps its text and readings',
        zdCaseWords(detached.box) === text && detached.box.querySelectorAll(ruby).length === before[3],
        detached.box.innerHTML
      );
      judge('a parent the page emptied stays empty', emptied.box.textContent === '', emptied.box.textContent);
      const rest = zdCaseWords(translated.box);
      judge("a page translator's wrapper does not cost the words behind it", rest === `translated ${behind}`, rest);
    },
  };
}

/** Text the page writes again: a streamed answer, and a page that puts its text back. @param {RubyCaseOptions} options @param {RubyJudge} judge */
function zdRewriteCases({ ruby, text, more }, judge) {
  const growing = zdCaseHolder(text);
  const fought = zdCaseHolder(text);
  let grown = text;
  let first = 0;
  let rewrites = 0;
  new MutationObserver(() => {
    if (fought.node.nodeValue === text) return;
    rewrites++;
    setTimeout(() => {
      fought.node.nodeValue = text;
    }, 0);
  }).observe(fought.box, { childList: true, characterData: true, subtree: true });
  return {
    async act() {
      first = growing.box.querySelectorAll(ruby).length;
      for (let i = 0; i < 8; i++) {
        grown += more;
        growing.node.nodeValue = grown;
        await zdCaseWait(120);
      }
    },
    look() {
      judge(
        'text that grows (a streamed answer) is annotated to its end',
        zdCaseWords(growing.box) === grown && growing.box.querySelectorAll(ruby).length > first,
        growing.box.innerHTML
      );
      const kept = zdCaseWords(fought.box);
      judge('a page that puts its text back wins after a few rounds', rewrites <= 10 && kept === text, {
        rewrites,
        kept,
      });
    },
  };
}

/** @param {RubyCaseOptions} options @param {RubyJudge} judge */
function zdShadowCase({ ruby, text }, judge) {
  const root = zdCaseBox('').attachShadow({ mode: 'open' });
  root.innerHTML = `<p>${text}</p>`;
  return {
    look() {
      judge(
        'text in a shadow root is annotated, with the stylesheet it needs',
        root.querySelectorAll(ruby).length > 0 && root.querySelectorAll('style').length === 1,
        root.innerHTML.slice(0, 300)
      );
    },
  };
}

/** Text inside SVG and MathML, where a browser draws no <ruby>. @param {RubyCaseOptions} options @param {RubyJudge} judge */
function zdForeignCase({ ruby, text }, judge) {
  const box = zdCaseBox(
    `<svg width="300" height="60"><text y="20">${text}</text><foreignObject y="30" width="300" height="30"><p>${text}</p></foreignObject></svg>` +
      `<math><mtext>${text}</mtext></math>`
  );
  return {
    look() {
      const labels = Array.from(box.querySelectorAll('text, mtext'));
      judge(
        'the text of a chart or a formula stays plain, HTML inside a chart is annotated',
        labels.length === 2 &&
          labels.every((label) => label.innerHTML === text) &&
          box.querySelectorAll(`p > ${ruby}`).length > 0,
        box.innerHTML
      );
    },
  };
}

/** Where a reading stands, and how long the page stops answering. @param {RubyCaseOptions} options @param {RubyJudge} judge */
function zdLayoutCases({ ruby, reading, text }, judge) {
  const flat = zdCaseBox(`<p class="flat">${text}</p>`);
  const long = zdCaseBox(`<p>${`${text}. `.repeat(10)}</p>`.repeat(300));
  let longest = 0;
  let last = performance.now();
  const ticker = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 1);
  return {
    act() {
      clearInterval(ticker);
    },
    look() {
      const word = flat.querySelector(ruby);
      const rt = word && word.querySelector(reading);
      if (!word || !rt) return judge('a short text has its reading', false, flat.innerHTML);
      const range = document.createRange();
      range.selectNodeContents(/** @type {Node} */ (word.firstChild));
      const wordBox = range.getBoundingClientRect();
      const rtBox = rt.getBoundingClientRect();
      // By the middle: the font boxes of the two lines may overlap by a few pixels.
      judge(
        `readings stand above their words on ${window.location.hostname}`,
        (rtBox.top + rtBox.bottom) / 2 < wordBox.top,
        [getComputedStyle(word).display, getComputedStyle(rt).display, rtBox, wordBox]
      );
      const count = long.querySelectorAll(ruby).length;
      // About 100 ms on an idle machine and more on a busy one; the unsliced scan took 1000 ms (2026-12-24).
      judge('a long page is annotated without a long freeze', count >= 6000 && longest < 500, {
        rubies: count,
        longestFreezeMs: Math.round(longest),
      });
    },
  };
}

/** Runs `source` (a userscript) on this page and gives what every case found. @param {string} source @param {RubyCaseOptions} options */
// eslint-disable-next-line no-unused-vars -- called by the page that embeds this file
async function zdRubyCases(source, options) {
  /** @type {Record<string, RubyVerdict>} */
  const results = {};
  /** @type {RubyJudge} */
  const judge = (name, ok, seen) => {
    results[name] = { ok: !!ok, seen };
  };
  /** @type {{act?: () => unknown, look: () => void}[]} */
  const cases = [zdRemovalCases, zdRewriteCases, zdShadowCase, zdForeignCase].map((make) => make(options, judge));
  if (options.layout) cases.push(zdLayoutCases(options, judge));
  const script = document.createElement('script');
  script.textContent = source;
  document.head.appendChild(script);
  await zdCaseWait(2500);
  await Promise.all(cases.map((one) => one.act && one.act()));
  await zdCaseWait(5000);
  cases.forEach((one) => one.look());
  return results;
}
