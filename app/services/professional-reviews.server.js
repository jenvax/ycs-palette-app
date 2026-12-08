import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { PALETTE_NAMES } from "./palette-codes.server.js";
import { evaluationErrors, normalizeEvaluation, professionalTraits } from "../../shopify-theme/assets/ycs-review-evaluation.js";

const namespace = "$app:professional-review";
const key = "review";
const complimentaryTestCustomer = "8932807803104";
const gid = (id) => "gid://shopify/Customer/" + id;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const json = (value) => Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
const text = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const consentText = "I authorize my reviewing color analyst to access my selected photos, DIY color analysis results and notes for the purpose of completing my professional color review.";
const field = `professionalReview: metafield(namespace: "${namespace}", key: "${key}") { value compareDigest }`;
const limit = 8 * 1024 * 1024;

export function reviewActor(tags) {
  const set = new Set((tags || []).map((tag) => String(tag).trim().toUpperCase()));
  return { admin: set.has("YCS_ADMIN"), purchased: set.has("CA_REVIEW") };
}

export function diySnapshot(fields = {}) {
  let data = {};
  try { data = JSON.parse(fields.PhotoTransform || fields.PhotoTransformJson || "{}") || {}; } catch { /* Incomplete analysis. */ }
  const depth = text(data.analysisDepthDecision, 80);
  const savedUndertone = text(data.analysisUndertoneDecision, 80);
  const result = text(data.analysisChromaDecision, 100);
  const code = Object.keys(PALETTE_NAMES).find((entry) => PALETTE_NAMES[entry].toLowerCase() === result.toLowerCase()) || "";
  const name = PALETTE_NAMES[code] || "";
  const undertone = name.split(" ")[1] || "";
  const chroma = /^(LO|MO|DO)$/.test(code) ? "Not applicable" : name.split(" ")[0];
  return { depth, undertone, chroma, code, name, complete: Boolean(depth && savedUndertone && code) };
}

export function reviewTransition(status, operation, admin) {
  const transitions = admin ? {
    start: { submitted: "inProgress" },
    resume: { inProgress: "inProgress" },
    requestPhotos: { inProgress: "photosRequested" },
    complete: { inProgress: "delivering", delivering: "delivering" },
    draft: { inProgress: "inProgress" }
  } : { submit: { purchased: "submitted", photosRequested: "inProgress" }, editSubmission: { submitted: "submitted" } };
  const next = transitions[operation]?.[status];
  if (!next) throw fail("This action is not available for the current review status.", 409);
  return next;
}

async function personalPhotos(owner) {
  if (!/^\d+$/.test(owner)) throw fail("Invalid customer.");
  const matches = [];
  for (const table of ["PersonalStudioPhotos", "CustomerPhotos"]) {
    const query = new URLSearchParams({ filterByFormula: `{CustomerId}="${owner}"` });
    do {
      const response = await fetch(`https://api.airtable.com/v0/${process.env.AIRTABLE_BASE_ID}/${table}?${query}`, {
        headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}` }, signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw fail("Could not load your prepared photos.", 503);
      const page = await response.json();
      for (const { id, fields } of page.records) {
        if (fields.IsArchived || String(fields.CustomerId) !== owner) continue;
        const source = fields.ActivePhotoUrl || fields.AdjustedPhotoUrl || fields.PhotoUrl || fields.OriginalPhotoUrl;
        if (source) matches.push({ id, source, analysis: diySnapshot(fields) });
      }
      query.delete("offset");
      if (page.offset) query.set("offset", page.offset);
    } while (query.has("offset"));
    if (matches.length) break;
  }
  return matches;
}

function cloudinarySignature(params) {
  return createHash("sha256").update(Object.keys(params).sort().map((name) => name + "=" + params[name]).join("&") + process.env.CLOUDINARY_API_SECRET).digest("hex");
}

async function imageBytes(source) {
  const url = new URL(source);
  if (url.origin !== "https://res.cloudinary.com" || !url.pathname.startsWith(`/${process.env.CLOUDINARY_CLOUD_NAME}/image/`)) {
    throw fail("This photo cannot be used for review. Prepare a new photo and try again.", 422);
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) });
  const type = response.headers.get("content-type")?.split(";")[0];
  if (!response.ok || !["image/jpeg", "image/png", "image/webp"].includes(type)) throw fail("Could not read a selected photo.", 422);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw fail("A selected photo is too large.", 422);
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return new Blob(chunks, { type });
}

async function snapshotPhoto(source, ref) {
  return storeReviewPhoto(await imageBytes(source), ref);
}

export function reviewAppearance(input = {}) {
  const eyes = text(input?.eyes, 1500);
  const hair = text(input?.hair, 1500);
  const colorsHair = input?.colorsHair;
  const naturalHair = colorsHair === true ? text(input.naturalHair, 1500) : "";
  if (!eyes || !hair || typeof colorsHair !== "boolean" || (colorsHair && !naturalHair)) {
    throw fail("Answer the eye and hair color questions before submitting.", 422);
  }
  return { eyes, hair, colorsHair, naturalHair, beforeGray: text(input.beforeGray, 1500) };
}

async function prepareEyePhoto(value) {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 2_796_230 ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw fail("Choose a JPEG, PNG, or WebP eye photo under 2 MB.", 422);
  }
  try {
    const input = Buffer.from(value.split(",")[1], "base64");
    if (input.length > 2 * 1024 * 1024) throw Error("Too large");
    const image = sharp(input, { limitInputPixels: 20_000_000 });
    const { format } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) throw Error("Invalid format");
    const bytes = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    return new Blob([bytes], { type: "image/jpeg" });
  } catch {
    throw fail("The eye photo could not be read. Choose another image or submit without one.", 422);
  }
}

async function storeReviewPhoto(file, ref) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) throw fail("Private review photo storage is unavailable.", 503);
  const params = { public_id: ref, overwrite: "false", type: "authenticated", timestamp: Math.floor(Date.now() / 1000), signature_algorithm: "sha256" };
  const { signature_algorithm: _algorithm, ...signed } = params;
  const form = new FormData();
  for (const [name, value] of Object.entries(params)) form.set(name, String(value));
  form.set("api_key", process.env.CLOUDINARY_API_KEY);
  form.set("signature", cloudinarySignature(signed));
  form.set("file", file, "photo." + file.type.split("/")[1]);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (!response.ok || result.type !== "authenticated" || result.public_id !== ref) throw fail("Could not securely preserve a selected photo.", 503);
  return { id: ref, format: result.format };
}

function photoResponse(blob) {
  return new Response(blob, { headers: {
    "Content-Type": blob.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"
  } });
}

async function reviewPhoto({ id, format }) {
  const params = { public_id: id, format, type: "authenticated", timestamp: Math.floor(Date.now() / 1000), expires_at: Math.floor(Date.now() / 1000) + 60 };
  const search = new URLSearchParams({ ...params, api_key: process.env.CLOUDINARY_API_KEY, signature: cloudinarySignature(params), signature_algorithm: "sha256" });
  const response = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/download?${search}`, { signal: AbortSignal.timeout(8000) });
  const blob = await response.blob();
  if (!response.ok || !["image/jpeg", "image/png", "image/webp"].includes(blob.type)) throw fail("The submitted photo could not be loaded.", 503);
  return photoResponse(blob);
}

const profile = async (query, id) => (await query({
  query: `query ReviewCustomer($id: ID!) { customer(id: $id) { id displayName firstName email tags ${field} } }`,
  variables: { id: gid(id) }
})).customer;
function loadRecord(customer) {
  const record = customer?.professionalReview ? JSON.parse(customer.professionalReview.value) : null;
  const requestedAt = record?.photoRequests?.[0]?.at;
  if (!requestedAt) return record;
  const responses = (record.consents || []).filter(({ at }) => at >= requestedAt);
  record.additionalPhotoIds ??= responses.flatMap(({ photoIds }) => photoIds || []);
  // Older submissions returned to Awaiting Review after a photo response.
  if (record.status === "submitted" && responses.length) {
    record.status = "inProgress";
    record.photosReadyAt = responses.at(-1).at;
  }
  return record;
}
const canResetTestReview = (target, record) =>
  target === complimentaryTestCustomer && record?.entitlement?.type === "complimentaryTest" &&
  Boolean(record.id) && record.status !== "delivering";

export function paidReviewLines(order, owner) {
  if (order?.customer?.id !== gid(owner) || order.cancelledAt ||
    !["PAID", "PARTIALLY_REFUNDED"].includes(order.displayFinancialStatus)) return [];
  return (order.lineItems?.nodes || []).filter((line) =>
    line.currentQuantity > 0 && line.product?.handle === "professional-color-analysis-review")
    .map((line) => ({ orderId: order.id, orderName: order.name, lineId: line.id }));
}

export async function purchaseReference(query, owner, previous) {
  if (owner === complimentaryTestCustomer && (!previous || previous.type === "complimentaryTest")) {
    return { type: "complimentaryTest", orderName: "Complimentary test review" };
  }
  if (previous?.type === "complimentaryTest") return undefined;
  const selection = `id name cancelledAt displayFinancialStatus customer { id }
    lineItems(first: 100) { nodes { id currentQuantity product { handle } } }`;
  if (previous?.orderId) {
    const { order } = await query({
      query: `query ReviewOrder($id: ID!) { order(id: $id) { ${selection} } }`,
      variables: { id: previous.orderId }
    });
    return paidReviewLines(order, owner).find(({ lineId }) => lineId === previous.lineId);
  }
  let after = null;
  do {
    const { orders } = await query({
      query: `query ReviewOrders($filter: String!, $after: String) {
        orders(first: 25, query: $filter, after: $after, sortKey: CREATED_AT, reverse: true) {
          nodes { ${selection} } pageInfo { hasNextPage endCursor }
        }
      }`, variables: { filter: "customer_id:" + owner, after }
    });
    for (const order of orders.nodes) {
      const [line] = paidReviewLines(order, owner);
      if (line) return line;
    }
    after = orders.pageInfo.hasNextPage ? orders.pageInfo.endCursor : null;
  } while (after);
}

async function save(query, customer, record) {
  const result = await query({
    query: `mutation SaveReview($values: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $values) { metafields { compareDigest } userErrors { code message } }
    }`,
    variables: { values: [{ namespace, key, type: "json", ownerId: customer.id,
      value: JSON.stringify(record), compareDigest: customer.professionalReview?.compareDigest ?? null }] }
  });
  const errors = result.metafieldsSet.userErrors;
  if (errors.length) throw fail("The review could not be saved. Refresh before trying again.", errors.some(({ code }) => code === "STALE_OBJECT") ? 409 : 503);
}

const presented = (record, admin) => {
  if (!record) return null;
  const { draft, notifications, ...publicRecord } = record;
  return admin ? record : publicRecord;
};

export async function professionalReviewResponse(request, { actorId, query }) {
  const url = new URL(request.url);
  const actor = await profile(query, actorId);
  const { admin, purchased } = reviewActor(actor?.tags);
  if (request.method === "GET" && url.searchParams.get("diyResult") === "1") {
    if (!actor?.tags.some(tag => String(tag).trim().toUpperCase() === "DIYMEMBER")) throw fail("DIY Color Analysis access is required.", 403);
    const photos = await personalPhotos(actorId);
    return json({ analysis: photos.find(photo => photo.analysis.complete)?.analysis || null });
  }
  const adminView = url.searchParams.get("mode") === "admin";
  if (adminView && !admin) throw fail("Administrator access is required.", 403);
  const target = adminView ? url.searchParams.get("customer") : actorId;
  if (adminView && !target && request.method === "GET") {
    const rows = [];
    let after = null;
    do {
      const { customers } = await query({ query: `query ReviewQueue($after: String) {
        customers(first: 100, after: $after, query: "tag:CA_REVIEW") {
          nodes { id displayName email ${field} } pageInfo { hasNextPage endCursor }
        }
      }`, variables: { after } });
      for (const customer of customers.nodes) {
        const record = loadRecord(customer);
        rows.push({ customerId: customer.id.split("/").pop(), name: customer.displayName, email: customer.email,
          status: record?.status || "purchased", photosReadyAt: record?.photosReadyAt,
          code: record?.analysis?.code, submittedAt: record?.submittedAt });
      }
      after = customers.pageInfo.hasNextPage ? customers.pageInfo.endCursor : null;
    } while (after);
    return json({ rows: rows.sort((a, b) => String(a.submittedAt || "~").localeCompare(String(b.submittedAt || "~"))) });
  }
  if (!/^\d+$/.test(target || "")) throw fail("Invalid review.");
  const customer = target === actorId ? actor : await profile(query, target);
  const record = loadRecord(customer);
  const entitled = target === actorId ? purchased : reviewActor(customer?.tags).purchased;
  if (!customer || (!entitled && !record)) throw fail("A professional review purchase is required.", 403);
  const status = record?.status || "purchased";
  if (request.method === "GET") {
    const photo = url.searchParams.get("photo");
    if (photo) {
      const snapshot = record?.photos.find(({ id }) => id === photo) || (record?.eyePhoto?.id === photo ? record.eyePhoto : null);
      if (!snapshot) throw fail("Photo not found.", 404);
      return reviewPhoto(snapshot);
    }
    if (url.searchParams.get("summary") === "1") return json({ status });
    const editing = !adminView && url.searchParams.get("edit") === "1";
    if (editing && (!entitled || status !== "submitted")) throw fail("This review can no longer be edited. Email support@yourcolorstyle.com for corrections.", 409);
    if (adminView || (!editing && !["purchased", "photosRequested"].includes(status))) return json({ status, record: presented(record, adminView),
      ...(adminView ? { customer: { name: customer.displayName, firstName: customer.firstName, email: customer.email },
        analystName: actor.displayName || "",
        canResetTestReview: canResetTestReview(target, record) } : {}) });
    const photos = await personalPhotos(actorId);
    const candidate = url.searchParams.get("candidate");
    if (candidate) {
      const selected = photos.find(({ id }) => id === candidate);
      if (!selected) throw fail("Photo not found.", 404);
      return photoResponse(await imageBytes(selected.source));
    }
    const analysis = photos.find(({ analysis }) => analysis.complete)?.analysis || photos[0]?.analysis || diySnapshot();
    return json({ status, record: presented(record, false),
      analysis: editing && analysis.complete ? analysis : record?.analysis || analysis, photos: photos.map(({ id }) => ({ id })) });
  }
  if (!entitled) throw fail("The purchase entitlement is not active.", 403);
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) throw fail("JSON request required.", 415);
  const input = await request.json();
  if (adminView && input.operation === "complete" && status === "completed" &&
      input.code === record.findings?.code && (record.findings.evaluation
        ? JSON.stringify(normalizeEvaluation(input.evaluation)) === JSON.stringify(normalizeEvaluation(record.findings.evaluation))
        : text(input.explanation, 8100) === record.findings.explanation)) {
    return json({ status, record });
  }
  if (input.operation === "resetTestReview") {
    if (!adminView || target !== complimentaryTestCustomer) throw fail("Test review reset is not allowed.", 403);
    if (!canResetTestReview(target, record) || input.reviewId !== record.id) {
      throw fail("This test review cannot be reset. Refresh before trying again.", 409);
    }
    const { metafieldsDelete } = await query({
      query: `mutation ResetTestReview($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) { deletedMetafields { key } userErrors { message } }
      }`,
      variables: { metafields: [{ ownerId: customer.id, namespace, key }] }
    });
    if (metafieldsDelete?.userErrors.length || !metafieldsDelete?.deletedMetafields?.[0]) {
      throw fail("The test review could not be reset. Refresh before trying again.", 503);
    }
    return json({ status: "purchased", record: null });
  }
  const editing = !adminView && input.operation === "editSubmission";
  if (editing && (status !== "submitted" || input.reviewId !== record?.id || input.updatedAt !== record?.updatedAt)) {
    throw fail("Your submission changed or is no longer editable. Refresh, or email support@yourcolorstyle.com for corrections.", 409);
  }
  if (adminView && status === "inProgress" && Boolean(record.photosReadyAt) !== (input.operation === "resume")) {
    throw fail("Resume the review after additional photos are submitted before evaluating.", 409);
  }
  const nextStatus = reviewTransition(status, input.operation, adminView);
  const now = new Date().toISOString();
  if (!adminView) {
    if (input.consent !== true) throw fail("Photo-sharing permission is required.");
    const appearance = !record || editing ? reviewAppearance(input.appearance) : record.appearance;
    const wanted = Array.isArray(input.photos) ? [...new Set(input.photos)] : [];
    if (wanted.length < 1 || wanted.length > 3) throw fail("Select one to three prepared photos.");
    const photos = await personalPhotos(actorId);
    const selected = wanted.map((id) => photos.find((photo) => photo.id === id) ||
      (editing ? record.photos.find((photo) => photo.id === id) : null));
    if (selected.some((photo) => !photo)) throw fail("One of the selected photos is no longer available.", 409);
    const latestAnalysis = photos.find(({ analysis }) => analysis.complete)?.analysis;
    const analysis = (editing && latestAnalysis) || record?.analysis || latestAnalysis;
    if (!analysis?.complete) throw fail("Complete your DIY analysis before submitting.");
    const entitlement = editing ? record.entitlement : await purchaseReference(query, actorId, record?.entitlement);
    if (!entitlement) throw fail("We could not verify an unused paid review purchase. Contact support for help.", 409);
    const reviewId = record?.id || randomUUID();
    const eyeFile = !record || editing ? await prepareEyePhoto(input.eyePhoto) : null;
    const snapshots = await Promise.all(selected.map((photo) =>
      photo.source ? snapshotPhoto(photo.source, `ycs-review-${randomUUID()}`) : photo));
    const eyePhoto = eyeFile ? await storeReviewPhoto(eyeFile, `ycs-review-${randomUUID()}`) :
      editing && input.removeEyePhoto === true ? undefined : record?.eyePhoto;
    const next = { ...record, id: reviewId, status: nextStatus, analysis,
      entitlement, assignedAnalyst: record?.assignedAnalyst || null,
      photos: [...(editing ? [] : record?.photos || []), ...snapshots], appearance, eyePhoto,
      notes: !record || editing ? text(input.notes, 4000) : record.notes,
      consents: [...(record?.consents || []), { at: now, text: consentText,
        photoIds: [...snapshots, ...(eyePhoto && (editing || eyeFile) ? [eyePhoto] : [])].map(({ id }) => id) }],
      submittedAt: record?.submittedAt || now, updatedAt: now };
    if (status === "photosRequested") {
      next.photosReadyAt = now;
      next.additionalPhotoIds = [...(record.additionalPhotoIds || []), ...snapshots.map(({ id }) => id)];
    }
    await save(query, customer, next);
    return json({ status: next.status, record: presented(next, false) });
  }
  const next = { ...record, status: nextStatus, assignedAnalyst: actorId, updatedAt: now };
  if (input.operation === "start") {
    next.startedAt = now;
    next.startedBy = actorId;
  }
  if (input.operation === "resume") delete next.photosReadyAt;
  if (input.operation === "requestPhotos") {
    const instructions = text(input.instructions, 4000);
    if (!instructions) throw fail("Add instructions for the customer.");
    next.photoRequests = [...(record.photoRequests || []), { at: now, instructions }];
  }
  if (["draft", "complete", "requestPhotos"].includes(input.operation) &&
      (input.operation !== "requestPhotos" || Object.hasOwn(input, "code"))) {
    const code = status === "delivering" ? record.draft.code : text(input.code, 8);
    if (code && !Object.hasOwn(PALETTE_NAMES, code)) throw fail("Choose a valid digital palette.");
    const evaluation = status === "delivering" ? record.draft.evaluation : normalizeEvaluation(input.evaluation);
    const explanation = (!Object.hasOwn(input, "evaluation") && status !== "delivering" && text(input.explanation, 8100)) ||
      record.draft?.explanation || "";
    next.draft = status === "delivering" ? record.draft : { code, evaluation, ...(explanation ? { explanation } : {}) };
    if (input.operation === "complete") {
      if (status !== "delivering" || evaluation) {
        const errors = Object.values(evaluationErrors(code, evaluation || normalizeEvaluation()));
        if (errors.length) throw fail(errors[0], 422);
        if (evaluation.variant === "confirm" && record.analysis?.code && record.analysis.code !== code) {
          throw fail("The professional color type differs from the DIY result. Choose another introduction variation.", 422);
        }
      } else if (!code || !explanation) throw fail("Choose a palette and add your explanation.");
      if (!await purchaseReference(query, target, record.entitlement)) throw fail("The review's paid order could not be verified.", 409);
      if (status !== "delivering") await save(query, customer, next);
      const result = await query({
        query: "mutation DeliverPalette($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { message } } }",
        variables: { id: gid(target), tags: [code] }
      });
      if (result.tagsAdd.userErrors.length) throw fail("Could not deliver the digital color palette.", 503);
      const current = await profile(query, target);
      const pending = loadRecord(current);
      if (pending?.status === "completed") return json({ status: "completed", record: pending });
      if (pending?.status !== "delivering" || pending.draft.code !== code) throw fail("The review changed while delivering.", 409);
      next.status = "completed";
      next.findings = { code, name: PALETTE_NAMES[code], ...professionalTraits(code),
        ...(evaluation ? { evaluation, analystName: text(actor.displayName, 150) } : { explanation }) };
      next.completedAt = now;
      delete next.draft;
      await save(query, current, next);
      return json({ status: next.status, record: next });
    }
  }
  await save(query, customer, next);
  return json({ status: next.status, record: next });
}
