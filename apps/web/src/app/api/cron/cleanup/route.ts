import { NextResponse, type NextRequest } from "next/server";
import { safeEqualHex } from "@/lib/crypto";
import { cleanupExpiredFiles } from "@/lib/store";

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET || "printdrop-local-cron-secret";
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token || !safeEqualHex(token, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await cleanupExpiredFiles();
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Cleanup failed" }, { status: 500 });
  }
}
