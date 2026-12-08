import test from "node:test";
import assert from "node:assert/strict";
import { replaceTrainingOffer } from "../shopify-theme/assets/ycs-training-next-step.js";

function fixture({ mediaInsideOffer = false, bothOffers = true, certification = false } = {}) {
  const calls = [];
  const notes = [];
  const replacement = { firstElementChild: { append: (note) => notes.push(...note.children) } };
  const template = { content: { cloneNode: () => replacement } };
  const professional = {};
  const section = {
    textContent: "Your Next Step",
    contains: (node) => node === professional,
    querySelector: () => mediaInsideOffer ? {} : null,
    matches: () => false,
    replaceWith: (node) => calls.push(node)
  };
  const diy = { parentElement: { contains: () => false, parentElement: section } };
  section.children = [
    { contains: (node) => node === diy },
    { contains: (node) => node === professional, textContent: "Membership does not include certification." }
  ];
  if (certification) section.children.push(
    { contains: () => false, textContent: "Certification", cloneNode: () => "Original certification heading" },
    { contains: () => false, textContent: "Learn more", cloneNode: () => "Original certification link" }
  );
  const content = {
    ownerDocument: { createElement: () => ({ children: [], append(...nodes) { this.children.push(...nodes); } }) },
    querySelector: (selector) => selector.endsWith('="diy"]') ? diy : bothOffers ? professional : null
  };
  section.parentElement = content;
  return { content, template, calls, notes, replacement };
}

test("replaces the matching two-offer block without replacing its content parent", () => {
  const { content, template, calls, replacement, notes } = fixture();
  assert.equal(replaceTrainingOffer(content, template), true);
  assert.deepEqual(calls, [replacement]);
  assert.deepEqual(notes, []);
});

test("preserves the original certification note and link below the cards", () => {
  const { content, template, notes } = fixture({ certification: true });
  assert.equal(replaceTrainingOffer(content, template), true);
  assert.deepEqual(notes, ["Original certification heading", "Original certification link"]);
});

test("leaves ambiguous content or content containing training media alone", () => {
  for (const options of [{ mediaInsideOffer: true }, { bothOffers: false }]) {
    const { content, template, calls } = fixture(options);
    assert.equal(replaceTrainingOffer(content, template), false);
    assert.deepEqual(calls, []);
  }
});
