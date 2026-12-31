import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  assertTransition,
  INITIAL_JOB_STATUS,
  isAgentOnline,
  shouldDeleteFileOnStatus,
  SIGNED_URL_TTL_SECONDS,
  STORAGE_BUCKET_NAME,
  type AgentJobPayload,
  type ColorMode,
  type CustomerJobView,
  type JobActor,
  type JobStatus,
  type OwnerShopConfig,
  type PaymentMethod,
  type PaymentStatus,
  type PrintJobRecord,
  type PublicShopConfig,
  type TodaySummary,
} from "@printdrop/shared";
import {
  createSignedLocalUrlParams,
  generateAgentKey,
  hashPassword,
  safeEqualHex,
  sha256Hex,
  verifyPassword,
} from "./crypto";
import {
  getSupabaseAdmin,
  isSupabaseConfigured,
  isSupabaseMissingInProd,
} from "./supabase/server";

function getLocalBaseDir(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "next.config.ts"))) {
    return path.join(cwd, ".printdrop-local");
  }
  return path.join(cwd, "apps", "web", ".printdrop-local");
}

function getLocalDbPath(): string {
  return path.join(getLocalBaseDir(), "db.json");
}

export function getLocalStorageRoot(): string {
  return path.join(getLocalBaseDir(), "storage");
}

export function resolveLocalStorageFile(filePath: string): string {
  const root = path.resolve(getLocalStorageRoot());
  const normalized = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const target = path.resolve(root, normalized);
  if (!target.startsWith(root + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return target;
}

interface LocalOwnerRow {
  id: string;
  email: string;
  passwordHash: string;
  shopId: string;
  createdAt: string;
}

interface LocalShopRow {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  publicBaseUrl?: string;
  bwPricePaise: number;
  colorPricePaise: number;
  duplexDiscountPaisePerSheet: number;
  printerName: string;
  timezone: string;
  onboardingCompleted: boolean;
  acceptOnlinePayment?: boolean;
  acceptPayAtCounter?: boolean;
  isActive: boolean;
  agentKeyHash: string;
  agentKeyPrefix: string;
  agentKeyLastRotatedAt: string;
  agentLastSeenAt: string | null;
  agentDryRun: boolean;
  agentVersion: string;
}

interface LocalJobRow {
  id: string;
  shopId: string;
  jobCode: string;
  jobDate: string;
  jobTokenHash: string;
  status: JobStatus;
  filePath: string | null;
  originalFilename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  fileSizeBytes: number;
  pageCount: number;
  selectedPageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
  ratePerPagePaise: number;
  subtotalPaise: number;
  duplexDiscountPaise: number;
  totalPricePaise: number;
  amountPaise?: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  idempotencyKey?: string | null;
  customerName: string | null;
  customerNote: string | null;
  rejectReason: string | null;
  errorMessage: string | null;
  printedAt: string | null;
  fileDeletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

interface LocalDbState {
  owners: LocalOwnerRow[];
  shops: LocalShopRow[];
  counters: Record<string, number>;
  jobs: LocalJobRow[];
}

function getTodayKey(tz = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatJobCodeFromNum(num: number): string {
  const letterIdx = Math.floor((num - 1) / 99) % 26;
  const digit = ((num - 1) % 99) + 1;
  return `${String.fromCharCode(65 + letterIdx)}-${String(digit).padStart(2, "0")}`;
}

/**
 * Clean empty database — NO demo shop, NO fake jobs, NO sample numbers in normal use.
 * Set SEED_DEMO=true explicitly only if running optional local seed scripts.
 */
function createInitialLocalDb(): LocalDbState {
  return {
    owners: [],
    shops: [],
    counters: {},
    jobs: [],
  };
}

function readLocalDb(): LocalDbState {
  const dbPath = getLocalDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(getLocalStorageRoot(), { recursive: true });
  if (!fs.existsSync(dbPath)) {
    const initial = createInitialLocalDb();
    fs.writeFileSync(dbPath, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  const raw = JSON.parse(fs.readFileSync(dbPath, "utf8")) as Partial<LocalDbState>;
  return {
    owners: Array.isArray(raw.owners) ? raw.owners : [],
    shops: Array.isArray(raw.shops) ? raw.shops : [],
    counters: raw.counters ?? {},
    jobs: Array.isArray(raw.jobs) ? raw.jobs : [],
  };
}

function writeLocalDb(state: LocalDbState): void {
  const dbPath = getLocalDbPath();
  const tmpPath = `${dbPath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpPath, dbPath);
}

function isJobAllowedInQueue(
  paymentMethod: PaymentMethod | undefined,
  paymentStatus: PaymentStatus | undefined
): boolean {
  if ((paymentMethod ?? "counter") === "counter") return true;
  return paymentStatus === "paid" || paymentStatus === "refunded";
}

function mapLocalJob(row: LocalJobRow): PrintJobRecord {
  return {
    id: row.id,
    shopId: row.shopId,
    jobCode: row.jobCode,
    status: row.status,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    hasFile: Boolean(row.filePath),
    pageCount: row.pageCount,
    selectedPageCount: row.selectedPageCount,
    colorMode: row.colorMode,
    duplex: row.duplex,
    pageRange: row.pageRange,
    copies: row.copies,
    totalPricePaise: row.totalPricePaise,
    amountPaise: row.amountPaise ?? row.totalPricePaise,
    paymentMethod: row.paymentMethod ?? "counter",
    paymentStatus: row.paymentStatus ?? "pending",
    razorpayOrderId: row.razorpayOrderId ?? null,
    razorpayPaymentId: row.razorpayPaymentId ?? null,
    customerName: row.customerName,
    customerNote: row.customerNote,
    rejectReason: row.rejectReason,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    expiresAt: row.expiresAt,
  };
}

function mapSupabaseJob(row: Record<string, unknown>): PrintJobRecord {
  const total = Number(row.total_price_paise);
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    jobCode: String(row.job_code),
    status: row.status as JobStatus,
    originalFilename: String(row.original_filename),
    mimeType: row.mime_type as "application/pdf" | "image/jpeg" | "image/png",
    fileSizeBytes: Number(row.file_size_bytes),
    hasFile: Boolean(row.file_path),
    pageCount: Number(row.page_count),
    selectedPageCount: Number(row.selected_page_count),
    colorMode: row.color_mode as ColorMode,
    duplex: Boolean(row.duplex),
    pageRange: String(row.page_range),
    copies: Number(row.copies),
    totalPricePaise: total,
    amountPaise: Number(row.amount_paise ?? total),
    paymentMethod: (row.payment_method as PaymentMethod) ?? "counter",
    paymentStatus: (row.payment_status as PaymentStatus) ?? "pending",
    razorpayOrderId: (row.razorpay_order_id as string | null) ?? null,
    razorpayPaymentId: (row.razorpay_payment_id as string | null) ?? null,
    customerName: (row.customer_name as string | null) ?? null,
    customerNote: (row.customer_note as string | null) ?? null,
    rejectReason: (row.reject_reason as string | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    expiresAt: String(row.expires_at),
  };
}

// =============================================================================
// OWNER REGISTRATION & AUTH
// =============================================================================

export async function isShopSlugAvailable(
  slug: string,
  excludeShopId?: string
): Promise<boolean> {
  const normalized = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,64}$/.test(normalized)) return false;

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    return !db.shops.some((s) => s.slug === normalized && s.id !== excludeShopId);
  }

  const supabase = getSupabaseAdmin();
  let query = supabase.from("shops").select("id").eq("slug", normalized);
  if (excludeShopId) {
    query = query.neq("id", excludeShopId);
  }
  const { data } = await query.maybeSingle();
  return !data;
}

export async function registerOwnerAndShop(input: {
  ownerName: string;
  shopName: string;
  slug: string;
  phone: string;
  email: string;
  password: string;
  address: string;
}): Promise<
  | { ok: true; userId: string; email: string; shopId: string; slug: string }
  | { ok: false; reason: "slug_taken" | "email_taken" }
> {
  const email = input.email.trim().toLowerCase();
  const slug = input.slug.trim().toLowerCase();

  const slugFree = await isShopSlugAvailable(slug);
  if (!slugFree) {
    return { ok: false, reason: "slug_taken" };
  }

  const generatedAgent = generateAgentKey();

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    if (db.owners.some((o) => o.email === email)) {
      return { ok: false, reason: "email_taken" };
    }

    const now = new Date().toISOString();
    const shopId = crypto.randomUUID();
    const userId = crypto.randomUUID();

    db.shops.push({
      id: shopId,
      slug,
      name: input.shopName.trim(),
      ownerName: input.ownerName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      publicBaseUrl: "",
      bwPricePaise: 0,
      colorPricePaise: 0,
      duplexDiscountPaisePerSheet: 0,
      printerName: "",
      timezone: "Asia/Kolkata",
      onboardingCompleted: false,
      acceptOnlinePayment: false,
      acceptPayAtCounter: true,
      isActive: true,
      agentKeyHash: generatedAgent.hash,
      agentKeyPrefix: generatedAgent.prefix,
      agentKeyLastRotatedAt: now,
      agentLastSeenAt: null,
      agentDryRun: false,
      agentVersion: "",
    });

    db.owners.push({
      id: userId,
      email,
      passwordHash: hashPassword(input.password),
      shopId,
      createdAt: now,
    });

    writeLocalDb(db);
    return { ok: true, userId, email, shopId, slug };
  }

  const supabase = getSupabaseAdmin();
  const { data: userCreated, error: authErr } = await supabase.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { owner_name: input.ownerName.trim() },
  });

  if (authErr || !userCreated.user) {
    const msg = (authErr?.message ?? "").toLowerCase();
    if (msg.includes("already") || msg.includes("exists")) {
      return { ok: false, reason: "email_taken" };
    }
    throw authErr ?? new Error("Failed to create owner account");
  }

  const { data: shop, error: shopErr } = await supabase
    .from("shops")
    .insert({
      slug,
      name: input.shopName.trim(),
      owner_user_id: userCreated.user.id,
      owner_name: input.ownerName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      bw_price_paise: 0,
      color_price_paise: 0,
      duplex_discount_paise_per_sheet: 0,
      printer_name: "",
      timezone: "Asia/Kolkata",
      onboarding_completed: false,
      is_active: true,
    })
    .select("id, slug")
    .single();

  if (shopErr || !shop) {
    await supabase.auth.admin.deleteUser(userCreated.user.id);
    if (shopErr?.code === "23505") {
      return { ok: false, reason: "slug_taken" };
    }
    throw shopErr ?? new Error("Failed to create shop");
  }

  await supabase.from("shop_agents").upsert({
    shop_id: shop.id,
    agent_key_hash: generatedAgent.hash,
    agent_key_prefix: generatedAgent.prefix,
    agent_key_last_rotated_at: new Date().toISOString(),
  });

  return {
    ok: true,
    userId: userCreated.user.id,
    email,
    shopId: String(shop.id),
    slug: String(shop.slug),
  };
}

export async function authenticateLocalOwner(
  email: string,
  password: string
): Promise<{ userId: string; email: string; shopId: string } | null> {
  const normalized = email.trim().toLowerCase();
  const db = readLocalDb();
  const owner = db.owners.find((o) => o.email === normalized);
  if (!owner) return null;
  if (!verifyPassword(password, owner.passwordHash)) return null;
  return { userId: owner.id, email: owner.email, shopId: owner.shopId };
}

// =============================================================================
// SHOPS
// =============================================================================

export async function findPublicShopBySlug(
  slug: string
): Promise<PublicShopConfig | null> {
  if (isSupabaseMissingInProd()) {
    return null;
  }
  const normalized = slug.trim().toLowerCase();

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.slug === normalized && s.isActive);
    if (!shop) return null;
    return {
      id: shop.id,
      slug: shop.slug,
      name: shop.name,
      bwPricePaise: shop.bwPricePaise,
      colorPricePaise: shop.colorPricePaise,
      duplexDiscountPaisePerSheet: shop.duplexDiscountPaisePerSheet,
      agentOnline: isAgentOnline(shop.agentLastSeenAt),
      acceptOnlinePayment: Boolean(shop.acceptOnlinePayment ?? false),
      acceptPayAtCounter: Boolean(shop.acceptPayAtCounter ?? true),
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: shop, error } = await supabase
    .from("shops")
    .select(
      "id, slug, name, bw_price_paise, color_price_paise, duplex_discount_paise_per_sheet, accept_online_payment, accept_pay_at_counter, is_active"
    )
    .eq("slug", normalized)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !shop) return null;

  const { data: agent } = await supabase
    .from("shop_agents")
    .select("last_seen_at")
    .eq("shop_id", shop.id)
    .maybeSingle();

  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    bwPricePaise: shop.bw_price_paise,
    colorPricePaise: shop.color_price_paise,
    duplexDiscountPaisePerSheet: shop.duplex_discount_paise_per_sheet,
    agentOnline: isAgentOnline(agent?.last_seen_at ?? null),
    acceptOnlinePayment: Boolean(shop.accept_online_payment ?? false),
    acceptPayAtCounter: Boolean(shop.accept_pay_at_counter ?? true),
  };
}

export async function getOwnerShopById(shopId: string): Promise<OwnerShopConfig | null> {
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) return null;
    return {
      id: shop.id,
      slug: shop.slug,
      name: shop.name,
      ownerName: shop.ownerName ?? "",
      phone: shop.phone ?? "",
      address: shop.address ?? "",
      publicBaseUrl: shop.publicBaseUrl ?? "",
      bwPricePaise: shop.bwPricePaise,
      colorPricePaise: shop.colorPricePaise,
      duplexDiscountPaisePerSheet: shop.duplexDiscountPaisePerSheet,
      printerName: shop.printerName,
      timezone: shop.timezone,
      onboardingCompleted: Boolean(shop.onboardingCompleted),
      acceptOnlinePayment: Boolean(shop.acceptOnlinePayment ?? false),
      acceptPayAtCounter: Boolean(shop.acceptPayAtCounter ?? true),
      agentOnline: isAgentOnline(shop.agentLastSeenAt),
      agentLastSeenAt: shop.agentLastSeenAt,
      agentKeyPrefix: shop.agentKeyPrefix,
      agentKeyLastRotatedAt: shop.agentKeyLastRotatedAt,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: shop, error } = await supabase
    .from("shops")
    .select("*")
    .eq("id", shopId)
    .maybeSingle();
  if (error || !shop) return null;

  const { data: agent } = await supabase
    .from("shop_agents")
    .select("last_seen_at, agent_key_prefix, agent_key_last_rotated_at")
    .eq("shop_id", shopId)
    .maybeSingle();

  return {
    id: String(shop.id),
    slug: String(shop.slug),
    name: String(shop.name),
    ownerName: String(shop.owner_name ?? ""),
    phone: String(shop.phone ?? ""),
    address: String(shop.address ?? ""),
    publicBaseUrl: String(shop.public_base_url ?? ""),
    bwPricePaise: Number(shop.bw_price_paise),
    colorPricePaise: Number(shop.color_price_paise),
    duplexDiscountPaisePerSheet: Number(shop.duplex_discount_paise_per_sheet),
    printerName: String(shop.printer_name ?? ""),
    timezone: String(shop.timezone ?? "Asia/Kolkata"),
    onboardingCompleted: Boolean(shop.onboarding_completed ?? false),
    acceptOnlinePayment: Boolean(shop.accept_online_payment ?? false),
    acceptPayAtCounter: Boolean(shop.accept_pay_at_counter ?? true),
    agentOnline: isAgentOnline(agent?.last_seen_at ?? null),
    agentLastSeenAt: agent?.last_seen_at ?? null,
    agentKeyPrefix: agent?.agent_key_prefix ?? null,
    agentKeyLastRotatedAt: agent?.agent_key_last_rotated_at ?? null,
  };
}

export async function updateOwnerShopSettings(
  shopId: string,
  updates: {
    name: string;
    slug?: string;
    ownerName?: string;
    phone?: string;
    address?: string;
    publicBaseUrl?: string;
    bwPricePaise: number;
    colorPricePaise: number;
    duplexDiscountPaisePerSheet: number;
    printerName: string;
    onboardingCompleted?: boolean;
    acceptOnlinePayment?: boolean;
    acceptPayAtCounter?: boolean;
  }
): Promise<OwnerShopConfig | null> {
  if (updates.slug) {
    const free = await isShopSlugAvailable(updates.slug, shopId);
    if (!free) {
      throw new Error("SLUG_TAKEN");
    }
  }

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) return null;
    shop.name = updates.name;
    if (updates.slug) shop.slug = updates.slug;
    if (updates.ownerName !== undefined) shop.ownerName = updates.ownerName;
    if (updates.phone !== undefined) shop.phone = updates.phone;
    if (updates.address !== undefined) shop.address = updates.address;
    if (updates.publicBaseUrl !== undefined) {
      shop.publicBaseUrl = updates.publicBaseUrl.trim().replace(/\/+$/, "");
    }
    shop.bwPricePaise = updates.bwPricePaise;
    shop.colorPricePaise = updates.colorPricePaise;
    shop.duplexDiscountPaisePerSheet = updates.duplexDiscountPaisePerSheet;
    shop.printerName = updates.printerName;
    if (updates.onboardingCompleted !== undefined) {
      shop.onboardingCompleted = updates.onboardingCompleted;
    }
    if (updates.acceptOnlinePayment !== undefined) {
      shop.acceptOnlinePayment = updates.acceptOnlinePayment;
    }
    if (updates.acceptPayAtCounter !== undefined) {
      shop.acceptPayAtCounter = updates.acceptPayAtCounter;
    }
    writeLocalDb(db);
    return getOwnerShopById(shopId);
  }

  const supabase = getSupabaseAdmin();
  const patch: Record<string, unknown> = {
    name: updates.name,
    bw_price_paise: updates.bwPricePaise,
    color_price_paise: updates.colorPricePaise,
    duplex_discount_paise_per_sheet: updates.duplexDiscountPaisePerSheet,
    printer_name: updates.printerName,
  };
  if (updates.slug) patch.slug = updates.slug;
  if (updates.ownerName !== undefined) patch.owner_name = updates.ownerName;
  if (updates.phone !== undefined) patch.phone = updates.phone;
  if (updates.address !== undefined) patch.address = updates.address;
  if (updates.publicBaseUrl !== undefined) {
    patch.public_base_url = updates.publicBaseUrl.trim().replace(/\/+$/, "");
  }
  if (updates.onboardingCompleted !== undefined) {
    patch.onboarding_completed = updates.onboardingCompleted;
  }
  if (updates.acceptOnlinePayment !== undefined) {
    patch.accept_online_payment = updates.acceptOnlinePayment;
  }
  if (updates.acceptPayAtCounter !== undefined) {
    patch.accept_pay_at_counter = updates.acceptPayAtCounter;
  }

  const { error } = await supabase.from("shops").update(patch).eq("id", shopId);
  if (error) throw error;
  return getOwnerShopById(shopId);
}

export async function rotateShopAgentKey(
  shopId: string
): Promise<{ plainKey: string; prefix: string }> {
  const generated = generateAgentKey();

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) throw new Error("Shop not found");
    shop.agentKeyHash = generated.hash;
    shop.agentKeyPrefix = generated.prefix;
    shop.agentKeyLastRotatedAt = new Date().toISOString();
    writeLocalDb(db);
    return { plainKey: generated.plainKey, prefix: generated.prefix };
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("shop_agents").upsert({
    shop_id: shopId,
    agent_key_hash: generated.hash,
    agent_key_prefix: generated.prefix,
    agent_key_last_rotated_at: new Date().toISOString(),
  });
  if (error) throw error;
  return { plainKey: generated.plainKey, prefix: generated.prefix };
}

// =============================================================================
// STORAGE
// =============================================================================

export async function createSignedUpload(
  filePath: string,
  contentType: string,
  originUrl: string
): Promise<{ uploadUrl: string; method: "PUT" }> {
  if (!isSupabaseConfigured()) {
    const params = createSignedLocalUrlParams("upload", filePath, SIGNED_URL_TTL_SECONDS);
    return {
      uploadUrl: `${originUrl}/api/local-storage/${filePath}?${params}`,
      method: "PUT",
    };
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET_NAME)
    .createSignedUploadUrl(filePath);
  if (error || !data) {
    throw error ?? new Error("Could not create signed upload URL");
  }
  void contentType;
  return { uploadUrl: data.signedUrl, method: "PUT" };
}

export async function createSignedDownload(
  filePath: string,
  originUrl: string
): Promise<string> {
  if (!isSupabaseConfigured()) {
    const params = createSignedLocalUrlParams("download", filePath, SIGNED_URL_TTL_SECONDS);
    return `${originUrl}/api/local-storage/${filePath}?${params}`;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET_NAME)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);
  if (error || !data) {
    throw error ?? new Error("Could not create signed download URL");
  }
  return data.signedUrl;
}

export async function readStoredFileBytes(filePath: string): Promise<Uint8Array | null> {
  if (!isSupabaseConfigured()) {
    const full = resolveLocalStorageFile(filePath);
    if (!fs.existsSync(full)) return null;
    return new Uint8Array(fs.readFileSync(full));
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET_NAME)
    .download(filePath);
  if (error || !data) return null;
  const buf = await data.arrayBuffer();
  return new Uint8Array(buf);
}

export async function deleteStoredFile(filePath: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    const full = resolveLocalStorageFile(filePath);
    if (fs.existsSync(full)) {
      fs.unlinkSync(full);
    }
    return;
  }

  const supabase = getSupabaseAdmin();
  await supabase.storage.from(STORAGE_BUCKET_NAME).remove([filePath]);
}

// =============================================================================
// JOBS
// =============================================================================

export interface CreateJobInput {
  shopId: string;
  filePath: string;
  originalFilename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  fileSizeBytes: number;
  pageCount: number;
  selectedPageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
  ratePerPagePaise: number;
  subtotalPaise: number;
  duplexDiscountPaise: number;
  totalPricePaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayOrderId: string | null;
  idempotencyKey?: string | null;
  customerName: string | null;
  customerNote: string | null;
  jobTokenHash: string;
}

export async function findJobByIdempotencyKey(
  shopId: string,
  idempotencyKey: string
): Promise<{
  id: string;
  jobCode: string;
  status: JobStatus;
  totalPricePaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayOrderId: string | null;
  expiresAt: string;
} | null> {
  if (!idempotencyKey) return null;
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find(
      (j) => j.shopId === shopId && j.idempotencyKey === idempotencyKey
    );
    if (!job) return null;
    return {
      id: job.id,
      jobCode: job.jobCode,
      status: job.status,
      totalPricePaise: job.totalPricePaise,
      paymentMethod: job.paymentMethod ?? "counter",
      paymentStatus: job.paymentStatus ?? "pending",
      razorpayOrderId: job.razorpayOrderId ?? null,
      expiresAt: job.expiresAt,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select(
      "id, job_code, status, total_price_paise, payment_method, payment_status, razorpay_order_id, expires_at"
    )
    .eq("shop_id", shopId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id),
    jobCode: String(data.job_code),
    status: data.status as JobStatus,
    totalPricePaise: Number(data.total_price_paise),
    paymentMethod: (data.payment_method as PaymentMethod) ?? "counter",
    paymentStatus: (data.payment_status as PaymentStatus) ?? "pending",
    razorpayOrderId: (data.razorpay_order_id as string | null) ?? null,
    expiresAt: String(data.expires_at),
  };
}

export async function createPrintJob(
  input: CreateJobInput
): Promise<{ id: string; jobCode: string; status: JobStatus; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === input.shopId);
    const jobDate = getTodayKey(shop?.timezone ?? "Asia/Kolkata");
    const counterKey = `${input.shopId}:${jobDate}`;
    const nextNum = (db.counters[counterKey] ?? 0) + 1;
    db.counters[counterKey] = nextNum;
    const jobCode = formatJobCodeFromNum(nextNum);
    const now = new Date().toISOString();
    const row: LocalJobRow = {
      id: crypto.randomUUID(),
      shopId: input.shopId,
      jobCode,
      jobDate,
      jobTokenHash: input.jobTokenHash,
      status: INITIAL_JOB_STATUS,
      filePath: input.filePath,
      originalFilename: input.originalFilename,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      pageCount: input.pageCount,
      selectedPageCount: input.selectedPageCount,
      colorMode: input.colorMode,
      duplex: input.duplex,
      pageRange: input.pageRange,
      copies: input.copies,
      ratePerPagePaise: input.ratePerPagePaise,
      subtotalPaise: input.subtotalPaise,
      duplexDiscountPaise: input.duplexDiscountPaise,
      totalPricePaise: input.totalPricePaise,
      amountPaise: input.totalPricePaise,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: null,
      idempotencyKey: input.idempotencyKey ?? null,
      customerName: input.customerName,
      customerNote: input.customerNote,
      rejectReason: null,
      errorMessage: null,
      printedAt: null,
      fileDeletedAt: null,
      createdAt: now,
      updatedAt: now,
      expiresAt,
    };
    db.jobs.unshift(row);
    writeLocalDb(db);
    return { id: row.id, jobCode: row.jobCode, status: row.status, expiresAt: row.expiresAt };
  }

  const supabase = getSupabaseAdmin();
  const { data: codeData, error: codeError } = await supabase.rpc("next_job_code", {
    p_shop_id: input.shopId,
    p_tz: "Asia/Kolkata",
  });
  if (codeError || !codeData?.[0]) {
    throw codeError ?? new Error("Failed to generate job code");
  }
  const { job_code: jobCode, job_date: jobDate } = codeData[0] as {
    job_code: string;
    job_date: string;
  };

  const { data: inserted, error } = await supabase
    .from("print_jobs")
    .insert({
      shop_id: input.shopId,
      job_code: jobCode,
      job_date: jobDate,
      job_token_hash: input.jobTokenHash,
      status: INITIAL_JOB_STATUS,
      file_path: input.filePath,
      original_filename: input.originalFilename,
      mime_type: input.mimeType,
      file_size_bytes: input.fileSizeBytes,
      page_count: input.pageCount,
      selected_page_count: input.selectedPageCount,
      color_mode: input.colorMode,
      duplex: input.duplex,
      page_range: input.pageRange,
      copies: input.copies,
      rate_per_page_paise: input.ratePerPagePaise,
      subtotal_paise: input.subtotalPaise,
      duplex_discount_paise: input.duplexDiscountPaise,
      total_price_paise: input.totalPricePaise,
      amount_paise: input.totalPricePaise,
      payment_method: input.paymentMethod,
      payment_status: input.paymentStatus,
      razorpay_order_id: input.razorpayOrderId,
      idempotency_key: input.idempotencyKey ?? null,
      customer_name: input.customerName,
      customer_note: input.customerNote,
      expires_at: expiresAt,
    })
    .select("id, job_code, status, expires_at")
    .single();

  if (error || !inserted) {
    throw error ?? new Error("Failed to insert print job");
  }
  return {
    id: inserted.id,
    jobCode: inserted.job_code,
    status: inserted.status as JobStatus,
    expiresAt: inserted.expires_at,
  };
}

export async function getCustomerJobByIdAndToken(
  jobId: string,
  plainToken: string
): Promise<CustomerJobView | null> {
  const tokenHash = sha256Hex(plainToken);

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job || !safeEqualHex(job.jobTokenHash, tokenHash)) return null;
    const shop = db.shops.find((s) => s.id === job.shopId);
    return {
      jobCode: job.jobCode,
      shopName: shop?.name ?? "PrintDrop",
      shopSlug: shop?.slug ?? "",
      status: job.status,
      originalFilename: job.originalFilename,
      pageCount: job.pageCount,
      selectedPageCount: job.selectedPageCount,
      colorMode: job.colorMode,
      duplex: job.duplex,
      pageRange: job.pageRange,
      copies: job.copies,
      totalPricePaise: job.totalPricePaise,
      paymentMethod: job.paymentMethod ?? "counter",
      paymentStatus: job.paymentStatus ?? "pending",
      rejectReason: job.rejectReason,
      errorMessage: job.errorMessage,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .select(
      "job_code, status, original_filename, page_count, selected_page_count, color_mode, duplex, page_range, copies, total_price_paise, payment_method, payment_status, reject_reason, error_message, created_at, updated_at, job_token_hash, shops(name, slug)"
    )
    .eq("id", jobId)
    .maybeSingle();

  if (error || !data) return null;
  if (!safeEqualHex(String(data.job_token_hash), tokenHash)) return null;
  const shop = Array.isArray(data.shops) ? data.shops[0] : data.shops;
  return {
    jobCode: String(data.job_code),
    shopName: String((shop as { name?: string } | null)?.name ?? "PrintDrop"),
    shopSlug: String((shop as { slug?: string } | null)?.slug ?? ""),
    status: data.status as JobStatus,
    originalFilename: String(data.original_filename),
    pageCount: Number(data.page_count),
    selectedPageCount: Number(data.selected_page_count),
    colorMode: data.color_mode as ColorMode,
    duplex: Boolean(data.duplex),
    pageRange: String(data.page_range),
    copies: Number(data.copies),
    totalPricePaise: Number(data.total_price_paise),
    paymentMethod: (data.payment_method as PaymentMethod) ?? "counter",
    paymentStatus: (data.payment_status as PaymentStatus) ?? "pending",
    rejectReason: (data.reject_reason as string | null) ?? null,
    errorMessage: (data.error_message as string | null) ?? null,
    createdAt: String(data.created_at),
    updatedAt: String(data.updated_at),
  };
}

export async function listOwnerJobs(shopId: string): Promise<PrintJobRecord[]> {
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    return db.jobs
      .filter(
        (j) =>
          j.shopId === shopId &&
          isJobAllowedInQueue(j.paymentMethod, j.paymentStatus)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(mapLocalJob);
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .select("*")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? [])
    .map((row) => mapSupabaseJob(row as Record<string, unknown>))
    .filter((j) => isJobAllowedInQueue(j.paymentMethod, j.paymentStatus));
}

export async function getJobFilePathForShop(
  jobId: string,
  shopId: string
): Promise<string | null> {
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId && j.shopId === shopId);
    return job?.filePath ?? null;
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("file_path")
    .eq("id", jobId)
    .eq("shop_id", shopId)
    .maybeSingle();
  return (data?.file_path as string | null) ?? null;
}

export async function transitionJobStatus(params: {
  jobId: string;
  shopId: string;
  toStatus: JobStatus;
  actor: JobActor;
  rejectReason?: string;
  errorMessage?: string;
}): Promise<PrintJobRecord> {
  const now = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === params.jobId && j.shopId === params.shopId);
    if (!job) throw new Error("JOB_NOT_FOUND");
    if (
      (params.toStatus === "approved" ||
        params.toStatus === "printing" ||
        params.toStatus === "done") &&
      job.paymentMethod === "online" &&
      job.paymentStatus !== "paid"
    ) {
      throw new Error("PAYMENT_REQUIRED");
    }
    assertTransition(job.status, params.toStatus, params.actor);

    const filePathToDelete = shouldDeleteFileOnStatus(params.toStatus) ? job.filePath : null;

    job.status = params.toStatus;
    job.updatedAt = now;
    if (params.toStatus === "rejected" && params.rejectReason) {
      job.rejectReason = params.rejectReason;
    }
    if (params.toStatus === "failed") {
      job.errorMessage = params.errorMessage ?? "Printer error";
    }
    if (params.toStatus === "approved") {
      job.errorMessage = null;
    }
    if (params.toStatus === "done" && !job.printedAt) {
      job.printedAt = now;
    }
    if (shouldDeleteFileOnStatus(params.toStatus) && job.filePath) {
      job.filePath = null;
      job.fileDeletedAt = now;
    }

    writeLocalDb(db);
    if (filePathToDelete) {
      await deleteStoredFile(filePathToDelete);
    }
    return mapLocalJob(job);
  }

  const supabase = getSupabaseAdmin();
  const { data: current, error: fetchErr } = await supabase
    .from("print_jobs")
    .select("status, file_path, printed_at, payment_method, payment_status")
    .eq("id", params.jobId)
    .eq("shop_id", params.shopId)
    .maybeSingle();

  if (fetchErr || !current) throw new Error("JOB_NOT_FOUND");
  if (
    (params.toStatus === "approved" ||
      params.toStatus === "printing" ||
      params.toStatus === "done") &&
    current.payment_method === "online" &&
    current.payment_status !== "paid"
  ) {
    throw new Error("PAYMENT_REQUIRED");
  }
  assertTransition(current.status as JobStatus, params.toStatus, params.actor);

  const patch: Record<string, unknown> = { status: params.toStatus };
  if (params.toStatus === "rejected" && params.rejectReason) {
    patch.reject_reason = params.rejectReason;
  }
  if (params.toStatus === "failed") {
    patch.error_message = params.errorMessage ?? "Printer error";
  }
  if (params.toStatus === "approved") {
    patch.error_message = null;
  }
  if (params.toStatus === "done" && !current.printed_at) {
    patch.printed_at = now;
  }

  const filePathToDelete = shouldDeleteFileOnStatus(params.toStatus)
    ? (current.file_path as string | null)
    : null;
  if (shouldDeleteFileOnStatus(params.toStatus) && current.file_path) {
    patch.file_path = null;
    patch.file_deleted_at = now;
  }

  const { data: updated, error: updateErr } = await supabase
    .from("print_jobs")
    .update(patch)
    .eq("id", params.jobId)
    .eq("shop_id", params.shopId)
    .select("*")
    .single();
  if (updateErr || !updated) throw updateErr ?? new Error("Failed to update job");

  if (filePathToDelete) {
    await deleteStoredFile(filePathToDelete);
  }
  return mapSupabaseJob(updated as Record<string, unknown>);
}

export async function getTodaySummary(shopId: string): Promise<TodaySummary> {
  const todayKey = getTodayKey("Asia/Kolkata");
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const todayJobs = db.jobs.filter(
      (j) =>
        j.shopId === shopId &&
        j.jobDate === todayKey &&
        isJobAllowedInQueue(j.paymentMethod, j.paymentStatus)
    );
    const doneJobs = todayJobs.filter((j) => j.status === "done");
    const pendingJobs = todayJobs.filter(
      (j) => j.status === "new" || j.status === "approved" || j.status === "printing"
    );
    const totalAmountPaise = todayJobs
      .filter((j) =>
        (j.paymentMethod ?? "counter") === "online"
          ? j.paymentStatus === "paid"
          : j.status === "done"
      )
      .reduce((sum, j) => sum + (j.amountPaise ?? j.totalPricePaise), 0);
    return {
      dateLabel: todayKey,
      totalJobs: todayJobs.length,
      doneJobs: doneJobs.length,
      pendingJobs: pendingJobs.length,
      pagesPrinted: doneJobs.reduce(
        (sum, j) => sum + j.selectedPageCount * j.copies,
        0
      ),
      totalAmountPaise,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select(
      "status, selected_page_count, copies, total_price_paise, amount_paise, payment_method, payment_status"
    )
    .eq("shop_id", shopId)
    .eq("job_date", todayKey);

  const rows = (data ?? []).filter((r) =>
    isJobAllowedInQueue(
      r.payment_method as PaymentMethod,
      r.payment_status as PaymentStatus
    )
  );
  const doneRows = rows.filter((r) => r.status === "done");
  const pendingRows = rows.filter(
    (r) => r.status === "new" || r.status === "approved" || r.status === "printing"
  );
  const totalAmountPaise = rows
    .filter((r) =>
      ((r.payment_method as PaymentMethod) ?? "counter") === "online"
        ? r.payment_status === "paid"
        : r.status === "done"
    )
    .reduce((sum, r) => sum + Number(r.amount_paise ?? r.total_price_paise), 0);
  return {
    dateLabel: todayKey,
    totalJobs: rows.length,
    doneJobs: doneRows.length,
    pendingJobs: pendingRows.length,
    pagesPrinted: doneRows.reduce(
      (sum, r) => sum + Number(r.selected_page_count) * Number(r.copies),
      0
    ),
    totalAmountPaise,
  };
}

// =============================================================================
// AGENT AUTH, HEARTBEAT & JOB FETCH
// =============================================================================

export async function authenticateAgentKey(
  plainKey: string
): Promise<{ shopId: string; printerName: string } | null> {
  if (!plainKey || plainKey.length < 8) return null;
  const keyHash = sha256Hex(plainKey);

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => safeEqualHex(s.agentKeyHash, keyHash) && s.isActive);
    if (!shop) return null;
    return { shopId: shop.id, printerName: shop.printerName };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("shop_agents")
    .select("shop_id, shops(printer_name, is_active)")
    .eq("agent_key_hash", keyHash)
    .maybeSingle();

  if (!data) return null;
  const shop = Array.isArray(data.shops) ? data.shops[0] : data.shops;
  if (!(shop as { is_active?: boolean } | null)?.is_active) return null;
  return {
    shopId: String(data.shop_id),
    printerName: String((shop as { printer_name?: string } | null)?.printer_name ?? ""),
  };
}

export async function recordAgentHeartbeat(
  shopId: string,
  meta: { printerName: string; agentVersion: string; dryRun: boolean }
): Promise<void> {
  const now = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === shopId);
    if (!shop) return;
    shop.agentLastSeenAt = now;
    shop.agentVersion = meta.agentVersion;
    shop.agentDryRun = meta.dryRun;
    writeLocalDb(db);
    return;
  }

  const supabase = getSupabaseAdmin();
  await supabase
    .from("shop_agents")
    .update({
      last_seen_at: now,
      printer_name: meta.printerName,
      agent_version: meta.agentVersion,
      dry_run: meta.dryRun,
    })
    .eq("shop_id", shopId);
}

export async function listApprovedJobsForAgent(
  shopId: string
): Promise<AgentJobPayload[]> {
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const shop = db.shops.find((s) => s.id === shopId);
    return db.jobs
      .filter(
        (j) =>
          j.shopId === shopId &&
          j.status === "approved" &&
          Boolean(j.filePath) &&
          ((j.paymentMethod ?? "counter") === "counter" || j.paymentStatus === "paid")
      )
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .map((j) => ({
        id: j.id,
        jobCode: j.jobCode,
        mimeType: j.mimeType,
        originalFilename: j.originalFilename,
        pageCount: j.pageCount,
        colorMode: j.colorMode,
        duplex: j.duplex,
        pageRange: j.pageRange,
        copies: j.copies,
        printerName: shop?.printerName ?? "",
      }));
  }

  const supabase = getSupabaseAdmin();
  const { data: shop } = await supabase
    .from("shops")
    .select("printer_name")
    .eq("id", shopId)
    .maybeSingle();

  const { data, error } = await supabase
    .from("print_jobs")
    .select(
      "id, job_code, mime_type, original_filename, page_count, color_mode, duplex, page_range, copies, payment_method, payment_status"
    )
    .eq("shop_id", shopId)
    .eq("status", "approved")
    .not("file_path", "is", null)
    .order("updated_at", { ascending: true })
    .limit(20);
  if (error) throw error;

  return (data ?? [])
    .filter(
      (j) =>
        ((j.payment_method as PaymentMethod) ?? "counter") === "counter" ||
        j.payment_status === "paid"
    )
    .map((j) => ({
    id: String(j.id),
    jobCode: String(j.job_code),
    mimeType: j.mime_type as "application/pdf" | "image/jpeg" | "image/png",
    originalFilename: String(j.original_filename),
    pageCount: Number(j.page_count),
    colorMode: j.color_mode as ColorMode,
    duplex: Boolean(j.duplex),
    pageRange: String(j.page_range),
    copies: Number(j.copies),
    printerName: String(shop?.printer_name ?? ""),
  }));
}

export async function verifyJobTokenAndGetOrder(
  jobId: string,
  plainToken: string
): Promise<{
  id: string;
  razorpayOrderId: string | null;
  paymentStatus: PaymentStatus;
} | null> {
  const tokenHash = sha256Hex(plainToken);
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId);
    if (!job || !safeEqualHex(job.jobTokenHash, tokenHash)) return null;
    return {
      id: job.id,
      razorpayOrderId: job.razorpayOrderId ?? null,
      paymentStatus: job.paymentStatus ?? "pending",
    };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("id, job_token_hash, razorpay_order_id, payment_status")
    .eq("id", jobId)
    .maybeSingle();
  if (!data || !safeEqualHex(String(data.job_token_hash), tokenHash)) return null;
  return {
    id: String(data.id),
    razorpayOrderId: (data.razorpay_order_id as string | null) ?? null,
    paymentStatus: (data.payment_status as PaymentStatus) ?? "pending",
  };
}

export async function markJobPaidByOrderId(
  razorpayOrderId: string,
  razorpayPaymentId: string
): Promise<boolean> {
  const now = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.razorpayOrderId === razorpayOrderId);
    if (!job) return false;
    job.paymentStatus = "paid";
    job.razorpayPaymentId = razorpayPaymentId;
    job.updatedAt = now;
    writeLocalDb(db);
    return true;
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .update({ payment_status: "paid", razorpay_payment_id: razorpayPaymentId })
    .eq("razorpay_order_id", razorpayOrderId)
    .select("id");
  return Boolean(data && data.length > 0);
}

export async function markJobPaymentFailedByOrderId(
  razorpayOrderId: string
): Promise<void> {
  const now = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find(
      (j) => j.razorpayOrderId === razorpayOrderId && j.paymentStatus !== "paid"
    );
    if (!job) return;
    job.paymentStatus = "failed";
    job.updatedAt = now;
    writeLocalDb(db);
    return;
  }

  const supabase = getSupabaseAdmin();
  await supabase
    .from("print_jobs")
    .update({ payment_status: "failed" })
    .eq("razorpay_order_id", razorpayOrderId)
    .neq("payment_status", "paid");
}

export async function getJobForRefund(
  jobId: string,
  shopId: string
): Promise<{
  id: string;
  status: JobStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayPaymentId: string | null;
  amountPaise: number;
} | null> {
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId && j.shopId === shopId);
    if (!job) return null;
    return {
      id: job.id,
      status: job.status,
      paymentMethod: job.paymentMethod ?? "counter",
      paymentStatus: job.paymentStatus ?? "pending",
      razorpayPaymentId: job.razorpayPaymentId ?? null,
      amountPaise: job.amountPaise ?? job.totalPricePaise,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("id, status, payment_method, payment_status, razorpay_payment_id, amount_paise, total_price_paise")
    .eq("id", jobId)
    .eq("shop_id", shopId)
    .maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id),
    status: data.status as JobStatus,
    paymentMethod: (data.payment_method as PaymentMethod) ?? "counter",
    paymentStatus: (data.payment_status as PaymentStatus) ?? "pending",
    razorpayPaymentId: (data.razorpay_payment_id as string | null) ?? null,
    amountPaise: Number(data.amount_paise ?? data.total_price_paise),
  };
}

export async function markJobRefunded(jobId: string, shopId: string): Promise<void> {
  const now = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const job = db.jobs.find((j) => j.id === jobId && j.shopId === shopId);
    if (!job) return;
    job.paymentStatus = "refunded";
    job.updatedAt = now;
    writeLocalDb(db);
    return;
  }

  const supabase = getSupabaseAdmin();
  await supabase
    .from("print_jobs")
    .update({ payment_status: "refunded" })
    .eq("id", jobId)
    .eq("shop_id", shopId);
}

export async function cleanupExpiredFiles(): Promise<{
  deletedCount: number;
  deletedUnpaidJobs: number;
}> {
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const unpaidCutoff = new Date(nowMs - 30 * 60 * 1000).toISOString();
  let deletedCount = 0;
  let deletedUnpaidJobs = 0;

  if (!isSupabaseConfigured()) {
    const db = readLocalDb();
    const toDeleteFiles: string[] = [];
    const remainingJobs: LocalJobRow[] = [];

    for (const job of db.jobs) {
      const isUnpaidExpired =
        job.paymentMethod === "online" &&
        job.paymentStatus !== "paid" &&
        job.paymentStatus !== "refunded" &&
        job.createdAt < unpaidCutoff;

      if (isUnpaidExpired) {
        if (job.filePath) {
          toDeleteFiles.push(job.filePath);
          deletedCount += 1;
        }
        deletedUnpaidJobs += 1;
        continue;
      }

      if (job.filePath && job.expiresAt < now) {
        toDeleteFiles.push(job.filePath);
        job.filePath = null;
        job.fileDeletedAt = now;
        deletedCount += 1;
      }
      remainingJobs.push(job);
    }

    if (deletedCount > 0 || deletedUnpaidJobs > 0) {
      db.jobs = remainingJobs;
      writeLocalDb(db);
      for (const fp of toDeleteFiles) {
        await deleteStoredFile(fp);
      }
    }
    return { deletedCount, deletedUnpaidJobs };
  }

  const supabase = getSupabaseAdmin();

  const { data: unpaidRows } = await supabase
    .from("print_jobs")
    .select("id, file_path")
    .eq("payment_method", "online")
    .neq("payment_status", "paid")
    .neq("payment_status", "refunded")
    .lt("created_at", unpaidCutoff)
    .limit(200);

  for (const row of unpaidRows ?? []) {
    if (row.file_path) {
      await deleteStoredFile(String(row.file_path));
      deletedCount += 1;
    }
    await supabase.from("print_jobs").delete().eq("id", row.id);
    deletedUnpaidJobs += 1;
  }

  const { data } = await supabase.rpc("list_expired_job_files", { p_limit: 200 });
  const rows = (data ?? []) as Array<{ id: string; file_path: string }>;
  for (const row of rows) {
    await deleteStoredFile(row.file_path);
    await supabase
      .from("print_jobs")
      .update({ file_path: null, file_deleted_at: now })
      .eq("id", row.id);
    deletedCount += 1;
  }
  return { deletedCount, deletedUnpaidJobs };
}
