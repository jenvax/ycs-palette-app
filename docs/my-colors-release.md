# My Colors release setup

Create the Airtable table `PersonalColors` in the configured app base, or set
`AIRTABLE_PERSONAL_COLORS_TABLE` to an existing table with this schema:

- Single-line text: `OwnerCustomerId`, `RecordType`, `Hex`, `Name`,
  `PaletteCode`, `PaletteColorId`. Use any one of these as the primary field.
- Date with time: `CreatedAt`, `UpdatedAt`.

The app's Airtable token needs record read and write access to this table.
Do not expose the table to customers. Signed Shopify proxy requests determine
the owner. The first library access imports that owner's saved item colors
and writes an initialization marker. Do not delete marker records during
ordinary maintenance.

Deploy the app server before the Shopify theme. Upload the new theme assets,
section and template alongside the changed snippets and palette viewers.
In Shopify, create a visible page with handle `my-colors`, assign the
`my-colors` template, and verify the Palettes submenu link.

Before making the theme live, verify custom color creation and deletion with
a signed-in customer without entitlements, exact palette color saving with
a palette owner, and adding/editing items with zero and multiple wardrobe
assignments. Confirm the palette viewer remains on the same color after save
and that deleting a personal color leaves existing wardrobe items unchanged.
