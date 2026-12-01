import nodemailer from "nodemailer";
import type { AuthEnv } from "./env";

export interface MailMessage {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** The minimal transport the magic-link sender needs; nodemailer and tests implement it. */
export interface MailTransport {
  sendMail(message: MailMessage): Promise<unknown>;
}

export type TransportFactory = (options: {
  readonly host: string;
  readonly port: number;
  readonly secure: boolean;
  readonly auth?: { readonly user: string; readonly pass: string };
}) => MailTransport;

/** Build the SMTP transport. Mailpit works without credentials; port 465 uses implicit TLS. */
export function createSmtpTransport(
  env: Pick<AuthEnv, "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASSWORD">,
  factory: TransportFactory = (options) => nodemailer.createTransport(options),
): MailTransport {
  const options = {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    ...(env.SMTP_USER === "" ? {} : { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }),
  };
  return factory(options);
}

export interface MagicLinkSenderInput {
  readonly email: string;
  readonly url: string;
}

export type MagicLinkSender = (input: MagicLinkSenderInput) => Promise<void>;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Render the sign-in email. The URL is the only dynamic value and is escaped for HTML. */
export function magicLinkMessage(input: {
  readonly from: string;
  readonly to: string;
  readonly url: string;
}): MailMessage {
  const safeUrl = escapeHtml(input.url);
  return {
    from: input.from,
    to: input.to,
    subject: "Sign in to Fairhour",
    text: [
      "Open this link to sign in to Fairhour:",
      "",
      input.url,
      "",
      "The link expires soon. If you did not ask for it, you can ignore this email.",
    ].join("\n"),
    html: [
      "<p>Open this link to sign in to Fairhour:</p>",
      `<p><a href="${safeUrl}">Sign in to Fairhour</a></p>`,
      "<p>The link expires soon. If you did not ask for it, you can ignore this email.</p>",
    ].join("\n"),
  };
}

/** Wrap a transport into the `sendMagicLink` callback expected by the Better Auth plugin. */
export function createMagicLinkSender(input: {
  readonly transport: MailTransport;
  readonly from: string;
}): MagicLinkSender {
  return async ({ email, url }) => {
    await input.transport.sendMail(magicLinkMessage({ from: input.from, to: email, url }));
  };
}
