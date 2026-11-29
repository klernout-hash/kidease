import type { ReactNode } from "react";
import { AppTabBar } from "@/components/app-tab-bar";

/**
 * N-47: the one sidebar for tablet landscape and desktop (see nav-form-factor.ts).
 * Top: the same primary entries as the phone tabs. Below: the desk's own sections
 * when the page is a desk. Sticky under the header and scrolls on its own, so every
 * item stays reachable at 1280x800. Hidden on phones and tablet portrait, which use
 * the bottom tabs instead. There is never a bar and a sidebar at once.
 * `menu` replaces the Menu entry (Shell passes its drawer trigger).
 */
export function ShellSidebar({ children, menu }: { children?: ReactNode; menu?: ReactNode }) {
  return (
    <aside
      data-ke="shell-sidebar"
      className="hidden ke-side:flex w-[clamp(13rem,18vw,16rem)] shrink-0 flex-col gap-3 self-start overflow-y-auto overscroll-contain border-r border-border px-2 py-3 ke-side:sticky top-[calc(var(--ke-header-h,4rem)+var(--ke-view-as-h,0px))] max-h-[calc(100dvh-var(--ke-header-h,4rem)-var(--ke-view-as-h,0px))]"
    >
      <AppTabBar variant="side" menu={menu} />
      {children}
    </aside>
  );
}
