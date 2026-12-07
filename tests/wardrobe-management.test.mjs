import test from "node:test";
import assert from "node:assert/strict";
import { managementEmptyState } from "../shopify-theme/assets/ycs-wardrobe-management.js";
import { cardActionFooter, collectionCount, managementSwatches } from "../shopify-theme/assets/ycs-management-cards.js";

test("shared management footer keeps actions explicit and omits them for immutable cards", () => {
  const editable = cardActionFooter({ name: 'Ivory "sample"', editLabel: "Rename",
    edit: 'data-action="rename"', remove: 'data-action="delete"' });
  assert.match(editable, /data-card-edit data-action="rename"/);
  assert.match(editable, /data-card-delete data-action="delete"/);
  assert.match(editable, /aria-label="Delete Ivory &quot;sample&quot;"/);
  assert.doesNotMatch(editable, /<details/);
  assert.doesNotMatch(cardActionFooter({ visible: false }), /<button/);
});

test("management swatches retain every valid color and collection counts are singular-aware", () => {
  const colors = Array.from({ length: 14 }, (_, i) => ({ hex: "#FFF1F0", name: "Color " + i }));
  const markup = managementSwatches(colors, { compact: true });
  assert.equal((markup.match(/data-management-swatch /g) || []).length, colors.length);
  assert.match(markup, /data-swatch-overflow aria-expanded="false"/);
  assert.match(markup, /aria-label="Color 13"/);
  assert.match(collectionCount(1, 1, "item"), />1 item</);
  assert.match(collectionCount(2, 5, "outfit"), /Showing 2 of 5 outfits/);
});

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
