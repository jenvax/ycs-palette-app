const queueUrl = "https://yourcolorstyle.com/pages/diy-color-analysis?view=diy-color-analysis&professionalReview=1&mode=admin";

export async function notifyNewReview({ operation, previousStatus, reviewId }, {
  apiKey = process.env.RESEND_API_KEY,
  from = process.env.YCS_REVIEW_ALERT_FROM,
  send = fetch
} = {}) {
  if (operation !== "submit" || previousStatus !== "purchased") return false;
  if (!apiKey || !from) {
    console.warn("Professional review alert skipped: mail sender is not configured.");
    return false;
  }
  try {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(3500),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `professional-review-submitted/${reviewId}`
      },
      body: JSON.stringify({
        from,
        to: ["support@yourcolorstyle.com"],
        subject: "New professional color analysis submission",
        text: `A new color analysis is ready for review.\n\nOpen Professional Reviews: ${queueUrl}`
      })
    });
    if (response.ok) return true;
    console.warn("Professional review alert rejected by mail provider:", response.status);
  } catch {
    console.warn("Professional review alert could not reach the mail provider.");
  }
  return false;
}
