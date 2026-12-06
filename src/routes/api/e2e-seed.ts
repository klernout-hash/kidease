import { createFileRoute } from "@tanstack/react-router";
import { e2eLoopbackFixtureRequest } from "@/lib/server/e2e-fixture.server";

/**
 * Loopback preview only. Creates a real parent or provider session that owns
 * a centre when asked. 404 unless E2E_ROLE_FIXTURE=1, the process is not a
 * deployment, and the connection was accepted on a loopback socket with no
 * proxy headers (see e2eLoopbackFixtureRequest). The role cookie is a separate
 * path and is ignored in production builds.
 */
const PASSWORD = "E2e-role-fixture-pass-1";

function emailFor(role: "parent" | "provider" | "staff" | "admin" | "government", paid: boolean, payments = false, fresh = "") {
  if (role === "admin") return "kyle@kidease.ca";
  if (role === "government") return "e2e-government@kidease.test";
  if (role === "staff") return "e2e-staff@kidease.test";
  const side = role === "provider" ? "provider" : "parent";
  // Payments e2e: its own QA (test-key) accounts, so is_test never leaks into other smoke runs.
  if (payments) return `e2e-${side}-pay@kidease.test`;
  // First-run e2e: a brand-new account per run.
  if (fresh) return `e2e-${side}-new-${fresh}@kidease.test`;
  return paid ? `e2e-${side}-paid@kidease.test` : `e2e-${side}@kidease.test`;
}

/** Payments e2e bills. Draft until the daycare taps Send. Amounts in cents. */
const PAY_BILLS = [
  { id: "e2e-bill-pad-ok", number: "KE-E2E-PAD-OK", cents: 120000, memo: "PAD success" },
  { id: "e2e-bill-pad-fail", number: "KE-E2E-PAD-FAIL", cents: 95000, memo: "PAD failure" },
  { id: "e2e-bill-card-3ds", number: "KE-E2E-CARD-3DS", cents: 87500, memo: "Card with 3D Secure" },
  { id: "e2e-bill-wallet", number: "KE-E2E-WALLET", cents: 64000, memo: "Wallet card" },
] as const;

async function seed(request: Request) {
  if (!e2eLoopbackFixtureRequest(request)) return new Response("Not found", { status: 404 });
  let body: { role?: string; paid?: boolean; ownSlug?: string; activity?: boolean; attention?: boolean; unlockHome?: boolean; paidBills?: boolean; engagement?: boolean; markFee?: boolean; resetOnboarding?: boolean; showcase?: boolean; theme?: string; locale?: string; payments?: boolean; fresh?: string; enrolled?: boolean; quickActions?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const role =
    body.role === "provider"
      ? "provider"
      : body.role === "staff"
        ? "staff"
        : body.role === "admin"
          ? "admin"
          : body.role === "government"
            ? "government"
            : "parent";
  const paid = Boolean(body.paid);
  const paidBills = Boolean(body.paidBills);
  const activity = Boolean(body.activity);
  const attention = Boolean(body.attention);
  const unlockHome = Boolean(body.unlockHome);
  const showcase = Boolean(body.showcase);
  const engagement = Boolean(body.engagement);
  const quickState = ["new", "existing", "tour", "offer", "message", "all"].find((state) => state === body.quickActions);
  const ownSlug = String(body.ownSlug || (quickState && role === "provider" ? `quick-${quickState}` : ""))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 80);
  const payments = Boolean(body.payments) && (role === "parent" || role === "provider");
  const fresh = String(body.fresh || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
  const email = emailFor(role, paid, payments, fresh || (quickState ? `quick${quickState}` : ""));
  const { auth } = await import("@/lib/auth/server");
  const headers = request.headers;
  let response = await auth.api.signUpEmail({
    body: {
      email,
      password: PASSWORD,
      name: role === "provider" ? "E2E Daycare" : role === "staff" ? "E2E Staff" : role === "admin" ? "Kyle" : role === "government" ? "E2E Government" : "E2E Parent",
    },
    headers,
    asResponse: true,
  });
  if (!response.ok) {
    response = await auth.api.signInEmail({
      body: { email, password: PASSWORD },
      headers,
      asResponse: true,
    });
    if (!response.ok) return response;
  }
  const { getSql } = await import("@/lib/db");
  const { flushSearchMemo } = await import("@/lib/server/search-memo");
  const sql = await getSql();
  const users = await sql<{ id: string }>`select id from "user" where lower(email) = lower(${email}) limit 1`;
  const userId = users[0]?.id;
  if (!userId) {
    return Response.json({ ok: false, error: "seed-user-missing" }, { status: 500 });
  }
  // India pilot (loopback only, and only while the India switch is on): a fake
  // India account. It gets no Canadian profile, centre or record.
  const india = (body as { india?: unknown; indiaTours?: unknown }).india;
  if (india !== undefined) {
    const { seedIndiaFixtureAccount } = await import("@/lib/server/india-fixture.server");
    const seeded = await seedIndiaFixtureAccount(sql, {
      userId,
      kind: india,
      tours: (body as { indiaTours?: unknown }).indiaTours,
    });
    if (!seeded) return new Response("Not found", { status: 404 });
    return response;
  }
  if (body.resetOnboarding) {
    await sql`delete from onboarding_progress where user_id = ${userId}`.catch(() => undefined);
  }
  await sql`
    insert into profiles (user_id, role) values (${userId}, ${role === "admin" ? "admin" : role === "staff" ? "provider" : role})
    on conflict (user_id) do update set role = ${role === "admin" ? "admin" : role === "staff" ? "provider" : role}
  `;
  // Dark-mode audit: a saved Appearance choice, like a person picking it in settings.
  if (body.theme === "light" || body.theme === "dark" || body.theme === "system") {
    await sql`update profiles set theme = ${body.theme}, theme_chosen_at = now() where user_id = ${userId}`;
  }
  // Saved language, so cross-desk checks can prove mail and alerts follow the recipient's language.
  {
    const { isShippedLocale } = await import("@/lib/languages");
    const wanted = String(body.locale || "").trim().toLowerCase();
    if (isShippedLocale(wanted)) {
      await sql`update profiles set locale = ${wanted}, locale_chosen = true where user_id = ${userId}`.catch(() => undefined);
    }
  }
  if (role === "government") {
    await sql`
      insert into government_orgs (id, name, province, demo)
      values ('e2e-gov-mb', 'E2E Province', 'MB', 0)
      on conflict (id) do nothing
    `;
    await sql`
      insert into government_members (user_id, org_id, status, read_only)
      values (${userId}, 'e2e-gov-mb', 'active', 1)
      on conflict (user_id) do update set status = 'active', org_id = 'e2e-gov-mb', revoked_at = null
    `;
  }
  if (role === "admin") {
    await sql`update "user" set "emailVerified" = true where id = ${userId}`.catch(() => undefined);
    await sql`
      update view_as_sessions
      set ended_at = now(), end_reason = 'e2e-clear'
      where admin_user_id = ${userId} and ended_at is null
    `.catch(() => undefined);
  }
  if (role === "parent" && paid) {
    await sql`
      update profiles
      set plus_status = 'active',
          plus_plan = 'plus',
          plus_interval = 'month',
          plus_subscription_id = 'sub_e2e_parent',
          plus_current_period_end = now() + interval '30 days'
      where user_id = ${userId}
    `;
  }
  if (role === "provider" && paid) {
    await sql`
      update profiles
      set stripe_subscription_status = 'active',
          selected_plan = 'pro',
          selected_interval = 'month',
          stripe_subscription_id = 'sub_e2e_provider',
          stripe_current_period_end = now() + interval '30 days'
      where user_id = ${userId}
    `;
  }
  if (role === "provider") {
    const slug = ownSlug || "e2e-centre";
    const daycareId = `e2e-${slug}`.slice(0, 40);
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos
      ) values (
        ${daycareId}, ${slug}, ${"E2E Centre"}, ${"Centre E2E"},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded for the preview smoke."}, ${"Créé pour l’essai."},
        ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.8951}, ${-97.1384},
        ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
        ${6}, ${72}, ${""}
      )
      on conflict (slug) do update set name = excluded.name
    `.catch(async () => {
      await sql`
        insert into daycares (
          id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
          address, city, province, postal_code, lat, lng, hours, hours_fr,
          age_min_months, age_max_months, photos
        ) values (
          ${daycareId}, ${slug}, ${"E2E Centre"}, ${"Centre E2E"},
          ${"Licensed centre"}, ${"Centre permis"},
          ${"Seeded for the preview smoke."}, ${"Créé pour l’essai."},
          ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
          ${49.8951}, ${-97.1384},
          ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
          ${6}, ${72}, ${""}
        )
        on conflict (id) do nothing
      `;
    });
    const rows = await sql<{ id: string }>`select id from daycares where slug = ${slug} limit 1`;
    const id = rows[0]?.id;
    if (id) {
      await sql`delete from provider_daycares where user_id = ${userId}`;
      await sql`insert into provider_daycares (user_id, daycare_id) values (${userId}, ${id}) on conflict do nothing`;
      if (body.markFee) {
        await sql`update daycares set infant_monthly = 900 where id = ${id}`;
      }
      if (activity) {
        await sql`
          update daycares
          set claimed_at = coalesce(claimed_at, now()),
              claim_status = 'approved',
              license_number = 'MB-100200',
              license_status = 'matched',
              registry_match_state = 'matched',
              license_verification_source = 'admin',
              listing_active = 1,
              visibility = 'public',
              is_test = 0,
              city = 'Winnipeg',
              province = 'MB'
          where id = ${id}
        `;
        flushSearchMemo();
      }
      if (showcase && id) {
        const now = new Date();
        const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const times = JSON.stringify([
          { date: day, time: "10:00" },
          { date: day, time: "16:00" },
        ]);
        const extras = [
          { extraId: "e2e-qa-centre", extraSlug: "e2e-qa-centre", extraName: "E2E QA Centre", live: 1 },
          { extraId: "e2e-north-centre", extraSlug: "e2e-north-centre", extraName: "E2E North Centre", live: 0 },
        ];
        for (const extra of extras) {
          await sql`
            insert into daycares (
              id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
              address, city, province, postal_code, lat, lng, hours, hours_fr,
              age_min_months, age_max_months, photos, listing_active, claim_status, is_test
            ) values (
              ${extra.extraId}, ${extra.extraSlug}, ${extra.extraName}, ${extra.extraName},
              ${"Licensed centre"}, ${"Centre permis"},
              ${"Seeded centre for the daycare desk."}, ${"Centre créé pour le bureau."},
              ${"2 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
              ${49.89}, ${-97.14},
              ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
              ${6}, ${72}, ${""}, ${extra.live}, ${"approved"}, ${0}
            )
            on conflict (slug) do update set
              name = excluded.name,
              listing_active = excluded.listing_active,
              claim_status = excluded.claim_status,
              is_test = 0
          `.catch(() => undefined);
          const owned = await sql<{ id: string }>`select id from daycares where slug = ${extra.extraSlug} limit 1`.catch(() => []);
          const ownedId = owned[0]?.id;
          if (ownedId) {
            await sql`insert into provider_daycares (user_id, daycare_id) values (${userId}, ${ownedId}) on conflict do nothing`.catch(() => undefined);
          }
        }
        const rooms = [
          { roomId: "e2e-room-infants", roomName: "Infants", facts: "kids:5,staff:2,cap:8,in-ratio", roster: "roster:18/24/6,door:2468,arrive:Noah O.|Toddlers|9:15,arrive:Emma S.|Toddlers|2 min away,arrive:Aria R.|Infants|9:20,arrive:Kai D.|Preschool|9:25" },
          { roomId: "e2e-room-toddlers", roomName: "Toddlers", facts: "kids:6,staff:2,cap:8,in-ratio", roster: "" },
          { roomId: "e2e-room-preschool", roomName: "Preschool", facts: "kids:7,staff:1,cap:8,in-ratio", roster: "" },
        ];
        await sql`
          update daycares
          set listing_active = 1,
              claim_status = 'approved',
              claimed_at = coalesce(claimed_at, now()),
              license_number = 'MB-100200',
              license_status = 'matched',
              is_test = 0
          where id = ${id}
        `.catch(() => undefined);
        await sql`
          update daycares
          set claimed_at = coalesce(claimed_at, now()),
              license_number = 'MB-100201',
              license_status = 'matched',
              is_test = 0
          where slug = 'e2e-qa-centre'
        `.catch(() => undefined);
        const roomCentres = [id, "e2e-qa-centre", "e2e-north-centre"];
        for (const centreId of roomCentres) {
          for (const [index, room] of rooms.entries()) {
            const spaceId = `${room.roomId}-${centreId}`.slice(0, 40);
            await sql`
              insert into listing_spaces (id, daycare_id, name, space_type, sort_order, amenities, accessibility)
              values (${spaceId}, ${centreId}, ${room.roomName}, ${"care"}, ${index}, ${room.facts}, ${room.roster})
              on conflict (id) do update set name = excluded.name, daycare_id = excluded.daycare_id, amenities = excluded.amenities, accessibility = excluded.accessibility
            `.catch(() => undefined);
          }
          // Fixture centres hold a photo of their own (the /photos/demo/ set counts as the centre's own on demo
          // and test centres). Collected /photos/buildings/ files no longer count toward the desk's photos or
          // the "at least 1 photo" approval check (Kyle, 5 Dec 2026).
          const photo = centreId === "e2e-qa-centre" ? "/photos/demo/daycare-05.webp" : centreId === "e2e-north-centre" ? "" : "/photos/demo/daycare-06.webp";
          await sql`update daycares set photos = ${photo} where id = ${centreId}`.catch(() => undefined);
        }
        await sql`
          insert into conversations (id, user_id, daycare_id, last_at)
          values (${"e2e-desk-convo"}, ${userId}, ${id}, now())
          on conflict (user_id, daycare_id) do nothing
        `.catch(() => undefined);
        const convos = await sql<{ id: string }>`
          select id from conversations where user_id = ${userId} and daycare_id = ${id} limit 1
        `.catch(() => [] as { id: string }[]);
        const convoId = convos[0]?.id;
        if (convoId) {
          await sql`
            insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, responded_at)
            values (${"e2e-desk-tour-am"}, ${convoId}, ${userId}, ${id}, ${"Patel family"}, ${times}, ${"accepted"}, now())
            on conflict (id) do update set preferred_times = excluded.preferred_times, status = 'accepted', child_name = excluded.child_name
          `.catch(() => undefined);
          const afternoon = JSON.stringify([{ date: day, time: "16:00" }]);
          await sql`
            insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, responded_at)
            values (${"e2e-desk-tour-pm"}, ${convoId}, ${userId}, ${id}, ${"Okafor family"}, ${afternoon}, ${"accepted"}, now())
            on conflict (id) do update set preferred_times = excluded.preferred_times, status = 'accepted', child_name = excluded.child_name
          `.catch(() => undefined);
          await sql`
            insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, parent_note)
            values (${"e2e-desk-tour-wait"}, ${convoId}, ${userId}, ${id}, ${"Chen family"}, ${times}, ${"pending"}, ${"Toddler"})
            on conflict (id) do update set status = 'pending', child_name = excluded.child_name
          `.catch(() => undefined);
          const qa = await sql<{ id: string }>`select id from daycares where slug = 'e2e-qa-centre' limit 1`.catch(() => []);
          const qaId = qa[0]?.id;
          if (qaId) {
            await sql`
              insert into conversations (id, user_id, daycare_id, last_at)
              values (${"e2e-list-convo"}, ${userId}, ${qaId}, now())
              on conflict (user_id, daycare_id) do nothing
            `.catch(() => undefined);
            const qaConvos = await sql<{ id: string }>`select id from conversations where user_id = ${userId} and daycare_id = ${qaId} limit 1`.catch(() => [] as { id: string }[]);
            const qaConvo = qaConvos[0]?.id;
            if (qaConvo) {
              const wednesday = JSON.stringify([{ date: day, time: "16:00" }]);
              await sql`
                insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, parent_note)
                values (${"e2e-list-tour-patel"}, ${convoId}, ${userId}, ${id}, ${"Patel family"}, ${times}, ${"pending"}, ${"Toddler"})
                on conflict (id) do update set status = 'pending', child_name = excluded.child_name, parent_note = 'Toddler'
              `.catch(() => undefined);
              await sql`
                insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, parent_note)
                values (${"e2e-list-tour-okafor"}, ${qaConvo}, ${userId}, ${qaId}, ${"Okafor family"}, ${wednesday}, ${"pending"}, ${"Infant"})
                on conflict (id) do update set status = 'pending', child_name = excluded.child_name, parent_note = 'Infant', daycare_id = excluded.daycare_id
              `.catch(() => undefined);
            }
          }
          await sql`
            update daycares
            set spots_toddler = 2, spots_preschool = 1, spots_infant = 0, spots_updated_at = now(), last_vacancy_updated_at = now()
            where id = ${id}
          `.catch(() => undefined);
          await sql`
            update daycares
            set spots_infant = 1, spots_toddler = 0, spots_updated_at = now(), last_vacancy_updated_at = now()
            where slug = 'e2e-qa-centre'
          `.catch(() => undefined);
        }
        const notes = [
          { leadId: "e2e-desk-licence", kind: "info", message: "11:30|Licence renewal" },
          { leadId: "e2e-desk-waitlist", kind: "waitlist", message: "1:00|Chen family" },
          { leadId: "e2e-desk-message", kind: "info", message: "2:30|Jordan R. sent a message" },
        ];
        for (const note of notes) {
          await sql`
            insert into lead_requests (id, kind, status, user_id, daycare_id, message)
            values (${note.leadId}, ${note.kind}, ${"requested"}, ${userId}, ${id}, ${note.message})
            on conflict (id) do update set message = excluded.message, kind = excluded.kind, status = 'requested'
          `.catch(() => undefined);
        }
      }
    }
  }
  if (role === "provider" && showcase) {
    // A claim this provider filed and KidEase has not decided yet. It meets the approval
    // minimum (photo, licence, fees, ages), so an admin can approve it and the claimant
    // gets the in-app notice and the approval email.
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos, claim_status, is_test, listing_active,
        license_number, license_status, license_expiry, license_verification_source,
        infant_monthly, toddler_monthly, preschool_monthly, staff_screening_attested
      ) values (
        ${"e2e-claim-centre"}, ${"e2e-claim-centre"}, ${"E2E Claim Centre"}, ${"Centre E2E à réclamer"},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded claim for the cross-desk checks."}, ${"Réclamation créée pour les essais."},
        ${"5 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.896}, ${-97.139},
        ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
        ${6}, ${72}, ${"/photos/demo/daycare-06.webp"}, ${"waiting"}, ${0}, ${1},
        ${"MB-CLAIM-1"}, ${"matched"}, ${"2028-12-31"}, ${"admin"},
        ${900}, ${850}, ${800}, ${1}
      )
      on conflict (id) do update set
        claim_status = 'waiting',
        claimed_at = null,
        -- Active but waiting: not live until approved (a waiting claim is never platform-live).
        listing_active = 1,
        is_test = 0,
        photos = excluded.photos,
        license_number = excluded.license_number,
        license_status = 'matched',
        license_expiry = excluded.license_expiry,
        infant_monthly = excluded.infant_monthly,
        toddler_monthly = excluded.toddler_monthly,
        preschool_monthly = excluded.preschool_monthly,
        license_verification_source = excluded.license_verification_source,
        staff_screening_attested = 1
    `.catch(() => undefined);
    await sql`
      insert into listing_claims (id, daycare_id, user_id, code, status, review_note, created_at)
      values (${"e2e-claim-centre-claim"}, ${"e2e-claim-centre"}, ${userId}, ${"e2e-claim"}, ${"pending"}, ${"claim|Licence number matches"}, now() - interval '1 hour')
      on conflict (id) do update set status = 'pending', user_id = excluded.user_id, reviewed_at = null
    `.catch(() => undefined);
  }
  if (role === "parent" && showcase) {
    await sql`
      insert into children (id, user_id, name, birthdate)
      values (${`e2e-child-${userId}`.slice(0, 40)}, ${userId}, ${"Leo Parent"}, ${"2023-04-01"})
      on conflict (id) do update set name = excluded.name, user_id = excluded.user_id
    `.catch(() => undefined);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tourDay = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    const tourTimes = JSON.stringify([{ date: tourDay, time: "10:00" }]);
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos, listing_active, claim_status, is_test
      ) values (
        ${"e2e-qa-centre"}, ${"e2e-qa-centre"}, ${"E2E QA Centre"}, ${"E2E QA Centre"},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded centre for the parent tour card."}, ${"Centre créé pour la visite."},
        ${"2 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.89}, ${-97.14},
        ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
        ${6}, ${72}, ${"/photos/demo/daycare-05.webp"}, ${1}, ${"approved"}, ${0}
      )
      on conflict (slug) do update set photos = excluded.photos, is_test = 0, claim_status = 'approved'
    `.catch(() => undefined);
    const tourCentre = await sql<{ id: string }>`select id from daycares where slug = 'e2e-centre' or slug = 'e2e-qa-centre' order by slug limit 1`.catch(() => []);
    const tourCentreId = tourCentre[0]?.id;
    if (tourCentreId) {
      await sql`
        insert into conversations (id, user_id, daycare_id, last_at)
        values (${"e2e-parent-tour-convo"}, ${userId}, ${tourCentreId}, now())
        on conflict (user_id, daycare_id) do nothing
      `.catch(() => undefined);
      const parentConvos = await sql<{ id: string }>`
        select id from conversations where user_id = ${userId} and daycare_id = ${tourCentreId} limit 1
      `.catch(() => [] as { id: string }[]);
      const parentConvo = parentConvos[0]?.id;
      if (parentConvo) {
        await sql`
          insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, responded_at)
          values (${"e2e-parent-tour"}, ${parentConvo}, ${userId}, ${tourCentreId}, ${"Leo Parent"}, ${tourTimes}, ${"accepted"}, now())
          on conflict (id) do update set preferred_times = excluded.preferred_times, status = 'accepted', user_id = excluded.user_id, daycare_id = excluded.daycare_id
        `.catch(() => undefined);
        await sql`
          insert into tour_requests (id, conversation_id, user_id, daycare_id, child_name, preferred_times, status, parent_note)
          values (${"e2e-cross-tour"}, ${parentConvo}, ${userId}, ${tourCentreId}, ${"Leo Parent"}, ${tourTimes}, ${"pending"}, ${"Toddler"})
          on conflict (id) do update set
            status = case when tour_requests.status = 'accepted' then tour_requests.status else 'pending' end,
            user_id = excluded.user_id,
            daycare_id = excluded.daycare_id,
            child_name = excluded.child_name
        `;
        await sql`
          insert into messages (id, conversation_id, sender, body, kind)
          values (${"e2e-cross-msg"}, ${parentConvo}, ${"parent"}, ${"Tour request for Leo"}, ${"chat"})
          on conflict (id) do nothing
        `.catch(() => undefined);
        // Call notes (Kyle, Dec 2 2026): one missed and one finished call, so the thread shows both
        // lines. Dated before the other messages and written as the app speaking, so no preview,
        // unread count or bell changes.
        for (const note of [
          { id: "e2e-call-missed", body: "Missed voice call", daysAgo: 3 },
          { id: "e2e-call-done", body: "Voice call, 4 min", daysAgo: 2 },
        ]) {
          await sql`
            insert into messages (id, conversation_id, sender, body, kind, created_at)
            values (${note.id}, ${parentConvo}, ${"system"}, ${note.body}, ${"call_note"}, now() - make_interval(days => ${note.daysAgo}))
            on conflict (id) do nothing
          `.catch(() => undefined);
        }
        await sql`
          insert into lead_requests (id, kind, status, user_id, daycare_id, message)
          values (${"e2e-cross-lead"}, ${"waitlist"}, ${"requested"}, ${userId}, ${tourCentreId}, ${"10:00|Leo Parent tour"})
          on conflict (id) do update set status = 'requested', message = excluded.message
        `.catch(() => undefined);
      }
    }
    // Leo is enrolled at E2E Centre (the staff fixture's centre), so a staff check-in has a child
    // to check in, and the parent follows E2E Centre, so an open spot there reaches them.
    const home = await sql<{ id: string }>`select id from daycares where slug = 'e2e-centre' limit 1`.catch(() => []);
    const homeCentreId = home[0]?.id;
    if (homeCentreId) {
      await sql`
        insert into bookings (
          id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount
        ) values (
          ${"e2e-enrolled-leo"}, ${userId}, ${homeCentreId}, ${`e2e-child-${userId}`.slice(0, 40)},
          ${"2026-09"}, ${"full"}, ${"toddler"}, ${"active"}, ${0}
        )
        on conflict (id) do update set
          user_id = excluded.user_id,
          daycare_id = excluded.daycare_id,
          child_id = excluded.child_id,
          status = 'active'
      `.catch(() => undefined);
      await sql`
        delete from child_check_events where booking_id = ${"e2e-enrolled-leo"}
      `.catch(() => undefined);
      for (const followed of [homeCentreId, "e2e-qa-centre"]) {
        await sql`
          insert into saved_daycares (user_id, daycare_id) values (${userId}, ${followed})
          on conflict do nothing
        `.catch(() => undefined);
      }
    }
  }
  if (payments) {
    // Test-key routing: a QA payer and a QA centre. Never a live charge.
    await sql`update profiles set is_test = 1 where user_id = ${userId}`.catch(() => undefined);
  }
  if (body.enrolled && role === "provider") {
    // Offline e2e: one enrolled child of e2e-parent at this provider's centre, for the door roster.
    const centreRows = await sql<{ id: string }>`
      select daycare_id as id from provider_daycares where user_id = ${userId} order by daycare_id limit 1
    `.catch(() => [] as { id: string }[]);
    const parents = await sql<{ id: string }>`
      select id from "user" where lower(email) = 'e2e-parent@kidease.test' limit 1
    `.catch(() => [] as { id: string }[]);
    const centreId = centreRows[0]?.id;
    const parentId = parents[0]?.id;
    if (centreId && parentId) {
      await sql`
        insert into children (id, user_id, name, birthdate)
        values (${"e2e-day-child"}, ${parentId}, ${"Noor Day"}, ${"2023-03-01"})
        on conflict (id) do update set user_id = excluded.user_id, name = excluded.name
      `.catch(() => undefined);
      await sql`delete from child_check_events where booking_id = ${"e2e-day-booking"}`.catch(() => undefined);
      await sql`
        insert into bookings (id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount)
        values (${"e2e-day-booking"}, ${parentId}, ${centreId}, ${"e2e-day-child"}, ${"2026-09"}, ${"full"}, ${"toddler"}, ${"active"}, ${1100})
        on conflict (id) do update set user_id = excluded.user_id, daycare_id = excluded.daycare_id, child_id = excluded.child_id, status = 'active'
      `.catch(() => undefined);
      await sql`
        insert into conversations (id, user_id, daycare_id, last_at)
        values (${"e2e-day-convo"}, ${parentId}, ${centreId}, now())
        on conflict (user_id, daycare_id) do nothing
      `.catch(() => undefined);
      await sql`
        insert into messages (id, conversation_id, sender, body, kind)
        select ${"e2e-day-msg"}, c.id, ${"provider"}, ${"Noor had a great morning."}, ${"chat"}
        from conversations c where c.user_id = ${parentId} and c.daycare_id = ${centreId}
        on conflict (id) do nothing
      `.catch(() => undefined);
    }
  }
  if (payments && role === "provider") {
    const centreRows = await sql<{ id: string }>`
      select d.id from provider_daycares p join daycares d on d.id = p.daycare_id
      where p.user_id = ${userId} order by d.id limit 1
    `.catch(() => [] as { id: string }[]);
    const centreId = centreRows[0]?.id;
    const parents = await sql<{ id: string }>`
      select id from "user" where lower(email) = 'e2e-parent-pay@kidease.test' limit 1
    `.catch(() => [] as { id: string }[]);
    const parentId = parents[0]?.id;
    if (centreId && parentId) {
      await sql`
        update daycares set is_test = 1, listing_active = 1, claim_status = 'approved', claimed_at = coalesce(claimed_at, now())
        where id = ${centreId}
      `.catch(() => undefined);
      // Payouts setup starts from scratch every run.
      await sql`delete from stripe_accounts where daycare_id = ${centreId}`.catch(() => undefined);
      await sql`delete from parent_pay_prefs where daycare_id = ${centreId}`.catch(() => undefined);
      await sql`update profiles set stripe_customer_id = null where user_id = ${parentId}`.catch(() => undefined);
      await sql`
        insert into children (id, user_id, name, birthdate)
        values (${"e2e-pay-child"}, ${parentId}, ${"Mia Pay"}, ${"2023-02-01"})
        on conflict (id) do update set user_id = excluded.user_id, name = excluded.name
      `.catch(() => undefined);
      await sql`
        insert into bookings (id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount)
        values (${"e2e-pay-booking"}, ${parentId}, ${centreId}, ${"e2e-pay-child"}, ${"2026-09"}, ${"full"}, ${"toddler"}, ${"active"}, ${1200})
        on conflict (id) do update set user_id = excluded.user_id, daycare_id = excluded.daycare_id, status = 'active'
      `.catch(async () => {
        await sql`
          insert into bookings (id, user_id, daycare_id, start_month, schedule, age_group, status, monthly_amount)
          values (${"e2e-pay-booking"}, ${parentId}, ${centreId}, ${"2026-09"}, ${"full"}, ${"toddler"}, ${"active"}, ${1200})
          on conflict (id) do update set user_id = excluded.user_id, daycare_id = excluded.daycare_id, status = 'active'
        `.catch(() => undefined);
      });
      await sql`
        insert into conversations (id, user_id, daycare_id, last_at)
        values (${"e2e-pay-convo"}, ${parentId}, ${centreId}, now())
        on conflict (user_id, daycare_id) do nothing
      `.catch(() => undefined);
      for (const bill of PAY_BILLS) {
        await sql`delete from payments where invoice_id = ${bill.id}`.catch(() => undefined);
        await sql`delete from invoices where id = ${bill.id}`.catch(() => undefined);
        await sql`
          insert into invoices (
            id, number, booking_id, parent_user_id, daycare_id, child_id, period, status, currency,
            subtotal, platform_fee, total, amount_cents, platform_fee_cents, net_cents,
            due_at, issued_by, memo, created_by
          ) values (
            ${bill.id}, ${bill.number}, ${null}, ${parentId}, ${centreId}, ${"e2e-pay-child"},
            ${"2026-11"}, ${"draft"}, ${"cad"}, ${bill.cents / 100}, ${0}, ${bill.cents / 100},
            ${bill.cents}, ${0}, ${bill.cents}, ${null}, ${"provider"}, ${bill.memo}, ${userId}
          )
        `;
      }
    }
  }
  if (role === "parent" && unlockHome) {
    const homeId = "bc-423";
    const homeSlug = "buddies-on-7th-423";
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos, amenities, facility_type
      ) values (
        ${homeId}, ${homeSlug}, ${"Buddies On 7Th"}, ${"Buddies On 7Th"},
        ${"Licensed family child care"}, ${"Milieu familial permis"},
        ${"Family child care in Kimberley."}, ${"Milieu familial à Kimberley."},
        ${"469 7Th Ave"}, ${"Kimberley"}, ${"BC"}, ${"V1A 2W9"},
        ${49.694222}, ${-115.986222},
        ${"7:30 a.m. to 5:30 p.m."}, ${"7 h 30 a 17 h 30"},
        ${0}, ${60}, ${""}, ${"licensed,home"}, ${"family_home"}
      )
      on conflict (id) do nothing
    `.catch(() => undefined);
    await sql`
      insert into conversations (id, user_id, daycare_id, last_at)
      values (${"e2e-home-convo"}, ${userId}, ${homeId}, now())
      on conflict (user_id, daycare_id) do nothing
    `.catch(() => undefined);
    const convos = await sql<{ id: string }>`
      select id from conversations where user_id = ${userId} and daycare_id = ${homeId} limit 1
    `.catch(() => [] as { id: string }[]);
    const convoId = convos[0]?.id;
    if (convoId) {
      await sql`
        insert into tour_requests (id, conversation_id, user_id, daycare_id, preferred_times, status, window_id)
        values (${"e2e-home-tour"}, ${convoId}, ${userId}, ${homeId}, ${"Tue 10:00"}, ${"accepted"}, ${"e2e-home-slot"})
        on conflict (id) do update set status = 'accepted', user_id = excluded.user_id
      `.catch(async () => {
        await sql`
          insert into tour_requests (id, conversation_id, user_id, daycare_id, preferred_times, status)
          values (${"e2e-home-tour"}, ${convoId}, ${userId}, ${homeId}, ${"Tue 10:00"}, ${"accepted"})
          on conflict (id) do update set status = 'accepted', user_id = excluded.user_id
        `.catch(() => undefined);
      });
    }
  }
  if (role === "parent" && activity) {
    const slug = "e2e-centre";
    const daycareId = "e2e-e2e-centre".slice(0, 40);
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos
      ) values (
        ${daycareId}, ${slug}, ${"E2E Centre"}, ${"Centre E2E"},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded for the preview smoke."}, ${"Créé pour l’essai."},
        ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.8951}, ${-97.1384},
        ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
        ${6}, ${72}, ${""}
      )
      on conflict (slug) do nothing
    `.catch(() => undefined);
    const rows = await sql<{ id: string }>`select id from daycares where slug = ${slug} limit 1`;
    const id = rows[0]?.id;
    if (id) {
      await sql`
        insert into bookings (
          id, user_id, daycare_id, start_month, schedule, age_group, status, monthly_amount
        ) values (
          ${"e2e-parent-request"}, ${userId}, ${id}, ${"2026-10"}, ${"full"}, ${"toddler"}, ${"pending"}, ${0}
        )
        on conflict (id) do update set user_id = excluded.user_id, daycare_id = excluded.daycare_id
      `;
    }
  }
  if (attention && role === "parent") {
    const slug = "e2e-attn-centre";
    const seededId = "e2e-attn-centre";
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos
      ) values (
        ${seededId}, ${slug}, ${"E2E Attention Centre"}, ${"Centre attention E2E"},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded so attention badges have a request."}, ${"Créé pour les pastilles."},
        ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.8951}, ${-97.1384},
        ${"7:30 a.m. to 5:30 p.m."}, ${"7 h 30 a 17 h 30"},
        ${6}, ${72}, ${""}
      )
      on conflict (slug) do nothing
    `.catch(() => undefined);
    const rows = await sql<{ id: string }>`select id from daycares where slug = ${slug} limit 1`.catch(() => []);
    const daycareId = rows[0]?.id;
    if (daycareId) {
      await sql`
        insert into lead_requests (id, kind, status, user_id, daycare_id, message)
        values (${`e2e-attn-${userId}`.slice(0, 40)}, ${"tour"}, ${"requested"}, ${userId}, ${daycareId}, ${"E2E attention"})
        on conflict (id) do update set status = 'requested', user_id = excluded.user_id
      `.catch(() => undefined);
    }
  }
  if (engagement && role === "provider") {
    const parents = await sql<{ id: string }>`
      select id from "user" where lower(email) = 'e2e-parent@kidease.test' limit 1
    `;
    const parentId = parents[0]?.id;
    const centres = await sql<{ id: string }>`select id from daycares where slug = 'e2e-centre' limit 1`;
    const daycareId = centres[0]?.id;
    if (parentId && daycareId) {
      await sql`
        insert into centre_members (id, daycare_id, user_id, role, status)
        values ('e2e-eng-owner', ${daycareId}, ${userId}, 'owner', 'active')
        on conflict (id) do nothing
      `.catch(() => undefined);
      await sql`
        insert into conversations (id, user_id, daycare_id, last_at)
        values ('e2e-eng-thread', ${parentId}, ${daycareId}, now())
        on conflict (id) do nothing
      `;
      await sql`
        insert into messages (id, conversation_id, sender, body, kind)
        values ('e2e-eng-msg-parent', 'e2e-eng-thread', 'parent', 'Can we visit this week and bring the blue folder for the morning drop off?', 'chat')
        on conflict (id) do update set body = excluded.body
      `.catch(() => undefined);
      await sql`delete from conversation_reads where conversation_id = 'e2e-eng-thread'`.catch(() => undefined);
      await sql`
        update conversation_user_state set marked_unread = false
        where conversation_id = 'e2e-eng-thread'
      `.catch(() => undefined);
      await sql`
        insert into messages (id, conversation_id, sender, body, kind)
        values ('e2e-eng-msg-centre', 'e2e-eng-thread', 'provider', 'Tuesday at 10 still works.', 'chat')
        on conflict (id) do nothing
      `.catch(() => undefined);
      await sql`
        insert into message_push_state (message_id, recipient_user_id, state)
        values ('e2e-eng-msg-centre', ${parentId}, 'not_sent')
        on conflict (message_id, recipient_user_id) do nothing
      `.catch(() => undefined);
      await sql`
        insert into tour_requests (id, conversation_id, user_id, daycare_id, preferred_times, status)
        values ('e2e-eng-tour', 'e2e-eng-thread', ${parentId}, ${daycareId}, '[]', 'pending')
        on conflict (id) do update set status = 'pending'
      `.catch(() => undefined);
      await sql`
        insert into daycare_waitlist (id, daycare_id, user_id, age_group, status)
        values ('e2e-eng-spot', ${daycareId}, ${parentId}, 'toddler', 'waiting')
        on conflict (id) do update set status = 'waiting'
      `.catch(() => undefined);
      await sql`
        insert into daycares (
          id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
          address, city, province, postal_code, lat, lng, hours, hours_fr,
          age_min_months, age_max_months, photos
        ) values (
          'e2e-other-centre', 'e2e-other-centre', 'Other Centre', 'Autre centre',
          'Other', 'Autre', 'Not this provider.', 'Pas ce fournisseur.',
          '2 Side St', 'Winnipeg', 'MB', 'R3C 0A2',
          49.9, -97.1, '9–5', '9–17', 6, 72, ''
        )
        on conflict (slug) do nothing
      `.catch(() => undefined);
      await sql`
        insert into conversations (id, user_id, daycare_id, last_at)
        values ('e2e-other-thread', ${parentId}, 'e2e-other-centre', now())
        on conflict (id) do nothing
      `.catch(() => undefined);
      await sql`
        insert into messages (id, conversation_id, sender, body, kind)
        values ('e2e-other-msg', 'e2e-other-thread', 'parent', 'Hidden other centre note', 'chat')
        on conflict (id) do nothing
      `.catch(() => undefined);
    }
  }
  await sql`
    update profiles set upgrade_card_dismissed_at = null where user_id = ${userId}
  `;
  if (activity) {
    await seedKidsWorldLive(sql);
    flushSearchMemo();
  }
  if (paidBills && (role === "parent" || role === "provider")) {
    await seedTaxReceiptFixtures(sql, userId, role);
  }
  if (role === "staff") {
    const slug = "e2e-centre";
    const daycareId = "e2e-e2e-centre".slice(0, 40);
    await sql`
      insert into daycares (
        id, slug, name, city, province, postal_code, lat, lng, age_min_months, age_max_months, photos
      ) values (
        ${daycareId}, ${slug}, ${"E2E Centre"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
        ${49.8951}, ${-97.1384}, ${6}, ${72}, ${""}
      )
      on conflict (slug) do update set name = excluded.name
    `.catch(() => undefined);
    const rows = await sql<{ id: string }>`select id from daycares where slug = ${slug} limit 1`.catch(() => []);
    const id = rows[0]?.id;
    if (id) {
      await sql`delete from provider_daycares where user_id = ${userId}`.catch(() => undefined);
      await sql`
        insert into centre_members (id, daycare_id, user_id, role, status)
        values ('e2e-staff-member', ${id}, ${userId}, 'staff', 'active')
        on conflict (id) do update set role = 'staff', status = 'active', user_id = ${userId}, daycare_id = ${id}
      `.catch(() => undefined);
    }
  }
  if (role !== "admin" && role !== "government") return response;
  const { stepUpSecret } = await import("@/lib/server/step-up-secret");
  const secret = stepUpSecret(process.env);
  if (!secret) return response;
  const { signTwoFactorCookie, TWO_FACTOR_SESSION_TTL_MS } = await import("@/lib/two-factor-cookie");
  const { TWO_FACTOR_COOKIE } = await import("@/lib/auth/cookies");
  const exp = Date.now() + TWO_FACTOR_SESSION_TTL_MS;
  const token = signTwoFactorCookie(userId, exp, secret);
  const cookieHeaders = new Headers(response.headers);
  cookieHeaders.append(
    "set-cookie",
    `${TWO_FACTOR_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(TWO_FACTOR_SESSION_TTL_MS / 1000)}`,
  );
  if (role === "admin" && showcase) {
    const queued = [
      { qid: "e2e-q-maple", slug: "e2e-q-maple", name: "Little Maple Early Learning", note: "claim|Licence number matches · 2 hr ago" },
      { qid: "e2e-q-password", slug: "e2e-q-password", name: "Parent can’t reset password", note: "support|Email bounced · 3 hr ago" },
      { qid: "e2e-q-photo", slug: "e2e-q-photo", name: "Listing photo reported", note: "flag|Northgate Home Daycare · 5 hr ago" },
      { qid: "e2e-q-prairie", slug: "e2e-q-prairie", name: "Prairie Sun Preschool", note: "claim|Licence mismatch · needs check" },
      { qid: "e2e-q-export", slug: "e2e-q-export", name: "Export my data · Parent", note: "data|Due in 3 days" },
      { qid: "e2e-q-fee", slug: "e2e-q-fee", name: "Fee dispute · Riverbend", note: "escalation|Waiting on centre · 1 day" },
      { qid: "e2e-q-river", slug: "e2e-q-river", name: "Riverbend Children’s Centre", note: "claim|New claim · today" },
      { qid: "e2e-q-mapleleaf", slug: "e2e-q-mapleleaf", name: "Maple Leaf Nursery School", note: "claim|Documents uploaded" },
      { qid: "e2e-q-kildonan", slug: "e2e-q-kildonan", name: "Kildonan Kids Co-op", note: "claim|Licence number matches" },
      { qid: "e2e-q-reminder", slug: "e2e-q-reminder", name: "Tour reminder didn’t send", note: "support|Waiting on parent" },
      { qid: "e2e-q-invoice", slug: "e2e-q-invoice", name: "Invoice copy requested", note: "support|Parent asked today" },
      { qid: "e2e-q-login", slug: "e2e-q-login", name: "Staff login locked", note: "support|Centre asked for help" },
      { qid: "e2e-q-hours", slug: "e2e-q-hours", name: "Listing hours disputed", note: "flag|Parent report" },
      { qid: "e2e-q-message", slug: "e2e-q-message", name: "Message not delivered", note: "data|Email bounced" },
    ];
    for (const row of queued) {
      await sql`
        insert into daycares (
          id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
          address, city, province, postal_code, lat, lng, hours, hours_fr,
          age_min_months, age_max_months, photos, claim_status, is_test, claimed_at,
          license_number, license_status, license_expiry
        ) values (
          ${row.qid}, ${row.slug}, ${row.name}, ${row.name},
          ${"Licensed centre"}, ${"Centre permis"},
          ${row.note}, ${row.note},
          ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
          ${49.89}, ${-97.14},
          ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
          ${6}, ${72}, ${"/photos/demo/daycare-06.webp"}, ${"waiting"}, ${0}, now(),
          ${`MB-Q-${row.qid}`}, ${"matched"}, ${"2028-12-31"}
        )
        on conflict (slug) do update set
          claim_status = 'waiting',
          name = excluded.name,
          description = excluded.description,
          is_test = 0,
          license_number = excluded.license_number,
          license_status = 'matched',
          license_expiry = excluded.license_expiry
      `.catch(() => undefined);
      await sql`
        insert into listing_claims (id, daycare_id, user_id, code, status, review_note, created_at)
        values (${`${row.qid}-claim`}, ${row.qid}, ${userId}, ${row.qid}, ${"pending"}, ${row.note}, now() - interval '2 hours')
        on conflict (id) do update set review_note = excluded.review_note, status = 'pending', daycare_id = excluded.daycare_id
      `.catch(() => undefined);
    }
    await sql`
      update listing_claims set created_at = now() - interval '1 day' where id = 'e2e-q-fee-claim'
    `.catch(() => undefined);
    await sql`update daycares set claim_status = 'approved' where slug = 'e2e-q-north'`.catch(() => undefined);
    // A claim is approved only with a licence document on file and an approved expiry date,
    // so the centre the admin approves in the cross-desk run has both. Test fixture, not a real licence.
    const e2eLicenceFile = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    await sql`
      update daycares
      set claim_status = 'waiting', license_status = 'matched', license_expiry = '2028-12-31',
          license_photo = coalesce(nullif(btrim(coalesce(license_photo, '')), ''), ${e2eLicenceFile})
      where slug = 'e2e-qa-centre'
    `.catch(() => undefined);
  }
  if (role === "government" && showcase) {
    const inspections = [
      { id: "e2e-insp-maple", name: "Little Maple Early Learning", area: "Osborne", day: "2026-10-12", outcome: "passed", licence: "MB-FIX-1" },
      { id: "e2e-insp-river", name: "Riverbend Children’s Centre", area: "St. Vital", day: "2026-12-04", outcome: "due", licence: "MB-FIX-2" },
      { id: "e2e-insp-north", name: "Northgate Home Daycare", area: "North End", day: "2026-11-02", outcome: "follow-up", licence: "MB-FIX-3" },
      { id: "e2e-insp-prairie", name: "Prairie Sun Preschool", area: "Transcona", day: "2026-09-28", outcome: "passed", licence: "MB-FIX-4" },
      { id: "e2e-insp-leaf", name: "Maple Leaf Nursery School", area: "Fort Garry", day: "2026-12-09", outcome: "scheduled", licence: "MB-FIX-5" },
      { id: "e2e-insp-kildonan", name: "Kildonan Kids Co-op", area: "Kildonan", day: "2026-08-30", outcome: "passed", licence: "MB-FIX-6" },
    ];
    const spotPlan = [
      { licence: "MB-FIX-1", infant: 8, toddler: 16, preschool: 20 },
      { licence: "MB-FIX-2", infant: 6, toddler: 16, preschool: 28 },
      { licence: "MB-FIX-3", infant: 5, toddler: 12, preschool: 18 },
      { licence: "MB-FIX-4", infant: 4, toddler: 8, preschool: 14 },
      { licence: "MB-FIX-5", infant: 4, toddler: 6, preschool: 12 },
      { licence: "MB-FIX-6", infant: 4, toddler: 6, preschool: 10 },
    ];
    for (const [index, row] of inspections.entries()) {
      const spots = spotPlan[index];
      await sql`
        insert into daycares (
          id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
          address, city, province, postal_code, lat, lng, hours, hours_fr,
          age_min_months, age_max_months, photos, license_number, license_status,
          spots_infant, spots_toddler, spots_preschool, spots_updated_at, last_vacancy_updated_at,
          is_test, claim_status
        ) values (
          ${row.id}, ${row.id}, ${row.name}, ${row.name},
          ${"Licensed centre"}, ${"Centre permis"},
          ${index === 0 ? "filled:682,569,539" : row.area}, ${row.area},
          ${"1 Main St"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
          ${49.89}, ${-97.14},
          ${"7:30 a.m. – 5:30 p.m."}, ${"7 h 30 – 17 h 30"},
          ${6}, ${72}, ${""}, ${row.licence}, ${"matched"},
          ${spots.infant}, ${spots.toddler}, ${spots.preschool}, now(), now(),
          ${0}, ${"approved"}
        )
        on conflict (slug) do update set
          name = excluded.name,
          license_number = excluded.license_number,
          spots_infant = excluded.spots_infant,
          spots_toddler = excluded.spots_toddler,
          spots_preschool = excluded.spots_preschool,
          spots_updated_at = now(),
          last_vacancy_updated_at = now(),
          is_test = 0
      `.catch(() => undefined);
      await sql`
        insert into listing_inspections (id, province, licence_number, inspected_on, outcome, summary, source_url)
        values (${row.id}, ${"MB"}, ${row.licence}, ${row.day}, ${row.outcome}, ${row.area}, ${`https://kidease.test/fixture/inspection/${row.id}`})
        on conflict (id) do update set outcome = excluded.outcome, summary = excluded.summary, inspected_on = excluded.inspected_on
      `.catch(() => undefined);
    }
  }
  if (quickState && (role === "parent" || role === "provider")) {
    const { seedQuickActions } = await import("@/lib/server/quick-actions-fixture.server");
    await seedQuickActions(sql, { userId, role, state: quickState, ownSlug });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: cookieHeaders });
}

/**
 * Loopback only, and only when the seed body asks for paidBills.
 * Two stored paid invoices (Ontario and Quebec) plus one unpaid bill that must stay off the receipt.
 */
async function seedTaxReceiptFixtures(
  sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>,
  userId: string,
  role: "parent" | "provider",
) {
  const centres = [
    {
      id: "e2e-tax-on",
      slug: "e2e-tax-on",
      name: "E2E Harbour",
      city: "Toronto",
      province: "ON",
      postal: "M5X 1A9",
      address: "100 King St",
      licence: "E2E-ON-100",
    },
    {
      id: "e2e-tax-qc",
      slug: "e2e-tax-qc",
      name: "E2E Garderie",
      city: "Montreal",
      province: "QC",
      postal: "H3C 0G7",
      address: "200 Rue Peel",
      licence: "E2E-QC-100",
    },
  ];
  for (const centre of centres) {
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos, license_number
      ) values (
        ${centre.id}, ${centre.slug}, ${centre.name}, ${centre.name},
        ${"Licensed centre"}, ${"Centre permis"},
        ${"Seeded so a tax receipt can use a paid bill."}, ${"Créé pour un reçu à partir d'une facture payée."},
        ${centre.address}, ${centre.city}, ${centre.province}, ${centre.postal},
        ${45.42}, ${-75.7},
        ${"7:30 a.m. to 5:30 p.m."}, ${"7 h 30 a 17 h 30"},
        ${6}, ${72}, ${""}, ${centre.licence}
      )
      on conflict (id) do update set
        province = excluded.province,
        city = excluded.city,
        address = excluded.address,
        postal_code = excluded.postal_code,
        license_number = excluded.license_number
    `;
    await sql`
      update daycares
      set is_test = 1, visibility = 'admin_only', listing_active = 0
      where id = ${centre.id}
    `.catch(() => undefined);
    if (role === "provider") {
      await sql`
        insert into provider_daycares (user_id, daycare_id)
        values (${userId}, ${centre.id})
        on conflict do nothing
      `;
    }
  }
  if (role !== "parent") return;
  await sql`
    insert into children (id, user_id, name, birthdate)
    values (${"e2e-tax-child"}, ${userId}, ${"Amina Parent"}, ${"2022-05-04"})
    on conflict (id) do update set user_id = excluded.user_id, name = excluded.name, birthdate = excluded.birthdate
  `;
  await sql`
    insert into bookings (
      id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount
    ) values (
      ${"e2e-tax-booking"}, ${userId}, ${"e2e-tax-on"}, ${"e2e-tax-child"},
      ${"2026-01"}, ${"full"}, ${"toddler"}, ${"active"}, ${0}
    )
    on conflict (id) do update set
      user_id = excluded.user_id,
      daycare_id = excluded.daycare_id,
      child_id = excluded.child_id,
      status = 'active'
  `;
  const bills = [
    { id: "e2e-tax-inv-on", number: "E2E-2026-ON", daycareId: "e2e-tax-on", period: "2026-03", paidAt: "2026-03-15T15:00:00.000Z", cents: 120000, dollars: 1200, status: "paid" },
    { id: "e2e-tax-inv-qc", number: "E2E-2026-QC", daycareId: "e2e-tax-qc", period: "2026-04", paidAt: "2026-04-02T15:00:00.000Z", cents: 80000, dollars: 800, status: "paid" },
    { id: "e2e-tax-inv-open", number: "E2E-2026-OPEN", daycareId: "e2e-tax-on", period: "2026-05", paidAt: null, cents: 99900, dollars: 999, status: "sent" },
  ];
  for (const bill of bills) {
    await sql`
      insert into invoices (
        id, number, booking_id, parent_user_id, daycare_id, child_id, period, status,
        currency, subtotal, platform_fee, total, amount_cents, paid_at
      ) values (
        ${bill.id}, ${bill.number}, ${"e2e-tax-booking"}, ${userId}, ${bill.daycareId}, ${"e2e-tax-child"},
        ${bill.period}, ${bill.status}, ${"cad"}, ${bill.dollars}, ${0}, ${bill.dollars}, ${bill.cents}, ${bill.paidAt}
      )
      on conflict (id) do update set
        status = excluded.status,
        amount_cents = excluded.amount_cents,
        total = excluded.total,
        paid_at = excluded.paid_at,
        parent_user_id = excluded.parent_user_id
    `;
  }
  for (const day of ["2026-04-02", "2026-04-03", "2026-04-04"]) {
    await sql`
      insert into attendance (id, daycare_id, child_name, parent_user_id, day, status)
      values (${`e2e-tax-day-${day}`}, ${"e2e-tax-qc"}, ${"Amina Parent"}, ${userId}, ${day}, ${"arrived"})
      on conflict (id) do nothing
    `.catch(() => undefined);
  }
  await sql`
    insert into lead_requests (id, kind, status, user_id, daycare_id, message, conversation_id)
    values (${"e2e-tax-lead"}, ${"waitlist"}, ${"requested"}, ${userId}, ${"e2e-tax-on"}, ${"We need a spot in March."}, ${null})
    on conflict (id) do update set status = 'requested', conversation_id = null, user_id = excluded.user_id
  `.catch(() => undefined);
}

/**
 * Preview stand-in for the production Edmonton listing. Facts are the published
 * street, hours, and parent fee from migration 0068. No invented postal, spots, or rating.
 */
async function seedKidsWorldLive(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>) {
  const id = "kids-world-daycare-kh2t";
  await sql`
    insert into daycares (
      id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
      address, city, province, postal_code, lat, lng, hours, hours_fr,
      age_min_months, age_max_months, photos, website,
      infant_monthly, toddler_monthly, preschool_monthly,
      rating_x10, review_count
    ) values (
      ${id}, ${id}, ${"Kids World Daycare"}, ${"Kids World Daycare"},
      ${""}, ${""}, ${""}, ${""},
      ${"11012 105 Avenue NW"}, ${"Edmonton"}, ${"AB"}, ${""},
      ${53.5483389}, ${-113.5107201},
      ${"7:00 a.m. – 5:30 p.m., Monday to Friday"},
      ${"7:00 a.m. – 5:30 p.m., Monday to Friday"},
      ${12}, ${60}, ${""}, ${"https://kidsworlddaycare.ca/"},
      ${326.25}, ${326.25}, ${326.25},
      ${0}, ${0}
    )
    on conflict (slug) do update set
      name = excluded.name,
      address = excluded.address,
      city = excluded.city,
      province = excluded.province,
      lat = excluded.lat,
      lng = excluded.lng,
      hours = excluded.hours,
      hours_fr = excluded.hours_fr,
      age_min_months = excluded.age_min_months,
      age_max_months = excluded.age_max_months,
      website = excluded.website,
      infant_monthly = excluded.infant_monthly,
      toddler_monthly = excluded.toddler_monthly,
      preschool_monthly = excluded.preschool_monthly,
      rating_x10 = excluded.rating_x10,
      review_count = excluded.review_count
  `;
  await sql`
    update daycares
    set claimed_at = coalesce(claimed_at, now()),
        claim_status = 'approved',
        license_number = '70051797',
        license_status = 'matched',
        registry_match_state = 'matched',
        license_verification_source = 'admin',
        listing_active = 1,
        visibility = 'public',
        is_test = 0,
        city = 'Edmonton',
        province = 'AB'
    where slug = ${id}
  `;
}

export const Route = createFileRoute("/api/e2e-seed")({
  server: {
    handlers: {
      GET: () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow" } }),
      POST: ({ request }) => seed(request),
    },
  },
});
