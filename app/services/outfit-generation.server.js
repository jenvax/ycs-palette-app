import { outfitSignature } from "../../shopify-theme/assets/ycs-outfit-usage.js";
export { outfitSignature };

const slots = ["top", "bottom", "dress_jumpsuit", "shoe", "outer_layer", "bag"];

export function suggestOutfits(items, outfits, requiredId, { capsule = true } = {}) {
  const groups = Object.fromEntries(slots.map((slot) => [slot, []]));
  for (const item of items) if (!item.wishlist && Object.hasOwn(groups, item.itemType)) groups[item.itemType].push(item.id);
  const required = requiredId && items.find(({ id }) => id === requiredId);
  if (requiredId && (!required || !groups[required.itemType]?.includes(requiredId))) {
    return { combinations: [], insufficient: true, exhausted: false };
  }
  if (required) {
    groups[required.itemType] = [requiredId];
    if (required.itemType === "dress_jumpsuit") groups.top = [];
    if (["top", "bottom"].includes(required.itemType)) groups.dress_jumpsuit = [];
  }
  const { top, bottom, dress_jumpsuit: dresses } = groups;
  const pairs = top.length * bottom.length;
  const bases = pairs + dresses.length;
  const alternating = 2 * Math.min(pairs, dresses.length);
  if (!bases) return { combinations: [], insufficient: true, exhausted: false };

  const shoes = groups.shoe.length ? groups.shoe : [null];
  const layers = required?.itemType === "outer_layer" ? [requiredId] : [null, ...groups.outer_layer];
  const accessories = required?.itemType === "bag" ? [requiredId] : [null, ...groups.bag];
  const total = bases * shoes.length * layers.length * accessories.length;
  const existing = new Set(outfits.map(({ itemIds }) => outfitSignature(itemIds)));
  const usage = new Map();
  const batchUsage = new Map(), baseUsage = new Map();
  let layered = 0;
  let dressesSelected = 0;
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
    const bag = accessories[(Math.floor(variant / (shoes.length * layers.length)) + base) % accessories.length];
    const itemIds = [...primary, shoes[shoeIndex], layers[layerIndex], bag].filter(Boolean);
    if (!existing.has(outfitSignature(itemIds))) pool.push({ base, primary, itemIds, layered: Boolean(layers[layerIndex]) });
  }
  const combinations = [];
  while (combinations.length < 10 && pool.length) {
    const score = (entry) =>
      20 * (baseUsage.get(entry.base) || 0)
      + 5 * entry.primary.reduce((sum, id) => sum + (batchUsage.get(id) || 0), 0)
      + entry.itemIds.reduce((sum, id) => sum + (batchUsage.get(id) || 0) + (capsule ? Math.log1p(usage.get(id) || 0) : 0), 0)
      - (capsule ? 12 * entry.itemIds.filter((id) => !usage.has(id) && !batchUsage.has(id)).length : 0)
      + (entry.layered ? layered * 2 : combinations.length - layered)
      + (alternating ? 14 * (entry.primary.length === 1 ? dressesSelected : combinations.length - dressesSelected) : 0);
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (score(pool[i]) < score(pool[best])) best = i;
    const [entry] = pool.splice(best, 1);
    combinations.push(entry.itemIds);
    for (const id of entry.itemIds) batchUsage.set(id, (batchUsage.get(id) || 0) + 1);
    baseUsage.set(entry.base, (baseUsage.get(entry.base) || 0) + 1);
    if (entry.layered) layered++;
    if (entry.primary.length === 1) dressesSelected++;
  }
  return { combinations, insufficient: false, exhausted: cursor === total && pool.length === 0 };
}
