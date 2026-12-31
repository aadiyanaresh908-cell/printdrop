import { isPublicUrl } from "@printdrop/shared";

export interface PublicShopUrlInfo {
  baseUrl: string;
  /** True only if baseUrl is publicly reachable over mobile data (never localhost / private LAN). */
  isPublic: boolean;
  /** Kept for backwards compatibility (inverse of isPublic). */
  isLocalhost: boolean;
  shopUrl: string;
  source: "shop" | "env" | "vercel" | "browser" | "non_public";
}

function cleanBaseUrl(raw: string | null | undefined): string {
  return (raw || "").trim().replace(/\/+$/, "");
}

function getHostedPlatformUrl(): string {
  const netlify = (process.env.URL || "").trim();
  if (netlify && netlify.startsWith("http")) return cleanBaseUrl(netlify);
  const vercel = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim();
  if (!vercel) return "";
  return cleanBaseUrl(vercel.startsWith("http") ? vercel : `https://${vercel}`);
}

export function getPublicAppUrl(): string {
  return cleanBaseUrl(process.env.NEXT_PUBLIC_APP_URL) || getHostedPlatformUrl();
}

/**
 * Resolves the QR base address using the exact priority order:
 *   1. Owner's saved "Public address" in shop settings
 *   2. NEXT_PUBLIC_APP_URL if it is public
 *   3. Hosted platform URL (Netlify URL / VERCEL_PROJECT_PRODUCTION_URL) if public
 *   4. Current browser / request origin if it is public
 *   5. Otherwise fallback (isPublic = false)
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
  const hostedUrl = getHostedPlatformUrl();
  const origin = cleanBaseUrl(params.currentOrigin);

  let baseUrl = "http://localhost:3000";
  let source: PublicShopUrlInfo["source"] = "non_public";

  if (saved) {
    baseUrl = saved;
    source = "shop";
  } else if (envUrl && isPublicUrl(envUrl)) {
    baseUrl = envUrl;
    source = "env";
  } else if (hostedUrl && isPublicUrl(hostedUrl)) {
    baseUrl = hostedUrl;
    source = "vercel";
  } else if (origin && isPublicUrl(origin)) {
    baseUrl = origin;
    source = "browser";
  } else {
    baseUrl = origin || envUrl || "http://localhost:3000";
    source = "non_public";
  }

  const pub = isPublicUrl(baseUrl);
  return {
    baseUrl,
    isPublic: pub,
    isLocalhost: !pub,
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
