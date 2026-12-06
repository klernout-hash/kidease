/** Web OAuth credentials for Huawei ID and Login with Amazon. Server only. */
export const HUAWEI_SIGNIN_FLAG = "FEATURE_SIGNIN_HUAWEI";
export const LOGIN_HUAWEI_FLAG = "FEATURE_LOGIN_HUAWEI";
export const AMAZON_SIGNIN_FLAG = "FEATURE_SIGNIN_AMAZON";
export const LOGIN_AMAZON_FLAG = "FEATURE_LOGIN_AMAZON";

type StoreSignInEnv = {
  FEATURE_SIGNIN_HUAWEI?: string;
  FEATURE_LOGIN_HUAWEI?: string;
  FEATURE_SIGNIN_AMAZON?: string;
  FEATURE_LOGIN_AMAZON?: string;
  HUAWEI_APP_ID?: string;
  HUAWEI_APP_SECRET?: string;
  HUAWEI_CLIENT_ID?: string;
  HUAWEI_CLIENT_SECRET?: string;
  AMAZON_CLIENT_ID?: string;
  AMAZON_CLIENT_SECRET?: string;
  AMAZON_API_KEY?: string;
};

function trimmed(raw: string | undefined | null): string | undefined {
  const value = raw?.trim();
  return value ? value : undefined;
}

/** HMS app id. HUAWEI_CLIENT_ID is the same value under the OAuth name. */
export function huaweiAppId(env: StoreSignInEnv = process.env): string | undefined {
  return trimmed(env.HUAWEI_APP_ID) || trimmed(env.HUAWEI_CLIENT_ID);
}

/** HMS app secret. HUAWEI_CLIENT_SECRET is the same value under the OAuth name. */
export function huaweiAppSecret(env: StoreSignInEnv = process.env): string | undefined {
  return trimmed(env.HUAWEI_APP_SECRET) || trimmed(env.HUAWEI_CLIENT_SECRET);
}

export function amazonClientId(env: StoreSignInEnv = process.env): string | undefined {
  return trimmed(env.AMAZON_CLIENT_ID);
}

export function amazonClientSecret(env: StoreSignInEnv = process.env): string | undefined {
  return trimmed(env.AMAZON_CLIENT_SECRET);
}

/**
 * Login with Amazon API key for the Fire security profile.
 * The website exchange uses the client id and secret. The key stays in env
 * for the owner to register. It is not sent to the browser.
 */
export function amazonApiKey(env: StoreSignInEnv = process.env): string | undefined {
  return trimmed(env.AMAZON_API_KEY);
}

/** Huawei web OAuth needs the app ID and secret. */
export function huaweiSignInVisible(env: StoreSignInEnv = process.env): boolean {
  return Boolean(huaweiAppId(env) && huaweiAppSecret(env));
}

/** Amazon web OAuth needs the client ID and secret. */
export function amazonSignInVisible(env: StoreSignInEnv = process.env): boolean {
  return Boolean(amazonClientId(env) && amazonClientSecret(env));
}
