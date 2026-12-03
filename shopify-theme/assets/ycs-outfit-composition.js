import { resolveGarmentStyle } from "./ycs-garments.js";

const slotOrder = ["outer_layer", "dress_jumpsuit", "top", "bottom", "shoe", "bag", "scarf", "belt"];
const scales = { outer_layer: 1.24, dress_jumpsuit: 1.54, top: 1.13, bottom: 1.28, shoe: .53, bag: .627, scarf: .48, belt: .50 };
const pantsStyles = new Set(["pants", "tailored-trousers", "jeans", "wide-leg-jeans", "skinny-jeans", "leggings"]);

export function outfitSlot(item) {
  if (item.itemType !== "bag") return item.itemType;
  return ["scarf", "belt"].includes(item.garmentStyle) ? item.garmentStyle : "bag";
}

function measure(item, slot) {
  const style = resolveGarmentStyle(item.itemType, item.garmentStyle);
  const baseScale = slot === "bottom" && pantsStyles.has(style.id) ? 1.05 * 1.10 : scales[slot];
  const scale = baseScale * (slot === "bottom" ? 1.03455 : 1) * ({
    "cropped-sweater": .9, shorts: .88, "a-line-skirt": .9, skirt: .91,
    "pleated-midi-skirt": .94, "wrap-midi-skirt": .94, "flared-maxi-skirt": 1.10,
    "trench-coat": 1.16, coat: 1.23, duster: 1.20, "maxi-dress": 1.14, jumpsuit: 1.16,
    "tote-bag": 1.16, clutch: .74, "crossbody-bag": .90
  }[style.id] || 1);
  const w = style.bounds.width * scale;
  const h = style.bounds.height * scale;
  if (slot === "shoe") {
    const cosine = Math.cos(Math.PI / 6);
    const turnedW = w * cosine + h * .5;
    const turnedH = w * .5 + h * cosine;
    return { item, slot, w: Math.max(w, turnedW + w * .42) + 8,
      h: Math.max(turnedH, h * 1.66) + 8, shoeW: w, shoeH: h,
      turnedX: 4 + w * .42 + (turnedW - w) / 2, turnedY: 4 + (turnedH - h) / 2 };
  }
  const angle = { outer_layer: -3, top: 2, bag: -3 }[slot] || 0;
  const radians = Math.abs(angle) * Math.PI / 180;
  return { item, slot, angle, artW: w, artH: h,
    w: w * Math.cos(radians) + h * Math.sin(radians),
    h: w * Math.sin(radians) + h * Math.cos(radians) };
}

const right = (p) => p.x + p.w;
const base = (p) => p.y + p.h;
const intersects = (p, q, gap) =>
  p.x < right(q) + gap && right(p) + gap > q.x && p.y < base(q) + gap && base(p) + gap > q.y;

// Position a garment near its preferred anchor, keeping related silhouettes close
// and treating the visible artwork (rather than its SVG square) as the footprint.
function near(piece, x, y, placed, gap = 4) {
  const candidates = [{ x, y }];
  for (const other of placed) {
    candidates.push(
      { x: other.x - piece.w - gap, y }, { x: right(other) + gap, y },
      { x, y: other.y - piece.h - gap }, { x, y: base(other) + gap }
    );
  }
  const flankX = candidates.map(({ x }) => x), flankY = candidates.map(({ y }) => y);
  for (const cx of flankX) for (const cy of flankY) candidates.push({ x: cx, y: cy });
  const best = candidates.filter((p) => !placed.some((q) => intersects({ ...piece, ...p }, q, gap - .01)))
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  return { ...piece, ...best };
}

export function outfitLayout(items) {
  const bySlot = new Map(items.map((item) => [outfitSlot(item), item]));
  const pieces = Object.fromEntries(slotOrder.filter((key) => bySlot.has(key)).map((key) => [key, measure(bySlot.get(key), key)]));
  const { outer_layer: outer, dress_jumpsuit: dress, top, bottom, shoe, bag, scarf, belt } = pieces;
  const placed = [];
  const add = (p, x, y) => { const piece = { ...p, x, y }; placed.push(piece); return piece; };
  const tuck = (p, x, y, gap) => { const piece = near(p, x, y, placed, gap); placed.push(piece); return piece; };
  if (dress) {
    const main = add(dress, 0, 0);
    const layer = outer ? tuck(outer, -outer.w - 4, 12) : null;
    if (top) tuck(top, right(main) + 8, 1);
    if (bottom) tuck(bottom, right(main) + 15, top ? top.h + 8 : 33);
    if (bag) tuck(bag, layer ? layer.x + (layer.w - bag.w) / 2 : right(main) + 8,
      layer ? base(layer) + 6 : main.h * .25);
    if (shoe) tuck(shoe, right(main) + 5, main.h * .75);
  } else if (top || bottom || outer) {
    const layer = outer ? add(outer, 0, 12) : null;
    const upper = top ? add(top, layer ? right(layer) + 3 : 0, 0) : null;
    let lower;
    if (bottom) {
      const x = upper ? upper.x + (upper.w - bottom.w) * .60 + 8 : layer ? right(layer) + 5 : 0;
      lower = add(bottom, x, upper ? base(upper) + 3 : layer ? 26 : 0);
    }
    const focal = lower || upper || layer;
    if (bag) tuck(bag, layer ? layer.x + (layer.w - bag.w) / 2 : right(focal) + 7,
      layer ? base(layer) + 6 : focal.y + focal.h * .30);
    if (shoe) {
      const beside = lower && (outer || lower.h > 80);
      const leftEnd = bag && layer ? base(placed.find((p) => p.slot === "bag")) : layer ? base(layer) : 0;
      const shoeY = layer ? Math.max(leftEnd + 5, base(focal) - shoe.h * 1.25) : base(focal) - shoe.h * .85;
      const shoeX = layer ? layer.x + (layer.w - shoe.w) / 2 : focal.x - shoe.w - 4;
      tuck(shoe, beside ? shoeX : focal.x + (focal.w - shoe.w) * .55,
        beside ? shoeY : base(focal) + 4);
    }
  } else {
    if (bag) add(bag, 0, 0);
    if (shoe) tuck(shoe, bag ? bag.w + 4 : 0, bag ? 12 : 0);
  }
  const anchor = placed.find((p) => p.slot === "outer_layer") || placed[0];
  if (scarf) tuck(scarf, anchor ? anchor.x - scarf.w * .60 : 0, anchor ? base(anchor) + 1 : 0, 6);
  if (belt) {
    const basePiece = placed.find((p) => p.slot === "bottom") || placed[0];
    tuck(belt, basePiece ? right(basePiece) + 6 : 0, basePiece ? basePiece.y + basePiece.h * .40 : 0, 6);
  }
  return placed;
}

export function renderOutfitComposition(items, renderGarment, compact = false) {
  const layout = outfitLayout(items);
  if (!layout.length) return '<div class="ycs-outfit-composition ycs-outfit-composition--empty" aria-hidden="true"></div>';
  const padding = 12;
  const minX = Math.min(...layout.map(({ x }) => x)) - padding;
  const minY = Math.min(...layout.map(({ y }) => y)) - padding;
  const width = Math.max(...layout.map(right)) - minX + padding;
  const height = Math.max(...layout.map(base)) - minY + padding;
  const pct = (value, total) => (100 * value / total).toFixed(3) + "%";
  const pos = (x, y, w, h, canvasW, canvasH) =>
    `left:${pct(x, canvasW)};top:${pct(y, canvasH)};width:${pct(w, canvasW)};height:${pct(h, canvasH)}`;
  const fit = { fitted: true };
  const renderPiece = ({ item, slot, x, y, w, h, shoeW, shoeH, turnedX, turnedY, angle, artW, artH }) => {
    const artwork = slot === "shoe"
      ? `<div class="ycs-outfit-composition__pair"><span class="ycs-outfit-composition__shoe--turned" style="${pos(turnedX, turnedY, shoeW, shoeH, w, h)}">${renderGarment(item, fit)}</span><span style="${pos(4, h - shoeH - 4, shoeW, shoeH, w, h)}">${renderGarment(item, fit)}</span></div>`
      : angle
        ? `<div style="position:absolute;${pos((w - artW) / 2, (h - artH) / 2, artW, artH, w, h)};transform:rotate(${angle}deg)">${renderGarment(item, fit)}</div>`
        : renderGarment(item, fit);
    return `<div class="ycs-outfit-composition__piece ycs-outfit-composition__piece--${slot}" style="${pos(x - minX, y - minY, w, h, width, height)}">${artwork}</div>`;
  };
  return `<div class="ycs-outfit-composition${compact ? " ycs-outfit-composition--compact" : ""}${layout.length === 1 ? " ycs-outfit-composition--single" : ""}" aria-hidden="true"><div class="ycs-outfit-composition__board" style="--board-ratio:${(width / height).toFixed(6)}">${layout.map(renderPiece).join("")}</div></div>`;
}
