# Professional review release checklist

## Configuration

- Keep the $0 DIY checkout and existing `DIYMEMBER` automation. The review product uses the verified handle `professional-color-analysis-review` and the existing `CA_REVIEW` checkout tag.
- The signed Shopify app proxy uses the existing `read_customers`, `write_customers`, and `read_orders` scopes. Review state uses an app-owned customer JSON metafield, with a digest comparison on writes. There is no database migration.
- Verify the app can read the review line from a staging order. The existing order scope does not guarantee access to orders older than 60 days. Establish a support path for older purchases before launch. The initial release accepts one review record per customer; additional purchases require explicit lifecycle support.
- Confirm the existing Airtable photo read credentials and Cloudinary signed uploads and downloads in staging. Review snapshots must be uploaded as authenticated assets, and must not resolve at an unsigned URL. Confirm review snapshot retention and customer deletion handling before launch.
- New submissions appear in Professional Reviews. To also enable internal email alerts, configure `RESEND_API_KEY` (sending access) and `YCS_REVIEW_ALERT_FROM` (a sender on a verified domain) in the production server environment and redeploy. The alert links to the queue and goes only to support@yourcolorstyle.com. Edits and additional photos do not trigger alerts. Mail failures do not block submissions.

## Staging verification

1. Use a tagged test buyer with a paid order for the review product and complete the DIY analysis. Confirm Step 5 shows the result and mini palette before the optional offers. An account without a result should have a continuation link, not a blank purchase button.
2. Confirm an account without `CA_REVIEW` sees the Shopify purchase link. Try a refunded test order with the tag still set; submission must be refused.
3. Select a prepared photo, add notes, give consent, and submit. Open a second tab and repeat; there must still be one submitted review. Edit the source photo and DIY result and verify the submitted versions and analysis have not changed.
4. Sign in as `YCS_ADMIN` without `CA_REVIEW`. Open Professional Reviews, filter the queue, open the test review, and use each analysis tool with the submitted photo. Confirm the tools do not write to the original DIY photo record or any professional client.
5. Request more photos, then respond as the test buyer. Confirm the earlier photo versions and consent are retained. Save a professional draft and verify that the customer cannot read it.
6. Complete the review. Confirm the selected palette appears in My Colors without a charge or credit deduction, original palettes remain accessible, and the completed review replaces the purchase prompt. Verify already-owned palette behavior.
7. Check both account types on desktop and mobile. The customer must not be able to access the admin queue, a second customer's review, or a photo that was not submitted.
