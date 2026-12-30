/**
 * Starts Next.js dev server bound to 0.0.0.0 using the real Wi-Fi/Ethernet IP
 * (ignoring VirtualBox, VMware, WSL, Hyper-V, Docker, vEthernet, Loopback,
 * 192.168.56.x, and 172.16-31.x virtual adapters).
 * Automatically writes NEXT_PUBLIC_APP_URL into apps/web/.env.local before boot.
 */
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VIRTUAL_NAME_REGEX =
  /virtualbox|vbox|vmware|wsl|hyper-v|docker|vethernet|loopback|tunnel|teredo|bluetooth|tap-|tun/i;

function isVirtualIp(ip) {
  if (ip.startsWith("192.168.56.")) return true; // VirtualBox Host-Only default
  if (ip.startsWith("127.")) return true;
  if (ip.startsWith("169.254.")) return true; // APIPA link-local
  // Filter 172.16.0.0 – 172.31.255.255 (Docker/WSL/Hyper-V virtual subnets)
  const m = /^172\.(\d+)\./.exec(ip);
  if (m) {
    const second = Number.parseInt(m[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function getWindowsAdaptersWithGateway() {
  if (process.platform !== "win32") return new Set();
  try {
    const out = execSync(
      'powershell -NoProfile -Command "Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -ExpandProperty InterfaceAlias"',
      { encoding: "utf8", timeout: 5000 }
    );
    return new Set(
      out
        .split(/\r?\n/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

export function detectLanCandidates() {
  const gatewayAliases = getWindowsAdaptersWithGateway();
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [name, list] of Object.entries(nets)) {
    if (VIRTUAL_NAME_REGEX.test(name)) continue;
    for (const net of list ?? []) {
      if (net.family !== "IPv4" || net.internal) continue;
      if (isVirtualIp(net.address)) continue;

      const lower = name.toLowerCase();
      const isWifi = /wi-?fi|wlan|wireless/i.test(name);
      const isEthernet = /ethernet|eth\d|en\d/i.test(name);
      const hasGateway = gatewayAliases.has(lower);
      candidates.push({ name, address: net.address, isWifi, isEthernet, hasGateway });
    }
  }

  candidates.sort((a, b) => {
    if (a.hasGateway !== b.hasGateway) return a.hasGateway ? -1 : 1;
    if (a.isWifi !== b.isWifi) return a.isWifi ? -1 : 1;
    if (a.isEthernet !== b.isEthernet) return a.isEthernet ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return candidates;
}

function upsertEnvLocalAppUrl(envPath, lanUrl) {
  fs.mkdirSync(path.dirname(envPath), { recursive: true });
  const keyLine = `NEXT_PUBLIC_APP_URL=${lanUrl}`;
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, `${keyLine}\n`, "utf8");
    return;
  }
  const existing = fs.readFileSync(envPath, "utf8");
  const lines = existing.split(/\r?\n/);
  let replaced = false;
  const nextLines = lines.map((line) => {
    if (/^\s*NEXT_PUBLIC_APP_URL\s*=/.test(line)) {
      replaced = true;
      return keyLine;
    }
    return line;
  });
  if (!replaced) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== "") {
      nextLines.push("");
    }
    nextLines.push(keyLine);
  }
  fs.writeFileSync(envPath, `${nextLines.join("\n").replace(/\n+$/, "\n")}`, "utf8");
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]).endsWith("dev-lan.mjs");

if (isDirectRun) {
  const port = process.env.PORT || "3000";
  const candidates = detectLanCandidates();
  const chosen = candidates[0] ?? null;

  console.log("\n==============================================================");
  console.log("  PRINTDROP — LAN SERVER");
  console.log("==============================================================");

  if (candidates.length > 1) {
    console.log("  Detected network adapters:");
    for (const c of candidates) {
      const tags = [
        c.isWifi ? "Wi-Fi" : c.isEthernet ? "Ethernet" : "LAN",
        c.hasGateway ? "default gateway" : "",
      ]
        .filter(Boolean)
        .join(", ");
      console.log(`    - ${c.name}: http://${c.address}:${port} (${tags})`);
    }
    console.log("");
  }

  if (chosen) {
    const lanUrl = `http://${chosen.address}:${port}`;
    const envPath = path.resolve(process.cwd(), "apps/web/.env.local");
    upsertEnvLocalAppUrl(envPath, lanUrl);

    console.log(`  >>>  ${lanUrl}  <<<`);
    console.log(`  Adapter : ${chosen.name}`);
    console.log(`  Saved   : NEXT_PUBLIC_APP_URL=${lanUrl}`);
    console.log(`            -> apps/web/.env.local`);
    console.log("");
    console.log("  Open this address on your laptop, not localhost.");
  } else {
    console.log("  Could not detect a real Wi-Fi or Ethernet IPv4 address.");
    console.log("  Check your Wi-Fi connection and try again.");
  }
  console.log("==============================================================\n");

  const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", "0.0.0.0", "-p", port], {
    cwd: path.resolve(process.cwd(), "apps/web"),
    stdio: "inherit",
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}
