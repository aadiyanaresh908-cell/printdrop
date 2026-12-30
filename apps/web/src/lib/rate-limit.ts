import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "local";
  }
  return request.headers.get("x-real-ip") || "local";
}

export function checkRateLimit(
  namespace: string,
  key: string,
  limitPerMinute: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const fullKey = `${namespace}:${key}`;
  const existing = buckets.get(fullKey) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => now - ts < windowMs);

  if (recent.length >= limitPerMinute) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(fullKey, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  buckets.set(fullKey, { timestamps: recent });
  return { allowed: true, retryAfterSec: 0 };
}
