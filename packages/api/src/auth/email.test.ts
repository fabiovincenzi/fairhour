import { describe, expect, it, vi } from "vitest";
import { parseAuthEnv } from "./env";
import { createMagicLinkSender, type MagicLinkTransporter } from "./email";

const env = parseAuthEnv({ BETTER_AUTH_SECRET: "s".repeat(32) });

describe("createMagicLinkSender", () => {
  it("sends the magic-link email through the transport", async () => {
    const sendMail = vi.fn<MagicLinkTransporter["sendMail"]>(() => Promise.resolve());
    const sender = createMagicLinkSender({ env, transporter: { sendMail } });

    await sender.sendMagicLink({
      email: "user@example.com",
      url: "https://fairhour.example.com/api/auth/magic-link/verify?token=t",
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const message = sendMail.mock.calls[0]?.[0];
    expect(message?.from).toBe("Fairhour <no-reply@fairhour.localhost>");
    expect(message?.to).toBe("user@example.com");
    expect(message?.subject).toBe("Sign in to Fairhour");
    expect(message?.text).toContain(
      "https://fairhour.example.com/api/auth/magic-link/verify?token=t",
    );
    expect(message?.html).toContain(
      "https://fairhour.example.com/api/auth/magic-link/verify?token=t",
    );
  });

  it("builds an SMTP transport from the environment when none is injected", () => {
    const sender = createMagicLinkSender({ env });
    expect(typeof sender.sendMagicLink).toBe("function");
  });

  it("sends no email in demo mode", async () => {
    const sendMail = vi.fn<MagicLinkTransporter["sendMail"]>(() => Promise.resolve());
    const demoEnv = parseAuthEnv({ BETTER_AUTH_SECRET: "s".repeat(32), DEMO_MODE: "true" });
    const sender = createMagicLinkSender({ env: demoEnv, transporter: { sendMail } });

    await sender.sendMagicLink({
      email: "user@example.com",
      url: "https://fairhour.example.com/api/auth/magic-link/verify?token=t",
    });

    expect(sendMail).not.toHaveBeenCalled();
  });
});
