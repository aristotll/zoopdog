'use strict';

// ESLint here only catches real bugs (undeclared names, duplicate declarations, dead code,
// accidental assignments); there are no formatting or style rules. The userscript runtimes under
// scripts/userscript/ are fragments of one IIFE, so they are not linted file by file:
// scripts/lint-userscripts.js lints each built userscript as the whole program it is.
const globals = require('globals');
const { bugRules } = require('./scripts/lib/lint-config');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'zoopdog-*.user.js',
      'js/lib/**',
      'zd-extension/js/lib/**',
      'scripts/userscript/**',
      'zd-extension/db_src/**',
      'openspec/**',
    ],
  },
  {
    files: ['scripts/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', ecmaVersion: 2024, globals: globals.node },
    rules: bugRules,
  },
  // browser-smoke.js, browser-perf.js and stay-webkit.js pass functions to page.evaluate/waitForFunction that run in the page.
  {
    files: [
      'scripts/browser-smoke.js',
      'scripts/browser-perf.js',
      'scripts/browser-look.js',
      'scripts/browser-views.js',
      'scripts/stay-webkit.js',
      'scripts/ruby-browser/cases.js',
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // The standalone browser files are classic <script>s that share one global scope: what one
  // declares at top level another uses. Each file therefore lists the names it takes from others
  // (and from third-party libraries) below, instead of no-undef being switched off. `module` is
  // only touched behind a `typeof module` guard, for the files tests also load under Node.
  {
    files: ['js/*.js', 'js/workspace/*.js', 'zd-extension/js/*.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 2024, globals: { ...globals.browser, module: 'readonly' } },
    // Top-level declarations of a classic script are its public API, so only locals are checked.
    rules: { ...bugRules, 'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }] },
  },
  ...Object.entries({
    'js/popupdict.js': [
      'zdSiteLook',
      'zdSiteSize',
      'zdLooks',
      'Dexie',
      'Pace',
      'Highlighter',
      'ResultFrame',
      'zdBrowserRuntime',
      'zdDictionaryRuntime',
      // zd-words.js
      'mouseInRects',
      'generateCandidates',
      'getWordAndContext',
      'zdDashFallback',
      'zdMostWords',
    ],
    'js/look-site.js': ['zdLooks'],
    'js/pronunciation-view.js': [
      'drawTonesAndGradients',
      'pronunciationGuide',
      'dialects',
      'wordUnitsRegex',
      'pageElement',
      'pageInput',
    ],
    'js/zd-pron.js': [
      'drawTonesAndGradients',
      'pronunciationGuide',
      'dialects',
      'getMultiWordHomophones',
      'formatHomophonesLike',
      'zdBrowserRuntime',
    ],
    // The Workspace's scripts share its namespace and call the pronunciation engines once loaded.
    'js/workspace/ws-widgets.js': [
      'pronunciationGuide',
      'getMultiWordHomophones',
      'formatHomophonesLike',
      'drawTonesAndGradients',
      'zdWorkspace',
    ],
    'js/workspace/ws-dictionary.js': [
      'zdPopupProtocol',
      'zdDictionaryRuntime',
      'zdBrowserRuntime',
      'Highlighter',
      'ResultFrame',
      // zd-words.js
      'getWordAndContext',
      'zdDashFallback',
      'generateCandidates',
      'zdMostWords',
      'mouseInRects',
    ],
    'js/workspace/ws-tiles.js': ['zdWorkspace'],
    // Under Node it requires ws-layout.js (behind the `typeof module` guard).
    'js/workspace/ws-edit.js': ['zdWorkspace', 'require'],
    'js/workspace/ws-dict-tile.js': ['zdWorkspace'],
    // The `pron` group's names (zd-pron-data.js, zd-pron-drawtones.js), loaded before it.
    'js/workspace/ws-tones.js': ['zdWorkspace', 'tones', 'drawTone', 'zdToneStyle'],
    'js/workspace/ws-board.js': ['zdWorkspace', 'zdWsRefreshBar', 'zdWsKeyLookup', 'zdWsSetPopover'],
    'js/workspace/ws-names.js': [
      'zdWorkspace',
      // ws-board.js, ws-shell.js
      'zdWsAnnounce',
      'zdWsSave',
      'zdWsRebuild',
      'zdWsSetPopover',
      'zdWsRefreshBar',
    ],
    'js/workspace/ws-drag.js': [
      'zdWorkspace',
      // ws-board.js
      'zdWsLayoutNow',
      'zdWsCommit',
      'zdWsAnnounce',
      'zdWsTileNameById',
      'zdWsMotionOk',
      'ZD_WS_GLIDE_MS',
    ],
    'js/workspace/ws-lookup.js': [
      'zdWorkspace',
      // ws-board.js
      'zdWsLayoutNow',
      'zdWsCommit',
      'zdWsAnnounce',
    ],
    'js/workspace/ws-palette.js': [
      'zdWorkspace',
      // ws-board.js, ws-shell.js, ws-lookup.js
      'zdWsLayoutNow',
      'zdWsCommit',
      'zdWsAnnounce',
      'zdWsFocusTile',
      'zdWsTwoTexts',
      'zdWsAdd',
      'zdWsSwitchPreset',
      'zdWsToggleArrange',
      'zdWsResetPreset',
      'zdWsExport',
      'zdWsSetPopover',
      'zdWsKeyLookup',
      'zdWsHasDictionary',
    ],
    'js/workspace/ws-skin.js': ['zdWorkspace', 'zdWsAnnounce'], // ws-board.js
    'js/workspace/ws-shell.js': [
      'zdWorkspace',
      'zdBrowserRuntime',
      // ws-board.js
      'ZD_WS_ELEMENT_IDS',
      'zdWsStorage',
      'zdWsLayoutNow',
      'zdWsAnnounce',
      'zdWsNotice',
      'zdWsSave',
      'zdWsLoadGroup',
      'zdWsRefreshAll',
      'zdWsRender',
      'zdWsRebuild',
      'zdWsCommit',
      'zdWsTileNameById',
      'zdWsFocusTile',
      'zdWsShownPane',
      'zdWsInitBoardPresentations',
      'zdWsRequestDraw',
      // ws-skin.js
      'zdWsInitTileStyle',
      // ws-names.js, ws-drag.js, ws-palette.js
      'zdWsRefreshLayoutMenu',
      'zdWsOpenNameForm',
      'zdWsDeleteCurrent',
      'zdWsCloseNameForm',
      'zdWsWireNames',
      'zdWsWireDrag',
      'zdWsWirePalette',
    ],
    'zd-extension/js/frame.js': [
      'Handlebars',
      'zdLooks',
      'zdPopupProtocol',
      'zdGroupFrameSenses',
      'pronunciationGuide',
      'drawTonesAndGradients',
      'zdLook',
    ],
    'zd-extension/js/highlighter.js': ['zdWordSpans'], // zd-words.js
    'zd-extension/js/showframe.js': ['zdPopupProtocol'],
    'zd-extension/js/zd-pron-core.js': [
      'dialects',
      'vowelTable',
      'toneTable',
      'toneCodes',
      'tones',
      'rimesToIPA',
      'initialsToIPA',
      'numbers',
      'TENS_WORD',
      'zoopdogSymbols',
      'wordUnitsRegex',
      'allPossibleRealWords',
    ],
    'zd-extension/js/zd-pron-drawtones.js': ['chroma'],
    'zd-extension/js/zd-pron-functions.js': ['ZDPronCore', 'zdFormatHomophonesLike', 'wordUnitsRegex'],
    'zd-extension/js/zd-pronguide.js': ['pronunciationGuide', 'drawTonesAndGradients', 'zdBrowserRuntime'],
  }).map(([file, names]) => ({
    files: [file],
    languageOptions: { globals: Object.fromEntries(names.map((name) => [name, 'readonly'])) },
  })),
];
