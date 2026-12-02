// The offline Nôm review queue uses an injected string store; browser UI stays outside it.
/** @param {{added: number, already_present: number, total: number}} result @param {number} count */
function zooValidateNomImport(result, count) {
  if (!result || !Number.isInteger(result.added) || !Number.isInteger(result.already_present) ||
      !Number.isInteger(result.total) || result.added < 0 || result.already_present < 0 ||
      result.total < 0 || result.added + result.already_present !== count) {
    throw new Error('Phản hồi nhập hàng đợi không hợp lệ');
  }
}
/** @param {{word: string, context: string}[]} entries @param {number} limit */
function zooNomImportBatches(entries, limit) {
  var encoder = new TextEncoder();
  /** @type {{word: string, context: string}[][]} */
  var batches = [];
  /** @type {{word: string, context: string}[]} */
  var batch = [];
  var size = 2;
  entries.forEach(function(entry) {
    var bytes = encoder.encode(JSON.stringify(entry)).length;
    if (bytes + 2 > limit) throw new Error('Một mục vượt giới hạn nhập');
    if (size + bytes + (batch.length ? 1 : 0) > limit) {
      batches.push(batch);
      batch = [];
      size = 2;
    }
    size += bytes + (batch.length ? 1 : 0);
    batch.push(entry);
  });
  if (batch.length) batches.push(batch);
  return batches;
}
/** @typedef {{vi: string, context: string, ts: number}} ZooNomReviewEntry */
/** @param {{read: () => string, write: (value: string) => void}} storage */
function createZooNomReviewStore(storage) {
  /** @returns {ZooNomReviewEntry[]} */
  function read() {
    var parsed = JSON.parse(storage.read());
    if (!Array.isArray(parsed) || parsed.some(function(entry) {
      return !entry || typeof entry !== 'object' || typeof entry.vi !== 'string' || !entry.vi.trim();
    })) throw new Error('Hàng đợi Nôm không hợp lệ');
    return parsed;
  }
  /** @param {ZooNomReviewEntry[]} entries */
  function write(entries) { storage.write(JSON.stringify(entries)); }
  /** @param {string} vi */
  function has(vi) { return read().some(function(entry) { return entry.vi === vi; }); }
  /** @param {ZooNomReviewEntry} entry */
  function add(entry) {
    if (!entry.vi) return false;
    var queue = read();
    if (queue.some(function(existing) { return existing.vi === entry.vi; })) return false;
    queue.push(entry);
    write(queue);
    return true;
  }
  return {read: read, write: write, has: has, add: add};
}
