import { describe, expect, it } from "vitest";
import {
  assertTransition,
  calculatePrice,
  canTransition,
  detectMimeFromBytes,
  formatINR,
  getCustomerStage,
  InvalidStatusTransitionError,
  isAgentOnline,
  parsePageRange,
  sanitizeFilename,
  shouldDeleteFileOnStatus,
  t,
} from "../index";

describe("job status state machine", () => {
  it("allows documented happy-path transitions", () => {
    expect(canTransition("new", "approved", "owner")).toBe(true);
    expect(canTransition("new", "rejected", "owner")).toBe(true);
    expect(canTransition("approved", "printing", "agent")).toBe(true);
    expect(canTransition("printing", "done", "agent")).toBe(true);
    expect(canTransition("approved", "failed", "agent")).toBe(true);
    expect(canTransition("printing", "failed", "agent")).toBe(true);
    expect(canTransition("failed", "approved", "owner")).toBe(true);
  });

  it("allows owner manual done from approved, printing, and failed", () => {
    expect(canTransition("approved", "done", "owner")).toBe(true);
    expect(canTransition("printing", "done", "owner")).toBe(true);
    expect(canTransition("failed", "done", "owner")).toBe(true);
    expect(canTransition("new", "done", "owner")).toBe(false);
  });

  it("blocks invalid actors and terminal transitions", () => {
    expect(canTransition("new", "approved", "customer")).toBe(false);
    expect(canTransition("new", "approved", "agent")).toBe(false);
    expect(canTransition("done", "approved", "owner")).toBe(false);
    expect(canTransition("rejected", "approved", "owner")).toBe(false);
    expect(() => assertTransition("new", "done", "customer")).toThrow(
      InvalidStatusTransitionError
    );
  });

  it("marks done and rejected for immediate file deletion", () => {
    expect(shouldDeleteFileOnStatus("done")).toBe(true);
    expect(shouldDeleteFileOnStatus("rejected")).toBe(true);
    expect(shouldDeleteFileOnStatus("printing")).toBe(false);
    expect(shouldDeleteFileOnStatus("failed")).toBe(false);
  });

  it("maps internal statuses to simplified customer stages", () => {
    expect(getCustomerStage("new")).toBe("received");
    expect(getCustomerStage("approved")).toBe("received");
    expect(getCustomerStage("printing")).toBe("printing");
    expect(getCustomerStage("done")).toBe("ready");
    expect(getCustomerStage("rejected")).toBe("rejected");
    expect(getCustomerStage("failed")).toBe("failed");
  });
});

describe("parsePageRange", () => {
  it("parses 'all' case-insensitively", () => {
    const res = parsePageRange("  ALL ", 4);
    expect(res).toEqual({ ok: true, pages: [1, 2, 3, 4], normalized: "all", isAll: true });
  });

  it("parses mixed ranges, deduplicates, and normalizes", () => {
    const res = parsePageRange("8, 1-3, 2-5", 10);
    expect(res).toEqual({
      ok: true,
      pages: [1, 2, 3, 4, 5, 8],
      normalized: "1-5, 8",
      isAll: false,
    });
  });

  it("normalizes full manual range to 'all'", () => {
    const res = parsePageRange("1-3", 3);
    expect(res).toEqual({ ok: true, pages: [1, 2, 3], normalized: "all", isAll: true });
  });

  it("rejects out-of-bounds, reversed, zero, and malformed ranges", () => {
    expect(parsePageRange("1-10", 5)).toMatchObject({
      ok: false,
      errorKey: "errors.pageRangeOutOfBounds",
    });
    expect(parsePageRange("5-2", 10)).toMatchObject({
      ok: false,
      errorKey: "errors.pageRangeReversed",
    });
    expect(parsePageRange("0-2", 5)).toMatchObject({
      ok: false,
      errorKey: "errors.pageRangeZeroOrNegative",
    });
    expect(parsePageRange("1, abc", 5)).toMatchObject({
      ok: false,
      errorKey: "errors.pageRangeInvalidFormat",
    });
    expect(parsePageRange("   ", 5)).toMatchObject({
      ok: false,
      errorKey: "errors.pageRangeEmpty",
    });
  });
});

describe("calculatePrice", () => {
  const config = {
    bwPricePaise: 200, // ₹2/page
    colorPricePaise: 1000, // ₹10/page
    duplexDiscountPaisePerSheet: 50, // ₹0.50 off per double-sided sheet
  };

  it("computes single-sided B&W accurately", () => {
    const res = calculatePrice(config, {
      selectedPageCount: 3,
      colorMode: "bw",
      duplex: false,
      copies: 2,
    });
    expect(res.subtotalPaise).toBe(1200);
    expect(res.duplexDiscountPaise).toBe(0);
    expect(res.totalPaise).toBe(1200);
    expect(formatINR(res.totalPaise)).toBe("₹12");
  });

  it("computes double-sided discount only on full back-to-back sheets", () => {
    // 5 pages duplex = 2 full double-sided sheets + 1 single sheet per copy
    const res = calculatePrice(config, {
      selectedPageCount: 5,
      colorMode: "bw",
      duplex: true,
      copies: 2,
    });
    expect(res.sheetsPerCopy).toBe(3);
    expect(res.doubleSidedSheetsTotal).toBe(4);
    expect(res.subtotalPaise).toBe(2000);
    expect(res.duplexDiscountPaise).toBe(200);
    expect(res.totalPaise).toBe(1800);
  });

  it("computes color single-page without duplex discount", () => {
    const res = calculatePrice(config, {
      selectedPageCount: 1,
      colorMode: "color",
      duplex: true,
      copies: 1,
    });
    expect(res.doubleSidedSheetsTotal).toBe(0);
    expect(res.totalPaise).toBe(1000);
  });
});

describe("validation helpers", () => {
  it("detects real MIME types from magic bytes", () => {
    expect(detectMimeFromBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toBe(
      "application/pdf"
    );
    expect(detectMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectMimeFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe("image/png");
    expect(detectMimeFromBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
  });

  it("sanitizes filenames safely", () => {
    expect(sanitizeFilename("../../evil<script>.pdf")).toBe("evilscript.pdf");
    expect(sanitizeFilename("   ")).toBe("document");
    expect(sanitizeFilename("notes   final.pdf")).toBe("notes final.pdf");
  });

  it("evaluates agent online health against 75s threshold", () => {
    const now = Date.parse("2026-12-26T10:00:00Z");
    expect(isAgentOnline("2026-12-26T09:59:30Z", now)).toBe(true);
    expect(isAgentOnline("2026-12-26T09:58:00Z", now)).toBe(false);
    expect(isAgentOnline(null, now)).toBe(false);
  });
});

describe("i18n helper", () => {
  it("interpolates placeholders safely", () => {
    expect(t("customer.statusPage.sentHeadline", { code: "A-27" })).toBe(
      "Sent! Show code A-27 at the counter"
    );
  });
});
