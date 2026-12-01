import { createServerFn } from "@tanstack/react-start";

/** FEATURE_OFFLINE_QUEUE for the browser. Default off. */
export const readOfflineQueueFlag = createServerFn({ method: "GET" }).handler(async () => {
  const { offlineQueueEnabled } = await import("@/lib/features");
  return offlineQueueEnabled();
});
