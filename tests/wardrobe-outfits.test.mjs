import assert from "node:assert/strict";
import test from "node:test";
import { wardrobeResponse } from "../app/services/wardrobes.server.js";
import { outfitLayout, renderOutfitComposition } from "../shopify-theme/assets/ycs-outfit-composition.js";
import { renderGarment } from "../shopify-theme/assets/ycs-garments.js";

const types = ["top", "bottom", "dress_jumpsuit", "outer_layer", "shoe", "bag"];

test("every supported outfit combination has nonoverlapping slots and distinct SVG pattern IDs", () => {
  for (let mask = 1; mask < 2 ** types.length; mask++) {
    const items = types.filter((_, index) => mask & (1 << index))
      .map((itemType) => ({ itemType, colors: [{ hex: "#FFFFFF" }, { hex: "#00515B" }], pattern: "checks" }));
    assert.equal(outfitLayout(items).length, items.length);
    const html = renderGarment(items[0]) + renderOutfitComposition(items, renderGarment);
    const ids = [...html.matchAll(/<pattern id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, items.length + 1 + Number(items.some(({ itemType }) => itemType === "shoe")));
    assert.equal(new Set(ids).size, ids.length);
  }
  assert.match(renderOutfitComposition([], renderGarment), /--empty/);
});

test("outfit CRUD, copy, owner isolation, live garment edits and removed references", async (t) => {
  const previous = { AIRTABLE_BASE_ID: process.env.AIRTABLE_BASE_ID, AIRTABLE_TOKEN: process.env.AIRTABLE_TOKEN };
  Object.assign(process.env, { AIRTABLE_BASE_ID: "test", AIRTABLE_TOKEN: "test" });
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(console, "error", () => {});
  const record = (id, owner, wardrobe, type, fields = {}) => ({
    id, fields: { OwnerCustomerId: owner, WardrobeId: wardrobe, RecordType: type, ...fields }
  });
  const records = [
    record("w1", "admin", "winter", "wardrobe", { WardrobeName: "Winter" }),
    record("w2", "admin", "summer", "wardrobe", { WardrobeName: "Summer" }),
    record("w3", "other", "theirs", "wardrobe"),
    record("i1", "admin", "winter", "item", { ItemId: "top", ItemType: "top", Description: "Sweater", ColorsJson: '[{"hex":"#FFFFFF"}]' }),
    record("i2", "admin", "winter", "item", { ItemId: "bottom", ItemType: "bottom" }),
    record("i3", "admin", "summer", "item", { ItemId: "summer-item" }),
    record("i4", "other", "theirs", "item", { ItemId: "their-item" })
  ];
  let failWrite = false;
  const reads = [];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const target = new URL(url);
    if (failWrite && ["POST", "PATCH"].includes(options.method)) return Response.json({ error: { message: "Unavailable" } }, { status: 503 });
    const index = records.findIndex((entry) => target.pathname.endsWith("/" + entry.id));
    if (options.method === "DELETE") {
      assert.ok(index >= 0);
      records.splice(index, 1);
      return Response.json({ deleted: true });
    }
    if (options.method === "PATCH") {
      Object.assign(records[index].fields, JSON.parse(options.body).fields);
      return Response.json(records[index]);
    }
    if (options.method === "POST") {
      const entry = { id: `new-${records.length}`, ...JSON.parse(options.body) };
      records.push(entry);
      return Response.json(entry);
    }
    const formula = target.searchParams.get("filterByFormula") || "";
    reads.push(formula);
    const terms = [...formula.matchAll(/\{(\w+)\}="([^"]+)"/g)];
    return Response.json({ records: records.filter((entry) => terms.every(([, field, value]) => entry.fields[field] === value)) });
  });
  const send = (action, body = {}, owner = "admin") => wardrobeResponse(new Request("https://example.test", {
    method: "POST", body: JSON.stringify({ action, wardrobeId: "winter", ...body })
  }), owner);
  const get = async () => (await (await wardrobeResponse(new Request("https://example.test"), "admin")).json()).wardrobes.find((w) => w.id === "winter");
  const created = (await (await send("createWardrobe", { name: "Weekend", ownerCustomerId: "other" })).json()).wardrobe;
  assert.ok(created.id);
  assert.equal((await send("renameWardrobe", { wardrobeId: created.id, name: "Travel" }, "other")).status, 404);
  const rename = await send("renameWardrobe", { wardrobeId: created.id, name: "Travel" });
  assert.equal(rename.headers.get("cache-control"), "private, no-store");
  assert.equal((await rename.json()).wardrobe.name, "Travel");
  for (const id of ["summer-item", "their-item"]) {
    assert.equal((await send("createOutfit", { name: "Wrong", itemIds: [id] })).status, 400);
  }
  assert.equal((await send("createOutfit", { name: "Wrong", itemIds: ["top"] }, "other")).status, 404);
  reads.length = 0;
  const original = (await (await send("createOutfit", { name: "Friday", notes: "Work", itemIds: ["top", "bottom", "top"] })).json()).outfit;
  assert.deepEqual(reads, ['{OwnerCustomerId}="admin"']);
  assert.deepEqual(original.itemIds, ["top", "bottom"]);
  assert.equal((await get()).outfits[0].id, original.id);
  assert.equal((await send("updateOutfit", { wardrobeId: "summer", outfitId: original.id, name: "Wrong", itemIds: ["summer-item"] })).status, 404);
  const copy = (await (await send("duplicateOutfit", { outfitId: original.id, name: "Friday Copy" })).json()).outfit;
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(copy.itemIds, original.itemIds);
  assert.equal((await send("renameOutfit", { outfitId: copy.id, name: "Travel" })).status, 200);
  failWrite = true;
  assert.equal((await send("updateOutfit", { outfitId: copy.id, name: "Travel", itemIds: ["top"] })).status, 503);
  failWrite = false;
  assert.deepEqual((await get()).outfits.find((entry) => entry.id === copy.id).itemIds, ["top", "bottom"]);
  assert.equal((await send("updateOutfit", { outfitId: copy.id, name: "Travel", itemIds: ["top"] })).status, 200);
  assert.equal((await send("updateItem", { itemId: "top", itemType: "top", description: "Teal sweater", colors: [{ hex: "#00515B" }] })).status, 200);
  assert.equal((await get()).items.find((item) => item.id === "top").description, "Teal sweater");
  assert.equal((await send("assignItem", { itemId: "top", targetWardrobeId: "summer" })).status, 200);
  assert.equal((await send("deleteItem", { itemId: "top" }, "other")).status, 404);
  assert.equal((await send("deleteItem", { itemId: "top", wardrobeId: "summer" })).status, 200);
  assert.ok(!records.some(({ fields }) => fields.ItemId === "top"));
  const wardrobe = await get();
  assert.deepEqual(wardrobe.outfits.find((entry) => entry.id === original.id).itemIds, ["bottom"]);
  assert.deepEqual(wardrobe.outfits.find((entry) => entry.id === copy.id).itemIds, []);
  assert.equal((await send("deleteOutfit", { outfitId: copy.id })).status, 200);
  assert.equal((await send("deleteWardrobe")).status, 200);
  assert.ok(!records.some((entry) => entry.fields.WardrobeId === "winter"));
  assert.ok(records.some((entry) => entry.fields.WardrobeId === "summer"));
  assert.ok(records.some((entry) => entry.fields.WardrobeId === created.id && entry.fields.OwnerCustomerId === "admin"));
});
