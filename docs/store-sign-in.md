# Store sign-in

KidEase offers Apple, Google, Facebook, Huawei and Amazon, followed by email, across the website, iPhone and iPad, Play, Galaxy Store, AppGallery, Fire and Microsoft Store. Each social option needs its server credentials. Facebook also requires a registered Meta callback host.

Capacitor opens OAuth in the system authentication browser and redeems the return in the app through the existing KidEase handoff. Apple on iOS uses the native Apple picker when available. Google browser sign-in works without Google Play services. The website and Microsoft PWA complete OAuth in the browser.

## Vercel credentials

| Provider | Server environment                                                                        | Console                                                          |
| -------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Apple    | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`                   | Apple Developer, Sign in with Apple Services ID and signing key  |
| Google   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                | Google Cloud, web OAuth client                                   |
| Facebook | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`                                            | Meta for Developers, live Facebook Login app                     |
| Huawei   | `HUAWEI_APP_ID`, `HUAWEI_APP_SECRET` (aliases `HUAWEI_CLIENT_ID`, `HUAWEI_CLIENT_SECRET`) | AppGallery Connect, Account Kit                                  |
| Amazon   | `AMAZON_CLIENT_ID`, `AMAZON_CLIENT_SECRET`                                                | Amazon Developer Console, Login with Amazon web security profile |

Use the exact `https://www.kidease.ca/api/auth/callback/<provider>` callback URL in Production. Huawei uses the canonical production callback. Meta must be Live and its callback host must also be in KidEase’s allowlist. Preview hosts need their own registered callbacks where supported. Configure Apple before distributing iOS with other social options so the app offers Sign in with Apple. App Store guideline 4.8 is the one policy guard in code: if Apple is not configured, the iOS app shows email only instead of the other social buttons.

## Account matching

A verified email from Huawei ID or Login with Amazon can join an existing KidEase account. An email marked unverified cannot. Existing role rules still apply to social sign-in.

The Android package is `ca.kidease.app` across all four flavours. The shipped app’s user agent determines its store. `VITE_STORE_CHANNEL` is an optional build fallback and should be blank on the ordinary website. The app-signing fingerprints for App Links come from the respective store consoles. The current Play fingerprints are in `public/.well-known/assetlinks.json`.
