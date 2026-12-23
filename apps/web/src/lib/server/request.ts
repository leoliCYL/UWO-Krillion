import { NextResponse } from "next/server";
import type { ApiError } from "@/lib/api-types";
import { rateLimit, type LIMITS } from "./rate-limit";

/**
 * The caller's IP. On Vercel (and most proxies) the first x-forwarded-for
 * entry is the client; locally there is none.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.trim().slice(0, 64) ?? "local";
}

export function jsonError(message: string, status: number, headers?: HeadersInit) {
  return NextResponse.json<ApiError>({ error: message }, { status, headers });
}

/** Apply a limit; returns a 429 response to send back, or null to carry on. */
export async function limited(
  key: string,
  rule: (typeof LIMITS)[keyof typeof LIMITS],
): Promise<NextResponse | null> {
  const result = await rateLimit(key, rule.limit, rule.windowSec);
  if (result.ok) return null;
  return jsonError("Slow down a little, goose. Try again in a moment.", 429, {
    "Retry-After": String(result.retryAfter),
    "Cache-Control": "no-store",
  });
}
