import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { wardrobeResponse } from "../app/services/wardrobes.server.js";
import { outfitLayout, renderOutfitComposition } from "../shopify-theme/assets/ycs-outfit-composition.js";
import { renderGarment } from "../shopify-theme/assets/ycs-garments.js";
import { garmentCardContent } from "../shopify-theme/assets/ycs-wardrobe-management.js";
import { outfitSignature, suggestOutfits } from "../app/services/outfit-generation.server.js";
import { summarizeWardrobeOutfits, readCapsuleMode, writeCapsuleMode, wardrobeOverviewState, wardrobeStartingPoints } from "../shopify-theme/assets/ycs-outfit-usage.js";

const types = ["top", "bottom", "dress_jumpsuit", "outer_layer", "shoe", "bag"];

test("wardrobe overview adapts to real progress and picks a wardrobe ready for outfit generation", () => {
  const empty = { id: "empty", items: [] };
  const started = { id: "started", items: [{ itemType: "top" }, { itemType: "bottom", wishlist: true }] };
  const ready = { id: "ready", items: [{ itemType: "dress_jumpsuit" }] };
  assert.equal(wardrobeOverviewState(0, [], []).state, "new");
  assert.equal(wardrobeOverviewState(1, [], []).action, "create");
  assert.equal(wardrobeOverviewState(0, [empty], []).action, "add");
  assert.equal(wardrobeOverviewState(2, [empty, started], []).action, "more");
  assert.equal(wardrobeOverviewState(3, [empty, started, ready], []).action, "discover");
  assert.equal(wardrobeOverviewState(3, [empty, started, ready], []).target.id, "ready");
  assert.equal(wardrobeOverviewState(3, [ready], [{}]).state, "established");
  assert.equal(wardrobeOverviewState(3, [ready], []).state, "starting");
  assert.deepEqual(wardrobeStartingPoints.map(({ name }) => name), ["My Everyday Wardrobe", "My Travel Capsule", "My Seasonal Wardrobe", ""]);
  assert.deepEqual(wardrobeStartingPoints.filter(({ capsule }) => capsule).map(({ id }) => id), ["travel"]);
});

test("overview renders a single welcome action, contextual progress, and favorite-first previews", async () => {
  const theme = await readFile(new URL("../shopify-theme/snippets/ycs-wardrobe-workspace.liquid", import.meta.url), "utf8");
  const markup = theme.slice(theme.indexOf("    function overviewColorsSection("), theme.indexOf("    function renderCollection("));
  const render = runInNewContext(markup + "\nrenderOverview", {
    wardrobeOverviewState, collectionLink: (key) => key, renderGarment: () => "<svg></svg>",
    renderOutfitComposition: () => "<svg></svg>", resolveOutfitPieces: () => [], escapeHtml: String,
    wardrobeUrl: () => ({ href: "/wardrobe" }), outfitCountLabel: (count) => `${count} outfits`,
    libraryOutfitCard: ({ outfit }) => outfit.name, managementExample: () => "<svg></svg>", garmentCardContent
  });
  const empty = render(new Map(), [], []);
  assert.match(empty, /More outfits\. Less guesswork\./);
  assert.equal((empty.match(/data-onboarding-start/g) || []).length, 1);
  assert.doesNotMatch(empty, /My Wardrobes|Create Your First Wardrobe/);
  const wardrobe = { id: "trip", name: "Travel", items: [{ id: "dress", itemType: "dress_jumpsuit" }], outfits: [] };
  const itemsOnly = new Map([["dress", { item: { id: "dress", description: "Linen Dress" } }]]);
  const start = render(itemsOnly, [], []);
  assert.match(start, /Let's bring your wardrobe together.*Create a Wardrobe.*My Items.*Linen Dress/s);
  assert.equal((start.match(/Create a Wardrobe/g) || []).length, 1);
  assert.match(render(new Map(), [{ ...wardrobe, items: [] }], []), /Give your wardrobe a few pieces.*Add Items.*My Wardrobes/s);
  assert.match(render(itemsOnly, [wardrobe], []), /data-onboarding-next="discover"/);
  const plain = { wardrobe, outfit: { name: "Recent combination" } };
  const favorite = { wardrobe, outfit: { name: "Favorite combination", favorite: true } };
  const noFavorites = render(new Map(), [wardrobe], [plain]);
  assert.match(noFavorites, /My Outfits.*Recent combination/s);
  assert.doesNotMatch(noFavorites, /ycs-onboarding-progress|No favorites yet/);
  const favorites = render(new Map(), [wardrobe], [plain, favorite]);
  assert.match(favorites, /My Outfits.*Favorite combination.*Recent combination/s);
  assert.match(favorites, /My Outfits.*data-overview-colors-list/s);
  assert.match(favorites, /ycs-wardrobe-summary-link/);
  assert.doesNotMatch(favorites, /Get Started|Find more combinations you love/);
  const wardrobes = Array.from({ length: 6 }, (_, index) => ({ ...wardrobe, id: String(index), name: `Wardrobe ${index}` }));
  const items = new Map(Array.from({ length: 8 }, (_, index) => [index, { item: { id: String(index), description: `Item ${index}` } }]));
  const populated = render(items, wardrobes, [favorite, { ...favorite, outfit: { name: "Second favorite", favorite: true } }]);
  assert.equal((populated.match(/data-open-wardrobe=/g) || []).length, 4);
  assert.equal((populated.match(/data-library-edit=/g) || []).length, 5);
  assert.match(populated, /My Outfits.*My Wardrobes.*My Items.*My Colors.*Wardrobe Guide/s);
  assert.doesNotMatch(populated, /Find more combinations you love/);
});

test("shared wardrobe header renders Add Item only for a populated My Items page", async () => {
  const theme = await readFile(new URL("../shopify-theme/snippets/ycs-wardrobe-workspace.liquid", import.meta.url), "utf8");
  const start = theme.indexOf("      const hasLibraryItems =");
  const end = theme.indexOf(";", theme.indexOf("root.querySelector('[data-library-add]').hidden", start)) + 1;
  const header = theme.slice(start, end);
  for (const [itemLibrary, wardrobesReady, unassignedItems, wardrobes, hidden] of [
    [false, true, [{}], [], true],
    [true, false, [{}], [], true],
    [true, true, [], [], true],
    [true, true, [{}], [], false],
    [true, true, [], [{ items: [{}] }], false]
  ]) {
    const button = {};
    runInNewContext(header, { itemLibrary, wardrobesReady, unassignedItems, state: { wardrobes }, root: { querySelector: () => button } });
    assert.equal(button.hidden, hidden);
  }
});

test("Item Usage renders the full list and live segment counts without a sticky or scrolling panel", async () => {
  const theme = await readFile(new URL("../shopify-theme/snippets/ycs-wardrobe-workspace.liquid", import.meta.url), "utf8");
  const markup = theme.slice(theme.indexOf("    function outfitDiscovery("), theme.indexOf("    function generationStatus("));
  const view = { capsule: true, pane: "usage", usage: "all", sort: "least" };
  const render = runInNewContext(markup + "\noutfitDiscovery", {
    summarizeWardrobeOutfits, usageView: () => view, typeOrder: types, typeLabels: {},
    escapeHtml: String, renderGarment: () => "<svg></svg>", outfitCountLabel: (n) => `${n} outfits`,
    generateButton: () => "<button>Generate</button>", generationStatus: () => "", savedOutfitCards: () => "<p>Outfits</p>"
  });
  for (const count of [3, 80]) {
    const items = Array.from({ length: count }, (_, i) => ({ id: `item-${i}`, itemType: "top", description: `Piece ${String(i).padStart(3, "0")}` }));
    const html = render({ items, outfits: [{ itemIds: ["item-0"] }] });
    assert.ok(html.includes(`All (${count})`));
    assert.ok(html.includes(`Unused (${count - 1})`));
    assert.ok(html.includes("Used (1)"));
    assert.equal((html.match(/class="ycs-usage-action ycs-usage-item"/g) || []).length, count);
    assert.ok(html.includes(`data-usage-item="item-${count - 1}"`));
  }
  const styles = theme.slice(theme.indexOf("<style>"), theme.indexOf("</style>"));
  assert.doesNotMatch(styles, /\.ycs-(?:usage-(?:panel|controls|heading|item)|outfit-discovery)[^{}]*\{[^{}]*(?:position:\s*(?:sticky|fixed)|overflow(?:-y)?:\s*(?:auto|scroll)|max-height:)/);
});

test("Capsule Mode defaults off and stays independent per wardrobe", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.equal(readCapsuleMode(storage, "trip"), false);
  writeCapsuleMode(storage, "trip", true);
  assert.equal(readCapsuleMode(storage, "trip"), true);
  assert.equal(readCapsuleMode(storage, "everyday"), false);
  writeCapsuleMode(storage, "trip", false);
  assert.equal(readCapsuleMode(storage, "trip"), false);
  assert.equal(readCapsuleMode(null, "trip"), false);
});

test("Capsule Mode prioritizes unused pieces without changing composition or duplicate checks", () => {
  const items = pieces({ top: 2, bottom: 2 });
  const saved = [{ itemIds: ["top-0", "bottom-1"] }, { itemIds: ["top-1", "bottom-0"] }];
  items.push({ id: "new-layer", itemType: "outer_layer" });
  const standard = suggestOutfits(items, saved, undefined, { capsule: false }).combinations;
  const capsule = suggestOutfits(items, saved, undefined, { capsule: true }).combinations;
  assert.ok(!standard[0].includes("new-layer"));
  assert.ok(capsule[0].includes("new-layer"));
  for (const combination of [standard, capsule]) {
    assert.equal(combination.length, 6);
    assert.ok(combination.every((ids) => !saved.some(({ itemIds }) => outfitSignature(itemIds) === outfitSignature(ids))));
  }
});
const pieces = (counts) => Object.entries(counts).flatMap(([itemType, count]) =>
  Array.from({ length: count }, (_, i) => ({ itemType, id: `${itemType}-${i}` })));

test("automatic generation spans primary combinations, layers and shoes, then exhausts all 54", () => {
  const items = pieces({ top: 3, bottom: 3, outer_layer: 2, shoe: 2 });
  const saved = [];
  for (let turn = 0; turn < 6; turn++) {
    const batch = suggestOutfits(items, saved);
    assert.equal(batch.combinations.length, turn === 5 ? 4 : 10);
    if (!turn) {
      assert.equal(new Set(batch.combinations.flat()).size, 10);
      assert.equal(new Set(batch.combinations.map((itemIds) => outfitSignature(itemIds.slice(0, 2)))).size, 9);
      assert.ok(batch.combinations.some((itemIds) => itemIds.length === 3));
      assert.ok(batch.combinations.some((itemIds) => itemIds.length === 4));
    }
    saved.push(...batch.combinations.map((itemIds) => ({ itemIds })));
  }
  assert.equal(new Set(saved.map(({ itemIds }) => outfitSignature(itemIds))).size, 54);
  assert.deepEqual(suggestOutfits(items, saved), { combinations: [], insufficient: false, exhausted: true });
});

test("automatic generation accepts a one-piece without layers or shoes and skips wish-list pieces", () => {
  const items = pieces({ dress_jumpsuit: 1 });
  items.push({ id: "wish", itemType: "dress_jumpsuit", wishlist: true });
  assert.deepEqual(suggestOutfits(items, []), { combinations: [["dress_jumpsuit-0"]], insufficient: false, exhausted: true });
  assert.equal(suggestOutfits([], []).insufficient, true);
  assert.equal(suggestOutfits(pieces({ bag: 3, shoe: 2 }), []).insufficient, true);
  assert.equal(suggestOutfits(pieces({ top: 1, bottom: 1, shoe: 1 }), []).combinations[0].length, 3);
  assert.equal(suggestOutfits(pieces({ top: 1, bottom: 1 }), [{ itemIds: ["bottom-0", "top-0"] }]).exhausted, true);
});

test("item-specific generation respects every outfit role and wardrobe usage counts unique combinations", () => {
  const items = pieces(Object.fromEntries(types.map((type) => [type, 1])));
  for (const { id } of items) {
    const batch = suggestOutfits(items, [], id);
    assert.ok(batch.combinations.length > 0);
    assert.ok(batch.combinations.every((ids) => ids.includes(id)));
    assert.equal(suggestOutfits(items, batch.combinations.map((itemIds) => ({ itemIds })), id).exhausted, true);
  }
  const empty = summarizeWardrobeOutfits([], []);
  assert.equal(empty.percent, 0);
  const ids = ["top-0", "bottom-0"];
  const stats = summarizeWardrobeOutfits(items, [{ itemIds: ids }, { itemIds: [...ids].reverse(), favorite: true }]);
  assert.equal(stats.outfits, 1);
  assert.equal(stats.counts.get("top-0"), 1);
  assert.equal(stats.percent, 33);
  assert.equal(stats.unused, 4);
  assert.equal(summarizeWardrobeOutfits(items, []).unused, 6);
});

test("automatic generation samples large wardrobes without building the full product", () => {
  const items = pieces({ top: 1000, bottom: 1000, dress_jumpsuit: 1000, shoe: 1000, outer_layer: 1000 });
  const { combinations } = suggestOutfits(items, []);
  assert.equal(combinations.length, 10);
  assert.ok(combinations.some((ids) => ids.some((id) => id.startsWith("dress_jumpsuit-"))));
  assert.ok(combinations.some((ids) => ids.some((id) => id.startsWith("bottom-"))));
});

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
  let partialBatch = false;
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
      const body = JSON.parse(options.body);
      if (body.performUpsert) {
        assert.deepEqual(body.performUpsert.fieldsToMergeOn, ["OwnerCustomerId", "WardrobeId", "ItemId"]);
        const written = (partialBatch ? body.records.slice(0, 1) : body.records).map((entry) => {
          const saved = { id: `batch-${records.length}`, ...entry };
          records.push(saved);
          return saved;
        });
        if (partialBatch) return Response.json({ error: { message: "Unavailable" } }, { status: 503 });
        return Response.json({ records: written, createdRecords: written.map(({ id }) => id) });
      }
      Object.assign(records[index].fields, body.fields);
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
  const firstVisit = await wardrobeResponse(new Request("https://example.test"), "new-customer");
  assert.equal(firstVisit.status, 200);
  assert.deepEqual(await firstVisit.json(), { wardrobes: [], unassignedItems: [] });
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
  assert.equal((await send("duplicateOutfit", { outfitId: original.id, name: "Friday Copy" })).status, 409);
  assert.equal((await send("createOutfit", { name: "Same pieces", itemIds: ["bottom", "top"] })).status, 409);
  const copy = (await (await send("createOutfit", { name: "Different", itemIds: ["top"] })).json()).outfit;
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(copy.itemIds, ["top"]);
  assert.equal((await send("favoriteOutfit", { outfitId: copy.id, favorite: true })).status, 200);
  assert.equal((await get()).outfits.find(({ id }) => id === copy.id).favorite, true);
  assert.equal((await send("generateOutfits", { requiredItemId: "summer-item" })).status, 404);
  assert.equal((await send("renameOutfit", { outfitId: copy.id, name: "Travel" })).status, 200);
  assert.equal((await send("generateOutfits", {}, "other")).status, 404);
  assert.equal((await (await send("generateOutfits")).json()).created, 0);
  for (const id of ["layer-a", "layer-b"]) records.push(record(id, "admin", "winter", "item", { ItemId: id, ItemType: "outer_layer" }));
  partialBatch = true;
  const pending = send("generateOutfits");
  assert.equal((await send("generateOutfits")).status, 409);
  const partial = await (await pending).json();
  assert.equal(partial.partial, true);
  assert.equal(partial.created, 1);
  partialBatch = false;
  assert.equal((await (await send("generateOutfits")).json()).created, 1);
  const generated = (await get()).outfits.filter(({ id }) => id.startsWith("outfit_auto_"));
  assert.equal(generated.length, 2);
  assert.equal((await send("updateOutfit", { outfitId: generated[0].id, name: "Edited", itemIds: ["bottom"] })).status, 200);
  assert.equal((await (await send("generateOutfits")).json()).created, 1);
  assert.equal((await get()).outfits.find(({ id }) => id === generated[0].id).name, "Edited");
  failWrite = true;
  assert.equal((await send("updateOutfit", { outfitId: copy.id, name: "Travel", itemIds: ["top"] })).status, 503);
  failWrite = false;
  assert.deepEqual((await get()).outfits.find((entry) => entry.id === copy.id).itemIds, ["top"]);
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
  assert.equal((await send("deleteOutfit", { outfitId: copy.id }, "other")).status, 404);
  reads.length = 0;
  assert.equal((await send("deleteOutfit", { outfitId: copy.id })).status, 200);
  assert.deepEqual(reads, [`AND({RecordType}="outfit",{OwnerCustomerId}="admin",{WardrobeId}="winter",{ItemId}="${copy.id}")`]);
  assert.equal((await send("deleteOutfit", { outfitId: copy.id })).status, 200);
  assert.equal((await send("deleteWardrobe")).status, 200);
  assert.ok(!records.some((entry) => entry.fields.WardrobeId === "winter"));
  assert.ok(records.some((entry) => entry.fields.WardrobeId === "summer"));
  assert.ok(records.some((entry) => entry.fields.WardrobeId === created.id && entry.fields.OwnerCustomerId === "admin"));
});
