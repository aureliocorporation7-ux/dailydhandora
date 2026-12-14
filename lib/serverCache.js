const MAX_CACHE_ENTRIES = 200;

const cacheStore = globalThis.__ddServerCache || new Map();
const inflightStore = globalThis.__ddInflightCache || new Map();

globalThis.__ddServerCache = cacheStore;
globalThis.__ddInflightCache = inflightStore;

/**
 * Reads from an in-memory TTL cache with promise coalescing to prevent
 * concurrent Firestore read bursts on cache miss.
 * @param {string} key
 * @param {number} ttlMs
 * @param {() => Promise<any>} fetcher
 */
async function getOrSetCache(key, ttlMs, fetcher) {
  const now = Date.now();
  const cached = cacheStore.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  if (inflightStore.has(key)) {
    return inflightStore.get(key);
  }

  const promise = (async () => {
    try {
      const value = await fetcher();
      if (cacheStore.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cacheStore.keys().next().value;
        if (oldestKey !== undefined) {
          cacheStore.delete(oldestKey);
        }
      }
      cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } finally {
      inflightStore.delete(key);
    }
  })();

  inflightStore.set(key, promise);
  return promise;
}

function deleteCacheKeys(keys = []) {
  for (const key of keys) {
    cacheStore.delete(key);
  }
}

function deleteCacheByPrefix(prefix) {
  if (!prefix) return 0;
  let removed = 0;
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
      removed++;
    }
  }
  return removed;
}

module.exports = {
  getOrSetCache,
  deleteCacheKeys,
  deleteCacheByPrefix,
};
