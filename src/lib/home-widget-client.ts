import { Capacitor, registerPlugin } from "@capacitor/core";
import type { NativeHomeData } from "@/lib/home-widget";

const android = registerPlugin<{ syncHomeSurfaces(data: NativeHomeData): Promise<void> }>(
  "HomeSurfaces",
);
const ios = {
  syncHomeSurfaces: (data: NativeHomeData) =>
    import("@/lib/apple/platform-client").then(({ syncAppleHomeSurfaces }) =>
      syncAppleHomeSurfaces(data),
    ),
};
let generation = 0;
let writes = Promise.resolve();

function nativeHome() {
  if (!Capacitor.isNativePlatform()) return null;
  const platform = Capacitor.getPlatform();
  if (platform === "ios") return { plugin: ios, platform } as const;
  if (platform === "android") return { plugin: android, platform } as const;
  return null;
}

export function clearNativeHome(): Promise<void> {
  generation++;
  const native = nativeHome();
  if (!native) return Promise.resolve();
  writes = writes
    .then(() => native.plugin.syncHomeSurfaces({ snapshot: {}, locale: "en" }))
    .catch(() => undefined);
  return writes;
}

export async function syncNativeHome(locale: "en" | "fr"): Promise<void> {
  const native = nativeHome();
  if (!native) return;
  const request = ++generation;
  try {
    const { readNativeHome } = await import("@/lib/server/home-widget");
    const data = await readNativeHome({ data: native.platform });
    if (request !== generation) return;
    writes = writes
      .then(async () => {
        if (request === generation) await native.plugin.syncHomeSurfaces({ ...data, locale });
      })
      .catch(() => undefined);
    await writes;
  } catch {
    // Keep the same account's previous snapshot on a transient network error.
  }
}
