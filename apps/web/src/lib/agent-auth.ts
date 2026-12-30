import type { NextRequest } from "next/server";
import { authenticateAgentKey } from "./store";

export async function requireAgent(
  request: NextRequest
): Promise<{ shopId: string; printerName: string } | null> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = header.slice(7).trim();
  return authenticateAgentKey(token);
}
