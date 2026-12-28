import "server-only";

const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * Small per-process limiter that stops one client draining your API quota.
 * Swap for a shared store if you run more than one server.
 */
export function overLimit(req: Request, bucket: string, perMinute: number): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  return ++entry.count > perMinute;
}

export function fail(status: number, message: string) {
  return Response.json({ error: message }, { status });
}
