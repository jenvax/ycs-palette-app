import assert from "node:assert/strict";
import test from "node:test";
import { notifyNewReview } from "../app/services/professional-review-alert.server.js";

test("a new submission sends a private queue link with a per-review idempotency key", async () => {
  let calls = 0;
  const config = { apiKey: "test", from: "sender@example.com", send: async (url, request) => {
    calls++;
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(request.headers["Idempotency-Key"], "professional-review-submitted/review-1");
    const { to, text } = JSON.parse(request.body);
    assert.deepEqual(to, ["support@yourcolorstyle.com"]);
    assert.match(text, /yourcolorstyle\.com.+professionalReview=1&mode=admin/);
    return { ok: true };
  } };
  assert.equal(await notifyNewReview({ operation: "submit", previousStatus: "purchased", reviewId: "review-1" }, config), true);
  for (const [operation, previousStatus] of [["editSubmission", "submitted"], ["submit", "photosRequested"], ["submit", "submitted"]]) {
    assert.equal(await notifyNewReview({ operation, previousStatus, reviewId: "review-1" }, config), false);
  }
  assert.equal(calls, 1);
});
