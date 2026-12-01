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
  const { t } = useCopy();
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
            <p className="ke-desk-eyebrow ke-gutter mx-auto hidden w-full pt-3 [[data-desk=1]_&]:block" data-ke="home-eyebrow">{t("exploreEyebrow")}</p>
            <h1 className="ke-desk-title ke-gutter mx-auto w-full pt-4 text-center text-[clamp(1.6rem,4.2vw,2.75rem)] font-extrabold leading-[1.1] tracking-[-0.02em]">
              <span data-ke="home-tagline">{t("tagline")}</span>
              <span data-ke="home-explore-headline">{t("exploreHeadline")}</span>
            </h1>
          </>
        )}
      </>
    );
  }

  const parentFirst = firstWord(user?.displayName);
  return (
    <div data-ke="parent-explore-hello">
      {parentFirst ? (
        <p className="ke-desk-eyebrow ke-gutter mx-auto w-full pt-3" data-ke="parent-hello">
          {withName(t("parentHelloName"), parentFirst)}
        </p>
      ) : null}
      <h1 className="ke-desk-title ke-gutter mx-auto w-full pt-1 text-[clamp(1.6rem,4.2vw,2.4rem)] font-extrabold leading-[1.1] tracking-[-0.02em]" data-ke="parent-explore-headline">
        {childFirst ? withName(t("parentFindCareFor"), childFirst) : t("parentHomeDefaultTitle")}
      </h1>
    </div>
  );
}

/** Fills {name} with the child's or parent's first name, isolated so RTL punctuation stays put. */
function withName(template: string, name: string): ReactNode {
  const at = template.indexOf("{name}");
  if (at < 0) return template;
  return (
    <>
      {template.slice(0, at)}
      <bdi>{name}</bdi>
      {template.slice(at + "{name}".length)}
    </>
  );
}
