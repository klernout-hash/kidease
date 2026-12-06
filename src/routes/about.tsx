import { createFileRoute } from "@tanstack/react-router";
import { BadgeCheck, Camera, MapPin, ListChecks } from "lucide-react";
import { AppStoreStatus } from "@/components/app-store-status";
import { FeelBanner } from "@/components/building-photo";
import { RouteBack } from "@/components/menu-leaf-back";
import { Shell } from "@/components/shell";
import { companyAddress, companyOperatorLine } from "@/lib/company";
import { MARKETING_PAGE_SEO, pageSeoHead } from "@/lib/page-seo";
import { useCopy } from "@/lib/use-copy";

export const Route = createFileRoute("/about")({
  head: () => pageSeoHead(MARKETING_PAGE_SEO.about),
  component: About,
});

export function About() {
  const { t, locale } = useCopy();
  const lang = locale === "fr" ? "fr" : "en";
  const address = companyAddress(lang);
  return (
    <Shell>
      <main data-route-back-custom="desktop" className="ke-gutter mx-auto max-w-3xl py-12 md:py-16">
        <div className="ke-route-back-row"><RouteBack placement="desktop" /></div>
        <p className="text-sm font-semibold tracking-wide text-primary">{t("about")}</p>
        <h1 className="mt-2 text-4xl md:text-5xl">{t("aboutTitle")}</h1>
        <p className="mt-6 text-lg text-muted">{t("aboutHero")}</p>
        <p className="mt-4 text-muted">{t("aboutIntro")}</p>
        <FeelBanner src="/photos/community.jpg" className="mt-8" />

        <h2 className="mt-12 text-2xl">{t("aboutMissionT")}</h2>
        <p className="mt-3 text-muted">{t("aboutMission")}</p>

        <h2 className="mt-12 text-2xl">{t("aboutDifferentT")}</h2>
        <ul className="mt-5 space-y-3">
          <Diff icon={BadgeCheck} text={t("aboutDiff1")} />
          <Diff icon={Camera} text={t("aboutDiff2")} />
          <Diff icon={MapPin} text={t("aboutDiff3")} />
          <Diff icon={ListChecks} text={t("aboutDiff4")} />
        </ul>

        <h2 className="mt-12 text-2xl">{t("aboutLocalT")}</h2>
        <p className="mt-3 text-muted">{t("aboutLocal1")}</p>
        <p className="mt-3 text-muted">{t("aboutLocal2")}</p>

        <h2 className="mt-12 text-2xl">{t("aboutCompanyT")}</h2>
        <p className="mt-3 text-muted" data-ke="about-operator">
          {companyOperatorLine(lang)}
        </p>
        {address ? <p className="mt-3 text-muted">{address}</p> : null}

        <h2 className="mt-12 text-2xl">{t("aboutCommitT")}</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-muted">
          <li>{t("aboutCommit1")}</li>
          <li>{t("aboutCommit2")}</li>
          <li>{t("aboutCommit3")}</li>
          <li>{t("aboutCommit4")}</li>
          <li>{t("aboutCommit5")}</li>
        </ul>
        <p className="mt-8 font-medium">{t("aboutClose")}</p>
        <AppStoreStatus />
      </main>
    </Shell>
  );
}

function Diff({ icon: Icon, text }: { icon: typeof BadgeCheck; text: string }) {
  return (
    <li className="flex gap-3 rounded-xl bg-surface p-4 ring-1 ring-border">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-4" />
      </span>
      <p className="text-sm leading-relaxed">{text}</p>
    </li>
  );
}
