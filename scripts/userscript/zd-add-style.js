// Adds a stylesheet to the page: through the userscript manager when it offers that, else as a
// <style> in <head>. A fragment both the popup and the nom-ruby builds inline into their IIFE
// (PUBLIC_RUNTIME_SOURCES in scripts/build-popupdict-userscript.js, the add-style placeholder in
// nom-ruby.runtime.js). A shadow root needs its own copy (nom-ruby's addStyleToRoot); cjk-ruby
// verifies its style differently and keeps its own.
/** @param {string} css */
function zdAddStyle(css) {
  if (typeof GM_addStyle === 'function') {
    GM_addStyle(css);
    return;
  }

  if (typeof GM !== 'undefined' && GM && typeof GM.addStyle === 'function') {
    GM.addStyle(css);
    return;
  }

  var head = document.getElementsByTagName('head')[0];
  if (!head) {
    return;
  }

  var style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = css;
  head.appendChild(style);
}
