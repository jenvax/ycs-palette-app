import { resolveGarmentStyle } from "./ycs-garments.js";
import { normalizeWardrobeHex } from "./ycs-wardrobe-colors.js";

const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

export function buildOutfitPrompt(items) {
  if (!items.length) return "";
  const lines = items.map((item) => {
    const colors = (item.colors || []).map((color) => {
      const hex = normalizeWardrobeHex(color.hex || color.hexCode);
      const name = oneLine(color.name || color.colorName);
      return name && hex && name.toUpperCase() !== hex ? `${name} (${hex})` : hex || name;
    }).filter(Boolean).join(", ");
    const style = resolveGarmentStyle(item.itemType, item.garmentStyle).name;
    const name = oneLine(item.description);
    const notes = oneLine(item.notes);
    return [`${colors ? colors + " " : ""}${style}`, name && `Item name: ${name}`, notes && `Notes: ${notes}`].filter(Boolean).join("; ");
  });
  return [
    "Create a photorealistic fashion editorial flat lay of the following outfit.",
    lines.join("\n"),
    "Use soft natural daylight, realistic fabric textures and a clean neutral background. Preserve the specified colors as closely as possible. Include every listed item without substitutions or additional garments. Create a polished portrait-oriented fashion image with no logos or watermarks."
  ].join("\n\n");
}
