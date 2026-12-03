/**
 * The Help page's questions, sorted into topics. Nothing here is new help
 * text: every entry points at an answer the app already has, either a guide
 * article (first-run.ts, English and French) or a FAQ pair (the copy packs).
 */
import type { CopyKey } from "./copy.ts";
import { GUIDE_ARTICLES, type GuideArticle } from "./first-run.ts";

export type HelpAudience = "parent" | "provider";
export type HelpTopicId = "finding" | "tours" | "fees" | "account" | "daycares" | "safety";

export type HelpEntry =
  | { id: string; kind: "guide"; guideId: string; audience: HelpAudience; topic: HelpTopicId }
  | { id: string; kind: "faq"; q: CopyKey; a: CopyKey; audience: HelpAudience; topic: HelpTopicId }
  /** A question whose answer is a place in the app, not a paragraph. */
  | { id: string; kind: "place"; q: CopyKey; label: CopyKey; to: "/parent"; tab: "requests"; audience: HelpAudience; topic: HelpTopicId };

export const HELP_TOPICS: readonly { id: HelpTopicId; title: CopyKey; sub: CopyKey }[] = [
  { id: "finding", title: "helpTopicFinding", sub: "helpTopicFindingSub" },
  { id: "tours", title: "helpTopicTours", sub: "helpTopicToursSub" },
  { id: "fees", title: "helpTopicFees", sub: "helpTopicFeesSub" },
  { id: "account", title: "helpTopicAccount", sub: "helpTopicAccountSub" },
  { id: "daycares", title: "helpTopicDaycares", sub: "helpTopicDaycaresSub" },
  { id: "safety", title: "helpTopicSafety", sub: "helpTopicSafetySub" },
];

const guide = (guideId: string, audience: HelpAudience, topic: HelpTopicId): HelpEntry => ({
  id: guideId,
  kind: "guide",
  guideId,
  audience,
  topic,
});
const faq = (n: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, audience: HelpAudience, topic: HelpTopicId): HelpEntry => ({
  id: `faq-${n}`,
  kind: "faq",
  q: `faqQ${n}` as CopyKey,
  a: `faqA${n}` as CopyKey,
  audience,
  topic,
});

export const HELP_ENTRIES: readonly HelpEntry[] = [
  guide("search-city", "parent", "finding"),
  guide("save-centre", "parent", "finding"),
  faq(6, "parent", "finding"),
  faq(3, "parent", "finding"),
  faq(5, "parent", "finding"),
  guide("request-tour", "parent", "tours"),
  { id: "waitlists", kind: "place", q: "helpBotQ3", label: "myRequests", to: "/parent", tab: "requests", audience: "parent", topic: "tours" },
  guide("parent-messages", "parent", "tours"),
  faq(7, "parent", "fees"),
  faq(8, "parent", "fees"),
  guide("pay-invoice", "parent", "fees"),
  faq(1, "parent", "account"),
  faq(4, "provider", "daycares"),
  guide("edit-listing", "provider", "daycares"),
  guide("provider-requests", "provider", "daycares"),
  guide("provider-tours", "provider", "daycares"),
  guide("provider-attendance", "provider", "daycares"),
  guide("provider-payouts", "provider", "daycares"),
  faq(2, "parent", "safety"),
];

/** The six questions shown first, in the order Kyle approved (3 Dec 2026). */
export const HELP_POPULAR: readonly string[] = ["search-city", "request-tour", "save-centre", "waitlists", "faq-7", "faq-4"];

export function guideArticle(guideId: string): GuideArticle | undefined {
  return GUIDE_ARTICLES.find((article) => article.id === guideId);
}

export function helpEntry(id: string): HelpEntry | undefined {
  return HELP_ENTRIES.find((entry) => entry.id === id);
}

export function helpEntriesFor(input: { topic?: HelpTopicId; audience?: HelpAudience }): HelpEntry[] {
  return HELP_ENTRIES.filter(
    (entry) => (!input.topic || entry.topic === input.topic) && (!input.audience || entry.audience === input.audience),
  );
}

function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/**
 * Search the Help questions. `textOf` gives the words of an entry in the
 * reader's language (question and answer); guide articles also match on their
 * keywords and on both of their languages, the way the guide search does.
 */
export function searchHelpEntries(
  query: string,
  audience: HelpAudience | undefined,
  textOf: (entry: HelpEntry) => string,
): HelpEntry[] {
  const terms = fold(query)
    .split(/\s+/)
    .filter((term) => term.length > 1);
  return HELP_ENTRIES.filter((entry) => {
    if (audience && entry.audience !== audience) return false;
    if (!terms.length) return true;
    const article = entry.kind === "guide" ? guideArticle(entry.guideId) : undefined;
    const hay = fold(
      [
        textOf(entry),
        ...(article ? [article.title.en, article.title.fr, article.body.en, article.body.fr, ...article.keywords] : []),
      ].join(" "),
    );
    return terms.every((term) => hay.includes(term));
  });
}
