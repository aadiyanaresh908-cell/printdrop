import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  formatFileSize,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_MB,
  MIME_TO_EXT,
  uploadUrlRequestSchema,
} from "@printdrop/shared";
import { getRequestOrigin, jsonError } from "@/lib/api-utils";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createSignedUpload, findPublicShopBySlug } from "@/lib/store";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = Number(process.env.RATE_LIMIT_UPLOAD_PER_MIN || 20);
  const rl = checkRateLimit("upload-url", ip, limit);
  if (!rl.allowed) {
    return jsonError(429, "errors.rateLimited");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "errors.generic");
  }

  // Friendly pre-check for oversized files before full Zod failure
  if (
    body &&
    typeof body === "object" &&
    "sizeBytes" in body &&
    typeof (body as { sizeBytes: unknown }).sizeBytes === "number" &&
    (body as { sizeBytes: number }).sizeBytes > MAX_FILE_SIZE_BYTES
  ) {
    return jsonError(400, "errors.fileTooBig", {
      size: formatFileSize((body as { sizeBytes: number }).sizeBytes),
      maxMb: MAX_FILE_SIZE_MB,
    });
  }

  const parsed = uploadUrlRequestSchema.safeParse(body);
  if (!parsed.success) {
    const contentTypeIssue = parsed.error.issues.some((i) => i.path[0] === "contentType");
    if (contentTypeIssue) {
      return jsonError(400, "errors.wrongFileType");
    }
    return jsonError(400, "errors.generic");
  }

  const shop = await findPublicShopBySlug(parsed.data.shopSlug);
  if (!shop) {
    return jsonError(404, "customer.shopNotFoundTitle");
  }

  const ext = MIME_TO_EXT[parsed.data.contentType];
  const filePath = `${shop.id}/${crypto.randomUUID()}.${ext}`;

  try {
    const signed = await createSignedUpload(
      filePath,
      parsed.data.contentType,
      getRequestOrigin(request)
    );
    return NextResponse.json({
      filePath,
      uploadUrl: signed.uploadUrl,
      method: signed.method,
    });
  } catch {
    return jsonError(500, "errors.generic");
  }
}
