import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { PDFDocument } from "pdf-lib";

// Tiny zero-dependency .env.local loader
function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));
loadEnvFile(path.resolve(process.cwd(), "../../.env.local"));

const args = new Set(process.argv.slice(2));
const API_URL = (
  process.env.PRINTDROP_WEB_URL ||
  process.env.PRINTDROP_API_URL ||
  "http://localhost:3000"
).replace(/\/+$/, "");
const AGENT_KEY = process.env.PRINT_AGENT_KEY || "pd_agent_demo_local_key";
const PRINTER_NAME = process.env.PRINTER_NAME || "";
const DRY_RUN =
  args.has("--dry-run") ||
  process.env.DRY_RUN === "true" ||
  process.env.PRINT_AGENT_DRY_RUN === "true";
const ONCE = args.has("--once") || process.env.ONCE === "true";
const SIMULATE_FAILURE = process.env.PRINT_AGENT_SIMULATE_FAILURE === "true";
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_INTERVAL_MS || 30_000);
const POLL_MS = 1_500;
const DRY_RUN_DIR = path.resolve(process.cwd(), "dry-run-output");

interface AgentJob {
  id: string;
  jobCode: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  originalFilename: string;
  pageCount: number;
  colorMode: "bw" | "color";
  duplex: boolean;
  pageRange: string;
  copies: number;
  printerName: string;
}

function parsePages(range: string, totalPages: number): number[] {
  const cleaned = range.trim().toLowerCase();
  if (!cleaned || cleaned === "all") {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const result = new Set<number>();
  for (const part of cleaned.split(",")) {
    const token = part.trim();
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!match) continue;
    const start = Math.max(1, Number.parseInt(match[1]!, 10));
    const end = Math.min(
      totalPages,
      match[2] ? Number.parseInt(match[2], 10) : start
    );
    for (let p = start; p <= end; p += 1) {
      result.add(p);
    }
  }
  const sorted = Array.from(result).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : Array.from({ length: totalPages }, (_, i) => i + 1);
}

async function preparePrintablePdf(job: AgentJob, rawBytes: Uint8Array): Promise<Uint8Array> {
  if (job.mimeType === "image/jpeg" || job.mimeType === "image/png") {
    const outDoc = await PDFDocument.create();
    const image =
      job.mimeType === "image/jpeg"
        ? await outDoc.embedJpg(rawBytes)
        : await outDoc.embedPng(rawBytes);
    // A4 portrait 595 x 842 pt
    const page = outDoc.addPage([595, 842]);
    const scale = Math.min(555 / image.width, 802 / image.height);
    const drawW = image.width * scale;
    const drawH = image.height * scale;
    page.drawImage(image, {
      x: (595 - drawW) / 2,
      y: (842 - drawH) / 2,
      width: drawW,
      height: drawH,
    });
    return outDoc.save();
  }

  const srcDoc = await PDFDocument.load(rawBytes);
  const total = srcDoc.getPageCount();
  const selected = parsePages(job.pageRange, total);
  if (selected.length === total && selected.every((p, i) => p === i + 1)) {
    return rawBytes;
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    srcDoc,
    selected.map((p) => p - 1)
  );
  for (const page of copied) {
    outDoc.addPage(page);
  }
  return outDoc.save();
}

async function apiFetch(route: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${route}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${AGENT_KEY}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

async function sendHeartbeat() {
  try {
    const res = await apiFetch("/api/agent/heartbeat", {
      method: "POST",
      body: JSON.stringify({
        printerName: PRINTER_NAME,
        agentVersion: "0.1.0",
        dryRun: DRY_RUN,
      }),
    });
    if (!res.ok) {
      console.warn(`[agent] heartbeat HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(`[agent] heartbeat failed: ${err instanceof Error ? err.message : "unknown"}`);
  }
}

async function updateStatus(
  jobId: string,
  status: "printing" | "done" | "failed",
  errorMessage?: string
) {
  await apiFetch(`/api/agent/jobs/${jobId}/status`, {
    method: "POST",
    body: JSON.stringify({ status, errorMessage }),
  });
}

async function printWithSystemPrinter(job: AgentJob, pdfBytes: Uint8Array) {
  const tmpFile = path.join(os.tmpdir(), `printdrop-${job.jobCode}-${Date.now()}.pdf`);
  fs.writeFileSync(tmpFile, pdfBytes);
  try {
    const ptp = await import("pdf-to-printer");
    const options: Record<string, unknown> = {
      copies: job.copies,
      side: job.duplex ? "duplex" : "simplex",
      monochrome: job.colorMode === "bw",
    };
    const targetPrinter = job.printerName || PRINTER_NAME;
    if (targetPrinter) {
      options.printer = targetPrinter;
    }
    await ptp.print(tmpFile, options);
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  }
}

async function processJob(job: AgentJob) {
  console.log(
    `[agent] picked up ${job.jobCode} (${job.colorMode}, ${job.duplex ? "duplex" : "simplex"}, range=${job.pageRange}, copies=${job.copies})`
  );
  await updateStatus(job.id, "printing");

  try {
    if (SIMULATE_FAILURE) {
      throw new Error("Simulated printer jam (test mode)");
    }

    const dlRes = await apiFetch(`/api/agent/jobs/${job.id}/download`);
    if (!dlRes.ok) {
      throw new Error(`Could not obtain download link (HTTP ${dlRes.status})`);
    }
    const { url } = (await dlRes.json()) as { url: string };

    const fileRes = await fetch(url);
    if (!fileRes.ok) {
      throw new Error(`Download failed (HTTP ${fileRes.status})`);
    }
    const rawBytes = new Uint8Array(await fileRes.arrayBuffer());
    const finalPdf = await preparePrintablePdf(job, rawBytes);

    if (DRY_RUN) {
      fs.mkdirSync(DRY_RUN_DIR, { recursive: true });
      const outPath = path.join(DRY_RUN_DIR, `${job.jobCode}-${Date.now()}.pdf`);
      fs.writeFileSync(outPath, finalPdf);
      console.log(`[agent] DRY RUN saved -> ${outPath}`);
    } else {
      await printWithSystemPrinter(job, finalPdf);
      console.log(`[agent] sent ${job.jobCode} to printer`);
    }

    await updateStatus(job.id, "done");
    console.log(`[agent] completed ${job.jobCode}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Printer error";
    console.error(`[agent] failed ${job.jobCode}: ${message}`);
    await updateStatus(job.id, "failed", message);
  }
}

async function pollApprovedJobs(): Promise<number> {
  try {
    const res = await apiFetch("/api/agent/jobs/approved");
    if (!res.ok) {
      console.warn(`[agent] poll HTTP ${res.status}`);
      return 0;
    }
    const { jobs } = (await res.json()) as { jobs: AgentJob[] };
    for (const job of jobs ?? []) {
      await processJob(job);
    }
    return jobs?.length ?? 0;
  } catch (err) {
    console.warn(`[agent] poll error: ${err instanceof Error ? err.message : "unknown"}`);
    return 0;
  }
}

async function main() {
  console.log(
    `[agent] starting PrintDrop agent api=${API_URL} dryRun=${DRY_RUN} once=${ONCE}`
  );
  await sendHeartbeat();

  if (ONCE) {
    await pollApprovedJobs();
    return;
  }

  const hbTimer = setInterval(() => {
    void sendHeartbeat();
  }, HEARTBEAT_MS);

  let busy = false;
  const pollTimer = setInterval(() => {
    if (busy) return;
    busy = true;
    void pollApprovedJobs().finally(() => {
      busy = false;
    });
  }, POLL_MS);

  const shutdown = () => {
    clearInterval(hbTimer);
    clearInterval(pollTimer);
    console.log("[agent] stopped");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
