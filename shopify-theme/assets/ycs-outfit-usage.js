export const outfitSignature = (ids) => JSON.stringify([...new Set(ids)].sort());

export function canBuildWardrobeOutfit(items) {
  const types = new Set(items.filter(({ wishlist }) => !wishlist).map(({ itemType }) => itemType));
  return types.has("dress_jumpsuit") || (types.has("top") && types.has("bottom"));
}

export function wardrobeOverviewState(itemCount, wardrobes, outfits) {
  const ready = wardrobes.find(({ items }) => canBuildWardrobeOutfit(items));
  const target = ready || wardrobes.find(({ items }) => items.length) || wardrobes[0];
  return {
    state: outfits.length ? "established" : itemCount || wardrobes.length ? "starting" : "new",
    target,
    action: !target ? "create" : ready ? "discover" : target.items.length ? "more" : "add"
  };
}

export const wardrobeStartingPoints = [
  { id: "everyday", title: "My Everyday Wardrobe", name: "My Everyday Wardrobe", description: "Discover new ways to wear the clothes you already own." },
  { id: "travel", title: "A Travel Capsule", name: "My Travel Capsule", description: "Pack fewer pieces and create more outfit combinations.", capsule: true },
  { id: "seasonal", title: "A Seasonal Wardrobe", name: "My Seasonal Wardrobe", description: "Create a coordinated collection for the season ahead." },
  { id: "custom", title: "Something Else", name: "", description: "Create a wardrobe for any occasion or purpose." }
];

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
