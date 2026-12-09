import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluationErrors, evaluationSections, evaluationTemplates, normalizeEvaluation, oliveChroma, professionalTraits } from "../shopify-theme/assets/ycs-review-evaluation.js";
import { diySnapshot, professionalReviewResponse, reviewActor, reviewAppearance, reviewEntitlement, reviewTransition } from "../app/services/professional-reviews.server.js";

const request = (params = "", input) => new Request("https://example.test/apps/palette-data?action=professionalReview" + params,
  input ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) } : {});

test("eye and hair descriptions are required; natural hair is required only for colored hair", () => {
  assert.throws(() => reviewAppearance({}), { status: 422 });
  const answers = { eyes: " Hazel ", hair: "Gray", colorsHair: false, beforeGray: "Dark brown" };
  assert.deepEqual(reviewAppearance(answers), { ...answers, eyes: "Hazel", naturalHair: "" });
  assert.throws(() => reviewAppearance({ ...answers, colorsHair: true }), { status: 422 });
  assert.equal(reviewAppearance({ ...answers, colorsHair: true, naturalHair: "Medium brown" }).naturalHair, "Medium brown");
});
const run = (params, customer, input) => professionalReviewResponse(request(params, input), {
  actorId: "123",
  query: async ({ variables }) => {
    assert.equal(variables.id, "gid://shopify/Customer/123");
    return { customer };
  }
});

test("review purchase and admin roles are independent and exact", () => {
  assert.deepEqual(reviewActor(["ycs_admin"]), { admin: true, purchased: false });
  assert.deepEqual(reviewActor(["ca_review"]), { admin: false, purchased: true });
  assert.deepEqual(reviewActor(["CA_REVIEW_EXTRA", "TRADE"]), { admin: false, purchased: false });
});

test("customer requests cannot select another customer or access the admin queue", async () => {
  await assert.rejects(run("&mode=admin", { tags: ["CA_REVIEW"] }), { status: 403 });
  await assert.rejects(run("&customer=456&summary=1", { tags: [] }), { status: 403 });
  await assert.rejects(run("&photo=other-photo", { tags: ["CA_REVIEW"] }), { status: 404 });
});

test("only administrators can reset the designated complimentary review", async () => {
  const target = "8932807803104";
  const record = { id: "test-review", status: "completed", entitlement: { type: "complimentaryTest" } };
  let stored = record;
  let mutations = 0;
  const runReset = ({ admin = true, customer = target, input, mode = "&mode=admin" } = {}) =>
    professionalReviewResponse(request(mode + "&customer=" + customer, input), {
      actorId: "123",
      query: async ({ variables }) => {
        if (variables.metafields) {
          mutations++;
          assert.deepEqual(variables.metafields, [{
            ownerId: "gid://shopify/Customer/" + target, namespace: "$app:professional-review", key: "review"
          }]);
          stored = null;
          return { metafieldsDelete: { deletedMetafields: [{ key: "review" }], userErrors: [] } };
        }
        return { customer: {
          id: variables.id,
          tags: variables.id.endsWith("/123") && admin ? ["YCS_ADMIN"] : ["CA_REVIEW"],
          professionalReview: stored ? { value: JSON.stringify(stored) } : null
        } };
      }
    });
  const input = { operation: "resetTestReview", reviewId: record.id };
  assert.equal((await (await runReset()).json()).canResetTestReview, true);
  await assert.rejects(runReset({ admin: false, input }), { status: 403 });
  await assert.rejects(runReset({ admin: false, mode: "", input }), { status: 403 });
  await assert.rejects(runReset({ customer: "456", input }), { status: 403 });
  await assert.rejects(runReset({ input: { ...input, reviewId: "stale" } }), { status: 409 });
  stored = { ...record, status: "delivering" };
  await assert.rejects(runReset({ input }), { status: 409 });
  stored = { ...record, entitlement: { type: "paid" } };
  await assert.rejects(runReset({ input }), { status: 409 });
  assert.equal(mutations, 0);
  stored = record;
  assert.deepEqual(await (await runReset({ input })).json(), { status: "purchased", record: null });
  assert.equal((await (await runReset()).json()).canResetTestReview, false);
  assert.equal(mutations, 1);
});

test("stored customer views omit professional drafts and notification addresses", async () => {
  const record = { status: "inProgress", draft: { explanation: "unpublished" }, notifications: [{ to: "secret@example.test" }] };
  const response = await run("&customer=456", { tags: ["CA_REVIEW"], professionalReview: { value: JSON.stringify(record) } });
  assert.deepEqual(await response.json(), { status: "inProgress", record: { status: "inProgress" } });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("customers can correct a queued review without opening another purchase", async (t) => {
  const record = {
    id: "review-id", status: "submitted", updatedAt: "2026-12-01", submittedAt: "2026-12-01",
    analysis: { complete: true, code: "CWM" }, entitlement: { type: "complimentaryTest" },
    photos: [{ id: "saved-photo", format: "jpeg" }, { id: "discarded-photo", format: "jpeg" }],
    eyePhoto: { id: "old-eye", format: "jpeg" }, notes: "Original", consents: []
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({ records: [] }));
  let stored = record;
  let writes = 0;
  const call = (params, input) => professionalReviewResponse(request(params, input), {
    actorId: "123",
    query: async ({ variables }) => {
      if (variables.values) {
        writes++;
        assert.equal(variables.values[0].compareDigest, "version");
        stored = JSON.parse(variables.values[0].value);
        return { metafieldsSet: { userErrors: [] } };
      }
      return { customer: { id: variables.id, tags: ["CA_REVIEW"],
        professionalReview: { value: JSON.stringify(stored), compareDigest: "version" } } };
    }
  });
  const input = { operation: "editSubmission", reviewId: record.id, updatedAt: record.updatedAt,
    consent: true, photos: ["saved-photo"], removeEyePhoto: true, notes: "Corrected",
    appearance: { eyes: "Hazel", hair: "Brown", colorsHair: false } };
  assert.equal((await (await call("&edit=1")).json()).analysis.code, "CWM");
  await assert.rejects(call("", { ...input, photos: ["someone-elses-photo"] }), { status: 409 });
  await assert.rejects(call("", { ...input, updatedAt: "stale" }), { status: 409 });
  await call("", input);
  assert.equal(stored.status, "submitted");
  assert.equal(stored.id, record.id);
  assert.equal(stored.submittedAt, record.submittedAt);
  assert.deepEqual(stored.entitlement, record.entitlement);
  assert.deepEqual(stored.photos, [record.photos[0]]);
  assert.equal(stored.eyePhoto, undefined);
  assert.equal(stored.appearance.eyes, "Hazel");
  assert.equal(stored.notes, "Corrected");
  for (const status of ["inProgress", "photosRequested", "delivering", "completed"]) {
    stored.status = status;
    await assert.rejects(call("&edit=1"), { status: 409 });
    await assert.rejects(call("", { ...input, updatedAt: stored.updatedAt }), { status: 409 });
  }
  assert.equal(writes, 1);
});

test("requires consent and rejects repeated submissions and customer findings", async () => {
  const buyer = { tags: ["CA_REVIEW"] };
  await assert.rejects(run("", buyer, { operation: "submit", consent: false }), /permission/);
  await assert.rejects(run("", buyer, { operation: "complete", code: "CWM" }), { status: 409 });
  assert.throws(() => reviewTransition("submitted", "submit", false), { status: 409 });
  assert.equal(reviewTransition("photosRequested", "submit", false), "inProgress");
  assert.equal(reviewTransition("inProgress", "complete", true), "delivering");
  assert.throws(() => reviewTransition("delivering", "draft", true), { status: 409 });
});

test("analyst start, draft, photo request, resume and delivery preserve the original review", async () => {
  const owner = "456";
  const original = { id: "test", status: "submitted", photos: [{ id: "original" }],
    analysis: { code: "CWM" }, notes: "Original notes", entitlement: { type: "tagGrant" } };
  let stored = structuredClone(original);
  let digest = 0;
  let grants = 0;
  let failGrant = true;
  const admin = (operation, fields = {}) => professionalReviewResponse(
    request("&mode=admin&customer=" + owner, { operation, ...fields }), {
      actorId: "123",
      query: async ({ query, variables }) => {
        if (query.includes("SaveReview")) {
          assert.equal(variables.values[0].compareDigest, String(digest));
          stored = JSON.parse(variables.values[0].value);
          digest++;
          return { metafieldsSet: { userErrors: [] } };
        }
        if (query.includes("DeliverPalette")) {
          assert.deepEqual(variables, { id: "gid://shopify/Customer/" + owner, tags: ["MO"] });
          if (failGrant) return { tagsAdd: { userErrors: [{ message: "Unavailable" }] } };
          grants++;
          return { tagsAdd: { userErrors: [] } };
        }
        return { customer: variables.id.endsWith("/123") ? { tags: ["YCS_ADMIN"] } : {
          id: variables.id, tags: ["CA_REVIEW"], professionalReview: { value: JSON.stringify(stored), compareDigest: String(digest) }
        } };
      }
    });
  await assert.rejects(admin("draft"), { status: 409 });
  await admin("start");
  assert.equal(stored.status, "inProgress");
  assert.equal(stored.startedBy, "123");
  assert.ok(stored.startedAt);
  const partial = normalizeEvaluation({ variant: "refine", introduction: "Hi Sam," });
  await admin("draft", { code: "CWL", evaluation: partial });
  assert.deepEqual(stored.draft, { code: "CWL", evaluation: partial });
  await admin("requestPhotos", { instructions: "Please send a daylight photo." });
  assert.equal(stored.status, "photosRequested");
  assert.equal(stored.draft.code, "CWL");
  await assert.rejects(admin("complete"), { status: 409 });
  stored = { ...stored, status: "inProgress", photosReadyAt: "2026-12-08", additionalPhotoIds: ["new-photo"],
    photos: [...stored.photos, { id: "new-photo" }] };
  await assert.rejects(admin("draft"), { status: 409 });
  await admin("resume");
  assert.equal(stored.photosReadyAt, undefined);
  await assert.rejects(admin("complete", { code: "MO", evaluation: partial }), { status: 422 });
  const result = { code: "MO", evaluation: normalizeEvaluation({
    ...evaluationTemplates("MO", "refine", { firstName: "Sam", diyName: "Clear Warm Medium" }), variant: "refine" }) };
  await assert.rejects(admin("complete", result), { status: 503 });
  assert.equal(stored.status, "delivering");
  failGrant = false;
  await admin("complete", result);
  await admin("complete", result);
  assert.equal(grants, 1);
  assert.equal(stored.status, "completed");
  assert.deepEqual(stored.findings.evaluation, result.evaluation);
  assert.equal(stored.findings.chroma, "Clear");
  assert.ok(evaluationSections(stored.findings).some(([heading]) => heading === "Chroma: Clear"));
  assert.deepEqual(stored.analysis, original.analysis);
  assert.equal(stored.notes, original.notes);
  assert.deepEqual(stored.photos, [{ id: "original" }, { id: "new-photo" }]);
});

test("professional templates distinguish Clear Olive from standard Clear and Soft", () => {
  for (const [code, depth] of [["LO", "Light"], ["MO", "Medium"], ["DO", "Deep"]]) {
    assert.deepEqual(professionalTraits(code), { depth, undertone: "Olive", chroma: "Clear" });
    const template = evaluationTemplates(code, "refine", { firstName: "Sam", diyName: "Clear Warm Medium" });
    assert.equal(template.chroma, oliveChroma);
    assert.match(template.introduction, /Hi Sam,[\s\S]+Clear Warm Medium/);
    assert.deepEqual(evaluationErrors(code, normalizeEvaluation({ ...template, variant: "refine" })), {});
    assert.match(evaluationErrors(code, normalizeEvaluation({ ...template, chroma: "", variant: "refine" })).chroma, /Complete/);
  }
  assert.notEqual(evaluationTemplates("CWM", "confirm").chroma, oliveChroma);
  assert.notEqual(evaluationTemplates("CWM", "confirm").chroma, evaluationTemplates("SCM", "confirm").chroma);
  assert.equal(professionalTraits("SWDG").depth, "Deep");
  assert.match(evaluationErrors("MO", normalizeEvaluation({ introduction: "Hi [First Name]" })).introduction, /placeholders/);
  assert.equal(evaluationSections({ explanation: "Original review", chroma: "Not applicable" }), null);
});

test("a review requires a recognized DIY result and complete preliminary traits", () => {
  const analysis = { analysisDepthDecision: "Medium", analysisUndertoneDecision: "Warm", analysisChromaDecision: "Clear Warm Medium" };
  assert.equal(diySnapshot({ PhotoTransform: JSON.stringify(analysis) }).code, "CWM");
  assert.equal(diySnapshot({ PhotoTransform: JSON.stringify({ ...analysis, analysisUndertoneDecision: "Medium Warm" }) }).undertone, "Warm");
  assert.equal(diySnapshot({ PhotoTransform: JSON.stringify({ ...analysis, analysisUndertoneDecision: "Medium Cool", analysisChromaDecision: "Clear Cool Medium" }) }).undertone, "Cool");
  assert.equal(diySnapshot({ PhotoTransform: JSON.stringify({ ...analysis, analysisUndertoneDecision: "Olive", analysisChromaDecision: "Medium Olive" }) }).undertone, "Olive");
  assert.equal(diySnapshot({ PhotoTransform: JSON.stringify({ ...analysis, analysisDepthDecision: "" }) }).complete, false);
  assert.equal(diySnapshot({ PhotoTransform: "bad data" }).complete, false);
});

test("a manually tagged customer can submit once without a Shopify order", async (t) => {
  const settings = { CLOUDINARY_CLOUD_NAME: "test-cloud", CLOUDINARY_API_KEY: "test-key", CLOUDINARY_API_SECRET: "test-secret" };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  let record;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = String(input);
    if (url.startsWith("https://api.airtable.com/")) return Response.json({ records: [{ id: "photo", fields: {
      CustomerId: "123", ActivePhotoUrl: "https://res.cloudinary.com/test-cloud/image/upload/example.jpg",
      PhotoTransform: JSON.stringify({ analysisDepthDecision: "Medium", analysisUndertoneDecision: "Warm", analysisChromaDecision: "Clear Warm Medium" })
    } }] });
    if (url.startsWith("https://res.cloudinary.com/")) return new Response("test", { headers: { "Content-Type": "image/jpeg" } });
    assert.match(url, /^https:\/\/api\.cloudinary\.com\//);
    return Response.json({ public_id: options.body.get("public_id"), type: "authenticated", format: "jpeg" });
  });
  const submit = (tags) => professionalReviewResponse(request("", {
    operation: "submit", consent: true, photos: ["photo"], appearance: { eyes: "Hazel", hair: "Brown", colorsHair: false }
  }), {
    actorId: "123",
    query: async ({ query, variables }) => {
      if (query.includes("SaveReview")) {
        record = JSON.parse(variables.values[0].value);
        return { metafieldsSet: { userErrors: [] } };
      }
      assert.match(query, /query ReviewCustomer/);
      return { customer: { id: variables.id, tags, professionalReview: record ? { value: JSON.stringify(record) } : null } };
    }
  });
  await assert.rejects(submit(["DIYMEMBER"]), { status: 403 });
  assert.equal((await (await submit(["DIYMEMBER", "CA_REVIEW"])).json()).status, "submitted");
  assert.deepEqual(record.entitlement, { type: "tagGrant" });
  await assert.rejects(submit(["CA_REVIEW"]), { status: 409 });
});

test("existing purchase metadata and the approved test reset classification are preserved", () => {
  const purchase = { orderId: "order", orderName: "#1000", lineId: "line" };
  assert.equal(reviewEntitlement("123", purchase), purchase);
  assert.equal(reviewEntitlement("8932807803104").type, "complimentaryTest");
  assert.equal(reviewEntitlement("123").type, "tagGrant");
});
