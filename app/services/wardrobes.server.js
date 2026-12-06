/* global process */

import { garmentPatterns, resolveGarmentStyle, resolvePatternScale } from "../../shopify-theme/assets/ycs-garments.js";
import { wardrobePrivateHeaders } from "./wardrobe-beta.server.js";
import { createHash } from "node:crypto";
import { outfitSignature, suggestOutfits } from "./outfit-generation.server.js";
import { customColorLinkingEnabled, linkItemColors, readAccountColors, rememberItemColors, snapshotItemColors, withAccountColorWrite } from "./personal-colors.server.js";

async function rememberSnapshots(owner, colors, enabled, requestedColors) {
  if (!enabled) return true;
  const selected = new Set(cleanColors(requestedColors).filter((color) => color.personalColorId).map((color) => color.displayOrder));
  try { await rememberItemColors(owner, colors.filter((color) => !color.paletteCode && !selected.has(color.displayOrder))); return true; }
  catch { return false; }
}

const WARDROBE_TABLE = "WardrobeItems";
const DISPLAY_ORDER_FIELD = "DisplayOrder";
const ITEM_TYPES = new Set([
  "top",
  "bottom",
  "dress_jumpsuit",
  "outer_layer",
  "shoe",
  "bag"
]);

class AirtableRequestError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "AirtableRequestError";
    this.status = details.status;
    this.type = details.type;
  }
}


function cleanString(value) {
  const stringValue = String(value || "").trim();
  return stringValue || null;
}


function normalizeHex(value) {
  const raw = String(value || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
  return `#${raw.toUpperCase()}`;
}

function escapeFormulaValue(value) {
  return String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function airtableConfig() {
  return {
    baseId: process.env.AIRTABLE_BASE_ID,
    token: process.env.AIRTABLE_TOKEN,
    schemaToken: process.env.AIRTABLE_SCHEMA_TOKEN || process.env.AIRTABLE_TOKEN,
    tableName: process.env.AIRTABLE_WARDROBE_ITEMS_TABLE || WARDROBE_TABLE
  };
}

async function airtableRequest({ method = "GET", tableName, recordId, searchParams, fields, records, performUpsert, signal }) {
  const { baseId, token, tableName: defaultTableName } = airtableConfig();
  if (!baseId || !token) {
    throw new AirtableRequestError("Missing Airtable configuration", { status: 500 });
  }

  const encodedTable = encodeURIComponent(tableName || defaultTableName);
  const url = new URL(`https://api.airtable.com/v0/${baseId}/${encodedTable}${recordId ? `/${recordId}` : ""}`);

  if (searchParams) {
    searchParams.forEach((value, key) => url.searchParams.set(key, value));
  }

  const payload = fields ? { fields } : records ? { records, ...(performUpsert ? { performUpsert } : {}) } : null;
  const response = await fetch(url.toString(), {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(payload ? { "Content-Type": "application/json" } : {})
    },
    ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AirtableRequestError(
      data?.error?.message || data?.error?.type || "Airtable request failed",
      {
        status: response.status,
        type: data?.error?.type
      }
    );
  }

  return data;
}

async function fetchAllAirtableRecords({ tableName, formula }) {
  const records = [];
  let offset = "";

  do {
    const searchParams = new URLSearchParams();
    if (formula) searchParams.set("filterByFormula", formula);
    if (offset) searchParams.set("offset", offset);

    const data = await airtableRequest({ tableName, searchParams });
    records.push(...(data.records || []));
    offset = data.offset || "";
  } while (offset);

  return records;
}

function isMissingTable(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.status === 404
    || ["TABLE_NOT_FOUND", "NOT_FOUND", "INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND"].includes(error?.type)
    || message.includes("requested model was not found");
}

async function ensureWardrobeTable() {
  const { baseId, schemaToken, tableName } = airtableConfig();
  if (!baseId || !schemaToken) {
    throw new AirtableRequestError("Missing Airtable configuration", { status: 500 });
  }

  const response = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}/tables`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${schemaToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: tableName,
      description: "Wardrobe Builder wardrobes and items.",
      fields: [
        { name: "RecordType", type: "singleLineText" },
        { name: "OwnerCustomerId", type: "singleLineText" },
        { name: "WardrobeId", type: "singleLineText" },
        { name: "WardrobeName", type: "singleLineText" },
        { name: "ItemId", type: "singleLineText" },
        { name: "Description", type: "singleLineText" },
        { name: "ItemType", type: "singleLineText" },
        { name: "ColorsJson", type: "multilineText" },
        { name: DISPLAY_ORDER_FIELD, type: "number", options: { precision: 0 } },
        { name: "CreatedAt", type: "singleLineText" },
        { name: "UpdatedAt", type: "singleLineText" }
      ]
    })
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new AirtableRequestError(
      data?.error?.message || data?.error?.type || "Unable to create Airtable wardrobe table",
      {
        status: response.status,
        type: data?.error?.type
      }
    );
  }
}

async function ensureWardrobeDisplayOrderField() {
  const { baseId, schemaToken, tableName } = airtableConfig();
  if (!baseId || !schemaToken) {
    throw new AirtableRequestError("Missing Airtable configuration", { status: 500 });
  }

  const tablesResponse = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}/tables`, {
    headers: { Authorization: `Bearer ${schemaToken}` }
  });
  const tablesData = await tablesResponse.json().catch(() => ({}));
  if (!tablesResponse.ok) {
    throw new AirtableRequestError(
      tablesData?.error?.message || tablesData?.error?.type || "Unable to inspect Airtable wardrobe table",
      { status: tablesResponse.status, type: tablesData?.error?.type }
    );
  }

  const table = (tablesData.tables || []).find((entry) => entry.name === tableName);
  if (!table) return;
  if ((table.fields || []).some((field) => field.name === DISPLAY_ORDER_FIELD)) return;

  const fieldResponse = await fetch(`https://api.airtable.com/v0/meta/bases/${baseId}/tables/${table.id}/fields`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${schemaToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: DISPLAY_ORDER_FIELD,
      type: "number",
      options: { precision: 0 }
    })
  });
  const fieldData = await fieldResponse.json().catch(() => ({}));
  if (!fieldResponse.ok && fieldData?.error?.type !== "DUPLICATE_FIELD_NAME") {
    throw new AirtableRequestError(
      fieldData?.error?.message || fieldData?.error?.type || "Unable to create wardrobe order field",
      { status: fieldResponse.status, type: fieldData?.error?.type }
    );
  }
}

async function withWardrobeTableSetup(callback) {
  try {
    return await callback();
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    await ensureWardrobeTable();
    return callback();
  }
}

// Guide records share the wardrobe table but never a customer's record namespace.
const GUIDE_OWNER = "wardrobe-guide-content";
export const wardrobeGuideStore = {
  list: () => getOwnerRecords(GUIDE_OWNER),
  create: (records) => withWardrobeTableSetup(() => airtableRequest({
    method: "POST", records: records.map((fields) => ({ fields: { ...fields, OwnerCustomerId: GUIDE_OWNER } }))
  })),
  seed: (records) => withWardrobeTableSetup(() => airtableRequest({
    method: "PATCH",
    performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "ItemId"] },
    records: records.map((fields) => ({ fields: { ...fields, OwnerCustomerId: GUIDE_OWNER } }))
  })),
  update: (recordId, fields) => airtableRequest({ method: "PATCH", recordId, fields })
};


function cleanColors(colors) {
  if (!Array.isArray(colors)) return [];

  const seen = new Set();
  return colors
    .map((color, index) => {
      const hexCode = normalizeHex(color.hexCode || color.hex);
      const colorName = cleanString(color.colorName || color.name) || hexCode;
      const paletteCode = cleanString(color.paletteCode) || "";
      const paletteColorId = cleanString(color.paletteColorId);
      if (!hexCode || !colorName) return null;
      const personalColorId = cleanString(color.personalColorId);
      const identityKind = personalColorId ? "saved"
        : paletteCode && paletteColorId && color.identityKind !== "snapshot" ? "palette" : "snapshot";
      const key = identityKind === "saved" ? `saved:${personalColorId}`
        : identityKind === "palette" ? `palette:${paletteColorId}`
        : `snapshot:${hexCode}:${colorName}`;
      if (seen.has(key)) return null;
      seen.add(key);
      return {
        id: cleanString(color.id) || makeId("wcolor"),
        name: colorName,
        colorName,
        hex: hexCode,
        hexCode,
        paletteCode,
        ...(cleanString(color.personalColorId) ? { personalColorId: cleanString(color.personalColorId) } : {}),
        sourceType: paletteCode ? "palette" : "custom",
        identityKind,
        ...(paletteCode && paletteColorId ? { paletteColorId } : {}),
        displayOrder: index
      };
    })
    .filter(Boolean);
}

function parseAppearance(value) {
  try {
    const parsed = JSON.parse(String(value || "[]"));
    if (Array.isArray(parsed)) return { colors: parsed };
    if (Array.isArray(parsed?.colors)) return parsed;
  } catch {
    // Invalid legacy color data renders with the category default.
  }
  return { colors: [] };
}

function serializeAppearance(body, itemType, colors, previous = {}) {
  const pattern = body.pattern ?? previous.pattern;
  const garmentStyle = resolveGarmentStyle(itemType, body.garmentStyle ?? previous.garmentStyle).id;
  return JSON.stringify({
    ...(Array.isArray(previous.wardrobeIds) ? { wardrobeIds: previous.wardrobeIds } : {}),
    ...(previous.wardrobeOrder ? { wardrobeOrder: previous.wardrobeOrder } : {}),
    wishlist: (body.wishlist ?? previous.wishlist) === true,
    notes: String(body.notes ?? previous.notes ?? "").trim().slice(0, 1000),
    colors,
    garmentStyle,
    patternScale: resolvePatternScale(body.patternScale ?? previous.patternScale),
    pattern: Object.hasOwn(garmentPatterns, pattern) ? pattern : colors.length > 1 ? "color-block" : "solid"
  });
}

function itemWardrobeIds(fields) {
  const ids = parseAppearance(fields.ColorsJson).wardrobeIds;
  return Array.isArray(ids) ? ids : [String(fields.WardrobeId || "")].filter(Boolean);
}

function itemAssignmentFields(record, wardrobeIds) {
  return {
    WardrobeId: wardrobeIds[0],
    ColorsJson: JSON.stringify({ ...parseAppearance(record.fields.ColorsJson), wardrobeIds })
  };
}

async function setItemWardrobes(record, wardrobeIds) {
  await airtableRequest({ method: "PATCH", recordId: record.id, fields: itemAssignmentFields(record, wardrobeIds) });
}

async function removeItemAssignment(record, wardrobeId) {
  const remaining = itemWardrobeIds(record.fields).filter((id) => id !== wardrobeId);
  if (remaining.length) await setItemWardrobes(record, remaining);
  else await airtableRequest({ method: "DELETE", recordId: record.id });
}

function itemFromRecord(record) {
  const fields = record.fields || {};
  const displayOrder = Number(fields[DISPLAY_ORDER_FIELD]);
  const appearance = parseAppearance(fields.ColorsJson);
  const itemType = String(fields.ItemType || "");
  return {
    id: String(fields.ItemId || record.id),
    airtableRecordId: record.id,
    description: String(fields.Description || ""),
    wishlist: appearance.wishlist === true,
    notes: typeof appearance.notes === "string" ? appearance.notes : "",
    itemType,
    colors: appearance.colors,
    garmentStyle: resolveGarmentStyle(itemType, appearance.garmentStyle).id,
    patternScale: resolvePatternScale(appearance.patternScale),
    pattern: Object.hasOwn(garmentPatterns, appearance.pattern) ? appearance.pattern
      : appearance.colors.length > 1 ? "color-block" : "solid",
    displayOrder: Number.isFinite(displayOrder) ? displayOrder : null,
    wardrobeOrder: appearance.wardrobeOrder,
    wardrobeIds: itemWardrobeIds(fields),
    createdAt: String(fields.CreatedAt || record.createdTime || ""),
    updatedAt: String(fields.UpdatedAt || record.createdTime || "")
  };
}

function outfitFromRecord(record, validIds) {
  const fields = record.fields || {};
  let details;
  try { details = JSON.parse(fields.ColorsJson || "{}"); } catch { details = {}; }
  return {
    id: String(fields.ItemId || record.id),
    name: fields.Description || "Outfit",
    notes: typeof details?.notes === "string" ? details.notes : "",
    favorite: details?.favorite === true,
    itemIds: Array.isArray(details?.itemIds)
      ? [...new Set(details.itemIds)].filter((id) => validIds.has(id))
      : [],
    createdAt: fields.CreatedAt || record.createdTime || "",
    updatedAt: fields.UpdatedAt || record.createdTime || ""
  };
}

function wardrobeFromRecord(record, items, outfitRecords = []) {
  const fields = record.fields || {};
  const wardrobeId = String(fields.WardrobeId || record.id);
  const wardrobeItems = items
    .filter((item) => item.wardrobeIds.includes(wardrobeId))
    .map(({ wardrobeOrder, ...item }) => ({ ...item, displayOrder: wardrobeOrder?.[wardrobeId] ?? item.displayOrder }))
    .sort((a, b) => {
      const orderA = Number.isFinite(a.displayOrder) ? a.displayOrder : Number.MAX_SAFE_INTEGER;
      const orderB = Number.isFinite(b.displayOrder) ? b.displayOrder : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });

  const validIds = new Set(wardrobeItems.map((item) => item.id));
  const outfits = outfitRecords
    .filter((entry) => entry.fields?.WardrobeId === wardrobeId)
    .map((entry) => outfitFromRecord(entry, validIds))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return {
    id: wardrobeId,
    airtableRecordId: record.id,
    name: String(fields.WardrobeName || "Wardrobe"),
    items: wardrobeItems,
    outfits,
    itemCount: wardrobeItems.length,
    createdAt: String(fields.CreatedAt || record.createdTime || ""),
    updatedAt: String(fields.UpdatedAt || record.createdTime || "")
  };
}

async function getOwnerRecords(ownerCustomerId) {
  return withWardrobeTableSetup(() => fetchAllAirtableRecords({
    formula: `{OwnerCustomerId}="${escapeFormulaValue(ownerCustomerId)}"`
  }));
}

async function listWardrobes(ownerCustomerId) {
  const records = await getOwnerRecords(ownerCustomerId);
  return wardrobesFromRecords(records, await linkedColorsFor(ownerCustomerId, records));
}

export async function countWardrobeColorReferences(owner, colorId) {
  return new Set((await getOwnerRecords(owner))
    .filter(({ fields }) => fields?.RecordType === "item" && parseAppearance(fields.ColorsJson).colors.some((color) => color.personalColorId === colorId))
    .map(({ id, fields }) => fields.ItemId || id)).size;
}

async function linkedColorsFor(owner, records) {
  const linked = records.some(({ fields }) => fields?.RecordType === "item" &&
    parseAppearance(fields.ColorsJson).colors.some((color) => color.personalColorId));
  return linked ? new Map((await readAccountColors(owner)).map((color) => [color.id, color])) : new Map();
}

function applyLinkedColors(item, library) {
  return { ...item, colors: item.colors.map((color) => {
    const saved = library.get(color.personalColorId);
    return saved ? { ...color, name: saved.name || saved.hex, colorName: saved.name || saved.hex, hex: saved.hex, hexCode: saved.hex } : color;
  }) };
}
export async function readLegacyWardrobeColors(ownerCustomerId) {
  return (await getOwnerRecords(ownerCustomerId))
    .filter(({ fields }) => fields?.RecordType === "item")
    .flatMap(({ fields }) => parseAppearance(fields.ColorsJson).colors);
}

function wardrobesFromRecords(records, library = new Map()) {
  const wardrobeRecords = records.filter((record) => record.fields?.RecordType === "wardrobe");
  const itemRecords = records.filter((record) => record.fields?.RecordType === "item");
  const items = itemRecords.map((record) => applyLinkedColors(itemFromRecord(record), library));
  const outfits = records.filter((record) => record.fields?.RecordType === "outfit");
  const wardrobes = wardrobeRecords
    .map((record) => wardrobeFromRecord(record, items, outfits))
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

  return { wardrobes, unassignedItems: items.filter((item) => !item.wardrobeIds.length) };
}

async function createWardrobeRecord(ownerCustomerId, name) {
  const now = new Date().toISOString();
  return withWardrobeTableSetup(() => airtableRequest({
    method: "POST",
    fields: {
      RecordType: "wardrobe",
      OwnerCustomerId: ownerCustomerId,
      WardrobeId: makeId("wardrobe"),
      WardrobeName: name,
      CreatedAt: now,
      UpdatedAt: now
    }
  }));
}

async function findOwnedWardrobe(ownerCustomerId, wardrobeId) {
  const records = await withWardrobeTableSetup(() => fetchAllAirtableRecords({
    formula: `AND({RecordType}="wardrobe",{OwnerCustomerId}="${escapeFormulaValue(ownerCustomerId)}",{WardrobeId}="${escapeFormulaValue(wardrobeId)}")`
  }));
  return records[0] || null;
}

async function requireOwnedWardrobe(ownerCustomerId, wardrobeId) {
  const wardrobe = await findOwnedWardrobe(ownerCustomerId, wardrobeId);
  if (!wardrobe) {
    const error = new Error("Wardrobe not found");
    error.status = 404;
    throw error;
  }
  return wardrobe;
}

async function requireOwnedItem(ownerCustomerId, wardrobeId, itemId) {
  const records = await withWardrobeTableSetup(() => fetchAllAirtableRecords({
    formula: `AND({RecordType}="item",{OwnerCustomerId}="${escapeFormulaValue(ownerCustomerId)}",{ItemId}="${escapeFormulaValue(itemId)}")`
  }));

  const item = records.find(({ fields }) => {
    const ids = itemWardrobeIds(fields);
    return String(fields.ItemId) === itemId && (wardrobeId ? ids.includes(wardrobeId) : !ids.length);
  });
  if (!item) {
    const error = new Error("Wardrobe item not found");
    error.status = 404;
    throw error;
  }

  return item;
}

async function readWardrobe(ownerCustomerId, wardrobeId) {
  const [wardrobeRecord, records] = await Promise.all([
    requireOwnedWardrobe(ownerCustomerId, wardrobeId),
    getOwnerRecords(ownerCustomerId)
  ]);
  const library = await linkedColorsFor(ownerCustomerId, records);
  const items = records
    .filter((record) => record.fields?.RecordType === "item")
    .map((record) => applyLinkedColors(itemFromRecord(record), library));

  return wardrobeFromRecord(wardrobeRecord, items, records.filter((record) => record.fields?.RecordType === "outfit"));
}

const outfitActions = new Set(["createOutfit", "updateOutfit", "renameOutfit", "duplicateOutfit", "deleteOutfit", "favoriteOutfit"]);
const generating = new Map();

async function generateOutfits(ownerCustomerId, wardrobeId, requiredId, capsule) {
  const key = JSON.stringify([ownerCustomerId, wardrobeId]);
  if (generating.has(key)) {
    throw Object.assign(new Error("Outfits are already being created for this wardrobe."), { status: 409 });
  }
  generating.set(key, true);
  try {
    const { wardrobes } = await listWardrobes(ownerCustomerId);
    const wardrobe = wardrobes.find(({ id }) => id === wardrobeId);
    if (!wardrobe) throw Object.assign(new Error("Wardrobe not found"), { status: 404 });
    const required = requiredId && wardrobe.items.find(({ id }) => id === requiredId);
    if (requiredId && !required) throw Object.assign(new Error("Item not found in this wardrobe."), { status: 404 });
    if (required?.wishlist) throw Object.assign(new Error("Mark this piece as owned before generating outfits with it."), { status: 400 });
    const { combinations, insufficient, exhausted } = suggestOutfits(wardrobe.items, wardrobe.outfits, requiredId, { capsule });
    if (!combinations.length) return { created: 0, insufficient, exhausted, wardrobe };

    const takenNames = new Set(wardrobe.outfits.map(({ name }) => name.toLowerCase()));
    const takenIds = new Set(wardrobe.outfits.map(({ id }) => id));
    const now = new Date().toISOString();
    let number = 1;
    const records = combinations.map((itemIds) => {
      let name, id, attempt = 0;
      do name = "Outfit " + String(number++).padStart(2, "0"); while (takenNames.has(name.toLowerCase()));
      do {
        const hash = createHash("sha256").update(JSON.stringify([key, outfitSignature(itemIds), attempt++])).digest("hex");
        id = "outfit_auto_" + hash.slice(0, 32);
      } while (takenIds.has(id));
      takenIds.add(id);
      return { fields: { RecordType: "outfit", OwnerCustomerId: ownerCustomerId, WardrobeId: wardrobeId,
        ItemId: id, Description: name, ColorsJson: JSON.stringify({ itemIds, notes: "" }), CreatedAt: now, UpdatedAt: now } };
    });

    try {
      const result = await airtableRequest({ method: "PATCH", records,
        performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "WardrobeId", "ItemId"] } });
      const validIds = new Set(wardrobe.items.map(({ id }) => id));
      const saved = (result.records || []).map((record) => outfitFromRecord(record, validIds));
      if (saved.length !== records.length) throw new Error("Incomplete outfit batch response");
      return { created: result.createdRecords?.length ?? saved.length, exhausted,
        wardrobe: { ...wardrobe, outfits: [...saved, ...wardrobe.outfits] } };
    } catch (error) {
      console.error("Automatic outfit batch:", error.message);
      const refreshed = await readWardrobe(ownerCustomerId, wardrobeId).catch(() => null);
      const expected = new Set(records.map(({ fields }) => fields.ItemId));
      const created = refreshed?.outfits.filter(({ id }) => expected.has(id)).length ?? null;
      return { created, partial: created !== records.length, exhausted: created === records.length && exhausted, wardrobe: refreshed };
    }
  } finally {
    generating.delete(key);
  }
}

async function saveOutfit(ownerCustomerId, action, body) {
  const wardrobeId = cleanString(body.wardrobeId);
  if (action === "deleteOutfit") {
    const outfitId = cleanString(body.outfitId);
    if (!wardrobeId || !outfitId) throw Object.assign(new Error("Choose an outfit to delete."), { status: 400 });
    const searchParams = new URLSearchParams({ maxRecords: "1",
      filterByFormula: `AND({RecordType}="outfit",{OwnerCustomerId}="${escapeFormulaValue(ownerCustomerId)}",{WardrobeId}="${escapeFormulaValue(wardrobeId)}",{ItemId}="${escapeFormulaValue(outfitId)}")`
    });
    const signal = AbortSignal.timeout(8000);
    const { records = [] } = await airtableRequest({ searchParams, signal });
    if (!records.length) await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
    else {
      try { await airtableRequest({ method: "DELETE", recordId: records[0].id, signal }); }
      catch (error) { if (error.status !== 404) throw error; }
    }
    return { success: true };
  }
  const ownerRecords = await getOwnerRecords(ownerCustomerId);
  const records = ownerRecords.filter(({ fields }) => fields.WardrobeId === wardrobeId);
  if (!records.some((record) => record.fields?.RecordType === "wardrobe")) {
    throw Object.assign(new Error("Wardrobe not found"), { status: 404 });
  }
  const existing = records.find((record) => record.fields?.RecordType === "outfit" && record.fields.ItemId === body.outfitId);
  if (action !== "createOutfit" && !existing) {
    throw Object.assign(new Error("Outfit not found"), { status: 404 });
  }

  const validIds = new Set(ownerRecords
    .filter(({ fields }) => fields.RecordType === "item" && itemWardrobeIds(fields).includes(wardrobeId))
    .map(({ fields }) => fields.ItemId));
  if (action === "favoriteOutfit") {
    let details;
    try { details = JSON.parse(existing.fields.ColorsJson || "{}") || {}; } catch { details = {}; }
    const record = await airtableRequest({ method: "PATCH", recordId: existing.id,
      fields: { ColorsJson: JSON.stringify({ ...details, favorite: body.favorite === true }) } });
    return { outfit: outfitFromRecord(record, validIds) };
  }
  const name = cleanString(body.name);
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (!name || name.length > 100 || notes.length > 1000) {
    throw Object.assign(new Error("Enter an outfit name up to 100 characters and notes up to 1,000 characters."), { status: 400 });
  }
  const now = new Date().toISOString();
  const fields = { Description: name, UpdatedAt: now };
  if (action !== "renameOutfit") {
    const source = action === "duplicateOutfit" ? outfitFromRecord(existing, validIds) : null;
    const itemIds = source ? source.itemIds : body.itemIds;
    if (!Array.isArray(itemIds) || (!source && !itemIds.length) || itemIds.some((id) => !validIds.has(id))) {
      throw Object.assign(new Error("Choose items from this wardrobe before saving."), { status: 400 });
    }
    const signature = outfitSignature(itemIds);
    const current = existing && outfitFromRecord(existing, validIds);
    if (!(action === "updateOutfit" && outfitSignature(current.itemIds) === signature) &&
        records.some((entry) => entry.fields.RecordType === "outfit" && entry.id !== (action === "updateOutfit" ? existing.id : null)
          && outfitSignature(outfitFromRecord(entry, validIds).itemIds) === signature)) {
      throw Object.assign(new Error("An outfit with these pieces already exists in this wardrobe."), { status: 409 });
    }
    fields.ColorsJson = JSON.stringify({ itemIds: [...new Set(itemIds)], notes: source ? source.notes : notes,
      favorite: action === "updateOutfit" && current.favorite });
  }
  const creating = action === "createOutfit" || action === "duplicateOutfit";
  if (creating) {
    Object.assign(fields, { RecordType: "outfit", OwnerCustomerId: ownerCustomerId, WardrobeId: wardrobeId,
      ItemId: makeId("outfit"), CreatedAt: now });
  }
  const record = await airtableRequest({ method: creating ? "POST" : "PATCH",
    recordId: creating ? undefined : existing.id, fields });
  return { outfit: outfitFromRecord(record, validIds) };
}

async function prepareColorSlots(owner, colors, previous, validatePalette) {
  const resolved = await Promise.all(colors.map(async (color) => {
    if (color.identityKind !== "palette") return color;
    const existing = previous.find((entry) => !entry.personalColorId && entry.identityKind !== "snapshot" &&
      entry.paletteColorId === color.paletteColorId && entry.paletteCode === color.paletteCode);
    if (existing) return { ...color, hex: existing.hex || existing.hexCode, hexCode: existing.hex || existing.hexCode,
      name: existing.name || existing.colorName, colorName: existing.name || existing.colorName };
    if (!validatePalette) throw Object.assign(new Error("Could not verify this palette color."), { status: 503 });
    const current = await validatePalette(color);
    return { ...color, ...current, hexCode: current.hex, colorName: current.name };
  }));
  return snapshotItemColors(owner, resolved, previous, customColorLinkingEnabled());
}

export async function wardrobeResponse(request, ownerCustomerId, lockedBody, options = {}) {
  const responseHeaders = wardrobePrivateHeaders;
  try {
    if (request.method === "GET") {
      return Response.json(await listWardrobes(ownerCustomerId), { headers: responseHeaders });
    }

    const body = lockedBody ?? await request.json();
    const actionName = String(body.action || "").trim();
    const typedColors = body.colorIdentityVersion === 2;
    const linkColors = !typedColors && process.env.WARDROBE_LINKED_COLORS === "true" &&
      Boolean(body.savePersonalColors || (Array.isArray(body.colors) && body.colors.some((color) => color?.personalColorId)));
    const hasPersonalSelection = Array.isArray(body.colors) && body.colors.some((color) => color?.personalColorId);
    if (!lockedBody && (linkColors || (typedColors && hasPersonalSelection)) && ["createItem", "updateItem"].includes(actionName)) {
      return withAccountColorWrite(ownerCustomerId, () => wardrobeResponse(request, ownerCustomerId, body, options));
    }
    if (actionName === "generateOutfits") {
      return Response.json(await generateOutfits(ownerCustomerId, cleanString(body.wardrobeId), cleanString(body.requiredItemId),
        body.capsule === true), { headers: responseHeaders });
    }
    if (outfitActions.has(actionName)) {
      const key = JSON.stringify([ownerCustomerId, cleanString(body.wardrobeId)]);
      if (generating.has(key)) return Response.json({ error: "Another outfit change is in progress. Try again shortly." }, { status: 409, headers: responseHeaders });
      generating.set(key, true);
      try { return Response.json(await saveOutfit(ownerCustomerId, actionName, body), { headers: responseHeaders }); }
      finally { generating.delete(key); }
    }

    if (actionName === "createWardrobe") {
      const name = cleanString(body.name);
      if (!name) return Response.json({ error: "Wardrobe name is required" }, { status: 400, headers: responseHeaders });

      const record = await createWardrobeRecord(ownerCustomerId, name);

      return Response.json({ wardrobe: wardrobeFromRecord(record, []) }, { headers: responseHeaders });
    }

    if (actionName === "bulkAssignItems") {
      const ids = Array.isArray(body.itemIds) ? [...new Set(body.itemIds.map(cleanString).filter(Boolean))] : [];
      const targetId = cleanString(body.targetWardrobeId);
      const newName = cleanString(body.newWardrobeName);
      if (!ids.length || Boolean(targetId) === Boolean(newName) || (newName?.length ?? 0) > 100) {
        return Response.json({ error: "Select items and choose an existing or new wardrobe." }, { status: 400, headers: responseHeaders });
      }
      const records = await getOwnerRecords(ownerCustomerId);
      const items = new Map(records.filter(({ fields }) => fields.RecordType === "item")
        .map((record) => [String(record.fields.ItemId || record.id), record]));
      if (ids.some((id) => !items.has(id))) {
        return Response.json({ error: "One or more selected items could not be found." }, { status: 404, headers: responseHeaders });
      }
      const target = targetId ? records.find(({ fields }) => fields.RecordType === "wardrobe" && fields.WardrobeId === targetId)
        : await createWardrobeRecord(ownerCustomerId, newName);
      if (!target) return Response.json({ error: "Wardrobe not found" }, { status: 404, headers: responseHeaders });
      if (!targetId) records.push(target);
      const destination = target.fields.WardrobeId;
      const changes = ids.flatMap((id) => {
        const record = items.get(id);
        const memberships = itemWardrobeIds(record.fields);
        if (memberships.includes(destination)) return [];
        const fields = itemAssignmentFields(record, [...memberships, destination]);
        return [{ id: record.id, fields }];
      });
      const recordsById = new Map(records.map((record) => [record.id, record]));
      for (let offset = 0; offset < changes.length; offset += 10) {
        const batch = changes.slice(offset, offset + 10);
        await airtableRequest({ method: "PATCH", records: batch });
        for (const { id, fields } of batch) Object.assign(recordsById.get(id).fields, fields);
      }
      return Response.json({ ...wardrobesFromRecords(records, await linkedColorsFor(ownerCustomerId, records)), wardrobeName: target.fields.WardrobeName }, { headers: responseHeaders });
    }

    if (actionName === "renameWardrobe") {
      const wardrobeId = cleanString(body.wardrobeId);
      const name = cleanString(body.name);
      if (!wardrobeId) return Response.json({ error: "Missing wardrobeId" }, { status: 400, headers: responseHeaders });
      if (!name) return Response.json({ error: "Wardrobe name is required" }, { status: 400, headers: responseHeaders });

      const wardrobe = await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
      await airtableRequest({
        method: "PATCH",
        recordId: wardrobe.id,
        fields: {
          WardrobeName: name,
          UpdatedAt: new Date().toISOString()
        }
      });

      return Response.json({ wardrobe: await readWardrobe(ownerCustomerId, wardrobeId) }, { headers: responseHeaders });
    }

    if (actionName === "deleteWardrobe") {
      const wardrobeId = cleanString(body.wardrobeId);
      if (!wardrobeId) return Response.json({ error: "Missing wardrobeId" }, { status: 400, headers: responseHeaders });

      const wardrobe = await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
      const records = await getOwnerRecords(ownerCustomerId);
      const recordsToDelete = records.filter((record) => {
        const fields = record.fields || {};
        return fields.RecordType === "item" ? itemWardrobeIds(fields).includes(wardrobeId)
          : fields.RecordType === "outfit" && fields.WardrobeId === wardrobeId;
      });

      await Promise.all(recordsToDelete.map((record) => record.fields.RecordType === "item"
        ? removeItemAssignment(record, wardrobeId)
        : airtableRequest({ method: "DELETE", recordId: record.id })));
      await airtableRequest({ method: "DELETE", recordId: wardrobe.id });

      return Response.json({ success: true }, { headers: responseHeaders });
    }

    if (actionName === "createItem") {
      const wardrobeIds = [...new Set((Array.isArray(body.wardrobeIds) ? body.wardrobeIds : [body.wardrobeId]).map(cleanString).filter(Boolean))];
      const wardrobeId = wardrobeIds[0] || "";
      const description = cleanString(body.description);
      const itemType = cleanString(body.itemType);
      let colors = cleanColors(body.colors);

      if (!description) return Response.json({ error: "Description is required" }, { status: 400, headers: responseHeaders });
      if (!ITEM_TYPES.has(itemType)) return Response.json({ error: "Choose an item type" }, { status: 400, headers: responseHeaders });
      if (!colors.length) return Response.json({ error: "Select at least one color" }, { status: 400, headers: responseHeaders });

      const [wardrobe] = await Promise.all(wardrobeIds.map((id) => requireOwnedWardrobe(ownerCustomerId, id)));
      const now = new Date().toISOString();
      const requestId = /^[a-z0-9-]{16,80}$/i.test(body.clientRequestId || "") ? body.clientRequestId : "";
      const itemId = requestId ? "witem_" + createHash("sha256").update(ownerCustomerId + ":" + requestId).digest("hex").slice(0, 32) : makeId("witem");
      const wardrobeName = String(wardrobe?.fields?.WardrobeName || "");
      await ensureWardrobeDisplayOrderField();
      colors = typedColors ? await prepareColorSlots(ownerCustomerId, colors, [], options.validatePalette)
        : linkColors ? await linkItemColors(ownerCustomerId, colors) : await snapshotItemColors(ownerCustomerId, colors);
      const fields = {
        RecordType: "item",
        OwnerCustomerId: ownerCustomerId,
        WardrobeId: wardrobeId,
        WardrobeName: wardrobeName,
        ItemId: itemId,
        Description: description,
        ItemType: itemType,
        ColorsJson: serializeAppearance(body, itemType, colors, { wardrobeIds }),
        [DISPLAY_ORDER_FIELD]: Date.now(),
        CreatedAt: now,
        UpdatedAt: now
      };
      const itemRecord = requestId
        ? (await airtableRequest({ method: "PATCH", records: [{ fields }], performUpsert: { fieldsToMergeOn: ["OwnerCustomerId", "ItemId"] } })).records[0]
        : await airtableRequest({ method: "POST", fields });
      const colorsRemembered = await rememberSnapshots(ownerCustomerId, colors, !typedColors && !linkColors && body.savePersonalColors, body.colors);
      if (wardrobe && !body.savePersonalColors) await airtableRequest({
        method: "PATCH",
        recordId: wardrobe.id,
        fields: { UpdatedAt: now }
      });

      return Response.json(
        { item: itemFromRecord(itemRecord), colorsRemembered, wardrobe: wardrobe && !body.savePersonalColors ? await readWardrobe(ownerCustomerId, wardrobeId) : null },
        { headers: responseHeaders }
      );
    }

    if (actionName === "assignItem") {
      const wardrobeId = cleanString(body.wardrobeId);
      const targetWardrobeId = cleanString(body.targetWardrobeId);
      const item = await requireOwnedItem(ownerCustomerId, wardrobeId, cleanString(body.itemId));
      await requireOwnedWardrobe(ownerCustomerId, targetWardrobeId);
      const ids = itemWardrobeIds(item.fields);
      if (!ids.includes(targetWardrobeId)) await setItemWardrobes(item, [...ids, targetWardrobeId]);
      return Response.json({ wardrobe: await readWardrobe(ownerCustomerId, targetWardrobeId) }, { headers: responseHeaders });
    }

    if (actionName === "updateItem") {
      const wardrobeId = cleanString(body.wardrobeId);
      const itemId = cleanString(body.itemId);
      const description = cleanString(body.description);
      const itemType = cleanString(body.itemType);
      let colors = cleanColors(body.colors);

      if (!itemId) return Response.json({ error: "Missing itemId" }, { status: 400, headers: responseHeaders });
      if (!description) return Response.json({ error: "Description is required" }, { status: 400, headers: responseHeaders });
      if (!ITEM_TYPES.has(itemType)) return Response.json({ error: "Choose an item type" }, { status: 400, headers: responseHeaders });
      if (!colors.length) return Response.json({ error: "Select at least one color" }, { status: 400, headers: responseHeaders });

      if (wardrobeId) await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
      const item = await requireOwnedItem(ownerCustomerId, wardrobeId, itemId);
      const existingIds = itemWardrobeIds(item.fields);
      const requestedIds = Array.isArray(body.addToWardrobeIds) ? body.addToWardrobeIds : [];
      const replacing = Array.isArray(body.wardrobeIds);
      const nextIds = [...new Set((replacing ? body.wardrobeIds : [...existingIds, ...requestedIds]).map(cleanString).filter(Boolean))];
      await Promise.all(nextIds.filter((id) => !existingIds.includes(id)).map((id) => requireOwnedWardrobe(ownerCustomerId, id)));
      const appearance = parseAppearance(item.fields?.ColorsJson);
      colors = typedColors ? await prepareColorSlots(ownerCustomerId, colors, appearance.colors, options.validatePalette)
        : linkColors ? await linkItemColors(ownerCustomerId, colors) : await snapshotItemColors(ownerCustomerId, colors, appearance.colors);
      if (replacing || requestedIds.length) appearance.wardrobeIds = nextIds;
      const now = new Date().toISOString();
      const saved = await airtableRequest({
        method: "PATCH",
        recordId: item.id,
        fields: {
          Description: description,
          ItemType: itemType,
          ...(String(item.fields.WardrobeId || "") !== (nextIds[0] || "") ? { WardrobeId: nextIds[0] || "" } : {}),
          ColorsJson: serializeAppearance(body, itemType, colors, appearance),
          UpdatedAt: now
        }
      });

      const colorsRemembered = await rememberSnapshots(ownerCustomerId, colors, !typedColors && !linkColors && body.savePersonalColors, body.colors);
      return Response.json({ item: itemFromRecord(saved), colorsRemembered, wardrobe: wardrobeId && !body.savePersonalColors ? await readWardrobe(ownerCustomerId, wardrobeId) : null }, { headers: responseHeaders });
    }

    if (actionName === "reorderItems") {
      const wardrobeId = cleanString(body.wardrobeId);
      const orderedItems = Array.isArray(body.items) ? body.items : [];

      if (!wardrobeId) return Response.json({ error: "Missing wardrobeId" }, { status: 400, headers: responseHeaders });
      if (!orderedItems.length) return Response.json({ error: "Missing wardrobe item order" }, { status: 400, headers: responseHeaders });

      const wardrobe = await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
      const itemIds = new Set();
      const cleanedItems = orderedItems.map((entry, index) => {
        const itemId = cleanString(entry?.itemId);
        const itemType = cleanString(entry?.itemType);
        if (!itemId || !ITEM_TYPES.has(itemType) || itemIds.has(itemId)) return null;
        itemIds.add(itemId);
        return { itemId, itemType, displayOrder: index };
      });

      if (cleanedItems.some((entry) => !entry)) {
        return Response.json({ error: "Invalid wardrobe item order" }, { status: 400, headers: responseHeaders });
      }

      await ensureWardrobeDisplayOrderField();
      const records = await getOwnerRecords(ownerCustomerId);
      const wardrobeItemRecords = records.filter((record) => {
        const fields = record.fields || {};
        return fields.RecordType === "item" && itemWardrobeIds(fields).includes(wardrobeId);
      });
      const recordByItemId = new Map(wardrobeItemRecords.map((record) => [String(record.fields?.ItemId || record.id), record]));

      if (cleanedItems.some((entry) => !recordByItemId.has(entry.itemId))) {
        return Response.json({ error: "Wardrobe item not found" }, { status: 404, headers: responseHeaders });
      }

      const now = new Date().toISOString();
      await Promise.all(cleanedItems.map((entry) => {
        const record = recordByItemId.get(entry.itemId);
        const appearance = parseAppearance(record.fields.ColorsJson);
        return airtableRequest({
          method: "PATCH",
          recordId: record.id,
          fields: {
            ItemType: entry.itemType,
            ColorsJson: JSON.stringify({ ...appearance, wardrobeOrder: {
              ...appearance.wardrobeOrder, [wardrobeId]: entry.displayOrder
            } }),
            UpdatedAt: now
          }
        });
      }));
      await airtableRequest({
        method: "PATCH",
        recordId: wardrobe.id,
        fields: { UpdatedAt: now }
      });

      return Response.json({ wardrobe: await readWardrobe(ownerCustomerId, wardrobeId) }, { headers: responseHeaders });
    }

    if (actionName === "deleteItem" || actionName === "removeFromWardrobe") {
      const wardrobeId = cleanString(body.wardrobeId);
      const itemId = cleanString(body.itemId);
      if (!wardrobeId && actionName !== "deleteItem") return Response.json({ error: "Missing wardrobeId" }, { status: 400, headers: responseHeaders });
      if (!itemId) return Response.json({ error: "Missing itemId" }, { status: 400, headers: responseHeaders });

      if (wardrobeId) await requireOwnedWardrobe(ownerCustomerId, wardrobeId);
      const item = await requireOwnedItem(ownerCustomerId, wardrobeId, itemId);
      if (actionName === "deleteItem") {
        await airtableRequest({ method: "DELETE", recordId: item.id });
        return Response.json({ success: true }, { headers: responseHeaders });
      }
      await removeItemAssignment(item, wardrobeId);

      return Response.json({ success: true, wardrobe: await readWardrobe(ownerCustomerId, wardrobeId) }, { headers: responseHeaders });
    }

    return Response.json({ error: "Unknown wardrobe action" }, { status: 400, headers: responseHeaders });
  } catch (error) {
    console.error("wardrobes action failed:", error);
    return Response.json(
      { error: error.message || "Failed to update wardrobes" },
      { status: error.status || 500, headers: responseHeaders }
    );
  }
}
