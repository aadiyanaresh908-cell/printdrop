/**
 * Single source of truth for parsing and validating page ranges.
 * Used by:
 *   - Customer page (instant validation + live price)
 *   - Server API (re-validating against actual PDF page count)
 *   - Print agent (extracting exact pages to print)
 */

export type PageRangeErrorKey =
  | "errors.pageRangeEmpty"
  | "errors.pageRangeInvalidFormat"
  | "errors.pageRangeReversed"
  | "errors.pageRangeOutOfBounds"
  | "errors.pageRangeZeroOrNegative"
  | "errors.invalidPageCount";

export type PageRangeResult =
  | {
      ok: true;
      /** 1-indexed sorted unique pages to print. */
      pages: number[];
      /** Normalized display/storage string ("all" or e.g. "1-3, 5"). */
      normalized: string;
      /** True if every page from 1..totalPages is included. */
      isAll: boolean;
    }
  | {
      ok: false;
      errorKey: PageRangeErrorKey;
      errorParams: Record<string, string | number>;
    };

const RANGE_TOKEN_REGEX = /^(\d+)(?:\s*-\s*(\d+))?$/;

function compressPagesToRangeString(sortedPages: number[], totalPages: number): string {
  if (sortedPages.length === totalPages) {
    return "all";
  }
  const parts: string[] = [];
  let i = 0;
  while (i < sortedPages.length) {
    const start = sortedPages[i]!;
    let end = start;
    while (i + 1 < sortedPages.length && sortedPages[i + 1] === end + 1) {
      i += 1;
      end = sortedPages[i]!;
    }
    parts.push(start === end ? String(start) : `${start}-${end}`);
    i += 1;
  }
  return parts.join(", ");
}

export function parsePageRange(rawInput: string, totalPages: number): PageRangeResult {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return {
      ok: false,
      errorKey: "errors.invalidPageCount",
      errorParams: {},
    };
  }

  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      errorKey: "errors.pageRangeEmpty",
      errorParams: { totalPages },
    };
  }

  if (trimmed.toLowerCase() === "all") {
    const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);
    return {
      ok: true,
      pages,
      normalized: "all",
      isAll: true,
    };
  }

  const segments = trimmed.split(",");
  const pageSet = new Set<number>();

  for (const segment of segments) {
    const token = segment.trim();
    if (token.length === 0) {
      return {
        ok: false,
        errorKey: "errors.pageRangeInvalidFormat",
        errorParams: { totalPages },
      };
    }

    const match = RANGE_TOKEN_REGEX.exec(token);
    if (!match) {
      return {
        ok: false,
        errorKey: "errors.pageRangeInvalidFormat",
        errorParams: { totalPages },
      };
    }

    const start = Number.parseInt(match[1]!, 10);
    const end = match[2] !== undefined ? Number.parseInt(match[2], 10) : start;

    if (start < 1 || end < 1) {
      return {
        ok: false,
        errorKey: "errors.pageRangeZeroOrNegative",
        errorParams: { totalPages },
      };
    }

    if (start > end) {
      return {
        ok: false,
        errorKey: "errors.pageRangeReversed",
        errorParams: { start, end },
      };
    }

    if (start > totalPages || end > totalPages) {
      return {
        ok: false,
        errorKey: "errors.pageRangeOutOfBounds",
        errorParams: { totalPages, maxRequested: Math.max(start, end) },
      };
    }

    for (let p = start; p <= end; p += 1) {
      pageSet.add(p);
    }
  }

  if (pageSet.size === 0) {
    return {
      ok: false,
      errorKey: "errors.pageRangeEmpty",
      errorParams: { totalPages },
    };
  }

  const sortedPages = Array.from(pageSet).sort((a, b) => a - b);
  const isAll = sortedPages.length === totalPages;

  return {
    ok: true,
    pages: sortedPages,
    normalized: compressPagesToRangeString(sortedPages, totalPages),
    isAll,
  };
}
