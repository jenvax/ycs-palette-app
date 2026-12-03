import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "esbuild";
import { garmentPatterns, renderGarment, stylesForCategory } from "../../shopify-theme/assets/ycs-garments.js";
import { renderOutfitComposition } from "../../shopify-theme/assets/ycs-outfit-composition.js";
import { demoWardrobe, palette } from "./demo.mjs";

const theme = new URL("../../shopify-theme/", import.meta.url);
const section = await readFile(new URL("sections/my-wardrobes.liquid", theme), "utf8");
const css = [...section.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
const shellCss = await readFile(new URL("assets/my-ycs.css", theme), "utf8");
const markup = section.split("{% render 'my-ycs-logo' %}")[1].split("{% endif %}")[0]
  .replace(/<script data-wardrobe-bootstrap>[\s\S]*?<\/script>/, "")
  .replace("{{ palette_access_string | escape }}", ",YCS_ADMIN,CCL,")
  .replace("{{ request.path }}", "./");
const appScript = section.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replace(/\{\{ '(ycs-[^']+\.js)' \| asset_url \| json \}\}/g, (_, name) => JSON.stringify("./" + name))
  .replace("get('wardrobe') || ''", "get('wardrobe') || 'demo'");

// Stub requests within the bundled app only; the review never uses a live account.
const fixture = `
const wardrobes = new URLSearchParams(location.search).has("empty") ? [] : [${JSON.stringify(demoWardrobe)}];
const palette = ${JSON.stringify(palette)};
let next = 0;
async function fetch(url, options = {}) {
  if (url.includes("wardrobePalette")) return Response.json({ colors: palette });
  if (options.method !== 'POST') {
    const root = document.documentElement;
    root.dataset.wardrobeReads = Number(root.dataset.wardrobeReads || 0) + 1;
    return Response.json({ wardrobes });
  }
  const data = JSON.parse(options.body);
  const { action, wardrobeId, itemId, outfitId } = data;
  const wardrobe = wardrobes.find(w => w.id === wardrobeId);
  const item = wardrobe?.items.find(i => i.id === itemId);
  const outfit = wardrobe?.outfits.find(o => o.id === outfitId);
  if (action === "createWardrobe") {
    const wardrobe = { id: "test-" + ++next, name: data.name, items: [], outfits: [] };
    wardrobes.push(wardrobe);
    return Response.json({ wardrobe });
  }
  if (!wardrobe) return Response.json({ error: "Wardrobe not found." }, { status: 404 });
  if (action === "createItem" || action === "updateItem") {
    const saved = { ...data, id: item?.id || "test-" + ++next };
    if (item) Object.assign(item, saved);
    else wardrobe.items.push(saved);
    return Response.json({ item: saved, wardrobe });
  }
  if (["deleteItem", "removeFromWardrobe"].includes(action)) {
    wardrobe.items = wardrobe.items.filter(i => i !== item);
    wardrobe.outfits.forEach(o => { o.itemIds = o.itemIds.filter(id => id !== itemId); });
    return Response.json({ ok: true, wardrobe });
  }
  if (action === "reorderItems") {
    (data.items || []).forEach(({ itemId, itemType }, index) => {
      const piece = wardrobe.items.find(i => i.id === itemId);
      if (piece) Object.assign(piece, { itemType, displayOrder: index });
    });
    wardrobe.items.sort((a, b) => (a.displayOrder ?? 1000) - (b.displayOrder ?? 1000));
    return Response.json({ ok: true, wardrobe });
  }
  if (action === "createOutfit" || action === "duplicateOutfit") {
    const saved = { itemIds: outfit?.itemIds, notes: outfit?.notes, ...data, id: "test-" + ++next };
    wardrobe.outfits.unshift(saved);
    return Response.json({ outfit: saved });
  }
  if (action === "renameOutfit" || action === "updateOutfit") {
    Object.assign(outfit, data);
    return Response.json({ outfit });
  }
  if (action === "deleteOutfit") wardrobe.outfits = wardrobe.outfits.filter(o => o !== outfit);
  if (action === "renameWardrobe") wardrobe.name = data.name;
  if (action === "deleteWardrobe") wardrobes.splice(wardrobes.indexOf(wardrobe), 1);
  return Response.json({ wardrobe, outfit });
}
`;
const compiled = await build({
  stdin: { contents: fixture + section.match(/<script data-wardrobe-bootstrap>([\s\S]*?)<\/script>/)[1] + appScript,
    resolveDir: fileURLToPath(new URL("assets/", theme)) },
  format: "iife", bundle: true, write: false
});
const program = compiled.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const colors = (...names) => names.map((name) => palette.find((color) => color.name === name));
const catalogColors = colors("Camel", "Teal", "Burgundy", "Navy", "Olive", "Coral", "Chocolate");
const groups = { top: "Tops", outer_layer: "Outer Layers", bottom: "Bottoms", dress_jumpsuit: "Dresses", shoe: "Shoes", bag: "Accessories" };
const reviewGarment = (item, options) => renderGarment(item, options).replaceAll("ycs-garment-fill-", "review-garment-fill-");
const figure = (item, caption) => `<figure>${reviewGarment(item)}<figcaption>${caption}</figcaption></figure>`;
const catalog = Object.entries(groups).map(([itemType, name]) =>
  `<section><h3>${name}</h3><div class="specimens">${stylesForCategory(itemType).map((style, index) =>
    figure({ itemType, garmentStyle: style.id, colors: [catalogColors[index % catalogColors.length]] }, style.name)
  ).join("")}</div></section>`
).join("");
const colorStudy = ["sweater", "trouser", "boots"].map((id) => {
  const piece = demoWardrobe.items.find((item) => item.id === id);
  return `<div class="specimens">${palette.slice(0, 9).map((color) => figure({ ...piece, colors: [color] }, color.name)).join("")}</div>`;
}).join("");
const knit = { itemType: "top", garmentStyle: "sweater", colors: colors("Ivory", "Teal", "Coral") };
const patterns = Object.entries(garmentPatterns).map(([pattern, name]) => figure({ ...knit, pattern }, name)).join("");
const scales = ["checks", "abstract-print", "horizontal-stripes"].map((pattern) =>
  `<section><h3>${garmentPatterns[pattern]}</h3><div class="specimens">${["small", "medium", "large"].map((patternScale) =>
    figure({ ...knit, pattern, patternScale }, patternScale)).join("")}</div></section>`
).join("");
const looks = demoWardrobe.outfits.map(({ name, itemIds }) =>
  `<article><h3>${name}</h3>${renderOutfitComposition(itemIds.map((id) => demoWardrobe.items.find((item) => item.id === id)), reviewGarment)}</article>`
).join("");

// Review markup uses the production composition rules under its own root.
const boardCss = css.split("\n").filter((line) => line.trimStart().startsWith("#ycs-wardrobes .ycs-outfit-composition"))
  .join("\n").replaceAll("#ycs-wardrobes", "#review");
const output = resolve(process.argv[2] || "/private/tmp/ycs-wardrobe-library-review.html");
await writeFile(output, `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My YCS Wardrobe Library Review</title><style>${shellCss}\n${css}\n${boardCss}
*{box-sizing:border-box}body{margin:0;font:15px/1.4 system-ui,sans-serif;color:#202532}
.review-header,.review{max-width:1160px;margin:auto;padding:24px 20px}
.review-header a{margin-right:16px}.review section{border-top:1px solid #dcdce4;padding:12px 0}
.review h3{margin:0 0 10px}.specimens,.looks{display:grid;gap:10px}
.specimens{grid-template-columns:repeat(auto-fill,minmax(95px,1fr));margin-bottom:10px}
.looks{grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}
.review figure{min-width:0;margin:0}.review figure svg{display:block;width:100%;aspect-ratio:1;background:#f5f4f7;border-radius:6px}
.review figcaption{overflow-wrap:anywhere;font-size:13px;padding:5px 0}
#ycs-wardrobes.ycs-wardrobes{margin-top:0;padding-top:0}
#ycs-wardrobes .my-ycs-submenu{position:static!important}
#ycs-wardrobes .ycs-outfit-panel{scroll-margin-top:12px}
[hidden]{display:none!important}
</style>
<header class="review-header"><h1>My YCS Wardrobe Library Review</h1><a href="#ycs-wardrobes">Interactive Wardrobe</a><a href="#library">Garment Library</a><a href="#looks">Six Outfits</a></header>
${markup}
<main class="review" id="review"><h2 id="library">Garment Library</h2>${catalog}
<section><h2>Color Studies</h2>${colorStudy}</section>
<section><h2>Patterns</h2><div class="specimens">${patterns}</div>${scales}</section>
<section id="looks"><h2>Six Saved Looks</h2><div class="looks">${looks}</div></section></main>
<script>${program}</script></html>`);
console.log(output);
