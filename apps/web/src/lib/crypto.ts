import crypto from "node:crypto";

const FALLBACK_SECRET = "printdrop-local-dev-signing-secret-change-in-prod";

function getSigningSecret(): string {
  return (
    process.env.AGENT_JWT_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    FALLBACK_SECRET
  );
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return safeEqualHex(derived, expectedHex);
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateAgentKey(): { plainKey: string; prefix: string; hash: string } {
  const plainKey = `pd_agent_${crypto.randomBytes(24).toString("base64url")}`;
  return {
    plainKey,
    prefix: plainKey.slice(0, 14),
    hash: sha256Hex(plainKey),
  };
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signPayload(payload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload, "utf8")
    .digest("base64url");
}

export function verifySignedUrlToken(
  action: "upload" | "download",
  filePath: string,
  expStr: string | null,
  sig: string | null
): boolean {
  if (!expStr || !sig) return false;
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = signPayload(`${action}:${filePath}:${exp}`);
  return safeEqualHex(expected, sig);
}

export function createSignedLocalUrlParams(
  action: "upload" | "download",
  filePath: string,
  ttlSeconds: number
): string {
  const exp = Date.now() + ttlSeconds * 1000;
  const sig = signPayload(`${action}:${filePath}:${exp}`);
  return `exp=${exp}&sig=${encodeURIComponent(sig)}`;
}
