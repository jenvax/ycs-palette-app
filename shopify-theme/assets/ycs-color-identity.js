export const paletteLabels = { CWL: 'Clear Warm Light', CWM: 'Clear Warm Medium', CWD: 'Clear Warm Deep', CCL: 'Clear Cool Light', CCM: 'Clear Cool Medium', CCD: 'Clear Cool Deep', SWL: 'Soft Warm Light', SWM: 'Soft Warm Medium', SWD: 'Soft Warm Deep', SCL: 'Soft Cool Light', SCM: 'Soft Cool Medium', SCD: 'Soft Cool Deep', LO: 'Light Olive', MO: 'Medium Olive', DO: 'Deep Olive', CWLG: 'Clear Warm Light for Gray Hair', CWMG: 'Clear Warm Medium for Gray Hair', CWDG: 'Clear Warm Deep for Gray Hair', SWLG: 'Soft Warm Light for Gray Hair', SWMG: 'Soft Warm Medium for Gray Hair', SWDG: 'Soft Warm Deep for Gray Hair' };

export function indexColorUsage(data) {
  const byId = new Map(), byPaletteId = new Map();
  const paletteCodes = new Set();
  const items = new Map([...(data.unassignedItems || []), ...(data.wardrobes || []).flatMap((entry) => entry.items)].map((item) => [item.id, item]));
  const record = (map, key, item) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Map());
    map.get(key).set(item.id, item);
  };
  for (const item of items.values()) for (const color of item.colors || []) {
    record(byId, color.personalColorId, item);
    if (!color.personalColorId && color.paletteColorId && color.paletteCode && color.identityKind !== 'snapshot') {
      record(byPaletteId, color.paletteColorId, item);
      paletteCodes.add(color.paletteCode.toUpperCase());
    }
  }
  return { byId, byPaletteId, paletteCodes };
}

export function isIntentionalColor(color) {
  return ['library', 'item', 'customizePalette'].includes(color.creationSource);
}

export function colorViewerParams(color) {
  const params = new URLSearchParams({ from: 'my-colors', hex: color.hex, name: color.name || 'Color' });
  if (color.kind === 'palette') {
    params.set('palette', color.paletteCode);
    if (color.colorId) params.set('colorId', color.colorId);
  } else params.set('personal', color.id);
  return params;
}

export function combinedColorCollection(saved, ownedPalettes, usage) {
  const palette = new Map();
  for (const [paletteCode, colors] of ownedPalettes) for (const color of colors) {
    if (!color.colorId || !usage.byPaletteId.has(color.colorId) || palette.has(color.colorId)) continue;
    palette.set(color.colorId, { ...color, paletteCode, kind: 'palette' });
  }
  return [...saved.map((color) => ({ ...color, kind: isIntentionalColor(color) ? 'custom' : 'saved' })), ...palette.values()];
}

export function colorUsageItems(color, usage) {
  return color.kind === 'palette' ? usage.byPaletteId.get(color.colorId) : usage.byId.get(color.id);
}

export function filterSavedColors(colors, { q = '', sort = 'recent', source = '', usage = '' }, index) {
  const term = q.trim().toLocaleLowerCase();
  return colors.filter((color) => (!source || color.kind === source) &&
    (!term || [color.name, color.hex].join(' ').toLocaleLowerCase().includes(term)) &&
    (!usage || Boolean(colorUsageItems(color, index)?.size) === (usage === 'used')))
    .sort((a, b) => sort === 'name' ? (a.name || '').localeCompare(b.name || '')
      : sort === 'hex' ? (a.hex || '').localeCompare(b.hex || '')
        : String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
