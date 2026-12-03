import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { garmentLibrary, garmentPatterns, renderGarmentArtwork } from "../shopify-theme/assets/ycs-garments.js";
import { masters } from "../shopify-theme/assets/ycs-garment-artwork.js";

const raster = (svg) => sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();

test("Approved masters use stable library styles and preserve all nine fills", async () => {
  for (const [id, master] of Object.entries(masters)) {
    const style = garmentLibrary[id === "shoe" ? "ankle-boots" : id];
    assert.equal(master.outline, style.outline);
    if (id !== "pants") assert.equal(master.viewBox, style.viewBox);
    for (const hex of ["FFFFFF", "FBF5E7", "C2986D", "686744", "005258", "192D4D", "F87467", "691D3D", "171517"]) {
      const pixels = await raster(renderGarmentArtwork({ colors: [{ hex }] }, master));
      const expected = Buffer.from(hex + "ff", "hex");
      let exact = 0;
      let opaque = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index + 3] !== 255) continue;
        opaque++;
        if (pixels.subarray(index, index + 4).equals(expected)) exact++;
      }
      assert.equal(pixels[3], 0);
      assert.ok(opaque > 1300 && exact / opaque > .7, `${id}: ${hex} (${exact / opaque})`);
    }
  }
});

test("sweater patterns share the solid silhouette and allocate unique IDs", async () => {
  const colors = [{ hex: "FBF5E7" }, { hex: "005258" }, { hex: "F87467" }];
  const silhouette = { ...masters.sweater, layers: {}, details: "" };
  const solid = await raster(renderGarmentArtwork({ colors, pattern: "solid" }, silhouette));
  const ids = new Set();
  for (const pattern of Object.keys(garmentPatterns).filter((id) => id !== "solid")) {
    const svg = renderGarmentArtwork({ colors, pattern }, masters.sweater);
    const id = svg.match(/<pattern id="([^"]+)"/)[1];
    assert.ok(!ids.has(id));
    ids.add(id);
    assert.ok(svg.indexOf(`fill="url(#${id})"`) < svg.indexOf(masters.sweater.details));
    const patterned = await raster(renderGarmentArtwork({ colors, pattern }, silhouette));
    for (let index = 3; index < solid.length; index += 4) {
      assert.equal(patterned[index], solid[index], `${pattern} alpha at ${index}`);
    }
  }
});

test("seam ink adapts and pattern scale remains inside the original contour", () => {
  for (const hex of ["C2986D", "F87467", "FFFFFF", "FBF5E7"]) {
    assert.match(renderGarmentArtwork({ colors: [{ hex }] }, masters.sweater), /stroke="#231b21"/);
  }
  assert.match(renderGarmentArtwork({ colors: [{ hex: "171517" }] }, masters.sweater), /stroke="#fff4e9"/);
  const sample = { colors: [{ hex: "FBF5E7" }, { hex: "005258" }], pattern: "checks" };
  const medium = renderGarmentArtwork({ ...sample, patternScale: "medium" }, masters.sweater);
  assert.match(medium, /stroke="#fff4e9".+stroke="#231b21"/);
  assert.doesNotMatch(medium, /patternTransform/);
  for (const [patternScale, scale] of [["small", .65], ["large", 1.5]]) {
    const svg = renderGarmentArtwork({ ...sample, patternScale }, masters.sweater);
    assert.ok(svg.includes(`patternTransform="scale(${scale})"`));
    assert.ok(svg.includes(`d="${masters.sweater.outline}" fill="url(#`));
  }
});
