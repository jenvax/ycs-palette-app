const layoutOrder = ["top", "bottom", "dress_jumpsuit", "outer_layer", "shoe", "bag"];

export function outfitSlot(item) {
  if (item.itemType !== "bag") return item.itemType;
  return ["scarf", "belt"].includes(item.garmentStyle) ? item.garmentStyle : "bag";
}

export function outfitLayout(items) {
  const byCategory = new Map(items.map((item) => [outfitSlot(item), item]));
  const hasDress = byCategory.has("dress_jumpsuit");
  const hasSeparates = byCategory.has("top") || byCategory.has("bottom");
  const companionColumn = hasDress ? 1 : 2;
  const slots = {
    top: [1, companionColumn, 1, 100],
    bottom: [2, companionColumn, 1, 100],
    dress_jumpsuit: [1, 2, 2, 100],
    outer_layer: [1, hasDress ? 3 : 1, hasDress || hasSeparates ? 2 : 1, 100],
    shoe: [3, 2, 1, 100],
    bag: [hasDress && hasSeparates ? 3 : hasDress || hasSeparates ? 2 : 1, hasDress ? 1 : 3, 1, 87]
  };
  const ordered = [...layoutOrder, "scarf", "belt"].filter((category) => byCategory.has(category));
  if (ordered.length === 1) {
    return [{ item: byCategory.get(ordered[0]), row: 1, column: 2, span: 1, size: 100 }];
  }
  const free = (p, row, column) => !p.some((piece) => piece.column === column && piece.row <= row && piece.row + piece.span > row);
  const placements = ordered.filter((category) => slots[category]).map((category) => {
    const item = byCategory.get(category);
    const [row, column, span, size] = slots[category];
    return { item, row, column, span, size };
  });
  for (const accessory of ["scarf", "belt"]) {
    if (!byCategory.has(accessory)) continue;
    const candidates = accessory === "scarf" ? [[1, 3], [1, 1], [2, 3], [2, 1], [3, 3], [3, 1]]
      : [[2, 1], [2, 3], [2, 2], [1, 1], [3, 3], [3, 1]];
    const [row, column] = candidates.find(([r, c]) => free(placements, r, c)) || [4, 2];
    placements.push({ item: byCategory.get(accessory), row, column, span: 1, size: accessory === "scarf" ? 82 : 74 });
  }
  const activeRows = new Set(placements.flatMap(({ row, span }) =>
    Array.from({ length: span }, (_, index) => row + index)));
  const rows = [...activeRows].sort((a, b) => a - b);
  return placements.map((piece) => ({ ...piece, row: rows.indexOf(piece.row) + 1 }));
}

export function renderOutfitComposition(items, renderGarment, compact = false) {
  if (!items.length) return '<div class="ycs-outfit-composition ycs-outfit-composition--empty" aria-hidden="true"></div>';
  const layout = outfitLayout(items);
  const rows = Math.max(...layout.map(({ row, span }) => row + span - 1));
  const side = layout.some(({ column }) => column !== 2);
  const rowTracks = Array.from({ length: rows }, (_, index) => {
    const row = index + 1;
    if (rows > 1 && layout.some((p) => p.row === row && p.item.itemType === "shoe")) return "minmax(0,.64fr)";
    return "minmax(0,1fr)";
  }).join(" ");
  return `<div class="ycs-outfit-composition${compact ? " ycs-outfit-composition--compact" : ""}${side ? "" : " ycs-outfit-composition--centered"}" aria-hidden="true" style="--outfit-rows:${rows};--outfit-tracks:${rowTracks}">${layout.map(({ item, row, column, span, size }) =>
    `<div class="ycs-outfit-composition__piece ycs-outfit-composition__piece--${outfitSlot(item)}" style="grid-area:${row}/${column}/span ${span}/span 1;--garment-size:${size}%">${item.itemType === "shoe"
      ? `<div class="ycs-outfit-composition__pair">${renderGarment(item)}${renderGarment(item)}</div>` : renderGarment(item)}</div>`
  ).join("")}</div>`;
}
