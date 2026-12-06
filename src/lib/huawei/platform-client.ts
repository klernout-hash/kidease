import { registerPlugin } from "@capacitor/core";
import { isNative } from "@/lib/native";
import { readClientStoreChannel } from "@/lib/native-entitlements";

type HmsPlugin = { register(): Promise<{ token?: string }> };

export async function readHuaweiPushToken(): Promise<string> {
  if (typeof window === "undefined" || !isNative()) return "";
  if (readClientStoreChannel() !== "huawei") return "";
  try {
    const hms = registerPlugin<HmsPlugin>("KidEaseHms");
    const token = String((await hms.register())?.token || "").trim();
    return token;
  } catch {
    return "";
  }
}
