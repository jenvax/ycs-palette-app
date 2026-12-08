import test from "node:test";
import assert from "node:assert/strict";
import { replaceTrainingOffer } from "../shopify-theme/assets/ycs-training-next-step.js";

function fixture({ mediaInsideOffer = false, bothOffers = true } = {}) {
  const calls = [];
  const template = { content: { cloneNode: () => "new offer" } };
  const professional = {};
  const section = {
    textContent: "Your Next Step",
    contains: (node) => node === professional,
    querySelector: () => mediaInsideOffer ? {} : null,
    matches: () => false,
    replaceWith: (node) => calls.push(node)
  };
  const diy = { parentElement: { contains: () => false, parentElement: section } };
  const content = { querySelector: (selector) => selector.endsWith('="diy"]') ? diy : bothOffers ? professional : null };
  section.parentElement = content;
  return { content, template, calls };
}

test("replaces the matching two-offer block without replacing its content parent", () => {
  const { content, template, calls } = fixture();
  assert.equal(replaceTrainingOffer(content, template), true);
  assert.deepEqual(calls, ["new offer"]);
});

test("leaves ambiguous content or content containing training media alone", () => {
  for (const options of [{ mediaInsideOffer: true }, { bothOffers: false }]) {
    const { content, template, calls } = fixture(options);
    assert.equal(replaceTrainingOffer(content, template), false);
    assert.deepEqual(calls, []);
  }
});
