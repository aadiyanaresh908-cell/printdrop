import { PDFDocument } from "pdf-lib";
import {
  detectMimeFromBytes,
  formatFileSize,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_MB,
  MAX_PAGE_COUNT,
  sanitizeFilename,
  type AllowedMimeType,
  type TranslationKey,
} from "@printdrop/shared";

export interface InspectedFile {
  file: File;
  displayName: string;
  mimeType: AllowedMimeType;
  sizeBytes: number;
  pageCount: number;
  thumbnailUrl: string | null;
  /** True if thumbnailUrl is an object URL that should be revoked on cleanup. */
  isObjectUrl: boolean;
}

export type FileInspectResult =
  | { ok: true; data: InspectedFile }
  | {
      ok: false;
      errorKey: TranslationKey;
      errorParams?: Record<string, string | number>;
    };

async function renderPdfFirstPageThumbnail(bytes: Uint8Array): Promise<string | null> {
  try {
    // Dynamic import keeps pdfjs-dist out of initial SSR bundle and speeds up first load on 4G.
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs").catch(
      () => import("pdfjs-dist")
    );
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    // Pass a copy because pdf.js may transfer/detach the underlying buffer to its worker.
    const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);

    const targetWidth = 180;
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, targetWidth / Math.max(1, baseViewport.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      await loadingTask.destroy();
      return null;
    }

    await page.render({ canvasContext: ctx, viewport, canvas } as never).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    await loadingTask.destroy();
    return dataUrl;
  } catch {
    // Thumbnail is a helpful enhancement; never block printing if canvas rendering fails.
    return null;
  }
}

/**
 * Validates size, real magic-byte MIME type, reads accurate page count (pdf-lib for PDFs,
 * 1 page for JPG/PNG), and produces a first-page thumbnail for the customer upload step.
 */
export async function inspectSelectedFile(file: File): Promise<FileInspectResult> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      errorKey: "errors.fileTooBig",
      errorParams: { size: formatFileSize(file.size), maxMb: MAX_FILE_SIZE_MB },
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      errorKey: "errors.corruptedFile",
    };
  }

  let bytes: Uint8Array;
  try {
    const buffer = await file.arrayBuffer();
    bytes = new Uint8Array(buffer);
  } catch {
    return {
      ok: false,
      errorKey: "errors.corruptedFile",
    };
  }

  const realMime = detectMimeFromBytes(bytes);
  if (!realMime) {
    return {
      ok: false,
      errorKey: "errors.wrongFileType",
    };
  }

  const displayName = sanitizeFilename(file.name);

  if (realMime === "image/jpeg" || realMime === "image/png") {
    return {
      ok: true,
      data: {
        file,
        displayName,
        mimeType: realMime,
        sizeBytes: file.size,
        pageCount: 1,
        thumbnailUrl: URL.createObjectURL(file),
        isObjectUrl: true,
      },
    };
  }

  // PDF: detect page count with pdf-lib; fail gracefully so customer can enter it manually
  let pageCount: number;
  try {
    const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    pageCount = pdfDoc.getPageCount();
  } catch (err) {
    const message = err instanceof Error ? err.message.toLowerCase() : "";
    if (message.includes("encrypt")) {
      return {
        ok: false,
        errorKey: "errors.encryptedPdf",
      };
    }
    // Graceful fallback: let the customer type the page count instead of blocking them
    return {
      ok: true,
      data: {
        file,
        displayName,
        mimeType: realMime,
        sizeBytes: file.size,
        pageCount: 0,
        thumbnailUrl: null,
        isObjectUrl: false,
      },
    };
  }

  if (pageCount < 1) {
    return {
      ok: false,
      errorKey: "errors.invalidPageCount",
    };
  }

  if (pageCount > MAX_PAGE_COUNT) {
    return {
      ok: false,
      errorKey: "errors.tooManyPages",
      errorParams: { pages: pageCount, maxPages: MAX_PAGE_COUNT },
    };
  }

  const thumbnailUrl = await renderPdfFirstPageThumbnail(bytes);

  return {
    ok: true,
    data: {
      file,
      displayName,
      mimeType: realMime,
      sizeBytes: file.size,
      pageCount,
      thumbnailUrl,
      isObjectUrl: false,
    },
  };
}
