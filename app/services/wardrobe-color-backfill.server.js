import { normalizePersonalHex } from "./personal-colors.server.js";

// The caller supplies records already scoped to one verified customer.
export function planWardrobeColorBackfill(items, personalColors) {
  const byHex = new Map();
  for (const color of personalColors) {
    const hex = normalizePersonalHex(color.hex);
    if (!hex || !color.id) continue;
    if (!byHex.has(hex)) byHex.set(hex, []);
    byHex.get(hex).push(color);
  }
  const changes = [];
  const unresolved = [];
  for (const item of items) {
    const colors = item.colors.map((color, index) => {
      if (color.personalColorId) return color;
      const hex = normalizePersonalHex(color.hex || color.hexCode);
      const name = String(color.name || color.colorName || '').trim().toLowerCase();
      const candidates = (byHex.get(hex) || []).filter((saved) => {
        if (color.paletteColorId && saved.paletteColorId) {
          return color.paletteColorId === saved.paletteColorId && color.paletteCode === saved.paletteCode;
        }
        return Boolean(name && name === String(saved.name || '').trim().toLowerCase() &&
          (!color.paletteCode || color.paletteCode === saved.paletteCode));
      });
      if (candidates.length === 1) return { ...color, personalColorId: candidates[0].id };
      unresolved.push({ itemId: item.id, index, hex, reason: candidates.length ? 'ambiguous' : 'no reliable match' });
      return color;
    });
    if (colors.some((color, index) => color !== item.colors[index])) changes.push({ itemId: item.id, before: item.colors, after: colors });
  }
  return { changes, unresolved };
}
