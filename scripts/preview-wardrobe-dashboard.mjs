import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { renderGarment, filterWardrobeItems, normalizeWardrobeHex, orderWardrobeColors } from "../shopify-theme/assets/ycs-wardrobe-runtime.js";
import { renderOutfitComposition } from "../shopify-theme/assets/ycs-outfit-composition.js";
import { wardrobeOverviewState } from "../shopify-theme/assets/ycs-outfit-usage.js";
import { garmentCardContent, managementEmptyState } from "../shopify-theme/assets/ycs-wardrobe-management.js";
import { colorTrashIcon } from "../shopify-theme/assets/ycs-color-deletion.js";
import { cardActionFooter, collectionCount, managementSwatches } from "../shopify-theme/assets/ycs-management-cards.js";

const out = resolve(process.argv[2] || "/tmp/ycs-wardrobe-previews");
await mkdir(out, { recursive: true });
const theme = await readFile(new URL("../shopify-theme/snippets/ycs-wardrobe-workspace.liquid", import.meta.url), "utf8");
const shared = await readFile(new URL("../shopify-theme/assets/ycs-wardrobe-management.css", import.meta.url), "utf8");
const cardScript = (await readFile(new URL("../shopify-theme/assets/ycs-management-cards.js", import.meta.url), "utf8")).replace(/^export /gm, "");
const css = [...theme.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
const copy = (start, end) => theme.slice(theme.indexOf(start), theme.indexOf(end, theme.indexOf(start)));
const markup = copy("    function itemColorSummary(", "    function cardMarkup(") +
  copy("    function libraryOutfitCard(", "    const guide =") +
  copy("    function firstWardrobeAction(", "    let recentPersonalColors;") +
  copy("    function overviewColorsSection(", "    function render() {");
const palette = [["#1C696B", "Deep Teal"], ["#DCC6A6", "Oat"], ["#9F563D", "Clay"], ["#435C73", "Denim"], ["#8B3752", "Berry"]];
const categories = [["top", "Tops"], ["bottom", "Bottoms"], ["bag", "Bags"], ["shoe", "Shoes"], ["outer_layer", "Outer Layers"]];
const pieces = [
  ["Mock-neck knit", "top", "sweater"],
  ["Linen trousers", "bottom", "pants"],
  ["Leather crossbody", "bag", "handbag"],
  ["Everyday loafers", "shoe", "loafers"],
  ["Berry cardigan", "outer_layer", "cardigan", true],
  ["Striped weekend knit", "top", "sweater", false, "horizontal-stripes"]
].map(([description, itemType, garmentStyle, wishlist, pattern], index) => {
  const [hex, name] = palette[index % palette.length];
  return { id: String(index + 1), description, itemType, garmentStyle, wishlist, pattern, colors: [{ hex, name }] };
});
const outfit = (name, ids, favorite = false) => ({ id: name, name, favorite, itemIds: ids });
const wardrobe = (name, items, outfits = []) => ({ id: name, name, items, outfits });
const travel = wardrobe("Weekend Away", [pieces[0], pieces[1], pieces[3]]);
const work = wardrobe("Work & Everyday", [pieces[0], pieces[1], pieces[2], pieces[5]], [
  outfit("Coffee and meetings", ["1", "2", "3"], true), outfit("Casual Friday", ["2", "3", "6"], true)
]);
const extraShades = Array.from({ length: 16 }, (_, i) => ({ hex: "#" + (0xefe8e1 - 0x081008 * i).toString(16), name: "Shade " + (i + 1) }));
const manyColors = { ...pieces[0], description: "Long-line weekend knit with a multicolor stripe", pattern: "horizontal-stripes", colors: extraShades };
const outfits = wardrobe("Weekend Away", [manyColors, ...travel.items.slice(1)], [outfit("Saturday in town with an especially long outfit name", ["1", "2", "4"], true)]);
const wardrobeUrl = (id) => new URL("https://example.test/wardrobe?wardrobe=" + encodeURIComponent(id));
const resolveOutfitPieces = (entry, look) => entry.items.filter((item) => look.itemIds.includes(item.id));
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

function preview(section, wardrobes, unassignedItems, options = {}) {
  const context = runInNewContext(markup + "\nrenderCollection", {
    state: { wardrobes }, unassignedItems, wardrobesReady: true, escapeHtml, wardrobeUrl, resolveOutfitPieces,
    outfitCountLabel: (n) => n + (n === 1 ? " outfit" : " outfits"), wardrobeOverviewState,
    collectionLink: (name) => "?collection=" + name, renderGarment, renderOutfitComposition, garmentCardContent,
    cardActionFooter, collectionCount, managementSwatches,
    favoriteToggle: (_, look) => `<button class="ycs-usage-favorite" type="button" aria-label="Favorite">${look.favorite ? "&#9829;" : "&#9825;"}</button>`,
    savedOutfitPromptButton: () => '<button class="ycs-outfit-prompt-button" type="button">AI Prompt</button>',
    canBuildWardrobeOutfit: () => false,
    lookbookSearch: "", lookbookWardrobe: "", lookbookSort: "recent", lookbookFavorites: false,
    wardrobeColors: ({ items }) => [...new Map(items.flatMap((item) => item.colors.map((color) => [color.hex, color]))).values()],
    orderWardrobeColors, normalizeHex: normalizeWardrobeHex, filterWardrobeItems, URLSearchParams,
    location: { search: "" }, libraryColors: new Set(options.colors || []), libraryColorsOpen: Boolean(options.colors),
    librarySearch: options.search || "", libraryCategory: options.category || "", libraryWardrobeId: options.wardrobe || "",
    librarySelecting: Boolean(options.selected), libraryOwnership: options.ownership || "all",
    selectedLibraryItems: new Set(options.selected), itemTypeOptions: categories, managementEmptyState
  })(section === "wardrobes" ? "overview" : section);
  if (section === "wardrobes") {
    const renderWardrobe = runInNewContext(copy("    function wardrobePaletteUrl(", "    function renderOverview(") + "\nrenderWardrobeSummary",
      { wardrobeUrl, escapeHtml, resolveOutfitPieces, renderGarment, outfitCountLabel: (count) => count + " outfits",
        managementSwatches, cardActionFooter, wardrobeColors: ({ items }) => items.flatMap(({ colors }) => colors) });
    return wardrobes.length ? collectionCount(wardrobes.length, wardrobes.length, "wardrobe") +
      `<div class="ycs-wardrobe-collection ycs-management-grid">${wardrobes.map((entry) => renderWardrobe(entry, true)).join("")}</div>`
      : managementEmptyState({ title: "Build a wardrobe that works together", description: "Create a wardrobe for the pieces you love.", action: '<button class="ycs-management-button">Create Your First Wardrobe</button>' });
  }
  return context.replace("Loading saved colors...", "5 saved colors").replace("<div data-overview-colors-list></div>",
    `<div data-overview-colors-list><div class="ycs-overview-swatches">${palette.map(([hex, name]) => `<a href="#" aria-label="${name}" style="background:${hex}"></a>`).join("")}</div></div>`);
}

const scenarios = {
  "overview-new": ["overview", [], []],
  "overview-items-only": ["overview", [], pieces.slice(0, 3)],
  "overview-wardrobe-only": ["overview", [wardrobe("Weekend Away", [])], []],
  "overview-no-outfits": ["overview", [travel], pieces.slice(4)],
  "overview-one-outfit": ["overview", [outfits], []],
  "overview-established": ["overview", [outfits, work], [pieces[4]]],
  "items-one": ["items", [], [pieces[0]]],
  "items-mixed": ["items", [outfits, work], [pieces[4]]],
  "items-filtered": ["items", [outfits, work], [pieces[4]], { search: "knit", category: "top", colors: [palette[0][0]], ownership: "owned" }],
  "items-selecting": ["items", [outfits, work], [pieces[4]], { selected: ["1", "2"] }],
  "items-empty": ["items", [], []],
  "wardrobes-single": ["wardrobes", [outfits], []],
  "wardrobes-mixed": ["wardrobes", [outfits, work], []],
  "wardrobes-empty": ["wardrobes", [], []],
  "outfits-mixed": ["outfits", [outfits, work], []],
  "outfits-empty": ["outfits", [], []]
};
for (const [key, args] of Object.entries(scenarios)) {
  const isItems = args[0] === "items";
  const title = isItems ? "My Items" : args[0] === "wardrobes" ? "My Wardrobes" : args[0] === "outfits" ? "My Outfits" : "Wardrobe Builder";
  const management = args[0] !== "overview";
  const action = isItems ? "Add Item" : args[0] === "wardrobes" ? "Create Wardrobe" : "Create Outfit";
  const subtitle = isItems ? "Your personal collection of clothing, shoes and accessories." : "Build a wardrobe that works beautifully together.";
  const page = preview(...args);
  await writeFile(resolve(out, key + ".html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
    <style>* { box-sizing: border-box; } body { margin: 0; font: 15px/1.5 system-ui, sans-serif; background: #fff; }
    :root { --my-ycs-sans: system-ui,sans-serif; --my-ycs-ink: #12253f; --my-ycs-text: #505868; --my-ycs-border: #e7e3f0; --my-ycs-subnav: #f5f1fb; --my-ycs-violet: #5c31bd; }
    ${shared}\n${css}</style>
    <main class="ycs-wardrobes${management ? ' ycs-management-page' : ''}" id="ycs-wardrobes"${management ? ' data-management-view' : ''}><header class="ycs-wardrobes__header ycs-management-header"><div><h1>${title}</h1><p>${subtitle}</p></div>${management && !key.endsWith("-empty") ? '<button class="ycs-management-button">+ ' + action + '</button>' : ""}</header>${page}</main>
    <script>${cardScript};observeManagementSwatches(document.getElementById("ycs-wardrobes"));</script></html>`);
}
const viewer = await readFile(new URL("../shopify-theme/snippets/ycs-full-color-viewer.liquid", import.meta.url), "utf8");
const viewerCss = [...viewer.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
const dock = viewer.match(/<section class="ycs-color-dock"[\s\S]*?<\/section>/)[0]
  .replace(/\{%[\s\S]*?%\}/g, "").replace('id="ycs-color-name">Color', 'id="ycs-color-name">Pale Pink')
  .replace(/<div data-viewer-context hidden>/, '<div data-viewer-context>')
  .replace(/<details data-viewer-items hidden>/, '<details data-viewer-items>')
  .replace('data-viewer-item-count></span>', 'data-viewer-item-count>0 items</span>');
for (const personal of [true, false]) {
  const actions = `<button class="ycs-color-combos-btn">${personal ? "Edit Color" : "Customize This Color"}</button>`;
  const body = dock.replace("<span data-viewer-context-actions></span>", `<span data-viewer-context-actions>${actions}</span>`)
    .replace(personal ? 'id="ycs-color-favorite-btn"' : 'id="ycs-open-combos" style="display:none;"',
      personal ? 'id="ycs-color-favorite-btn" style="display:none;"' : 'id="ycs-open-combos"')
    .replace("<div data-viewer-delete></div>", personal ? '<div data-viewer-delete><button class="ycs-color-trash" aria-label="Delete Color" title="Delete Color">' + colorTrashIcon + '</button></div>' : "");
  await writeFile(resolve(out, `color-${personal ? "personal" : "palette"}.html`),
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>* { box-sizing:border-box } body { font: 15px system-ui; } ${viewerCss}</style>
    <div class="ycs-color-page" data-personal-view="${personal}" style="background:#fff1f0"><button class="ycs-color-close" aria-label="Close">&#10005;</button>${body}</div>`);
}
console.log(out);
