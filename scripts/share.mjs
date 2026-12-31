/**
 * Starts PrintDrop publicly on ANY phone (mobile data or any Wi-Fi) using a
 * free Cloudflare Quick Tunnel — no account needed.
 *
 * Steps performed automatically:
 *   1. Downloads cloudflared.exe into ./tools if missing.
 *   2. Opens a quick tunnel pointing to http://localhost:3000.
 *   3. Extracts https://xxxx.trycloudflare.com.
 *   4. Writes NEXT_PUBLIC_APP_URL=<url> into apps/web/.env.local.
 *   5. Starts the web app (production `next start` if built, else `next dev`)
 *      passing NEXT_PUBLIC_APP_URL directly in env.
 *   6. Prints the public URL + PRINTDROP_WEB_URL for the print agent.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";

const PORT = process.env.PORT || "3000";
const ROOT = process.cwd();
const WEB_DIR = path.resolve(ROOT, "apps/web");
const ENV_LOCAL = path.join(WEB_DIR, ".env.local");
const TOOLS_DIR = path.resolve(ROOT, "tools");
const CLOUDFLARED_NAME =
  process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
const CLOUDFLARED_BIN = path.join(TOOLS_DIR, CLOUDFLARED_NAME);

const DOWNLOAD_URL =
  process.platform === "win32"
    ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
    : process.platform === "darwin"
      ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz"
      : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64";

function downloadFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("Too many redirects"));
    https
      .get(url, (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume();
          return resolve(downloadFile(res.headers.location, dest, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const tmp = `${dest}.tmp`;
        const file = fs.createWriteStream(tmp);
        res.pipe(file);
        file.on("finish", () => {
          file.close(() => {
            fs.renameSync(tmp, dest);
            if (process.platform !== "win32") fs.chmodSync(dest, 0o755);
            resolve();
          });
        });
        file.on("error", (err) => {
          fs.unlink(tmp, () => {});
          reject(err);
        });
      })
      .on("error", reject);
  });
}

function upsertEnvVar(filePath, key, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const line = `${key}=${value}`;
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, `${line}\n`, "utf8");
    return;
  }
  const existing = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  let found = false;
  const updated = existing.map((l) => {
    if (new RegExp(`^\\s*${key}\\s*=`).test(l)) {
      found = true;
      return line;
    }
    return l;
  });
  if (!found) {
    if (updated.length > 0 && updated[updated.length - 1] !== "") {
      updated.push("");
    }
    updated.push(line);
  }
  fs.writeFileSync(filePath, `${updated.join("\n").replace(/\n+$/, "\n")}`, "utf8");
}

function startWebApp(publicUrl) {
  const nextBin = path.resolve(ROOT, "node_modules/next/dist/bin/next");
  const hasProdBuild = fs.existsSync(path.join(WEB_DIR, ".next/BUILD_ID"));
  const mode = hasProdBuild ? "start" : "dev";
  console.log(`[share] starting PrintDrop web app (next ${mode}) on port ${PORT}...`);

  return spawn(process.execPath, [nextBin, mode, "-p", PORT], {
    cwd: WEB_DIR,
    env: {
      ...process.env,
      NEXT_PUBLIC_APP_URL: publicUrl,
    },
    stdio: "inherit",
  });
}

async function main() {
  if (!fs.existsSync(CLOUDFLARED_BIN)) {
    console.log(`[share] cloudflared not found — downloading to ${CLOUDFLARED_BIN}...`);
    await downloadFile(DOWNLOAD_URL, CLOUDFLARED_BIN);
    console.log("[share] cloudflared downloaded.");
  }

  console.log(`[share] opening Cloudflare quick tunnel -> http://localhost:${PORT}...`);
  const tunnel = spawn(
    CLOUDFLARED_BIN,
    ["tunnel", "--no-autoupdate", "--url", `http://localhost:${PORT}`],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let webProc = null;
  const cleanup = () => {
    if (webProc && !webProc.killed) webProc.kill();
    if (!tunnel.killed) tunnel.kill();
    process.exit(0);
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  const publicUrl = await new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Timed out waiting for Cloudflare tunnel URL (45s)"));
      }
    }, 45_000);

    const onChunk = (buf) => {
      const text = buf.toString("utf8");
      const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(text);
      if (match && !settled) {
        settled = true;
        clearTimeout(timeout);
        resolve(match[0]);
      }
    };

    tunnel.stdout.on("data", onChunk);
    tunnel.stderr.on("data", onChunk);
    tunnel.on("exit", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`cloudflared exited early (code ${code})`));
      }
    });
  });

  upsertEnvVar(ENV_LOCAL, "NEXT_PUBLIC_APP_URL", publicUrl);
  webProc = startWebApp(publicUrl);

  console.log("\n=====================================================================");
  console.log(`  Your public address: ${publicUrl}`);
  console.log("  Open Settings on THIS address and download the counter sign.");
  console.log("");
  console.log(`  Print agent setting : PRINTDROP_WEB_URL=${publicUrl}`);
  console.log(`  Saved to            : apps/web/.env.local`);
  console.log("  Press Ctrl+C to stop both the web app and the tunnel.");
  console.log("=====================================================================\n");

  tunnel.on("exit", () => {
    if (webProc && !webProc.killed) webProc.kill();
  });
}

main().catch((err) => {
  console.error("[share] Error:", err.message);
  process.exit(1);
});
