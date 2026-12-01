import { useLayoutEffect, useState } from "react";
import type { CopyKey } from "@/lib/copy";
import { useCopy } from "@/lib/use-copy";
import { useStoreChannel } from "@/lib/use-native-shell";
import { BIOMETRIC_KEY, biometricPlatform, withBiometric, type BiometricPlatform } from "@/lib/passkey-wording";

/**
 * `t` for passkey copy with the platform's own unlock name. The first render
 * uses the store channel from the server, so the HTML matches on hydration;
 * a plain browser then refines from its user agent before paint.
 */
export function usePasskeyText(): (key: CopyKey) => string {
  const { t } = useCopy();
  const channel = useStoreChannel();
  const [platform, setPlatform] = useState<BiometricPlatform>(() => biometricPlatform(channel));
  useLayoutEffect(() => {
    setPlatform(biometricPlatform(channel, typeof navigator === "undefined" ? "" : navigator.userAgent));
  }, [channel]);
  const name = t(BIOMETRIC_KEY[platform]);
  return (key) => withBiometric(t(key), name);
}
