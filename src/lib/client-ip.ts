/**
 * One visitor address for rate limits.
 *
 * Vercel overwrites x-vercel-forwarded-for, x-real-ip and x-forwarded-for with
 * the address that connected to it. Cf-Connecting-Ip is only true when that
 * address is a Cloudflare edge: the app also answers on *.vercel.app, where a
 * caller can send any Cf-Connecting-Ip they like.
 */

type HeaderReader = { get(name: string): string | null };

/** https://www.cloudflare.com/ips/ — update when Cloudflare publishes new ranges. */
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
];

const PLATFORM_IP_HEADERS = ["x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"] as const;

/** Better Auth reads only this header; `requestWithTrustedClientIp` sets it. */
export const AUTH_CLIENT_IP_HEADER = "x-vercel-forwarded-for";

function ipv4Bytes(value: string): number[] | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

function ipv6Bytes(value: string): number[] | null {
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const words = (part: string | undefined): number[] | null => {
    if (!part) return [];
    const out: number[] = [];
    const groups = part.split(":");
    for (let i = 0; i < groups.length; i += 1) {
      const group = groups[i] ?? "";
      if (i === groups.length - 1 && group.includes(".")) {
        const v4 = ipv4Bytes(group);
        if (!v4) return null;
        out.push(((v4[0] ?? 0) << 8) | (v4[1] ?? 0), ((v4[2] ?? 0) << 8) | (v4[3] ?? 0));
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
      out.push(Number.parseInt(group, 16));
    }
    return out;
  };
  const head = words(halves[0]);
  const tail = words(halves[1]);
  if (!head || !tail) return null;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array<number>(missing).fill(0), ...tail];
  return all.flatMap((word) => [word >> 8, word & 0xff]);
}

function ipBytes(value: string): number[] | null {
  if (!value.includes(":")) return ipv4Bytes(value);
  const bytes = ipv6Bytes(value);
  if (!bytes) return null;
  const mappedV4 = bytes.slice(0, 10).every((b) => b === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
  return mappedV4 ? bytes.slice(12) : bytes;
}

function parseCidr(cidr: string): { bytes: number[]; prefix: number } {
  const [ip = "", prefix = ""] = cidr.split("/");
  const bytes = ipBytes(ip);
  if (!bytes) throw new Error(`Bad CIDR ${cidr}`);
  return { bytes, prefix: Number(prefix) };
}

const CLOUDFLARE_NETS = CLOUDFLARE_RANGES.map(parseCidr);

function inNet(bytes: number[], net: { bytes: number[]; prefix: number }): boolean {
  if (bytes.length !== net.bytes.length) return false;
  let bits = net.prefix;
  for (let i = 0; i < bytes.length && bits > 0; i += 1) {
    const take = Math.min(8, bits);
    const mask = (0xff << (8 - take)) & 0xff;
    if (((bytes[i] ?? 0) & mask) !== ((net.bytes[i] ?? 0) & mask)) return false;
    bits -= take;
  }
  return true;
}

/** A header that holds exactly one valid address. A list or junk is not trusted. */
function singleIp(raw: string | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value || value.length > 64 || value.includes(",")) return null;
  return ipBytes(value) ? value.toLowerCase() : null;
}

export function isCloudflareIp(ip: string): boolean {
  const bytes = ipBytes(ip.trim());
  return bytes ? CLOUDFLARE_NETS.some((net) => inNet(bytes, net)) : false;
}

/** The address that connected to Vercel. */
export function platformClientIp(headers: HeaderReader | null | undefined): string | null {
  if (!headers) return null;
  for (const name of PLATFORM_IP_HEADERS) {
    const ip = singleIp(headers.get(name));
    if (ip) return ip;
  }
  return null;
}

/** Cloudflare's visitor address, only when the request came from a Cloudflare edge. */
export function cloudflareVisitorIp(headers: HeaderReader | null | undefined): string | null {
  const platform = platformClientIp(headers);
  if (!platform || !isCloudflareIp(platform)) return null;
  return singleIp(headers?.get("cf-connecting-ip"));
}

/** The visitor address to rate-limit on, or null when there is none to trust. */
export function trustedClientIp(headers: HeaderReader | null | undefined): string | null {
  return cloudflareVisitorIp(headers) ?? platformClientIp(headers);
}

/** Copy of `request` whose AUTH_CLIENT_IP_HEADER is the trusted visitor address. */
export function requestWithTrustedClientIp(request: Request): Request {
  const ip = trustedClientIp(request.headers);
  if (ip && request.headers.get(AUTH_CLIENT_IP_HEADER) === ip) return request;
  const headers = new Headers(request.headers);
  if (ip) headers.set(AUTH_CLIENT_IP_HEADER, ip);
  else headers.delete(AUTH_CLIENT_IP_HEADER);
  const method = request.method || "GET";
  const init: RequestInit & { duplex?: "half" } = { method, headers };
  if (method !== "GET" && method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }
  return new Request(request.url, init);
}
