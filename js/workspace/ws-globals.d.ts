// The Workspace's one page-wide namespace (docs/2026-12-19-free-layout-shell-plan.md), for the JSDoc
// type check (tsconfig.json). ws-layout.js, ws-widgets.js and ws-tiles.js are CommonJS modules under
// Node (their `module.exports` is guarded by `typeof module`) and add themselves to `zdWorkspace` in
// the browser; ws-board.js and ws-shell.js are plain scripts that read it.
declare var zdWorkspace: {
  layout: typeof import('./ws-layout');
  widgets: typeof import('./ws-widgets');
  tiles: typeof import('./ws-tiles');
  start?: (win: Window, options?: {loadScript?: (src: string) => Promise<void>, storage?: Storage | null}) => unknown;
  current?: unknown;
};
