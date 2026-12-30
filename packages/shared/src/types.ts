import type { ColorMode, PricingConfig } from "./pricing";
import type { JobStatus } from "./status";
import type { AllowedMimeType } from "./validation";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type PaymentMethod = "counter" | "online";

export interface PublicShopConfig extends PricingConfig {
  id: string;
  slug: string;
  name: string;
  agentOnline: boolean;
  acceptOnlinePayment: boolean;
  acceptPayAtCounter: boolean;
}

export interface OwnerShopConfig extends PublicShopConfig {
  ownerName: string;
  phone: string;
  address: string;
  publicBaseUrl: string;
  printerName: string;
  timezone: string;
  onboardingCompleted: boolean;
  acceptOnlinePayment: boolean;
  acceptPayAtCounter: boolean;
  agentLastSeenAt: string | null;
  agentKeyPrefix: string | null;
  agentKeyLastRotatedAt: string | null;
}

export interface PrintJobSettings {
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
}

export interface PrintJobRecord {
  id: string;
  shopId: string;
  jobCode: string;
  status: JobStatus;
  originalFilename: string;
  mimeType: AllowedMimeType;
  fileSizeBytes: number;
  hasFile: boolean;
  pageCount: number;
  selectedPageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
  totalPricePaise: number;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  customerName: string | null;
  customerNote: string | null;
  rejectReason: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface CustomerJobView {
  jobCode: string;
  shopName: string;
  shopSlug: string;
  status: JobStatus;
  originalFilename: string;
  pageCount: number;
  selectedPageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
  totalPricePaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  rejectReason: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentJobPayload {
  id: string;
  jobCode: string;
  mimeType: AllowedMimeType;
  originalFilename: string;
  pageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  pageRange: string;
  copies: number;
  printerName: string;
}

export interface TodaySummary {
  dateLabel: string;
  totalJobs: number;
  doneJobs: number;
  pendingJobs: number;
  pagesPrinted: number;
  totalAmountPaise: number;
}

export interface ApiErrorBody {
  errorKey: string;
  errorParams?: Record<string, string | number>;
  message: string;
}
