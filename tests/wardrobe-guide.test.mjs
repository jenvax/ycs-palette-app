import assert from "node:assert/strict";
import test from "node:test";
import { guideModules, moduleLessons, visibleGuideLessons } from "../shopify-theme/assets/ycs-wardrobe-guide.js";

test("the guide preserves nine modules and stable, ordered lesson identifiers", () => {
  assert.deepEqual(guideModules.map(({ id }) => id), ["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  assert.deepEqual(guideModules.map(({ lessons }) => lessons.length), [5, 7, 11, 8, 7, 9, 8, 7, 6]);
  for (const module of guideModules) {
    const lessons = moduleLessons(module);
    assert.equal(new Set(lessons.map(({ id }) => id)).size, lessons.length);
    assert.equal(lessons[0].id, "introduction");
    assert.equal(lessons.at(-1).id, "practice");
    assert.equal(lessons.at(-1).number, undefined);
  }
  assert.equal(moduleLessons(guideModules[0])[0].title, "Welcome to Your Wardrobe Building Journey");
});

test("unpublished entries are omitted for members and retain their place in admin preview", () => {
  const module = guideModules[0];
  const content = new Map([
    ["1/introduction", { status: "draft" }],
    ["1/what-makes-a-wardrobe-work", { status: "published" }],
    ["1/practice", { status: "published" }]
  ]);
  assert.deepEqual(visibleGuideLessons(module, content).map(({ id }) => id), ["what-makes-a-wardrobe-work", "practice"]);
  assert.deepEqual(visibleGuideLessons(module, content, true), moduleLessons(module));
  assert.deepEqual(visibleGuideLessons(guideModules[1], content), []);
});
