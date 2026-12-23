import { createTransport } from "nodemailer";
import type { MagicLinkContext } from "./config";
import type { AuthEnv } from "./env";

/** The subset of an SMTP mail we build for a magic link. */
export interface MagicLinkMessage {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** The part of the mailer the sender uses; the real one is nodemailer's transporter. */
export interface MagicLinkTransporter {
  sendMail(message: MagicLinkMessage): Promise<unknown>;
}

/** Options for {@link createMagicLinkSender}; the transporter is injected in tests. */
export interface MagicLinkSenderOptions {
  readonly env: AuthEnv;
  readonly transporter?: MagicLinkTransporter;
}

/** Sends the magic-link email built by Better Auth. */
export interface MagicLinkSender {
  sendMagicLink(context: MagicLinkContext): Promise<void>;
}

const SUBJECT = "Sign in to Fairhour";

function plainBody(url: string): string {
  return `Sign in to Fairhour by opening this link:\n\n${url}\n\nThe link expires in a few minutes.`;
}

function htmlBody(url: string): string {
  return `<p>Sign in to Fairhour by opening this link:</p><p><a href="${url}">${url}</a></p><p>The link expires in a few minutes.</p>`;
}

/**
 * Create the magic-link sender around an SMTP transport (Mailpit on `localhost:1025` in
 * development). A transporter can be injected so tests assert on the built message without a real
 * SMTP server.
 */
export function createMagicLinkSender({
  env,
  transporter,
}: MagicLinkSenderOptions): MagicLinkSender {
  if (env.DEMO_MODE) {
    return { sendMagicLink: () => Promise.resolve() };
  }

  const mailer: MagicLinkTransporter =
    transporter ??
    createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      // Port 465 implies implicit TLS; other ports use STARTTLS or no TLS (Mailpit).
      secure: env.SMTP_PORT === 465,
      ...(env.SMTP_USER !== undefined
        ? {
            auth: {
              user: env.SMTP_USER,
              ...(env.SMTP_PASSWORD !== undefined ? { pass: env.SMTP_PASSWORD } : {}),
            },
          }
        : {}),
    });

  return {
    sendMagicLink: async ({ email, url }: MagicLinkContext) => {
      await mailer.sendMail({
        from: env.SMTP_FROM,
        to: email,
        subject: SUBJECT,
        text: plainBody(url),
        html: htmlBody(url),
      });
    },
  };
}
