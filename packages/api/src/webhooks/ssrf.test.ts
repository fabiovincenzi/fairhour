import { describe, expect, it } from "vitest";
import {
  assertSafeWebhookUrl,
  isBlockedIp,
  UnsafeWebhookUrlError,
  type HostResolver,
} from "./ssrf.ts";

const publicHost: HostResolver = () => Promise.resolve([{ address: "93.184.216.34", family: 4 }]);
const privateHost: HostResolver = () => Promise.resolve([{ address: "10.0.0.7", family: 4 }]);
const mixedHost: HostResolver = () =>
  Promise.resolve([
    { address: "93.184.216.34", family: 4 },
    { address: "127.0.0.1", family: 4 },
  ]);

describe("isBlockedIp", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "192.0.2.10",
    "198.18.0.1",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:192.168.0.1",
    "::ffff:7f00:1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fec0::1",
    "ff02::1",
    "2001:db8::1",
  ])("blocks %s", (address) => {
    expect(isBlockedIp(address)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])(
    "allows the public address %s",
    (address) => {
      expect(isBlockedIp(address)).toBe(false);
    },
  );

  it("treats a host name or an invalid address as unsafe", () => {
    expect(isBlockedIp("example.com")).toBe(true);
    expect(isBlockedIp("999.1.1.1")).toBe(true);
  });
});

describe("assertSafeWebhookUrl", () => {
  it("accepts a public HTTPS host and returns its resolved addresses", async () => {
    const target = await assertSafeWebhookUrl("https://example.com/fairhour/events", publicHost);
    expect(target.url.href).toBe("https://example.com/fairhour/events");
    expect(target.addresses).toEqual([{ address: "93.184.216.34", family: 4 }]);
  });

  it("accepts a public IP literal without doing DNS", async () => {
    const resolver: HostResolver = () =>
      Promise.reject(new Error("DNS must not run for a literal IP"));
    const target = await assertSafeWebhookUrl("https://8.8.8.8/hook", resolver);
    expect(target.url.href).toBe("https://8.8.8.8/hook");
    expect(target.addresses).toEqual([{ address: "8.8.8.8", family: 4 }]);
  });

  it("rejects private IP literals", async () => {
    await expect(assertSafeWebhookUrl("https://127.0.0.1/hook", publicHost)).rejects.toBeInstanceOf(
      UnsafeWebhookUrlError,
    );
    await expect(assertSafeWebhookUrl("https://[::1]/hook", publicHost)).rejects.toBeInstanceOf(
      UnsafeWebhookUrlError,
    );
    await expect(
      assertSafeWebhookUrl("https://[::ffff:10.0.0.1]/hook", publicHost),
    ).rejects.toBeInstanceOf(UnsafeWebhookUrlError);
  });

  it("rejects a host that resolves to a private address, or to a mix of public and private", async () => {
    await expect(
      assertSafeWebhookUrl("https://example.com/hook", privateHost),
    ).rejects.toBeInstanceOf(UnsafeWebhookUrlError);
    await expect(
      assertSafeWebhookUrl("https://example.com/hook", mixedHost),
    ).rejects.toBeInstanceOf(UnsafeWebhookUrlError);
  });

  it("rejects localhost, private suffixes and names that do not resolve", async () => {
    for (const value of [
      "https://localhost/hook",
      "https://app.localhost/hook",
      "https://printer.local/hook",
      "https://service.internal/hook",
    ]) {
      await expect(assertSafeWebhookUrl(value, publicHost)).rejects.toBeInstanceOf(
        UnsafeWebhookUrlError,
      );
    }

    const failing: HostResolver = () => Promise.reject(new Error("ENOTFOUND"));
    await expect(assertSafeWebhookUrl("https://example.com/hook", failing)).rejects.toBeInstanceOf(
      UnsafeWebhookUrlError,
    );
    const empty: HostResolver = () => Promise.resolve([]);
    await expect(assertSafeWebhookUrl("https://example.com/hook", empty)).rejects.toBeInstanceOf(
      UnsafeWebhookUrlError,
    );
  });

  it("rejects non-HTTPS URLs, credentials and fragments", async () => {
    for (const value of [
      "http://example.com/hook",
      "ftp://example.com/hook",
      "https://user:pass@example.com/hook",
      "https://example.com/hook#fragment",
      "not a url",
    ]) {
      await expect(assertSafeWebhookUrl(value, publicHost)).rejects.toBeInstanceOf(
        UnsafeWebhookUrlError,
      );
    }
  });
});
