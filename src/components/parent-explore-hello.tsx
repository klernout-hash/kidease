import { useEffect, useState, type ReactNode } from "react";
import { useRoleChrome } from "@/components/role-chrome";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getFamily } from "@/lib/server/family";
import { useCopy } from "@/lib/use-copy";

function firstWord(value: string | null | undefined): string {
  const word = (value || "").trim().split(/\s+/)[0] || "";
  if (!word || word.includes("@")) return "";
  return word;
}

/**
 * Signed-in parent Explore. Guest desks keep the shared headline.
 * The name and child come from the signed-in profile. No child keeps the
 * existing parent-home fallback. No name omits the greeting.
 */
export function DeskHomeTitle({ guest }: { guest?: ReactNode }) {
  const { t, locale } = useCopy();
  const chrome = useRoleChrome();
  const { user } = useCurrentUserState();
  const parent = chrome.role === "parent" && !chrome.guestView;
  const [childFirst, setChildFirst] = useState("");
  const userId = user?.id;

  useEffect(() => {
    if (!parent || !userId) return;
    let live = true;
    void getFamily()
      .then((family) => {
        if (!live) return;
        const child = family?.children?.[0];
        setChildFirst(firstWord(child?.preferredName || child?.name));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [parent, userId]);

  if (!parent) {
    return (
      <>
        {guest ?? (
          <>
            <p className="ke-gutter mx-auto hidden w-full pt-3 text-[13px] font-semibold text-muted [[data-desk=1]_&]:block" data-ke="home-eyebrow">{t("exploreEyebrow")}</p>
            <h1 className="ke-gutter mx-auto w-full pt-4 text-center text-[clamp(1.6rem,4.2vw,2.75rem)] font-extrabold leading-[1.1] tracking-[-0.02em]">
              <span data-ke="home-tagline">{t("tagline")}</span>
              <span data-ke="home-explore-headline">{t("exploreHeadline")}</span>
            </h1>
          </>
        )}
      </>
    );
  }

  const parentFirst = firstWord(user?.displayName);
  const fr = locale === "fr";
  return (
    <div data-ke="parent-explore-hello">
      {parentFirst ? (
        <p className="ke-gutter mx-auto w-full pt-3 text-sm font-semibold text-muted" data-ke="parent-hello">
          {fr ? `Bonjour ${parentFirst}` : `Hi ${parentFirst}`}
        </p>
      ) : null}
      <h1 className="ke-gutter mx-auto w-full pt-1 text-left text-[clamp(1.6rem,4.2vw,2.4rem)] font-extrabold leading-[1.1] tracking-[-0.02em]" data-ke="parent-explore-headline">
        {childFirst
          ? fr
            ? `Trouvez une garde que ${childFirst} va aimer.`
            : `Find care ${childFirst} will love.`
          : fr
            ? "Votre espace parent KidEase"
            : "Your KidEase parent home"}
      </h1>
    </div>
  );
}
