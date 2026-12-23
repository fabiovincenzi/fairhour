import { describe, expect, it } from "vitest";
import {
  computeWebhookSignature,
  DEFAULT_SIGNATURE_TOLERANCE_SECONDS,
  signWebhookPayload,
  unixTimestamp,
  verifyWebhookSignature,
} from "./signature.ts";

const secret = "whsec_test-secret";
const body = JSON.stringify({ event: "time_entry.created", data: { id: "entry-1" } });
const timestamp = 1_760_000_000;
const now = new Date(timestamp * 1000);

describe("webhook signatures", () => {
  it("signs the timestamp and body with HMAC-SHA256", () => {
    const header = signWebhookPayload(secret, timestamp, body);

    expect(header).toBe(`t=${timestamp},v1=${computeWebhookSignature(secret, timestamp, body)}`);
    expect(verifyWebhookSignature({ signature: header, secret, body, now })).toBe(true);
  });

  it("rejects a changed body, a changed secret or a changed timestamp", () => {
    const header = signWebhookPayload(secret, timestamp, body);

    expect(verifyWebhookSignature({ signature: header, secret, body: `${body} `, now })).toBe(
      false,
    );
    expect(verifyWebhookSignature({ signature: header, secret: "another-secret", body, now })).toBe(
      false,
    );
    const changed = header.replace(`t=${timestamp}`, `t=${timestamp + 1}`);
    expect(verifyWebhookSignature({ signature: changed, secret, body, now })).toBe(false);
  });

  it("rejects a timestamp outside the replay window in the past or the future", () => {
    const stale = signWebhookPayload(secret, timestamp, body);
    const future = signWebhookPayload(secret, timestamp + 10_000, body);

    expect(
      verifyWebhookSignature({
        signature: stale,
        secret,
        body,
        now: new Date((timestamp + DEFAULT_SIGNATURE_TOLERANCE_SECONDS + 1) * 1000),
      }),
    ).toBe(false);
    expect(
      verifyWebhookSignature({
        signature: future,
        secret,
        body,
        now: new Date((timestamp - DEFAULT_SIGNATURE_TOLERANCE_SECONDS - 1) * 1000),
      }),
    ).toBe(false);

    expect(
      verifyWebhookSignature({
        signature: stale,
        secret,
        body,
        now: new Date((timestamp + DEFAULT_SIGNATURE_TOLERANCE_SECONDS) * 1000),
      }),
    ).toBe(true);
  });

  it("supports a stricter custom tolerance", () => {
    const header = signWebhookPayload(secret, timestamp, body);
    expect(
      verifyWebhookSignature({
        signature: header,
        secret,
        body,
        now,
        toleranceSeconds: 0,
      }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({
        signature: header,
        secret,
        body,
        now: new Date((timestamp + 1) * 1000),
        toleranceSeconds: 0,
      }),
    ).toBe(false);
  });

  it("rejects malformed headers", () => {
    const valid = signWebhookPayload(secret, timestamp, body);
    const malformed = [
      "",
      `t=${timestamp}`,
      "v1=abc",
      `t=not-a-number,v1=abc`,
      `t=${timestamp},v1=`,
      `t=${timestamp},v1=abc,extra=1`,
      `${valid},t=${timestamp}`,
      `${valid},v1=abc`,
      `t=${timestamp},v1=zz`,
      "nonsense",
    ];

    for (const signature of malformed) {
      expect(verifyWebhookSignature({ signature, secret, body, now })).toBe(false);
    }
  });

  it("converts an instant to whole Unix seconds", () => {
    expect(unixTimestamp(new Date("2026-01-02T03:04:05.999Z"))).toBe(1_767_323_045);
  });
});
