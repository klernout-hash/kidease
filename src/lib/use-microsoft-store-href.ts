import { useRouterState } from "@tanstack/react-router";
import { storeLinkAllowed } from "@/lib/app-stores";

export function useMicrosoftStoreHref() {
  const url = useRouterState({
    select: (state) => {
      for (const match of state.matches) {
        const href = (match.context as { msStoreUrl?: string }).msStoreUrl;
        if (href) return href;
      }
      return "";
    },
  });
  return storeLinkAllowed("microsoft") &&
    /^https:\/\/apps\.microsoft\.com\/detail\/9[A-Z0-9]{11}$/.test(url)
    ? url
    : null;
}
