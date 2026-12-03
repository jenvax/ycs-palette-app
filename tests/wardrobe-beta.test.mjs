import assert from "node:assert/strict";
import test from "node:test";
import { requireWardrobeBeta, wardrobePrivateHeaders } from "../app/services/wardrobe-beta.server.js";
import { filterWardrobeItems, normalizeWardrobeHex, orderWardrobeColors } from "../shopify-theme/assets/ycs-wardrobe-colors.js";
import { outfitLayout } from "../shopify-theme/assets/ycs-outfit-composition.js";

test("wardrobe access requires a verified customer and one exact eligible tag", () => {
  assert.throws(() => requireWardrobeBeta(null), { status: 401 });
  assert.throws(() => requireWardrobeBeta({ tags: ["YCS_ADMIN"] }), { status: 401 });
  for (const tags of [[], ["CCL"], ["YCSMEMBER"], ["TRADE"], ["YCSMEMBER_CERTIFICATION"], ["WARDROBE_BUILDER_TRIAL"], ["FAKE,YCS_ADMIN"], ["YCS_ADMINISTRATOR"]]) {
    assert.throws(() => requireWardrobeBeta({ id: "1", tags, isAdmin: true }), { status: 403 });
  }
  assert.equal(requireWardrobeBeta({ id: "2", tags: ["ycs_admin"] }).id, "2");
  assert.equal(requireWardrobeBeta({ id: "3", tags: [" wardrobe_builder "] }).id, "3");
  assert.match(wardrobePrivateHeaders["Cache-Control"], /private, no-store/);
});

test("wardrobe color filtering uses exact normalized OR matching across all colors", () => {
  const items = [{ colors: [{ hex: "#FFFFFF" }, { hexCode: " aa781e " }] },
    { colors: [{ hex: "#AA781D" }] }, { colors: [{ hex: "005258" }] }];
  const keys = new Set(["#AA781E", "#005258"]);
  assert.deepEqual(filterWardrobeItems(items, keys), [items[0], items[2]]);
  assert.equal(filterWardrobeItems(items, new Set()), items);
  assert.deepEqual(filterWardrobeItems(items, new Set(["#000000"])), []);
  assert.equal(normalizeWardrobeHex("aa781e"), "#AA781E");
  assert.equal(normalizeWardrobeHex("bad"), "");
  assert.equal(orderWardrobeColors([{ hex: "#AA781E" }, { hex: "#FFFFFF" }])[0].hex, "#FFFFFF");
});

test("outfit layouts place handbags, belts and scarves together without slot collisions", () => {
  const pieces = ["top", "bottom", "dress_jumpsuit", "outer_layer", "shoe", "bag", "scarf", "belt"]
    .map((slot) => ({ itemType: ["belt", "scarf"].includes(slot) ? "bag" : slot, garmentStyle: slot }));
  for (let mask = 1; mask < 2 ** pieces.length; mask++) {
    const items = pieces.filter((_, i) => mask & (1 << i));
    const layout = outfitLayout(items);
    assert.equal(layout.length, items.length);
    for (const [index, a] of layout.entries()) {
      for (const b of layout.slice(index + 1)) {
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 2.01 || overlapY <= 2.01, JSON.stringify(items));
      }
    }
    assert.deepEqual(layout, outfitLayout(items));
  }
});

test("styling board preserves garment aspect ratios and longer trouser and coat proportions", () => {
  const layout = outfitLayout([
    { itemType: "top", garmentStyle: "v-neck-sweater" },
    { itemType: "bottom", garmentStyle: "pants" },
    { itemType: "outer_layer", garmentStyle: "coat" },
    { itemType: "shoe", garmentStyle: "ankle-boots" },
    { itemType: "bag" }
  ]);
  const bySlot = Object.fromEntries(layout.map((piece) => [piece.slot, piece]));
  assert.ok(bySlot.bottom.artH > bySlot.top.artH * 1.35);
  assert.ok(bySlot.outer_layer.h > bySlot.top.h * 1.5);
  assert.ok(bySlot.shoe.shoeH < bySlot.bottom.h * .4);
  assert.ok(bySlot.shoe.w < bySlot.shoe.shoeW * 2);
  assert.ok(bySlot.shoe.h - bySlot.shoe.shoeH - 4 - bySlot.shoe.turnedY > bySlot.shoe.shoeH * .4);
  assert.ok(bySlot.bag.y >= bySlot.outer_layer.y + bySlot.outer_layer.h);
  assert.ok(bySlot.bag.x + bySlot.bag.w <= bySlot.bottom.x);
});
