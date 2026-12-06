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
  paletteColorId: fields.PaletteColorId || "", creationSource: fields.CreationSource || "",
  createdAt: fields.CreatedAt, updatedAt: fields.UpdatedAt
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
export const withAccountColorWrite = serialize;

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

export async function readAccountColors(owner) {
  const colors = [];
  let offset;
  do {
    const page = await list(owner, { offset });
    colors.push(...page.colors);
    offset = page.offset;
  } while (offset);
  return colors;
}

export async function linkItemColors(owner, colors) {
  const library = await readAccountColors(owner);
  const byId = new Map(library.map((color) => [color.id, color]));
  for (const color of colors) {
    if (color.personalColorId && !byId.has(color.personalColorId)) throw fail("Selected personal color is unavailable.", 409);
  }
  const unlinked = colors.filter((color) => !color.personalColorId);
  const matched = new Map((await addMissing(owner, unlinked)).map((color) => [color.hex, color]));
  return colors.map((color) => {
    const saved = color.personalColorId ? byId.get(color.personalColorId) : matched.get(normalizePersonalHex(color.hex));
    return saved ? { ...color, personalColorId: saved.id, hex: saved.hex, hexCode: saved.hex,
      name: saved.name || saved.hex, colorName: saved.name || saved.hex } : color;
  });
}

function isIntentionalColor(record) {
  return ["library", "item", "customizePalette"].includes(record?.creationSource);
}

export const customColorLinkingEnabled = () => process.env.WARDROBE_CUSTOM_COLOR_LINKING !== "false";

export async function snapshotItemColors(owner, colors, previousColors = [], allowNewLinks = false) {
  const preserved = new Set(previousColors.map((color) => color.personalColorId).filter(Boolean));
  if (!colors.some((color) => color.personalColorId)) return colors;
  const library = new Map((await readAccountColors(owner)).map((color) => [color.id, color]));
  return colors.map(({ personalColorId, ...color }) => {
    if (!personalColorId) return color;
    const saved = library.get(personalColorId);
    if (!saved) throw fail("A selected color was removed from My Colors. Choose another shade and try again.", 409);
    const linked = preserved.has(personalColorId) || (allowNewLinks && isIntentionalColor(saved));
    return { ...color, ...(linked ? { personalColorId } : {}), identityKind: linked ? "saved" : "snapshot",
      hex: saved.hex, hexCode: saved.hex, name: saved.name || saved.hex, colorName: saved.name || saved.hex };
  });
}

async function createIntentionalColor(owner, body, origin, source) {
  const requestId = String(body.requestId || "");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw fail("Invalid color creation request.", 400);
  const hex = normalizePersonalHex(body.hex);
  if (!hex) throw fail("Enter a valid six-digit HEX color.", 400);
  return serialize(owner, async () => {
    const existing = await find(owner, `{CreationRequestId}=${quote(requestId)}`);
    if (existing) {
      if (existing.fields.RecordType !== "color") throw fail("This color was already removed.", 409);
      return asColor(existing);
    }
    const now = new Date().toISOString();
    const fields = { ...storedFields(owner, { ...origin, hex, name: body.name }),
      CreationSource: source, CreationRequestId: requestId, CreatedAt: now, UpdatedAt: now };
    const result = await request({ method: "PATCH", body: {
      records: [{ fields }], performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "CreationRequestId"] }
    } });
    return asColor(result.records[0]);
  });
}

export async function personalColorsResponse(req, owner, { legacyColors, paletteColor, countReferences = async () => 0 } = {}) {
  const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
  try {
    const url = new URL(req.url);
    const body = req.method === "POST" ? await req.json() : {};
    if (!["GET", "POST"].includes(req.method)) return json({ error: "Method not allowed" }, 405);
    if (legacyColors && !await find(owner, '{RecordType}="initialized"')) await serialize(owner, async () => {
      if (await find(owner, '{RecordType}="initialized"')) return;
      await addMissing(owner, await legacyColors());
      await request({ method: "PATCH", body: { records: [{ fields: { OwnerCustomerId: owner, RecordType: "initialized", Hex: "initialized" } }],
        performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "RecordType", "Hex"] } } });
    });
    if (req.method === "GET") {
      const usageId = url.searchParams.get("usageId");
      if (usageId) {
        const existing = await find(owner, `AND({RecordType}="color",RECORD_ID()=${quote(usageId)})`);
        if (!existing) return json({ error: "Color not found." }, 404);
        return json({ usage: await countReferences(existing.id) });
      }
      const hex = normalizePersonalHex(url.searchParams.get("hex"));
      if (hex) return json({ color: (await find(owner, `AND({RecordType}="color",{Hex}=${quote(hex)})`)) ? true : false });
      return json(await list(owner, { offset: url.searchParams.get("offset"), query: url.searchParams.get("q"), sort: url.searchParams.get("sort") || "recent" }));
    }
    if (body.operation === "palette") {
      const color = await paletteColor(body);
      return json({ color: (await rememberItemColors(owner, [color]))[0] });
    }
    if (body.operation === "customizePalette") {
      const hex = normalizePersonalHex(body.hex);
      if (!hex) return json({ error: "Enter a valid six-digit HEX color." }, 400);
      const origin = await paletteColor(body.origin || {}, { customize: true });
      if (body.requestId) return json({ color: await createIntentionalColor(owner, body, origin, "customizePalette") });
      const now = new Date().toISOString();
      const result = await request({ method: "POST", body: { records: [{ fields: {
        ...storedFields(owner, { ...origin, hex, name: body.name }),
        CreatedAt: now, UpdatedAt: now
      } }] } });
      return json({ color: asColor(result.records[0]) });
    }
    if (body.operation === "createColor") {
      return json({ color: await createIntentionalColor(owner, body, {}, body.source === "item" ? "item" : "library") });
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
        const usage = await countReferences(existing.id);
        if (usage) return json({ error: `This color is used in ${usage} ${usage === 1 ? "item" : "items"}.`, usage }, 409);
        await request({ id: existing.id, method: "PATCH", body: { fields: { RecordType: "archived", UpdatedAt: new Date().toISOString() } } });
        return json({ deleted: true });
      }
      const Hex = normalizePersonalHex(body.hex);
      if (!Hex) return json({ error: "Enter a valid six-digit HEX color." }, 400);
      const Name = String(body.name || "").trim().slice(0, 100);
      const intentional = isIntentionalColor(asColor(existing));
      if (Hex !== existing.fields.Hex || (intentional && Name !== (existing.fields.Name || ""))) {
        const usage = await countReferences(existing.id);
        if (usage && !(intentional ? customColorLinkingEnabled() : process.env.WARDROBE_LINKED_COLORS === "true")) {
          return json({ error: "Changing this color while it is used by linked items is not available.", usage }, 409);
        }
        const version = existing.fields.UpdatedAt || existing.fields.CreatedAt || "";
        if (usage && (body.confirmedHex !== existing.fields.Hex ||
          (intentional && (body.confirmedUsage !== usage || body.confirmedVersion !== version)))) {
          return json({ error: "Updating this color also updates linked items and outfits.", usage, currentHex: existing.fields.Hex, currentVersion: version }, 409);
        }
      }
      const fields = { Hex, Name, UpdatedAt: new Date().toISOString() };
      return json({ color: asColor(await request({ id: existing.id, method: "PATCH", body: { fields } })) });
    });
  } catch (error) {
    if (!error.status || error.status >= 500) console.error("My Colors:", error.message);
    return json({ error: error.status < 500 ? error.message : "My Colors is temporarily unavailable. Please try again." }, error.status || 503);
  }
}
