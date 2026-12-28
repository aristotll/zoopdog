// A fragment of nom-ruby.runtime.js, moved out of it verbatim (no renames, no body changes).
// scripts/build-nom-userscript.js inlines it where it used to sit, inside the one IIFE of
// nom-ruby.runtime.js, so it shares that scope; nothing is exported.
// Holds: removing, hiding, showing, disabling and re-rendering the annotations, the toggle button, and the
// "report hidden readings" menu command (added since the move).
// Relies on shared-IIFE names declared elsewhere:
// doc, newNodes, changedNodes, injections, enabled, observer, overlay, rescanNow, shadowRoots
// (nom-ruby.runtime.js), cancelScan and poll (nom-ruby-scan.js).

// Takes a ruby of this script away and leaves what it holds besides readings: the word, or what a page translator put in
// its place (Google Translate swaps the text for a <font>).
/** @param {Element} ruby */
function unwrapRuby(ruby) {
  var child = ruby.firstChild;
  while (child) {
    var next = child.nextSibling;
    if (child.nodeType !== Node.ELEMENT_NODE || !/^(rt|rp)$/i.test(child.tagName))
      ruby.parentNode.insertBefore(child, ruby);
    child = next;
  }
  ruby.parentNode.removeChild(ruby);
}

// Replaces every ruby this script made with its plain base text.
function removeAnnotations() {
  cancelScan();
  if (overlay) overlay.clear();
  var roots = [doc].concat(shadowRoots.all());
  roots.forEach(function (root) {
    var rubies = root.querySelectorAll('ruby.zoopdog-nom-ruby');
    var parents = new Set();
    Array.prototype.forEach.call(rubies, function (ruby) {
      var parent = ruby.parentNode;
      if (!parent) {
        return;
      }
      unwrapRuby(ruby);
      parents.add(parent);
    });
    parents.forEach(function (parent) {
      parent.normalize();
    });
  });
  injections = new WeakMap();
  newNodes.clear();
  changedNodes.clear();
}

function observeAll() {
  observer.observe(doc.body, { characterData: true, childList: true, subtree: true });
  shadowRoots.all().forEach(function (root) {
    observer.observe(root, { characterData: true, childList: true, subtree: true });
  });
}

// Turning off must feel instant, but unwrapping thousands of rubies does not: so the
// annotations are first hidden with one tiny <style> per root (a single style recalc), and
// the real unwrapping runs right after, off the click's critical path.
var hideStyles = [];
var removalTimer = null;

function hideAnnotations() {
  if (overlay) overlay.setHidden(true);
  [doc.documentElement].concat(shadowRoots.all()).forEach(function (root) {
    var style = doc.createElement('style');
    style.textContent = 'ruby.zoopdog-nom-ruby > rt.zoopdog-nom-rt { display: none !important; }';
    root.appendChild(style);
    hideStyles.push(style);
  });
}

function showAnnotations() {
  if (overlay) overlay.setHidden(false);
  hideStyles.forEach(function (style) {
    style.remove();
  });
  hideStyles = [];
}

function disableAnnotations() {
  enabled = false;
  cancelScan();
  observer.disconnect();
  poll.stop();
  hideAnnotations();
  removalTimer = window.setTimeout(function () {
    removalTimer = null;
    removeAnnotations();
  }, 0);
}

// Single click: annotate the page again from scratch (turning it back on if it was off).
function renderAnnotations() {
  if (enabled) {
    observer.disconnect();
  }
  zdClearTimer(removalTimer);
  removalTimer = null;
  removeAnnotations();
  showAnnotations();
  enabled = true;
  shadowRoots.forgetDetached();
  observeAll();
  newNodes.add(doc.body);
  shadowRoots.all().forEach(function (root) {
    newNodes.add(root);
  });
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
  var root = host.attachShadow({ mode: 'closed' });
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
    '}',
  ].join('\n');
  var button = doc.createElement('button');
  button.type = 'button';
  button.textContent = '喃';
  function sync() {
    button.className = enabled ? '' : 'off';
    button.title = 'Zoopdog Nom: ' + (enabled ? 'on' : 'off') + ' \u2014 click: render again, double-click: turn off';
  }
  var clickTimer = null;
  button.addEventListener('click', function (event) {
    event.stopPropagation();
    if (clickTimer !== null) {
      return;
    }
    clickTimer = window.setTimeout(function () {
      clickTimer = null;
      renderAnnotations();
      sync();
    }, 250);
  });
  button.addEventListener('dblclick', function (event) {
    event.stopPropagation();
    zdClearTimer(clickTimer);
    clickTimer = null;
    disableAnnotations();
    sync();
  });
  sync();
  root.appendChild(style);
  root.appendChild(button);
  doc.documentElement.appendChild(host);
}

// ----- report: readings that are in the page but do not show ------------------------------------------------
// Seen on reddit.com in iPhone Safari (2026-12-20): the first line of a translated title had no Nôm while the
// next lines of the same sentence had theirs, and WebKit pages built like it here showed every reading. The menu
// command "Nom Ruby: report hidden readings" lists, for the readings that do not show, why (no box, a style
// that hides it, a box that clips it, an element painted over it) and the boxes around them, in a panel whose
// text can be copied and sent, so the cause can be read from the user's own phone. It changes nothing.

/** @param {Element} el */
function nomDescribe(el) {
  var name = el.tagName.toLowerCase();
  if (el.id) name += '#' + el.id;
  var classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
  if (classes.length) name += '.' + classes.join('.');
  return name;
}

/** @param {Element} el */
function nomBoxLine(el) {
  var s = window.getComputedStyle(el);
  var r = el.getBoundingClientRect();
  return (
    nomDescribe(el) +
    ' top=' +
    Math.round(r.top) +
    ' h=' +
    Math.round(r.height) +
    ' display=' +
    s.display +
    ' overflow=' +
    s.overflowX +
    '/' +
    s.overflowY +
    ' line-height=' +
    s.lineHeight +
    ' font-size=' +
    s.fontSize +
    ' position=' +
    s.position +
    (s.webkitLineClamp && s.webkitLineClamp !== 'none' ? ' line-clamp=' + s.webkitLineClamp : '') +
    (s.contain && s.contain !== 'none' ? ' contain=' + s.contain : '') +
    ' padding-top=' +
    s.paddingTop +
    (s.transform && s.transform !== 'none' ? ' transform' : '') +
    (s.zIndex !== 'auto' ? ' z=' + s.zIndex : '')
  );
}

// Why the reading of one ruby does not show, or null when it does.
/** @param {Element} ruby @param {Element} rt */
function nomHiddenReason(ruby, rt) {
  var r = rt.getBoundingClientRect();
  var style = window.getComputedStyle(rt);
  if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0)
    return 'hidden by its style';
  if (style.display !== 'ruby-text' && style.display !== 'block') return 'flattened (display ' + style.display + ')';
  if (!r.width || !r.height) return 'no box';
  for (var a = ruby.parentElement; a && a !== doc.documentElement; a = a.parentElement) {
    var s = window.getComputedStyle(a);
    if (s.overflowX === 'visible' && s.overflowY === 'visible' && (!s.contain || s.contain.indexOf('paint') === -1))
      continue;
    var box = a.getBoundingClientRect();
    if (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) return 'clipped by ' + nomDescribe(a);
  }
  var x = r.left + r.width / 2;
  var y = r.top + r.height / 2;
  if (y > 0 && y < window.innerHeight && x > 0 && x < window.innerWidth) {
    var hit = doc.elementFromPoint(x, y);
    if (hit && hit !== rt && !rt.contains(hit) && !hit.contains(rt)) return 'painted over by ' + nomDescribe(hit);
  }
  return null;
}

function nomHiddenReadingsReport() {
  var rubies = doc.querySelectorAll('ruby.zoopdog-nom-ruby');
  var lines = [
    'Zoopdog Nom Ruby report',
    String(location.href),
    navigator.userAgent,
    'rubies: ' +
      rubies.length +
      ', viewport ' +
      window.innerWidth +
      'x' +
      window.innerHeight +
      ', scrollY ' +
      Math.round(window.scrollY),
  ];
  var hidden = 0;
  var checked = 0;
  for (var i = 0; i < rubies.length && checked < 600; i++) {
    var ruby = rubies[i];
    var rt = ruby.querySelector('rt.zoopdog-nom-rt');
    if (!rt) continue;
    var rr = ruby.getBoundingClientRect();
    if (rr.bottom < -200 || rr.top > window.innerHeight + 200) continue; // only what is on or near the screen
    checked++;
    var reason = nomHiddenReason(ruby, rt);
    if (!reason) continue;
    hidden++;
    if (hidden > 6) continue;
    var r = rt.getBoundingClientRect();
    lines.push(
      '',
      '#' +
        hidden +
        ' "' +
        String(ruby.firstChild && ruby.firstChild.textContent).slice(0, 40) +
        '" -> "' +
        rt.textContent +
        '": ' +
        reason,
      '  rt top=' +
        Math.round(r.top) +
        ' h=' +
        Math.round(r.height) +
        ' ruby top=' +
        Math.round(rr.top) +
        ' h=' +
        Math.round(rr.height)
    );
    var depth = 0;
    for (var a = ruby.parentElement; a && a !== doc.body && depth < 8; a = a.parentElement, depth++)
      lines.push('  ' + nomBoxLine(a));
  }
  lines.push('', 'on screen: ' + checked + ', hidden: ' + hidden);
  nomShowReport(lines.join('\n'));
}

/** @param {string} text */
function nomShowReport(text) {
  var old = doc.getElementById('zoopdog-nom-report');
  if (old) old.remove();
  var panel = doc.createElement('div');
  panel.id = 'zoopdog-nom-report';
  panel.setAttribute(
    'style',
    'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;background:#fff;color:#222;' +
      'border:1px solid #8A3C66;border-radius:10px;padding:10px;font:13px/1.4 -apple-system,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)'
  );
  var title = doc.createElement('div');
  title.textContent = 'Nom Ruby report: copy it and send it';
  title.setAttribute('style', 'font-weight:600;margin-bottom:6px');
  var area = doc.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.setAttribute(
    'style',
    'display:block;box-sizing:border-box;width:100%;height:40vh;font:12px/1.35 ui-monospace,monospace;color:#222;background:#fafafa;border:1px solid #ccc;border-radius:6px'
  );
  var row = doc.createElement('div');
  row.setAttribute('style', 'display:flex;gap:8px;margin-top:8px;justify-content:flex-end');
  var copy = doc.createElement('button');
  copy.textContent = 'Copy';
  var close = doc.createElement('button');
  close.textContent = 'Close';
  [copy, close].forEach(function (button) {
    button.setAttribute(
      'style',
      'font:14px -apple-system,sans-serif;padding:6px 14px;border-radius:8px;border:1px solid #8A3C66;background:#fff;color:#8A3C66'
    );
  });
  copy.addEventListener('click', function () {
    area.focus();
    area.select();
    var done = function () {
      copy.textContent = 'Copied';
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(text).then(done, function () {
          if (doc.execCommand('copy')) done();
        });
      else if (doc.execCommand('copy')) done();
    } catch (error) {
      /* the text stays selected for a manual copy */
    }
  });
  close.addEventListener('click', function () {
    panel.remove();
  });
  row.appendChild(copy);
  row.appendChild(close);
  panel.appendChild(title);
  panel.appendChild(area);
  panel.appendChild(row);
  doc.body.appendChild(panel);
}

function nomRegisterReportMenu() {
  if (window.top !== window || typeof MODE_OPTIONS.registerMenuCommand !== 'function') return;
  try {
    MODE_OPTIONS.registerMenuCommand('Nom Ruby: report hidden readings', nomHiddenReadingsReport);
  } catch (error) {
    /* no menu */
  }
}
