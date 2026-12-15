// Names every userscript reads from its environment but the DOM lib does not type, for the JSDoc
// type check (tsconfig.json): the userscript manager's @grant functions and Trusted Types.

interface GmRequestDetails {
  method: string;
  url: string;
  data?: string;
  headers?: Record<string, string>;
  timeout?: number;
  onload?: (response: {status: number, responseText: string}) => void;
  onerror?: () => void;
  ontimeout?: () => void;
}
declare function GM_xmlhttpRequest(details: GmRequestDetails): void;
declare var GM: {xmlHttpRequest?: (details: GmRequestDetails) => void, addStyle?: (css: string) => unknown} | undefined;
declare function GM_addValueChangeListener(key: string, callback: () => void): unknown;
declare function GM_addStyle(css: string): unknown;
declare function GM_getValue(key: string, fallback: string | null): unknown;
declare function GM_setValue(key: string, value: string): void;
declare var GM_info: {script: {name: string}};

/** Trusted Types, as far as the userscripts use it: a policy has exactly the methods its rules define. */
interface ZooTrustedTypeRules {
  createHTML?: (value: string) => string;
  createScript?: (value: string) => string;
  createScriptURL?: (value: string) => string;
}
interface Window {
  trustedTypes?: {createPolicy<R extends ZooTrustedTypeRules>(name: string, rules: R): R};
}
