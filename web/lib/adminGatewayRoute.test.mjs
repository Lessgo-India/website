import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createAdminGatewayHandlers } from "./adminGatewayRoute.ts";

const calls = [];
let session = { sub: "9999999999", iat: 1, exp: 4_000_000_000 };

const route = createAdminGatewayHandlers({
  readSession: () => session,
  callGateway: async (...args) => {
    calls.push(args);
    return { status: 200, body: { ok: true } };
  },
});

function context(...path) {
  return { params: Promise.resolve({ path }) };
}

beforeEach(() => {
  calls.length = 0;
  session = { sub: "9999999999", iat: 1, exp: 4_000_000_000 };
});

test("rejects requests without an admin session", async () => {
  session = null;
  const response = await route.GET(
    new Request("http://local/api/admin/gateway/bugs"),
    context("bugs"),
  );

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test("forwards the selected insights window only for an authenticated admin", async () => {
  const read = (query) => route.GET(
    new Request(`http://local/api/admin/gateway/insights?${query}`),
    context("insights"),
  );
  const response = await read("days=15");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(calls, [["insights", "?days=15", session]]);
  assert.equal((await read("days=7&days=30")).status, 404);
  session = null;
  assert.equal((await read("days=7")).status, 401);
  assert.equal(calls.length, 1);
});

test("forwards only documented paginated list and lazy detail reads", async () => {
  const list = await route.GET(
    new Request(
      "http://local/api/admin/gateway/bugs?status=open&page=1&limit=20",
    ),
    context("bugs"),
  );
  assert.equal(list.status, 200);
  assert.deepEqual(calls[0].slice(0, 2), [
    "bugs",
    "?status=open&page=1&limit=20",
  ]);

  const id = "66aa11bb22cc33dd44ee55ff";
  const detail = await route.GET(
    new Request(`http://local/api/admin/gateway/bugs/${id}`),
    context("bugs", id),
  );
  assert.equal(detail.status, 200);
  assert.equal(calls[1][0], `bugs/${id}`);

  const denied = await route.GET(
    new Request("http://local/api/admin/gateway/users"),
    context("users"),
  );
  assert.equal(denied.status, 404);
  assert.equal(calls.length, 2);
});

test("rejects broad mutation bodies and forwards exact Bug House writes", async () => {
  const id = "66aa11bb22cc33dd44ee55ff";
  const broad = await route.PATCH(
    new Request(`http://local/api/admin/gateway/bugs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ done: true, role: "admin" }),
    }),
    context("bugs", id),
  );
  assert.equal(broad.status, 400);

  const queried = await route.PATCH(
    new Request(`http://local/api/admin/gateway/bugs/${id}?role=admin`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ done: true }),
    }),
    context("bugs", id),
  );
  assert.equal(queried.status, 404);

  const exact = await route.PATCH(
    new Request(`http://local/api/admin/gateway/bugs/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ done: true }),
    }),
    context("bugs", id),
  );
  assert.equal(exact.status, 200);
  assert.deepEqual(calls[0][3], { method: "PATCH", body: { done: true } });

  const cleanup = await route.DELETE(
    new Request("http://local/api/admin/gateway/bugs/done", {
      method: "DELETE",
    }),
    context("bugs", "done"),
  );
  assert.equal(cleanup.status, 200);
  assert.deepEqual(calls[1][3], { method: "DELETE" });

  const queriedCleanup = await route.DELETE(
    new Request("http://local/api/admin/gateway/bugs/done?force=true", {
      method: "DELETE",
    }),
    context("bugs", "done"),
  );
  assert.equal(queriedCleanup.status, 404);
});

test("forwards exact same-origin user report reviews", async () => {
  const id = "66aa11bb22cc33dd44ee55ff";
  const body = {
    status: "resolved",
    note: "Reviewed the submitted context",
    revision: 3,
  };
  const accepted = await route.PATCH(
    new Request(`http://local/api/admin/gateway/reports/${id}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://local",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify(body),
    }),
    context("reports", id),
  );
  assert.equal(accepted.status, 200);
  assert.deepEqual(calls[0][3], { method: "PATCH", body });

  const broad = await route.PATCH(
    new Request(`http://local/api/admin/gateway/reports/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, suspendUser: true }),
    }),
    context("reports", id),
  );
  assert.equal(broad.status, 400);
  assert.equal(calls.length, 1);
});

test("forwards only same-origin, JSON campaign mutations", async () => {
  const body = {
    purpose: "lessgo_update",
    audience: { eventMode: "none" },
  };
  const accepted = await route.POST(
    new Request("http://local/api/admin/gateway/notifications/previews", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://local",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify(body),
    }),
    context("notifications", "previews"),
  );
  assert.equal(accepted.status, 200);
  assert.deepEqual(calls[0][3], { method: "POST", body });

  const proxied = await route.POST(
    new Request(
      "http://internal-service:3000/api/admin/gateway/notifications/previews",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://www.lessgo.in",
          "sec-fetch-site": "same-origin",
          "x-forwarded-host": "www.lessgo.in",
          "x-forwarded-proto": "https",
        },
        body: JSON.stringify(body),
      },
    ),
    context("notifications", "previews"),
  );
  assert.equal(proxied.status, 200);
  assert.deepEqual(calls[1][3], { method: "POST", body });

  const crossOrigin = await route.POST(
    new Request("http://local/api/admin/gateway/notifications/previews", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://attacker.example",
      },
      body: JSON.stringify(body),
    }),
    context("notifications", "previews"),
  );
  assert.equal(crossOrigin.status, 403);

  const broad = await route.POST(
    new Request("http://local/api/admin/gateway/notifications/previews", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, userIds: ["9999999999"] }),
    }),
    context("notifications", "previews"),
  );
  assert.equal(broad.status, 400);
  assert.equal(calls.length, 2);
});

test("allows only empty-body campaign actions", async () => {
  const id = "66aa11bb22cc33dd44ee55ff";
  const accepted = await route.POST(
    new Request(
      `http://local/api/admin/gateway/notifications/campaigns/${id}/cancel`,
      { method: "POST" },
    ),
    context("notifications", "campaigns", id, "cancel"),
  );
  assert.equal(accepted.status, 200);
  assert.deepEqual(calls[0][3], { method: "POST" });

  const rejected = await route.POST(
    new Request(
      `http://local/api/admin/gateway/notifications/campaigns/${id}/cancel`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force: true }),
      },
    ),
    context("notifications", "campaigns", id, "cancel"),
  );
  assert.equal(rejected.status, 400);
  assert.equal(calls.length, 1);
});

test("forwards exact same-origin browser-alert mutations", async () => {
  const headers = {
    "content-type": "application/json",
    origin: "http://local",
    "sec-fetch-site": "same-origin",
  };
  const subscription = {
    endpoint: "https://push.example/subscriptions/device-1",
    keys: { p256dh: "A".repeat(88), auth: "B".repeat(24) },
  };
  const preferences = {
    enabled: true,
    bugs: true,
    campaigns: true,
    partners: true,
    serviceHealth: true,
  };

  const subscribed = await route.POST(
    new Request(
      "http://local/api/admin/gateway/notifications/alerts/subscriptions",
      { method: "POST", headers, body: JSON.stringify(subscription) },
    ),
    context("notifications", "alerts", "subscriptions"),
  );
  const updated = await route.PATCH(
    new Request(
      "http://local/api/admin/gateway/notifications/alerts/preferences",
      { method: "PATCH", headers, body: JSON.stringify(preferences) },
    ),
    context("notifications", "alerts", "preferences"),
  );
  const removed = await route.DELETE(
    new Request(
      "http://local/api/admin/gateway/notifications/alerts/subscriptions",
      {
        method: "DELETE",
        headers,
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      },
    ),
    context("notifications", "alerts", "subscriptions"),
  );
  const tested = await route.POST(
    new Request("http://local/api/admin/gateway/notifications/alerts/test", {
      method: "POST",
      headers: {
        origin: "http://local",
        "sec-fetch-site": "same-origin",
      },
    }),
    context("notifications", "alerts", "test"),
  );

  assert.equal(subscribed.status, 200);
  assert.equal(updated.status, 200);
  assert.equal(removed.status, 200);
  assert.equal(tested.status, 200);
  assert.deepEqual(calls.map((call) => call[0]), [
    "notifications/alerts/subscriptions",
    "notifications/alerts/preferences",
    "notifications/alerts/subscriptions",
    "notifications/alerts/test",
  ]);
  assert.deepEqual(calls[1][3], { method: "PATCH", body: preferences });
  assert.deepEqual(calls[2][3], {
    method: "DELETE",
    body: { endpoint: subscription.endpoint },
  });
});

test("rejects cross-origin PATCH and DELETE mutations", async () => {
  const attackHeaders = {
    "content-type": "application/json",
    origin: "https://attacker.example",
    "sec-fetch-site": "cross-site",
  };
  const patched = await route.PATCH(
    new Request(
      "http://local/api/admin/gateway/notifications/alerts/preferences",
      {
        method: "PATCH",
        headers: attackHeaders,
        body: JSON.stringify({
          enabled: true,
          bugs: true,
          campaigns: true,
          partners: true,
          serviceHealth: true,
        }),
      },
    ),
    context("notifications", "alerts", "preferences"),
  );
  const deleted = await route.DELETE(
    new Request("http://local/api/admin/gateway/bugs/done", {
      method: "DELETE",
      headers: attackHeaders,
    }),
    context("bugs", "done"),
  );

  assert.equal(patched.status, 403);
  assert.equal(deleted.status, 403);
  assert.equal(calls.length, 0);
});

/** Next hands route handlers an (empty) stream even when the browser sent no body. */
function emptyStream() {
  return new ReadableStream({ start: (controller) => controller.close() });
}

const sameOrigin = { origin: "http://local", "sec-fetch-site": "same-origin" };

test("forwards Admin → Partners reads with partner ids, user ids and handles", async () => {
  const overview = await route.GET(
    new Request("http://local/api/admin/gateway/partners"),
    context("partners"),
  );
  const detail = await route.GET(
    new Request("http://local/api/admin/gateway/partners/ptr_brew_bros"),
    context("partners", "ptr_brew_bros"),
  );
  const handle = await route.GET(
    new Request("http://local/api/admin/gateway/partner-handles/brewbros"),
    context("partner-handles", "brewbros"),
  );
  assert.deepEqual(
    [overview.status, detail.status, handle.status],
    [200, 200, 200],
  );
  assert.deepEqual(
    calls.map((call) => call[0]),
    ["partners", "partners/ptr_brew_bros", "partner-handles/brewbros"],
  );

  for (const segments of [
    ["partners", ".."],
    ["partners", ".ptr_x"],
    ["partners", "ptr_brew_bros", "_x"],
  ]) {
    const denied = await route.GET(
      new Request(`http://local/api/admin/gateway/${segments.join("/")}`),
      context(...segments),
    );
    assert.equal(denied.status, 404, segments.join("/"));
  }
  assert.equal(calls.length, 3);
});

test("forwards exact partner mutations, including bodiless approval as Next delivers it", async () => {
  const approve = [
    "partners",
    "ptr_stylecart",
    "integrations",
    "online_code",
    "approve",
  ];
  const approved = await route.POST(
    new Request(`http://local/api/admin/gateway/${approve.join("/")}`, {
      method: "POST",
      headers: sameOrigin,
      body: emptyStream(),
      duplex: "half",
    }),
    context(...approve),
  );
  assert.equal(approved.status, 200);
  assert.deepEqual(calls[0].slice(0, 2), [approve.join("/"), ""]);
  assert.deepEqual(calls[0][3], { method: "POST" });

  const withBody = await route.POST(
    new Request(`http://local/api/admin/gateway/${approve.join("/")}`, {
      method: "POST",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ force: true }),
    }),
    context(...approve),
  );
  assert.equal(withBody.status, 400);

  const login = ["partners", "ptr_brew_bros", "logins", "brewbros.manager"];
  const disabled = await route.PATCH(
    new Request(`http://local/api/admin/gateway/${login.join("/")}`, {
      method: "PATCH",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ status: "disabled" }),
    }),
    context(...login),
  );
  assert.equal(disabled.status, 200);
  assert.deepEqual(calls[1][3], {
    method: "PATCH",
    body: { status: "disabled" },
  });

  const broad = await route.PATCH(
    new Request(`http://local/api/admin/gateway/${login.join("/")}`, {
      method: "PATCH",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ status: "disabled", role: "owner" }),
    }),
    context(...login),
  );
  assert.equal(broad.status, 400);

  const review = await route.POST(
    new Request(
      "http://local/api/admin/gateway/campaigns/cmp_brew_bros_blr/review",
      {
        method: "POST",
        headers: { ...sameOrigin, "content-type": "application/json" },
        body: JSON.stringify({ decision: "reject", note: "Fix the dates." }),
      },
    ),
    context("campaigns", "cmp_brew_bros_blr", "review"),
  );
  assert.equal(review.status, 200);
  assert.deepEqual(calls[2], [
    "campaigns/cmp_brew_bros_blr/review",
    "",
    session,
    { method: "POST", body: { decision: "reject", note: "Fix the dates." } },
  ]);

  const crossOrigin = await route.POST(
    new Request(`http://local/api/admin/gateway/${approve.join("/")}`, {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    }),
    context(...approve),
  );
  assert.equal(crossOrigin.status, 403);
  assert.equal(calls.length, 3);
});

test("forwards only the theme catalog and single small, same-origin PNG or JPEG artwork", async () => {
  const base = "http://local/api/admin/gateway/themes";
  const put = (body) => route.PUT(new Request(base, {
    method: "PUT", headers: { ...sameOrigin, "content-type": "application/json" },
    body: JSON.stringify(body),
  }), context("themes"));
  const upload = (type, bytes, headers = sameOrigin) => {
    const body = new FormData();
    body.set("file", new Blob([new Uint8Array(bytes)], { type }), "logo.png");
    return route.POST(new Request(`${base}/assets`, { method: "POST", headers, body }), context("themes", "assets"));
  };
  const update = { etag: "v1", catalog: { schemaVersion: 1, campaigns: [] } };
  assert.equal((await route.GET(new Request(base), context("themes"))).status, 200);
  assert.equal((await route.GET(new Request(`${base}?country=IN`), context("themes"))).status, 404);
  assert.equal((await put(update)).status, 200);
  assert.equal((await put({ ...update, flight: true })).status, 400);
  assert.equal((await upload("image/webp", 128)).status, 415);
  assert.equal((await upload("image/gif", 128)).status, 415);
  assert.equal((await upload("image/png", 524289)).status, 413);
  assert.equal((await upload("image/png", 128, { origin: "https://other.invalid" })).status, 403);
  assert.equal((await upload("image/png", 128)).status, 200);
  assert.equal((await upload("image/jpeg", 128)).status, 200);
  assert.deepEqual(calls.map(([path]) => path), ["themes", "themes", "themes/assets", "themes/assets"]);
  assert.equal(calls[2][3].formData.get("file").size, 128);
});

test("validates and forwards one same-origin partner logo file", async () => {
  const form = new FormData();
  form.append(
    "file",
    new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], {
      type: "image/jpeg",
    }),
    "brand.jpg",
  );
  const uploaded = await route.POST(
    new Request("http://local/api/admin/gateway/partners/logo", {
      method: "POST",
      headers: sameOrigin,
      body: form,
    }),
    context("partners", "logo"),
  );

  assert.equal(uploaded.status, 200);
  assert.equal(calls[0][0], "partners/logo");
  assert.equal(calls[0][3].method, "POST");
  const forwarded = calls[0][3].formData.get("file");
  assert.equal(forwarded.name, "brand.jpg");
  assert.equal(forwarded.type, "image/jpeg");

  const wrongType = new FormData();
  wrongType.append(
    "file",
    new Blob(["logo"], { type: "text/plain" }),
    "brand.txt",
  );
  const rejected = await route.POST(
    new Request("http://local/api/admin/gateway/partners/logo", {
      method: "POST",
      headers: sameOrigin,
      body: wrongType,
    }),
    context("partners", "logo"),
  );
  assert.equal(rejected.status, 415);
  assert.equal(calls.length, 1);
});

test("existing bodiless admin actions accept the empty stream Next delivers", async () => {
  const id = "66aa11bb22cc33dd44ee55ff";
  const cancelled = await route.POST(
    new Request(
      `http://local/api/admin/gateway/notifications/campaigns/${id}/cancel`,
      { method: "POST", headers: sameOrigin, body: emptyStream(), duplex: "half" },
    ),
    context("notifications", "campaigns", id, "cancel"),
  );
  const cleaned = await route.DELETE(
    new Request("http://local/api/admin/gateway/bugs/done", {
      method: "DELETE",
      headers: sameOrigin,
      body: emptyStream(),
      duplex: "half",
    }),
    context("bugs", "done"),
  );
  assert.equal(cancelled.status, 200);
  assert.equal(cleaned.status, 200);
  assert.equal(calls.length, 2);
});

test("passes gateway errors through with code and details, and relays 204s", async () => {
  const replies = [
    {
      status: 409,
      body: {
        statusCode: 409,
        message: "“brewbros” is already used by another partner.",
        code: "handle_taken",
        details: { handle: ["taken"] },
      },
    },
    { status: 204, body: null },
  ];
  const relay = createAdminGatewayHandlers({
    readSession: () => session,
    callGateway: async () => replies.shift(),
  });
  const conflict = await relay.GET(
    new Request("http://local/api/admin/gateway/partner-handles/brewbros"),
    context("partner-handles", "brewbros"),
  );
  assert.equal(conflict.status, 409);
  assert.equal(conflict.headers.get("cache-control"), "no-store");
  assert.deepEqual(await conflict.json(), {
    statusCode: 409,
    message: "“brewbros” is already used by another partner.",
    code: "handle_taken",
    details: { handle: ["taken"] },
  });

  const empty = await relay.GET(
    new Request("http://local/api/admin/gateway/partners"),
    context("partners"),
  );
  assert.equal(empty.status, 204);
  assert.equal(await empty.text(), "");
});

test("forwards Partner page overviews, venue stats and the visibility PUT", async () => {
  const overview = await route.GET(
    new Request("http://local/api/admin/gateway/partners/ptr_brew_bros/venue?days=90"),
    context("partners", "ptr_brew_bros", "venue"),
  );
  const stats = await route.GET(
    new Request("http://local/api/admin/gateway/venues/stats?days=7"),
    context("venues", "stats"),
  );
  assert.deepEqual([overview.status, stats.status], [200, 200]);
  assert.deepEqual(
    calls.map((call) => call.slice(0, 2)),
    [
      ["partners/ptr_brew_bros/venue", "?days=90"],
      ["venues/stats", "?days=7"],
    ],
  );

  const visibility = ["partners", "ptr_brew_bros", "venue", "visibility"];
  const url = `http://local/api/admin/gateway/${visibility.join("/")}`;
  const hidden = await route.PUT(
    new Request(url, {
      method: "PUT",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ hidden: true, reason: "Photos of another venue." }),
    }),
    context(...visibility),
  );
  assert.equal(hidden.status, 200);
  assert.deepEqual(calls[2], [
    visibility.join("/"),
    "",
    session,
    { method: "PUT", body: { hidden: true, reason: "Photos of another venue." } },
  ]);

  const broad = await route.PUT(
    new Request(url, {
      method: "PUT",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ hidden: true, reason: "x", by: "someone" }),
    }),
    context(...visibility),
  );
  const crossOrigin = await route.PUT(
    new Request(url, {
      method: "PUT",
      headers: { origin: "https://attacker.example", "sec-fetch-site": "cross-site", "content-type": "application/json" },
      body: JSON.stringify({ hidden: false }),
    }),
    context(...visibility),
  );
  const elsewhere = await route.PUT(
    new Request("http://local/api/admin/gateway/partners/ptr_brew_bros", {
      method: "PUT",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ hidden: false }),
    }),
    context("partners", "ptr_brew_bros"),
  );
  const queried = await route.PUT(
    new Request(`${url}?hidden=true`, {
      method: "PUT",
      headers: { ...sameOrigin, "content-type": "application/json" },
      body: JSON.stringify({ hidden: false }),
    }),
    context(...visibility),
  );
  assert.deepEqual(
    [broad.status, crossOrigin.status, elsewhere.status, queried.status],
    [400, 403, 404, 404],
  );
  assert.equal(calls.length, 3);
});

test("forwards the Flights view, user checks and both Flights PUTs", async () => {
  const view = await route.GET(
    new Request("http://local/api/admin/gateway/flights"),
    context("flights"),
  );
  const check = await route.GET(
    new Request(
      "http://local/api/admin/gateway/flights/check?userId=%2B919000000010&appVersion=5.23.0&platform=android",
    ),
    context("flights", "check"),
  );
  const unnamed = await route.GET(
    new Request("http://local/api/admin/gateway/flights/check?appVersion=5.23.0"),
    context("flights", "check"),
  );
  assert.deepEqual([view.status, check.status, unnamed.status], [200, 200, 404]);
  assert.deepEqual(
    calls.map((call) => call.slice(0, 2)),
    [
      ["flights", ""],
      ["flights/check", "?userId=%2B919000000010&appVersion=5.23.0&platform=android"],
    ],
  );

  const flight = {
    etag: "etag-1765800000000-12",
    enabled: true,
    minAppVersion: "5.23.0",
    rings: {
      devs: { on: true, regions: [], percent: 100 },
      team: { on: true, regions: [], percent: 100 },
      beta: { on: true, regions: ["UP-gautam-buddha-nagar", "DL"], percent: 100 },
      everyone: { on: true, regions: ["UP-gautam-buddha-nagar"], percent: 10 },
    },
  };
  const members = { etag: flight.etag, devs: ["9000000001"], team: ["9000000002"] };
  const put = (path, body, headers = sameOrigin) =>
    route.PUT(
      new Request(`http://local/api/admin/gateway/${path}`, {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      context(...path.split("?")[0].split("/")),
    );

  const saved = await put("flights/venue_bookings", flight);
  const ringsSaved = await put("flight-rings", members);
  assert.deepEqual([saved.status, ringsSaved.status], [200, 200]);
  assert.deepEqual(calls.slice(2), [
    ["flights/venue_bookings", "", session, { method: "PUT", body: flight }],
    ["flight-rings", "", session, { method: "PUT", body: members }],
  ]);

  const denied = [
    await put("flights/venue_bookings", { ...flight, description: "Book Partner venues" }),
    await put("flights/venue_bookings", { ...flight, minAppVersion: "5.23" }),
    await put("flight-rings", { ...members, devs: ["9000000001", "9000000001"] }),
    await put("flights/venue_bookings", flight, {
      origin: "https://attacker.example",
      "sec-fetch-site": "cross-site",
    }),
    await put("flights/venue_bookings?etag=stale", flight),
    await put("flights/check", flight),
  ];
  assert.deepEqual(
    denied.map((response) => response.status),
    [400, 400, 400, 403, 404, 404],
  );
  assert.equal(calls.length, 4);
});
