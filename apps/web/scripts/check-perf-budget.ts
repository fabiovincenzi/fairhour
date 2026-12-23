import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  checkPerfBudget,
  perfBudgetSchema,
  routeBundleStatsSchema,
} from "../src/lib/perf-budget.ts";

const appDir = path.resolve(import.meta.dirname, "..");
const budgetPath = path.join(appDir, "perf-budget.json");
const statsPath = path.join(appDir, ".next", "diagnostics", "route-bundle-stats.json");

const budget = perfBudgetSchema.parse(JSON.parse(await readFile(budgetPath, "utf8")) as unknown);

let statsText: string;
try {
  statsText = await readFile(statsPath, "utf8");
} catch (error) {
  console.error(
    "apps/web/.next/diagnostics/route-bundle-stats.json not found; build apps/web first.",
  );
  throw error;
}
const stats = routeBundleStatsSchema.parse(JSON.parse(statsText) as unknown);
const checks = checkPerfBudget(budget, stats);
const violations = checks.filter((check) => check.exceededBy > 0);

const routeWidth = Math.max(5, ...checks.map((check) => check.route.length));
console.log(
  `${"Route".padEnd(routeWidth)}  ${"First-load JS".padStart(13)}  ${"Budget".padStart(10)}  Status`,
);
for (const check of checks) {
  const status = check.exceededBy > 0 ? `OVER by ${check.exceededBy}` : "ok";
  console.log(
    `${check.route.padEnd(routeWidth)}  ${String(check.bytes).padStart(13)}  ${String(check.budgetBytes).padStart(10)}  ${status}`,
  );
}

if (violations.length > 0) {
  console.error(
    `\n${violations.length} route(s) exceed the first-load JS budget in apps/web/perf-budget.json.`,
  );
  process.exitCode = 1;
} else {
  console.log(`\nAll ${checks.length} routes are within the first-load JS budget.`);
}
