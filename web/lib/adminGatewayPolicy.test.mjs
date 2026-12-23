import test from "node:test";
import assert from "node:assert/strict";
import {
  isAllowedAdminDelete,
  isAllowedAdminPatch,
  isAllowedAdminPost,
  isAllowedAdminPut,
  isAllowedAdminRead,
  isAdminPartnerLogoUpload,
  isBodylessAdminPost,
  isValidAdminAlertPreferencesBody,
  isValidAdminAlertUnsubscribeBody,
  isValidAdminBugPatchBody,
  isValidAdminPatchBody,
  isValidAdminReportPatchBody,
  isValidAdminPostBody,
  isValidAdminPutBody,
} from "./adminGatewayPolicy.js";

const id = "66aa11bb22cc33dd44ee55ff";

test("themes accept only the optional launcher key, never preview data or an artwork URL", () => {
  const valid = (extra) =>
    isValidAdminPutBody(["themes"], {
      etag: "revision",
      catalog: {
        schemaVersion: 1,
        campaigns: [{
          id: "winter", name: "Winter", revision: 1, enabled: true, countries: "worldwide", startsAt: 1, endsAt: 10,
          pack: { light: {}, dark: {}, motif: "snow", assets: {}, ...extra },
        }],
      },
    });
  assert.equal(valid({}), true);
  assert.equal(valid({ launcherIcon: "christmas" }), true);
  for (const launcherIcon of [null, "", 5, {}, "../icon", "https://example.org/art.png", "data:image/png;base64,aaa"]) {
    assert.equal(valid({ launcherIcon }), false);
  }
  assert.equal(valid({ launcherIcon: "christmas", preview: "preview" }), false);

  const cover = {
    key: "theme-assets/33333333-3333-4333-8333-333333333333.jpg",
    sha256: "c".repeat(64), bytes: 1000, width: 1200, height: 675,
  };
  const event = { type: "Christmas", emoji: "🎄", title: "Plan your Christmas", cover };
  assert.equal(valid({ event }), true);
  assert.equal(valid({ event: { ...event, subtitle: "Tap to start" }, launcherIcon: "christmas" }), true);
  for (const change of [
    { type: "x".repeat(25) }, { title: "" }, { cover: undefined }, { url: "https://example.org" },
    { cover: { ...cover, key: "https://example.org/cover.jpg" } }, { cover: { ...cover, url: "x" } },
  ]) {
    assert.equal(valid({ event: { ...event, ...change } }), false);
  }
});

test("allows only known admin reads and their documented query parameters", () => {
  assert.equal(isAllowedAdminRead(["health"], new URLSearchParams()), true);
  assert.equal(
    isAllowedAdminRead(
      ["stats"],
      new URLSearchParams({
        from: "2026-09-01T00:00:00.000Z",
        to: "2026-09-11T00:00:00.000Z",
      }),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminRead(
      ["bugs"],
      new URLSearchParams({ status: "open", page: "1", limit: "20" }),
    ),
    true,
  );
  assert.equal(isAllowedAdminRead(["bugs", id], new URLSearchParams()), true);
  assert.equal(
    isAllowedAdminRead(
      ["reports"],
      new URLSearchParams({
        status: "in_review",
        category: "safety_concern",
        cursor: id,
        limit: "25",
      }),
    ),
    true,
  );
  assert.equal(isAllowedAdminRead(["reports", id], new URLSearchParams()), true);
});

test("insights are read-only and require exactly one supported window", () => {
  const read = (query) =>
    isAllowedAdminRead(["insights"], new URLSearchParams(query));
  for (const days of [1, 7, 15, 30]) {
    assert.equal(read(`days=${days}`), true);
  }
  for (const query of [
    "", "days=", "days=0", "days=2", "days=31", "days=07", "days=7.0",
    "days=7&days=7", "days=7&source=sentry", "from=2026-01-01",
  ]) {
    assert.equal(read(query), false, query);
  }
  assert.equal(
    isAllowedAdminRead(["insights", "sentry"], new URLSearchParams("days=7")),
    false,
  );
  for (const write of [isAllowedAdminPost, isAllowedAdminPut, isAllowedAdminPatch, isAllowedAdminDelete]) {
    assert.equal(write(["insights"]), false);
  }
});

test("allows only documented notification campaign reads", () => {
  assert.equal(
    isAllowedAdminRead(
      ["notifications", "capabilities"],
      new URLSearchParams(),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminRead(
      ["notifications", "events"],
      new URLSearchParams({ query: "Dinner", limit: "30" }),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminRead(
      ["notifications", "campaigns"],
      new URLSearchParams({ purpose: "marketing", limit: "50" }),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminRead(
      ["notifications", "campaigns", id],
      new URLSearchParams(),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminRead(
      ["notifications", "campaigns"],
      new URLSearchParams({ purpose: "internal" }),
    ),
    false,
  );
});

test("allows only exact admin browser-alert contracts", () => {
  const subscription = {
    endpoint: "https://push.example/subscriptions/device-1",
    keys: {
      p256dh: "A".repeat(88),
      auth: "B".repeat(24),
    },
  };
  const preferences = {
    enabled: true,
    bugs: true,
    campaigns: false,
    partners: true,
    serviceHealth: true,
  };

  assert.equal(
    isAllowedAdminRead(
      ["notifications", "alerts", "capabilities"],
      new URLSearchParams(),
    ),
    true,
  );
  assert.equal(
    isAllowedAdminPost(["notifications", "alerts", "subscriptions"]),
    true,
  );
  assert.equal(
    isValidAdminPostBody(
      ["notifications", "alerts", "subscriptions"],
      subscription,
    ),
    true,
  );
  assert.equal(
    isValidAdminPostBody(
      ["notifications", "alerts", "subscriptions"],
      { ...subscription, operatorId: "9999999999" },
    ),
    false,
  );
  assert.equal(
    isAllowedAdminPatch(["notifications", "alerts", "preferences"]),
    true,
  );
  assert.equal(isValidAdminAlertPreferencesBody(preferences), true);
  assert.equal(
    isValidAdminAlertPreferencesBody({ ...preferences, admin: true }),
    false,
  );
  assert.equal(
    isAllowedAdminDelete(["notifications", "alerts", "subscriptions"]),
    true,
  );
  assert.equal(
    isValidAdminAlertUnsubscribeBody({ endpoint: subscription.endpoint }),
    true,
  );
  assert.equal(
    isValidAdminAlertUnsubscribeBody({ endpoint: "http://push.example" }),
    false,
  );
});

test("validates exact campaign mutation contracts", () => {
  const preview = {
    purpose: "lessgo_update",
    audience: {
      eventMode: "recent",
      lookbackDays: 30,
      genders: ["F"],
      roles: [0, 1],
      rsvpStatuses: [1],
    },
  };
  assert.equal(isAllowedAdminPost(["notifications", "previews"]), true);
  assert.equal(
    isValidAdminPostBody(["notifications", "previews"], preview),
    true,
  );
  assert.equal(
    isValidAdminPostBody(["notifications", "previews"], {
      ...preview,
      userIds: ["9999999999"],
    }),
    false,
  );
  assert.equal(
    isValidAdminPostBody(["notifications", "test"], {
      previewId: id,
      purpose: "marketing",
      title: "Offer",
      body: "Available now",
      destination: "event",
      destinationId: id,
    }),
    true,
  );
  assert.equal(
    isValidAdminPostBody(["notifications", "test"], {
      previewId: id,
      purpose: "marketing",
      title: "Offer",
      body: "Available now",
      destination: "https://example.com",
    }),
    false,
  );
  assert.equal(
    isAllowedAdminPost(["notifications", "campaigns", id, "cancel"]),
    true,
  );
  assert.equal(
    isAllowedAdminPost(["notifications", "campaigns", id, "delete"]),
    false,
  );
});

test("rejects future endpoints, unknown parameters, duplicate parameters, and malformed ids", () => {
  assert.equal(isAllowedAdminRead(["users"], new URLSearchParams()), false);
  assert.equal(
    isAllowedAdminRead(["health"], new URLSearchParams({ debug: "1" })),
    false,
  );
  assert.equal(
    isAllowedAdminRead(["bugs"], new URLSearchParams("page=1&page=2")),
    false,
  );
  assert.equal(
    isAllowedAdminRead(["bugs"], new URLSearchParams({ limit: "99" })),
    false,
  );
  assert.equal(
    isAllowedAdminRead(["stats"], new URLSearchParams({ from: "not-a-date" })),
    false,
  );
  assert.equal(
    isAllowedAdminRead(["bugs", "not-an-id"], new URLSearchParams()),
    false,
  );
});

test("allows only the two documented Bug House mutation shapes", () => {
  assert.equal(isAllowedAdminPatch(["bugs", id]), true);
  assert.equal(isAllowedAdminPatch(["stats", id]), false);
  assert.equal(isAllowedAdminDelete(["bugs", "done"]), true);
  assert.equal(isAllowedAdminDelete(["bugs", id]), false);
  assert.equal(isValidAdminBugPatchBody({ done: true }), true);
  assert.equal(isValidAdminBugPatchBody({ done: "yes" }), false);
  assert.equal(isValidAdminBugPatchBody({ done: true, role: "admin" }), false);
});

test("allows only exact user report review mutations", () => {
  assert.equal(isAllowedAdminPatch(["reports", id]), true);
  assert.equal(isAllowedAdminPatch(["reports", "not-an-id"]), false);
  assert.equal(
    isValidAdminReportPatchBody({
      status: "in_review",
      note: "Reviewing context",
      revision: 0,
    }),
    true,
  );
  assert.equal(
    isValidAdminReportPatchBody({ note: "Internal note", revision: 2 }),
    true,
  );
  assert.equal(
    isValidAdminReportPatchBody({
      status: "banned",
      note: "No",
      revision: 0,
    }),
    false,
  );
  assert.equal(
    isValidAdminReportPatchBody({
      status: "resolved",
      note: "Reviewed",
      revision: 0,
      role: "owner",
    }),
    false,
  );
});

// ── Admin → Partners (web/lib/adminPartnersApi.ts) ──────────────────────────

const partnerId = "ptr_brew_bros";
const applicationId = "app_0123456789abcdef01234567";
const onboarding = {
  brandName: "Brew Bros Café",
  legalName: "Brew Brothers Hospitality Pvt Ltd",
  category: "Cafés",
  channels: ["in_store"],
  website: "",
  bookingProducts: [],
  bookingMethod: "lessgo_connect",
  gstin: "29AABCB4821K1Z5",
  city: "Bengaluru",
  stateCode: "KA",
  logoEmoji: "☕",
  brandColor: "#8D5524",
  plan: "standard",
  contactName: "Rohan Mehta",
  contactEmail: "partnerships@brewbros.example",
  contactPhone: "9876500001",
  handle: "brewbros",
  owner: {
    name: "Rohan Mehta",
    email: "partnerships@brewbros.example",
    phone: "9876500001",
  },
  dispatch: { email: true },
};

test("allows exactly the partner reads the admin console makes", () => {
  const none = new URLSearchParams();
  assert.equal(isAllowedAdminRead(["partners"], none), true);
  assert.equal(isAllowedAdminRead(["partners", partnerId], none), true);
  assert.equal(isAllowedAdminRead(["partners", "ptr_stylecart"], none), true);
  assert.equal(isAllowedAdminRead(["partner-handles", "brewbros"], none), true);

  assert.equal(
    isAllowedAdminRead(["partners"], new URLSearchParams({ status: "active" })),
    false,
  );
  assert.equal(isAllowedAdminRead(["partners", "brew_bros"], none), false);
  assert.equal(isAllowedAdminRead(["partners", "ptr_Brew"], none), false);
  assert.equal(isAllowedAdminRead(["partners", partnerId, "logins"], none), false);
  assert.equal(isAllowedAdminRead(["partner-handles", "Brew-Bros"], none), false);
  assert.equal(isAllowedAdminRead(["partner-handles", "ab"], none), false);
  assert.equal(isAllowedAdminRead(["campaigns", "cmp_1"], none), false);
});

test("allows exactly the partner POSTs, and only approve is bodiless", () => {
  const allowed = [
    ["partners"],
    ["partners", "logo"],
    ["partners", partnerId, "logins"],
    ["partners", partnerId, "logins", "brewbros.owner", "reset-password"],
    ["partners", partnerId, "logins", "brewbros.hsrlayout2", "reset-password"],
    ["partners", partnerId, "integrations", "online_code", "approve"],
    ["partners", partnerId, "integrations", "api_booking", "rollback"],
    ["partner-applications", applicationId, "approve"],
    ["partner-applications", applicationId, "reject"],
    ["campaigns", "cmp_brew_bros_blr", "review"],
    ["campaigns", "cmp_lz3k9q1x8f2a", "review"],
  ];
  for (const segments of allowed) {
    assert.equal(isAllowedAdminPost(segments), true, segments.join("/"));
  }
  assert.deepEqual(
    allowed.filter((segments) => isBodylessAdminPost(segments)),
    [["partners", partnerId, "integrations", "online_code", "approve"]],
  );
  assert.equal(isAdminPartnerLogoUpload(["partners", "logo"]), true);
  assert.equal(isAdminPartnerLogoUpload(["partners", partnerId]), false);

  for (const segments of [
    ["partners", partnerId],
    ["partners", "brewbros", "logins"],
    ["partners", partnerId, "logins", "brewbros", "reset-password"],
    ["partners", partnerId, "logins", "brewbros.owner", "delete"],
    ["partners", partnerId, "integrations", "in_store", "approve"],
    ["partners", partnerId, "integrations", "online_code", "delete"],
    ["partners", partnerId, "integrations", "online_code"],
    ["partner-applications", "app_bad", "approve"],
    ["partner-applications", applicationId, "delete"],
    ["campaigns", "66aa11bb22cc33dd44ee55ff", "review"],
    ["campaigns", "cmp_1", "approve"],
    ["campaigns", "cmp_1"],
  ]) {
    assert.equal(isAllowedAdminPost(segments), false, segments.join("/"));
  }
  // The notification actions keep their bodiless contract.
  assert.equal(isBodylessAdminPost(["notifications", "campaigns", id, "cancel"]), true);
  assert.equal(isBodylessAdminPost(["notifications", "alerts", "test"]), true);
  assert.equal(isBodylessAdminPost(["notifications", "campaigns"]), false);
});

test("validates partner POST bodies by shape, leaving business rules to the offers service", () => {
  assert.equal(isValidAdminPostBody(["partners"], onboarding), true);
  assert.equal(
    isValidAdminPostBody(["partners"], {
      ...onboarding,
      logoUrl: "https://assets.example/brew-bros.png",
      channels: ["online_code", "api_booking"],
      website: "https://showspot.example",
      bookingProducts: ["movie_tickets", "event_tickets"],
      bookingMethod: "adapter",
      plan: "enterprise",
    }),
    true,
  );
  // An empty channel list is a 422 from the service, not a BFF rejection.
  assert.equal(isValidAdminPostBody(["partners"], { ...onboarding, channels: [] }), true);
  for (const broken of [
    { ...onboarding, status: "active" },
    { ...onboarding, channels: ["in_store", "in_store"] },
    { ...onboarding, channels: ["teleport"] },
    { ...onboarding, bookingMethod: "fax" },
    { ...onboarding, plan: "free" },
    { ...onboarding, brandName: 42 },
    { ...onboarding, logoUrl: 42 },
    { ...onboarding, legalName: "x".repeat(201) },
    { ...onboarding, owner: { ...onboarding.owner, role: "admin" } },
    { ...onboarding, dispatch: { email: "yes" } },
    // SMS was removed: the old { email, sms } shape no longer passes.
    { ...onboarding, dispatch: { email: true, sms: false } },
    Object.fromEntries(Object.entries(onboarding).filter(([key]) => key !== "handle")),
  ]) {
    assert.equal(isValidAdminPostBody(["partners"], broken), false);
  }

  const logins = ["partners", partnerId, "logins"];
  const cashier = {
    name: "Asha",
    email: "asha@brewbros.example",
    phone: "9876500101",
    role: "cashier",
    outletId: "out_brew_hsr",
    dispatch: { email: true },
  };
  assert.equal(isValidAdminPostBody(logins, cashier), true);
  assert.equal(
    isValidAdminPostBody(logins, {
      name: "Ira",
      email: "ira@brewbros.example",
      role: "manager",
      dispatch: { email: false },
    }),
    true,
  );
  assert.equal(isValidAdminPostBody(logins, { ...cashier, role: "admin" }), false);
  assert.equal(isValidAdminPostBody(logins, { ...cashier, outletId: "../x" }), false);
  assert.equal(isValidAdminPostBody(logins, { ...cashier, password: "hunter2" }), false);

  const reset = ["partners", partnerId, "logins", "brewbros.owner", "reset-password"];
  assert.equal(isValidAdminPostBody(reset, { dispatch: { email: true } }), true);
  assert.equal(isValidAdminPostBody(reset, { dispatch: { email: true, sms: true } }), false);
  assert.equal(
    isValidAdminPostBody(reset, { dispatch: { email: true }, to: "x@evil.example" }),
    false,
  );

  const rollback = ["partners", partnerId, "integrations", "online_code", "rollback"];
  assert.equal(isValidAdminPostBody(rollback, { reason: "Checkout errors" }), true);
  assert.equal(isValidAdminPostBody(rollback, { reason: "" }), true);
  assert.equal(isValidAdminPostBody(rollback, { reason: 5 }), false);
  assert.equal(isValidAdminPostBody(rollback, {}), false);
  assert.equal(
    isValidAdminPostBody(["partners", partnerId, "integrations", "online_code", "approve"], {}),
    false,
  );

  const review = ["campaigns", "cmp_brew_bros_blr", "review"];
  assert.equal(isValidAdminPostBody(review, { decision: "approve" }), true);
  assert.equal(isValidAdminPostBody(review, { decision: "reject", note: "Fix the dates please." }), true);
  assert.equal(isValidAdminPostBody(review, { decision: "approve", note: "x" }), false);
  assert.equal(isValidAdminPostBody(review, { decision: "reject" }), false);
  assert.equal(isValidAdminPostBody(review, { decision: "publish" }), false);
  assert.equal(isValidAdminPostBody(review, { decision: "approve", reviewRevision: 3 }), true);
  assert.equal(
    isValidAdminPostBody(review, { decision: "reject", note: "Fix the dates please.", reviewRevision: 1 }),
    true,
  );
  for (const reviewRevision of [0, -1, 1.5, "2", null]) {
    assert.equal(isValidAdminPostBody(review, { decision: "approve", reviewRevision }), false);
  }
  assert.equal(isValidAdminPostBody(review, { reviewRevision: 2 }), false);

  const approval = ["partner-applications", applicationId, "approve"];
  assert.equal(
    isValidAdminPostBody(approval, {
      handle: "brewbros",
      logoEmoji: "☕",
      brandColor: "#8D5524",
      plan: "pilot",
      dispatch: { email: true },
    }),
    true,
  );
  assert.equal(
    isValidAdminPostBody(approval, {
      handle: "brewbros",
      logoEmoji: "☕",
      brandColor: "#8D5524",
      plan: "free",
      dispatch: { email: true },
    }),
    false,
  );
  const rejection = ["partner-applications", applicationId, "reject"];
  assert.equal(
    isValidAdminPostBody(rejection, { reason: "GSTIN could not be verified." }),
    true,
  );
  assert.equal(isValidAdminPostBody(rejection, { reason: "No" }), false);
  assert.equal(
    isValidAdminPostBody(rejection, { reason: "Not a fit", status: "rejected" }),
    false,
  );
});

test("allows Partner page overviews and venue stats with a ?days window", () => {
  const none = new URLSearchParams();
  const days = (value) => new URLSearchParams({ days: value });
  assert.equal(isAllowedAdminRead(["partners", partnerId, "venue"], none), true);
  assert.equal(isAllowedAdminRead(["partners", partnerId, "venue"], days("30")), true);
  assert.equal(isAllowedAdminRead(["venues", "stats"], days("365")), true);
  assert.equal(isAllowedAdminRead(["venues", "stats"], none), true);
  for (const bad of ["0", "366", "7.5", "-1", "30d", ""]) {
    assert.equal(isAllowedAdminRead(["venues", "stats"], days(bad)), false, bad);
    assert.equal(isAllowedAdminRead(["partners", partnerId, "venue"], days(bad)), false, bad);
  }
  assert.equal(isAllowedAdminRead(["venues", "stats"], new URLSearchParams("days=7&days=30")), false);
  assert.equal(isAllowedAdminRead(["partners", partnerId, "venue"], new URLSearchParams({ outletId: "out_1" })), false);
  assert.equal(isAllowedAdminRead(["partners", "brew_bros", "venue"], none), false);
  assert.equal(isAllowedAdminRead(["partners", partnerId, "venue", "visibility"], none), false);
  assert.equal(isAllowedAdminRead(["venues"], none), false);
  assert.equal(isAllowedAdminRead(["venues", "brewbros"], none), false);
});

test("allows only the Partner page visibility PUT, with { hidden, reason? }", () => {
  const visibility = ["partners", partnerId, "venue", "visibility"];
  assert.equal(isAllowedAdminPut(visibility), true);
  for (const segments of [
    ["partners", partnerId, "venue"],
    ["partners", "66aa11bb22cc33dd44ee55ff", "venue", "visibility"],
    ["partners", partnerId, "venue", "visibility", "x"],
    ["partners", partnerId],
    ["venues", "stats"],
  ]) {
    assert.equal(isAllowedAdminPut(segments), false, segments.join("/"));
  }

  assert.equal(isValidAdminPutBody(visibility, { hidden: true, reason: "Misleading photos" }), true);
  assert.equal(isValidAdminPutBody(visibility, { hidden: false }), true);
  // The offers service, not the BFF, insists on a reason when hiding.
  assert.equal(isValidAdminPutBody(visibility, { hidden: true }), true);
  assert.equal(isValidAdminPutBody(visibility, { hidden: "true", reason: "x" }), false);
  assert.equal(isValidAdminPutBody(visibility, { reason: "Misleading photos" }), false);
  assert.equal(isValidAdminPutBody(visibility, { hidden: true, reason: 5 }), false);
  assert.equal(isValidAdminPutBody(visibility, { hidden: true, reason: "x".repeat(301) }), false);
  assert.equal(isValidAdminPutBody(visibility, { hidden: true, reason: "ok", by: "someone" }), false);
  assert.equal(isValidAdminPutBody(visibility, null), false);
  assert.equal(isValidAdminPutBody(["partners", partnerId], { hidden: true }), false);
  // No other verb reaches it.
  assert.equal(isAllowedAdminPatch(visibility), false);
  assert.equal(isAllowedAdminPost(visibility), false);
  assert.equal(isAllowedAdminDelete(visibility), false);
});

test("allows exactly the partner PATCHes with their bodies", () => {
  const status = ["partners", partnerId];
  const channels = ["partners", partnerId, "channels"];
  const login = ["partners", partnerId, "logins", "brewbros.manager"];
  for (const segments of [status, channels, login]) {
    assert.equal(isAllowedAdminPatch(segments), true, segments.join("/"));
  }
  for (const segments of [
    ["partners"],
    ["partners", "66aa11bb22cc33dd44ee55ff"],
    ["partners", partnerId, "integration"],
    ["partners", partnerId, "logins", "brewbros"],
    ["partners", partnerId, "logins", "brewbros.owner", "status"],
  ]) {
    assert.equal(isAllowedAdminPatch(segments), false, segments.join("/"));
  }

  assert.equal(isValidAdminPatchBody(status, { status: "suspended", reason: "Unpaid invoices" }), true);
  assert.equal(isValidAdminPatchBody(status, { status: "active" }), true);
  assert.equal(isValidAdminPatchBody(status, { status: "active", reason: "x" }), false);
  assert.equal(isValidAdminPatchBody(status, { status: "invited" }), false);
  assert.equal(isValidAdminPatchBody(status, { status: "suspended" }), false);

  assert.equal(isValidAdminPatchBody(channels, { channels: ["in_store"] }), true);
  assert.equal(
    isValidAdminPatchBody(channels, {
      channels: ["in_store", "api_booking"],
      website: "https://reelhouse.example",
      bookingProducts: ["movie_tickets"],
      bookingMethod: "lessgo_connect",
    }),
    true,
  );
  assert.equal(isValidAdminPatchBody(channels, { channels: ["in_store"], allowedDomains: ["x"] }), false);
  assert.equal(isValidAdminPatchBody(channels, { channels: "in_store" }), false);
  assert.equal(isValidAdminPatchBody(channels, { website: "https://x.example" }), false);

  assert.equal(isValidAdminPatchBody(login, { status: "disabled" }), true);
  assert.equal(isValidAdminPatchBody(login, { status: "active" }), true);
  assert.equal(isValidAdminPatchBody(login, { status: "deleted" }), false);
  assert.equal(isValidAdminPatchBody(login, { status: "active", role: "owner" }), false);

  // Existing PATCH contracts route through the same check.
  assert.equal(isValidAdminPatchBody(["bugs", id], { done: true }), true);
  assert.equal(isValidAdminPatchBody(["reports", id], { note: "Seen", revision: 1 }), true);
  assert.equal(
    isValidAdminPatchBody(["notifications", "alerts", "preferences"], {
      enabled: true,
      bugs: true,
      campaigns: false,
      partners: true,
      serviceHealth: true,
    }),
    true,
  );
  assert.equal(isValidAdminPatchBody(["stats"], { done: true }), false);
  // Partner endpoints never gain DELETE.
  assert.equal(isAllowedAdminDelete(["partners", partnerId]), false);
});

// ── Admin → Flights (web/lib/adminFlightsApi.ts) ────────────────────────────

const ringRule = (overrides = {}) => ({ on: true, regions: [], percent: 100, ...overrides });

function flightInput(overrides = {}) {
  return {
    etag: "etag-1765800000000-12",
    enabled: true,
    minAppVersion: "5.23.0",
    rings: {
      devs: ringRule(),
      team: ringRule(),
      beta: ringRule({ regions: ["UP-gautam-buddha-nagar", "DL"] }),
      everyone: ringRule({ regions: ["UP-gautam-buddha-nagar"], percent: 10 }),
    },
    ...overrides,
  };
}

const withEveryone = (overrides) =>
  flightInput({ rings: { ...flightInput().rings, everyone: ringRule(overrides) } });

test("allows the Flights view and checking one user, with an exact query", () => {
  const none = new URLSearchParams();
  const check = (query) => isAllowedAdminRead(["flights", "check"], new URLSearchParams(query));
  assert.equal(isAllowedAdminRead(["flights"], none), true);
  assert.equal(check({ userId: "9000000010" }), true);
  assert.equal(check({ userId: "9000000010", appVersion: "5.23.0", platform: "ios" }), true);
  assert.equal(check({ userId: "dev_user-1+test", platform: "web" }), true);

  assert.equal(isAllowedAdminRead(["flights"], new URLSearchParams({ key: "venue_bookings" })), false);
  for (const query of [
    {},
    { userId: "94" },
    { userId: "9452 976765" },
    { userId: "x".repeat(65) },
    { userId: "9000000010", appVersion: "5.23" },
    { userId: "9000000010", appVersion: "v5.23.0" },
    { userId: "9000000010", platform: "windows" },
    { userId: "9000000010", ring: "devs" },
  ]) {
    assert.equal(check(query), false, JSON.stringify(query));
  }
  assert.equal(check("userId=9000000010&userId=9000000001"), false);
  assert.equal(isAllowedAdminRead(["flights", "venue_bookings"], none), false);
  assert.equal(isAllowedAdminRead(["flights", "check", "9000000010"], none), false);
  assert.equal(isAllowedAdminRead(["flight-rings"], none), false);
});

test("allows only the two Flights PUTs, with exact bodies", () => {
  const flight = ["flights", "venue_bookings"];
  const rings = ["flight-rings"];
  for (const segments of [flight, ["flights", "brand_offers"], ["flights", "online_payments"], rings]) {
    assert.equal(isAllowedAdminPut(segments), true, segments.join("/"));
  }
  for (const segments of [
    ["flights"],
    ["flights", "check"],
    ["flights", "Venue_Bookings"],
    ["flights", "venue-bookings"],
    ["flights", "v"],
    ["flights", "venue_bookings", "rings"],
    ["flight-rings", "devs"],
  ]) {
    assert.equal(isAllowedAdminPut(segments), false, segments.join("/"));
  }

  assert.equal(isValidAdminPutBody(flight, flightInput()), true);
  assert.equal(isValidAdminPutBody(flight, flightInput({ enabled: false, minAppVersion: null })), true);
  const withoutVersion = flightInput();
  delete withoutVersion.minAppVersion;
  for (const [label, body] of [
    ["empty etag", flightInput({ etag: " " })],
    ["enabled as text", flightInput({ enabled: "true" })],
    ["partial version", flightInput({ minAppVersion: "5.23" })],
    ["empty version", flightInput({ minAppVersion: "" })],
    ["missing field", withoutVersion],
    ["extra field", { ...flightInput(), description: "Book Partner venues" }],
    ["missing ring", flightInput({ rings: { devs: ringRule(), team: ringRule(), beta: ringRule() } })],
    ["unknown ring", flightInput({ rings: { ...flightInput().rings, admins: ringRule() } })],
    ["percent 0", withEveryone({ percent: 0 })],
    ["percent 101", withEveryone({ percent: 101 })],
    ["fractional percent", withEveryone({ percent: 10.5 })],
    ["percent as text", withEveryone({ percent: "10" })],
    ["lowercase state", withEveryone({ regions: ["up"] })],
    ["city name", withEveryone({ regions: ["Noida"] })],
    ["dangling dash", withEveryone({ regions: ["UP-"] })],
    ["duplicate region", withEveryone({ regions: ["DL", "DL"] })],
    ["regions as text", withEveryone({ regions: "DL" })],
    ["extra rule field", withEveryone({ seed: "venue_bookings" })],
  ]) {
    assert.equal(isValidAdminPutBody(flight, body), false, label);
  }

  const members = { etag: "etag-1765800000000-12", devs: ["9000000001"], team: ["9000000002", "9000000010"] };
  assert.equal(isValidAdminPutBody(rings, members), true);
  assert.equal(isValidAdminPutBody(rings, { ...members, devs: [], team: [] }), true);
  for (const [label, body] of [
    ["short id", { ...members, devs: ["94"] }],
    ["duplicate id", { ...members, devs: ["9000000001", "9000000001"] }],
    ["list as text", { ...members, team: "9000000002" }],
    ["no etag", { devs: [], team: [] }],
    ["beta list", { ...members, beta: [] }],
  ]) {
    assert.equal(isValidAdminPutBody(rings, body), false, label);
  }

  // Bodies don't cross over between PUTs.
  assert.equal(isValidAdminPutBody(flight, members), false);
  assert.equal(isValidAdminPutBody(rings, flightInput()), false);
  assert.equal(isValidAdminPutBody(["partners", partnerId, "venue", "visibility"], flightInput()), false);
  assert.equal(isValidAdminPutBody(flight, { hidden: true, reason: "Misleading photos" }), false);
  // No other verb reaches them.
  for (const segments of [flight, rings, ["flights"], ["flights", "check"]]) {
    assert.equal(isAllowedAdminPost(segments), false, segments.join("/"));
    assert.equal(isAllowedAdminPatch(segments), false, segments.join("/"));
    assert.equal(isAllowedAdminDelete(segments), false, segments.join("/"));
  }
});
