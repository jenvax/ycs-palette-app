import { garmentLibrary } from "../../shopify-theme/assets/ycs-garments.js";

export const palette = Object.entries({
  Ivory: "#FAF3E4", White: "#FFFFFF", Black: "#1D1A20", Camel: "#BF9469",
  Chocolate: "#503226", Navy: "#243652", Denim: "#456587", Olive: "#72714D",
  Teal: "#00545C", Coral: "#F2786D", Burgundy: "#702740", Blush: "#E4B2A5"
}).map(([name, hex], index) => ({ name, hex, colorId: `color-${index}` }));
const piece = (id, garmentStyle, description, names, pattern = "solid", patternScale = "medium") => ({
  id, garmentStyle, description, itemType: garmentLibrary[garmentStyle].category, pattern, patternScale,
  colors: names.map((name) => palette.find((color) => color.name === name))
});
const items = [
  piece("sweater", "sweater", "Ivory and teal knit", ["Ivory","Teal"], "horizontal-stripes"),
  piece("v-knit", "v-neck-sweater", "Coral V-neck knit", ["Coral"]),
  piece("tee", "v-neck-t-shirt", "Coral V-neck tee", ["Coral"]),
  piece("shirt", "button-down", "Fine striped shirt", ["White","Navy"], "vertical-stripes", "small"),
  piece("blouse", "blouse", "Abstract silk blouse", ["Ivory","Burgundy","Blush"], "abstract-print", "small"),
  piece("tank", "camisole", "Black camisole", ["Black"]),
  piece("sweat", "sweatshirt", "Olive sweatshirt", ["Olive"]),
  piece("trouser", "pants", "Wide-leg camel trousers", ["Camel"]),
  piece("jeans", "wide-leg-jeans", "Wide-leg blue jeans", ["Denim"]),
  piece("tailored", "tailored-trousers", "Navy suit trousers", ["Navy"]),
  piece("skirt", "skirt", "Burgundy midi skirt", ["Burgundy"]),
  piece("shorts", "shorts", "Tailored ivory shorts", ["Ivory"]),
  piece("pencil", "pencil-skirt", "Black pencil skirt", ["Black"]),
  piece("blazer", "blazer", "Olive checked blazer", ["Olive","Chocolate","Camel"], "checks", "small"),
  piece("coat", "coat", "Long chocolate coat", ["Chocolate"]),
  piece("denim", "denim-jacket", "Dark denim jacket", ["Denim"]),
  piece("leather", "leather-jacket", "Chocolate leather jacket", ["Chocolate"]),
  piece("trench", "trench-coat", "Camel trench", ["Camel"]),
  piece("cardigan", "cardigan", "Blush cardigan", ["Blush"]),
  piece("wrap", "wrap-dress", "Teal wrap dress", ["Teal"]),
  piece("maxi", "maxi-dress", "Abstract ivory maxi", ["Ivory","Olive","Coral"], "abstract-print", "large"),
  piece("sheath", "sheath-dress", "Navy sheath dress", ["Navy"]),
  piece("boots", "ankle-boots", "Chocolate ankle boots", ["Chocolate"]),
  piece("tall", "tall-boots", "Tall black boots", ["Black"]),
  piece("sneakers", "shoe", "Ivory sneakers", ["Ivory"]),
  piece("flats", "ballet-flats", "Burgundy ballet flats", ["Burgundy"]),
  piece("pumps", "pumps", "Black pumps", ["Black"]),
  piece("tote", "tote-bag", "Camel tote", ["Camel"]),
  piece("bag", "handbag", "Ivory shoulder bag", ["Ivory"]),
  piece("scarf", "scarf", "Teal checked scarf", ["Teal","Ivory"], "checks", "large"),
  piece("belt", "belt", "Chocolate belt", ["Chocolate"])
];
const outfits = [
  ["Coastal Tailoring", "v-knit", "trouser", "leather", "boots"],
  ["Market Morning", "tee", "jeans", "sneakers"],
  ["Gallery Opening", "wrap", "pumps", "bag"],
  ["Studio Meeting", "blouse", "skirt", "cardigan", "flats"],
  ["Cold Weather Walk", "sweater", "jeans", "coat", "tall", "scarf"],
  ["Summer Dinner", "shirt", "tailored", "bag", "belt"]
].map(([name, ...itemIds], index) => ({ id: `look-${index + 1}`, name, itemIds, notes: "" }));

export const demoWardrobe = { id: "demo", name: "The City Capsule", items, outfits };
