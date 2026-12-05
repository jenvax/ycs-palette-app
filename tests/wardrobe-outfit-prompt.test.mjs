import test from "node:test";
import assert from "node:assert/strict";
import { buildOutfitPrompt, outfitPromptStyles, splitOutfitProductNotes } from "../shopify-theme/assets/ycs-wardrobe-runtime.js";

test("temporary body-profile prompt uses the fixed profile and real outfit data", () => {
  const prompt = buildOutfitPrompt([{ itemType: "top", garmentStyle: "tank-top", description: "My tank",
    colors: [{ name: "Midnight", hex: "#002F4C" }], notes: "Ribbed. https://shop.example/tank" }], { style: "body-profile" });
  assert.match(prompt, /full-length fashion editorial photograph/);
  assert.match(prompt, /5 feet 5 inches.*145 pounds.*US 8.*Pear-shaped/s);
  assert.match(prompt, /Product Reference Accuracy.*Garment Fit and Styling.*Outfit Items.*Photography and Composition/s);
  assert.match(prompt, /Midnight \(#002F4C\) Tank Top\nCategory: Tops\nItem name: My tank\nNotes: Ribbed\.\nProduct Reference URL: https:\/\/shop\.example\/tank/);
});

test("outfit prompts use saved garment styles, every color, item names and notes", () => {
  const prompt = buildOutfitPrompt([
    { itemType: "top", garmentStyle: "sweater", description: "My olive knit", notes: "Short sleeves\nMock neck",
      colors: [{ name: "Olive green", hex: "777b43" }, { colorName: "Ivory", hexCode: "#f0e8d5" }] },
    { itemType: "shoe", garmentStyle: "loafers", description: "Brown work shoes", colors: [{ hex: "#A26436" }] }
  ]);
  assert.match(prompt, /Olive green \(#777B43\), Ivory \(#F0E8D5\) Crew Neck Sweater\nCategory: Tops\nItem name: My olive knit\nNotes: Short sleeves Mock neck/);
  assert.match(prompt, /#A26436 Loafers\nCategory: Shoes\nItem name: Brown work shoes/);
  assert.match(prompt, /Include every listed item without substitutions/);
  assert.doesNotMatch(prompt, /open each provided|Product Reference URL/);
  assert.equal(buildOutfitPrompt([]), "");
});

test("extracts independent HTTP(S) links without losing descriptive notes or URL punctuation", () => {
  assert.deepEqual(splitOutfitProductNotes("Rib-knit (https://shop.example/a(blue)?size=8&color=olive). See http://store.example/b, matte finish."),
    { notes: "Rib-knit. See, matte finish.", urls: ["https://shop.example/a(blue)?size=8&color=olive", "http://store.example/b"] });
  assert.deepEqual(splitOutfitProductNotes("https://[invalid] https://"), { notes: "https://[invalid] https://", urls: [] });
  assert.deepEqual(splitOutfitProductNotes("https://shop.example/item"), { notes: "", urls: ["https://shop.example/item"] });
});

test("product references are local to each item and take priority over conflicting generic designs", () => {
  const dress = { itemType: "dress_jumpsuit", garmentStyle: "maxi-dress", description: "Olive midi",
    colors: [{ name: "Tea Leaves", hex: "595000" }], notes: "Square neckline. https://shop.example/midi" };
  const shoes = { itemType: "shoe", garmentStyle: "loafers", notes: "https://shop.example/shoes https://shop.example/alternate" };
  const single = buildOutfitPrompt([dress]);
  assert.equal(single.match(/Product Reference URL:/g).length, 1);
  const prompt = buildOutfitPrompt([null, dress, shoes, {}]);
  assert.ok(prompt.indexOf("prioritize the actual product design") < prompt.indexOf("Tea Leaves"));
  assert.match(prompt, /Tea Leaves \(#595000\) Maxi Dress\nCategory: Dresses & Jumpsuits\nItem name: Olive midi\nNotes: Square neckline\.\nProduct Reference URL: https:\/\/shop\.example\/midi/);
  assert.match(prompt, /Loafers\nCategory: Shoes\nProduct Reference URL: https:\/\/shop\.example\/shoes\nProduct Reference URL: https:\/\/shop\.example\/alternate/);
  assert.equal(prompt.match(/https:\/\/shop\.example\/midi/g).length, 1);
});

test("all visualization styles share references and color instructions", () => {
  const items = [{ itemType: "top", notes: "https://shop.example/item", colors: [{ hex: "#801010" }] }];
  const instructions = { "flat-lay": /natural fabric placement/, model: /complete outfit worn by the model/, "style-board": /coordinating color swatches/ };
  for (const { id } of outfitPromptStyles) {
    const prompt = buildOutfitPrompt(items, { style: id, modelAppearance: "Tall model with short hair" });
    assert.match(prompt, instructions[id]);
    assert.match(prompt, /Product Reference URL: https:\/\/shop\.example\/item/);
    assert.match(prompt, /color-neutral natural daylight/);
    assert.match(prompt, /#801010/);
    assert.equal(prompt.includes("Tall model with short hair"), id === "model");
  }
});
