export const outfitSignature = (ids) => JSON.stringify([...new Set(ids)].sort());

const capsuleKey = (id) => `ycs-wardrobe-capsule:${id}`;

export function readCapsuleMode(storage, id) {
  try { return storage.getItem(capsuleKey(id)) === "on"; } catch { return false; }
}

export function writeCapsuleMode(storage, id, enabled) {
  try { storage.setItem(capsuleKey(id), enabled ? "on" : "off"); } catch { /* Keep the in-page preference. */ }
}

export function summarizeWardrobeOutfits(items, outfits) {
  const counts = new Map(items.map(({ id }) => [id, 0]));
  const seen = new Set();
  for (const outfit of outfits) {
    const ids = [...new Set(outfit.itemIds)].filter((id) => counts.has(id));
    const signature = outfitSignature(ids);
    if (seen.has(signature)) continue;
    seen.add(signature);
    for (const id of ids) counts.set(id, counts.get(id) + 1);
  }
  const used = [...counts.values()].filter(Boolean).length;
  return { counts, outfits: seen.size, unused: counts.size - used, percent: counts.size ? Math.round(100 * used / counts.size) : 0 };
}
