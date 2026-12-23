// A fragment of nom-ruby.runtime.js, inlined by scripts/build-nom-userscript.js inside its one IIFE.
// Holds: the webfonts of the readings. Relies on nothing; ensureFontFace (nom-ruby.runtime.js) adds the sheet.
//
// 1. Nom Na Tong when it is installed on this machine. `local()` is no download, so a page's font-src cannot
//    refuse it (checked in Chromium with `font-src 'self'`). Safari never offers fonts the user installed. The
//    local build carries the font itself only when it is not installed here (nomFontSrcFor in the builder).
// 2. The rare characters (outside the BMP) from HanaMin, cut into pieces with their unicode-range by
//    github.com/VdustR/hanamin and served by jsDelivr, the way the book-translator reader has them: a page loads only the
//    pieces it draws, about 100 kB each, cached for a year. GitHub's own download of Nom Na Tong, used here before,
//    sends no Access-Control-Allow-Origin, so no browser ever accepted it (2026-12-24).
// 3. The device's fonts, which have the ordinary characters.
var NOM_FONT_FAMILY = "'Zoopdog Nom Na Tong', 'Zoopdog Nom Rare', sans-serif";
var NOM_RARE_FONT_BASE = 'https://cdn.jsdelivr.net/gh/VdustR/hanamin@0.0.5/HanaMin';
// file name after "HanaMin" | unicode-range (without U+)
var NOM_RARE_FONT_PIECES = [
  'B.CJK-Unified-Ideographs-Extension-B-01|20000-203ff',
  'B.CJK-Unified-Ideographs-Extension-B-02|20400-207ff',
  'B.CJK-Unified-Ideographs-Extension-B-03|20800-20bff',
  'B.CJK-Unified-Ideographs-Extension-B-04|20c00-20fff',
  'B.CJK-Unified-Ideographs-Extension-B-05|21000-213ff',
  'B.CJK-Unified-Ideographs-Extension-B-06|21400-217ff',
  'B.CJK-Unified-Ideographs-Extension-B-07|21800-21bff',
  'B.CJK-Unified-Ideographs-Extension-B-08|21c00-21fff',
  'B.CJK-Unified-Ideographs-Extension-B-09|22000-223ff',
  'B.CJK-Unified-Ideographs-Extension-B-10|22400-227ff',
  'B.CJK-Unified-Ideographs-Extension-B-11|22800-22bff',
  'B.CJK-Unified-Ideographs-Extension-B-12|22c00-22fff',
  'B.CJK-Unified-Ideographs-Extension-B-13|23000-233ff',
  'B.CJK-Unified-Ideographs-Extension-B-14|23400-237ff',
  'B.CJK-Unified-Ideographs-Extension-B-15|23800-23bff',
  'B.CJK-Unified-Ideographs-Extension-B-16|23c00-23fff',
  'B.CJK-Unified-Ideographs-Extension-B-17|24000-243ff',
  'B.CJK-Unified-Ideographs-Extension-B-18|24400-247ff',
  'B.CJK-Unified-Ideographs-Extension-B-19|24800-24bff',
  'B.CJK-Unified-Ideographs-Extension-B-20|24c00-24fff',
  'B.CJK-Unified-Ideographs-Extension-B-21|25000-253ff',
  'B.CJK-Unified-Ideographs-Extension-B-22|25400-257ff',
  'B.CJK-Unified-Ideographs-Extension-B-23|25800-25bff',
  'B.CJK-Unified-Ideographs-Extension-B-24|25c00-25fff',
  'B.CJK-Unified-Ideographs-Extension-B-25|26000-263ff',
  'B.CJK-Unified-Ideographs-Extension-B-26|26400-267ff',
  'B.CJK-Unified-Ideographs-Extension-B-27|26800-26bff',
  'B.CJK-Unified-Ideographs-Extension-B-28|26c00-26fff',
  'B.CJK-Unified-Ideographs-Extension-B-29|27000-273ff',
  'B.CJK-Unified-Ideographs-Extension-B-30|27400-277ff',
  'B.CJK-Unified-Ideographs-Extension-B-31|27800-27bff',
  'B.CJK-Unified-Ideographs-Extension-B-32|27c00-27fff',
  'B.CJK-Unified-Ideographs-Extension-B-33|28000-283ff',
  'B.CJK-Unified-Ideographs-Extension-B-34|28400-287ff',
  'B.CJK-Unified-Ideographs-Extension-B-35|28800-28bff',
  'B.CJK-Unified-Ideographs-Extension-B-36|28c00-28fff',
  'B.CJK-Unified-Ideographs-Extension-B-37|29000-293ff',
  'B.CJK-Unified-Ideographs-Extension-B-38|29400-297ff',
  'B.CJK-Unified-Ideographs-Extension-B-39|29800-29bff',
  'B.CJK-Unified-Ideographs-Extension-B-40|29c00-29fff',
  'B.CJK-Unified-Ideographs-Extension-B-41|2a000-2a3ff',
  'B.CJK-Unified-Ideographs-Extension-B-42|2a400-2a6d6',
  'B.CJK-Unified-Ideographs-Extension-C-1|2a700-2aaff',
  'B.CJK-Unified-Ideographs-Extension-C-2|2ab00-2aeff',
  'B.CJK-Unified-Ideographs-Extension-C-3|2af00-2b2ff',
  'B.CJK-Unified-Ideographs-Extension-C-4|2b300-2b6ff',
  'B.CJK-Unified-Ideographs-Extension-C-5|2b700-2b734',
  'B.CJK-Unified-Ideographs-Extension-D|2b740-2b81d',
  'B.CJK-Unified-Ideographs-Extension-E-1|2b820-2bc1f',
  'B.CJK-Unified-Ideographs-Extension-E-2|2bc20-2c01f',
  'B.CJK-Unified-Ideographs-Extension-E-3|2c020-2c41f',
  'B.CJK-Unified-Ideographs-Extension-E-4|2c420-2c81f',
  'B.CJK-Unified-Ideographs-Extension-E-5|2c820-2cc1f',
  'B.CJK-Unified-Ideographs-Extension-E-6|2cc20-2cea1',
  'B.CJK-Unified-Ideographs-Extension-F-1|2ceb0-2d2af',
  'B.CJK-Unified-Ideographs-Extension-F-2|2d2b0-2d6af',
  'B.CJK-Unified-Ideographs-Extension-F-3|2d6b0-2daaf',
  'B.CJK-Unified-Ideographs-Extension-F-4|2dab0-2deaf',
  'B.CJK-Unified-Ideographs-Extension-F-5|2deb0-2e2af',
  'B.CJK-Unified-Ideographs-Extension-F-6|2e2b0-2e6af',
  'B.CJK-Unified-Ideographs-Extension-F-7|2e6b0-2eaaf',
  'B.CJK-Unified-Ideographs-Extension-F-8|2eab0-2ebe0',
  'A.CJK-Compatibility-Ideographs-Supplement|2f800-2fa1d',
];

// Put in by the builder as one quoted string (nomFontSrcFor): the font's names on this device, and in the local
// build without the font installed the font itself.
var NOM_FONT_SRC = '__ZOOPDOG_NOM_FONT_SRC__';

// One sheet for the document, never one per shadow root: a document-level @font-face already applies
// inside shadow trees.
function fontFaceCss() {
  var faces = [
    '@font-face {',
    "  font-family: 'Zoopdog Nom Na Tong';",
    '  src: ' + NOM_FONT_SRC + ';',
    '  font-display: swap;',
    '}',
  ];
  NOM_RARE_FONT_PIECES.forEach(function (piece) {
    var parts = piece.split('|');
    faces.push(
      "@font-face { font-family: 'Zoopdog Nom Rare'; font-display: swap; src: url('" +
        NOM_RARE_FONT_BASE +
        parts[0] +
        ".woff2') format('woff2'); unicode-range: U+" +
        parts[1].split(',').join(', U+') +
        '; }'
    );
  });
  return faces.join('\n');
}
