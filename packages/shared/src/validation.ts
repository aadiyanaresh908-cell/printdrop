import { z } from "zod";

export const MAX_FILE_SIZE_MB = 25;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const MAX_COPIES = 100;
export const MAX_PAGE_COUNT = 500;
export const JOB_EXPIRY_HOURS = 24;
export const HEARTBEAT_INTERVAL_MS = 30_000;
/** Agent is considered offline if no heartbeat arrived within 75 seconds (2.5x interval). */
export const AGENT_OFFLINE_THRESHOLD_MS = 75_000;
export const STORAGE_BUCKET_NAME = "print-jobs";
export const SIGNED_URL_TTL_SECONDS = 120;

export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const MIME_TO_EXT: Readonly<Record<AllowedMimeType, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export const ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"] as const;

export function isAllowedMimeType(mime: string): mime is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as ReadonlyArray<string>).includes(mime);
}

/**
 * Verifies real file MIME type from leading magic bytes so renamed/spoofed
 * files (e.g. malware.exe renamed to doc.pdf) are rejected on the server.
 */
export function detectMimeFromBytes(bytes: Uint8Array): AllowedMimeType | null {
  if (bytes.length < 4) {
    return null;
  }

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  return null;
}

/**
 * Sanitizes an uploaded filename for safe display in the dashboard.
 * Storage paths NEVER use this value (they always use `${shopId}/${uuid}.${ext}`).
 */
export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? "document";
  const withoutControlChars = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "");
  const collapsed = withoutControlChars.replace(/\s+/g, " ").trim();
  const safe = collapsed.length > 0 ? collapsed : "document";
  if (safe.length <= 120) {
    return safe;
  }
  const dotIdx = safe.lastIndexOf(".");
  if (dotIdx > 0 && safe.length - dotIdx <= 10) {
    const ext = safe.slice(dotIdx);
    return `${safe.slice(0, 120 - ext.length - 1)}~${ext}`;
  }
  return safe.slice(0, 120);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isAgentOnline(
  lastSeenAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lastSeenAt) {
    return false;
  }
  const ts = Date.parse(lastSeenAt);
  if (Number.isNaN(ts)) {
    return false;
  }
  return nowMs - ts <= AGENT_OFFLINE_THRESHOLD_MS;
}

/** Converts a shop name into a clean URL-safe slug (e.g. "Surya Print House" -> "surya-print-house"). */
export function slugifyShopName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Returns true if a URL is empty, localhost, loopback, or a private LAN IP unreachable over mobile data. */
export function isLocalhostUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname;
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.startsWith("192.168.") ||
      host.startsWith("10.")
    ) {
      return true;
    }
    const m = /^172\.(\d+)\./.exec(host);
    if (m) {
      const second = Number.parseInt(m[1]!, 10);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function isPublicUrl(url: string | null | undefined): boolean {
  return !isLocalhostUrl(url);
}

export const QR_RENDER_OPTIONS = {
  errorCorrectionLevel: "M" as const,
  margin: 4,
  color: {
    dark: "#2B2523",
    light: "#FFFFFF",
  },
};

// --- Zod schemas shared across web API, browser forms, and print agent ---

export const shopSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9-]+$/);

export const uploadUrlRequestSchema = z.object({
  shopSlug: shopSlugSchema,
  filename: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_FILE_SIZE_BYTES),
});

export const printSettingsSchema = z.object({
  colorMode: z.enum(["bw", "color"]),
  duplex: z.boolean(),
  pageRange: z.string().trim().min(1).max(100),
  copies: z.number().int().min(1).max(MAX_COPIES),
});

export const createJobRequestSchema = z.object({
  shopSlug: shopSlugSchema,
  filePath: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .regex(/^[a-f0-9-]+\/[a-f0-9-]+\.(pdf|jpg|png)$/i),
  originalFilename: z.string().trim().min(1).max(200),
  settings: printSettingsSchema,
  customerName: z.string().trim().max(80).optional().default(""),
  customerNote: z.string().trim().max(120).optional().default(""),
  /** Client-calculated total in integer paise. Server recomputes and rejects mismatches. */
  expectedTotalPaise: z.number().int().min(0),
  paymentMethod: z.enum(["counter", "online"]).optional().default("counter"),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export const ownerJobActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({
    action: z.literal("reject"),
    reason: z.string().trim().min(1).max(200),
  }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("mark_done") }),
]);

export const shopSettingsUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: shopSlugSchema.optional(),
  ownerName: z.string().trim().max(80).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  publicBaseUrl: z
    .string()
    .trim()
    .max(200)
    .refine(
      (val) => val === "" || /^https?:\/\/[^/\s]+/i.test(val),
      "Enter a full http:// or https:// address"
    )
    .optional(),
  bwPricePaise: z.number().int().min(0).max(50_000),
  colorPricePaise: z.number().int().min(0).max(100_000),
  duplexDiscountPaisePerSheet: z.number().int().min(0).max(50_000),
  printerName: z.string().trim().max(120),
  onboardingCompleted: z.boolean().optional(),
  acceptOnlinePayment: z.boolean().optional(),
  acceptPayAtCounter: z.boolean().optional(),
});

export const registerOwnerSchema = z.object({
  ownerName: z.string().trim().min(2).max(80),
  shopName: z.string().trim().min(2).max(80),
  slug: shopSlugSchema,
  phone: z.string().trim().min(6).max(30),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(120),
  address: z.string().trim().min(2).max(200),
});

export const agentHeartbeatSchema = z.object({
  printerName: z.string().trim().max(120).optional().default(""),
  agentVersion: z.string().trim().max(40).optional().default("0.1.0"),
  dryRun: z.boolean().optional().default(false),
});

export const agentStatusUpdateSchema = z.object({
  status: z.enum(["printing", "done", "failed"]),
  errorMessage: z.string().trim().max(300).optional(),
});
