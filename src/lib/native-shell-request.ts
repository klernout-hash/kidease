import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { isNativeUserAgent } from "@/lib/native-entitlements";

/**
 * Server read of the Capacitor user agent.
 * Server-only: the request helper never reaches the client bundle, even when a
 * server module that calls this is pulled into a client chunk.
 */
export const nativeShellRequest = createServerOnlyFn(async (): Promise<boolean> => {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return isNativeUserAgent(getRequest()?.headers.get("user-agent"));
  } catch {
    return false;
  }
});

export const readNativeShell = createServerFn({ method: "GET" }).handler(() => nativeShellRequest());
