import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { garmentLibrary, garmentPatterns, renderGarment, resolveGarmentStyle } from "../shopify-theme/assets/ycs-garments.js";
import { wardrobeResponse } from "../app/services/wardrobes.server.js";
import * as runtime from "../shopify-theme/assets/ycs-wardrobe-runtime.js";

const colors = [{ hex: "#FAF5E3" }, { hex: "#00515B" }, { hex: "#AC3434" }];

test("garment templates have distinct silhouettes, transparent edges and visible ivory", async () => {
  assert.equal(Object.keys(garmentLibrary).length, 69);
  assert.equal(new Set(Object.values(garmentLibrary).map(({ outline }) => outline)).size, 69);
  assert.equal(runtime.resolveGarmentStyle("bag", "zip-crossbody-bag").name, "Zip Crossbody Bag");
  assert.equal(runtime.resolveGarmentStyle("dress_jumpsuit", "square-neck-midi-dress").name, "Square-Neck Midi Dress");
  for (const id of ["slides", "sandals", "block-heel-sandals", "walking-sandals", "flip-flops", "kitten-heels", "espadrilles"]) assert.equal(runtime.resolveGarmentStyle("shoe", id).id, id);
  assert.equal(resolveGarmentStyle("top", "oversized-sweater").id, "oversized-sweater");
  assert.ok(runtime.stylesForCategory("top").some(({ id }) => id === "oversized-sweater"));
  assert.equal(runtime.resolveGarmentStyle("top", "knit-sweater-tank").name, "Knit Sweater Tank");
  for (const style of Object.values(garmentLibrary)) {
    const svg = renderGarment({ itemType: style.category, garmentStyle: style.id, colors: colors.slice(0, 1) });
    const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(data[3], 0, style.id);
    assert.ok(data.some((value, index) => index % info.channels === 3 && value === 255), style.id);
    assert.match(svg, /fill="#FAF5E3"/);
    assert.match(svg, /stroke-opacity="0\.63"/);
  }
});

test("both button shirts are selectable in Tops and Outer Layers", () => {
  for (const category of ["top", "outer_layer"]) {
    assert.equal(runtime.resolveGarmentStyle(category, "linen-button-shirt").name, "Linen Button Shirt");
    assert.ok(runtime.stylesForCategory(category).some(({ id }) => id === "linen-button-shirt"));
    assert.ok(runtime.stylesForCategory(category).some(({ id }) => id === "button-down"));
    assert.equal(resolveGarmentStyle(category, "button-down").id, "button-down");
  }
});

test("patterns render independently and stripes include colors in selection order", async () => {
  const seen = new Set();
  const twoColor = renderGarment({ itemType: "top", garmentStyle: "sweater", colors: colors.slice(0, 2), pattern: "horizontal-stripes" });
  assert.match(twoColor, /fill="#FAF5E3"[\s\S]+fill="#00515B"/);
  for (const pattern of Object.keys(garmentPatterns).filter((id) => id !== "solid")) {
    const svg = renderGarment({ itemType: "top", garmentStyle: "sweater", colors, pattern });
    const [, id] = svg.match(/<pattern id="([^"]+)"/);
    assert.ok(!seen.has(id));
    seen.add(id);
    assert.ok(svg.includes(`fill="url(#${id})"`));
    assert.match(svg, /fill="#FAF5E3"[\s\S]+(?:fill|stroke)="#00515B"[\s\S]+(?:fill|stroke)="#AC3434"/);
    const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(data[3], 0);
  }
});

test("category changes and legacy items use compatible defaults", () => {
  assert.equal(resolveGarmentStyle("bottom", "sweater").id, "pants");
  assert.equal(resolveGarmentStyle("unknown", "constructor").id, "t-shirt");
  assert.equal(resolveGarmentStyle("outer_layer", "jacket").id, "denim-jacket");
  assert.equal(resolveGarmentStyle("shoe", "shoe").id, "shoe");
  for (const [category, id] of Object.entries({ top: "t-shirt", bottom: "pants", dress_jumpsuit: "dress", outer_layer: "blazer", shoe: "shoe", bag: "handbag" })) {
    assert.equal(resolveGarmentStyle(category, undefined).id, id);
  }
  assert.equal(resolveGarmentStyle("shoe", "ankle-boots").name, "Ankle Boots");
  assert.match(renderGarment({ itemType: "shoe", garmentStyle: "ankle-boots" }, { fitted: true }), /viewBox="15 10 82 73"/);
  assert.match(renderGarment({ itemType: "shoe", colors }), /<pattern .*width="100"/);
  const svg = renderGarment({ itemType: "top", garmentStyle: "<script>", colors: [{ hex: '" onload="alert(1)' }], pattern: "constructor" });
  assert.doesNotMatch(svg, /script|onload|<pattern/);
});

test("the storefront bundle pairs the same artwork with a mirrored and turned shoe", () => {
  const boot = { itemType: "shoe", garmentStyle: "ankle-boots", colors };
  const front = runtime.renderGarment(boot, { fitted: true });
  assert.equal(front, renderGarment(boot, { fitted: true }));
  assert.match(front, /fill="#FAF5E3"/);
  const pair = runtime.renderOutfitComposition([boot], runtime.renderGarment);
  assert.match(pair, /shoe--turned/);
  assert.equal(pair.split(front).length - 1, 2);
});

test("full-length bottoms extend below the crotch without stretching the rise", () => {
  for (const id of ["pants", "tailored-trousers", "jeans", "wide-leg-jeans", "skinny-jeans", "leggings"]) {
    const style = runtime.resolveGarmentStyle("bottom", id);
    assert.ok(style.bounds.height >= 115);
    assert.match(style.outline, /50 4[234](?=\D|$)/);
    assert.doesNotMatch(runtime.renderGarment({ itemType: "bottom", garmentStyle: id }, { fitted: true }), /<g transform="scale/);
  }
  for (const id of ["shorts", "skirt"]) assert.equal(runtime.resolveGarmentStyle("bottom", id).viewBox, "0 0 100 100");
  for (const id of ["duster", "open-cardigan", "shearling-jacket", "fuzzy-jacket", "peacoat"]) {
    assert.equal(runtime.resolveGarmentStyle("outer_layer", id).id, id);
  }
  const jumpsuit = runtime.resolveGarmentStyle("dress_jumpsuit", "jumpsuit");
  assert.equal(jumpsuit.name, "Wide-Leg Jumpsuit");
  assert.match(jumpsuit.outline, /51 149L50 60L49 149/);
  assert.ok(jumpsuit.bounds.y + jumpsuit.bounds.height > 149);
});

test("wardrobe writes round-trip garment choices, primary color and existing palette metadata", async (t) => {
  const originalBase = process.env.AIRTABLE_BASE_ID;
  const originalToken = process.env.AIRTABLE_TOKEN;
  process.env.AIRTABLE_BASE_ID = "test";
  process.env.AIRTABLE_TOKEN = "test";
  t.after(() => {
    if (originalBase === undefined) delete process.env.AIRTABLE_BASE_ID;
    else process.env.AIRTABLE_BASE_ID = originalBase;
    if (originalToken === undefined) delete process.env.AIRTABLE_TOKEN;
    else process.env.AIRTABLE_TOKEN = originalToken;
  });
  const paletteColor = { id: "old-color", name: "Ivory", ...colors[0], paletteCode: "CCL", paletteColorId: "recColor" };
  const legacy = { id: "recLegacy", fields: { RecordType: "item", ItemId: "old", WardrobeId: "own", ItemType: "top", ColorsJson: JSON.stringify([paletteColor, colors[1]]) } };
  const wardrobe = { id: "recWardrobe", fields: { RecordType: "wardrobe", WardrobeId: "own", WardrobeName: "My wardrobe" } };
  const second = { id: "recSecond", fields: { RecordType: "wardrobe", WardrobeId: "second", WardrobeName: "Second wardrobe" } };
  const records = [wardrobe, legacy, second];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const target = new URL(url);
    if (target.pathname.includes("/meta/")) return Response.json({ tables: [] });
    if (options.method === "POST") {
      const record = { id: `recNew${records.length}`, ...JSON.parse(options.body) };
      records.push(record);
      return Response.json(record);
    }
    if (options.method === "PATCH") {
      const payload = JSON.parse(options.body);
      if (payload.records) {
        assert.ok(payload.records.length <= 10);
        return Response.json({ records: payload.records.map(({ id, fields }) => {
          const record = records.find((entry) => entry.id === id);
          Object.assign(record.fields, fields);
          return record;
        }) });
      }
      const record = records.find((entry) => target.pathname.endsWith("/" + entry.id));
      Object.assign(record.fields, payload.fields);
      return Response.json(record);
    }
    const formula = target.searchParams.get("filterByFormula");
    assert.ok(formula.includes('{OwnerCustomerId}="admin"'));
    const id = formula.match(/\{ItemId\}="([^"]+)"/)?.[1];
    if (id) return Response.json({ records: records.filter((record) => record.fields.ItemId === id) });
    if (formula.includes('{RecordType}="wardrobe"')) return Response.json({ records: [wardrobe, second].filter(({ fields }) => formula.includes(`{WardrobeId}="${fields.WardrobeId}"`)) });
    return Response.json({ records });
  });
  const get = () => wardrobeResponse(new Request("https://example.test"), "admin").then((r) => r.json());
  const save = (body, options) => wardrobeResponse(new Request("https://example.test", { method: "POST", body: JSON.stringify(body) }), "admin", undefined, options);
  const initial = (await get()).wardrobes[0].items[0];
  assert.equal(initial.garmentStyle, "t-shirt");
  assert.equal(initial.pattern, "color-block");
  assert.equal(initial.patternScale, "medium");
  const body = { wardrobeId: "own", description: "Striped sweater", itemType: "top", garmentStyle: "sweater", pattern: "horizontal-stripes", patternScale: "large", colors: [{ name: "Teal", ...colors[1] }, paletteColor] };
  const created = await save({ ...body, action: "createItem", wishlist: true, notes: "Look for a wool blend." });
  assert.equal(created.status, 200);
  const { item } = await created.json();
  assert.equal(item.wishlist, true);
  assert.equal(item.notes, "Look for a wool blend.");
  assert.equal(item.garmentStyle, "sweater");
  assert.equal(item.patternScale, "large");
  assert.match(renderGarment(item), /patternTransform="scale\(1.5\)"/);
  assert.equal(item.colors[0].hex, "#00515B");
  assert.equal(item.colors[1].paletteColorId, "recColor");
  const typed = await save({ ...body, action: "createItem", colorIdentityVersion: 2, savePersonalColors: true,
    colors: [paletteColor, { ...paletteColor, paletteColorId: "recSecondIvory" }] }, {
    validatePalette: async (color) => {
      assert.equal(color.paletteCode, "CCL");
      return { name: "Verified Ivory", hex: color.hex, paletteCode: color.paletteCode, paletteColorId: color.paletteColorId };
    }
  });
  assert.equal(typed.status, 200);
  const typedItem = (await typed.json()).item;
  assert.deepEqual(typedItem.colors.map(({ paletteColorId, identityKind, name }) => [paletteColorId, identityKind, name]), [
    ["recColor", "palette", "Verified Ivory"], ["recSecondIvory", "palette", "Verified Ivory"]
  ]);
  assert.equal((await save({ ...body, action: "createItem", colorIdentityVersion: 2 }, {
    validatePalette: async () => { throw Object.assign(new Error("Palette not owned"), { status: 403 }); }
  })).status, 403);
  assert.equal((await save({ ...body, action: "updateItem", itemId: item.id, wardrobeId: "another" })).status, 404);
  const assignment = { ...body, action: "updateItem", itemId: item.id, description: "Shared sweater" };
  assert.equal((await save({ ...assignment, addToWardrobeIds: ["second", "missing"] })).status, 404);
  assert.equal(records.find(({ fields }) => fields.ItemId === item.id).fields.Description, item.description);
  const assigned = await save({ ...assignment, addToWardrobeIds: ["second", "second"] });
  assert.equal(assigned.status, 200);
  const shared = (await assigned.json()).wardrobe.items.find(({ id }) => id === item.id);
  assert.deepEqual(shared.wardrobeIds, ["own", "second"]);
  assert.equal(shared.description, "Shared sweater");
  assert.equal(records.filter(({ fields }) => fields.ItemId === item.id).length, 1);
  const updated = await save({ ...body, action: "updateItem", wardrobeId: "second", itemId: item.id, itemType: "outer_layer", colors: [paletteColor] });
  assert.equal(updated.status, 200);
  const reloaded = (await get()).wardrobes[0].items.find((entry) => entry.id === item.id);
  assert.equal(reloaded.garmentStyle, "blazer");
  assert.equal(reloaded.wishlist, true);
  assert.equal(reloaded.notes, item.notes);
  assert.equal(reloaded.pattern, "horizontal-stripes");
  assert.equal(reloaded.patternScale, "large");
  assert.equal(reloaded.colors[0].paletteColorId, "recColor");
  assert.doesNotMatch(renderGarment(reloaded), /<pattern/);
  const loose = await save({ ...body, action: "createItem", wardrobeId: "" });
  assert.equal(loose.status, 200);
  const looseId = (await loose.json()).item.id;
  assert.ok((await get()).unassignedItems.some(({ id }) => id === looseId));
  const unassigned = await save({ ...assignment, wardrobeIds: [] });
  assert.equal(unassigned.status, 200);
  assert.ok((await get()).unassignedItems.some(({ id }) => id === item.id));
  const reassigned = await save({ ...assignment, wardrobeId: "", wardrobeIds: ["second"] });
  assert.equal(reassigned.status, 200);
  assert.deepEqual((await reassigned.json()).item.wardrobeIds, ["second"]);
  const after = (await get()).wardrobes;
  assert.ok(!after.find(({ id }) => id === "own").items.some(({ id }) => id === item.id));
  assert.equal(after.find(({ id }) => id === "second").items[0].id, item.id);
  const bulk = { action: "bulkAssignItems", itemIds: [item.id, looseId, looseId] };
  const numRecords = records.length;
  assert.equal((await save({ ...bulk, itemIds: [looseId, "unknown"], newWardrobeName: "No writes" })).status, 404);
  assert.equal(records.length, numRecords);
  assert.equal((await save({ ...bulk, targetWardrobeId: "unknown" })).status, 404);
  const existingResult = await save({ ...bulk, targetWardrobeId: "second" });
  assert.equal(existingResult.status, 200);
  assert.deepEqual(new Set((await existingResult.json()).wardrobes.find(({ id }) => id === "second").items.map(({ id }) => id)),
    new Set([item.id, looseId]));
  const newResult = await save({ ...bulk, newWardrobeName: "Travel" });
  assert.equal(newResult.status, 200);
  const catalog = await newResult.json();
  assert.equal(catalog.wardrobeName, "Travel");
  assert.equal(catalog.unassignedItems.length, 0);
  assert.deepEqual(new Set(catalog.wardrobes.find(({ name }) => name === "Travel").items.map(({ id }) => id)),
    new Set([item.id, looseId]));
  assert.equal(records.filter(({ fields }) => fields.RecordType === "item").length, 4);
});
