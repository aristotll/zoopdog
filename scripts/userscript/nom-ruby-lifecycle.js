  // A fragment of nom-ruby.runtime.js, moved out of it verbatim (no renames, no body changes).
  // scripts/build-nom-userscript.js inlines it where it used to sit, inside the one IIFE of
  // nom-ruby.runtime.js, so it shares that scope; nothing is exported.
  // Holds: removing, hiding, showing, disabling and re-rendering the annotations, and the toggle button.
  // Relies on shared-IIFE names declared elsewhere:
  // doc, newNodes, changedNodes, injections, enabled, observer, overlay, rescanNow, shadowRootList
  // (nom-ruby.runtime.js), cancelScan and poll (nom-ruby-scan.js).

  // Replaces every ruby this script made with its plain base text.
  function removeAnnotations() {
    cancelScan();
    if (overlay) overlay.clear();
    var roots = [doc].concat(shadowRootList);
    roots.forEach(function(root) {
      var rubies = root.querySelectorAll('ruby.zoopdog-nom-ruby');
      var parents = new Set();
      Array.prototype.forEach.call(rubies, function(ruby) {
        var parent = ruby.parentNode;
        if (!parent) {
          return;
        }
        parent.replaceChild(doc.createTextNode(ruby.firstChild ? ruby.firstChild.nodeValue : ''), ruby);
        parents.add(parent);
      });
      parents.forEach(function(parent) { parent.normalize(); });
    });
    injections = new WeakMap();
    newNodes.clear();
    changedNodes.clear();
  }

  function observeAll() {
    observer.observe(doc.body, {characterData: true, childList: true, subtree: true});
    shadowRootList.forEach(function(root) {
      observer.observe(root, {characterData: true, childList: true, subtree: true});
    });
  }

  // Turning off must feel instant, but unwrapping thousands of rubies does not: so the
  // annotations are first hidden with one tiny <style> per root (a single style recalc), and
  // the real unwrapping runs right after, off the click's critical path.
  var hideStyles = [];
  var removalTimer = null;

  function hideAnnotations() {
    if (overlay) overlay.setHidden(true);
    [doc.documentElement].concat(shadowRootList).forEach(function(root) {
      var style = doc.createElement('style');
      style.textContent = 'ruby.zoopdog-nom-ruby > rt.zoopdog-nom-rt { display: none !important; }';
      root.appendChild(style);
      hideStyles.push(style);
    });
  }

  function showAnnotations() {
    if (overlay) overlay.setHidden(false);
    hideStyles.forEach(function(style) { style.remove(); });
    hideStyles = [];
  }

  function disableAnnotations() {
    enabled = false;
    cancelScan();
    observer.disconnect();
    poll.stop();
    hideAnnotations();
    removalTimer = window.setTimeout(function() {
      removalTimer = null;
      removeAnnotations();
    }, 0);
  }

  // Single click: annotate the page again from scratch (turning it back on if it was off).
  function renderAnnotations() {
    if (enabled) {
      observer.disconnect();
    }
    window.clearTimeout(removalTimer);
    removalTimer = null;
    removeAnnotations();
    showAnnotations();
    enabled = true;
    observeAll();
    newNodes.add(doc.body);
    shadowRootList.forEach(function(root) { newNodes.add(root); });
    rescanNow();
    poll.start();
  }

  // A small fixed button in a closed shadow root (page CSS cannot restyle it, and the
  // attachShadow watcher only follows open roots). Click re-renders, double-click turns off.
  // Placement (docs/2026-12-18-responsive-polish.md R8): with a mouse a 36 px circle in the bottom right
  // corner; on a touch screen a 30 x 44 px tab docked flush to the right edge, so it covers a thin strip of
  // the page instead of a 48 px square and a finger finds it at the edge. Both keep clear of the notch and
  // the home indicator (safe-area insets; the plain offsets come first for browsers without env()). It
  // sits under every other zoopdog layer (popup, highlighter, bars, toast, modals, the Google result tools:
  // 2147483000-7), so it never covers them, and over ordinary page content.
  var TOGGLE_Z = 2147482000;
  function createToggleButton() {
    var host = doc.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;right:0;bottom:0;width:0;height:0;z-index:' + TOGGLE_Z + ';';
    var root = host.attachShadow({mode: 'closed'});
    var style = doc.createElement('style');
    style.textContent = [
      'button { position: fixed; box-sizing: border-box; margin: 0; padding: 0;',
      '  right: 12px; bottom: 12px;',
      '  right: max(12px, calc(env(safe-area-inset-right) + 8px));',
      '  bottom: max(12px, calc(env(safe-area-inset-bottom) + 8px));',
      '  width: 36px; height: 36px; border-radius: 50%;',
      '  font: 600 16px/1 sans-serif; text-align: center;',
      '  border: 0; background: #8A3C66; color: #fff; cursor: pointer; opacity: .85;',
      '  box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 1px 3px rgba(0,0,0,.25), 0 3px 10px rgba(0,0,0,.18);',
      '  -webkit-tap-highlight-color: transparent; }',
      'button:hover, button:focus-visible { opacity: 1;',
      '  box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 2px 4px rgba(0,0,0,.25), 0 6px 16px rgba(0,0,0,.22); }',
      'button:active { box-shadow: inset 0 1px 2px rgba(0,0,0,.25); }',
      'button:focus-visible { outline: 2px solid #0b62d0; outline-offset: 2px; }',
      'button.off { background: #5E5E63; }',
      '@media (pointer: coarse) {',
      '  button { right: 0; right: env(safe-area-inset-right); width: 30px; height: 44px;',
      '    padding-left: 2px; border-radius: 22px 0 0 22px;',
      '    box-shadow: inset 1px 1px 0 rgba(255,255,255,.22), -1px 1px 3px rgba(0,0,0,.25), -3px 3px 10px rgba(0,0,0,.16); }',
      '}',
      // Hover and press motion only for readers who did not ask for less (docs/2026-12-18-aesthetic-pass.md).
      '@media (prefers-reduced-motion: no-preference) {',
      '  button { transition: opacity 160ms ease, box-shadow 160ms ease, background-color 160ms ease; }',
      '}'
    ].join('\n');
    var button = doc.createElement('button');
    button.type = 'button';
    button.textContent = '喃';
    function sync() {
      button.className = enabled ? '' : 'off';
      button.title = 'Zoopdog Nom: ' + (enabled ? 'on' : 'off') +
        ' \u2014 click: render again, double-click: turn off';
    }
    var clickTimer = null;
    button.addEventListener('click', function(event) {
      event.stopPropagation();
      if (clickTimer !== null) {
        return;
      }
      clickTimer = window.setTimeout(function() {
        clickTimer = null;
        renderAnnotations();
        sync();
      }, 250);
    });
    button.addEventListener('dblclick', function(event) {
      event.stopPropagation();
      window.clearTimeout(clickTimer);
      clickTimer = null;
      disableAnnotations();
      sync();
    });
    sync();
    root.appendChild(style);
    root.appendChild(button);
    doc.documentElement.appendChild(host);
  }
