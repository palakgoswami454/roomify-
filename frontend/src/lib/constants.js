// UI-side description of rooms, styles and furniture categories.
// Keep ids in sync with backend/app/core/config.py.

const unsplash = (id, w = 1200) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

export const IMAGES = {
  hero: unsplash("1616486338812-3dadae4b4ace", 1400),
  before: unsplash("1560185007-cde436f6a4d0", 1400),
  after: unsplash("1493663284031-b7e3aefcae8e", 1400),
  gallery: [
    { src: unsplash("1618220179428-22790b461013", 900), caption: "Soft neutrals around a low sofa", style: "japandi", tall: true },
    { src: unsplash("1505693416388-ac5ce068fe85", 900), caption: "A calm bedroom in linen and oak", style: "minimalist" },
    { src: unsplash("1616594039964-ae9021a400a0", 900), caption: "Deep green velvet and brass", style: "luxury", tall: true },
    { src: unsplash("1598928506311-c55ded91a20c", 900), caption: "Plants, cane and warm textiles", style: "bohemian" },
    { src: unsplash("1524758631624-e2822e304c36", 900), caption: "A focused, light-filled study", style: "modern" },
    { src: unsplash("1513694203232-719a280e022f", 900), caption: "Layered throws and low lamps", style: "cozy", tall: true },
    { src: unsplash("1502672260266-1c1ef2d93688", 900), caption: "An open living room in white oak", style: "minimalist" },
    { src: unsplash("1522771739844-6a9f6d5f14af", 900), caption: "Textured bedding and timber", style: "japandi" },
  ],
};

export const STYLES = [
  {
    id: "minimalist",
    label: "Minimalist",
    description: "Clean lines, pale oak and only what you need.",
    palette: ["#F4F1EA", "#D9D4C7", "#9A9A8E", "#2F2F2B"],
    image: unsplash("1586023492125-27b2c045efd7", 800),
  },
  {
    id: "japandi",
    label: "Japandi",
    description: "Japanese calm meets Scandinavian warmth in ash and linen.",
    palette: ["#EDE6DA", "#C8B69A", "#7D7461", "#33302A"],
    image: unsplash("1618220179428-22790b461013", 800),
  },
  {
    id: "bohemian",
    label: "Bohemian",
    description: "Cane, block prints and plants, collected over time.",
    palette: ["#F1E3CC", "#D9A25F", "#A4553A", "#3E5B4F"],
    image: unsplash("1598928506311-c55ded91a20c", 800),
  },
  {
    id: "modern",
    label: "Modern",
    description: "Graphite, walnut and crisp, architectural forms.",
    palette: ["#EEEEEA", "#B9B4AA", "#5B5F5A", "#1F2220"],
    image: unsplash("1600607687939-ce8a6c25118c", 800),
  },
  {
    id: "luxury",
    label: "Luxury",
    description: "Velvet, marble and brushed brass in rich, deep tones.",
    palette: ["#F3EDE2", "#C9A96E", "#2F4A3F", "#1C1A17"],
    image: unsplash("1616594039964-ae9021a400a0", 800),
  },
  {
    id: "cozy",
    label: "Cozy",
    description: "Boucle, teak and soft light for slow evenings.",
    palette: ["#F3E9DC", "#D6B996", "#9C6B47", "#4A3B2E"],
    image: unsplash("1556228453-efd6c1ff04f6", 800),
  },
];

export const STYLE_BY_ID = Object.fromEntries(STYLES.map((s) => [s.id, s]));

export const CATEGORIES = {
  sofa: { label: "Sofa" },
  armchair: { label: "Armchair" },
  coffee_table: { label: "Coffee table" },
  tv_unit: { label: "TV unit" },
  side_table: { label: "Side table" },
  bed: { label: "Bed" },
  wardrobe: { label: "Wardrobe" },
  nightstand: { label: "Nightstand" },
  dresser: { label: "Dresser" },
  desk: { label: "Study desk" },
  office_chair: { label: "Desk chair" },
  bookshelf: { label: "Bookshelf" },
  floor_lamp: { label: "Floor lamp" },
  rug: { label: "Rug", underlay: true }, // sits under furniture; never "overlaps"
  planter: { label: "Planter" },
};

export const ROOM_TYPES = [
  {
    id: "bedroom",
    label: "Bedroom",
    image: unsplash("1505693416388-ac5ce068fe85", 700),
    allowed: ["bed", "wardrobe", "nightstand", "dresser", "desk", "office_chair", "armchair",
      "bookshelf", "floor_lamp", "rug", "planter", "tv_unit"],
    defaults: ["bed", "wardrobe", "nightstand", "rug", "floor_lamp"],
    defaultQuantities: { nightstand: 2 },
  },
  {
    id: "living_room",
    label: "Living room",
    image: unsplash("1484101403633-562f891dc89a", 700),
    allowed: ["sofa", "armchair", "coffee_table", "tv_unit", "side_table", "bookshelf",
      "floor_lamp", "rug", "planter"],
    defaults: ["sofa", "coffee_table", "tv_unit", "rug", "floor_lamp"],
  },
  {
    id: "study_room",
    label: "Study room",
    image: unsplash("1524758631624-e2822e304c36", 700),
    allowed: ["desk", "office_chair", "bookshelf", "floor_lamp", "armchair", "side_table", "rug", "planter"],
    defaults: ["desk", "office_chair", "bookshelf", "floor_lamp"],
  },
];

export const ROOM_BY_ID = Object.fromEntries(ROOM_TYPES.map((r) => [r.id, r]));

// Validation limits (mirror the backend).
export const LIMITS = {
  minSideCm: 150,
  maxSideCm: 2000,
  minBudget: 1000,
  maxBudget: 10000000,
  maxPhotoMb: 10,
};

// Item types that can come in more than one, and the most allowed (mirrors the backend).
export const MAX_QUANTITY = {
  nightstand: 2, armchair: 4, side_table: 3, office_chair: 4, floor_lamp: 3, planter: 4, bookshelf: 3,
};

// Typical footprints (cm) for furniture the user already owns, so it can go on the floor plan.
export const OWNED_SIZES = {
  sofa: [200, 90], armchair: [75, 80], coffee_table: [90, 55], tv_unit: [150, 40], side_table: [45, 45],
  bed: [165, 210], wardrobe: [120, 60], nightstand: [45, 40], dresser: [80, 48], desk: [120, 60],
  office_chair: [65, 65], bookshelf: [80, 30], floor_lamp: [35, 35], rug: [160, 230], planter: [30, 30],
};

export const BUDGET_PRESETS = [50000, 100000, 250000, 500000];

export const CATALOG_OPTIONS = [
  { id: "real", label: "Real products", hint: "Buyable pieces from IKEA India with store links. Samples fill in only where no real piece fits." },
  { id: "both", label: "Real and samples", hint: "More choice, but sample pieces can't be bought." },
  { id: "sample", label: "Samples only", hint: "The demo catalogue with invented products." },
];
