// Save the 2D floor plan (an SVG) or the 3D view (a WebGL canvas) as a PNG.

const download = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export const fileName = (title, suffix) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${suffix}.png`;

/** Draw the plan SVG onto a canvas with a title, then download it. */
export async function exportPlanPng(svg, title, subtitle) {
  const viewBox = svg.viewBox.baseVal;
  const width = 1800;
  const planHeight = Math.round((width * viewBox.height) / viewBox.width);
  const header = 150;

  const clone = svg.cloneNode(true);
  clone.setAttribute("width", width);
  clone.setAttribute("height", planHeight);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const source = new XMLSerializer().serializeToString(clone);
  const svgUrl = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));

  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("The floor plan couldn't be drawn as an image."));
      img.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = planHeight + header;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#F8F4EC";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await document.fonts?.ready;
    ctx.fillStyle = "#3D4531";
    ctx.font = '500 56px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(title, 70, 80);
    ctx.fillStyle = "#8E8A7C";
    ctx.font = '400 24px "Figtree", system-ui, sans-serif';
    ctx.fillText(subtitle, 70, 120);
    ctx.drawImage(image, 0, header, width, planHeight);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    download(blob, fileName(title, "floor-plan"));
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/** Download what the 3D canvas currently shows (needs preserveDrawingBuffer). */
export async function export3dPng(container, title) {
  const canvas = container?.querySelector("canvas");
  if (!canvas) throw new Error("Open the 3D view first.");
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The 3D view couldn't be saved.");
  download(blob, fileName(title, "3d-view"));
}
