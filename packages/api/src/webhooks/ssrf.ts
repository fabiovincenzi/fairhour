import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { webhookUrlSchema } from "@fairhour/db";

/** A resolved DNS answer. The tests inject their own resolver, so no test needs the network. */
export interface ResolvedAddress {
  readonly address: string;
  readonly family: number;
}

/** Resolve a host name to every address a connection could use. */
export type HostResolver = (hostname: string) => Promise<readonly ResolvedAddress[]>;

/**
 * A validated webhook target. `addresses` holds the exact addresses the caller must connect to; a
 * host name is never resolved again, so a rebinding host cannot swap a public address for a
 * private one after validation.
 */
export interface SafeWebhookTarget {
  readonly url: URL;
  readonly addresses: readonly ResolvedAddress[];
}

/** A webhook target is malformed, not HTTPS or points into a private network. */
export class UnsafeWebhookUrlError extends Error {
  override readonly name = "UnsafeWebhookUrlError";
  readonly code = "unsafe-webhook-url";

  constructor(message = "The webhook URL must be a public HTTPS address") {
    super(message);
  }
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"] as const;

/**
 * Reserved, private and special-use ranges. IPv4-mapped, IPv4-compatible, NAT64 and 6to4 IPv6
 * ranges are blocked as a whole because they can embed an IPv4 address that bypasses a check done
 * only on the textual form.
 */
const BLOCKED_ADDRESSES = new BlockList();

/**
 * IPv4-mapped and IPv4-compatible IPv6 forms are checked in their own list: Node's `BlockList`
 * also evaluates IPv6 ranges for an IPv4 check, so adding `::/96` to the list above would block
 * every public IPv4 address too.
 */
const BLOCKED_IPV6_COMPAT = new BlockList();
BLOCKED_IPV6_COMPAT.addSubnet("::", 96, "ipv6");
BLOCKED_IPV6_COMPAT.addSubnet("::ffff:0:0", 96, "ipv6");

function blockIpv4(subnet: string, prefix: number): void {
  BLOCKED_ADDRESSES.addSubnet(subnet, prefix, "ipv4");
}

function blockIpv6(subnet: string, prefix: number): void {
  BLOCKED_ADDRESSES.addSubnet(subnet, prefix, "ipv6");
}

blockIpv4("0.0.0.0", 8);
blockIpv4("10.0.0.0", 8);
blockIpv4("100.64.0.0", 10);
blockIpv4("127.0.0.0", 8);
blockIpv4("169.254.0.0", 16);
blockIpv4("172.16.0.0", 12);
blockIpv4("192.0.0.0", 24);
blockIpv4("192.0.2.0", 24);
blockIpv4("192.88.99.0", 24);
blockIpv4("192.168.0.0", 16);
blockIpv4("198.18.0.0", 15);
blockIpv4("198.51.100.0", 24);
blockIpv4("203.0.113.0", 24);
blockIpv4("224.0.0.0", 4);
blockIpv4("240.0.0.0", 4);

blockIpv6("::", 128);
blockIpv6("::1", 128);
blockIpv6("64:ff9b::", 96);
blockIpv6("100::", 64);
blockIpv6("2001::", 32);
blockIpv6("2001:10::", 28);
blockIpv6("2001:db8::", 32);
blockIpv6("2002::", 16);
blockIpv6("fc00::", 7);
blockIpv6("fe80::", 10);
blockIpv6("fec0::", 10);
blockIpv6("ff00::", 8);

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[/u, "").replace(/\]$/u, "").replace(/\.$/u, "").toLowerCase();
}

/**
 * Whether an IP literal is loopback, private, link-local, multicast, documentation or otherwise
 * reserved. Host names are checked after DNS resolution, so an attacker cannot point a name at a
 * private address. Anything that is not a valid IP is treated as unsafe.
 */
export function isBlockedIp(address: string): boolean {
  const bare = address.split("%")[0] ?? address;
  switch (isIP(bare)) {
    case 4:
      return BLOCKED_ADDRESSES.check(bare, "ipv4");
    case 6:
      return BLOCKED_IPV6_COMPAT.check(bare, "ipv6") || BLOCKED_ADDRESSES.check(bare, "ipv6");
    default:
      return true;
  }
}

async function resolveWithDns(hostname: string): Promise<readonly ResolvedAddress[]> {
  return lookup(hostname, { all: true, verbatim: true });
}

/**
 * Validate and resolve a webhook target before a request is sent. The returned target carries the
 * exact addresses the caller must connect to; the caller must not re-resolve the host name and must
 * not follow redirects, so a rebinding host cannot bounce the request into a private network.
 */
export async function assertSafeWebhookUrl(
  value: string,
  resolveHost: HostResolver = resolveWithDns,
): Promise<SafeWebhookTarget> {
  const result = webhookUrlSchema.safeParse(value);
  if (!result.success) {
    throw new UnsafeWebhookUrlError(
      "The webhook URL must be a public HTTPS URL without credentials or a fragment",
    );
  }

  const url = new URL(result.data);
  const hostname = normalizeHostname(url.hostname);
  if (
    hostname === "" ||
    hostname === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new UnsafeWebhookUrlError();
  }

  const family = isIP(hostname);
  if (family !== 0) {
    if (isBlockedIp(hostname)) throw new UnsafeWebhookUrlError();
    return { url, addresses: [{ address: hostname, family }] };
  }

  let addresses: readonly ResolvedAddress[];
  try {
    addresses = await resolveHost(hostname);
  } catch {
    throw new UnsafeWebhookUrlError("The webhook host could not be resolved");
  }
  if (addresses.length === 0 || addresses.some((entry) => isBlockedIp(entry.address))) {
    throw new UnsafeWebhookUrlError();
  }
  return { url, addresses };
}
