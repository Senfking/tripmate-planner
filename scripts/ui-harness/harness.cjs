/*
 * UI harness: opens the app on the local vite dev server as a fake signed-in
 * user. Supabase REST calls are answered from in-memory fixtures, so no real
 * account, network or database is needed. Writes (POST/PATCH/DELETE) mutate
 * the fixtures, so flows like "add expense" or "end trip" behave realistically.
 *
 * Usage (from the repo root, with `npx vite --port 5174 --host 127.0.0.1` running):
 *   const { openApp, TRIP } = require("./scripts/ui-harness/harness.cjs");
 *   const { browser, page, errors } = await openApp({ path: `/app/trips/${TRIP}/expenses` });
 *   await page.screenshot({ path: "out.png", fullPage: true });
 *   await browser.close();
 */
const fs = require("fs");
const { chromium, devices } = require("playwright");

const PROJECT_REF = "dwtbqomfleihcvkfoopm";
const TRIP = "c8dc3f2a-ebd1-4d57-941d-0e7db561f54f";
const U1 = "11111111-1111-4111-8111-111111111111"; // "Alex", trip owner
const U2 = "22222222-2222-4222-8222-222222222222"; // "Sam", member
const NAMES = { [U1]: "Alex", [U2]: "Sam" };

function buildFixtures({ rich = true, paymentMethods = true } = {}) {
  const fx = { fx_base: "EUR", settle_currency: "AED", split_type: "equal" };
  const exp = (id, title, amount, category, payer, day, splits) => ({
    id, trip_id: TRIP, title, amount, currency: "THB", category, payer_id: payer, incurred_on: day,
    created_at: `${day}T12:00:00Z`, fx_rate: 36.92, settle_rate: 3.99, ...fx,
    expense_splits: splits.map(([user_id, share_amount]) => ({ user_id, share_amount })),
  });
  const expenses = [
    exp("e1", "Pool villa", 20471.58, "accommodation", U1, "2026-11-18", [[U1, 10235.79], [U2, 10235.79]]),
    exp("e2", "Festival tickets", 18728.1, "activities", U1, "2026-12-03", [[U1, 9364.06], [U2, 9364.04]]),
    ...(rich ? [
      exp("e3", "Dinner in Chinatown", 2836.57, "food", U2, "2026-11-30", [[U1, 1418.29], [U2, 1418.28]]),
      exp("e4", "Grab to Pattaya", 1450, "transport", U1, "2026-11-30", [[U1, 725], [U2, 725]]),
      exp("e5", "Night market", 640, "food", U2, "2026-11-29", [[U1, 320], [U2, 320]]),
    ] : []),
  ];
  const booking = (id, type, title, booking_data) => ({
    id, trip_id: TRIP, itinerary_item_id: null, type, title, notes: null, file_path: null, url: null,
    created_by: U1, created_at: "2026-12-01T14:00:00Z", og_title: null, og_description: null, og_image_url: null,
    is_private: false, profiles: { display_name: NAMES[U1] }, booking_data,
  });
  const attachments = rich ? [
    booking("a1", "flight", "Outbound flight", { booking_type: "flight", provider: "Example Air", booking_reference: "XYZ123", flight_date: "2026-11-30", departure: "Dubai (DXB)", destination: "Bangkok (BKK)", departure_time: "05:20", arrival_time: "19:25", direction: "outbound" }),
    booking("a2", "flight", "Return flight", { booking_type: "flight", provider: "Example Air", booking_reference: "XYZ123", flight_date: "2026-12-16", departure: "Bangkok (BKK)", destination: "Dubai (DXB)", departure_time: "09:45", arrival_time: "16:50", direction: "return" }),
    booking("a3", "hotel", "Pool villa", { booking_type: "hotel", provider: "Booking.com", booking_reference: "1234567890", check_in: "2026-12-04", check_out: "2026-12-08", total_price: "THB 20,471.58" }),
  ] : [];
  return {
    trips: {
      id: TRIP, name: "Wonderfruit 2026", trip_name: "Wonderfruit 2026", emoji: "🎪",
      tentative_start_date: "2026-11-30", tentative_end_date: "2026-12-16", ended_at: null,
      settlement_currency: "AED", destination: "Pattaya", trip_code: "ABC123", route_locked: false,
      vibe_board_active: false, created_by: U1, cover_image_path: null, destination_image_url: null,
      share_permission: "all", is_draft: false, status: "active",
    },
    trip_members: [
      { user_id: U1, role: "owner", joined_at: "2026-03-01", attendance_status: "going", trip_id: TRIP },
      { user_id: U2, role: "member", joined_at: "2026-03-02", attendance_status: "going", trip_id: TRIP },
    ],
    expenses,
    expense_splits: expenses.flatMap((e) => e.expense_splits.map((s, i) => ({ id: `${e.id}-${i}`, expense_id: e.id, ...s }))),
    attachments,
    exchange_rate_cache: { base_currency: "EUR", rates: { AED: 3.99, THB: 36.92, EUR: 1, USD: 1.09 }, fetched_at: new Date().toISOString() },
    payment_methods: paymentMethods ? [
      // Standard example IBAN (valid checksum), not a real account.
      { user_id: U1, revolut: "alexdemo", paypal: "alexdemo", wise: null, iban: "AE070331234567890123456", account_name: "Alex Demo", note: null, updated_at: "2026-12-05T00:00:00Z" },
    ] : [],
  };
}

async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (err) {
    // The repo pins its own Playwright; fall back to the pre-installed browser.
    if (fs.existsSync("/opt/pw-browsers/chromium")) return chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
    throw err;
  }
}

// Phones Playwright doesn't list. Viewport = Safari's visible area, like the
// built-in iPhone presets.
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const DEVICES = {
  "iPhone Air": { userAgent: IPHONE_UA, viewport: { width: 420, height: 727 }, screen: { width: 420, height: 912 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, defaultBrowserType: "webkit" },
};

/** Every current iPhone width, narrowest first: 375, 390, 393, 402, 420, 430, 440. */
const PHONE_SIZES = ["iPhone SE (3rd gen)", "iPhone 17e", "iPhone 16", "iPhone 17 Pro", "iPhone Air", "iPhone 16 Plus", "iPhone 17 Pro Max"];

// PostgREST-style filters: eq.x, neq.x, in.(a,b), is.null
function matches(row, params) {
  for (const [k, v] of params.entries()) {
    if (!(k in row)) continue;
    const val = row[k] == null ? null : String(row[k]);
    if (v.startsWith("eq.") && val !== v.slice(3)) return false;
    if (v.startsWith("neq.") && val === v.slice(4)) return false;
    if (v.startsWith("in.(")) {
      const list = v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
      if (!list.includes(val)) return false;
    }
    if (v === "is.null" && val !== null) return false;
  }
  return true;
}

/**
 * @param {object} opts
 * @param {string} [opts.path]   App path, default the trip home. e.g. `/app/trips/${TRIP}/expenses`, `/app/more`
 * @param {"owner"|"member"} [opts.as]  Sign in as Alex (owner) or Sam (member)
 * @param {boolean} [opts.rich]  More expenses and bookings
 * @param {boolean} [opts.paymentMethods]  Alex has Revolut/PayPal/IBAN saved
 * @param {string} [opts.device] Playwright device name, e.g. "iPhone SE", "iPhone 14"
 * @param {number} [opts.scale]  deviceScaleFactor (2 for screenshots people will see)
 * @param {object} [opts.fixtures] Per-table overrides
 * @param {object} [opts.profile]  Extra fields on the signed-in profile, e.g. { nationality_iso: "DE" }
 * @param {object} [opts.functions] Edge function replies by name: JSON, or (body) => JSON. Others answer {}.
 * @param {{top:number,bottom:number}} [opts.safeArea] iPhone safe-area insets in px (env(safe-area-inset-*)), e.g. { top: 62, bottom: 34 }
 * @param {boolean} [opts.standalone] Ask Chromium to match `display-mode: standalone`, as in the installed app (ignored by some Chromium builds)
 * @param {string} [opts.photo] Local image served for every photo URL (or env HARNESS_PHOTO)
 */
async function openApp(opts = {}) {
  const {
    path = `/app/trips/${TRIP}`, as = "owner", rich = true, paymentMethods = true,
    device = "iPhone 14", scale = 1, baseUrl = process.env.HARNESS_URL || "http://127.0.0.1:5174",
  } = opts;
  const uid = as === "member" ? U2 : U1;
  const fixtures = { ...buildFixtures({ rich, paymentMethods }), ...(opts.fixtures || {}) };
  fixtures.profiles = { id: uid, display_name: NAMES[uid], avatar_url: null, ...(opts.profile || {}) };

  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 86400 * 30;
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: uid, exp, role: "authenticated", aud: "authenticated", email: "qa@example.com" })}.sig`;
  const user = { id: uid, email: "qa@example.com", aud: "authenticated", role: "authenticated", user_metadata: { display_name: NAMES[uid] }, app_metadata: {} };

  const browser = await launchBrowser();
  // `device`: a Playwright device name, or a descriptor object for phones
  // Playwright doesn't list yet (see DEVICES above).
  const descriptor = typeof device === "string" ? (DEVICES[device] || devices[device]) : device;
  if (!descriptor) throw new Error(`Unknown device "${device}"`);
  const context = await browser.newContext({ ...descriptor, deviceScaleFactor: scale });
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [
    `sb-${PROJECT_REF}-auth-token`,
    JSON.stringify({ access_token: jwt, token_type: "bearer", expires_in: 86400 * 30, expires_at: exp, refresh_token: "r", user }),
  ]);
  const page = await context.newPage();
  if (opts.safeArea || opts.standalone) {
    const cdp = await context.newCDPSession(page);
    if (opts.safeArea) {
      const { top = 0, bottom = 0, left = 0, right = 0 } = opts.safeArea;
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom, left, right } });
    }
    if (opts.standalone) {
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] }).catch(() => {});
    }
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.route("**/*.supabase.co/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (p.startsWith("/auth/v1/user")) return route.fulfill({ json: user });
    if (p.startsWith("/auth/v1/")) return route.fulfill({ json: {} });
    if (p.startsWith("/rest/v1/rpc/get_public_profiles")) {
      return route.fulfill({ json: Object.entries(NAMES).map(([id, display_name]) => ({ id, display_name, avatar_url: null })) });
    }
    if (p.startsWith("/rest/v1/rpc/replace_expense_splits")) {
      // Same as the database function: drop the expense's splits, insert the new ones.
      const { _expense_id, _splits } = JSON.parse(req.postData() || "{}");
      fixtures.expense_splits = fixtures.expense_splits.filter((s) => s.expense_id !== _expense_id);
      (_splits || []).forEach((s, i) => fixtures.expense_splits.push({ id: `${_expense_id}-r${Date.now()}-${i}`, expense_id: _expense_id, user_id: s.user_id, share_amount: Number(s.share_amount) }));
      return route.fulfill({ status: 204, body: "" });
    }
    if (p.startsWith("/rest/v1/rpc/")) return route.fulfill({ json: [] });
    if (p.startsWith("/functions/v1/")) {
      const fn = (opts.functions || {})[p.split("/")[3]];
      if (fn) return route.fulfill({ json: typeof fn === "function" ? fn(JSON.parse(req.postData() || "null")) : fn });
    }
    if (!p.startsWith("/rest/v1/")) return route.fulfill({ json: {} });

    const table = p.split("/")[3];
    const single = (req.headers()["accept"] || "").includes("vnd.pgrst.object");
    const method = req.method();
    let data = fixtures[table];
    const reply = (rows) => route.fulfill({ json: single ? (rows[0] ?? null) : rows });

    if (method === "POST") {
      const body = JSON.parse(req.postData() || "null");
      const rows = (Array.isArray(body) ? body : [body]).map((r) => ({ id: r.id ?? `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, created_at: new Date().toISOString(), ...r }));
      // Like Postgres: a plain insert with an id that exists fails with 23505.
      // Upserts (Prefer: resolution=merge-duplicates) merge instead.
      const upsert = /resolution=merge-duplicates/.test(req.headers()["prefer"] || "");
      if (!upsert && table !== "payment_methods" && Array.isArray(data) && rows.some((r) => data.some((d) => d.id === r.id))) {
        return route.fulfill({ status: 409, json: { code: "23505", message: `duplicate key value violates unique constraint "${table}_pkey"`, details: null, hint: null } });
      }
      if (Array.isArray(data)) {
        for (const r of rows) {
          const key = table === "payment_methods" ? "user_id" : "id";
          const i = data.findIndex((d) => d[key] === r[key]);
          if (i >= 0) data[i] = { ...data[i], ...r }; else data.push(r);
        }
      } else fixtures[table] = rows;
      return reply(rows);
    }
    if (method === "PATCH") {
      const body = JSON.parse(req.postData() || "{}");
      if (Array.isArray(data)) {
        const hit = data.filter((r) => matches(r, url.searchParams));
        hit.forEach((r) => Object.assign(r, body));
        return reply(hit);
      }
      if (data) Object.assign(data, body);
      return reply(data ? [data] : []);
    }
    if (method === "DELETE") {
      if (Array.isArray(data)) fixtures[table] = data.filter((r) => !matches(r, url.searchParams));
      return reply([]);
    }
    if (Array.isArray(data)) return reply(data.filter((r) => matches(r, url.searchParams)));
    return reply(data == null ? [] : [data]);
  });
  await page.route("**/realtime/**", (r) => r.abort());
  // Photos (trip covers, place images) come from hosts the sandbox can't
  // reach. With a local photo they all show that one, so headers can be
  // judged with a real image behind them.
  const photo = opts.photo || process.env.HARNESS_PHOTO;
  if (photo && fs.existsSync(photo)) {
    const body = fs.readFileSync(photo);
    const contentType = /\.png$/i.test(photo) ? "image/png" : "image/jpeg";
    await page.route(/^https:\/\/(images\.unsplash\.com|[^/]+\.supabase\.co\/storage\/v1\/object)\//, (r) => r.fulfill({ status: 200, contentType, body }));
  }

  await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(1500);
  // Dismiss the "Get the full app experience" install banner if it shows.
  await page.getByText("Get the full app experience").locator("xpath=ancestor::div[2]").locator("button").first().click({ timeout: 1000 }).catch(() => {});
  return { browser, context, page, errors, fixtures };
}

module.exports = { openApp, buildFixtures, TRIP, U1, U2, PHONE_SIZES };
