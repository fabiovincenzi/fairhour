"use client";

import { createAuthClient } from "better-auth/client";
import { magicLinkClient } from "better-auth/client/plugins";

/** Browser client for the Better Auth endpoints under `/api/auth` (same origin). */
export const authClient = createAuthClient({ plugins: [magicLinkClient()] });
