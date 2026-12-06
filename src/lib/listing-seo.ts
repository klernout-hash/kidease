/**
 * Per-listing title, description, Open Graph, and schema.org JSON-LD.
 * Fail closed: no invented name, area, ratings, or reviews.
 * Relative .ts imports so Node tests can load this file.
 */

import { confirmedFeeProgramBadge, confirmedStoredFeeProgram } from "./fee-program.ts";
import { decodeHtml } from "./html-text.ts";
import { listingAgesConfirmed } from "./listing-ages.ts";
import { standardAgeLabelsForListing } from "./standard-age-groups.ts";
import { classifyFacilityType, facilityTypeSeoKind } from "./facility-type.ts";
import { cityHubCityName, cityHubDefForPlace, cityHubUrl } from "./city-hubs.ts";
import { normalizeListingSlug } from "./listing-slug.ts";
import { breadcrumbJsonLd, breadcrumbJsonLdScript, escapeJsonForScript } from "./page-seo.ts";
import { isMissingCatalogueBuilding } from "./catalogue-buildings.ts";
import { isUnflaggedSharedFallbackSrc } from "./photo-honesty.ts";
import { SITEMAP_ORIGIN, sitemapListingPath } from "./public-url.ts";
import { displayCentreName } from "./utils.ts";
import type { Daycare } from "./types.ts";

/** Official storefront or https media only. Placeholders and street-view stock stay out of OG.
 *  Winnipeg `/photos/wpg/` rows are street stock — they stay out, so many WPG listings
 *  fall back to the default og.jpg until an official building photo exists. */
function isSeoPhoto(src?: string | null) {
  const p = String(src || "").trim();
  if (!p) return false;
  if (p.includes("placeholder") || p.includes("-logo") || p.includes("/photos/wpg/")) return false;
  if (isUnflaggedSharedFallbackSrc(p)) return false;
  if (p.startsWith("/photos/buildings/")) return !isMissingCatalogueBuilding(p);
  if (p.startsWith("https://")) return true;
  return false;
}

export const LISTING_SEO_ORIGIN = SITEMAP_ORIGIN;
/** Catalogue photos are served here. www.kidease.ca/photos 404s. */
export const LISTING_MEDIA_ORIGIN = "https://media.kidease.ca";
const DEFAULT_OG_IMAGE = `${SITEMAP_ORIGIN}/og.jpg`;

export type ListingSeoLocale = "en" | "fr";

export type ListingSeoSource = {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  nameFr?: string | null;
  city?: string | null;
  province?: string | null;
  address?: string | null;
  postalCode?: string | null;
  phone?: string | null;
  agesKnown?: boolean | null;
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
  photos?: string[] | null;
  amenities?: string | null;
  feeProgram?: string | null;
  description?: string | null;
  descriptionFr?: string | null;
  hours?: string | null;
  hoursFr?: string | null;
  /** Store-review demo. Direct slug only. */
  noindex?: boolean | null;
  /** Home daycare whose street stays off this page. */
  addressProtected?: boolean | null;
  facilityType?: string | null;
  /**
   * The listing as the page first draws it (already sealed for this viewer), and whether
   * the centre has joined KidEase. `joined` is null when the server could not tell in time.
   */
  preview?: Daycare | null;
  publicMapPoint?: { lat: number; lng: number; radiusM: number | null } | null;
  joined?: boolean | null;
};

export type ListingSeoMeta = {
  title: string;
  description: string;
  url: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: "place";
};

function clean(value: string | null | undefined) {
  return decodeHtml(value)
    .replace(/\bCetnres\b/g, "Centres")
    .replace(/\bCetnre\b/g, "Centre")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function agesKnown(src: ListingSeoSource) {
  return listingAgesConfirmed(src);
}

function feeProgramPhrase(src: ListingSeoSource, locale: ListingSeoLocale) {
  if (confirmedStoredFeeProgram(src) === "mb-10-day") {
    return locale === "fr"
      ? " Programme financé du Manitoba, tarif parental maximal réglementé de 10 $ par jour."
      : " Manitoba funded fee program, maximum regulated parent fee $10 a day.";
  }
  const pill = confirmedFeeProgramBadge(src);
  if (pill === "badgeTen") {
    return locale === "fr"
      ? " Tarif parental de 10 $ par jour pour les âges visés par la province."
      : " Parent fee is $10 a day for the ages this province covers.";
  }
  if (pill === "badgeQc965") {
    return locale === "fr"
      ? " Service de garde subventionné du Québec. Contribution réduite de 9,65 $ par jour en 2026."
      : " Quebec subsidized child care. The 2026 reduced contribution is $9.65 a day.";
  }
  if (pill === "badgeReduced" && String(src.province || "").trim().toUpperCase() === "BC") {
    return locale === "fr"
      ? " Participe à l’Initiative de réduction des frais de garde (CCFRI) de la Colombie-Britannique. Ce n’est pas 10 $ par jour."
      : " Takes part in British Columbia’s Child Care Fee Reduction Initiative (CCFRI). This is not $10 a day.";
  }
  if (pill === "badgeReduced") {
    return locale === "fr"
      ? " Réduction territoriale des frais. 10 $ par jour est une moyenne ici, pas un plafond."
      : " Territorial fee reduction. $10 a day is an average here, not a cap.";
  }
  return "";
}

function agePhrase(src: ListingSeoSource, locale: ListingSeoLocale) {
  if (!agesKnown(src)) return "";
  return standardAgeLabelsForListing(
    { agesKnown: true, ageMinMonths: Number(src.ageMinMonths), ageMaxMonths: Number(src.ageMaxMonths) },
    locale,
  ).join(", ");
}

export function listingCanonicalUrl(slug: string | null | undefined) {
  const cleanSlug = normalizeListingSlug(slug);
  if (!cleanSlug) return "";
  return `${SITEMAP_ORIGIN}${sitemapListingPath(encodeURIComponent(cleanSlug))}`;
}

export function listingDisplayName(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  return displayCentreName(locale === "fr" ? src.nameFr || src.name : src.name);
}

export function listingAreaLine(src: ListingSeoSource) {
  const city = clean(src.city);
  const province = clean(src.province).toUpperCase();
  if (city && province) return `${city}, ${province}`;
  return city || province;
}

/** Absolute og:image. Catalogue paths use media.kidease.ca. Missing photos stay on the branded card. */
export function listingOpenGraphImage(src: ListingSeoSource) {
  const photo = (src.photos ?? []).find((p) => isSeoPhoto(p));
  if (!photo) return DEFAULT_OG_IMAGE;
  if (photo.startsWith("/photos/")) return `${LISTING_MEDIA_ORIGIN}${photo}`;
  if (photo.startsWith("https://")) {
    try {
      const url = new URL(photo);
      const host = url.hostname.toLowerCase();
      if (host.endsWith(".r2.dev") && url.pathname.startsWith("/photos/")) {
        return `${LISTING_MEDIA_ORIGIN}${url.pathname}`;
      }
      if (host === "media.kidease.ca" || host === "www.kidease.ca") return url.origin + url.pathname;
    } catch {
      return DEFAULT_OG_IMAGE;
    }
    return photo;
  }
  if (photo.startsWith("/")) return `${SITEMAP_ORIGIN}${photo}`;
  return DEFAULT_OG_IMAGE;
}

function listingOgImage(src: ListingSeoSource) {
  return listingOpenGraphImage(src);
}

/** Google shows about 60 characters. Stay at or under this. */
export const LISTING_TITLE_MAX = 65;

/** Keep the name. Add later bits only while the title still fits. */
export function fitListingTitle(segments: readonly string[], max = LISTING_TITLE_MAX): string {
  const tail = " · KidEase";
  const room = max - tail.length;
  let head = "";
  for (const segment of segments) {
    const bit = segment.trim();
    if (!bit) continue;
    const next = head ? `${head} · ${bit}` : bit;
    if (next.length <= room) head = next;
  }
  if (!head) return "KidEase";
  if (head.length > room) head = head.slice(0, room).trimEnd();
  return `${head}${tail}`;
}

/**
 * Unique listing title. Fail closed to empty when name is missing —
 * callers must not invent a centre. Ages stay in the meta description
 * when they do not fit in this short title.
 */
export function listingPageTitle(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const name = listingDisplayName(src, locale);
  if (!name) return "";
  const area = listingAreaLine(src);
  const ages = agePhrase(src, locale);
  if (locale === "fr" && area) return fitListingTitle([`${name} à ${area}`, ages]);
  return fitListingTitle([name, area, ages]);
}

export function listingMetaDescription(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const name = listingDisplayName(src, locale);
  if (!name) return "";
  const area = listingAreaLine(src);
  const ages = agePhrase(src, locale);
  const type = classifyFacilityType({
    amenities: src.amenities,
    name: src.name,
    facilityType: src.facilityType,
  }).type;
  const kind = facilityTypeSeoKind(type, locale);
  const program = feeProgramPhrase(src, locale);
  if (locale === "fr") {
    const where = area ? ` à ${area}` : "";
    const ageBit = ages ? ` ${ages}.` : "";
    return `${kind} chez ${name}${where}.${ageBit}${program} Consultez les heures et les places sur KidEase.`;
  }
  const where = area ? ` in ${area}` : "";
  const ageBit = ages ? ` ${ages}.` : "";
  return `${kind} at ${name}${where}.${ageBit}${program} See hours and spots on KidEase.`;
}

export function listingSeoMeta(src: ListingSeoSource, locale: ListingSeoLocale = "en"): ListingSeoMeta | null {
  const title = listingPageTitle(src, locale);
  const description = listingMetaDescription(src, locale);
  const url = listingCanonicalUrl(src.slug);
  if (!title || !description || !url) return null;
  return {
    title,
    description,
    url,
    ogTitle: title,
    ogDescription: description,
    ogImage: listingOgImage(src),
    ogType: "place",
  };
}

export function listingSeoHeadTags(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const meta = listingSeoMeta(src, locale);
  if (!meta) return [];
  return [
    { title: meta.title },
    { name: "description", content: meta.description },
    { property: "og:title", content: meta.ogTitle },
    { property: "og:description", content: meta.ogDescription },
    { property: "og:type", content: meta.ogType },
    { property: "og:url", content: meta.url },
    { property: "og:image", content: meta.ogImage },
    { property: "og:site_name", content: "KidEase" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: meta.ogTitle },
    { name: "twitter:description", content: meta.ogDescription },
    { name: "twitter:image", content: meta.ogImage },
    ...(src.noindex ? [{ name: "robots", content: "noindex, nofollow" }] : []),
  ];
}

function phoneIfReal(raw?: string | null) {
  const v = String(raw || "").trim();
  if (!v || v === "—" || v === "-") return "";
  if (/unknown/i.test(v)) return "";
  return v;
}

/**
 * schema.org ChildCare / LocalBusiness. Returns null when name, url, or
 * area/address is missing. Never emits aggregateRating or review.
 */
export function listingJsonLd(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const name = listingDisplayName(src, locale);
  const url = listingCanonicalUrl(src.slug);
  const city = clean(src.city);
  const province = clean(src.province).toUpperCase();
  const street = clean(src.address);
  const postal = clean(src.postalCode);
  if (!name || !url) return null;
  if (!city && !street) return null;

  const address: Record<string, string> = {
    "@type": "PostalAddress",
    addressCountry: "CA",
  };
  const hideStreet = src.addressProtected === true;
  if (street && !hideStreet) address.streetAddress = street;
  if (city) address.addressLocality = city;
  if (province) address.addressRegion = province;
  if (postal) address.postalCode = hideStreet ? postal.replace(/\s+/g, "").slice(0, 3) : postal;

  const type = classifyFacilityType({
    amenities: src.amenities,
    name: src.name,
    facilityType: src.facilityType,
  }).type;
  const node: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["ChildCare", "LocalBusiness"],
    name,
    url,
    address,
    description: facilityTypeSeoKind(type, locale),
  };
  const otherName = clean(locale === "fr" ? src.name : src.nameFr);
  if (otherName && otherName !== name) node.alternateName = otherName;
  const phone = phoneIfReal(src.phone);
  if (phone) node.telephone = phone;
  const image = listingOgImage(src);
  if (image !== DEFAULT_OG_IMAGE) node.image = image;
  return node;
}

export function listingJsonLdScript(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const node = listingJsonLd(src, locale);
  if (!node) return "";
  return escapeJsonForScript(JSON.stringify(node));
}

export function listingBreadcrumbItems(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  const name = listingDisplayName(src, locale);
  const url = listingCanonicalUrl(src.slug);
  if (!name || !url) return [];
  const items = [{ name: "KidEase", url: `${SITEMAP_ORIGIN}/` }];
  const hub = cityHubDefForPlace(src.city, src.province);
  if (hub) {
    items.push({
      name: locale === "fr" ? `Garderies à ${cityHubCityName(hub, "fr")}` : `Daycare in ${cityHubCityName(hub, "en")}`,
      url: cityHubUrl(hub.slug),
    });
  }
  items.push({ name, url });
  return items;
}

export function listingBreadcrumbJsonLd(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  return breadcrumbJsonLd(listingBreadcrumbItems(src, locale));
}

export function listingBreadcrumbJsonLdScript(src: ListingSeoSource, locale: ListingSeoLocale = "en") {
  return breadcrumbJsonLdScript(listingBreadcrumbItems(src, locale));
}
