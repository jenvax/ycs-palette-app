import test from "node:test";
import assert from "node:assert/strict";
import { wardrobeGuideResponse, sanitizeGuideHtml, curriculumSeeds } from "../app/services/wardrobe-guide.server.js";

function fixture() {
  const records = [];
  const store = {
    list: async () => structuredClone(records),
    create: async (batch) => records.push(...batch.map((fields, index) => ({ id: `rec${records.length + index}`, fields }))),
    update: async (id, fields) => Object.assign(records.find((entry) => entry.id === id).fields, fields)
  };
  store.seed = store.create;
  const call = async ({ admin = true, query = "", body } = {}) => {
    const request = new Request("https://example.test/guide?" + query, body ? { method: "POST", body: JSON.stringify(body) } : {});
    const response = await wardrobeGuideResponse(request, { admin, store });
    return { status: response.status, body: await response.json() };
  };
  return { records, call };
}

test("the complete curriculum seeds once without replacing edits or restoring deletions", async () => {
  const { records, call } = fixture();
  const seed = await call({ body: { operation: "seed" } });
  assert.equal(seed.body.created, 95);
  assert.equal(seed.body.modules.length, 9);
  const lessons = seed.body.modules.flatMap(({ lessons }) => lessons);
  assert.equal(lessons.length, 86);
  assert.ok(lessons.every(({ status }) => status === "draft"));
  assert.equal(curriculumSeeds(records).length, 0);
  await call({ body: { operation: "delete", id: lessons[0].id } });
  assert.equal((await call({ body: { operation: "seed" } })).body.created, 0);
  assert.equal((await call({ query: "preview=1" })).body.modules[0].lessons.length, 6);
});

test("only admins may mutate or read drafts; saving draft does not replace published body or URL", async () => {
  const { call } = fixture();
  assert.equal((await call({ admin: false, body: { operation: "seed" } })).status, 403);
  const { body } = await call({ body: { operation: "seed" } });
  const lesson = body.modules[0].lessons[0];
  const idQuery = `id=${lesson.id}`;
  const draft = { ...lesson, html: "<h3>First revision</h3>" };
  assert.equal((await call({ admin: false, query: `preview=1&${idQuery}` })).status, 404);
  assert.equal((await call({ body: { ...draft, operation: "publish", html: "" } })).status, 400);
  assert.equal((await call({ body: { ...draft, operation: "publish" } })).status, 200);
  assert.equal((await call({ body: { ...draft, operation: "draft", slug: "revised", moduleId: "2", html: "<p>New draft</p>" } })).status, 200);
  assert.equal((await call({ admin: false, query: idQuery })).body.html, "<h3>First revision</h3>");
  assert.equal((await call({ query: `preview=1&${idQuery}` })).body.html, "<p>New draft</p>");
  assert.equal((await call({ admin: false })).body.modules[0].lessons[0].slug, "introduction");
  assert.equal((await call({ query: "preview=1" })).body.modules[1].lessons.find(({ id }) => id === lesson.id).slug, "revised");
  await call({ body: { operation: "unpublish", id: lesson.id } });
  assert.equal((await call({ admin: false, query: idQuery })).status, 404);
});

test("rich lessons retain safe markup and supported video embeds", () => {
  const html = sanitizeGuideHtml(`<h3>A title</h3><p><strong>Text</strong></p><img src="https://cdn.shopify.com/example.jpg" alt="Example" onerror="bad()">
    <iframe src="https://www.youtube-nocookie.com/embed/aaaaaaaaaaa" title="Lesson" data-guide-video></iframe>
    <iframe src="https://other.example/video"></iframe><a href="javascript:bad()">Link</a><script>bad()</script>
    <span class="ycs-guide-swatch" style="background-color:#123456;position:fixed">Blue</span>`);
  assert.match(html, /<strong>Text<\/strong>/);
  assert.match(html, /cdn\.shopify\.com/);
  assert.match(html, /youtube-nocookie/);
  assert.match(html, /background-color:#123456/);
  assert.doesNotMatch(html, /other\.example|javascript|onerror|position|bad\(\)/);
});
