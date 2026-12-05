import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useRoleChrome } from "@/components/role-chrome";
import type { ParentFitProfile } from "@/lib/parent-fit";
import { loadParentFitFacts } from "@/lib/server/parent-fit-facts";

export type ParentFitFactsState = {
  signedIn: boolean;
  childAgeMonths: number | null;
  languages: string[];
  /** False while a signed-in parent's facts are still loading. */
  settled?: boolean;
};

const EMPTY: ParentFitFactsState = { signedIn: false, childAgeMonths: null, languages: [], settled: true };
const LOADING: ParentFitFactsState = { signedIn: false, childAgeMonths: null, languages: [], settled: false };

/**
 * Parent fit ranks results for a parent's child. Only a parent account gets it.
 * Dec 5 E2E: a daycare's search loaded "parent fit facts", which changed the
 * search key after sign-in and threw away the server-rendered results for a
 * second, uncached search (7–10 s). Pure so the rule is testable.
 */
export function parentFitApplies(input: { signedIn: boolean; chromePending: boolean; role: string }): boolean {
  return input.signedIn && !input.chromePending && input.role === "parent";
}

/** Signed-in parents only. Guests and the auth-off sandbox stay on fresh-first. */
export function useParentFitFacts(): ParentFitFactsState {
  const { user } = useCurrentUserState();
  // The role arrives with the server page, so a parent's facts load at hydration
  // instead of after the client session check.
  const chrome = useRoleChrome();
  const signedIn = parentFitApplies({
    signedIn: chrome.signedIn && !user?.isDevFallback,
    chromePending: chrome.pending,
    role: chrome.role,
  });
  const [facts, setFacts] = useState<ParentFitFactsState>(LOADING);

  useEffect(() => {
    if (!signedIn) {
      setFacts(EMPTY);
      return;
    }
    setFacts(LOADING);
    let live = true;
    void loadParentFitFacts()
      .then((row) => {
        if (!live) return;
        setFacts({
          signedIn: true,
          childAgeMonths: row.childAgeMonths,
          languages: row.languages,
          settled: true,
        });
      })
      .catch(() => {
        if (live) setFacts({ signedIn: true, childAgeMonths: null, languages: [], settled: true });
      });
    return () => {
      live = false;
    };
    // Not keyed on the session's user id: the server role already says who this is,
    // and the id arriving a moment later asked for the same facts twice.
  }, [signedIn]);

  if (signedIn) return facts;
  // Still finding out who this is: a signed-in visitor whose role has not arrived.
  if (chrome.pending && chrome.signedIn && !user?.isDevFallback) return LOADING;
  return EMPTY;
}

export function parentFitFromSearch(input: {
  facts: ParentFitFactsState;
  home?: { lat: number; lng: number } | null;
  work?: { lat: number; lng: number } | null;
  radiusKm?: number;
  budgetMonthly?: number | null;
  wantSubsidy?: boolean;
}): ParentFitProfile | null {
  if (!input.facts.signedIn) return null;
  return {
    guest: false,
    childAgeMonths: input.facts.childAgeMonths,
    languages: input.facts.languages,
    home: input.home ?? null,
    work: input.work ?? null,
    radiusKm: input.radiusKm,
    budgetMonthly: input.budgetMonthly ?? null,
    wantSubsidy: input.wantSubsidy === true,
  };
}
