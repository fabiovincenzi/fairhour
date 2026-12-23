import { existsSync } from "node:fs";
import { resolve } from "node:path";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// The settings live in the repository root `.env` (CONTRIBUTING.md), but Next.js only reads `.env`
// files from apps/web, so `pnpm dev` started without a database or auth secret. Load the root file
// in development; variables already set in the environment win, as with `node --env-file`.
// Production reads its settings from the environment only.
const rootEnvFile = resolve(process.cwd(), "../../.env");
if (process.env.NODE_ENV === "development" && existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Headers that do not depend on the request. The Content-Security-Policy needs a per-request
 * nonce, so it lives in `src/middleware.ts` instead.
 */
export const securityHeaders = [
  // No HSTS in development: sent from http://localhost it would pin the browser to https.
  ...(process.env.NODE_ENV !== "development"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
] as const;

export const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  transpilePackages: ["@fairhour/ui"],
  poweredByHeader: false,
  headers() {
    return [{ source: "/(.*)", headers: [...securityHeaders] }];
  },
};

export default withNextIntl(nextConfig);
