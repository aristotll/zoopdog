const isHomophonesPage = document.getElementsByClassName('homophones').length ? true : false;

// A dialect can be reversed before its previous transition has completed.
const dialectAnimations = new WeakMap();

/** @param {HTMLElement} el @returns {(callback: () => void, delay: number) => void} */
const nextDialectAnimation = (el) => {
  const generation = Symbol();
  dialectAnimations.set(el, generation);
  return (callback, delay) => {
    window.setTimeout(function () {
      if (dialectAnimations.get(el) === generation) callback();
    }, delay);
  };
};

/** @param {HTMLElement} el a dialect's `.block` */
const shrinkOut = (el) => {
  const later = nextDialectAnimation(el);
  // Keep the row in its current layout long enough to animate out.
  el.style.display = getComputedStyle(el).display;
  el.classList.remove('on');
  el.style.opacity = '0';
  later(function () {
    el.style.flex = '0.000001';
    el.style.width = '0';
  }, 10);
  later(function () {
    el.style.display = 'none';
  }, 750);
};

/** @param {HTMLElement} el a dialect's `.block` */
const growIn = (el) => {
  const later = nextDialectAnimation(el);
  el.classList.add('on');
  el.style.visibility = 'visible';
  el.style.removeProperty('display');
  el.style.removeProperty('width');
  later(function () {
    el.style.flex = '1';
  }, 10);
  later(function () {
    el.style.opacity = '1';
  }, 200);
  if (!isHomophonesPage) later(drawTonesAndGradients, 300);
};

// The page and its dialect names are fixed (pronunciation.pug, homophones.pug), so every lookup
// below finds its element.
/** @param {string} selector */
const pageElement = (selector) => /** @type {HTMLElement} */ (document.querySelector(selector));
/** The text field the reader types into. */
const pageInput = () => /** @type {HTMLInputElement} */ (document.getElementById('input'));

Array.from(document.getElementsByClassName('button')).forEach((button) => {
  button.addEventListener('click', function () {
    var dialect = button.getAttribute('dialect'),
      target = pageElement(`.block[dialect=${dialect}]`);

    if (button.classList.contains('on')) {
      if (document.querySelectorAll('.button.on').length === 1) return true; // don't let the page go blank
      button.classList.remove('on');
      button.setAttribute('aria-pressed', 'false');
      shrinkOut(target);
    } else {
      button.classList.add('on');
      button.setAttribute('aria-pressed', 'true');
      growIn(target);
    }
  });
});

// What an empty input shows in every column, instead of three blank boxes.
/** @param {string} what */
const showEmptyHint = (what) => {
  Array.from(document.getElementsByClassName('pron')).forEach((p) => {
    p.textContent = '';
    var hint = document.createElement('p');
    hint.classList.add('empty-hint');
    hint.textContent = `Type Vietnamese text above to see its ${what}.`;
    p.appendChild(hint);
  });
};

const pronounceMe = () => {
  var input = pageInput();
  if (!input.value.trim()) {
    showEmptyHint('pronunciation');
    return true;
  }

  var pronunciations = pronunciationGuide(input.value);
  dialects.forEach((dialect) => {
    var zdParagraphs = pronunciations[dialect].zd.match(/.*?([\.\?!\n:;](?=(\s\1){0,10}))|.{1,}$/g) || [],
      zdParentDiv = pageElement(`.block[dialect=${dialect}] .pron`);
    while (zdParentDiv.firstChild) zdParentDiv.removeChild(zdParentDiv.firstChild);
    zdParagraphs.forEach((paragraph) => {
      var div = document.createElement('div');
      div.innerHTML = paragraph;
      zdParentDiv.appendChild(div);
    });
  });
  drawTonesAndGradients();
};

// How many homophones a column lists before its "Show all N" button.
const ZD_HOMOPHONES_SHOWN = 20;

const homophoneMe = () => {
  var input = pageInput();
  if (!input.value.trim()) {
    showEmptyHint('homophones');
    document.dispatchEvent(new Event('zd:homophones-rendered'));
    return true;
  }

  var listOfHomophones = getMultiWordHomophones(input.value, 10000),
    pronunciations = pronunciationGuide(input.value);
  dialects.forEach((dialect) => {
    var results = listOfHomophones[dialect],
      zdParentDiv = pageElement(`.block[dialect=${dialect}] .pron`);
    while (zdParentDiv.firstChild) zdParentDiv.removeChild(zdParentDiv.firstChild);

    var total = typeof results === 'number' ? results : results.length,
      plural = total === 1 ? '' : 's',
      totalDiv = document.createElement('div');

    totalDiv.classList.add('total');
    totalDiv.innerHTML = `${total} homophone${plural}`;
    zdParentDiv.appendChild(totalDiv);

    if (typeof results === 'number') {
      var warning = document.createElement('div');
      warning.classList.add('warning');
      warning.setAttribute('data-zd-results-suppressed', '');
      warning.textContent = 'The number of results is too large to show.';
      zdParentDiv.appendChild(warning);
    } else {
      var ipa = document.createElement('div');
      ipa.classList.add('ipa');
      ipa.innerHTML = pronunciations[dialect].ipa;
      zdParentDiv.appendChild(ipa);
      // Written like the input (capitals, "gì?" not "gì ?"); the first ZD_HOMOPHONES_SHOWN only,
      // with a button for the rest, so 179 results are not one 8 700 px column.
      var formatted = formatHomophonesLike(input.value, results);
      /** @param {string[]} list */
      var appendHomophones = (list) =>
        list.forEach((homophone) => {
          var p = document.createElement('p');
          p.classList.add('homophone');
          p.textContent = homophone;
          zdParentDiv.appendChild(p);
        });
      appendHomophones(formatted.slice(0, ZD_HOMOPHONES_SHOWN));
      if (formatted.length > ZD_HOMOPHONES_SHOWN) {
        var more = document.createElement('button');
        more.type = 'button';
        more.classList.add('show-all');
        more.textContent = `Show all ${formatted.length}`;
        more.addEventListener('click', function () {
          more.remove();
          appendHomophones(formatted.slice(ZD_HOMOPHONES_SHOWN));
        });
        zdParentDiv.appendChild(more);
      }
      if (!total) {
        // to prevent bad layout if no results
        var p = document.createElement('p');
        p.classList.add('homophone');
        p.innerHTML = '&nbsp;';
        zdParentDiv.appendChild(p);
      }
    }
  });
  document.dispatchEvent(new Event('zd:homophones-rendered'));
};

// Re-rendering rebuilds the whole result, so typing is debounced: one render ~100 ms after the
// last keystroke instead of one per key. The initial render below stays immediate.
/** @type {ReturnType<typeof setTimeout> | undefined} */
var zdInputTimer;
pageInput().addEventListener('input', function () {
  clearTimeout(zdInputTimer);
  zdInputTimer = setTimeout(function () {
    if (isHomophonesPage) homophoneMe();
    else pronounceMe();
  }, 100);
});

function initializePronunciationPage() {
  pageElement(`.button[dialect=hanoi]`).click();
  if (isHomophonesPage) pageElement(`.button[dialect=saigon]`).click();
  if (isHomophonesPage) homophoneMe();
  else pronounceMe();
}

zdBrowserRuntime.runWhenReady(document, initializePronunciationPage);
