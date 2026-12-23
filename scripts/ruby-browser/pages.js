// The pages of the ruby checks: each script as its builder makes it, with a small dictionary, on an ordinary page and on
// one with Reddit's address and Reddit's rule that flattens <ruby>.
const fs = require('fs');
const path = require('path');

const NOM_MAP = { 'tình cảm': '情感', của: '𧵑', bạn: '伴' };
const KINDS = {
  nom: { ruby: 'ruby.zoopdog-nom-ruby', reading: 'rt.zoopdog-nom-rt', text: 'xin tình cảm của bạn', more: ' và bạn' },
  cjk: { ruby: 'ruby.zd-cjk-ruby', reading: 'rt', text: '他说漢字，很好', more: '，天气' },
};

// Stand-ins for what a userscript manager gives a script; nothing here reaches the network.
const SHIM = `
Object.defineProperty(document, 'hidden', { get: () => false });
window.GM_addStyle = (css) => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
window.GM_xmlhttpRequest = (o) => setTimeout(() => o.onerror && o.onerror({}), 5);
window.ToJyutping = { getJyutpingList: (t) => Array.from(t).map((c) => [c, 'zik6']) };`;

/** @param {'nom' | 'cjk'} kind @param {string} [root] the checkout whose scripts are used */
function scriptSource(kind, root = path.join(__dirname, '../..')) {
  const builder = require(path.join(root, `scripts/build-${kind === 'nom' ? 'nom' : 'cjk-ruby'}-userscript.js`));
  const built =
    kind === 'nom'
      ? builder.buildUserscript(NOM_MAP, {}, builder.VARIANTS[0])
      : builder.buildUserscript(builder.VARIANTS[0]);
  return built.split('// ==/UserScript==')[1];
}

/** @param {{layout: boolean, root?: string}} options `layout`: the engine computes positions (jsdom does not) */
function rubyPages({ layout, root }) {
  const cases = fs.readFileSync(path.join(__dirname, 'cases.js'), 'utf8');
  const inline = (/** @type {unknown} */ value) => JSON.stringify(value).replace(/</g, '\\u003c');
  const flatten = '<style>.flat * { all: revert; display: inline !important; }</style>';
  return ['nom', 'cjk'].flatMap((kind) =>
    [['page', 'https://example.test/', ''], ...(layout ? [['reddit', 'https://www.reddit.com/', flatten]] : [])].map(
      ([name, url, css]) => ({
        name: `${kind}-${name}`,
        url,
        html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>ruby</title>${css}</head><body><script>
${SHIM}
${cases}
zdRubyCases(${inline(scriptSource(/** @type {'nom' | 'cjk'} */ (kind), root))}, ${inline({ ...KINDS[/** @type {'nom' | 'cjk'} */ (kind)], layout })})
  .then((r) => { window.__result = JSON.stringify(r); }, (e) => { window.__result = JSON.stringify({ 'the cases ran': { ok: false, seen: String(e && e.stack) } }); });
</script></body></html>`,
      })
    )
  );
}

module.exports = { rubyPages };
