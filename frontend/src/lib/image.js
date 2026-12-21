import { LIMITS } from "./constants";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_EDGE = 1280;

/**
 * Validate a room photo and shrink it to a JPEG data URL (about 100–250 KB),
 * small enough to keep several saved designs in local storage.
 */
export async function prepareRoomPhoto(file) {
  if (!file) throw new Error("Choose a photo of your room.");
  if (!ACCEPTED.includes(file.type)) {
    throw new Error("Use a JPG, PNG or WebP photo.");
  }
  if (file.size > LIMITS.maxPhotoMb * 1024 * 1024) {
    throw new Error(`That photo is over ${LIMITS.maxPhotoMb} MB. Choose a smaller one.`);
  }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("That photo couldn't be read. Try another file."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That file isn't a readable image. Try another photo."));
    image.src = dataUrl;
  });

  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}
