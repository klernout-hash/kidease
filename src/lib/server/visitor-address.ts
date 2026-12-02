import { BlockList, isIP } from "node:net";

/**
 * Cloudflare's published edge ranges: https://www.cloudflare.com/ips-v4 and
 * https://www.cloudflare.com/ips-v6. If Cloudflare adds a range, requests from it are
 * keyed on the edge address until this list is updated, so check the two pages when
 * sign-in or session limits start returning 429 for ordinary visitors.
 */
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
] as const;

const cloudflareEdge = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [net, prefix] = range.split("/");
  cloudflareEdge.addSubnet(net, Number(prefix), net.includes(":") ? "ipv6" : "ipv4");
}

type HeaderReader = { get(name: string): string | null };

function normalize(raw: string | undefined): string {
  let value = (raw || "").trim().toLowerCase();
  if (value.startsWith("::ffff:") && isIP(value.slice(7)) === 4) value = value.slice(7);
  return isIP(value) ? value : "";
}

function isCloudflareEdge(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return cloudflareEdge.check(ip, "ipv4");
  if (family === 6) return cloudflareEdge.check(ip, "ipv6");
  return false;
}

/** One host usually owns a whole /64, so it counts as one visitor. */
function ipv6Prefix64(ip: string): string {
  const groupCount = (part: string) =>
    part ? part.split(":").reduce((n, group) => n + (group.includes(".") ? 2 : 1), 0) : 0;
  const [head = "", tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = ip.includes("::")
    ? [...left, ...Array<string>(Math.max(0, 8 - groupCount(head) - groupCount(tail))).fill("0"), ...right]
    : left;
  const prefix = groups.slice(0, 4);
  while (prefix.length < 4) prefix.push("0");
  return `${prefix.map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * The peer address the hosting platform saw. Vercel overwrites these headers on
 * every request, so a caller cannot choose them. Behind Cloudflare this is a
 * Cloudflare edge address.
 */
export function platformAddress(headers: HeaderReader): string {
  return (
    normalize(headers.get("x-vercel-forwarded-for")?.split(",")[0]) ||
    normalize(headers.get("x-real-ip") ?? undefined) ||
    normalize(headers.get("x-forwarded-for")?.split(",").pop())
  );
}

/**
 * Visitor key for rate limits. `Cf-Connecting-Ip` only counts when the request
 * reached the platform from a Cloudflare edge, because anyone who calls the
 * origin directly can send that header with any value.
 */
export function visitorAddress(headers: HeaderReader): string {
  const peer = platformAddress(headers);
  const cf = normalize(headers.get("cf-connecting-ip") ?? undefined);
  const address = cf && (!peer || isCloudflareEdge(peer)) ? cf : peer;
  if (!address) return "unknown";
  return isIP(address) === 6 ? ipv6Prefix64(address) : address;
}

/**
 * Request header the auth handler reads for its rate-limit key and session
 * address. The server sets it on every auth request and removes whatever the
 * caller sent, so it cannot be chosen from outside.
 */
export const VISITOR_ADDRESS_HEADER = "x-kidease-visitor-address";

/**
 * The visitor address as one IP literal, or "" when no address is known (local
 * runs with no proxy in front). IPv6 is its /64 network address, so one home
 * or phone that owns a whole /64 is still one visitor.
 */
export function visitorAddressLiteral(headers: HeaderReader): string {
  const key = visitorAddress(headers);
  if (key === "unknown") return "";
  return key.endsWith("/64") ? key.slice(0, -3) : key;
}
