const tables = new Set(["PersonalStudioPhotos", "CustomerPhotos"]);
const failure = (message, status) => Object.assign(new Error(message), { status });

export async function saveDrapingPhotoPosition(owner, input, { find, update }) {
  const { photoId, photoSource, photoTransform } = input || {};
  if (!/^\d+$/.test(owner) || typeof photoId !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(photoId) ||
      !tables.has(photoSource) || !photoTransform || !["x", "y", "scale"].every((key) => Number.isFinite(photoTransform[key])) ||
      photoTransform.scale <= 0) throw failure("Invalid photo position.", 400);

  const identifier = photoId.startsWith("rec") ? `RECORD_ID()="${photoId}"` : `{PhotoId}="${photoId}"`;
  const ownerMatch = `{CustomerId}="${owner}"`;
  const filters = [ownerMatch, identifier];
  if (photoSource === "PersonalStudioPhotos") filters.push("NOT({IsArchived})");
  const record = (await find(photoSource, `AND(${filters.join(",")})`)).find(({ id, fields }) =>
    String(fields.CustomerId) === owner && !fields.IsArchived && (id === photoId || fields.PhotoId === photoId));
  if (!record) throw failure("Photo not found in your gallery.", 404);

  let previous = {};
  for (const value of [record.fields.PhotoTransformJson, record.fields.PhotoTransform]) {
    try {
      const parsed = JSON.parse(value || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) Object.assign(previous, parsed);
    } catch { /* Ignore a malformed historical transform. */ }
  }
  const { x, y, scale } = photoTransform;
  await update(photoSource, record.id, { PhotoTransform: JSON.stringify({ ...previous, x, y, scale }) });
}
