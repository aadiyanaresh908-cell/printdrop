/**
 * PrintDrop End-to-End Chain Check (Node only — no browser required).
 * Tests against a running web server at http://localhost:3000:
 *   1. Requests signed upload URL (POST /api/upload-url)
 *   2. Uploads a real 3-page PDF straight to signed URL
 *   3. Rejects spoofed file & tampered price
 *   4. Creates job (POST /api/jobs) -> code A-XX, status "new"
 *   5. Rejects cross-customer read with wrong token
 *   6. Owner logs in (POST /api/owner/login) & approves job
 *   7. Runs print agent once in DRY_RUN mode
 *   8. Confirms PDF appears in apps/print-agent/dry-run-output/ with expected page count
 *   9. Confirms customer status is "done" and file is deleted from storage
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";

const BASE = (process.env.PRINTDROP_API_URL || "http://localhost:3000").replace(/\/+$/, "");
const OWNER_EMAIL = process.env.DEMO_OWNER_EMAIL || "owner@demo.printdrop.local";
const OWNER_PASSWORD = process.env.DEMO_OWNER_PASSWORD || "printdrop123";
const DRY_RUN_DIR = path.resolve(process.cwd(), "apps/print-agent/dry-run-output");

async function buildPdf(pageCount) {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pageCount; i += 1) {
    const page = doc.addPage([420, 595]);
    page.drawText(`PrintDrop Chain Check — Page ${i} of ${pageCount}`, { x: 40, y: 500, size: 16 });
  }
  return new Uint8Array(await doc.save());
}

async function main() {
  console.log(`[chain-check] testing against ${BASE}`);
  const pdfBytes = await buildPdf(3);

  // 1. Test wrong contentType rejected
  const badTypeRes = await fetch(`${BASE}/api/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopSlug: "demo-shop",
      filename: "bad.exe",
      contentType: "application/x-msdownload",
      sizeBytes: 100,
    }),
  });
  assert.equal(badTypeRes.status, 400, "Expected 400 for invalid file type");

  // 2. Test oversized rejected
  const tooBigRes = await fetch(`${BASE}/api/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopSlug: "demo-shop",
      filename: "huge.pdf",
      contentType: "application/pdf",
      sizeBytes: 30 * 1024 * 1024,
    }),
  });
  assert.equal(tooBigRes.status, 400, "Expected 400 for oversized file");

  // 3. Request signed upload URL
  const upRes = await fetch(`${BASE}/api/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopSlug: "demo-shop",
      filename: "chain-test.pdf",
      contentType: "application/pdf",
      sizeBytes: pdfBytes.byteLength,
    }),
  });
  assert.equal(upRes.status, 200, `upload-url failed: ${upRes.status}`);
  const { filePath, uploadUrl } = await upRes.json();
  assert.ok(filePath && uploadUrl, "Missing filePath/uploadUrl");

  // 4. Upload PDF bytes
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf" },
    body: pdfBytes,
  });
  assert.equal(putRes.status, 200, `PUT upload failed: ${putRes.status}`);

  // 5. Reject tampered price (3 pages bw single-sided? Wait: pick range "1-2", bw, duplex, 2 copies = 4*200 - 2*50 = 700 paise)
  const tamperRes = await fetch(`${BASE}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopSlug: "demo-shop",
      filePath,
      originalFilename: "chain-test.pdf",
      settings: { colorMode: "bw", duplex: true, pageRange: "1-2", copies: 2 },
      customerName: "Chain Tester",
      expectedTotalPaise: 100, // tampered!
    }),
  });
  assert.equal(tamperRes.status, 409, `Expected 409 for tampered price, got ${tamperRes.status}`);

  // 6. Create valid job (server expects 700 paise)
  const jobRes = await fetch(`${BASE}/api/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopSlug: "demo-shop",
      filePath,
      originalFilename: "chain-test.pdf",
      settings: { colorMode: "bw", duplex: true, pageRange: "1-2", copies: 2 },
      customerName: "Chain Tester",
      expectedTotalPaise: 700,
    }),
  });
  assert.equal(jobRes.status, 201, `POST /api/jobs failed: ${jobRes.status}`);
  const created = await jobRes.json();
  assert.equal(created.status, "new");
  assert.ok(/^[A-Z]-\d{2}$/.test(created.jobCode), `Bad jobCode: ${created.jobCode}`);
  console.log(`[chain-check] created job ${created.jobCode} (${created.id})`);

  // 7. Reject wrong customer token
  const wrongTokenRes = await fetch(`${BASE}/api/jobs/${created.id}?token=wrong-token-1234567890`);
  assert.equal(wrongTokenRes.status, 404, "Wrong customer token must be denied");

  // 8. Owner login
  const loginRes = await fetch(`${BASE}/api/owner/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: OWNER_EMAIL, password: OWNER_PASSWORD }),
  });
  assert.equal(loginRes.status, 200, `Owner login failed: ${loginRes.status}`);
  const cookieHeader = loginRes.headers.get("set-cookie") ?? "";
  const ownerCookie = cookieHeader.split(";")[0];

  // 9. Approve job
  const approveRes = await fetch(`${BASE}/api/owner/jobs/${created.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: ownerCookie },
    body: JSON.stringify({ action: "approve" }),
  });
  assert.equal(approveRes.status, 200, `Approve failed: ${approveRes.status}`);

  // Clean snapshot before agent run
  fs.mkdirSync(DRY_RUN_DIR, { recursive: true });
  const beforeFiles = new Set(fs.readdirSync(DRY_RUN_DIR));

  // 10. Run print agent once in dry-run mode
  const agentRun = spawnSync(
    process.execPath,
    ["dist/index.js", "--dry-run", "--once"],
    {
      cwd: path.resolve(process.cwd(), "apps/print-agent"),
      env: { ...process.env, PRINTDROP_API_URL: BASE, DRY_RUN: "true", ONCE: "true" },
      encoding: "utf8",
    }
  );
  console.log(agentRun.stdout.trim());
  assert.equal(agentRun.status, 0, `Agent failed: ${agentRun.stderr}`);

  const afterFiles = fs.readdirSync(DRY_RUN_DIR).filter((f) => !beforeFiles.has(f) && f.endsWith(".pdf"));
  assert.ok(afterFiles.length >= 1, "Expected a new PDF in apps/print-agent/dry-run-output/");
  const outPdfBytes = fs.readFileSync(path.join(DRY_RUN_DIR, afterFiles[0]));
  const outPdf = await PDFDocument.load(outPdfBytes);
  assert.equal(outPdf.getPageCount(), 2, "Expected extracted page range '1-2' to produce 2 pages");
  console.log(`[chain-check] verified dry-run PDF: ${afterFiles[0]} (${outPdf.getPageCount()} pages)`);

  // 11. Confirm customer status is "done"
  const statusRes = await fetch(`${BASE}/api/jobs/${created.id}?token=${encodeURIComponent(created.jobToken)}`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.status, "done", `Expected done, got ${statusJson.status}`);

  // 12. Confirm preview endpoint reports file deleted
  const previewRes = await fetch(`${BASE}/api/owner/jobs/${created.id}/preview`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(previewRes.status, 404, "Storage file must be deleted after done");

  console.log("[chain-check] PASS — full customer -> API -> dashboard -> agent -> dry-run PDF -> delete chain verified!");
}

main().catch((err) => {
  console.error("[chain-check] FAIL:", err);
  process.exit(1);
});
