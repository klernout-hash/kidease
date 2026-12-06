import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { isShippedLocale, type ShippedLocale } from "@/lib/languages";
import { accountThemePreference, parseThemePreference, type ThemePreference } from "@/lib/theme";

export const getMyTheme = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((systemDefault?: boolean) => systemDefault === true)
  .handler(async ({ context, data }): Promise<ThemePreference | null> => {
    // No catch on purpose: a failed read rejects, so ThemeBoot keeps this
    // device's saved choice instead of flipping a Dark user to the Light default.
    const sql = await getSql();
    const rows = await sql<{ theme: string | null; theme_chosen_at: string | Date | null }>`
      select theme, theme_chosen_at from profiles where user_id = ${context.userId} limit 1
    `;
    // T1: null means the account never chose, so the guest choice can carry over.
    // 'system' the person never saved is the old column default: Light (0242).
    if (data && !rows[0]?.theme_chosen_at) return null;
    return accountThemePreference(rows[0]?.theme, rows[0]?.theme_chosen_at);
  });

export const saveMyTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { theme?: string }) => parseThemePreference(input?.theme))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`
      insert into profiles (user_id, role, theme, theme_chosen_at)
      values (${context.userId}, 'parent', ${data}, now())
      on conflict (user_id) do update set theme = excluded.theme, theme_chosen_at = now()
    `;
    return { theme: data };
  });

export const saveMyLocale = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { locale?: string } | undefined): ShippedLocale => {
    const locale = input?.locale;
    if (!isShippedLocale(locale)) throw new Error("Unsupported language");
    return locale;
  })
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await sql`
      insert into profiles (user_id, role, locale, locale_chosen)
      values (${context.userId}, 'parent', ${data}, true)
      on conflict (user_id) do update set locale = excluded.locale, locale_chosen = true
    `;
    return { locale: data };
  });
