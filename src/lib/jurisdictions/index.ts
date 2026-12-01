/**
 * Jurisdiction framework. See docs/jurisdictions.md.
 * registry.ts  - one entry per country (CA live, IN draft behind FEATURE_JURISDICTION_IN)
 * resolve.ts   - which country's rules apply (user = residence, listing/booking = listing country)
 * market.ts    - market isolation (search, badges, checkout, email/SMS rules, market lock)
 * child-data.ts- childDataPolicy() for analytics, replay and ad/paid slots
 * launch.ts    - launch blockers (TODO_OWNER, draft text, payments)
 * legal-pages.ts - /legal/<country>/<doc> routing and page model (imports the packs)
 */
export * from "./types.ts";
export * from "./registry.ts";
export * from "./resolve.ts";
export * from "./market.ts";
export * from "./child-data.ts";
export * from "./launch.ts";
