# Wardrobe Guide editor

In My YCS, open Wardrobe Builder > Wardrobe Guide > Manage Guide with a
`YCS_ADMIN` account. Opening the guide as an administrator initializes the
nine modules and 86 lesson records. **Seed Missing Lessons** can retry or
fill missing entries. It does not modify existing lessons or restore deleted
ones. Module 1 begins with its introduction and ends with the practical lesson.

Expand a module to edit its title and description, select a lesson, or add a
new lesson. Edit the module and sort order on the lesson to move or reorder it.
Introductions appear first, practical lessons last, and standard lessons are
numbered in order. Each lesson is independently editable and linkable.

- Use the visual controls for text, headings, lists, links, and images. Upload
  images in Shopify Files, then use their HTTPS URLs with **Image URL**.
- Use **HTML Source** to paste formatted HTML, including figures, captions,
  tables, and lists. **Add Video** accepts YouTube and Vimeo links. The same
  supported HTTPS embeds can be pasted into the HTML source.
- For visual examples, the HTML classes `ycs-guide-callout`,
  `ycs-guide-swatch`, and `ycs-guide-button` provide styling. A
  `data-guide-outfit` attribute can contain an HTML-escaped JSON array of
  wardrobe garments. The reader renders it with the existing outfit renderer.
- **Preview** renders the current sanitized HTML without saving it.
  **Save Draft** does not change the published revision, including its title
  or URL. **Publish** replaces the live revision with the current edit.
  **Unpublish** hides the live revision but retains the saved draft.
  **Delete Lesson** removes the lesson from navigation after confirmation.

The signed Shopify app proxy checks Wardrobe Builder entitlement on every
request and requires `YCS_ADMIN` for writes and draft preview. The server
sanitizes HTML before preview and storage. Lesson bodies are loaded separately
from the catalog. Published content is read from storage without a deployment.

Guide records use `guide_module` and `guide_lesson` record types in the existing
wardrobe store under a dedicated non-customer namespace. No new Airtable
fields or database migrations are required. Draft and published snapshots are
stored separately. Empty lessons cannot be published.
