import test from "node:test";
import assert from "node:assert/strict";
import { normalizePersonalHex, personalColorsResponse, snapshotItemColors } from "../app/services/personal-colors.server.js";
import { combinedColorCollection, colorUsageItems, colorViewerParams, filterSavedColors, indexColorUsage } from "../shopify-theme/assets/ycs-color-identity.js";
import { readAllPersonalColors } from "../shopify-theme/assets/ycs-my-colors.js";

test("shared Saved Colors loader follows pagination and preserves same-HEX entries", async (t) => {
  const first = { id: "recOne", hex: "#ABCDEF", name: "One" };
  const second = { id: "recTwo", hex: "#ABCDEF", name: "Two" };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path) => {
    const params = new URL(path, "https://example.test").searchParams;
    calls.push(params.get("offset"));
    assert.equal(params.get("action"), "personalColors");
    return Response.json(params.has("offset") ? { colors: [second] } : { colors: [first], offset: "next" });
  });
  assert.deepEqual(await readAllPersonalColors(), [first, second]);
  assert.deepEqual(calls, [null, "next"]);
});

test("normalizes valid hex and rejects malformed colors", () => {
  assert.equal(normalizePersonalHex("  00aaFF "), "#00AAFF");
  assert.equal(normalizePersonalHex("#abc"), "");
  assert.equal(normalizePersonalHex("#AA00AA;"), "");
});

test("color usage uses saved identity and counts each assigned, unassigned, and wish-list item once", () => {
  const patterned = { id: "patterned", colors: [{ hex: "#111111" }, { hex: "#ABCDEF", personalColorId: "recSaved" }, { hex: "#ABCDEF", personalColorId: "recSaved" }] };
  const wish = { id: "wish", wishlist: true, colors: [{ hex: "#ABCDEF", personalColorId: "recSaved" }] };
  const separate = { id: "separate", colors: [{ hex: "#ABCDEF", personalColorId: "recOther" }] };
  const usage = indexColorUsage({ wardrobes: [{ items: [patterned] }, { items: [patterned, separate] }], unassignedItems: [wish] });
  assert.deepEqual([...usage.byId.get("recSaved").keys()].sort(), ["patterned", "wish"]);
  assert.equal(usage.byId.get("recOther").size, 1);
  assert.equal(usage.byPaletteId.size, 0);
});

test("the combined collection uses canonical IDs and preserves ambiguous same-HEX records", () => {
  const ivory = { hex: "#FFF1F0", name: "Ivory", colorId: "recIvory" };
  const sameHex = { hex: ivory.hex, name: "Ivory", id: "recCustom", creationSource: "customizePalette", paletteColorId: ivory.colorId };
  const ambiguous = { hex: ivory.hex, name: "Ivory", id: "recRemembered", paletteColorId: ivory.colorId };
  const original = { hex: ivory.hex, paletteCode: "CWM", paletteColorId: ivory.colorId };
  const used = { id: "striped-item", colors: [original, { ...original, personalColorId: sameHex.id }, original] };
  const legacy = { id: "legacy-item", colors: [{ hex: ivory.hex }, { ...original, identityKind: "snapshot" }] };
  const index = indexColorUsage({ wardrobes: [{ items: [used] }, { items: [used] }], unassignedItems: [legacy] });
  const combined = combinedColorCollection([sameHex, ambiguous], [["CWM", [ivory]], ["CWL", [ivory]]], index);
  assert.deepEqual(combined.map(({ kind }) => kind), ["custom", "saved", "palette"]);
  assert.equal(String(colorViewerParams(combined[2])), String(colorViewerParams({ ...ivory, kind: "palette", paletteCode: "CWM" })));
  assert.equal(colorViewerParams(combined[2]).get("personal"), null);
  assert.equal(colorViewerParams(combined[0]).get("personal"), sameHex.id);
  assert.equal(colorUsageItems(combined[2], index).size, 1);
  assert.equal(colorUsageItems({ ...ivory, kind: "palette", paletteCode: "CWL" }, index).size, 1);
  assert.equal(colorUsageItems(combined[0], index).size, 1);
  assert.equal(colorUsageItems(combined[1], index), undefined);
  assert.deepEqual(filterSavedColors(combined, { q: "ivory", usage: "used", source: "palette" }, index), [combined[2]]);
  assert.deepEqual(filterSavedColors(combined, { usage: "unused" }, index), [combined[1]]);
  assert.equal(combinedColorCollection([sameHex, ambiguous], [["CWM", [ivory]]], indexColorUsage({})).length, 2);
});

test("imports unique colors once, keeps the customer's names, and isolates accounts", async (t) => {
  const prior = process.env.WARDROBE_LINKED_COLORS;
  process.env.WARDROBE_LINKED_COLORS = "true";
  t.after(() => {
    if (prior === undefined) delete process.env.WARDROBE_LINKED_COLORS;
    else process.env.WARDROBE_LINKED_COLORS = prior;
  });
  const rows = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const parsed = new URL(url);
    const formula = parsed.searchParams.get("filterByFormula") || "";
    const owner = formula.match(/\{OwnerCustomerId\}="([^"]+)"/)?.[1];
    if (options.method === "GET") {
      let records = rows.filter((row) => row.fields.OwnerCustomerId === owner);
      const type = formula.match(/\{RecordType\}="([^"]+)"/)?.[1];
      const id = formula.match(/RECORD_ID\(\)="([^"]+)"/)?.[1];
      const requestId = formula.match(/\{CreationRequestId\}="([^"]+)"/)?.[1];
      const hexes = [...formula.matchAll(/\{Hex\}="([^"]+)"/g)].map((entry) => entry[1]);
      if (type) records = records.filter((row) => row.fields.RecordType === type);
      if (id) records = records.filter((row) => row.id === id);
      if (requestId) records = records.filter((row) => row.fields.CreationRequestId === requestId);
      if (hexes.length) records = records.filter((row) => hexes.includes(row.fields.Hex));
      return Response.json({ records });
    }
    const id = parsed.pathname.split("/").at(-1);
    if (options.method === "DELETE") {
      rows.splice(rows.findIndex((row) => row.id === id), 1);
      return Response.json({ deleted: true });
    }
    const body = JSON.parse(options.body);
    if (body.fields) {
      const row = rows.find((entry) => entry.id === id);
      Object.assign(row.fields, body.fields);
      return Response.json(row);
    }
    const records = body.records.map(({ fields }) => {
      const row = { id: "rec" + (rows.length + 1), fields };
      rows.push(row);
      return row;
    });
    return Response.json({ records });
  });
  let imports = 0;
  let linked = 0;
  const io = {
    legacyColors: async () => { imports++; return [{ hex: "abcdEF", name: "Original" }, { hexCode: "#ABCDEF" }]; },
    countReferences: async () => linked,
    paletteColor: async () => { throw Object.assign(new Error("Unavailable palette"), { status: 403 }); }
  };
  const call = (owner, data) => personalColorsResponse(new Request("https://example.com", data ? { method: "POST", body: JSON.stringify(data) } : {}), owner, io);
  const { colors: [color] } = await (await call("101")).json();
  assert.equal(color.hex, "#ABCDEF");
  assert.equal((await call("101", { operation: "edit", id: color.id, name: "Mine", hex: color.hex })).status, 200);
  const duplicate = await (await call("101", { operation: "custom", name: "Not Mine", hex: color.hex })).json();
  assert.equal(duplicate.color.name, "Mine");
  assert.equal((await call("102", { operation: "delete", id: color.id })).status, 404);
  assert.equal((await call("101", { operation: "palette" })).status, 403);
  const picked = { personalColorId: color.id, hex: color.hex };
  assert.equal((await snapshotItemColors("101", [picked], [picked]))[0].personalColorId, color.id);
  assert.equal((await snapshotItemColors("101", [picked]))[0].personalColorId, undefined);
  const requestId = "60a0bad7-88ef-41f2-b4e4-8d53c719b36b";
  assert.equal((await call("101", { operation: "customizePalette", requestId, hex: color.hex, origin: { paletteCode: "CWL" } })).status, 403);
  const customize = (name) => personalColorsResponse(new Request("https://example.com", {
    method: "POST", body: JSON.stringify({ operation: "customizePalette", requestId, hex: color.hex, name, origin: { paletteCode: "CWL" } })
  }), "101", { ...io, paletteColor: async (...args) => {
    assert.deepEqual(args, [{ paletteCode: "CWL" }]);
    return { name: "Original", hex: color.hex, paletteCode: "CWL", paletteColorId: "recOriginal" };
  } });
  const customized = (await (await customize("New color")).json()).color;
  assert.notEqual(customized.id, color.id);
  assert.equal(customized.paletteColorId, "recOriginal");
  assert.equal(customized.creationSource, "customizePalette");
  assert.equal((await (await customize("New color")).json()).color.id, customized.id);
  const intentionallyCreated = (await (await call("101", {
    operation: "createColor", hex: color.hex, name: "My new color", source: "item", requestId: "3e0f9ef4-61c0-4c9e-902e-45d577414a7c"
  })).json()).color;
  assert.notEqual(intentionallyCreated.id, customized.id);
  assert.equal(intentionallyCreated.creationSource, "item");
  const live = await snapshotItemColors("101", [picked, { ...picked, personalColorId: intentionallyCreated.id }], [], true);
  assert.equal(live[0].personalColorId, undefined);
  assert.equal(live[1].personalColorId, intentionallyCreated.id);
  linked = 2;
  const recolor = { operation: "edit", id: intentionallyCreated.id, hex: "#123456", name: "Updated shade" };
  const confirmation = await call("101", recolor);
  assert.equal(confirmation.status, 409);
  const { usage: affected, currentHex, currentVersion } = await confirmation.json();
  assert.equal(affected, 2);
  assert.equal((await call("101", { ...recolor, confirmedHex: currentHex, confirmedUsage: 1, confirmedVersion: currentVersion })).status, 409);
  assert.equal((await call("101", { ...recolor, confirmedHex: currentHex, confirmedUsage: affected, confirmedVersion: currentVersion })).status, 200);
  const refreshed = await snapshotItemColors("101", [live[1]], [live[1]], true);
  assert.equal(refreshed[0].hex, "#123456");
  assert.equal((await call("101", { operation: "delete", id: intentionallyCreated.id })).status, 409);
  const usage = (owner, id) => personalColorsResponse(new Request("https://example.com?usageId=" + id), owner, io);
  linked = 1;
  assert.deepEqual(await (await usage("101", color.id)).json(), { usage: 1 });
  assert.equal((await usage("102", color.id)).status, 404);
  assert.equal((await call("101", { operation: "delete", id: "recOriginal" })).status, 404);
  linked = 2;
  assert.deepEqual(await (await usage("101", color.id)).json(), { usage: 2 });
  assert.equal((await call("101", { operation: "delete", id: color.id })).status, 409);
  assert.equal((await usage("101", color.id)).status, 200);
  const warning = await call("101", { operation: "edit", id: color.id, name: "Mine", hex: "#ABCDF0" });
  assert.equal(warning.status, 409);
  assert.equal((await warning.json()).usage, 2);
  assert.equal((await call("101", { operation: "edit", id: color.id, name: "Mine", hex: "#ABCDF0", confirmedHex: color.hex })).status, 200);
  linked = 0;
  assert.deepEqual(await (await usage("101", color.id)).json(), { usage: 0 });
  assert.equal((await call("101", { operation: "delete", id: color.id })).status, 200);
  assert.equal((await usage("101", color.id)).status, 404);
  assert.equal((await call("101", { operation: "delete", id: customized.id })).status, 200);
  assert.deepEqual((await (await call("101")).json()).colors.map(({ id }) => id), [intentionallyCreated.id]);
  assert.equal(imports, 2);
});
