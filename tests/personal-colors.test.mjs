import test from "node:test";
import assert from "node:assert/strict";
import { normalizePersonalHex, personalColorsResponse } from "../app/services/personal-colors.server.js";
import { indexColorUsage } from "../shopify-theme/assets/ycs-color-deletion.js";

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
  assert.equal(usage.byHex.get("ABCDEF").size, 3);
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
      const hexes = [...formula.matchAll(/\{Hex\}="([^"]+)"/g)].map((entry) => entry[1]);
      if (type) records = records.filter((row) => row.fields.RecordType === type);
      if (id) records = records.filter((row) => row.id === id);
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
  const customize = (name) => personalColorsResponse(new Request("https://example.com", {
    method: "POST", body: JSON.stringify({ operation: "customizePalette", hex: color.hex, name, origin: { paletteCode: "CWL" } })
  }), "101", { ...io, paletteColor: async (_source, authorization) => {
    assert.deepEqual(authorization, { customize: true });
    return { name: "Original", hex: color.hex, paletteCode: "CWL", paletteColorId: "recOriginal" };
  } });
  const customized = (await (await customize("New color")).json()).color;
  assert.notEqual(customized.id, color.id);
  assert.equal(customized.paletteColorId, "recOriginal");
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
  assert.deepEqual((await (await call("101")).json()).colors, []);
  assert.equal(imports, 2);
});
