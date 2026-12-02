import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { forgetRememberedRole, markSessionHint, readRememberedRole, rememberRoleChoice } from "@/lib/desks";
import { setRole } from "@/lib/server/family";
import { applyRememberedRole } from "@/lib/auth/remembered-role";

export function rememberRole(role: "parent" | "provider") {
  rememberRoleChoice(role);
}

export function RoleBoot() {
  const { user, isPending } = useCurrentUserState();

  useEffect(() => {
    if (user?.id) markSessionHint();
  }, [user?.id]);

  useEffect(() => {
    if (isPending || !user?.id) return;
    const role = readRememberedRole();
    if (!role) return;
    // A stale browser session on /login can answer 401 here (KIDEASE-7). That is
    // expected: keep the remembered role for the real sign-in and never leave the
    // rejection unhandled.
    void applyRememberedRole(() => setRole({ data: role }), forgetRememberedRole);
  }, [user?.id, isPending]);

  return null;
}
