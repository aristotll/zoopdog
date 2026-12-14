// A fragment of the popup build (public and -local), concatenated by scripts/build-popupdict-userscript.js
// (PUBLIC_RUNTIME_SOURCES) inside the one IIFE of popupdict.runtime.js, so it shares that scope.
// Holds zooReportOnce, for the catches that must not let an error out (a third-party page, a storage
// quota) but should not hide it either.

/** @type {Record<string, number>} */
var zooReportedErrors = Object.create(null);

// The first error of each tag goes to the console with a `[Zoopdog]` prefix; later ones of the same tag
// are only counted, so a repaint loop that keeps failing does not flood the page's console.
/** @param {string} tag @param {unknown} error @returns {number} how many times this tag has failed so far */
function zooReportOnce(tag, error) {
  var count = (zooReportedErrors[tag] || 0) + 1;
  zooReportedErrors[tag] = count;
  if (count === 1 && typeof console !== 'undefined') console.error('[Zoopdog] ' + tag + ':', error);
  return count;
}
