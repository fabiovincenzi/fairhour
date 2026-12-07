/**
 * A best-effort client identifier for authentication endpoints: the first `X-Forwarded-For` hop,
 * then `X-Real-IP`, then `unknown`. These headers are only trustworthy behind a proxy that
 * overwrites them; requests that carry none share the `unknown` bucket instead of going
 * unthrottled. The limiter hashes the result before storing it.
 */
export function clientRateLimitKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const firstHop = forwarded?.split(",")[0]?.trim();
  if (firstHop !== undefined && firstHop !== "") return firstHop;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp !== undefined && realIp !== "") return realIp;

  return "unknown";
}
