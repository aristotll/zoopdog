// https://stackoverflow.com/a/39494245/4210855
/** @param {number} elementY @param {number} duration in milliseconds */
const doScrolling = (elementY, duration) => {
  var startingY = window.pageYOffset,
    diff = elementY - startingY;
  /** @type {number | undefined} */
  var start;
  // Bootstrap our animation - it will get called right before next frame shall be rendered.
  window.requestAnimationFrame(function step(timestamp) {
    if (!start) start = timestamp;
    var time = timestamp - start; // Elapsed miliseconds since start of scrolling.
    var percent = Math.min(time / duration, 1); // Get percent of completion in range [0, 1].
    window.scrollTo(0, startingY + diff * percent);
    // Proceed with animation as long as we wanted it to.
    if (time < duration) window.requestAnimationFrame(step);
  });
};

Array.from(document.querySelectorAll("a[href^='#']")).forEach((anchor) => {
  anchor.addEventListener('click', function (e) {
    Array.from(document.querySelectorAll("a[href^='#']")).forEach((a) => {
      a.classList.remove('active');
    });
    e.preventDefault();
    var heading = String(anchor.getAttribute('href')).slice(1),
      // every in-page link of the guide names one of its section headings
      section = document.getElementById(heading);
    if (!section) return;
    if (document.documentElement.dataset.zdView === 'guide-panels') {
      // A panel may be closed: reveal it before measuring or scrolling its anchor.
      if (location.hash === `#${heading}`) document.dispatchEvent(new Event('zd:guide-jump'));
      else location.hash = `#${heading}`;
      anchor.classList.add('active');
      return;
    }
    const navHeight = anchor.closest('nav')?.getBoundingClientRect().height ?? 0;
    const target = heading === 'consonants' ? 0 : section.getBoundingClientRect().top + window.scrollY - navHeight - 8;
    doScrolling(target, 100);
    location.hash = `#${heading}`;
    anchor.classList.add('active');
  });
});

Array.from(document.querySelectorAll('span[audio]')).forEach((phoneme) => {
  var url = String(phoneme.getAttribute('audio')),
    audio = document.createElement('audio');
  audio.setAttribute('src', url);
  document.body.appendChild(audio);
  phoneme.addEventListener('click', function () {
    Array.from(document.querySelectorAll('audio')).forEach((a) => a.pause());
    audio.currentTime = 0;
    audio.play();
  });
});

function initializePronunciationGuide() {
  // An invalid or stale URL fragment (bookmarked, hand-typed, or left over from a page
  // restructure) has no matching anchor: fall back to the default "consonants" anchor instead of
  // crashing initialization. The anchor is found by comparing hrefs, not by a selector built from
  // the fragment, which keeps a raw ' or ] and then made querySelector throw.
  var anchors = Array.from(document.querySelectorAll("a[href^='#']"));
  var activeAnchor = location.hash ? anchors.find((a) => a.getAttribute('href') === location.hash) : null;
  if (!activeAnchor) activeAnchor = anchors.find((a) => a.getAttribute('href') === '#consonants');
  if (activeAnchor) activeAnchor.classList.add('active');

  Array.from(document.querySelectorAll('dt.zd')).forEach((example) => {
    var source = example.innerHTML;
    if (!source) return true;
    if (example.classList.contains('saigon')) example.innerHTML = pronunciationGuide(source).saigon.zd;
    else example.innerHTML = pronunciationGuide(source).hanoi.zd;
  });
  Array.from(document.querySelectorAll('dt.zd.toneless .zoopdog-word')).forEach((word) => {
    word.setAttribute('tone', '');
  });
  drawTonesAndGradients();
}

zdBrowserRuntime.runWhenReady(document, initializePronunciationGuide);

document.addEventListener('zd:guide-layout', () => requestAnimationFrame(drawTonesAndGradients));
