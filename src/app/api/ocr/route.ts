import { fail, overLimit } from "@/lib/server/guard";
import { cloudOcrProvider, readImage } from "@/lib/server/ocr-providers";

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  if (!cloudOcrProvider()) return fail(501, "Cloud OCR is not configured");
  if (overLimit(req, "ocr", 20)) return fail(429, "Too many pages at once. Wait a minute.");
  const image = await req
    .formData()
    .then((f) => f.get("image"))
    .catch(() => null);
  if (!(image instanceof File) || !/^image\/(jpeg|png|webp)$/.test(image.type))
    return fail(400, "Send a JPG, PNG or WebP image");
  if (image.size > MAX_BYTES) return fail(413, "Image is larger than 8 MB");
  try {
    const base64 = Buffer.from(await image.arrayBuffer()).toString("base64");
    return Response.json({ text: await readImage(base64, image.type) });
  } catch (error) {
    console.error("[ocr]", error);
    return fail(502, "Cloud OCR failed");
  }
}
