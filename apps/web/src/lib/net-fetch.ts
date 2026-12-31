/**
 * Resilient network helpers for slow 4G / weak Wi-Fi / dropped connections.
 * - fetchWithRetry: 15s timeout, up to 3 automatic retries with backoff.
 * - uploadFileWithProgress: XHR upload with real progress % and automatic retries.
 */

export interface RetryOptions {
  timeoutMs?: number;
  retries?: number;
  onSlowRetry?: (attempt: number, maxRetries: number) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: RetryOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxRetries = options.retries ?? 3;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      // Retry only transient 502/503/504 gateway errors (never 4xx user errors)
      if (
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < maxRetries
      ) {
        options.onSlowRetry?.(attempt + 1, maxRetries);
        await sleep(800 * Math.pow(2, attempt));
        continue;
      }

      return response;
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
      if (attempt < maxRetries) {
        options.onSlowRetry?.(attempt + 1, maxRetries);
        await sleep(800 * Math.pow(2, attempt));
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Network request failed");
}

function singleXhrUpload(
  url: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
  timeoutMs = 120_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Upload HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Upload network error"));
    xhr.ontimeout = () => reject(new Error("Upload timed out"));
    xhr.send(file);
  });
}

export async function uploadFileWithProgress(
  url: string,
  file: File,
  contentType: string,
  options: {
    onProgress?: (percent: number) => void;
    retries?: number;
    onSlowRetry?: (attempt: number, maxRetries: number) => void;
  } = {}
): Promise<void> {
  const maxRetries = options.retries ?? 3;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      await singleXhrUpload(url, file, contentType, options.onProgress);
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        options.onSlowRetry?.(attempt + 1, maxRetries);
        options.onProgress?.(0);
        await sleep(1000 * Math.pow(2, attempt));
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Upload failed");
}
