import { getRequest } from "@tanstack/react-start/server";
import { deployedRuntime, forwardedRequest, loopbackHost } from "@/lib/e2e-role-cookie";

/** Mock Checkout URL. Not a live charge. Only returned on loopback when the fixture env is set. */
export const E2E_CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_e2e_mock";

type NodeBackedRequest = { runtime?: { node?: { req?: { socket?: { localAddress?: string } } } } };

function loopbackAddress(address: string): boolean {
  return /^(?:127(?:\.\d{1,3}){3}|::1|::ffff:127(?:\.\d{1,3}){3})$/.test(address.trim().toLowerCase());
}

/**
 * The address this server accepted the connection on. The caller cannot set it,
 * and only this machine can reach a loopback interface. Not remoteAddress:
 * nitro's Vercel entry (also used by `vite preview`) rewrites that from
 * X-Forwarded-For.
 */
function acceptedOnLoopback(request: Request): boolean {
  const local = (request as NodeBackedRequest).runtime?.node?.req?.socket?.localAddress;
  return typeof local === "string" && loopbackAddress(local);
}

export function e2eLoopbackFixtureRequest(request?: Request | null): boolean {
  if (!request || process.env.E2E_ROLE_FIXTURE !== "1" || deployedRuntime()) return false;
  if (forwardedRequest(request.headers)) return false;
  if (!loopbackHost(request.headers.get("host") || "")) return false;
  return acceptedOnLoopback(request);
}

export function e2eCheckoutMock(): boolean {
  try {
    return e2eLoopbackFixtureRequest(getRequest());
  } catch {
    return false;
  }
}
