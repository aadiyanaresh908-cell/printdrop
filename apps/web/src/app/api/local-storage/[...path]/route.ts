import fs from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { detectMimeFromBytes, MAX_FILE_SIZE_BYTES } from "@printdrop/shared";
import { verifySignedUrlToken } from "@/lib/crypto";
import { resolveLocalStorageFile } from "@/lib/store";
import { shouldUseLocalStore } from "@/lib/supabase/server";

function getSafePath(segments: string[]): string | null {
  const joined = segments.join("/");
  if (!/^[a-f0-9-]+\/[a-f0-9-]+\.(pdf|jpg|png)$/i.test(joined)) {
    return null;
  }
  return joined;
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!shouldUseLocalStore()) {
    return NextResponse.json({ message: "Not available in production" }, { status: 404 });
  }

  const { path: segments } = await context.params;
  const filePath = getSafePath(segments);
  if (!filePath) {
    return NextResponse.json({ message: "Invalid path" }, { status: 400 });
  }

  const url = new URL(request.url);
  const valid = verifySignedUrlToken(
    "upload",
    filePath,
    url.searchParams.get("exp"),
    url.searchParams.get("sig")
  );
  if (!valid) {
    return NextResponse.json({ message: "Upload link expired" }, { status: 403 });
  }

  const buf = new Uint8Array(await request.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json({ message: "Invalid file size" }, { status: 400 });
  }

  const target = resolveLocalStorageFile(filePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
  return NextResponse.json({ ok: true, filePath, sizeBytes: buf.byteLength });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!shouldUseLocalStore()) {
    return NextResponse.json({ message: "Not available in production" }, { status: 404 });
  }

  const { path: segments } = await context.params;
  const filePath = getSafePath(segments);
  if (!filePath) {
    return NextResponse.json({ message: "Invalid path" }, { status: 400 });
  }

  const url = new URL(request.url);
  const valid = verifySignedUrlToken(
    "download",
    filePath,
    url.searchParams.get("exp"),
    url.searchParams.get("sig")
  );
  if (!valid) {
    return NextResponse.json({ message: "Download link expired" }, { status: 403 });
  }

  const target = resolveLocalStorageFile(filePath);
  if (!fs.existsSync(target)) {
    return NextResponse.json({ message: "File not found" }, { status: 404 });
  }

  const bytes = new Uint8Array(fs.readFileSync(target));
  const mime = detectMimeFromBytes(bytes) ?? "application/octet-stream";
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
