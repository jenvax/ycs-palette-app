const layoutOrder = ["top", "bottom", "dress_jumpsuit", "outer_layer", "shoe", "bag"];

export function outfitLayout(items) {
  const byCategory = new Map(items.map((item) => [item.itemType, item]));
  const hasDress = byCategory.has("dress_jumpsuit");
  const hasSeparates = byCategory.has("top") || byCategory.has("bottom");
  const companionColumn = hasDress ? 1 : 2;
  const slots = {
    top: [1, companionColumn, 1, 94],
    bottom: [2, companionColumn, 1, 113],
    dress_jumpsuit: [1, 2, 2, 100],
    outer_layer: [1, hasDress ? 3 : 1, hasDress || hasSeparates ? 2 : 1, 104],
    shoe: [3, 2, 1, 69],
    bag: [hasDress ? 3 : 2, 3, 1, 74]
  };
  const ordered = layoutOrder.filter((category) => byCategory.has(category));
  if (ordered.length === 1) {
    return [{ item: byCategory.get(ordered[0]), row: 1, column: 2, span: 2, size: 100 }];
  }
  const placements = ordered.map((category) => {
    const item = byCategory.get(category);
    const [row, column, span, size] = slots[category];
    return { item, row, column, span, size: item.garmentStyle === "coat" ? size + 9 : size };
  });
  const activeRows = new Set(placements.flatMap(({ row, span }) =>
    Array.from({ length: span }, (_, index) => row + index)));
  const rows = [...activeRows].sort((a, b) => a - b);
  return placements.map((piece) => ({ ...piece, row: rows.indexOf(piece.row) + 1 }));
}

export function renderOutfitComposition(items, renderGarment, compact = false) {
  if (!items.length) return '<div class="ycs-outfit-composition ycs-outfit-composition--empty" aria-hidden="true"></div>';
  const layout = outfitLayout(items);
  const rows = Math.max(...layout.map(({ row, span }) => row + span - 1));
  return `<div class="ycs-outfit-composition${compact ? " ycs-outfit-composition--compact" : ""}" aria-hidden="true" style="--outfit-rows:${rows}">${layout.map(({ item, row, column, span, size }) =>
    `<div class="ycs-outfit-composition__piece" style="grid-area:${row}/${column}/span ${span}/span 1;--garment-size:${size}%">${renderGarment(item)}</div>`
  ).join("")}</div>`;
}
