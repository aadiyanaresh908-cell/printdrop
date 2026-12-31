import { NextResponse, type NextRequest } from "next/server";
import { t, type TranslationKey } from "@printdrop/shared";

export function jsonError(
  status: number,
  errorKey: TranslationKey,
  errorParams?: Record<string, string | number>
) {
  return NextResponse.json(
    {
      errorKey,
      errorParams,
      message: t(errorKey, errorParams),
    },
    { status }
  );
}

export function getRequestOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const fwdProto = request.headers.get("x-forwarded-proto");
  if (fwdHost && !fwdHost.includes("localhost") && !fwdHost.includes("127.0.0.1")) {
    return `${fwdProto || "https"}://${fwdHost}`;
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}
