// Technical flats share a 100 × 100 coordinate system. All paths are application-owned.
const top = "M37 18 24 22 8 39 23 52 31 44 29 84 Q50 88 71 84 L69 44 77 52 92 39 76 22 63 18 Q50 32 37 18Z";
const longTop = "M37 16 21 22 10 70 23 74 33 43 30 84 Q50 88 70 84 L67 43 77 74 90 70 79 22 63 16 Q50 32 37 16Z";
const jacket = "M39 13 23 20 11 74 24 78 33 42 31 86 69 86 67 42 76 78 89 74 77 20 61 13 50 27Z";
const pants = "M30 13 H70 L74 44 72 90 H55 L50 51 45 90 H28 L26 44Z";

const definitions = [
  ["top", "t-shirt", "T-shirt", top, "M36 20 Q50 39 64 20 M12 40 24 48 M88 40 76 48 M30 80 Q50 84 70 80"],
  ["top", "tank-top", "Tank top", "M28 16 H39 Q40 36 50 36 Q60 36 61 16 H72 Q68 37 77 48 L72 86 Q50 90 28 86 L23 48 Q32 37 28 16Z", "M31 18 Q34 40 27 49 M69 18 Q66 40 73 49 M29 82 Q50 86 71 82"],
  ["top", "sweater", "Sweater", longTop, "M37 18 Q50 39 63 18 M13 65 24 68 M76 68 87 65 M31 78 Q50 82 69 78"],
  ["top", "button-down", "Button-down shirt", jacket, "M39 14 34 31 46 26 50 33 54 26 66 31 61 14 M50 33 V85 M57 43 H65 V53 H57Z M49 44 H51 M49 55 H51 M49 66 H51"],
  ["top", "blouse", "Blouse", "M40 17 25 20 Q14 24 12 44 L19 56 28 52 33 41 29 82 Q50 93 71 82 L67 41 72 52 81 56 88 44 Q86 24 75 20 L60 17 Q50 43 40 17Z", "M39 20 Q50 49 61 20 M19 49 27 47 M73 47 81 49"],
  ["outer_layer", "blazer", "Blazer", jacket, "M39 14 32 30 41 34 37 42 50 58 63 42 59 34 68 30 61 14 M50 57 V86 M35 65 H44 M56 65 H65 M49 69 H52"],
  ["outer_layer", "cardigan", "Cardigan", longTop, "M37 17 50 43 63 17 M50 43 V86 M48 48 H52 M48 59 H52 M48 70 H52 M31 79 H69"],
  ["outer_layer", "jacket", "Jacket", jacket, "M39 14 36 32 50 27 64 32 61 14 M50 28 V85 M34 45 H46 M54 45 H66 M33 78 H67"],
  ["outer_layer", "coat", "Coat", "M39 10 24 17 12 68 24 72 32 42 27 93 Q50 96 73 93 L68 42 76 72 88 68 76 17 61 10 50 23Z", "M39 11 32 28 43 35 39 43 50 58 61 43 57 35 68 28 61 11 M50 58 V94 M34 67 43 62 M66 67 57 62 M48 70 H52 M48 81 H52"],
  ["bottom", "pants", "Pants", pants, "M30 21 H70 M34 22 39 34 M66 22 61 34 M50 22 V44 M36 42 35 86 M64 42 65 86"],
  ["bottom", "jeans", "Jeans", pants, "M30 21 H70 M34 22 Q34 36 45 37 M66 22 Q66 36 55 37 M50 22 V39 Q50 45 46 45 M30 84 H45 M55 84 H70"],
  ["bottom", "shorts", "Shorts", "M29 24 H71 L76 70 55 74 50 51 45 74 24 70Z", "M29 31 H71 M33 34 40 44 M67 34 60 44 M50 31 V48 M26 65 44 69 M56 69 74 65"],
  ["bottom", "skirt", "Skirt", "M32 23 H68 L81 79 Q50 88 19 79Z", "M30 31 H70 M40 33 34 78 M60 33 66 78 M22 75 Q50 83 78 75"],
  ["dress_jumpsuit", "dress", "Dress", "M32 9 H41 Q44 24 50 24 Q56 24 59 9 H68 L70 29 62 40 79 88 Q50 97 21 88 L38 40 30 29Z", "M38 40 Q50 44 62 40 M42 44 36 85 M58 44 64 85 M25 84 Q50 92 75 84"],
  ["shoe", "shoe", "Shoe", "M15 67 Q28 60 35 47 L43 34 52 35 59 50 Q70 58 82 60 93 63 93 72 L90 79 H15 Q8 76 15 67Z", "M13 72 Q45 74 92 71 M38 48 55 51 M35 53 50 56 M31 58 46 61"],
  ["bag", "handbag", "Handbag", "M22 39 H78 L85 82 Q50 89 15 82Z M32 39 V29 A18 18 0 0 1 68 29 V39 H62 V29 A12 12 0 0 0 38 29 V39Z", "M22 46 Q50 63 78 46 M46 53 H54 V60 H46Z M20 78 Q50 84 80 78"],
  ["bag", "scarf", "Scarf", "M22 25 Q49 11 74 24 L77 38 69 42 78 79 60 86 48 44 43 45 33 82 15 77 27 40 20 39Z", "M24 30 Q49 20 74 29 M27 40 Q46 47 69 42 M18 72 34 77 M61 80 76 74"]
];

export const garmentLibrary = Object.freeze(Object.fromEntries(definitions.map(
  ([category, id, name, outline, details]) => [id, Object.freeze({ id, name, category, viewBox: "0 0 100 100", outline, details })]
)));

export const garmentPatterns = Object.freeze({
  solid: "Solid",
  "horizontal-stripes": "Horizontal Stripes",
  "vertical-stripes": "Vertical Stripes",
  "color-block": "Color Block",
  checks: "Checks",
  "polka-dots": "Polka Dots",
  "abstract-print": "Abstract Print"
});

export function stylesForCategory(category) {
  return Object.values(garmentLibrary).filter((style) => style.category === category);
}

export function resolveGarmentStyle(category, style) {
  return (Object.hasOwn(garmentLibrary, style) && garmentLibrary[style].category === category)
    ? garmentLibrary[style]
    : stylesForCategory(category)[0] || garmentLibrary["t-shirt"];
}

function patternTile(pattern, colors) {
  const [base, accent] = colors;
  const rect = (x, y, width, height, fill) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
  const circle = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  if (pattern === "horizontal-stripes" || pattern === "vertical-stripes") {
    const size = Math.min(48, 8 * colors.length);
    const band = size / colors.length;
    return [size, colors.map((color, index) => pattern === "horizontal-stripes"
      ? rect(0, index * band, size, band, color)
      : rect(index * band, 0, band, size, color)).join("")];
  }
  if (pattern === "color-block") {
    return [100, colors.map((color, index) => rect(0, index * 100 / colors.length, 100, 100 / colors.length, color)).join("")];
  }
  if (pattern === "checks") {
    return [20, rect(0, 0, 20, 20, base) + rect(0, 0, 10, 10, accent) +
      rect(10, 10, 10, 10, accent) + (colors[2] ? rect(10, 0, 10, 10, colors[2]) : "")];
  }
  if (pattern === "polka-dots") {
    return [18, rect(0, 0, 18, 18, base) + circle(4.5, 4.5, 2.4, accent) +
      circle(13.5, 13.5, 2.4, colors[2] || accent)];
  }
  return [25, rect(0, 0, 25, 25, base) +
    `<path d="M2 3 Q10 0 13 8 Q5 15 2 3ZM13 18 Q20 10 24 17 L21 23Z" fill="${accent}"/>` +
    circle(6, 20, 2.5, colors[2] || accent)];
}

let renderId = 0;

export function renderGarment({ itemType, garmentStyle, colors = [], pattern }) {
  const style = resolveGarmentStyle(itemType, garmentStyle);
  const fills = colors.map((color) => String(color?.hex || color?.hexCode || "").trim())
    .filter((hex) => /^#?[0-9a-f]{6}$/i.test(hex))
    .map((hex) => "#" + hex.replace(/^#/, ""));
  const effectivePattern = fills.length < 2 ? "solid"
    : Object.hasOwn(garmentPatterns, pattern) ? pattern : "color-block";
  let fill = fills[0] || "#D8D3E3";
  let defs = "";
  if (effectivePattern !== "solid") {
    const id = `ycs-garment-fill-${++renderId}`;
    const [size, tile] = patternTile(effectivePattern, fills);
    defs = `<defs><pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${tile}</pattern></defs>`;
    fill = `url(#${id})`;
  }
  return `<svg class="ycs-garment" viewBox="${style.viewBox}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${defs}<path d="${style.outline}" fill="${fill}" fill-rule="evenodd" stroke="#4A4252" stroke-opacity=".65" stroke-width="1.25" stroke-linejoin="round"/><path d="${style.details}" fill="none" stroke="#42394A" stroke-opacity=".48" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
