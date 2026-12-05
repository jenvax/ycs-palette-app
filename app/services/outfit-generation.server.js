const slots = ["top", "bottom", "dress_jumpsuit", "shoe", "outer_layer"];

// An item has one current category; sorting its IDs also normalizes accessory order.
export const outfitSignature = (ids) => JSON.stringify([...new Set(ids)].sort());

export function suggestOutfits(items, outfits) {
  const groups = Object.fromEntries(slots.map((slot) => [slot, []]));
  for (const item of items) if (!item.wishlist && Object.hasOwn(groups, item.itemType)) groups[item.itemType].push(item.id);
  const { top, bottom, dress_jumpsuit: dresses } = groups;
  const pairs = top.length * bottom.length;
  const bases = pairs + dresses.length;
  const alternating = 2 * Math.min(pairs, dresses.length);
  if (!bases) return { combinations: [], insufficient: true, exhausted: false };

  const shoes = groups.shoe.length ? groups.shoe : [null];
  const layers = [null, ...groups.outer_layer];
  const total = bases * shoes.length * layers.length;
  const existing = new Set(outfits.map(({ itemIds }) => outfitSignature(itemIds)));
  const usage = new Map();
  const batchUsage = new Map(), baseUsage = new Map();
  let layered = 0;
  for (const { itemIds } of outfits) for (const id of new Set(itemIds)) usage.set(id, (usage.get(id) || 0) + 1);

  // Visit distinct mixed-radix combinations, rotating shoes and layers across bases.
  // Keep a bounded pool; only traversal past already-saved combinations can grow.
  const pool = [];
  let cursor = 0;
  while (cursor < total && pool.length < 512) {
    const base = cursor % bases;
    const variant = Math.floor(cursor++ / bases);
    const shoeIndex = (variant % shoes.length + base) % shoes.length;
    const layerIndex = (Math.floor(variant / shoes.length) + base) % layers.length;
    const isDress = base < alternating ? base % 2 === 0 : dresses.length > pairs;
    const index = base < alternating ? Math.floor(base / 2) : base - alternating / 2;
    const primary = isDress ? [dresses[index]] : [
      top[index % top.length],
      bottom[(Math.floor(index / top.length) + index % top.length) % bottom.length]
    ];
    const itemIds = [...primary, shoes[shoeIndex], layers[layerIndex]].filter(Boolean);
    if (!existing.has(outfitSignature(itemIds))) pool.push({ base, primary, itemIds, layered: layerIndex !== 0 });
  }
  const combinations = [];
  while (combinations.length < 10 && pool.length) {
    const score = (entry) =>
      100 * (baseUsage.get(entry.base) || 0)
      + 5 * entry.primary.reduce((sum, id) => sum + (batchUsage.get(id) || 0), 0)
      + entry.itemIds.reduce((sum, id) => sum + (batchUsage.get(id) || 0) + Math.log1p(usage.get(id) || 0), 0)
      + (entry.layered ? layered * 2 : combinations.length - layered);
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (score(pool[i]) < score(pool[best])) best = i;
    const [entry] = pool.splice(best, 1);
    combinations.push(entry.itemIds);
    for (const id of entry.itemIds) batchUsage.set(id, (batchUsage.get(id) || 0) + 1);
    baseUsage.set(entry.base, (baseUsage.get(entry.base) || 0) + 1);
    if (entry.layered) layered++;
  }
  return { combinations, insufficient: false, exhausted: cursor === total && pool.length === 0 };
}
