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
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}
