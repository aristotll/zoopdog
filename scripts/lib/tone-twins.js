'use strict';

// The last step of every dictionary build: "hoà bình" and "hòa bình" are one word written two ways, but every source has it under one
// of them, so the lookup keys differ in what they know (docs/dictionary-data.md, "Two places for the tone mark"). Here each spelling
// gets what its twin has and it lacks, and a spelling no source wrote is added.
//
// What a spelling already has keeps its order. Behind it comes what only the twin has, with one exception: what the owner wrote for the
// word leads under both spellings, the spelling's own choice first when the owner wrote both.

const { normalizeTerm, splitCandidateText, stableUnique, toneOnFirst, toneSpellings } = require('./text');
const { isNomDefinition } = require('./cjk');
const { cjkTokens } = require('./nom-merge');
const { coversDefinition, posCompatible } = require('./sense-redundancy');
const {
  CANDIDATE_SEPARATOR,
  buildNomOrderIndex,
  hoistPreferredRows,
  orderPreferredFirst,
} = require('../user-nom-order');

/** @typedef {import('./dictionary-identity').GroupedEntry} GroupedEntry */
/** @typedef {import('./dictionary-identity').GroupedSense} GroupedSense */
/** normalized term -> what the owner wants first for it, best first (Nom forms and meanings). @typedef {Map<string, string[]>} OwnerLeads */

/**
 * The owner's three lists as one. Display order outranks an entry, as in the builders; a `caseSensitive` order row speaks for
 * one exact spelling of a name and leads nothing here.
 * @param {import('../user-nom-order').NomOrderEntry[]} orderRows @param {{key: string, nom: string[]}[]} nomEntries
 * @param {import('./user-vi-words').ViWord[]} viWords @returns {OwnerLeads}
 */
function ownerLeads(orderRows, nomEntries, viWords = []) {
  /** @type {OwnerLeads} */
  const leads = new Map();
  const speakFor = (/** @type {string} */ key, /** @type {string[]} */ texts) =>
    leads.set(key, stableUnique([...(leads.get(key) || []), ...texts]));
  // One row speaks for a term, the last (buildNomOrderIndex).
  buildNomOrderIndex(orderRows).forEach((nom, key) => speakFor(key, nom));
  for (const { key, nom } of nomEntries) speakFor(key, nom);
  for (const { vi, meanings } of viWords) speakFor(normalizeTerm(vi), meanings);
  return leads;
}

/**
 * Every word with two tone placements, as the list of its spellings: those `keys` has, then the ones it lacks.
 * @param {Iterable<string>} keys @returns {string[][]}
 */
function twinFamilies(keys) {
  /** @type {Map<string, string[]>} */
  const families = new Map();
  for (const key of keys) {
    const spellings = toneSpellings(key);
    if (spellings.length < 2) continue;
    const id = toneOnFirst(key);
    // The spellings a source wrote stand first, so a mixed one ("hoá hòa") is a member as well.
    const family = families.get(id);
    if (family) family.push(key);
    else families.set(id, [key]);
  }
  return Array.from(families.values(), (family) => stableUnique([...family, ...toneSpellings(family[0])]));
}

/** The leads of `key`, then those of its twins. @param {string} key @param {string[]} family @param {OwnerLeads} leads */
function familyLeads(key, family, leads) {
  return stableUnique([key, ...family].flatMap((spelling) => leads.get(spelling) || []));
}

/**
 * `text` (a display form: "Hòa Bình") with its tone marks where `key` ("hoà bình") has them.
 * @param {string} text @param {string} key
 */
function respell(text, key) {
  const model = key.split(' ');
  return text
    .split(/\s+/)
    .map((word, at) => toneSpellings(word).find((spelling) => normalizeTerm(spelling) === model[at]) || word)
    .join(' ');
}

/** @param {GroupedEntry} entry @param {string} key @returns {GroupedEntry} the same senses under the spelling `key` */
function entryRespelled(entry, key) {
  return {
    key,
    headwords: entry.headwords.map((headword) => respell(headword, key)),
    en: entry.en.map((sense) => (sense.headword ? { ...sense, headword: respell(sense.headword, key) } : sense)),
  };
}

/**
 * Whether `entry` tells what `sense` says already: the character(s) of a Nom form, or the meaning in the same or more words.
 * @param {GroupedEntry} entry @param {GroupedSense} sense
 */
function says(entry, sense) {
  if (!isNomDefinition(sense.def)) {
    return entry.en.some((own) => posCompatible(own.pos, sense.pos) && coversDefinition(own.def, sense.def));
  }
  const shown = new Set(entry.en.filter((own) => isNomDefinition(own.def)).flatMap((own) => cjkTokens(own.def)));
  return cjkTokens(sense.def).every((token) => shown.has(token));
}

/**
 * `entry` with the senses of `twin` (under the same spelling) it lacks: Nom forms behind its Nom forms, meanings behind its meanings.
 * Its own senses are never reworded or dropped; `entry` itself comes back when the twin says nothing new.
 * @param {GroupedEntry} entry @param {GroupedEntry} twin @returns {GroupedEntry}
 */
function withSensesOf(entry, twin) {
  const lacking = twin.en.filter((sense) => !says(entry, sense));
  if (!lacking.length) return entry;
  const headwordOf = (/** @type {GroupedSense} */ sense) => sense.headword || twin.headwords[0];
  const added = lacking.map(({ def, pos, ...sense }) => {
    const headword = headwordOf({ def, pos, ...sense });
    return headword === entry.headwords[0] ? { def, pos } : { def, pos, headword };
  });
  const all = [...entry.en, ...added];
  return {
    key: entry.key,
    headwords: stableUnique([...entry.headwords, ...lacking.map(headwordOf)]),
    en: [...all.filter((sense) => isNomDefinition(sense.def)), ...all.filter((sense) => !isNomDefinition(sense.def))],
  };
}

/** `entry` with what the owner wrote for it or its twin in front. @param {GroupedEntry} entry @param {string[]} leads */
function withLeads(entry, leads) {
  /** @param {GroupedSense} sense */
  const text = (sense) => sense.def;
  const nom = entry.en.filter((sense) => isNomDefinition(sense.def));
  const meanings = entry.en.filter((sense) => !isNomDefinition(sense.def));
  const nomLeads = leads.filter(isNomDefinition);
  return {
    ...entry,
    en: [
      ...hoistPreferredRows(nom, nomLeads, text, (def) => ({ def, pos: '' })),
      ...orderPreferredFirst(
        meanings,
        leads.filter((lead) => !isNomDefinition(lead)),
        text
      ),
    ],
  };
}

/**
 * The entries that change so that both spellings of a word say the same, by key: spellings that lack something, and new ones.
 * @param {Iterable<string>} keys @param {(key: string) => GroupedEntry | undefined} entryOf @param {OwnerLeads} [leads]
 * @returns {Map<string, GroupedEntry>}
 */
function joinToneTwins(keys, entryOf, leads = new Map()) {
  /** @type {Map<string, GroupedEntry>} */
  const changed = new Map();
  for (const family of twinFamilies(keys)) {
    const present = /** @type {GroupedEntry[]} */ (family.map(entryOf).filter(Boolean));
    for (const key of family) {
      const own = present.find((entry) => entry.key === key);
      const twins = present.filter((entry) => entry !== own).map((entry) => entryRespelled(entry, key));
      const joined = (own ? [own, ...twins] : twins).reduce(withSensesOf);
      // An entry the builder made has the owner's choice for its own spelling in front already.
      const toLead = family.some((spelling) => leads.has(spelling) && !(own && spelling === key));
      if (joined === own && !toLead) continue;
      changed.set(key, toLead ? withLeads(joined, familyLeads(key, family, leads)) : joined);
    }
  }
  return changed;
}

/**
 * The same for a finished Nom map (term -> candidates joined by " / "), in place.
 * @param {Record<string, string>} nomMap @param {OwnerLeads} [leads]
 */
function joinToneTwinCandidates(nomMap, leads = new Map()) {
  for (const family of twinFamilies(Object.keys(nomMap))) {
    const before = family.map((key) => splitCandidateText(nomMap[key]));
    family.forEach((key, at) => {
      const candidates = stableUnique([...before[at], ...before.flat()]);
      const nomLeads = familyLeads(key, family, leads).filter(isNomDefinition);
      nomMap[key] = orderPreferredFirst(candidates, nomLeads, (value) => value).join(CANDIDATE_SEPARATOR);
    });
  }
}

module.exports = { ownerLeads, joinToneTwins, joinToneTwinCandidates };
