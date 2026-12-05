import { flats, garmentBounds, masters, textileTile } from "./ycs-garment-artwork.js";

const solidOnly = new Set(["ankle-boots", "tall-boots", "pumps", "sandals", "block-heel-sandals", "walking-sandals", "flip-flops", "slides", "kitten-heels", "belt"]);
const depthPanels = {
  "v-neck-sweater": "M33 44Q37 62 35 78L32 78Q34 60 33 44Z",
  blazer: "M41 32L37 38L50 58L43 54L34 39L37 34Z M59 32L63 38L50 58L57 54L66 39L63 34Z",
  coat: "M36 35L50 56V94L45 94L46 56Z",
  "wide-leg-jeans": "M50 44.8L46 127.6H41Q44 70 50 44.8Z M50 44.8Q57 80.8 58 129.4L53 127.6Z",
  "wrap-dress": "M62 45L49 56L39 88L44 89L54 58L64 49Z",
  "leather-jacket": "M30 32L42 34L38 42L52 53L48 55L34 45L38 36L29 35Z M61 31L67 39L49 82L46 82L62 40L56 33Z",
  "denim-jacket": "M29 41H43V45L36 48L29 45Z M57 41H71V45L64 48L57 45Z",
  loafers: "M70 67Q81 63 93 62L92 76H70Z",
  shoe: "M7 62Q23 66 54 65Q82 65 95 60L94 66Q81 72 57 71L8 69Z",
  "tote-bag": "M18 49L17 83L23 84L23 50Z M82 49L83 83L77 84L77 50Z",
  "zip-crossbody-bag": "M84 31L91 34Q94 38 92 45L86 77Q84 88 70 91Q77 86 79 75L85 37Z"
};
export const garmentLibrary = Object.freeze(Object.fromEntries(flats.map(
  ([category, id, name, outline, details]) => {
    const master = masters[id === "ankle-boots" ? "shoe" : id];
    const art = !outline || outline === "master" ? master : {
      viewBox: "0 0 100 100", outline, details, layers: { shade: depthPanels[id] }
    };
    const [x, y, right, bottom] = garmentBounds[id];
    const bounds = Object.freeze({ x, y, width: right - x, height: bottom - y });
    const viewBox = bottom > 100 ? `0 0 100 ${bottom + 1}` : art.viewBox;
    return [id, Object.freeze({ ...art, viewBox, id, name, category, bounds, patternTile: textileTile,
      patterned: !solidOnly.has(id) })];
  }
)));

const legacyAliases = Object.freeze({ jacket: "denim-jacket" });
const defaults = Object.freeze({ top: "t-shirt", outer_layer: "blazer", bottom: "pants",
  dress_jumpsuit: "dress", shoe: "shoe", bag: "handbag" });

export const garmentPatterns = Object.freeze({
  solid: "Solid",
  "horizontal-stripes": "Horizontal Stripes",
  "vertical-stripes": "Vertical Stripes",
  "color-block": "Color Block",
  checks: "Checks",
  "polka-dots": "Polka Dots",
  "abstract-print": "Abstract Print"
});

export const garmentPatternScales = Object.freeze({ small: .65, medium: 1, large: 1.5 });
export function resolvePatternScale(value) {
  return Object.hasOwn(garmentPatternScales, value) ? value : "medium";
}
export function hasPatternScale(pattern) {
  return Object.hasOwn(garmentPatterns, pattern) && pattern !== "solid" && pattern !== "color-block";
}

function matchesCategory(style, category) {
  return style.category === category ||
    (category === "outer_layer" && (style.id === "button-down" || style.id === "linen-button-shirt"));
}

export function stylesForCategory(category) {
  return Object.values(garmentLibrary).filter((style) => matchesCategory(style, category));
}

export function resolveGarmentStyle(category, style) {
  const key = Object.hasOwn(legacyAliases, style) ? legacyAliases[style] : style;
  return (Object.hasOwn(garmentLibrary, key) && matchesCategory(garmentLibrary[key], category))
    ? garmentLibrary[key]
    : garmentLibrary[Object.hasOwn(defaults, category) ? defaults[category] : "t-shirt"];
}

function patternTile(pattern, colors, height) {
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
    return [height, colors.map((color, index) => rect(0, index * height / colors.length, height, height / colors.length, color)).join("")];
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

export function renderGarment(item, { fitted = false } = {}) {
  const style = resolveGarmentStyle(item.itemType, item.garmentStyle);
  if (!fitted) return renderGarmentArtwork(item, style);
  const { x, y, width, height } = style.bounds;
  return renderGarmentArtwork(item, { ...style, viewBox: `${x} ${y} ${width} ${height}` });
}

// Artwork definitions must be application-owned, never wardrobe record data.
export function renderGarmentArtwork({ colors = [], pattern, patternScale }, style) {
  const fills = colors.map((color) => String(color?.hex || color?.hexCode || "").trim())
    .filter((hex) => /^#?[0-9a-f]{6}$/i.test(hex))
    .map((hex) => "#" + hex.replace(/^#/, ""));
  const effectivePattern = fills.length < 2 || style.patterned === false ? "solid"
    : Object.hasOwn(garmentPatterns, pattern) ? pattern : "color-block";
  let fill = fills[0] || "#D8D3E3";
  let defs = "";
  if (effectivePattern !== "solid") {
    const id = `ycs-garment-fill-${++renderId}`;
    const height = Math.max(100, (style.bounds?.y || 0) + (style.bounds?.height || 0));
    const [size, tile] = style.patternTile?.(effectivePattern, fills) || patternTile(effectivePattern, fills, height);
    const scale = style.layers && hasPatternScale(effectivePattern)
      ? garmentPatternScales[resolvePatternScale(patternScale)] : 1;
    const backing = style.layers ? `<rect width="${size}" height="${size}" fill="${fill}"/>` : "";
    const transform = Number.isFinite(scale) && scale !== 1 ? ` patternTransform="scale(${scale})"` : "";
    defs = `<defs><pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse"${transform}>${backing}${tile}</pattern></defs>`;
    fill = `url(#${id})`;
  }
  if (style.layers) {
    const lightness = (hex) => [1, 3, 5].reduce((sum, offset, index) => {
      const s = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return sum + (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][index];
    }, 0);
    const values = (effectivePattern === "solid" ? [fills[0] || "#D8D3E3"] : fills).map(lightness);
    const darkFabric = values[0] < .18;
    const mixed = Math.min(...values) < .18 && Math.max(...values) >= .18;
    const ink = darkFabric ? "#fff4e9" : "#231b21";
    const line = (d, color, opacity, width) => d ? `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>` : "";
    const seams = (d, width, opacity) => (mixed ? line(d, darkFabric ? "#231b21" : "#fff4e9", .66, width + .57) : "") + line(d, ink, opacity, width);
    const tone = (d, color, opacity) => d ? `<path d="${d}" fill="${color}" fill-opacity="${opacity}"/>` : "";
    const paths = `<path d="${style.outline}" fill="${fill}" fill-rule="evenodd"/>${tone(style.layers.shade, darkFabric ? "#ebe1df" : "#2c2027", .055)}${seams(style.layers.accents, .72, .64)}${seams(style.details, .57, .52)}${line(style.outline, "#2a2329", .63, .88)}`;
    return `<svg class="ycs-garment" viewBox="${style.viewBox}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${defs}${paths}</svg>`;
  }
  return `<svg class="ycs-garment" viewBox="${style.viewBox}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${defs}<path d="${style.outline}" fill="${fill}" fill-rule="evenodd" stroke="#4A4252" stroke-opacity=".65" stroke-width="1.25" stroke-linejoin="round"/><path d="${style.details}" fill="none" stroke="#42394A" stroke-opacity=".48" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
