  // Tools for Google links, in two forms that share the same two buttons. (1) A hover pill for a link that stayed uncoloured:
  // one floating pill (built once, never inside Google's DOM layout). (2) Always-present inline buttons after the title of
  // every search result, coloured or not (`decorate`). The buttons are "refresh" (ask the server again whether the site is explored) and "blacklist" (open the modal that
  // appends it to book-translator's docs/explored_sites_blacklist.json). It only draws and routes clicks; what a
  // link's keys are, whether it is already coloured and what the buttons do are injected (ZooExploredToolsDeps).
  // Returns {attach, hide, decorate}. `attach` listens on the document, so links Google adds later work without rewiring.
  // `decorate(anchor)` is idempotent: the runtime calls it on every repaint, so a result Google re-renders gets its inline
  // buttons back and one that still has them is left alone.
  var ZOO_EXPLORED_TOOLS_HIDE_MS = 450;
  var ZOO_EXPLORED_INLINE_CLASS = 'zd-explored-inline';

  /**
   * @typedef {object} ZooExploredToolsDeps
   * @property {Document} doc
   * @property {(anchor: HTMLElement) => boolean} eligible
   * @property {(anchor: HTMLElement) => void} refresh
   * @property {(anchor: HTMLElement) => void} blacklist
   * @property {(anchor: HTMLElement) => Element | null} [headingOf]
   */

  // The refresh and blacklist buttons: a click runs the action on the link `anchorOf()` names at
  // that moment, if any.
  /** @param {ZooExploredToolsDeps} deps @param {() => HTMLElement | null} anchorOf */
  function zooExploredToolButtons(deps, anchorOf) {
    /** @param {string} label @param {string} name @param {string} title @param {(anchor: HTMLElement) => void} action */
    function button(label, name, title, action) {
      var node = deps.doc.createElement('button');
      node.type = 'button';
      node.className = 'zd-explored-tools-button';
      node.title = title;
      // The label is a symbol; screen readers get a name.
      node.setAttribute('aria-label', name);
      node.textContent = label;
      node.addEventListener('mousedown', function(event) { event.stopPropagation(); });
      node.addEventListener('click', function(event) {
        event.preventDefault();
        event.stopPropagation();
        var anchor = anchorOf();
        if (anchor) action(anchor);
      });
      return node;
    }
    return [
      button('↻', 'Check again', 'Ask the server again: is this site explored? Colours the link when it is.', function(anchor) { deps.refresh(anchor); }),
      button('⛔', 'Blacklist site', 'Blacklist this site: no need to explore it', function(anchor) { deps.blacklist(anchor); })
    ];
  }

  // Puts the inline buttons after a search result's title, once; false when there is no title to
  // put them after or they are already there.
  /** @param {ZooExploredToolsDeps} deps @param {HTMLElement} anchor */
  function zooExploredToolsDecorate(deps, anchor) {
    var heading = anchor.querySelector && anchor.querySelector('h3, [role="heading"]');
    // Engines whose title link sits INSIDE the heading (Bing, DuckDuckGo, Baidu ...): the runtime says which heading.
    if (!heading && deps.headingOf) heading = deps.headingOf(anchor);
    if (!heading || heading.querySelector('.' + ZOO_EXPLORED_INLINE_CLASS)) return false;
    var box = deps.doc.createElement('span');
    box.className = ZOO_EXPLORED_INLINE_CLASS;
    zooExploredToolButtons(deps, function() { return anchor; }).forEach(function(button) { box.appendChild(button); });
    heading.appendChild(box);
    return true;
  }

  /** @param {ZooExploredToolsDeps} deps */
  function zooExploredToolsCreate(deps) {
    var doc = deps.doc;
    /** @type {HTMLElement | null} */
    var pill = null;
    /** @type {HTMLElement | null} the link the pill is showing for */
    var current = null;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    var hideTimer;

    function cancelHide() { clearTimeout(hideTimer); }

    function hide() {
      cancelHide();
      current = null;
      if (pill) pill.hidden = true;
    }

    function scheduleHide() {
      cancelHide();
      hideTimer = setTimeout(hide, ZOO_EXPLORED_TOOLS_HIDE_MS);
    }

    function build() {
      var node = doc.createElement('div');
      pill = node;
      node.className = 'zd-explored-tools';
      node.hidden = true;
      zooExploredToolButtons(deps, function() { return current; }).forEach(function(button) { node.appendChild(button); });
      node.addEventListener('mouseenter', cancelHide);
      node.addEventListener('mouseleave', scheduleHide);
      doc.body.appendChild(node);
      return node;
    }

    /** @param {HTMLElement} anchor */
    function show(anchor) {
      var shown = pill || build();
      var rect = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : {top: 0, right: 0, left: 0};
      var view = /** @type {{innerWidth?: number}} */ (doc.defaultView || {});
      var width = view.innerWidth || 1200;
      shown.style.top = Math.max(0, rect.top) + 'px';
      shown.style.left = Math.max(0, Math.min(rect.right, width) - 64) + 'px';
      shown.hidden = false;
    }

    /** @param {Event} event */
    function onOver(event) {
      var target = /** @type {Element | null} */ (event.target);
      var anchor = /** @type {HTMLElement | null} */ (target && target.closest && target.closest('a[href], .search-origin-box[data-zoo-result-url]'));
      if (!anchor) { if (current) scheduleHide(); return; }
      cancelHide();
      if (anchor === current) return;
      if (!deps.eligible(anchor)) { if (current) scheduleHide(); return; }
      current = anchor;
      show(anchor);
    }

    return {
      decorate: function(/** @type {HTMLElement} */ anchor) { return zooExploredToolsDecorate(deps, anchor); },
      attach: function() {
        doc.addEventListener('mouseover', onOver);
        // A scroll moves the link away from the pill; the next hover shows it again.
        doc.addEventListener('scroll', hide, true);
      },
      hide: hide
    };
  }
