import { existsSync } from "node:fs";
import path from "node:path";
import type { IntelSnapshot } from "../lib/types";

let active: Promise<IntelSnapshot> | undefined;

export function refreshIntel(): Promise<IntelSnapshot> {
  active ??= import("./lib/refresh").then(({ collectSnapshot }) => collectSnapshot())
    .finally(() => { active = undefined; });
  return active;
}

// Importing the module from Next must never start a job or reload its environment.
if (process.argv[1] && path.basename(process.argv[1]) === "fetch-intel.ts") {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  refreshIntel().catch((error: unknown) => {
    console.error("Intel Radar:", error instanceof Error ? error.message : "同步失败");
    process.exitCode = 1;
  });
}
