export const normalizePersonalHex = (value) => {
  const hex = String(value ?? "").trim().replace(/^#/, "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(hex) ? "#" + hex : "";
};
const fail = (message, status) => Object.assign(new Error(message), { status });
const quote = (value) => '"' + String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"';
const table = () => process.env.AIRTABLE_PERSONAL_COLORS_TABLE || "PersonalColors";

async function request({ id, method = "GET", params, body } = {}) {
  const url = `https://api.airtable.com/v0/${process.env.AIRTABLE_BASE_ID}/${encodeURIComponent(table())}${id ? "/" + id : ""}${params ? "?" + params : ""}`;
  const response = await fetch(url, { method, signal: AbortSignal.timeout(8000), headers: {
    Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, "Content-Type": "application/json"
  }, body: body && JSON.stringify(body) });
  if (!response.ok) throw fail("Could not update My Colors. Please try again.", 503);
  return response.json();
}

const ownerFilter = (owner) => `{OwnerCustomerId}=${quote(owner)}`;
const asColor = ({ id, fields }) => ({
  id, hex: fields.Hex, name: fields.Name || "", paletteCode: fields.PaletteCode || "",
  paletteColorId: fields.PaletteColorId || "", createdAt: fields.CreatedAt, updatedAt: fields.UpdatedAt
});

async function list(owner, { offset, query, sort = "recent" } = {}) {
  const filtering = [ownerFilter(owner), '{RecordType}="color"'];
  if (query) filtering.push(`SEARCH(LOWER(${quote(String(query).trim().slice(0, 120))}),LOWER({Name}&" "&{Hex}))`);
  const params = new URLSearchParams({
    filterByFormula: `AND(${filtering.join(",")})`, pageSize: "48",
    "sort[0][field]": sort === "name" ? "Name" : sort === "hex" ? "Hex" : "CreatedAt",
    "sort[0][direction]": sort === "recent" ? "desc" : "asc"
  });
  if (offset) params.set("offset", offset);
  const result = await request({ params });
  return { colors: result.records.map(asColor), offset: result.offset };
}

async function find(owner, formula) {
  const params = new URLSearchParams({ maxRecords: "1", filterByFormula: `AND(${ownerFilter(owner)},${formula})` });
  return (await request({ params })).records[0];
}

const storedFields = (owner, color) => ({
  OwnerCustomerId: owner, RecordType: "color", Hex: normalizePersonalHex(color.hex || color.hexCode),
  Name: String(color.name || color.colorName || "").trim().slice(0, 100),
  PaletteCode: String(color.paletteCode || "").slice(0, 60),
  PaletteColorId: String(color.paletteColorId || "").slice(0, 80)
});

const queues = new Map();
function serialize(owner, operation) {
  const task = (queues.get(owner) || Promise.resolve()).catch(() => {}).then(operation);
  queues.set(owner, task);
  return task.finally(() => { if (queues.get(owner) === task) queues.delete(owner); });
}

async function addMissing(owner, colors) {
  const unique = new Map();
  for (const color of colors) {
    const fields = storedFields(owner, color);
    if (!fields.Hex) continue;
    const previous = unique.get(fields.Hex);
    if (!previous) unique.set(fields.Hex, fields);
    else {
      if (!previous.Name) previous.Name = fields.Name;
      if (!previous.PaletteCode && fields.PaletteCode) {
        previous.PaletteCode = fields.PaletteCode;
        previous.PaletteColorId = fields.PaletteColorId;
      }
    }
  }
  if (!unique.size) return [];
  const missing = [];
  const existing = [];
  const pending = [...unique.values()];
  for (let i = 0; i < pending.length; i += 10) {
    const batch = pending.slice(i, i + 10);
    const params = new URLSearchParams({ filterByFormula: `AND(${ownerFilter(owner)}, {RecordType}="color", OR(${batch.map(({ Hex }) => `{Hex}=${quote(Hex)}`).join(",")}))` });
    const records = (await request({ params })).records;
    const found = new Set(records.map(({ fields }) => fields.Hex));
    existing.push(...records.map(asColor));
    missing.push(...batch.filter(({ Hex }) => !found.has(Hex)));
  }
  const now = new Date().toISOString();
  for (let i = 0; i < missing.length; i += 10) {
    const records = missing.slice(i, i + 10).map((fields) => ({ fields: { ...fields, CreatedAt: now, UpdatedAt: now } }));
    const result = await request({ method: "PATCH", body: { records, performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "Hex", "RecordType"] } } });
    existing.push(...result.records.map(asColor));
  }
  return existing;
}

export function rememberItemColors(owner, colors) {
  return serialize(owner, () => addMissing(owner, colors));
}

export async function personalColorsResponse(req, owner, { legacyColors, paletteColor } = {}) {
  const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
  try {
    const url = new URL(req.url);
    const body = req.method === "POST" ? await req.json() : {};
    if (!["GET", "POST"].includes(req.method)) return json({ error: "Method not allowed" }, 405);
    const migrated = await find(owner, '{RecordType}="initialized"');
    if (!migrated) await serialize(owner, async () => {
      if (await find(owner, '{RecordType}="initialized"')) return;
      await addMissing(owner, await legacyColors());
      await request({ method: "PATCH", body: { records: [{ fields: { OwnerCustomerId: owner, RecordType: "initialized", Hex: "initialized" } }],
        performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "RecordType", "Hex"] } } });
    });
    if (req.method === "GET") {
      const hex = normalizePersonalHex(url.searchParams.get("hex"));
      if (hex) return json({ color: (await find(owner, `AND({RecordType}="color",{Hex}=${quote(hex)})`)) ? true : false });
      return json(await list(owner, { offset: url.searchParams.get("offset"), query: url.searchParams.get("q"), sort: url.searchParams.get("sort") || "recent" }));
    }
    if (body.operation === "palette") {
      const color = await paletteColor(body);
      return json({ color: (await rememberItemColors(owner, [color]))[0] });
    }
    if (body.operation === "custom") {
      const hex = normalizePersonalHex(body.hex);
      if (!hex) return json({ error: "Enter a valid six-digit HEX color." }, 400);
      return json({ color: (await rememberItemColors(owner, [{ hex, name: body.name }]))[0] });
    }
    if (!["edit", "delete"].includes(body.operation)) return json({ error: "Unknown color action." }, 400);
    return await serialize(owner, async () => {
      const existing = await find(owner, `AND({RecordType}="color",RECORD_ID()=${quote(body.id)})`);
      if (!existing) return json({ error: "Color not found." }, 404);
      if (body.operation === "delete") {
        await request({ id: existing.id, method: "DELETE" });
        return json({ deleted: true });
      }
      const Hex = normalizePersonalHex(body.hex);
      if (!Hex) return json({ error: "Enter a valid six-digit HEX color." }, 400);
      const duplicate = await find(owner, `AND({RecordType}="color",{Hex}=${quote(Hex)})`);
      if (duplicate && duplicate.id !== existing.id) return json({ error: "That shade is already saved in My Colors." }, 409);
      const fields = { Hex, Name: String(body.name || "").trim().slice(0, 100), UpdatedAt: new Date().toISOString() };
      if (Hex !== existing.fields.Hex) Object.assign(fields, { PaletteCode: "", PaletteColorId: "" });
      return json({ color: asColor(await request({ id: existing.id, method: "PATCH", body: { fields } })) });
    });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("My Colors:", error.message);
    return json({ error: error.status < 500 ? error.message : "My Colors is temporarily unavailable. Please try again." }, error.status || 503);
  }
}
