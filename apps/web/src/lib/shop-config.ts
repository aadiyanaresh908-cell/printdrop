import type { PublicShopConfig } from "@printdrop/shared";
import { findPublicShopBySlug } from "./store";

export { isSupabaseConfigured } from "./supabase/server";

export async function getPublicShopConfig(
  shopSlug: string
): Promise<PublicShopConfig | null> {
  return findPublicShopBySlug(shopSlug);
}
