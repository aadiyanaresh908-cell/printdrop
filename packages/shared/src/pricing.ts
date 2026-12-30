/**
 * Single source of truth for price calculation.
 * All monetary amounts are represented in integer paise (₹1 = 100 paise)
 * so client and server ALWAYS agree with zero floating-point drift.
 */

export type ColorMode = "bw" | "color";

export interface PricingConfig {
  /** Price per single printed page in integer paise (B&W). */
  bwPricePaise: number;
  /** Price per single printed page in integer paise (Color). */
  colorPricePaise: number;
  /** Flat discount per double-sided sheet (2 pages on 1 sheet) in integer paise. */
  duplexDiscountPaisePerSheet: number;
}

export interface PriceInput {
  /** Number of selected pages (from parsePageRange(...).pages.length). */
  selectedPageCount: number;
  colorMode: ColorMode;
  duplex: boolean;
  copies: number;
}

export interface PriceBreakdown {
  selectedPageCount: number;
  copies: number;
  colorMode: ColorMode;
  duplex: boolean;
  ratePerPagePaise: number;
  totalPrintedPages: number;
  sheetsPerCopy: number;
  totalSheets: number;
  doubleSidedSheetsTotal: number;
  subtotalPaise: number;
  duplexDiscountPaisePerSheet: number;
  duplexDiscountPaise: number;
  totalPaise: number;
}

export function calculatePrice(config: PricingConfig, input: PriceInput): PriceBreakdown {
  if (!Number.isInteger(input.selectedPageCount) || input.selectedPageCount < 1) {
    throw new RangeError("selectedPageCount must be a positive integer.");
  }
  if (!Number.isInteger(input.copies) || input.copies < 1) {
    throw new RangeError("copies must be a positive integer.");
  }

  const ratePerPagePaise =
    input.colorMode === "color" ? config.colorPricePaise : config.bwPricePaise;

  const totalPrintedPages = input.selectedPageCount * input.copies;
  const sheetsPerCopy = input.duplex
    ? Math.ceil(input.selectedPageCount / 2)
    : input.selectedPageCount;
  const totalSheets = sheetsPerCopy * input.copies;

  // Discount applies only to full double-sided sheets (pairs of pages printed back-to-back).
  const doubleSidedSheetsPerCopy = input.duplex
    ? Math.floor(input.selectedPageCount / 2)
    : 0;
  const doubleSidedSheetsTotal = doubleSidedSheetsPerCopy * input.copies;

  const subtotalPaise = totalPrintedPages * ratePerPagePaise;
  const rawDiscount = doubleSidedSheetsTotal * Math.max(0, config.duplexDiscountPaisePerSheet);
  const duplexDiscountPaise = Math.min(subtotalPaise, rawDiscount);
  const totalPaise = subtotalPaise - duplexDiscountPaise;

  return {
    selectedPageCount: input.selectedPageCount,
    copies: input.copies,
    colorMode: input.colorMode,
    duplex: input.duplex,
    ratePerPagePaise,
    totalPrintedPages,
    sheetsPerCopy,
    totalSheets,
    doubleSidedSheetsTotal,
    subtotalPaise,
    duplexDiscountPaisePerSheet: Math.max(0, config.duplexDiscountPaisePerSheet),
    duplexDiscountPaise,
    totalPaise,
  };
}

const inrFormatterWithDecimals = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrFormatterWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Formats integer paise into INR string, omitting ".00" for clean whole-rupee prices. */
export function formatINR(paise: number, options?: { alwaysShowPaise?: boolean }): string {
  const rupees = paise / 100;
  if (!options?.alwaysShowPaise && paise % 100 === 0) {
    return inrFormatterWhole.format(rupees);
  }
  return inrFormatterWithDecimals.format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}
