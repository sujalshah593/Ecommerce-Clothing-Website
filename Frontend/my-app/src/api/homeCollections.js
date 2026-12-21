// Only two keys (Men and Boys). Share in-flight requests across rapid switches
// and StrictMode mounts, but never cache a failed request.
export function createCollectionCache(fetchSections, ttl = 60_000) {
  const entries = new Map();
  function peek(group) {
    const entry = entries.get(group);
    return entry?.expires > Date.now() ? entry.sections : undefined;
  }
  function load(group) {
    const cached = peek(group);
    if (cached) return Promise.resolve(cached);
    const pending = entries.get(group)?.pending;
    if (pending) return pending;
    const request = fetchSections(group).then(sections => {
      entries.set(group, { sections, expires: Date.now() + ttl });
      return sections;
    }).catch(error => {
      entries.delete(group);
      throw error;
    });
    entries.set(group, { pending: request });
    return request;
  }
  return { peek, load };
}

export function collectionUrl(targetGroup, { sort, category, subCategory }) {
  const params = new URLSearchParams({ targetGroup, sort, inStock: "1" });
  if (category) params.set("category", category);
  if (subCategory !== undefined) params.set("subCategory", subCategory);
  return (targetGroup === "Boys" ? "/Boys?" : "/Mens?") + params;
}
