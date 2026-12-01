const state = {
  prefs: null,
  ownedDaycareIds: [],
  familyChildren: [],
  fullChildren: [],
  healthRows: [],
  incoming: [],
  shareOwner: null,
  shareDaycare: null,
  queries: [],
};

export function setHealthRedactionDb(next) {
  state.prefs = next.prefs ?? null;
  state.ownedDaycareIds = next.ownedDaycareIds ?? [];
  state.familyChildren = next.familyChildren ?? [];
  state.fullChildren = next.fullChildren ?? [];
  state.healthRows = next.healthRows ?? [];
  state.incoming = next.incoming ?? [];
  state.shareOwner = next.shareOwner ?? null;
  state.shareDaycare = next.shareDaycare ?? null;
  state.queries = [];
}

export function healthRedactionQueries() {
  return state.queries;
}

function route(text) {
  const q = text.replace(/\s+/g, " ").trim();
  state.queries.push(q);
  if (q.includes("from second_factor_prefs")) return state.prefs ? [state.prefs] : [];
  if (q.includes("into second_factor_prefs")) return [];
  // Combined with #1207/#1208: request lists select a health_ok flag instead of allergies, and the
  // centre child file is read joined to the parent's share.
  if (q.includes("from bookings") && q.includes("health_ok")) return state.incoming;
  if (q.includes("from child_profile_shares") && q.includes("join children")) {
    return state.fullChildren.map((row) => ({ ...row, owner_id: state.shareOwner, share_daycare_id: state.shareDaycare }));
  }
  if (q.includes("as owner_id")) return state.healthRows;
  if (q.includes("from bookings") && (q.includes("allergies") || q.includes("epi_pen")))
    return state.incoming;
  if (q.includes("from children") && q.includes("id = any")) return state.fullChildren;
  if (q.includes("from children")) return state.familyChildren;
  if (q.includes("select 1 as ok") && q.includes("provider_daycares")) {
    return state.ownedDaycareIds.length ? [{ ok: 1 }] : [];
  }
  if (q.includes("from provider_daycares") && !q.includes("from bookings")) {
    return state.ownedDaycareIds.map((daycare_id) => ({ daycare_id, user_id: "staff" }));
  }
  if (q.includes("from centre_members") && !q.includes("from bookings")) return [];
  if (q.includes("into profiles")) return [];
  if (q.includes("from profiles") || q.includes("from profiles")) {
    return [
      {
        role: "parent",
        dismissed: false,
        selected_plan: null,
        selected_addons: null,
        stripe_subscription_status: null,
        featured_city_status: null,
        display_name: "Parent",
        phone: null,
        city: null,
      },
    ];
  }
  if (q.includes("shortlist_shares")) return [];
  if (q.includes("saved_daycares")) return [];
  if (q.includes("from bookings") && (q.includes("allergies") || q.includes("epi_pen")))
    return state.incoming;
  if (q.includes("from bookings")) return [];
  if (q.includes("from payments")) return [];
  if (q.includes("from messages")) return [{ n: 0 }];
  if (q.includes("child_profile_access")) return [];
  if (q.includes("safety_blocks")) return [];
  if (q.includes("from conversations")) return [];
  if (q.includes('from "user"') || q.includes("from user")) {
    return [
      { id: "parent-ada", email: "parent@example.test", name: "Parent", emailVerified: true },
    ];
  }
  if (q.includes("from account") || q.includes('from "account"')) return [];
  if (q.includes("from daycares")) return [];
  if (q.includes("daycare_views")) return [{ n: 0 }];
  if (q.includes("child_id")) return [];
  return [];
}

const sql = async (strings, ..._values) =>
  route(Array.isArray(strings) ? strings.join(" ") : String(strings));
sql.query = async (text) => route(String(text));

export async function getSql() {
  return sql;
}

export async function getSqlWithin() {
  return sql;
}

export const dbSource = "none";
