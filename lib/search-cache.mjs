// Per-server, successful Lite searches only. Cache JSON data, never promises, abort signals or output cursors.
export function createSearchCache(now = Date.now) {
  const entries = new Map();
  const maxChars = 512 * 1024;
  let size = 0;
  function remove(key) {
    size -= entries.get(key).size;
    entries.delete(key);
  }
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return;
      remove(key);
      if (entry.expires <= now()) return;
      entries.set(key, entry);
      size += entry.size;
      return JSON.parse(entry.data);
    },
    set(key, value) {
      const data = JSON.stringify(value);
      const length = data.length + key.length;
      if (length > maxChars) return;
      if (entries.has(key)) remove(key);
      while (entries.size >= 32 || size + length > maxChars)
        remove(entries.keys().next().value);
      entries.set(key, { data, size: length, expires: now() + 60000 });
      size += length;
    },
  };
}

export function liteCacheKey(query, options = {}) {
  const input = query.trim();
  if (
    options.endpoints ||
    /^https?:\/\//iu.test(input) ||
    /latest|current|right now|today|yesterday|recent|breaking|live\b|最新|今天|昨日|实时|本周|直近|今日|actuell?e?|actualité|hoy|aktuell|neueste/iu.test(
      input,
    )
  )
    return;
  return JSON.stringify([
    input,
    options.maxResults ?? 8,
    options.maxProviders ?? null,
    options.timeoutMs ?? 15000,
  ]);
}
