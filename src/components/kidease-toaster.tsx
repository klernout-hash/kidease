import { useEffect } from "react";
import { toast, Toaster } from "sonner";
import { attachSuccessToastBridge } from "@/lib/success-confirm";
import { useAppStore } from "@/lib/store";

export const TOAST_TOP = "calc(var(--ke-header-h, 4.5rem) + env(safe-area-inset-top, 0px) + 0.5rem)";

export function KidEaseToaster() {
  const theme = useAppStore((s) => s.resolvedTheme);
  useEffect(() => {
    attachSuccessToastBridge(
      toast as unknown as { success: (message?: unknown, data?: unknown) => unknown },
    );
  }, []);
  return (
    <Toaster
      theme={theme}
      position="top-center"
      // Below the header, not over it (Dec 5 E2E: a toast hid the phone login header).
      offset={{ top: TOAST_TOP }}
      mobileOffset={{ top: TOAST_TOP }}
      richColors={false}
      className="z-[100]"
      style={{ pointerEvents: "none", zIndex: 100 }}
      toastOptions={{ style: { pointerEvents: "auto" } }}
    />
  );
}
