# My Colors release setup

Create the Airtable table `PersonalColors` in the configured app base, or set
`AIRTABLE_PERSONAL_COLORS_TABLE` to an existing table with this schema:

- Single-line text: `OwnerCustomerId`, `RecordType`, `Hex`, `Name`,
  `PaletteCode`, `PaletteColorId`. Use any one of these as the primary field.
- Date with time: `CreatedAt`, `UpdatedAt`.

The app's Airtable token needs record read and write access to this table.
Do not expose the table to customers. Signed Shopify proxy requests determine
the owner independently of product access. Existing initialization markers
can remain. Library reads no longer trigger a legacy wardrobe import.

## Linked colors rollout

Keep `WARDROBE_LINKED_COLORS` unset for the initial browsing release. Item
usage is based on exact shade matches and edits do not recolor existing items.
Removing a personal color archives its record; archived colors are excluded
from browsing and new selections.

Wardrobe item colors can now store an optional `personalColorId` in their
existing ordered `ColorsJson` entries. Keep the hex/name snapshot and all
other appearance fields. The source table and original palettes are unchanged.

Before enabling production writes, verify the item-save and color-delete
coordination across multiple server instances. The in-process queue protects
concurrent requests within one instance, not across separate Vercel instances.
For backfill, run the planner on one verified owner at a time and review the
ambiguous matches. It produces before/after data without writing records.
Do not apply a bulk write until there is an auditable migration runner with
recovery data and protection against overwriting concurrent item edits.

Deploy the app server before the Shopify theme. Upload the new theme assets,
section and template alongside the changed snippets and palette viewers.
In Shopify, create a visible page with handle `my-colors`, assign the
`my-colors` template, and verify the Wardrobe Builder submenu link.

Before making the theme live, verify custom color creation and deletion with
a signed-in customer without entitlements, exact palette color saving with
a palette owner, and adding/editing items with zero and multiple wardrobe
assignments. Confirm the palette viewer remains on the same color after save
and that deleting a personal color leaves existing wardrobe items unchanged.
