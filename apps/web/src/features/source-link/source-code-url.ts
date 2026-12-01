import { z } from "zod";

import webPackage from "../../../package.json" with { type: "json" };

/** The upstream repository that a running Fairhour instance points at by default. */
export const SOURCE_REPOSITORY_URL = "https://github.com/fabiovincenzi/fairhour";

const httpUrl = z.url({ protocol: /^https?$/ });
const version = z.string().trim().min(1);

/**
 * Resolves the URL of the "Source code" link. `SOURCE_CODE_URL` lets operators of a modified
 * version point at their own source (AGPL-3.0 section 13); otherwise the link goes to the upstream
 * repository at the running version.
 */
export function resolveSourceCodeUrl(override: string | undefined, runningVersion: string): string {
  const candidate = override?.trim();
  if (candidate !== undefined && candidate !== "") return httpUrl.parse(candidate);
  return `${SOURCE_REPOSITORY_URL}/tree/${encodeURIComponent(version.parse(runningVersion))}`;
}

/** The version of the running web app, taken from its `package.json`. */
export const sourceCodeVersion: string = webPackage.version;

interface SourceCodeEnv {
  readonly SOURCE_CODE_URL?: string | undefined;
}

/** The source code URL configured for this instance, with the upstream default as fallback. */
export function getSourceCodeUrl(
  env: SourceCodeEnv = { SOURCE_CODE_URL: process.env.SOURCE_CODE_URL },
): string {
  return resolveSourceCodeUrl(env.SOURCE_CODE_URL, sourceCodeVersion);
}
