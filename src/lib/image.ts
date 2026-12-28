export interface CropRect {
  /** All values are fractions of the image, 0 to 1. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAX_SIDE = 2400;

export async function toCanvas(source: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(source);
  try {
    // An <img> applies the photo's EXIF rotation in every browser.
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    throw new Error("This image could not be opened. Try a JPG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function rotateRight(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

export function cropCanvas(source: HTMLCanvasElement, r: CropRect): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * r.w));
  canvas.height = Math.max(1, Math.round(source.height * r.h));
  canvas
    .getContext("2d")!
    .drawImage(source, -Math.round(source.width * r.x), -Math.round(source.height * r.y));
  return canvas;
}

export function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("The photo could not be saved"))),
      "image/jpeg",
      0.88,
    ),
  );
}

/** Greyscale with shadows removed: each pixel is divided by the brightness of the paper around it. */
export function cleanForOcr(source: HTMLCanvasElement): HTMLCanvasElement {
  // Tesseract needs letters about 30px tall, so small images are enlarged.
  const scale = Math.max(source.width, source.height) < 1400 ? 2 : 1;
  const w = source.width * scale;
  const h = source.height * scale;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);

  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(w / 40));
  small.height = Math.max(1, Math.round(h / 40));
  const smallCtx = small.getContext("2d")!;
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(canvas, 0, 0, small.width, small.height);
  const paper = document.createElement("canvas");
  paper.width = w;
  paper.height = h;
  const paperCtx = paper.getContext("2d", { willReadFrequently: true })!;
  paperCtx.drawImage(small, 0, 0, w, h);

  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const bg = paperCtx.getImageData(0, 0, w, h).data;
  const grey = (d: Uint8ClampedArray, i: number) =>
    d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  for (let i = 0; i < px.length; i += 4) {
    const ratio = grey(px, i) / Math.max(24, grey(bg, i));
    px[i] = px[i + 1] = px[i + 2] = Math.max(0, Math.min(255, (ratio - 0.25) * 340));
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
