import { createContext, useState } from "react";

export const ShopContext = createContext();

const S = { chest_flat: 55, shoulder: 48, garment_length: 70 };
const M = { chest_flat: 57, shoulder: 50, garment_length: 72 };
const L = { chest_flat: 59, shoulder: 52, garment_length: 72 };
const XL = { chest_flat: 61, shoulder: 54, garment_length: 74 };

const SHIRT_SIZE = {
  S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 },
  M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 },
  L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 },
  XL: { chest_flat: 65, shoulder: 54, garment_length: 75.5 }
};

const TROUSER_SIZE = {
  S: { inseam: 72, waist: 80, rising_length: 28 },
  M: { inseam: 74, waist: 86, rising_length: 29 },
  L: { inseam: 76, waist: 92, rising_length: 30 },
  XL: { inseam: 76, waist: 100, rising_length: 30.5 }
};

const SHACKET_SIZE = {
  S: { chest_flat: 58, shoulder: 52, garment_length: 64 },
  M: { chest_flat: 60, shoulder: 54, garment_length: 66 },
  L: { chest_flat: 62, shoulder: 56, garment_length: 68 },
  XL: { chest_flat: 64, shoulder: 58, garment_length: 70 }
};

const V = (s, m, l, xl) => [
  { size: "S", available: s }, { size: "M", available: m },
  { size: "L", available: l }, { size: "XL", available: xl }
];

const ALL_PRODUCTS = [
  // TROUSERS (6)
  {
    _id: "t01", shopify_id: 7916116115636,
    name: "Charcoal Relaxed Unisex Trousers",
    description: "Crafted from premium cotton with a relaxed drape, these charcoal trousers carry an understated quiet confidence.",
    image: ["/images/trousers/CHARCOAL_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/CHARCOAL_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: true,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, false, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "t02", shopify_id: 7916116246708,
    name: "Blackish Brown Relaxed Unisex Trousers",
    description: "A deep, grounding tone at the crossroads of brown and charcoal. Unhurried, intentional, entirely composed.",
    image: ["/images/trousers/BLACKISH_BROWN_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/BLACKISH_BROWN_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: true,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, false, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "t03", shopify_id: 7916116181172,
    name: "Olive Green Relaxed Unisex Trousers",
    description: "A quiet nod to nature in the most refined form. Warmth of afternoon light through a conservatory.",
    image: ["/images/trousers/OLIVE_GREEN_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/OLIVE_GREEN_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "t04", shopify_id: 7916116082868,
    name: "Off White Relaxed Unisex Trousers",
    description: "Ivory, not white. The warmth of aged linen and the lightness of sea breeze.",
    image: ["/images/trousers/OFF_WHITE_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/OFF_WHITE_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "t05", shopify_id: 7916116213940,
    name: "Ash Grey Relaxed Unisex Trousers",
    description: "The grey of old stone estates and Sunday morning fog. For those who understand restraint is the highest form of sophistication.",
    image: ["/images/trousers/ASH_GREY_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/ASH_GREY_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, false, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "t06", shopify_id: 7916116148404,
    name: "Grey Mint Relaxed Unisex Trousers",
    description: "A whisper of cool grey with an undertone of seafoam. Between classic and unexpected.",
    image: ["/images/trousers/GREY_MINT_RELAXED_UNISEX_TROUSERS/front.jpg", "/images/trousers/GREY_MINT_RELAXED_UNISEX_TROUSERS/back.jpg"],
    category: "Trousers", product_type: "trousers", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton twill", fabric_stretch: 0.02,
    size_chart: TROUSER_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },

  // SHIRTS (17)
  {
    _id: "s01", shopify_id: 7916115361972,
    name: "Floral Print Unisex Shirt",
    description: "A botanical conversation in fabric. This shirt does not shout for attention. It simply earns it.",
    image: ["/images/shirt/FLORAL_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/FLORAL_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, false, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s02", shopify_id: 7916114870452,
    name: "White Relaxed Unisex Shirt",
    description: "Every wardrobe needs one perfect white shirt. This is that shirt.",
    image: ["/images/shirt/WHITE_RELAXED_UNISEX_SHIRT/front.jpg", "/images/shirt/WHITE_RELAXED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s03", shopify_id: 7916115263668,
    name: "Grey Relaxed Unisex Shirt",
    description: "The quiet middle ground between white and charcoal. Effortless composure.",
    image: ["/images/shirt/GREY_RELAXED_UNISEX_SHIRT/front.jpg", "/images/shirt/GREY_RELAXED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s04", shopify_id: 7916114935988,
    name: "Beige Textured Print Unisex Shirt",
    description: "Texture tells a story that flat fabric cannot.",
    image: ["/images/shirt/BEIGE_TEXTURED_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/BEIGE_TEXTURED_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s05", shopify_id: 7916115034292,
    name: "Purple Pattern Print Unisex Shirt",
    description: "A muted purple — the purple of twilight orchards and aged port wine.",
    image: ["/images/shirt/PURPLE_PATTERN_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/PURPLE_PATTERN_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s06", shopify_id: 7916115263669,
    name: "Beige Textured Unisex Shirt",
    description: "Pure, uncomplicated beige with a hand-feel that speaks of quality.",
    image: ["/images/shirt/BEIGE_TEXTURED_UNISEX_SHIRT/front.jpg", "/images/shirt/BEIGE_TEXTURED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s07", shopify_id: 7916115198132,
    name: "Cream Print Unisex Shirt",
    description: "A warm cream canvas with a print that evokes a hand-illustrated botanical journal.",
    image: ["/images/shirt/CREAM_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/CREAM_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s08", shopify_id: 7916115230900,
    name: "White Print Unisex Shirt",
    description: "White with intention. A carefully chosen print that transforms this from a simple shirt into a conversation piece.",
    image: ["/images/shirt/WHITE_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/WHITE_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(false, false, false, false),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s09", shopify_id: 7916115296436,
    name: "Brown Relaxed Unisex Shirt",
    description: "The brown of old leather armchairs and Sunday morning coffee. Lived-in from the first wear.",
    image: ["/images/shirt/BROWN_RELAXED_UNISEX_SHIRT/front.jpg", "/images/shirt/BROWN_RELAXED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s10", shopify_id: 7916115329204,
    name: "Green Cuban Unisex Shirt",
    description: "A Havana evening distilled into fabric. Rooftop gatherings and late-night jazz.",
    image: ["/images/shirt/GREEN_CUBAN_UNISEX_SHIRT/front.jpg", "/images/shirt/GREEN_CUBAN_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton poplin", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s11", shopify_id: 7916114968756,
    name: "Green Textured Unisex Shirt",
    description: "A mossy, textured green that feels like it grew rather than was made.",
    image: ["/images/shirt/GREEN_TEXTURED_UNISEX_SHIRT/front.jpg", "/images/shirt/GREEN_TEXTURED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s12", shopify_id: 7916114903220,
    name: "Black Floral Print Unisex Shirt",
    description: "Dark florals — the contradiction that never fails. Mystery and elegance are the same thing.",
    image: ["/images/shirt/BLACK_FLORAL_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/BLACK_FLORAL_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s13", shopify_id: 7916115001524,
    name: "Light Abstract Print Unisex Shirt",
    description: "Art, worn. An abstract print that could hang on a gallery wall.",
    image: ["/images/shirt/LIGHT_ABSTRACT_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/LIGHT_ABSTRACT_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s14", shopify_id: 7916115067060,
    name: "Brown Print Unisex Shirt",
    description: "Earthy tones and an organic print that recalls vintage textiles found in a Florentine market.",
    image: ["/images/shirt/BROWN_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/BROWN_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, false, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s15", shopify_id: 7916115394740,
    name: "Pattern Print Unisex Shirt",
    description: "A bold pattern executed with the kind of restraint that separates good design from noise.",
    image: ["/images/shirt/PATTERN_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/PATTERN_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s16", shopify_id: 7916115427508,
    name: "Off White Textured Unisex Shirt",
    description: "Not quite white, not quite cream — this off-white sits in that perfect warm middle ground.",
    image: ["/images/shirt/OFF_WHITE_TEXTURED_UNISEX_SHIRT/front.jpg", "/images/shirt/OFF_WHITE_TEXTURED_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(false, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "s17", shopify_id: 7916115099828,
    name: "White Textured Print Unisex Shirt",
    description: "White on white — a masterclass in subtlety.",
    image: ["/images/shirt/WHITE_TEXTURED_PRINT_UNISEX_SHIRT/front.jpg", "/images/shirt/WHITE_TEXTURED_PRINT_UNISEX_SHIRT/back.jpg"],
    category: "Shirts", product_type: "shirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "textured cotton", fabric_stretch: 0.02,
    size_chart: SHIRT_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },

  // T-SHIRTS (14)
  {
    _id: "ts01", shopify_id: 7916115656884,
    name: "Grey Mint Unisex Half Sleeve T-Shirt",
    description: "A soft grey with the faintest breath of mint — like morning fog over a garden.",
    image: ["/images/tshirts/GREY_MINT_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/GREY_MINT_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: true,
    aesthetic: "casual", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts02", shopify_id: 7916115591348,
    name: "White Plain Unisex Half Sleeve T-Shirt",
    description: "The definitive white tee. Impeccably cut, luxuriously soft.",
    image: ["/images/tshirts/WHITE_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/WHITE_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: true,
    aesthetic: "casual", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(false, false, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts03", shopify_id: 7916115689652,
    name: "Cream Plain Unisex Half Sleeve T-Shirt",
    description: "Cream, not white — because warmth matters.",
    image: ["/images/tshirts/CREAM_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/CREAM_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts04", shopify_id: 7916115624116,
    name: "Green Plain Unisex Half Sleeve T-Shirt",
    description: "A deep, saturated green — the color of a well-kept garden in late afternoon.",
    image: ["/images/tshirts/GREEN_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/GREEN_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts05", shopify_id: 7916115558580,
    name: "Beige Plain Unisex Half Sleeve T-Shirt",
    description: "The color of desert sand and old money.",
    image: ["/images/tshirts/BEIGE_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/BEIGE_PLAIN_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "casual", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts06", shopify_id: 7916115984564,
    name: "Cream Breathe Unisex Half Sleeve T-Shirt",
    description: "Engineered for comfort in warm climates — a cream tee that breathes with you.",
    image: ["/images/tshirts/CREAM_BREATHE_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/CREAM_BREATHE_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts07", shopify_id: 7916116050100,
    name: "Black Peace Unisex Half Sleeve T-Shirt",
    description: "Black as a well-kept secret. The most powerful uniform is the simplest one.",
    image: ["/images/tshirts/BLACK_PEACE_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/BLACK_PEACE_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: true,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts08", shopify_id: 7916116017332,
    name: "Black Caffeine Unisex Half Sleeve T-Shirt",
    description: "For the person who moves before the world wakes.",
    image: ["/images/tshirts/BLACK_CAFFEINE_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/BLACK_CAFFEINE_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, false, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts09", shopify_id: 7916115951796,
    name: "Embroidery Print Unisex Half Sleeve T-Shirt",
    description: "Hand-feel embroidery on premium cotton — a quiet detail that rewards close inspection.",
    image: ["/images/tshirts/EMBROIDERY_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/EMBROIDERY_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts10", shopify_id: 7916115787956,
    name: "Agog Print Unisex Half Sleeve T-Shirt",
    description: "A print that tells a story without words. Comfortable enough for a Saturday, considered enough for a gallery opening.",
    image: ["/images/tshirts/AGOG_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/AGOG_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts11", shopify_id: 7916115755188,
    name: "Ethereal Unisex Half Sleeve T-Shirt",
    description: "A print that feels like a half-remembered dream.",
    image: ["/images/tshirts/ETHEREAL_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/ETHEREAL_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts12", shopify_id: 7916115820724,
    name: "Abstract Print Unisex Half Sleeve T-Shirt",
    description: "Art you can wear. Bold but controlled.",
    image: ["/images/tshirts/ABSTRACT_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/ABSTRACT_PRINT_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts13", shopify_id: 7916115853492,
    name: "Sapiens Printed Unisex Half Sleeve T-Shirt",
    description: "A tee that carries the weight of ideas.",
    image: ["/images/tshirts/SAPIENS_PRINTED_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/SAPIENS_PRINTED_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, false, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "ts14", shopify_id: 7916115919028,
    name: "Perspective Unisex Half Sleeve T-Shirt",
    description: "Everything is a matter of perspective. The message is yours to define.",
    image: ["/images/tshirts/PERSPECTIVE_UNISEX_HALF_SLEEVE_T_SHIRT/front.jpg", "/images/tshirts/PERSPECTIVE_UNISEX_HALF_SLEEVE_T_SHIRT/back.jpg"],
    category: "T-Shirts", product_type: "t-shirt", bestseller: false,
    aesthetic: "streetwear", fabric_type: "cotton jersey", fabric_stretch: 0.15,
    size_chart: { S, M, L, XL }, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },

  // OVERSHIRTS (3)
  {
    _id: "o01", shopify_id: 7916115525812,
    name: "White Unisex Shacket",
    description: "A shirt-jacket hybrid for the in-between moments. Structured enough to hold shape, soft enough to drape.",
    image: ["/images/overshirt/WHITE_UNISEX_SHACKET/front.jpg", "/images/overshirt/WHITE_UNISEX_SHACKET/back.jpg"],
    category: "Overshirts", product_type: "overshirt", bestseller: true,
    aesthetic: "smart-casual", fabric_type: "cotton canvas", fabric_stretch: 0.02,
    size_chart: SHACKET_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "o02", shopify_id: 7916115493044,
    name: "Black Textured Unisex Shacket",
    description: "Black, textured, unapologetic. The outer layer that makes everything underneath look intentional.",
    image: ["/images/overshirt/BLACK_TEXTURED_UNISEX_SHACKET/front.jpg", "/images/overshirt/BLACK_TEXTURED_UNISEX_SHACKET/back.jpg"],
    category: "Overshirts", product_type: "overshirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "cotton canvas", fabric_stretch: 0.02,
    size_chart: SHACKET_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },
  {
    _id: "o03", shopify_id: 7916115460276,
    name: "Purple Unisex Shacket",
    description: "A muted purple that lives between plum and dusk. The cut is generous, the feeling is entirely composed.",
    image: ["/images/overshirt/PURPLE_UNISEX_SHACKET/front.jpg", "/images/overshirt/PURPLE_UNISEX_SHACKET/back.jpg"],
    category: "Overshirts", product_type: "overshirt", bestseller: false,
    aesthetic: "smart-casual", fabric_type: "cotton canvas", fabric_stretch: 0.02,
    size_chart: SHACKET_SIZE, variants: V(true, true, true, true),
    tryon_enabled: true, styled_with: []
  },

  // WOMEN - TOPS (8)
  {
    _id: "w01", shopify_id: 8035321381044,
    name: "Asymmetric Structured Top",
    description: "This sleek black top features a striking asymmetric neckline.",
    image: ["/images/women/tops/ASYMMETRIC_STRUCTURED_TOP.jpg", "/images/women/tops/ASYMMETRIC_STRUCTURED_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539207/merfee/blurred_women/ASYMMETRIC_STRUCTURED_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w02", shopify_id: 8035321479348,
    name: "Asymmetric Collar Knit Top",
    description: "Fitted short-sleeve top with distinctive asymmetric buttoned collar.",
    image: ["/images/women/tops/ASYMMETRIC_COLLAR_KNIT_TOP.jpg", "/images/women/tops/ASYMMETRIC_COLLAR_KNIT_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539204/merfee/blurred_women/ASYMMETRIC_COLLAR_KNIT_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w03", shopify_id: 8035321610420,
    name: "Contrast Panel Long Sleeve Top",
    description: "Fitted long-sleeve top with bold contrast paneling.",
    image: ["/images/women/tops/CONTRAST_PANEL_LONG_SLEEVE_TOP.jpg", "/images/women/tops/CONTRAST_PANEL_LONG_SLEEVE_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539210/merfee/blurred_women/CONTRAST_PANEL_LONG_SLEEVE_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w04", shopify_id: 8035321577652,
    name: "High Neck Panelled Top",
    description: "Long-sleeve top with structured high neckline.",
    image: ["/images/women/tops/HIGH_NECK_PANELLED_TOP.jpg", "/images/women/tops/HIGH_NECK_PANELLED_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539212/merfee/blurred_women/HIGH_NECK_PANELLED_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w05", shopify_id: 8035321544884,
    name: "Mandarin Collar Structured Snap Top",
    description: "Structured long-sleeve top with high neckline.",
    image: ["/images/women/tops/MANDARIN_COLLAR__STRUCTURED_SNAP_TOP.jpg", "/images/women/tops/MANDARIN_COLLAR__STRUCTURED_SNAP_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539215/merfee/blurred_women/MANDARIN_COLLAR__STRUCTURED_SNAP_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w06", shopify_id: 8035321512116,
    name: "Off-Shoulder Knit Top",
    description: "Fitted off-shoulder top with clean neckline.",
    image: ["/images/women/tops/OFF_SHOULDER_KNIT_TOP.jpg", "/images/women/tops/OFF_SHOULDER_KNIT_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539217/merfee/blurred_women/OFF_SHOULDER_KNIT_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w07", shopify_id: 8035321446580,
    name: "Striped Mandarin Collar Shirt",
    description: "Tailored short-sleeve shirt with structured mandarin collar.",
    image: ["/images/women/tops/STRIPED_MANDARIN_COLLAR_SHIRT.jpg", "/images/women/tops/STRIPED_MANDARIN_COLLAR_SHIRT_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539219/merfee/blurred_women/STRIPED_MANDARIN_COLLAR_SHIRT.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 52, shoulder: 47, garment_length: 66 }, S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w08", shopify_id: 8035321413812,
    name: "Wrap Collar Tailored Top",
    description: "Structured sleeveless top with wrap-style front.",
    image: ["/images/women/tops/WRAP_COLLAR_TAILORED_TOP.jpg", "/images/women/tops/WRAP_COLLAR_TAILORED_TOP_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539223/merfee/blurred_women/WRAP_COLLAR_TAILORED_TOP.jpg",
    category: "Tops", product_type: "women_top", gender: "women", bestseller: false,
    size_chart: { S: { chest_flat: 55, shoulder: 49, garment_length: 68.5 }, M: { chest_flat: 58, shoulder: 50.5, garment_length: 70.5 }, L: { chest_flat: 61, shoulder: 52, garment_length: 72.5 }, XL: { chest_flat: 65, shoulder: 54, garment_length: 75.5 } },
    variants: [{ size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }, { size: "XL", available: true }],
    tryon_enabled: true
  },

  // WOMEN - BOTTOMS (6)
  {
    _id: "w09", shopify_id: 8035321970868,
    name: "Straight Leg Trousers",
    description: "High waist straight leg silhouette.",
    image: ["/images/women/bottoms/STRAIGHT_LEG_TROUSERS.jpg", "/images/women/bottoms/STRAIGHT_LEG_TROUSERS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539202/merfee/blurred_women/STRAIGHT_LEG_TROUSERS.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, inseam: 80 }, S: { waist: 71, hip: 96, inseam: 82 }, M: { waist: 76, hip: 101, inseam: 84 }, L: { waist: 81, hip: 106, inseam: 86 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w10", shopify_id: 8035322003636,
    name: "High Waist Tailored Trousers",
    description: "High-waisted with clean panel detailing.",
    image: ["/images/women/bottoms/HIGH_WAIST_TAILORED_TROUSERS.jpg", "/images/women/bottoms/HIGH_WAIST_TAILORED_TROUSERS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539193/merfee/blurred_women/HIGH_WAIST_TAILORED_TROUSERS.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, inseam: 80 }, S: { waist: 71, hip: 96, inseam: 82 }, M: { waist: 76, hip: 101, inseam: 84 }, L: { waist: 81, hip: 106, inseam: 86 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w11", shopify_id: 8035321938100,
    name: "Ruffle Hem Midi Skirt",
    description: "Midi skirt with soft gathered ruffle hem.",
    image: ["/images/women/bottoms/RUFFLE_HEM_MIDI_SKIRT.jpg", "/images/women/bottoms/RUFFLE_HEM_MIDI_SKIRT_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539199/merfee/blurred_women/RUFFLE_HEM_MIDI_SKIRT.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, length: 70 }, S: { waist: 71, hip: 96, length: 72 }, M: { waist: 76, hip: 101, length: 74 }, L: { waist: 81, hip: 106, length: 76 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w12", shopify_id: 8035321905332,
    name: "Asymmetric Button Midi Skirt",
    description: "Tailored midi skirt with asymmetric button front.",
    image: ["/images/women/bottoms/ASYMMETRIC_BUTTON_MIDI_SKIRT.jpg", "/images/women/bottoms/ASYMMETRIC_BUTTON_MIDI_SKIRT_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539181/merfee/blurred_women/ASYMMETRIC_BUTTON_MIDI_SKIRT.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, length: 70 }, S: { waist: 71, hip: 96, length: 72 }, M: { waist: 76, hip: 101, length: 74 }, L: { waist: 81, hip: 106, length: 76 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w13", shopify_id: 8035321872564,
    name: "Panelled Midi Skirt",
    description: "Tailored midi skirt with sculpted panel seams.",
    image: ["/images/women/bottoms/PANELLED_MIDI_SKIRT.jpg", "/images/women/bottoms/PANELLED_MIDI_SKIRT_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539197/merfee/blurred_women/PANELLED_MIDI_SKIRT.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, length: 70 }, S: { waist: 71, hip: 96, length: 72 }, M: { waist: 76, hip: 101, length: 74 }, L: { waist: 81, hip: 106, length: 76 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w14", shopify_id: 8035321839796,
    name: "Draped Midi Skirt",
    description: "Midi skirt with flattering draped overlay.",
    image: ["/images/women/bottoms/DRAPED_MIDI_SKIRT.jpg", "/images/women/bottoms/DRAPED_MIDI_SKIRT_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539186/merfee/blurred_women/DRAPED_MIDI_SKIRT.jpg",
    category: "Bottoms", product_type: "women_bottom", gender: "women", bestseller: false,
    size_chart: { XS: { waist: 66, hip: 91, length: 70 }, S: { waist: 71, hip: 96, length: 72 }, M: { waist: 76, hip: 101, length: 74 }, L: { waist: 81, hip: 106, length: 76 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },

  // WOMEN - DRESSES (6)
  {
    _id: "w15", shopify_id: 8035321643188,
    name: "High Neck Cap Sleeve Midi Dress",
    description: "Elegant midi dress with refined high neckline.",
    image: ["/images/women/dresses/HIGH_NECK_CAP_SLEEVE_MIDI_DRESS.jpg", "/images/women/dresses/HIGH_NECK_CAP_SLEEVE_MIDI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539230/merfee/blurred_women/HIGH_NECK_CAP_SLEEVE_MIDI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { S: { chest_flat: 77, waist: 63, hip: 89, length: 115 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 117 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 119 }, XL: { chest_flat: 92, waist: 78, hip: 104, length: 121 } },
    variants: [{ size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }, { size: "XL", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w16", shopify_id: 8035321675956,
    name: "Colour Block Scoop Neck Midi Dress",
    description: "Sleeveless midi dress with scoop neckline.",
    image: ["/images/women/dresses/COLOUR_BLOCK_SCOOP_NECK_MIDI_DRESS.jpg", "/images/women/dresses/COLOUR_BLOCK_SCOOP_NECK_MIDI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539226/merfee/blurred_women/COLOUR_BLOCK_SCOOP_NECK_MIDI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { S: { chest_flat: 77, waist: 63, hip: 89, length: 115 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 117 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 119 }, XL: { chest_flat: 92, waist: 78, hip: 104, length: 121 } },
    variants: [{ size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }, { size: "XL", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w17", shopify_id: 8035321708724,
    name: "High Neck Structured Midi Dress",
    description: "Refined midi dress with sleek high neckline.",
    image: ["/images/women/dresses/HIGH_NECK_STRUCTURED_MIDI_DRESS.jpg", "/images/women/dresses/HIGH_NECK_STRUCTURED_MIDI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539233/merfee/blurred_women/HIGH_NECK_STRUCTURED_MIDI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { S: { chest_flat: 77, waist: 63, hip: 89, length: 115 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 117 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 119 } },
    variants: [{ size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w18", shopify_id: 8035321774260,
    name: "High Neck Structured Mini Dress",
    description: "Long-sleeve mini dress with sculpted panel detailing.",
    image: ["/images/women/dresses/HIGH_NECK_STRUCTURED_MINI_DRESS.jpg", "/images/women/dresses/HIGH_NECK_STRUCTURED_MINI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539236/merfee/blurred_women/HIGH_NECK_STRUCTURED_MINI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, S: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 92 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 94 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w19", shopify_id: 8035321807028,
    name: "High Neck Tailored Mini Dress",
    description: "Sleeveless mini dress with refined high neckline.",
    image: ["/images/women/dresses/HIGH_NECK_TAILORED_MINI_DRESS.jpg", "/images/women/dresses/HIGH_NECK_TAILORED_MINI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539239/merfee/blurred_women/HIGH_NECK_TAILORED_MINI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, S: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 92 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 94 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  },
  {
    _id: "w20", shopify_id: 8035321741492,
    name: "Sleeveless Button Detail Mini Dress",
    description: "Sleek sleeveless mini dress with button detailing.",
    image: ["/images/women/dresses/SLEEVELESS_BUTTON_DETAIL_MINI_DRESS.jpg", "/images/women/dresses/SLEEVELESS_BUTTON_DETAIL_MINI_DRESS_back.jpg"],
    blurred_front_image_url: "https://res.cloudinary.com/dmiqjfxws/image/upload/v1777539242/merfee/blurred_women/SLEEVELESS_BUTTON_DETAIL_MINI_DRESS.jpg",
    category: "Dresses", product_type: "women_dress", gender: "women", bestseller: false,
    size_chart: { XS: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, S: { chest_flat: 77, waist: 63, hip: 89, length: 90 }, M: { chest_flat: 82, waist: 68, hip: 94, length: 92 }, L: { chest_flat: 87, waist: 73, hip: 99, length: 94 } },
    variants: [{ size: "XS", available: true }, { size: "S", available: true }, { size: "M", available: true }, { size: "L", available: true }],
    tryon_enabled: true
  }
];

const ShopContextProvider = (props) => {
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [products] = useState(ALL_PRODUCTS);
  const womenProducts = ALL_PRODUCTS.filter(p => p.gender === 'women');

  return (
    <ShopContext.Provider value={{ products, womenProducts, search, setSearch, showSearch, setShowSearch }}>
      {props.children}
    </ShopContext.Provider>
  );
};

export default ShopContextProvider;
