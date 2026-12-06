import test from "node:test";
import assert from "node:assert/strict";
import { managementEmptyState } from "../shopify-theme/assets/ycs-wardrobe-management.js";

test("management empty states share configurable actions and decorative artwork", () => {
  const plain = managementEmptyState({ title: "My Colors", description: "No colors yet." });
  assert.match(plain, /<h2>My Colors<\/h2>/);
  assert.doesNotMatch(plain, /__art|__actions|__note/);
  const illustrated = managementEmptyState({
    title: "My Items", description: "No items yet.", reassurance: "Start with one.",
    action: '<button type="button">Add Item</button>', artwork: "<svg></svg>"
  });
  assert.match(illustrated, /ycs-management-empty--illustrated/);
  assert.match(illustrated, /<button type="button">Add Item<\/button>/);
  assert.match(illustrated, /aria-hidden="true"><svg><\/svg>/);
  assert.match(illustrated, /Start with one\./);
});
