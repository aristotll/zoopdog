'use strict';

// Just enough of a WOFF 1.0 reader for the font tests: a table's bytes, the cmap (formats 4 and 12), and the
// GSUB feature / lookup / coverage structures (single, multiple and chained-context substitutions, through
// extension lookups). Read only; nothing here is shipped.

const fs = require('node:fs');
const zlib = require('node:zlib');

/** {tag: Buffer} of every table of the WOFF 1.0 file at `file`. */
function woffTables(file) {
  const data = fs.readFileSync(file);
  if (data.toString('latin1', 0, 4) !== 'wOFF') throw new Error(`${file}: not WOFF 1.0`);
  const tables = {};
  const count = data.readUInt16BE(12);
  for (let i = 0; i < count; i += 1) {
    const at = 44 + i * 20;
    const tag = data.toString('latin1', at, at + 4);
    const offset = data.readUInt32BE(at + 4);
    const compressed = data.readUInt32BE(at + 8);
    const original = data.readUInt32BE(at + 12);
    const raw = data.subarray(offset, offset + compressed);
    tables[tag] = compressed === original ? raw : zlib.inflateSync(raw);
  }
  return tables;
}

/** The glyph id of each code point in `codePoints` (0 when unmapped), from a format 4 or 12 Unicode subtable. */
function glyphIds(cmap, codePoints) {
  const count = cmap.readUInt16BE(2);
  const result = new Map(codePoints.map((cp) => [cp, 0]));
  for (let i = 0; i < count; i += 1) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) continue;
    const at = cmap.readUInt32BE(8 + i * 8);
    const format = cmap.readUInt16BE(at);
    if (format === 4) {
      const segments = cmap.readUInt16BE(at + 6) / 2;
      const ends = at + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (const cp of codePoints) {
        for (let s = 0; s < segments; s += 1) {
          const end = cmap.readUInt16BE(ends + s * 2);
          if (cp > end) continue;
          const start = cmap.readUInt16BE(starts + s * 2);
          if (cp < start) break;
          const delta = cmap.readUInt16BE(deltas + s * 2);
          const range = cmap.readUInt16BE(ranges + s * 2);
          let gid = 0;
          if (range === 0) gid = (cp + delta) & 0xffff;
          else {
            const glyph = cmap.readUInt16BE(ranges + s * 2 + range + (cp - start) * 2);
            gid = glyph === 0 ? 0 : (glyph + delta) & 0xffff;
          }
          if (gid) result.set(cp, gid);
          break;
        }
      }
    } else if (format === 12) {
      const groups = cmap.readUInt32BE(at + 12);
      for (const cp of codePoints) {
        for (let g = 0; g < groups; g += 1) {
          const start = cmap.readUInt32BE(at + 16 + g * 12);
          const end = cmap.readUInt32BE(at + 20 + g * 12);
          if (cp >= start && cp <= end) result.set(cp, cmap.readUInt32BE(at + 24 + g * 12) + cp - start);
        }
      }
    }
  }
  return result;
}

/** The glyph ids of the coverage table at `at` in `table`. */
function coverage(table, at) {
  const format = table.readUInt16BE(at);
  const glyphs = [];
  if (format === 1) {
    const count = table.readUInt16BE(at + 2);
    for (let i = 0; i < count; i += 1) glyphs.push(table.readUInt16BE(at + 4 + i * 2));
  } else if (format === 2) {
    const count = table.readUInt16BE(at + 2);
    for (let i = 0; i < count; i += 1) {
      const start = table.readUInt16BE(at + 4 + i * 6);
      const end = table.readUInt16BE(at + 6 + i * 6);
      for (let gid = start; gid <= end; gid += 1) glyphs.push(gid);
    }
  }
  return glyphs;
}

/**
 * The GSUB table read into plain data: features [{tag, lookups}] and lookups [{type, subtables}], where each
 * subtable (after resolving extension lookups) is {format, map: Map<gid, gid[]>} for single (1) and multiple
 * (2) substitutions, or {format, input: gid[][], records: [{sequence, lookup}]} for chained context format 3.
 */
function readGsub(gsub) {
  const featureList = gsub.readUInt16BE(6);
  const lookupList = gsub.readUInt16BE(8);
  const features = [];
  for (let i = 0, n = gsub.readUInt16BE(featureList); i < n; i += 1) {
    const tag = gsub.toString('latin1', featureList + 2 + i * 6, featureList + 6 + i * 6);
    const at = featureList + gsub.readUInt16BE(featureList + 6 + i * 6);
    const count = gsub.readUInt16BE(at + 2);
    features.push({ tag, lookups: Array.from({ length: count }, (_, k) => gsub.readUInt16BE(at + 4 + k * 2)) });
  }
  const lookups = [];
  for (let i = 0, n = gsub.readUInt16BE(lookupList); i < n; i += 1) {
    const at = lookupList + gsub.readUInt16BE(lookupList + 2 + i * 2);
    let type = gsub.readUInt16BE(at);
    const subtables = [];
    for (let s = 0, m = gsub.readUInt16BE(at + 4); s < m; s += 1) {
      let sub = at + gsub.readUInt16BE(at + 6 + s * 2);
      if (type === 7) {
        type = gsub.readUInt16BE(sub + 2);
        sub += gsub.readUInt32BE(sub + 4);
      }
      subtables.push(readSubtable(gsub, type, sub));
    }
    lookups.push({ type, subtables });
  }
  return { features, lookups };
}

function readSubtable(gsub, type, at) {
  const format = gsub.readUInt16BE(at);
  if (type === 1) {
    const glyphs = coverage(gsub, at + gsub.readUInt16BE(at + 2));
    const map = new Map();
    glyphs.forEach((gid, index) => {
      map.set(gid, [format === 1 ? (gid + gsub.readInt16BE(at + 4)) & 0xffff : gsub.readUInt16BE(at + 6 + index * 2)]);
    });
    return { format, map };
  }
  if (type === 2) {
    const glyphs = coverage(gsub, at + gsub.readUInt16BE(at + 2));
    const map = new Map();
    glyphs.forEach((gid, index) => {
      const sequence = at + gsub.readUInt16BE(at + 6 + index * 2);
      const count = gsub.readUInt16BE(sequence);
      map.set(
        gid,
        Array.from({ length: count }, (_, k) => gsub.readUInt16BE(sequence + 2 + k * 2))
      );
    });
    return { format, map };
  }
  if (type === 6 && format === 3) {
    let p = at + 2;
    const backtrack = gsub.readUInt16BE(p);
    p += 2 + backtrack * 2;
    const inputCount = gsub.readUInt16BE(p);
    const input = Array.from({ length: inputCount }, (_, k) => coverage(gsub, at + gsub.readUInt16BE(p + 2 + k * 2)));
    p += 2 + inputCount * 2;
    const lookahead = gsub.readUInt16BE(p);
    p += 2 + lookahead * 2;
    const records = Array.from({ length: gsub.readUInt16BE(p) }, (_, k) => ({
      sequence: gsub.readUInt16BE(p + 2 + k * 4),
      lookup: gsub.readUInt16BE(p + 4 + k * 4),
    }));
    return { format, input, records };
  }
  return { format };
}

module.exports = { woffTables, glyphIds, readGsub };
