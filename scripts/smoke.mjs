/**
 * Live site smoke test.
 * Usage: npm run smoke -- https://your-site.netlify.app
 */
const rawUrl = process.argv[2] || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const BASE = rawUrl.trim().replace(/\/+$/, "");

const CHECKS = [
  { name: "Home page (/)", path: "/", expectStatus: [200] },
  { name: "Login page (/login)", path: "/login", expectStatus: [200] },
  { name: "Register page (/register)", path: "/register", expectStatus: [200] },
  { name: "Setup check page (/setup-check)", path: "/setup-check", expectStatus: [200] },
  {
    name: "Unknown shop shows friendly page (/s/non-existent-shop)",
    path: "/s/non-existent-shop",
    expectStatus: [200],
    expectIncludes: "couldn't find this shop",
  },
  { name: "Health API (/api/health)", path: "/api/health", expectStatus: [200], isHealth: true },
];

async function run() {
  console.log(`\nPrintDrop Smoke Test -> ${BASE}\n`);
  let failed = 0;

  for (const check of CHECKS) {
    const url = `${BASE}${check.path}`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      const text = await res.text();

      let ok = check.expectStatus.includes(res.status);
      if (ok && check.expectIncludes) {
        ok = text.toLowerCase().includes(check.expectIncludes.toLowerCase());
      }

      if (check.isHealth) {
        try {
          const json = JSON.parse(text);
          console.log(
            `${ok ? "PASS" : "FAIL"}  ${check.name} -> HTTP ${res.status} (${json.summary?.passed ?? 0}/${json.summary?.total ?? 0} checks passed)`
          );
          if (!json.ok && Array.isArray(json.checks)) {
            for (const item of json.checks) {
              if (!item.ok && !item.optional) {
                console.log(`      MISSING: ${item.label} — ${item.detail}`);
              }
            }
          }
        } catch {
          console.log(`FAIL  ${check.name} -> HTTP ${res.status} (invalid JSON)`);
          ok = false;
        }
      } else {
        console.log(`${ok ? "PASS" : "FAIL"}  ${check.name} -> HTTP ${res.status}`);
      }

      if (!ok) failed += 1;
    } catch (err) {
      console.log(`FAIL  ${check.name} -> ${err instanceof Error ? err.message : "error"}`);
      failed += 1;
    }
  }

  console.log(`\nResult: ${CHECKS.length - failed}/${CHECKS.length} passed.\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void run();
