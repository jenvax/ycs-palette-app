import test from "node:test";
import assert from "node:assert/strict";
import { buildOutfitPrompt } from "../shopify-theme/assets/ycs-wardrobe-runtime.js";

test("outfit prompts use saved garment styles, every color, item names and notes", () => {
  const prompt = buildOutfitPrompt([
    { itemType: "top", garmentStyle: "sweater", description: "My olive knit", notes: "Short sleeves\nMock neck",
      colors: [{ name: "Olive green", hex: "777b43" }, { colorName: "Ivory", hexCode: "#f0e8d5" }] },
    { itemType: "shoe", garmentStyle: "loafers", description: "Brown work shoes", colors: [{ hex: "#A26436" }] }
  ]);
  assert.equal(prompt.split("\n\n").length, 3);
  assert.match(prompt, /Olive green \(#777B43\), Ivory \(#F0E8D5\) Crew Neck Sweater; Item name: My olive knit; Notes: Short sleeves Mock neck/);
  assert.match(prompt, /#A26436 Loafers; Item name: Brown work shoes/);
  assert.match(prompt, /Include every listed item without substitutions/);
  assert.equal(buildOutfitPrompt([]), "");
});
