import { isLocalhostUrl } from "@printdrop/shared";

export interface PublicShopUrlInfo {
  baseUrl: string;
  isLocalhost: boolean;
  shopUrl: string;
  source: "shop" | "env" | "browser" | "localhost";
}

function cleanBaseUrl(raw: string | null | undefined): string {
  return (raw || "").trim().replace(/\/+$/, "");
}

export function getPublicAppUrl(): string {
  return cleanBaseUrl(process.env.NEXT_PUBLIC_APP_URL);
}

/**
 * Resolves the QR base address using the exact priority order:
 *   1. "Public address" saved by the owner in shop settings
 *   2. NEXT_PUBLIC_APP_URL, if not localhost / 127.0.0.1
 *   3. Current browser / request origin, if not localhost / 127.0.0.1
 *   4. Otherwise localhost fallback (with isLocalhost = true)
 */
export function resolveShopQrUrl(params: {
  slug: string;
  savedPublicBaseUrl?: string | null;
  envAppUrl?: string | null;
  currentOrigin?: string | null;
}): PublicShopUrlInfo {
  const saved = cleanBaseUrl(params.savedPublicBaseUrl);
  const envUrl = cleanBaseUrl(
    params.envAppUrl !== undefined ? params.envAppUrl : process.env.NEXT_PUBLIC_APP_URL
  );
  const origin = cleanBaseUrl(params.currentOrigin);

  let baseUrl = "http://localhost:3000";
  let source: PublicShopUrlInfo["source"] = "localhost";

  if (saved) {
    baseUrl = saved;
    source = "shop";
  } else if (envUrl && !isLocalhostUrl(envUrl)) {
    baseUrl = envUrl;
    source = "env";
  } else if (origin && !isLocalhostUrl(origin)) {
    baseUrl = origin;
    source = "browser";
  } else {
    baseUrl = origin || envUrl || "http://localhost:3000";
    source = "localhost";
  }

  return {
    baseUrl,
    isLocalhost: isLocalhostUrl(baseUrl),
    shopUrl: `${baseUrl}/s/${params.slug}`,
    source,
  };
}

export function buildCustomerShopUrlInfo(
  slug: string,
  savedPublicBaseUrl?: string | null,
  currentOrigin?: string | null
): PublicShopUrlInfo {
  return resolveShopQrUrl({
    slug,
    savedPublicBaseUrl,
    envAppUrl: process.env.NEXT_PUBLIC_APP_URL,
    currentOrigin,
  });
}
