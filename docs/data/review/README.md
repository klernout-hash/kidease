# Catalogue review lists (2026-11-30)

Built by `scripts/catalogue-truth/build_catalogue_truth.py` from the master shards (read-only).
No contact data (phone, email) is in these files.

| File | Rows | What it is |
|---|---|---|
| `suppressed-high-confidence-2026-11-30.csv` | 488 | Rows hidden by migration `0239_listing_suppression.sql`. Audit list. |
| `on-historic-review-2026-11-30.csv` | 8,627 | Every ON provincial-registry row. Confirm licence status in the Oct-2026 file. Rows that share a street and postal code with another licence number are listed first. |
| `on-municipal-layer-review-2026-11-30.csv` | 690 | ON rows from Peel, Toronto, Niagara, Waterloo, Cornwall and Welland layers. |
| `ab-overcount-review-2026-11-30.csv` | 2,914 | AB rows with synthetic keys (backfill Program_ID) and agencies typed as family homes. |
| `mb-overcount-review-2026-11-30.csv` | 810 | MB duplicate licence numbers, the stale 2022 directory and careers/news-release rows. |
| `sk-overcount-review-2026-11-30.csv` | 1,423 | SK rows citing 211 next to the government finder, and synthetic keys. |
| `duplicates-medium-review-2026-11-30.csv` | 394 | Same name and postal code, but a different street, facility type or licence number. Often two real sites. |
| `placeholder-postal-review-2026-11-30.csv` | 72 | Repeating placeholder postal codes, or a first letter that does not match the province. |

Nothing in the review lists is hidden. Fill `decision` with one of:

* `keep`
* `suppress:closed_or_historic`, `suppress:non_registry_source`, `suppress:not_childcare`, `suppress:placeholder_postal`
* `duplicate_of:<listing_id that stays public>`
* `retype:<facility_type>` (AB agencies)

Add the official evidence URL in a new `evidence_url` column. A confirmed list becomes the data
step of a new additive migration (next unused number), in the same shape as 0239.

`check_against` keys:

| Key | Official source |
|---|---|
| `ON_OCT_2026_XLSX` | https://data.ontario.ca/dataset/7efd8b4b-cc63-4337-a551-c940a346605b/resource/876d6b6a-784f-4d79-85f1-f0433e7e5e58/download/child_care_facilities_open_data_oct_2026.xlsx |
| `AB_LOOKUP_LAYER` | https://geospatial.alberta.ca/titan/rest/services/ddidataops/child_care_program_lookup_tool/FeatureServer/0 |
| `MB_CHILD_CARE_SEARCH` | https://www.gov.mb.ca/education/childcare/ |
| `SK_FINDER` | https://www.saskatchewan.ca/residents/family-and-social-support/child-care/find-a-child-care-provider-in-my-community |
| `PROVINCE_REGISTRY` | The province's row in `docs/data/harvest-brief-2026-11-30.md` |
