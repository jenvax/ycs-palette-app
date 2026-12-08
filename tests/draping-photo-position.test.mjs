import test from "node:test";
import assert from "node:assert/strict";
import { saveDrapingPhotoPosition } from "../app/services/draping-photo-position.server.js";

const position = { x: -27, y: 15, scale: 1.25 };

for (const photoSource of ["PersonalStudioPhotos", "CustomerPhotos"]) {
  test(`saves the exact loaded ${photoSource} record without erasing other settings`, async () => {
    const photoId = "recLoaded";
    await saveDrapingPhotoPosition("123", { photoId, photoSource, photoTransform: position }, {
      find: async (source, formula) => {
        assert.equal(source, photoSource);
        assert.match(formula, /\{CustomerId\}="123".*RECORD_ID\(\)="recLoaded"/);
        return [{ id: photoId, fields: { CustomerId: "123", PhotoTransform: '{"analysisDepthDecision":"Medium","scale":1}',
          PhotoTransformJson: '{"lipMask":{"test":1}}' } }];
      },
      update: async (source, id, fields) => {
        assert.equal(source, photoSource);
        assert.equal(id, photoId);
        assert.deepEqual(JSON.parse(fields.PhotoTransform), { lipMask: { test: 1 }, analysisDepthDecision: "Medium", ...position });
      }
    });
  });
}

test("rejects a missing, archived, or differently owned photo rather than saving another record", async () => {
  const input = { photoId: "recLoaded", photoSource: "PersonalStudioPhotos", photoTransform: position };
  for (const rows of [[], [{ id: "recLoaded", fields: { CustomerId: "456" } }],
    [{ id: "recLoaded", fields: { CustomerId: "123", IsArchived: true } }], [{ id: "recOther", fields: { CustomerId: "123" } }]]) {
    await assert.rejects(saveDrapingPhotoPosition("123", input, {
      find: async () => rows, update: async () => assert.fail("Unexpected update")
    }), { status: 404 });
  }
});
