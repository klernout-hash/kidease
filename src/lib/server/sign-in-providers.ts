import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { LOADER_SETTLE_MS, withTimeoutFallback } from "@/lib/timeout";
import { appleLoginVisible } from "@/lib/auth/apple-login-flag";
import { facebookLoginVisible, facebookOauthHost } from "@/lib/auth/facebook-idp";
import { googleSignInOffered } from "@/lib/auth/google-login-flag";
import { huaweiSignInVisible } from "@/lib/auth/store-signin-flags";
import { loginWithAmazonAllowed } from "@/lib/amazon/gate";
import { visibleSignInProviders, type GrokProvider } from "@/lib/auth/providers";

/** Every store uses the configured website providers. */
export const getSignInProviders = createServerFn({ method: "GET" }).handler((): GrokProvider[] => {
  const google = googleSignInOffered(process.env);
  // Meta requires an exact registered callback host.
  const host = getRequest()?.headers.get("host") ?? null;
  return visibleSignInProviders({
    nativeGoogle: google.native,
    nativeFacebook: facebookLoginVisible(process.env) && Boolean(facebookOauthHost(host)),
    nativeApple: appleLoginVisible(process.env),
    nativeHuawei: huaweiSignInVisible(process.env),
    nativeAmazon: loginWithAmazonAllowed(process.env),
    broker: google.broker,
    preferNativeGoogle: true,
  });
});

/** First HTML for sign-in and sign-up. An empty list means email only. */
export function loadSignInProviders(): Promise<{
  providers: GrokProvider[];
  providersReady: boolean;
}> {
  return withTimeoutFallback(
    getSignInProviders().then((providers) => ({ providers, providersReady: true })),
    LOADER_SETTLE_MS,
    { providers: [], providersReady: false },
  );
}
