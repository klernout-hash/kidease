/**
 * A tiny in-memory Stripe double for the payments e2e and unit tests.
 *
 * It answers only the REST calls KidEase makes for Connect payouts, bills,
 * Checkout, the wallet and 3D Secure. It never forwards anything to Stripe.
 * Every request must carry a test-shaped key (sk_test_); anything else is a
 * 401 and is counted in `refusedKeys`, so a test can prove no live key left
 * the server.
 *
 * Use in-process with setStripeFetchForTests(double.fetch), or over HTTP on
 * 127.0.0.1 with double.listen() and E2E_STRIPE_API_BASE (loopback e2e only).
 */
import { createServer } from "node:http";
import { createHmac } from "node:crypto";

/** Parse Stripe's form encoding (a[b][c]=v) back into nested objects. */
export function parseStripeForm(text) {
  const out = {};
  const params = new URLSearchParams(text || "");
  for (const [rawKey, value] of params) {
    const parts = rawKey.replace(/\]/g, "").split("[");
    let node = out;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (i === parts.length - 1) node[part] = value;
      else {
        if (typeof node[part] !== "object" || node[part] === null) node[part] = {};
        node = node[part];
      }
    }
  }
  return out;
}

function json(status, body) {
  return { status, body };
}

export function createStripeDouble(opts = {}) {
  const publicBase = () => opts.publicBase || state.base || "http://127.0.0.1";
  const state = {
    base: "",
    calls: [],
    refusedKeys: 0,
    accounts: new Map(),
    customers: new Map(),
    invoices: new Map(),
    sessions: new Map(),
    intents: new Map(),
    methods: [],
    seq: 0,
  };
  const next = (prefix) => `${prefix}_e2e${(state.seq += 1).toString(36)}`;

  function handle(method, rawPath, form, headers = {}) {
    const auth = String(headers.authorization || headers.Authorization || "");
    const path = rawPath.replace(/^\/v1/, "").split("?")[0];
    const query = Object.fromEntries(new URLSearchParams(rawPath.split("?")[1] || ""));
    const body = method === "GET" ? query : form;
    state.calls.push({ method, path, body, testKey: auth.startsWith("Bearer sk_test_") });
    if (!auth.startsWith("Bearer sk_test_")) {
      state.refusedKeys += 1;
      return json(401, { error: { type: "invalid_request_error", code: "test_double_test_key_only", message: "Test keys only." } });
    }
    if (opts.failAccounts && method === "POST" && path === "/accounts") {
      return json(400, { error: { type: "invalid_request_error", param: "controller" } });
    }
    let m;
    if (method === "POST" && path === "/accounts") {
      const id = next("acct");
      state.accounts.set(id, { id, object: "account", ...body });
      return json(200, { id, object: "account" });
    }
    if (method === "GET" && path === "/accounts") return json(200, { object: "list", data: [], has_more: false });
    if (method === "POST" && path === "/account_sessions") {
      return json(200, { object: "account_session", account: body.account, client_secret: `${next("accs")}_secret_double` });
    }
    if (method === "POST" && path === "/customers") {
      const id = next("cus");
      state.customers.set(id, { id, object: "customer", address: { country: "CA" }, invoice_settings: { default_payment_method: null } });
      return json(200, state.customers.get(id));
    }
    if ((m = path.match(/^\/customers\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      const row = state.customers.get(id) || { id, object: "customer", address: { country: "CA" }, invoice_settings: { default_payment_method: null } };
      if (method === "POST" && body.invoice_settings?.default_payment_method) {
        row.invoice_settings = { default_payment_method: body.invoice_settings.default_payment_method };
      }
      state.customers.set(id, row);
      return json(200, row);
    }
    if (method === "POST" && path === "/invoices") {
      const id = next("in");
      const billId = body.metadata?.bill_id || "";
      state.invoices.set(id, { id, object: "invoice", billId, body });
      return json(200, { id, object: "invoice", status: "draft" });
    }
    if (method === "POST" && path === "/invoiceitems") return json(200, { id: next("ii"), object: "invoiceitem" });
    if ((m = path.match(/^\/invoices\/([^/]+)\/finalize$/))) {
      const invoice = state.invoices.get(decodeURIComponent(m[1]));
      const pi = `pi_e2e_${(invoice?.billId || next("x")).replace(/[^a-z0-9]/gi, "_")}`;
      state.intents.set(pi, { id: pi, status: "requires_payment_method", client_secret: `${pi}_secret_double` });
      if (invoice) invoice.paymentIntent = pi;
      return json(200, { id: invoice?.id, object: "invoice", status: "open", payment_intent: pi });
    }
    if ((m = path.match(/^\/payment_intents\/([^/]+)$/))) {
      const id = decodeURIComponent(m[1]);
      const row = state.intents.get(id) || { id, status: "requires_payment_method", client_secret: `${id}_secret_double` };
      return json(200, { object: "payment_intent", ...row });
    }
    if (method === "POST" && path === "/setup_intents") {
      const id = next("seti");
      return json(200, { id, object: "setup_intent", client_secret: `${id}_secret_double`, status: "requires_payment_method" });
    }
    if (method === "GET" && path === "/setup_intents") return json(200, { object: "list", data: [], has_more: false });
    if (method === "GET" && path === "/payment_methods") {
      const type = body.type || "card";
      const data = state.methods.filter((row) => row.type === type && (!body.customer || row.customer === body.customer));
      return json(200, { object: "list", data, has_more: false });
    }
    if ((m = path.match(/^\/payment_methods\/([^/]+)$/))) {
      const row = state.methods.find((item) => item.id === decodeURIComponent(m[1]));
      return row ? json(200, row) : json(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
    }
    if (method === "POST" && path === "/checkout/sessions") {
      const id = next("cs_test");
      const amount = Number(body.line_items?.["0"]?.price_data?.unit_amount || 0);
      const row = {
        id,
        object: "checkout.session",
        url: `${publicBase()}/checkout/${id}`,
        payment_status: "unpaid",
        status: "open",
        livemode: false,
        currency: "cad",
        amount_total: amount,
        payment_intent: null,
        customer: body.customer || null,
        success_url: body.success_url || "",
        billId: body.metadata?.bill_id || body.client_reference_id || "",
        body,
      };
      state.sessions.set(id, row);
      return json(200, row);
    }
    if ((m = path.match(/^\/checkout\/sessions\/([^/]+)$/))) {
      const row = state.sessions.get(decodeURIComponent(m[1]));
      return row ? json(200, row) : json(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
    }
    if (method === "POST" && path === "/refunds") return json(200, { id: next("re"), object: "refund", status: "succeeded" });
    return json(200, { id: next("obj"), object: "unknown" });
  }

  /** A fetch-compatible function for setStripeFetchForTests. */
  async function fetchImpl(input, init = {}) {
    const url = new URL(String(input));
    const method = String(init.method || "GET").toUpperCase();
    const form = method === "GET" ? {} : parseStripeForm(String(init.body || ""));
    const { status, body } = handle(method, `${url.pathname}${url.search}`, form, init.headers || {});
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_double" } });
  }

  /** The browser side of a Checkout session: a plain page with a link back to success_url. */
  function checkoutPage(id) {
    const row = state.sessions.get(id);
    if (!row) return { status: 404, html: "<p>Unknown session</p>" };
    const safe = String(row.success_url).replace(/"/g, "&quot;");
    return {
      status: 200,
      html: `<!doctype html><html lang="en"><title>Test checkout</title><main><h1>Test checkout (Stripe double)</h1><p data-ke="double-amount">${row.amount_total}</p><a data-ke="double-pay" href="${safe}">Pay</a></main></html>`,
    };
  }

  async function listen(port = 0) {
    const server = createServer((req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const url = req.url || "/";
        const pathname = url.split("?")[0];
        const page = pathname.match(/^\/checkout\/([^/]+)$/);
        if (page && req.method === "GET") {
          const out = checkoutPage(decodeURIComponent(page[1]));
          res.writeHead(out.status, { "content-type": "text/html; charset=utf-8" });
          res.end(out.html);
          return;
        }
        const method = String(req.method || "GET").toUpperCase();
        const form = method === "GET" ? {} : parseStripeForm(Buffer.concat(chunks).toString("utf8"));
        const { status, body } = handle(method, url, form, req.headers);
        res.writeHead(status, { "content-type": "application/json", "request-id": "req_double" });
        res.end(JSON.stringify(body));
      });
    });
    await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    const address = server.address();
    state.base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`;
    return { server, base: state.base, apiBase: `${state.base}/v1`, close: () => new Promise((r) => server.close(() => r())) };
  }

  /** Mark a Checkout session paid, the way Stripe would after the parent pays. */
  function paySession(id) {
    const row = state.sessions.get(id);
    if (!row) return null;
    row.payment_status = "paid";
    row.status = "complete";
    row.payment_intent = row.payment_intent || `pi_e2e_${id}`;
    return row;
  }

  function sessionForBill(billId) {
    return [...state.sessions.values()].reverse().find((row) => row.billId === billId) || null;
  }

  function intentForBill(billId) {
    return [...state.invoices.values()].find((row) => row.billId === billId)?.paymentIntent || null;
  }

  function setIntent(id, patch) {
    const row = state.intents.get(id) || { id, client_secret: `${id}_secret_double` };
    state.intents.set(id, { ...row, ...patch });
  }

  /** What a saved card looks like after the wallet SetupIntent is confirmed. */
  function saveCard(customer, last4 = "4242") {
    const row = {
      id: next("pm_card"),
      object: "payment_method",
      type: "card",
      customer,
      created: Math.floor(Date.now() / 1000),
      card: { brand: "visa", last4, exp_month: 12, exp_year: new Date().getFullYear() + 3 },
      metadata: {},
    };
    state.methods.push(row);
    return row;
  }

  return { state, handle, fetch: fetchImpl, listen, paySession, sessionForBill, intentForBill, setIntent, saveCard, checkoutPage };
}

/** Stripe-Signature header for a raw body (same scheme Stripe uses). */
export function signStripeEvent(raw, secret, now = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", secret).update(`${now}.${raw}`).digest("hex");
  return `t=${now},v1=${v1}`;
}

let eventSeq = 0;
/** A test-mode event envelope. */
export function stripeEvent(type, object, extra = {}) {
  eventSeq += 1;
  return {
    id: `evt_e2e_${Date.now().toString(36)}_${eventSeq}`,
    object: "event",
    type,
    livemode: false,
    created: Math.floor(Date.now() / 1000),
    data: { object: { livemode: false, ...object } },
    ...extra,
  };
}
