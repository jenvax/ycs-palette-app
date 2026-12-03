# YCS Garment Illustration Standards

The approved crew neck sweater, wide-leg trousers, and ankle boots anchor the 46-style integrated library. The local review contains a 31-piece capsule, six saved looks, and the actual wardrobe template with local mock data. It makes no account requests and is not part of the Shopify theme or production navigation.

## Review

From the repo root, run `node previews/garments/build-library.mjs /tmp/ycs-wardrobe-library-review.html` and open the generated HTML. Try Add Item in any category, Edit Item from a card menu, or open a look in Saved Outfits. Append `?empty=1` to review the first-use flow. Demo saves are isolated to the open page and reset on reload. The preview uses system fonts and a simulated palette.

## Art Direction

- Use the square `0 0 100 100` viewBox. Coordinates increase right and down. Preserve the square viewBox and default SVG aspect-ratio behavior at every display size.
- Allow roughly 5–10 units of padding around the longest axis. Center on visual mass, not necessarily the path bounds. The sweater is wider than it is tall, trousers are longer than they are wide, and boots keep a lower toe profile and tapered shaft.
- Use a closed base path with exact selected fills. Use cubic and quadratic curves for shoulders, fabric drape, seams and toes. Use straight runs only where construction calls for them.
- Draw collar, hem, cuffs, waistband, and sole regions as accent boundaries over the continuous base, so stripes and checks align across seams. Construction paths are unfilled. Keep linework inside the base silhouette.
- Use a .88-unit neutral contour, .72-unit accent lines and .57-unit construction lines. Choose light or dark seam ink using relative sRGB luminance. For patterns crossing the light/dark threshold, use a thin opposing edge so details stay legible across both colors.
- Keep tonal panels small and around 5.5% opacity, such as along an inner sleeve, trouser fold, or boot sole. Leave the dominant fabric unshaded. No full-garment tint.
- Paint the existing pattern directly into the silhouette path for native clipping. Detail strokes follow the patterned fill in SVG paint order. Use the renderer's ID allocator for repeated tiles. No filters, raster assets, hardcoded fabric colors, or customer-supplied paths.
- For textile checks, overlap translucent warp and weft bands with thin pinlines. For abstract prints, use uneven spacing and curved motifs. Compare repeating tiles at .65, 1, and 1.5 times their base scale. Keep color block mapped to the garment rather than repeating it.

## Display Sizes

- Evaluate artwork in the real item card: 132 px wide on desktop, 112 px at the narrow breakpoint, and a 104 px garment row. Keep the artwork readable at card scale without changing the name, swatches, or menu positions.
- Keep relative scale believable in the outfit. Give long trousers more vertical space than the sweater, and boots less. Increase the center column and reclaim unused height before considering overlaps. A slightly staggered boot pair can reinforce the flat-lay composition without obscuring the toe or heel.
- Outfit boards use the same deterministic component for live selection and saved previews. Padded path bounds preserve the visible artwork's proportions while garment category and cut determine relative scale. Shoes sit in staggered pairs with slight opposing rotations. The Accessories category supports a handbag, scarf, and belt together while other categories keep one piece each.

## Integration and Compatibility

- Existing wardrobe and saved outfit IDs stay intact. The old `jacket` style resolves to `denim-jacket`. `pants`, `shoe`, `handbag`, `skirt`, `dress` and `coat` keep their IDs and resolve to their illustrated equivalents. Unspecified styles keep the previous category defaults.
- No Airtable schema migration is needed. Pattern scale is optional in existing appearance JSON; missing or invalid values resolve to medium. Color block and solid do not use a scale. Solid-only shoes and belts use the primary color when rendering without deleting other saved colors.
- Purchased palette access and custom-color entry use the existing paths. The review simulates those paths and does not exercise a signed production session.
- Run `node scripts/build-wardrobe-runtime.mjs` after changing wardrobe JavaScript. Upload the generated `ycs-wardrobe-runtime.js` and section together. Shopify serves the bundle at one versioned URL, avoiding stale relative imports; the backend still uses the unbundled source.

## Administrator Beta Release

- The signed app proxy resolves the Shopify customer and reads their role server-side. Both wardrobe endpoints use `app/services/wardrobe-beta.server.js`; the Shopify page and Tools card use `shopify-theme/snippets/ycs-wardrobe-beta-access.liquid`. The dashboard's existing admin card is unchanged. Wardrobe access does not grant access to unowned digital palettes or other customers' records.
- No migrations or production demo data. To publish, first deploy the backend and verify its health and signed endpoint authorization. Publish only the wardrobe section, Tools section, beta snippet, garment renderer and artwork, outfit composition, and wardrobe color helper to the live theme. Verify the Shopify customer-rendered page, controls and cache isolation with signed admin and non-admin sessions before completing release verification.
- Before release record the prior Vercel deployment and export the affected live theme files. To roll back, re-upload the prior theme versions and promote the prior Vercel deployment. Extra unused theme assets can be left in place. Do not roll back or remove customer records. Older outfit UIs may show only one accessory at a time; avoid resaving multi-accessory looks in those UIs.
- To enable public access later, replace the explicit beta gate in the server policy and storefront snippet with the approved signed entitlement checks and align dashboard visibility in the same release. Do not grant retail access by changing the existing admin role or relaxing record ownership.
