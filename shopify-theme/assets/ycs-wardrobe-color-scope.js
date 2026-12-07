import { colorViewerParams, indexColorUsage } from './ycs-color-identity.js';

export const UNASSIGNED_WARDROBE = 'unassigned';

export function readWardrobeColorScope(params) {
  const choice = params.get('wcOwnership');
  return { wardrobeId: params.get('wcWardrobe') || '', ownership: ['owned', 'wishlist', 'all'].includes(choice) ? choice : 'owned' };
}

export function wardrobeColorScopeParams({ wardrobeId, ownership }) {
  return { wcWardrobe: wardrobeId || '', wcOwnership: ownership };
}

export function wardrobeSlotColorKey(color, itemId, index) {
  if (color.personalColorId) return 'saved:' + color.personalColorId;
  if (color.paletteColorId && color.paletteCode && color.identityKind !== 'snapshot') return 'palette:' + color.paletteColorId;
  return 'snapshot:' + (color.id ? 'id:' + color.id : 'slot:' + itemId + ':' + index);
}

export function deriveWardrobeColors(data, { wardrobeId, ownership }) {
  const wardrobes = data.wardrobes || [];
  const selected = wardrobes.find(({ id }) => id === wardrobeId);
  const candidates = wardrobeId === UNASSIGNED_WARDROBE ? data.unassignedItems || [] : wardrobeId ? selected?.items || [] : [...(data.unassignedItems || []), ...wardrobes.flatMap(({ items }) => items)];
  const items = [...new Map(candidates.filter((item) => ownership === 'all' || Boolean(item.wishlist) === (ownership === 'wishlist'))
    .map((item) => [item.id, item])).values()];
  const usage = indexColorUsage({ unassignedItems: items });
  const colors = new Map();
  for (const item of items) (item.colors || []).forEach((slot, index) => {
    const hex = String(slot.hex || slot.hexCode || '').replace(/^#/, '').toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(hex)) return;
    const key = wardrobeSlotColorKey(slot, item.id, index);
    if (!colors.has(key)) {
      const kind = key.startsWith('saved:') ? 'saved' : key.startsWith('palette:') ? 'palette' : 'snapshot';
      const associated = kind === 'saved' ? usage.byId.get(slot.personalColorId)
        : kind === 'palette' ? usage.byPaletteId.get(slot.paletteColorId) : new Map();
      colors.set(key, { key, kind, hex: '#' + hex, name: slot.name || slot.colorName || '#' + hex,
        id: slot.personalColorId, colorId: slot.paletteColorId, paletteCode: slot.paletteCode, associated });
    }
    if (colors.get(key).kind === 'snapshot') colors.get(key).associated.set(item.id, item);
  });
  const shades = [...colors.values()];
  return { name: wardrobeId === UNASSIGNED_WARDROBE ? 'Unassigned Items' : selected?.name || (wardrobeId ? 'Selected wardrobe' : ''), items, shades,
    totalAssociations: shades.reduce((sum, color) => sum + color.associated.size, 0) };
}

export function wardrobeColorViewerParams(color, scope) {
  const params = color.kind === 'snapshot'
    ? new URLSearchParams({ from: 'my-colors', hex: color.hex, name: color.name })
    : colorViewerParams(color);
  for (const [key, value] of Object.entries(wardrobeColorScopeParams(scope))) params.set(key, value);
  if (color.kind === 'snapshot') params.set('wcSnapshot', color.key);
  return params;
}

export function wardrobeScopeLabel(name, ownership) {
  return (name || 'All Wardrobes & Items') + ' · ' + ({ owned: 'Owned items', wishlist: 'Wish list', all: 'All ownership statuses' })[ownership];
}
