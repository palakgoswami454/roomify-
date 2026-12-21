// Draws the mood board onto a canvas and returns a PNG blob.
// Photos are loaded through our API (proxiedImage) so the canvas can be exported.

import { proxiedImage } from "./api";
import { CATEGORIES } from "./constants";
import { formatINR } from "./format";

const W = 1600;
const H = 1200;
const PAD = 72;
const GAP = 16;
const INK = "#23271D";
const OLIVE = "#3D4531";
const MUTED = "#8E8A7C";
const IVORY = "#F8F4EC";
const LINEN = "#EDE4D3";

/** Grid: first piece is big (2×2), the rest fill the remaining cells. */
export function boardGrid(count) {
  const rows = count <= 5 ? 2 : 3;
  return { cols: 4, rows, cells: Math.min(count, 4 * rows - 3) };
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

export async function renderMoodBoard({ title, subtitle, items, palette }) {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = IVORY;
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = OLIVE;
  ctx.font = '500 64px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(title, PAD, PAD + 48);
  ctx.fillStyle = MUTED;
  ctx.font = '400 24px "Figtree", system-ui, sans-serif';
  ctx.fillText(subtitle, PAD, PAD + 92);

  // Palette swatches, top right
  const sw = 56;
  palette.slice(0, 5).forEach((colour, i) => {
    ctx.fillStyle = colour;
    roundRect(ctx, W - PAD - (palette.slice(0, 5).length - i) * (sw + 10) + 10, PAD + 10, sw, sw, 28);
    ctx.fill();
  });

  // Photo grid
  const top = PAD + 140;
  const bottom = H - PAD - 40;
  const { cols, rows, cells } = boardGrid(items.length);
  const cellW = (W - PAD * 2 - GAP * (cols - 1)) / cols;
  const cellH = (bottom - top - GAP * (rows - 1)) / rows;
  const pieces = items.slice(0, cells);
  const images = await Promise.all(pieces.map((item) => loadImage(proxiedImage(item.image_url))));

  const slots = [{ c: 0, r: 0, w: 2, h: 2 }];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!(c < 2 && r < 2)) slots.push({ c, r, w: 1, h: 1 });
    }
  }

  pieces.forEach((item, i) => {
    const slot = slots[i];
    const x = PAD + slot.c * (cellW + GAP);
    const y = top + slot.r * (cellH + GAP);
    const w = cellW * slot.w + GAP * (slot.w - 1);
    const h = cellH * slot.h + GAP * (slot.h - 1);

    ctx.save();
    roundRect(ctx, x, y, w, h, 22);
    ctx.clip();
    ctx.fillStyle = LINEN;
    ctx.fillRect(x, y, w, h);
    if (images[i]) {
      drawCover(ctx, images[i], x, y, w, h);
    } else {
      ctx.fillStyle = MUTED;
      ctx.font = '500 26px "Figtree", system-ui, sans-serif';
      ctx.fillText(CATEGORIES[item.category]?.label ?? item.category, x + 24, y + h / 2);
    }
    // Caption band
    const band = 64;
    ctx.fillStyle = "rgba(253,251,247,0.92)";
    ctx.fillRect(x, y + h - band, w, band);
    ctx.fillStyle = INK;
    ctx.font = '500 20px "Figtree", system-ui, sans-serif';
    const qty = (item.quantity ?? 1) > 1 ? ` × ${item.quantity}` : "";
    let name = item.name + qty;
    while (ctx.measureText(name).width > w - 170 && name.length > 4) name = `${name.slice(0, -2)}…`;
    ctx.fillText(name, x + 18, y + h - band / 2 + 7);
    ctx.textAlign = "right";
    ctx.fillText(formatINR(item.price * (item.quantity ?? 1)), x + w - 18, y + h - band / 2 + 7);
    ctx.textAlign = "left";
    ctx.restore();
  });

  // Footer
  ctx.fillStyle = OLIVE;
  ctx.font = '600 30px "Cormorant Garamond", Georgia, serif';
  ctx.fillText("roomify.", PAD, H - PAD + 12);
  ctx.fillStyle = MUTED;
  ctx.font = '400 18px "Figtree", system-ui, sans-serif';
  ctx.textAlign = "right";
  ctx.fillText("Prices as recorded; check each store before buying.", W - PAD, H - PAD + 8);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The mood board couldn't be saved."))), "image/png");
  });
}
