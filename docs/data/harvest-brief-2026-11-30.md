# Harvest brief for the catalogue bot (2026-11-30)

Source: the 2026-11-30 coverage study (37,024 master rows, 26 shards). This brief tells the
harvesting bot what to fetch, how to match it, and what to hand back. Only government sources
count as official. CRRU figures are secondary and are never used to add or flag a row.

## Hard rules

1. **Never overwrite, shrink or reorder the master CSV.** Row count only goes up
   (`master_monotonic_baseline.json`: `min_rows` 37,024). Write new shard files or new rows; never
   rewrite an existing row's filled field.
2. **Add-only.** New rows only for facilities on an official licence list. Directories, 211,
   business licences, Yellow Pages, Chamber lists, hiring lists and operator websites never add a
   row. They may fill a blank contact field on a row that already exists.
3. **Blank fields only.** An enrichment value goes in only when the master field is empty.
   A conflict (master says X, the official file says Y) goes to a review CSV, never into the field.
4. **Never delete.** A closed, historic or duplicate row is reported in a review CSV. The app hides
   it with `listing_suppression` (migration 0239 and later); the master row stays.
5. **Fee and program flags are data, never text.** A `$10/day` or `CCFRI` word in `fees` is not a
   flag. Flags are delivered as listing-id lists (see Output).
6. Fetch politely: one request at a time per host, honour robots.txt, cache downloads, record the
   fetch time and URL for every file.

## Match rules (in this order)

1. **Official licence / program ID.** Normalise both sides: strip the province prefix (`MB-`,
   `QC-`, `ON-`), strip leading zeros, trim spaces. ON has both 5- and 7-digit forms of one licence.
   QC installation numbers: compare after zero-stripping. Never key on synthetic keys
   (`XX|Name|...`, 32-hex) or municipal IDs (`ON-00xxx` from city layers collide with real licences).
2. **Normalised name + postal code.** Fold accents, lower-case, drop punctuation and legal suffixes
   (inc, ltd, the), `center`→`centre`, `day care`→`daycare`.
3. **Normalised street address + postal code → manual review only.** 2,481 address+postal groups
   in the master hold different centres at the same address. Never auto-merge on address.

A row that matches on 2 or 3 but has a different official ID than the master row is a conflict:
review CSV, not a merge.

## Priorities

### 1. BC official $10 a Day list → flag (URGENT, parent-facing)

* List: https://gov.bc.ca/gov/content/family-social-supports/caring-for-young-children/running-daycare-preschool/10-a-day-childcarebc-centres/10-a-day-centres-list (about 324 entries on 2026-11-30).
* Match each entry to a BC master row with the rules above (facility ID from
  `childcare_locations.csv` first, then name + postal).
* Output `flags/bc_ten_a_day.csv` in the master folder: `listing_id,official_name,official_city,match_rule,source_url,fetched_at`.
  Unmatched entries go to `flags/bc_ten_a_day_unmatched.csv`.
* CCFRI: from `childcare_locations.csv` (https://catalogue.data.gov.bc.ca/dataset/4cc207cc-ff03-44f8-8c5f-415af5224646/resource/9a9f14e1-03ea-4a11-936a-6e77b15eeb39/download/childcare_locations.csv), the CCFRI participation column only → `flags/bc_ccfri.csv` (same columns). CCFRI shows "Reduced fees", never $10/day.
* Until these files exist the app shows **no** fee pill in BC. The master's
  "$10/day ChildCareBC (CCFRI authorized)" text on 5,671 rows is wrong and is not used.

### 2. ON October 2026 file → confirm historic suppressions

* File: https://data.ontario.ca/dataset/7efd8b4b-cc63-4337-a551-c940a346605b/resource/876d6b6a-784f-4d79-85f1-f0433e7e5e58/download/child_care_facilities_open_data_oct_2026.xlsx (Open Government Licence – Ontario; data dictionary on the dataset page).
* Filter on licence status. For every row in `docs/data/review/on-historic-review-2026-11-30.csv`
  fill `decision`: `keep` if the licence is active, `suppress:closed_or_historic` if not, with the
  file's status in `evidence_url`/notes. Expected: about 3,000 not active (official: 5,989 centres,
  154 agencies on 2025-03-31).
* `on-municipal-layer-review-2026-11-30.csv` (690 rows): `duplicate_of:<id>` where the provincial
  row exists, `suppress:non_registry_source` where the licence is not in the file.
* Language of service and CWELCC/operating options: blank-fill only, delivered as listing-id flag
  lists (`flags/on_cwelcc.csv`, `flags/on_french.csv`, `flags/on_extended_hours.csv`).

### 3. QC RSGE homes from the bureaux coordonnateurs

* Bureaux list: https://www.donneesquebec.ca/recherche/dataset/liste-des-bureaux-coordonnateurs-de-la-garde-educative-en-milieu-familial/resource/bc9dbf00-a697-4b58-bded-753f1b25335b (CC-BY 4.0).
* Gap: about 3,450 homes (12,209 official on 2025-03-31, 8,760 ours). Harvest only where a bureau
  or the Ministère publishes the home. Group each home under its bureau number.
* Installations: https://www.donneesquebec.ca/recherche/dataset/be36f85e-e419-4978-9c34-cb5795622595/resource/89af3537-4506-488c-8d0e-6d85b4033a0e/download/repertoire-installation.csv — match on installation number; the `subv` value sets CPE / GS / GNS. Never mark a GNS reduced-fee.

### 4. YT, NU and PE additions

* YT: https://yukon.ca/en/find-child-care — 63 centres and 15 family day homes; we have 3 (1 hidden as non-registry). Match on name + community.
* NU: regional PDFs on gov.nu.ca, e.g. https://www.gov.nu.ca/sites/default/files/documents/2024-05/Iqaluit_17-05-24.pdf (19 Iqaluit centres). Both current NU rows are hidden as non-registry.
* PE: https://princeedwardisland.ca/en/information/education-and-early-years/pei-early-learning-and-child-care-registry — replace the August 2020 PDF data; add school-age and family home centres. Designated Early Years Centres → `flags/pe_10_day.csv`.

### 5. AB Program_IDs

* Quarterly CSV: https://open.alberta.ca/dataset/e4ecb4fa-28b5-4abb-8c32-b2a76d2a6ee0/resource/57cb316f-95a8-4e07-8f2a-66a0f0630346/download/child-care-open-data-202609.csv
* Layer: https://geospatial.alberta.ca/titan/rest/services/ddidataops/child_care_program_lookup_tool/FeatureServer/0 (`query?where=1=1&outFields=*&f=json`, paginate).
* Backfill `Program_ID` into a new column for the 2,914 synthetic keys (`ab-overcount-review-2026-11-30.csv`). Rows with no Program_ID → `suppress:closed_or_historic` decision. Retype the 44 agencies typed as family homes.
* Extended_Hours_Indicator / Overnight_Care_Indicator / NonProfit_Flag → `flags/ab_extended_hours.csv`, `flags/ab_overnight.csv`, `flags/ab_non_profit.csv`.

### 6. MB and SK current search tools

* MB Child Care Search: https://www.gov.mb.ca/education/childcare/ — confirm `mb-overcount-review-2026-11-30.csv` (73 duplicate licences, 737 rows from the 2022 directory). Official 2024-25: 681 centres, 403 homes, 99 nursery schools. Funded centres → `flags/mb_10_day.csv`.
* SK finder: https://www.saskatchewan.ca/residents/family-and-social-support/child-care/find-a-child-care-provider-in-my-community — confirm `sk-overcount-review-2026-11-30.csv`. Official: 1,204 providers (June 2025). Regulated centres for children under 6 → `flags/sk_10_day.csv`.

### 7. NS and NB blank-field fill

* NS: https://data.novascotia.ca/api/views/3j9v-yimg/rows.csv?accessType=DOWNLOAD — match `facility_identifier` to our 7-digit licence. Blank-fill age flags, `prog_part_day`, `prog_school_age` (198 school-age), capacity.
* NB: https://gnb.socrata.com/api/views/q6ky-jc7a/rows.csv?accessType=DOWNLOAD — match `license_number`. Blank-fill infant/preschool/school-age capacity and `language_of_service`. `designated_facility=1` → `flags/nb_designated.csv` (no pill until the app adds an NB rule).

### Other provinces (lower priority)

NT (https://www.ece.gov.nt.ca/en/elcc/licensed-programs, CCFR flag), NL
(https://www.gov.nl.ca/education/childcare/registry/): name + community matching, flags only from
the official page.

## Output format the app import expects

1. **New or enriched facility rows**: CSV with the master header, in this column order:
   `facility_id,name,licence_number,facility_type,kidease_category,care_type,licence_category,program_model,street_address,city,province,postal_code,full_address,phone,email,website,licence_status,ages_served,capacity,fees,fee_unit,source_name,source_url,last_verified,notes,listing_id,photo_name_match,photo_filename,storefront_photo_url,original_photo_source_url,photo_source_page,photo_source_type,photo_sha256`.
   `facility_id` = `<PROV>|<official id>`; `licence_number` = the official ID (no synthetic keys
   for new rows); `source_name` / `source_url` = the official file; `last_verified` = fetch date.
   `fees` stays blank unless the official file states the parent fee. The app's importer
   (`npm run ops:seed-catalog` with `MASTER_CSV_PATH`, `src/lib/catalog-master-sync.ts`) reads
   `facility_id, name, licence_number, facility_type, street_address, city, province, postal_code,
   phone, email, website, care_type, licence_category, program_model, provider_type`.
   New rows go in new shard files (`parts/<PROV>_partN.csv`) plus an updated `PARTS_INDEX.csv`.
2. **Flags**: `flags/<name>.csv` in the master folder, columns
   `listing_id,official_id,official_name,match_rule,source_url,fetched_at`. One file per flag.
   `scripts/catalogue-truth/build_catalogue_truth.py` already reads `flags/bc_ten_a_day.csv` and
   `flags/bc_ccfri.csv` into `src/lib/data/subsidy-yes.json` (BC ids only). Other flag files need
   a small reader added in a follow-up PR before they show anywhere.
3. **Review decisions**: the `docs/data/review/*.csv` files with `decision` and `evidence_url`
   filled in. They become the data step of a new additive migration.
4. **A run report**: rows fetched per source, matched by rule (ID / name+postal / review), added,
   blank fields filled, conflicts, and the before/after master row count (must not go down).

## GHL exports

Province CSVs for GoHighLevel must leave out every listing id with an active row in
`listing_suppression` (start from `docs/data/review/suppressed-high-confidence-2026-11-30.csv`;
the admin page `/admin-listing-suppressions` shows the live list), and must not use government
inboxes (`childcare@gov.sk.ca`, `childcareconnect@gov.ab.ca`) or portal URLs as a centre's contact.
