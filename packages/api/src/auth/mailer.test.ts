import { describe, expect, it, vi } from "vitest";
import {
  createMagicLinkSender,
  createSmtpTransport,
  magicLinkMessage,
  type MailMessage,
  type TransportFactory,
} from "./mailer";

const baseEnv = {
  SMTP_HOST: "localhost",
  SMTP_PORT: 1025,
  SMTP_USER: "",
  SMTP_PASSWORD: "",
};

describe("createSmtpTransport", () => {
  it("uses implicit TLS on port 465 and no authentication for Mailpit", () => {
    const factory = vi.fn<TransportFactory>(() => ({ sendMail: vi.fn() }));
    createSmtpTransport({ ...baseEnv, SMTP_PORT: 465 }, factory);

    expect(factory).toHaveBeenCalledWith({
      host: "localhost",
      port: 465,
      secure: true,
    });
  });

  it("passes SMTP credentials when a user is configured", () => {
    const factory = vi.fn<TransportFactory>(() => ({ sendMail: vi.fn() }));
    createSmtpTransport(
      { ...baseEnv, SMTP_USER: "fairhour", SMTP_PASSWORD: "smtp-password" },
      factory,
    );

    expect(factory).toHaveBeenCalledWith({
      host: "localhost",
      port: 1025,
      secure: false,
      auth: { user: "fairhour", pass: "smtp-password" },
    });
  });

  it("creates a real transport without connecting when no factory is given", () => {
    const transport = createSmtpTransport(baseEnv);
    expect(typeof transport.sendMail).toBe("function");
  });
});

describe("magicLinkMessage", () => {
  it("renders the link in text and escaped HTML", () => {
    const message = magicLinkMessage({
      from: "Fairhour <no-reply@fairhour.localhost>",
      to: "user@example.com",
      url: "https://fairhour.example.com/api/auth/magic-link/verify?token=a&b=<c>",
    });

    expect(message.subject).toBe("Sign in to Fairhour");
    expect(message.from).toBe("Fairhour <no-reply@fairhour.localhost>");
    expect(message.to).toBe("user@example.com");
    expect(message.text).toContain("token=a&b=<c>");
    expect(message.html).toContain("token=a&amp;b=&lt;c&gt;");
    expect(message.html).not.toContain("b=<c>");
  });
});

describe("createMagicLinkSender", () => {
  it("sends the rendered magic link email through the transport", async () => {
    const messages: MailMessage[] = [];
    const sendMail = vi.fn((message: MailMessage) => {
      messages.push(message);
      return Promise.resolve({ accepted: [message.to] });
    });
    const sender = createMagicLinkSender({
      transport: { sendMail },
      from: "Fairhour <no-reply@fairhour.localhost>",
    });

    await sender({ email: "user@example.com", url: "https://fairhour.example.com/sign-in" });

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(messages[0]?.to).toBe("user@example.com");
    expect(messages[0]?.html).toContain("https://fairhour.example.com/sign-in");
  });
});
