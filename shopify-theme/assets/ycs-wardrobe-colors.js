export function normalizeWardrobeHex(value) {
  const raw = String(value || "").trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(raw) ? "#" + raw.toUpperCase() : "";
}

export function filterWardrobeItems(items, colors) {
  if (!colors.size) return items;
  return items.filter((item) => (item.colors || []).some((color) =>
    colors.has(normalizeWardrobeHex(color.hex || color.hexCode))));
}

export function orderWardrobeColors(colors) {
  function key({ hex }) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    const hue = delta === 0 ? 0 : max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    return delta <= 22 ? [0, 0, -(max + min)] : [1, Math.floor(((hue + 6) % 6) * 6), -(max + min)];
  }
  return colors.map((color) => ({ color, rank: key(color) })).sort((a, b) =>
    a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2] ||
    a.color.hex.localeCompare(b.color.hex)).map(({ color }) => color);
}
