import { TRPCError } from "@trpc/server";

/**
 * Reject an account or workspace setting change when the instance runs as a public demo
 * (`DEMO_MODE=true`). The demo resets nightly, so deleting the account, managing tokens or
 * changing webhooks is disabled while ordinary app data stays editable.
 */
export function assertDemoModeAllows(demoMode: boolean | undefined, action: string): void {
  if (demoMode === true) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `${action} is disabled in demo mode`,
    });
  }
}
