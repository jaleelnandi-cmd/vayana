import { cloudOcrProvider } from "@/lib/server/ocr-providers";
import type { ServiceConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ cloudOcr: cloudOcrProvider() } satisfies ServiceConfig);
}
