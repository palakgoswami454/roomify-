// Simple line drawings used when a photo can't load, so no card ever looks broken.
const PATHS = {
  sofa: "M14 40v-12a6 6 0 0 1 6-6h60a6 6 0 0 1 6 6v12M8 40a5 5 0 0 1 10 0v10h64V40a5 5 0 0 1 10 0v14H8zM16 54v5M84 54v5",
  armchair: "M30 36V22a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v14M24 38a5 5 0 0 1 10 0v8h32v-8a5 5 0 0 1 10 0v12H24zM28 50v8M72 50v8",
  coffee_table: "M14 30h72M18 30v24M82 30v24M24 30v4h52v-4",
  tv_unit: "M10 34h80v18H10zM50 34v18M14 52v5M86 52v5M30 12h40v18H30z",
  side_table: "M34 26h32M38 26v30M62 26v30M38 42h24",
  bed: "M10 52V30a4 4 0 0 1 4-4h72a4 4 0 0 1 4 4v22M10 44h80M10 52v6M90 52v6M20 34h22v10H20zM58 34h22v10H58z",
  wardrobe: "M28 8h44v52H28zM50 8v52M46 32v6M54 32v6M30 60v4M70 60v4",
  nightstand: "M34 24h32v32H34zM34 40h32M47 32h6M47 48h6",
  dresser: "M22 20h56v38H22zM22 32h56M22 45h56M46 26h8M46 38h8M46 51h8",
  desk: "M10 28h80M14 28v30M86 28v30M62 28v18h24",
  office_chair: "M38 10h24v24H38zM50 34v12M36 46h28M42 46l-6 14M58 46l6 14M50 46v14",
  bookshelf: "M30 6h40v56H30zM30 20h40M30 34h40M30 48h40M36 10v10M40 12v8M58 24v10M44 38v10M48 38v10",
  floor_lamp: "M38 10h24l6 16H32zM50 26v32M40 60h20",
  rug: "M14 18h72v34H14zM20 24h60v22H20zM14 18l-4-3M86 18l4-3M14 52l-4 3M86 52l4 3",
  planter: "M36 40h28l-4 20H40zM50 40c0-12-10-16-14-26M50 40c0-12 8-18 14-24M50 40V20",
  room: "M20 62V20a30 30 0 0 1 60 0v42M10 62h80M32 62V44h36v18",
};

export default function FurnitureGlyph({ category, className = "" }) {
  const d = PATHS[category] ?? PATHS.room;
  return (
    <svg viewBox="0 0 100 70" className={className} aria-hidden fill="none">
      <path d={d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
