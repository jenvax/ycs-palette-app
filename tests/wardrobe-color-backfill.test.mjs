import test from "node:test";
import assert from "node:assert/strict";
import { planWardrobeColorBackfill } from "../app/services/wardrobe-color-backfill.server.js";

test("backfill only adds reliable references and keeps ordered pattern snapshots", () => {
  const colors = [{ hex: "#fffFFF", name: "Ivory" }, { hex: "#000080", name: "Navy" }];
  const report = planWardrobeColorBackfill([{ id: "item", colors }], [
    { id: "ivory", hex: "#FFFFFF", name: "Ivory" },
    { id: "navy1", hex: "#000080", name: "Navy" },
    { id: "navy2", hex: "#000080", name: "Navy" }
  ]);
  assert.deepEqual(report.changes[0], {
    itemId: "item", before: colors, after: [{ ...colors[0], personalColorId: "ivory" }, colors[1]]
  });
  assert.deepEqual(report.unresolved, [{ itemId: "item", index: 1, hex: "#000080", reason: "ambiguous" }]);
  assert.equal(colors[0].personalColorId, undefined);
});
