'use strict';

// Shared dictionary-entry identity: the single place that turns validated `{vn, en}` source
// rows into grouped logical entries keyed by a normalized identity. Both
// `scripts/build-extension-vnedict-json.js` and `scripts/build-popupdict-userscript.js` import
// this module so a normalized headword collision (e.g. `Ba Lê` / `ba lê`) is resolved exactly
// once, the same way, for every consumer.
//
// Grouped entry shape (see openspec/changes/normalize-dictionary-entry-identity/design.md):
//   {
//     key: string,          // normalized lookup identity (NFC, vi-VN lowercase, collapsed ws)
//     headwords: string[],  // ordered, deduped display variants, first source occurrence wins
//     en: [{def, pos, headword?}]  // ordered, deduped senses; `headword` is present only when
//                                  // it differs from `headwords[0]` (the primary display
//                                  // form), so a single-headword group carries no redundant
//                                  // association at all. Case/plural variants of the same sense
//                                  // (e.g. "rumor" and "Rumors") are folded into the longer one.
//   }
const GROUPED_SCHEMA_VERSION = 1;

/** @typedef {{def: string, pos: string, headword?: string}} GroupedSense */
/** @typedef {{key: string, headwords: string[], en: GroupedSense[]}} GroupedEntry */
/**
 * One sense of a source row (`vnedict2.json`, hand-maintained entries): English gloss and part of speech.
 * @typedef {{def: string, pos: string}} SourceSense
 */
/**
 * A validated source row: Vietnamese headword and its senses.
 * @typedef {{vn: string, en: SourceSense[]}} SourceEntry
 */
/**
 * A sense while it is being grouped; `headword` is always set here and trimmed off later when it equals the primary.
 * @typedef {{def: string, pos: string, headword: string}} KeptSense
 */
/**
 * The per-key accumulator `groupEntries` builds before it emits `{key, headwords, en}`.
 * @typedef {{key: string, headwordOrder: string[], headwordSeen: Set<string>, senseOrder: KeptSense[], senseSeen: Set<string>}} SenseGroupState
 */
/**
 * `buildCollisionReport`'s result: counts per colliding key, no definitions.
 * @typedef {{key: string, headwordCount: number, senseCount: number}} Collision
 */
/** @typedef {{schemaVersion: number, totalKeys: number, collisionCount: number, collisions: Collision[]}} CollisionReport */

const { cleanText, normalizeTerm } = require('./text');
const { definitionKey } = require('./sources');
const {
  isAsciiText,
  synonymTokens,
  isRedundantVariant,
  coversDefinition,
  coversDelimitedSense,
  posCompatible,
  isTokenCoveredByBundle,
  isEdgeWordOf,
  normalizeForEdge,
} = require('./sense-redundancy');

/**
 * Rejects anything that is not an array of `{vn: string, en: {def: string, pos: string}[]}` rows.
 * @param {unknown} entries
 * @returns {asserts entries is SourceEntry[]}
 */
function assertSourceEntries(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError('Dictionary source rows must be an array');
  }
  entries.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new TypeError(`Dictionary source row ${index} must be an object`);
    }
    if (typeof entry.vn !== 'string') {
      throw new TypeError(`Dictionary source row ${index} must have a string "vn" headword`);
    }
    if (!Array.isArray(entry.en)) {
      throw new TypeError(`Dictionary source row ${index} must have an "en" array`);
    }
    entry.en.forEach((/** @type {any} */ definition, /** @type {number} */ definitionIndex) => {
      if (
        !definition ||
        typeof definition !== 'object' ||
        typeof definition.def !== 'string' ||
        typeof definition.pos !== 'string'
      ) {
        throw new TypeError(`Dictionary source row ${index} definition ${definitionIndex} must have string def/pos`);
      }
    });
  });
}

// Across the candidate and every matched existing sense, keep whichever text carries
// more bundled synonyms (see `synonymTokens`) -- e.g. "other, different person, people"
// (3) beats "others" (1) even though it isn't the longer string by some other measure,
// so a single matching token never lets a shorter bundle evict a richer one. Ties (most
// commonly two single-token defs, e.g. "rumor"/"Rumors") fall back to raw text length.
// Whichever pos tag is non-empty wins, since an empty tag carries no information to keep.
/**
 * @param {KeptSense[]} senses @param {number[]} matchIndices @param {string} def @param {string} pos
 * @returns {{def: string, pos: string}}
 */
function pickRicherSense(senses, matchIndices, def, pos) {
  let winnerDef = def;
  let winnerPos = pos;
  for (const index of matchIndices) {
    const existing = senses[index];
    const delimited = coversDelimitedSense(winnerDef, existing.def) || coversDelimitedSense(existing.def, winnerDef);
    const richnessWinner = synonymTokens(winnerDef, delimited).length;
    const richnessExisting = synonymTokens(existing.def, delimited).length;
    const winnerWins =
      richnessWinner !== richnessExisting ? richnessWinner > richnessExisting : winnerDef.length > existing.def.length;
    if (!winnerWins) {
      winnerDef = existing.def;
    }
    if (winnerPos === '' && existing.pos !== '') {
      winnerPos = existing.pos;
    }
  }
  return { def: winnerDef, pos: winnerPos };
}

// Adds one cleaned source sense to its group: skipped when already seen, folded into the
// kept sense(s) it is a plural/case variant of, or appended.
/** @param {SenseGroupState} group @param {string} headword @param {string} def @param {string} pos */
function addSense(group, headword, def, pos) {
  const senseKey = `${headword}\0${definitionKey(def, pos)}`;
  if (group.senseSeen.has(senseKey)) {
    return;
  }
  group.senseSeen.add(senseKey);

  // Fold plural/case variants of every already-kept, pos-compatible sense this candidate is
  // redundant with -- not just the first one found. A candidate can independently match two
  // separate existing senses (e.g. "to furnish, supply, provide" matches both the earlier,
  // unrelated-looking "supply (in a market)" via "supply" and the earlier, exact "provide"
  // sense via "provide"); folding only into the first match would silently leave the second
  // one behind as an orphaned duplicate.
  /** @type {number[]} */
  const matchIndices = [];
  group.senseOrder.forEach((sense, index) => {
    if (sense.headword === headword && posCompatible(sense.pos, pos) && isRedundantVariant(sense.def, def)) {
      matchIndices.push(index);
    }
  });
  if (!matchIndices.length) {
    group.senseOrder.push({ def, pos, headword });
    return;
  }
  const { def: winnerDef, pos: winnerPos } = pickRicherSense(group.senseOrder, matchIndices, def, pos);
  if (!coversDefinition(winnerDef, def)) {
    group.senseOrder.push({ def, pos, headword });
    return;
  }

  // The winner is only guaranteed redundant with whichever sense(s) it came from -- two
  // existing senses can each independently match the CANDIDATE (e.g. "không phải"'s "not"
  // matches both "there is not, there are not" and, separately, "not correct") without
  // being redundant with EACH OTHER. Collapsing every matched index into one slot
  // regardless would silently merge two genuinely distinct senses just because a bridging
  // candidate happened to touch both. Only an index the final winner still covers is safe
  // to remove; the rest are left exactly as they were, and only the candidate is dropped.
  const removableIndices = matchIndices.filter((index) => {
    const existing = group.senseOrder[index];
    // An untagged candidate can independently match two tagged senses. It cannot
    // bridge and erase distinct parts of speech when only one tag fits the winner.
    return posCompatible(winnerPos, existing.pos) && coversDefinition(winnerDef, existing.def);
  });
  if (!removableIndices.length) {
    group.senseOrder.push({ def, pos, headword });
    return;
  }
  const firstIndex = removableIndices[0];
  const keptHeadword = group.senseOrder[firstIndex].headword;
  group.senseOrder[firstIndex] = { def: winnerDef, pos: winnerPos, headword: keptHeadword };
  // Remove every OTHER removable sense (descending order so earlier indices stay valid).
  for (let i = removableIndices.length - 1; i >= 1; i--) {
    group.senseOrder.splice(removableIndices[i], 1);
  }
}

// Pure grouping transform. Never mutates its input, never touches the filesystem.
/** @param {SourceEntry[]} sourceEntries @returns {GroupedEntry[]} */
function groupEntries(sourceEntries) {
  assertSourceEntries(sourceEntries);

  /** @type {string[]} */
  const order = [];
  /** @type {Map<string, SenseGroupState>} */
  const byKey = new Map();

  for (const entry of sourceEntries) {
    const key = normalizeTerm(entry.vn);
    if (!key) {
      continue;
    }
    const headword = cleanText(entry.vn);

    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        headwordOrder: [],
        headwordSeen: new Set(),
        senseOrder: [],
        senseSeen: new Set(),
      };
      byKey.set(key, group);
      order.push(key);
    }

    if (!group.headwordSeen.has(headword)) {
      group.headwordSeen.add(headword);
      group.headwordOrder.push(headword);
    }

    for (const definition of entry.en) {
      addSense(group, headword, cleanText(definition.def), cleanText(definition.pos));
    }
  }

  const groups = order.map((key) => {
    const group = /** @type {SenseGroupState} */ (byKey.get(key));
    const headwords = group.headwordOrder;
    const primary = headwords[0];
    const en = group.senseOrder.map((sense) => {
      if (headwords.length > 1 && sense.headword !== primary) {
        return { def: sense.def, pos: sense.pos, headword: sense.headword };
      }
      return { def: sense.def, pos: sense.pos };
    });
    return { key, headwords, en };
  });

  verifyLossless(sourceEntries, groups);

  return groups;
}

// Defence in depth: every distinct (def, pos) pair reachable from the source rows for a given
// normalized key must still be reachable from that key's grouped senses, either by identity or
// because a kept sense is a case/plural variant that subsumes it (see `isRedundantVariant`) --
// that intentional folding is what keeps generated userscripts smaller.
/** @param {SourceEntry[]} sourceEntries @param {GroupedEntry[]} groups */
function verifyLossless(sourceEntries, groups) {
  /** @type {Map<string, KeptSense[]>} */
  const expected = new Map();
  for (const entry of sourceEntries) {
    const key = normalizeTerm(entry.vn);
    if (!key) continue;
    const list = expected.get(key) || [];
    for (const definition of entry.en) {
      list.push({ def: cleanText(definition.def), pos: cleanText(definition.pos), headword: cleanText(entry.vn) });
    }
    expected.set(key, list);
  }

  const actualByKey = new Map(groups.map((group) => [group.key, group]));

  for (const [key, expectedList] of expected) {
    const group = actualByKey.get(key);
    const actualList = group ? group.en : [];
    for (const { def, pos, headword } of expectedList) {
      const senseKey = definitionKey(def, pos);
      const suitable = actualList.filter(
        (sense) =>
          (sense.headword || /** @type {GroupedEntry} */ (group).headwords[0]) === headword &&
          (!pos || sense.pos === pos)
      );
      const reachable =
        suitable.some(
          (sense) => definitionKey(sense.def, sense.pos) === senseKey || coversDelimitedSense(sense.def, def)
        ) ||
        (isAsciiText(def) &&
          synonymTokens(def).every((token) =>
            suitable.some((sense) => {
              if (!isAsciiText(sense.def)) return false;
              const host = synonymTokens(sense.def);
              return (
                isTokenCoveredByBundle(token, host) || isEdgeWordOf(normalizeForEdge(token), host.map(normalizeForEdge))
              );
            })
          ));
      if (!reachable) {
        throw new Error(`Lossy grouping detected for key "${key}": missing sense ${senseKey}`);
      }
    }
    if (expectedList.some(({ headword }) => !group || !group.headwords.includes(headword))) {
      throw new Error(`Lossy grouping detected for key "${key}": missing headword`);
    }
  }
}

/** @param {any} entry An unvalidated row. @param {number} index @returns {GroupedEntry} */
function validateGroupedEntry(entry, index) {
  const valid =
    entry &&
    typeof entry === 'object' &&
    !Array.isArray(entry) &&
    typeof entry.key === 'string' &&
    entry.key.length > 0 &&
    Array.isArray(entry.headwords) &&
    entry.headwords.length > 0 &&
    entry.headwords.every((/** @type {unknown} */ headword) => typeof headword === 'string' && headword.length > 0) &&
    Array.isArray(entry.en) &&
    entry.en.every(
      (/** @type {any} */ sense) =>
        sense &&
        typeof sense === 'object' &&
        typeof sense.def === 'string' &&
        typeof sense.pos === 'string' &&
        (sense.headword === undefined || typeof sense.headword === 'string') &&
        Object.keys(sense).every((prop) => prop === 'def' || prop === 'pos' || prop === 'headword')
    );
  if (!valid) {
    throw new TypeError(`Grouped dictionary entry ${index} does not match the grouped schema`);
  }
  return entry;
}

/** @param {unknown} entries @returns {GroupedEntry[]} */
function validateGroupedEntries(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError('Grouped dictionary rows must be an array');
  }
  entries.forEach(validateGroupedEntry);
  return entries;
}

// Compact, deterministic collision diagnostics: counts only, no definitions dumped. Order is
// by normalized key so output (and therefore the report's bytes) is stable across reruns.
/** @param {GroupedEntry[]} groups @returns {CollisionReport} */
function buildCollisionReport(groups) {
  const collisions = groups
    .filter((group) => group.headwords.length > 1)
    .map((group) => ({
      key: group.key,
      headwordCount: group.headwords.length,
      senseCount: group.en.length,
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  return {
    schemaVersion: GROUPED_SCHEMA_VERSION,
    totalKeys: groups.length,
    collisionCount: collisions.length,
    collisions,
  };
}

// One `key=headwordCount/senseCount` line per collision, sorted -- never the definitions
// themselves, so this is safe to print by default.
/** @param {CollisionReport} report @returns {string[]} */
function formatCollisionDiagnostics(report) {
  return report.collisions.map((collision) => `${collision.key}=${collision.headwordCount}/${collision.senseCount}`);
}

module.exports = {
  groupEntries,
  verifyLossless,
  validateGroupedEntries,
  buildCollisionReport,
  formatCollisionDiagnostics,
};
