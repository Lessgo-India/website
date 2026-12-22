import { expect, test, type Page, type Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { AdminBugSummary } from "../web/lib/adminApi";
import type { Campaign, LauncherIcon } from "../web/lib/adminThemesApi";
import type {
  AdminFlightInput,
  AdminFlightsView,
  FlightRingRule,
} from "../web/lib/adminFlightsApi";

const now = new Date("2026-09-12T10:00:00.000Z").toISOString();
const bugId = "66aa11bb22cc33dd44ee55ff";
const campaignId = "77aa11bb22cc33dd44ee55ff";
const previewId = "99aa11bb22cc33dd44ee55ff";
const userReportId = "88aa11bb22cc33dd44ee55ff";

interface AdminMockState {
  unauthorized: boolean;
  expiresAt: number;
  sessionDelayMs: number;
  activeSessions: Array<Record<string, unknown>>;
  bug: AdminBugSummary;
  userReport: UserReportMock;
  campaignState: string;
  requestCounts: Record<string, number>;
  passwordConfirmation?: Record<string, unknown>;
  flights: AdminFlightsView;
  flightSaves: Array<{ key: string; body: AdminFlightInput }>;
  flightChecks: string[];
  themes: Campaign[];
  launcherIcons: LauncherIcon[];
}

interface UserReportMock extends Record<string, unknown> {
  status: string;
  revision: number;
  reviewHistory: Array<{
    fromStatus: string;
    toStatus: string;
    note: string | null;
    operatorId: string;
    reviewedAt: string;
  }>;
}

const mockStates = new WeakMap<Page, AdminMockState>();

async function mockAdminApi(page: Page): Promise<void> {
  const state: AdminMockState = {
    unauthorized: false,
    expiresAt: Date.now() + 28_800_000,
    sessionDelayMs: 0,
    activeSessions: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        createdAt: now,
        lastSeenAt: now,
        expiresAt: new Date(Date.now() + 28_800_000).toISOString(),
        browser: "Google Chrome",
        device: "Mac",
        ipAddress: "198.51.100.4",
        current: true,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        createdAt: now,
        lastSeenAt: now,
        expiresAt: new Date(Date.now() + 28_800_000).toISOString(),
        browser: "Safari",
        device: "iPhone",
        ipAddress: "203.0.113.7",
        current: false,
      },
    ],
    bug: bugSummary(),
    userReport: userReport(),
    campaignState: "completed",
    requestCounts: {},
    flights: flightsView(),
    flightSaves: [],
    flightChecks: [],
    themes: [],
    launcherIcons: [],
  };
  mockStates.set(page, state);
  await page.route("**/api/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    state.requestCounts[path] = (state.requestCounts[path] ?? 0) + 1;
    if (path === "/api/admin/session") {
      const authorizedAtStart =
        !state.unauthorized && Date.now() < state.expiresAt;
      if (state.sessionDelayMs) {
        await new Promise((resolve) =>
          setTimeout(resolve, state.sessionDelayMs),
        );
      }
      if (!authorizedAtStart) {
        return respond(route, { message: "Your session has expired." }, 401);
      }
      return respond(route, {
        admin: true,
        configured: true,
        userId: "9999999999",
        expiresAt: state.expiresAt,
        statsAvailable: true,
        gatewayReachable: true,
      });
    }
    if (path === "/api/admin/sessions/revoke-others") {
      const revoked = state.activeSessions.filter(
        (session) => !session.current,
      ).length;
      state.activeSessions = state.activeSessions.filter(
        (session) => session.current,
      );
      return respond(route, { revoked });
    }
    if (path === "/api/admin/sessions") {
      if (route.request().method() === "DELETE") {
        const body = route.request().postDataJSON() as { sessionId: string };
        const target = state.activeSessions.find(
          (session) => session.id === body.sessionId,
        );
        state.activeSessions = state.activeSessions.filter(
          (session) => session.id !== body.sessionId,
        );
        return respond(route, {
          revoked: Boolean(target),
          current: target?.current === true,
        });
      }
      return respond(route, { sessions: state.activeSessions });
    }
    if (path === "/api/admin/password/request-otp") {
      return respond(route, {
        challengeId: "33333333-3333-4333-8333-333333333333",
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    }
    if (path === "/api/admin/password/confirm") {
      state.passwordConfirmation = route.request().postDataJSON() as Record<
        string,
        unknown
      >;
      return respond(route, { ok: true });
    }
    if (state.unauthorized || Date.now() >= state.expiresAt) {
      return respond(route, { message: "Your session has expired." }, 401);
    }
    if (path.endsWith("/gateway/health")) {
      return respond(route, {
        checkedAt: now,
        summary: { total: 9, ok: 8, degraded: 1, down: 0 },
        services: [
          "gateway",
          "profile",
          "group",
          "events",
          "user",
          "file-upload",
          "status",
          "transactions",
          "notification",
        ].map((name, index) => ({
          name,
          status: index === 8 ? "degraded" : "ok",
          latencyMs: 32 + index * 17,
          httpStatus: 200,
          detail: index === 8 ? "slow response" : null,
        })),
      });
    }
    if (path.endsWith("/gateway/stats")) return respond(route, adminStats());
    if (path.endsWith("/gateway/trends")) return respond(route, trends());
    if (path.endsWith(`/gateway/bugs/${bugId}`)) {
      return respond(route, { ...bugSummary(), logs: "sanitized log line" });
    }
    if (path.endsWith("/gateway/bugs")) {
      return respond(route, {
        items: [state.bug],
        page: 1,
        pageSize: 20,
        total: 1,
        hasNextPage: false,
        counts: { all: 1, open: 1, resolved: 0 },
      });
    }
    if (path.endsWith(`/gateway/reports/${userReportId}`)) {
      if (route.request().method() === "PATCH") {
        const body = route.request().postDataJSON() as {
          status?: string;
          note?: string;
          revision: number;
        };
        if (body.revision !== state.userReport.revision) {
          return respond(route, { message: "This report changed." }, 409);
        }
        const previous = state.userReport.status;
        state.userReport = {
          ...state.userReport,
          status: body.status ?? previous,
          revision: state.userReport.revision + 1,
          reviewHistory: [
            ...state.userReport.reviewHistory,
            {
              fromStatus: previous,
              toStatus: body.status ?? previous,
              note: body.note ?? null,
              operatorId: "9999999999",
              reviewedAt: now,
            },
          ],
        };
      }
      return respond(route, state.userReport);
    }
    if (path.endsWith("/gateway/reports")) {
      const requestedStatus = new URL(route.request().url()).searchParams.get("status");
      const statuses = ["open", "in_review", "resolved", "dismissed"];
      return respond(route, {
        items:
          requestedStatus === state.userReport.status
            ? [state.userReport]
            : [],
        nextCursor: null,
        counts: Object.fromEntries(
          statuses.map((status) => [
            status,
            status === state.userReport.status ? 1 : 0,
          ]),
        ),
      });
    }
    if (path.endsWith("/gateway/notifications/capabilities")) {
      return respond(route, campaignCapabilities());
    }
    if (path.endsWith("/gateway/notifications/alerts/capabilities")) {
      return respond(route, alertCapabilities());
    }
    if (path.endsWith(`/gateway/notifications/previews/${previewId}`)) {
      return respond(route, campaignPreview("ready"));
    }
    if (path.endsWith("/gateway/notifications/previews")) {
      return respond(route, campaignPreview("queued"));
    }
    if (path.endsWith(`/gateway/notifications/campaigns/${campaignId}`)) {
      return respond(route, campaign(true, state.campaignState));
    }
    if (path.endsWith("/gateway/notifications/campaigns")) {
      return respond(route, {
        items: [campaign(false, state.campaignState)],
        nextCursor: null,
      });
    }
    if (path.endsWith("/gateway/themes")) {
      if (route.request().method() === "PUT") {
        const { etag, catalog } = route.request().postDataJSON();
        if (etag !== state.flights.etag) return respond(route, { message: "Changed" }, 409);
        state.themes = catalog.campaigns;
        state.flights.etag += "-theme";
      }
      return respond(route, {
        ...state.flights,
        environment: "production",
        assetBaseUrl: "https://lessgo.blob.core.windows.net/lessgocontainer/",
        bundledLogoDigests: ["a".repeat(64)],
        flight: { ...state.flights.flights[0], key: "custom_theme", enabled: false },
        launcherIcons: state.launcherIcons,
        catalog: { schemaVersion: 1, campaigns: state.themes },
      });
    }
    if (path.endsWith("/gateway/flights/check")) {
      state.flightChecks.push(new URL(route.request().url()).search);
      return respond(route, {
        flights: { brand_offers: true, venue_bookings: true, online_payments: false },
        ring: "everyone",
        region: { state: "UP", district: "UP-gautam-buddha-nagar" },
        environment: state.flights.environment,
        source: state.flights.source,
        templateVersion: state.flights.templateVersion,
      });
    }
    const flightKey = /\/gateway\/flights\/([a-z][a-z0-9_]+)$/.exec(path)?.[1];
    if (flightKey && route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as AdminFlightInput;
      state.flightSaves.push({ key: flightKey, body });
      if (body.etag !== state.flights.etag) {
        return respond(
          route,
          {
            statusCode: 409,
            message: "Flights changed meanwhile. Reload and try again.",
            code: "flights_changed",
          },
          409,
        );
      }
      state.flights = {
        ...state.flights,
        etag: `${state.flights.etag}-${state.flightSaves.length}`,
        updatedAt: new Date().toISOString(),
        updatedBy: `Admin console (9999999999): ${flightKey}`,
        flights: state.flights.flights.map((flight) =>
          flight.key === flightKey
            ? {
                ...flight,
                enabled: body.enabled,
                minAppVersion: body.minAppVersion,
                rings: body.rings,
              }
            : flight,
        ),
      };
      return respond(route, state.flights);
    }
    if (path.endsWith("/gateway/flights")) return respond(route, state.flights);
    return respond(route, { message: `Unhandled mock ${path}` }, 404);
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await mockAdminApi(page);
});

for (const viewport of [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
]) {
  test(`operations has no horizontal overflow on ${viewport.name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Operations" }),
    ).toBeVisible();
    await expect(page.getByText("Service health")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      .toBe(true);
    if (viewport.name === "desktop") {
      await expect(page.locator("aside").first()).toBeVisible();
      await expect(page.locator(".admin-bottom-nav")).toBeHidden();
    } else {
      await expect(page.locator(".admin-bottom-nav")).toBeVisible();
    }
    await page.screenshot({
      path: testInfo.outputPath(`admin-${viewport.name}.png`),
      fullPage: true,
    });
  });
}

test("Themes stays reachable in a short sidebar and readable on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 360 });
  await page.goto("/admin/flights");
  const themes = page.getByRole("link", { name: "Themes", exact: true });
  await themes.scrollIntoViewIfNeeded();
  await expect(themes).toBeInViewport({ ratio: 1 });
  await themes.click();
  await expect(page.getByRole("heading", { name: "Themes" })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 568 });
  await expect(themes).toHaveAttribute("aria-current", "page");
  await expect(themes).toBeInViewport({ ratio: 1 });
  expect(await themes.locator("span").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("the theme preview is beside the editor on a laptop and one tap away on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 768 });
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  const name = page.getByLabel("Campaign name");
  await name.fill("Winter");
  const preview = page.getByLabel("Day preview");
  await expect(preview).toBeInViewport({ ratio: 1 });
  const field = await name.boundingBox();
  expect((await preview.boundingBox())!.x).toBeGreaterThan(field!.x + field!.width);

  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole("link", { name: "Jump to preview" }).click();
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(name).toHaveValue("Winter");
  const discard = page.getByRole("button", { name: "Discard draft" });
  await discard.scrollIntoViewIfNeeded();
  await expect(discard).toBeInViewport();
  await discard.click({ trial: true });
});

test("seasonal themes preview, preserve drafts, and require explicit publication", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Diwali");
  await page.getByLabel("Add country").selectOption("IN");
  await page.getByLabel("Bundled motif").selectOption("lights");
  await page.getByLabel("Gradient stop 3").fill("#dfe7f2");
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await page.getByLabel("Gradient stop 3").fill("#ffffff");
  await expect(page.getByRole("button", { name: "Publish campaign" })).toBeEnabled();
  await expect(page.getByLabel("Day preview")).toBeVisible();
  await expect(page.getByLabel("Night preview")).toBeVisible();
  await page.getByRole("button", { name: "Android" }).click();
  await expect(page.getByText("Bundled artwork only")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.themes).toHaveLength(0);
  state.flights.etag = "another-edit";
  const publish = async () => {
    await page.getByRole("button", { name: "Publish campaign" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
  };
  await publish();
  await expect(page.getByLabel("Campaign name")).toHaveValue("Diwali");
  await page.getByRole("button", { name: "Keep my draft" }).click();
  await publish();
  await expect(page.getByRole("button", { name: "Copy Diwali" })).toBeVisible();
  expect(state.themes[0]).toMatchObject({ countries: ["IN"], pack: { motif: "lights" } });
  expect(state.themes[0].pack.light.brand[2]).toBe("#dfe7f2");
  expect(state.themes[0].pack.dark.brand[2]).toBe("#ffffff");
  await page.getByRole("button", { name: "Copy Diwali" }).click();
  await expect(page.getByText(/overlaps Diwali/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish campaign" })).toBeDisabled();
  await page.getByRole("button", { name: "Discard draft" }).click();
  await page.getByRole("button", { name: "Edit Diwali" }).click();
  await page.getByLabel("Enabled").uncheck();
  await publish();
  await expect.poll(() => state.themes[0].enabled).toBe(false);
});

test("splash previews follow the draft in both modes without changing the theme or uploading art", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Festival");
  await page.getByLabel("Worldwide").check();
  await page.getByLabel("Gradient stop 1").fill("#b21929");
  await page.getByLabel("Bundled motif").selectOption("snow");
  await page.getByRole("button", { name: "Splash", exact: true }).click();
  const day = page.getByRole("img", { name: "Day splash preview" });
  const night = page.getByRole("img", { name: "Night splash preview" });
  await expect(day).toHaveCSS("background-image", /178, 25, 41/);
  await expect(night).not.toHaveCSS("background-image", /178, 25, 41/);
  await expect(day).toContainText("❄");
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await page.getByLabel("Gradient stop 3").fill("#42876a");
  await expect(night).toHaveCSS("background-image", /66, 135, 106/);
  await page.getByLabel("Bundled motif").selectOption("hearts");
  await expect(night).toContainText("❤");
  const file = { name: "mark.png", mimeType: "image/png", buffer: await readFile("public/admin/icon-192.png") };
  await page.getByLabel("Header logo", { exact: true }).setInputFiles(file);
  await page.getByLabel("Home decoration", { exact: true }).setInputFiles(file);
  await expect(day.locator('img[src^="blob:"]')).toHaveCount(2);
  await page.getByRole("button", { name: "Android", exact: true }).click();
  await expect(day.locator('img[src^="blob:"]')).toHaveCount(0);
  await expect(day).toContainText("❤");
  await page.getByLabel("Bundled motif").selectOption("none");
  await expect(day).not.toContainText("❤");
  await expect(day).toHaveCSS("background-image", /178, 25, 41/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Screens", exact: true }).click();
  await expect(page.getByLabel("Day preview")).toBeVisible();
  await expect(page.getByLabel("Campaign name")).toHaveValue("Festival");
  expect(state.themes).toHaveLength(0);
  expect(state.requestCounts["/api/admin/gateway/themes/assets"]).toBeUndefined();
});

test("Android previews a matching packaged in-app mark but not an unshipped replacement", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("December");
  await page.getByLabel("Worldwide").check();
  await page.getByRole("button", { name: "Publish campaign" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
  await expect.poll(() => state.themes.length).toBe(1);
  state.themes[0].pack.assets.aboutMark = {
    key: "theme-assets/11111111-1111-4111-8111-111111111111.png",
    sha256: "a".repeat(64), width: 468, height: 468, bytes: 12000,
  };
  await page.route("https://lessgo.blob.core.windows.net/**", async (route) =>
    route.fulfill({ contentType: "image/png", body: await readFile("public/admin/icon-192.png") }));
  await page.reload();
  await page.getByRole("button", { name: "Edit December" }).click();
  await page.getByRole("button", { name: "Android", exact: true }).click();
  await expect(page.getByRole("img", { name: "Header logo preview" }).first()).toHaveAttribute("src", /theme-assets/);
  await page.getByRole("button", { name: "Splash", exact: true }).click();
  const mark = page.getByRole("img", { name: "Day splash preview" }).locator('img[src*="theme-assets"]');
  await expect(mark).toHaveCount(1);
  await page.getByLabel("About icon", { exact: true }).setInputFiles({
    name: "new.png", mimeType: "image/png", buffer: await readFile("public/admin/icon-192.png"),
  });
  await expect(mark).toHaveCount(0);
  expect(state.requestCounts["/api/admin/gateway/themes/assets"]).toBeUndefined();
});

test("the theme launcher picker previews release artwork, persists one key, copies and clears it", async ({ page }) => {
  const state = mockStates.get(page)!;
  const [ios, iosDark, android] = await page.evaluate(() =>
    ["red", "blue", "green"].map((color) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 4;
      const context = canvas.getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(0, 0, 4, 4);
      return canvas.toDataURL();
    }),
  );
  const icon = {
    key: "lantern", label: "Lantern Festival", minVersion: { ios: "8.1.0", android: "8.2.0" },
    preview: { ios, iosDark, android },
  };
  state.launcherIcons.push({ ...icon, key: "star", label: "Star" }, icon);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Festival");
  await page.getByLabel("Worldwide").check();
  const none = page.getByRole("radio", { name: "No seasonal icon" });
  const option = page.getByRole("radio", { name: icon.label });
  await expect(none).toBeChecked();
  await expect(page.getByRole("radio", { name: "Star" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Lantern Festival on iOS" })).toHaveAttribute("src", ios);
  await expect(page.getByRole("img", { name: "Lantern Festival on Android" })).toHaveAttribute("src", android);
  await option.check();
  const day = page.getByLabel("Day preview").getByAltText("Launcher icon preview");
  const night = page.getByLabel("Night preview").getByAltText("Launcher icon preview");
  await expect(day).toHaveAttribute("src", ios);
  await expect(night).toHaveAttribute("src", iosDark);
  await page.getByRole("button", { name: "Android" }).click();
  await expect(day).toHaveAttribute("src", android);
  await expect(night).toHaveAttribute("src", android);
  await expect(page.getByLabel("Day preview")).toContainText("8.2.0");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download JSON" }).click();
  const buffer = await readFile(await (await pending).path());
  expect(JSON.parse(buffer.toString())).not.toHaveProperty("launcherIcon");
  await page.getByLabel("Import JSON").setInputFiles({ name: "colors.json", mimeType: "application/json", buffer });
  await expect(page.getByText(/Colors imported/)).toBeVisible();
  await expect(option).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.themes).toHaveLength(0);
  const publish = async () => {
    await page.getByRole("button", { name: "Publish campaign" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("button", { name: "Edit Festival", exact: true })).toBeVisible();
  };
  await publish();
  expect(state.themes[0].pack.launcherIcon).toBe(icon.key);
  expect(JSON.stringify(state.themes)).not.toContain("data:image");
  await page.getByRole("button", { name: "Copy Festival" }).click();
  await expect(option).toBeChecked();
  await page.getByRole("button", { name: "Discard draft" }).click();
  await page.getByRole("button", { name: "Edit Festival" }).click();
  await expect(option).toBeChecked();
  await none.check();
  await expect(day).toHaveCount(0);
  await publish();
  expect(state.themes[0].pack).not.toHaveProperty("launcherIcon");
});

test("theme previews and publication correct only low-contrast tab text", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Christmas");
  await page.getByLabel("Worldwide").check();
  const customize = page.getByLabel("Customize tab accents");
  const fill = page.getByLabel("Fill", { exact: true });
  const label = page.getByLabel("On fill", { exact: true });
  const text = page.getByLabel("Text", { exact: true });
  await customize.check();
  await fill.fill("#ffffff");
  await label.fill("#777777"); // 4.478:1 against white fails even though it rounds to 4.5.
  await expect(label).toHaveValue("#767676");
  await text.fill("#ffffff");
  const dayText = await text.inputValue();
  expect(dayText).not.toBe("#ffffff");
  await expect(page.getByLabel("Day preview").getByRole("button", { name: "home", exact: true })).toHaveCSS("color", "rgb(118, 118, 118)");

  await page.getByRole("button", { name: "Night", exact: true }).click();
  await customize.check();
  await fill.fill("#000000");
  await label.fill("#ffffff");
  await text.fill("#000000");
  const nightText = await text.inputValue();
  expect(nightText).not.toBe("#000000");
  await page.getByRole("button", { name: "Publish campaign" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
  await expect.poll(() => state.themes[0]?.pack).toMatchObject({
    light: { accents: { home: { accent: "#ffffff", onAccent: "#767676", accentText: dayText } } },
    dark: { accents: { home: { accent: "#000000", onAccent: "#ffffff", accentText: nightText } } },
  });
});

test("a color file round-trips all screens without changing the campaign or publishing on import", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/themes");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill("Winter");
  await page.getByLabel("Add country").selectOption("IN");
  await page.getByLabel("Bundled motif").selectOption("snow");
  const downloadColors = async () => {
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download JSON" }).click();
    const downloaded = await pending;
    return JSON.parse(await readFile(await downloaded.path(), "utf8"));
  };
  const template = await downloadColors();
  expect(Object.keys(template).sort()).toEqual(["dark", "light", "schemaVersion"]);
  for (const mode of ["light", "dark"]) {
    expect(Object.keys(template[mode].screens).sort()).toEqual(["groups", "home", "profile", "split", "updates"]);
  }
  template.light.brand[2] = "#ffffff";
  template.light.screens.groups.bg = "#fff4e8";
  template.light.screens.groups.accent = "#c8202f";
  template.light.screens.groups.onAccent = "#c8202f";
  template.dark.screens.profile.grad = ["#272138", "#201928"];
  template.dark.screens.split.chipGlow = "#33997722";
  const upload = (data: string) => page.getByLabel("Import JSON").setInputFiles({
    name: "winter.json", mimeType: "application/json", buffer: Buffer.from(data),
  });
  await upload(JSON.stringify(template));
  await expect(page.getByText(/Colors imported/)).toBeVisible();
  expect(state.themes).toHaveLength(0);
  await page.getByLabel("Tab", { exact: true }).selectOption("groups");
  await expect(page.getByLabel("Day preview")).toHaveCSS("background-color", "rgb(255, 244, 232)");
  await expect(page.getByLabel("Fill", { exact: true })).toHaveValue("#c8202f");
  await expect(page.getByLabel("On fill", { exact: true })).not.toHaveValue("#c8202f");
  await page.getByText("Screen shades", { exact: true }).click();
  await page.getByLabel("Card surface", { exact: true }).fill("#fffafa");
  const exported = await downloadColors();
  expect(exported.light.screens.groups.surface).toBe("#fffafa");
  expect(exported.dark.screens.profile.grad).toEqual(["#272138", "#201928"]);
  expect(exported.dark.screens.split.chipGlow).toBe("#33997722");
  await upload("{");
  await expect(page.getByText(/Invalid JSON/)).toBeVisible();
  await upload(" ".repeat(32769));
  await expect(page.getByText(/up to 32 KiB/)).toBeVisible();
  await upload(JSON.stringify({ ...template, enabled: true }));
  await expect(page.getByText(/Unexpected.*enabled/)).toBeVisible();
  await upload(JSON.stringify({ ...template, schemaVersion: 2 }));
  await expect(page.getByText(/Unsupported schemaVersion/)).toBeVisible();
  template.dark.screens.profile.bg = "#ffffff";
  await upload(JSON.stringify(template));
  await expect(page.getByText(/dark\.screens\.profile\.bg/)).toBeVisible();
  template.dark.screens.profile.bg = "#141310";
  template.dark.screens.profile.ink = "red";
  await upload(JSON.stringify(template));
  await expect(page.getByText(/dark\.screens\.profile\.ink/)).toBeVisible();
  expect(await downloadColors()).toEqual(exported);
  await page.getByRole("button", { name: "Publish campaign" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click();
  await expect.poll(() => state.themes[0]).toMatchObject({
    name: "Winter", countries: ["IN"], enabled: true,
    pack: {
      motif: "snow", assets: {},
      light: {
        brand: exported.light.brand,
        accents: { groups: { accent: "#c8202f", onAccent: exported.light.screens.groups.onAccent } },
        shades: { groups: { bg: "#fff4e8", surface: "#fffafa" } },
      },
      dark: { shades: { split: { chipGlow: "#33997722" } } },
    },
  });
  await page.getByRole("button", { name: "Edit Winter" }).click();
  expect(await downloadColors()).toEqual(exported);
});

test("every admin route fits a phone viewport", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, heading] of [
    ["/admin", "Operations"],
    ["/admin/reports", "User Reports"],
    ["/admin/bugs", "Bug House"],
    ["/admin/notifications", "Notification Centre"],
    ["/admin/flights", "Flights"],
    ["/admin/themes", "Themes"],
    ["/admin/settings", "Settings"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator("header").getByTitle("Sign out")).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(
        `${path.replaceAll("/", "-").replace(/^-/, "") || "admin"}-phone.png`,
      ),
      fullPage: true,
    });
  }
});

test("operations data refreshes only on demand", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();

  const state = mockStates.get(page)!;
  const dataPaths = [
    "/api/admin/gateway/health",
    "/api/admin/gateway/stats",
    "/api/admin/gateway/trends",
  ];
  await expect
    .poll(() => dataPaths.map((path) => state.requestCounts[path] ?? 0))
    .toEqual([1, 1, 1]);

  await page.evaluate(() =>
    window.dispatchEvent(new Event("admin:reconnect")),
  );
  await page.waitForTimeout(250);
  expect(dataPaths.map((path) => state.requestCounts[path] ?? 0)).toEqual([
    1, 1, 1,
  ]);

  await page.getByTitle("Refresh operations").click();
  await expect
    .poll(() => dataPaths.map((path) => state.requestCounts[path] ?? 0))
    .toEqual([2, 2, 2]);
});

test("active campaigns refresh only on demand", async ({ page }) => {
  const state = mockStates.get(page)!;
  state.campaignState = "sending";
  const campaignsPath = "/api/admin/gateway/notifications/campaigns";

  await page.goto("/admin/notifications?view=history");
  await expect(
    page.getByRole("heading", { name: "Campaign history" }),
  ).toBeVisible();
  await expect
    .poll(() => state.requestCounts[campaignsPath] ?? 0)
    .toBe(1);

  await page.waitForTimeout(5_500);
  expect(state.requestCounts[campaignsPath]).toBe(1);

  await page.getByTitle("Refresh campaigns").click();
  await expect
    .poll(() => state.requestCounts[campaignsPath] ?? 0)
    .toBe(2);
});

test("audience preview status refreshes only on demand", async ({ page }) => {
  const state = mockStates.get(page)!;
  const previewPath = `/api/admin/gateway/notifications/previews/${previewId}`;

  await page.goto("/admin/notifications");
  await page.getByRole("button", { name: "Preview audience" }).click();
  await expect(
    page.getByRole("button", { name: "Refresh status" }),
  ).toBeVisible();

  await page.waitForTimeout(1_800);
  expect(state.requestCounts[previewPath] ?? 0).toBe(0);

  await page.getByRole("button", { name: "Refresh status" }).click();
  await expect.poll(() => state.requestCounts[previewPath] ?? 0).toBe(1);
  await expect(page.getByText("Matched", { exact: true })).toBeVisible();
});

test("copies bug details without requesting or including the log", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const detailPath = `/api/admin/gateway/bugs/${bugId}`;

  await page.goto("/admin/bugs");
  await expect(page.locator(`#bug-${bugId}`)).toBeVisible();
  await page.getByRole("button", { name: "Copy details" }).click();
  await expect(
    page.getByRole("button", { name: "Details copied" }),
  ).toBeVisible();

  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Title: Settings screen freezes after retry");
  expect(copied).toContain("Screen: General settings");
  expect(copied).toContain(
    "Description:\nThe save control remains busy after retrying once.",
  );
  expect(copied).not.toContain("sanitized log line");
  expect(mockStates.get(page)!.requestCounts[detailPath] ?? 0).toBe(0);
});

test("tags feedback without showing bug diagnostics", async ({ page }) => {
  mockStates.get(page)!.bug = {
    ...bugSummary(),
    kind: "feedback",
    title: "Recurring events",
    description: "Repeat game night every Friday.",
    screen: null,
    hasLogs: false,
    logCharacters: 0,
  };
  await page.goto("/admin/bugs");
  const card = page.locator(`#bug-${bugId}`);
  await expect(card.getByText("Feedback", { exact: true })).toBeVisible();
  await expect(card.getByRole("heading", { name: "Recurring events" })).toBeVisible();
  await expect(card.getByText("Screen", { exact: true })).toBeHidden();
  await expect(card.getByRole("button", { name: /Show local log/ })).toBeHidden();
});

test("reviews a user report with an internal audit note", async ({ page }) => {
  await page.goto("/admin/reports");
  await expect(page.getByText("Reported Person").first()).toBeVisible();
  await page
    .getByRole("button")
    .filter({ hasText: "Reported Person" })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Spam or scam" })).toBeVisible();

  const reviewPanel = page.locator('section[aria-label="Selected user report"]');
  await reviewPanel.locator("select").selectOption("in_review");
  await reviewPanel.locator("textarea").fill("Checking account activity");
  await page.getByRole("button", { name: "Save review" }).click();

  await expect(page.getByText("Review saved.")).toBeVisible();
  expect(mockStates.get(page)!.userReport).toMatchObject({
    status: "in_review",
    revision: 1,
  });
  expect(mockStates.get(page)!.userReport.reviewHistory).toHaveLength(1);
});

test("session expiry unmounts previously visible admin data", async ({
  page,
}) => {
  const state = mockStates.get(page)!;
  state.expiresAt = Date.now() + 750;
  await page.goto("/admin/bugs");
  await expect(page.locator(`#bug-${bugId}`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lessgo admin" })).toBeVisible(
    {
      timeout: 5_000,
    },
  );
  await expect(page.locator(`#bug-${bugId}`)).toBeHidden();
});

test("an unauthorized reconnect immediately returns to sign-in", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
  mockStates.get(page)!.unauthorized = true;
  await page.evaluate(() => window.dispatchEvent(new Event("admin:reconnect")));
  await expect(
    page.getByRole("heading", { name: "Lessgo admin" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Operations" })).toBeHidden();
});

test("a stale successful session check cannot remount data after invalidation", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
  const state = mockStates.get(page)!;
  state.sessionDelayMs = 400;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(50);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("admin:unauthorized")),
  );
  await expect(
    page.getByRole("heading", { name: "Lessgo admin" }),
  ).toBeVisible();
  await page.waitForTimeout(500);
  await expect(
    page.getByRole("heading", { name: "Lessgo admin" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Operations" })).toBeHidden();
});

test("settings changes password with an OTP-derived credential and revokes sessions", async ({
  page,
}) => {
  await page.goto("/admin/settings");
  await expect(
    page.getByRole("heading", { name: "Active sessions" }),
  ).toBeVisible();
  await expect(page.getByText("Safari on iPhone")).toBeVisible();

  await page.getByRole("button", { name: "Send verification code" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page
    .getByLabel("New password", { exact: true })
    .fill("a-strong-admin-password");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("a-strong-admin-password");
  await page.getByRole("button", { name: "Change password" }).click();

  await expect(
    page.getByText(
      "Password changed. Every other admin session was signed out.",
    ),
  ).toBeVisible();
  const confirmation = mockStates.get(page)!.passwordConfirmation;
  expect(confirmation).toMatchObject({
    challengeId: "33333333-3333-4333-8333-333333333333",
    code: "123456",
  });
  expect(confirmation?.credential).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(confirmation)).not.toContain("a-strong-admin-password");
});

test("manifest, CSP, worker scope, and caches remain admin-safe", async ({
  page,
  request,
}) => {
  await page.goto("/admin");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/admin/manifest.webmanifest",
  );
  const manifest = await (
    await request.get("/admin/manifest.webmanifest")
  ).json();
  expect(manifest).toMatchObject({
    id: "/admin",
    scope: "/admin",
    start_url: "/admin",
    display: "standalone",
  });

  const documentResponse = await request.get("/admin");
  const csp = documentResponse.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");

  await expect
    .poll(() =>
      page.evaluate(async () => {
        if (!("serviceWorker" in navigator)) return "";
        return (await navigator.serviceWorker.ready).scope;
      }),
    )
    .toContain("/admin");

  const cachedUrls = await page.evaluate(async () => {
    const names = await caches.keys();
    const groups = await Promise.all(
      names.map(async (name) => {
        const cache = await caches.open(name);
        return (await cache.keys()).map((entry) => entry.url);
      }),
    );
    return groups.flat();
  });
  expect(cachedUrls.some((url) => url.endsWith("/admin/offline.html"))).toBe(
    true,
  );
  expect(cachedUrls.some((url) => url.includes("/api/admin"))).toBe(false);
  expect(cachedUrls.some((url) => new URL(url).pathname === "/admin")).toBe(
    false,
  );
});

test("alert destinations focus the requested bug, service, and campaign", async ({
  page,
}) => {
  await page.goto(`/admin/bugs?bug=${bugId}`);
  await expect(page.locator(`#bug-${bugId}`)).toBeFocused();

  await page.goto("/admin?focus=health&service=notification");
  await expect(page.locator("#health-service-notification")).toBeFocused();

  await page.goto(`/admin/notifications?view=history&campaign=${campaignId}`);
  await expect(
    page.getByRole("heading", { name: "Campaign history" }),
  ).toBeVisible();
  await expect(
    page.locator('[aria-labelledby="selected-campaign-heading"]'),
  ).toBeFocused();
});

test("offline mode hides authenticated content and reconnects safely", async ({
  page,
  context,
}) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
  await context.setOffline(true);
  await expect(
    page.getByRole("heading", { name: "You’re offline" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Operations" })).toBeHidden();
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
});

test("flights ask before publishing to production and keep other edits through a conflict", async ({
  page,
}) => {
  const state = mockStates.get(page)!;
  await page.goto("/admin/flights");
  await expect(
    page.getByRole("heading", { name: "Flights", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Production", { exact: true })).toBeVisible();

  const brand = page.getByRole("article", { name: "brand_offers" });
  const venue = page.getByRole("article", { name: "venue_bookings" });
  const payments = page.getByRole("article", { name: "online_payments" });
  await expect(
    brand.getByText("Controlled in the Firebase console", { exact: false }),
  ).toBeVisible();
  await expect(brand.getByText("Devs and team")).toBeVisible();
  await expect(
    brand.getByRole("switch", { name: "Beta (brand_offers)" }),
  ).toBeDisabled();

  const share = venue.getByLabel("Share of Everyone (venue_bookings), percent");
  await share.fill("25");
  await expect(
    venue.getByText(
      "On for Devs, Team, Beta in Gautam Buddha Nagar or Delhi, and 25% of Everyone in Gautam Buddha Nagar on 5.23.0+",
    ),
  ).toBeVisible();
  await payments.getByRole("switch", { name: "Team (online_payments)" }).click();
  await expect(payments.getByText("Unsaved changes")).toBeVisible();

  // Someone else turns brand_offers and online_payments off meanwhile.
  state.flights = {
    ...state.flights,
    etag: "etag-theirs",
    flights: state.flights.flights.map((flight) =>
      flight.key === "venue_bookings" ? flight : { ...flight, enabled: false },
    ),
  };

  await venue.getByRole("button", { name: "Save" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Publish venue_bookings to production?",
    }),
  ).toBeVisible();
  await expect(dialog).toContainText("25% of Everyone");
  await dialog.getByRole("button", { name: "Publish" }).click();

  await expect(
    venue.getByText("Not saved: someone else published flights meanwhile.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(brand.getByText("Off for everyone (kill switch)")).toBeVisible();
  await expect(
    payments.getByText("Someone else changed online_payments", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(share).toHaveValue("25");

  await venue.getByRole("button", { name: "Save" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Publish" })
    .click();
  await expect(
    venue.getByText("Published to Production: users get it within a minute."),
  ).toBeVisible();
  await expect(venue.getByRole("button", { name: "Save" })).toBeDisabled();
  expect(state.flightSaves.map((save) => save.body.etag)).toEqual([
    "etag-1",
    "etag-theirs",
  ]);
  expect(state.flightSaves.at(-1)).toEqual({
    key: "venue_bookings",
    body: {
      etag: "etag-theirs",
      enabled: true,
      minAppVersion: "5.23.0",
      rings: {
        devs: { on: true, regions: [], percent: 100 },
        team: { on: true, regions: [], percent: 100 },
        beta: {
          on: true,
          regions: ["UP-gautam-buddha-nagar", "DL"],
          percent: 100,
        },
        everyone: {
          on: true,
          regions: ["UP-gautam-buddha-nagar"],
          percent: 25,
        },
      },
    },
  });
});

test("flights check what one user gets", async ({ page }) => {
  const state = mockStates.get(page)!;
  await page.goto("/admin/flights");
  const card = page.getByRole("region", { name: "Check a user" });
  await card.getByLabel("Phone or user id").fill("+91 90000 00010");
  await card.getByLabel("App version").fill("5.23.0");
  await card.getByLabel("Platform").selectOption("android");
  await card.getByRole("button", { name: "Check" }).click();

  await expect(card.getByText("Gautam Buddha Nagar, Uttar Pradesh", { exact: false })).toBeVisible();
  expect(state.flightChecks).toEqual([
    "?userId=9000000010&appVersion=5.23.0&platform=android",
  ]);
  const answer = card.getByRole("list", { name: "Flights for 9000000010" });
  await expect(answer.getByRole("listitem")).toHaveCount(3);
  await expect(
    answer.getByRole("listitem").filter({ hasText: "online_payments" }),
  ).toContainText("Off");
});

function flightsView(): AdminFlightsView {
  const ring = (on: boolean, regions: string[] = [], percent = 100): FlightRingRule => ({
    on,
    regions,
    percent,
  });
  return {
    environment: "production",
    source: "remote",
    writable: true,
    etag: "etag-1",
    templateVersion: "12",
    updatedAt: now,
    updatedBy: "Admin console (9000000010): brand_offers",
    consoleUrl:
      "https://console.firebase.google.com/project/lessgo-mobile/config/env/firebase-server",
    rings: { devs: ["9000000001"], team: ["9000000002"] },
    flights: [
      {
        key: "brand_offers",
        description: "Offers in Vibes: stories tray, offers and coupons",
        enabled: true,
        minAppVersion: null,
        rings: {
          devs: ring(true),
          team: ring(true),
          beta: ring(true),
          everyone: ring(true),
        },
        controlledBy: "console",
        customRules: [
          { condition: "Devs and team", value: "true" },
          { condition: "Default", value: "true" },
        ],
      },
      {
        key: "venue_bookings",
        description: "Book Partner venues for an event",
        enabled: true,
        minAppVersion: "5.23.0",
        rings: {
          devs: ring(true),
          team: ring(true),
          beta: ring(true, ["UP-gautam-buddha-nagar", "DL"]),
          everyone: ring(true, ["UP-gautam-buddha-nagar"], 10),
        },
        controlledBy: "page",
        customRules: [],
      },
      {
        key: "online_payments",
        description: "Book venues that take their advance online",
        enabled: true,
        minAppVersion: null,
        rings: {
          devs: ring(true),
          team: ring(false),
          beta: ring(false),
          everyone: ring(false),
        },
        controlledBy: "page",
        customRules: [],
      },
    ],
  };
}

function respond(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function bugSummary() {
  return {
    id: bugId,
    title: "Settings screen freezes after retry",
    description: "The save control remains busy after retrying once.",
    screen: "General settings",
    userName: "Reporter",
    userId: "9000000001",
    done: false,
    createdAt: now,
    hasLogs: true,
    logCharacters: 842,
  };
}

function userReport(): UserReportMock {
  return {
    id: userReportId,
    status: "open",
    category: "spam_or_scam",
    detailsPreview: "Repeated unsolicited invitations and payment requests.",
    details: "Repeated unsolicited invitations and payment requests.",
    createdAt: now,
    updatedAt: now,
    revision: 0,
    reporter: {
      userId: "9000000001",
      name: "Reporting Person",
      dpUrl: null,
      deleted: false,
    },
    reportedUser: {
      userId: "9000000002",
      name: "Reported Person",
      dpUrl: null,
      deleted: false,
    },
    reportsAgainstUser: 1,
    finalizedAt: null,
    expiresAt: null,
    reviewHistory: [],
    recentReportsAgainstUser: [
      {
        id: userReportId,
        category: "spam_or_scam",
        status: "open",
        createdAt: now,
      },
    ],
  };
}

function campaignCapabilities() {
  return {
    enabled: true,
    canSend: true,
    audienceConfigured: true,
    firebaseReady: true,
    queue: {
      configured: true,
      reachable: true,
      workers: 1,
      waiting: 0,
      active: 0,
      delayed: 0,
    },
  };
}

function alertCapabilities() {
  return {
    enabled: true,
    configured: true,
    allowed: true,
    activeDevices: 0,
    preferences: {
      enabled: false,
      bugs: false,
      campaigns: false,
      serviceHealth: false,
    },
  };
}

function campaign(withAudit: boolean, state = "completed") {
  return {
    id: campaignId,
    name: "September announcement",
    purpose: "lessgo_update",
    title: "News from Lessgo",
    body: "A new version is available.",
    destination: "home",
    destinationId: null,
    audience: { eventMode: "none" },
    state,
    scheduledAt: now,
    snapshotAt: now,
    startedAt: now,
    completedAt: now,
    cancellationRequestedAt: null,
    failureReason: null,
    progress: {
      snapshottedUsers: 22,
      processedUsers: 22,
      batchesTotal: 1,
      batchesCompleted: 1,
      acceptedUsers: 13,
      partialUsers: 0,
      failedUsers: 0,
      unknownUsers: 0,
      skippedUsers: 9,
      activeTokens: 13,
      acceptedTokens: 13,
      failedTokens: 0,
      prunedTokens: 0,
    },
    operatorId: "9999999999",
    createdAt: now,
    ...(withAudit
      ? {
          audit: [
            {
              action: "completed",
              actorId: "system",
              details: {},
              createdAt: now,
            },
          ],
        }
      : {}),
  };
}

function campaignPreview(state: "queued" | "ready") {
  return {
    id: previewId,
    purpose: "lessgo_update",
    audience: { eventMode: "none" },
    state,
    counts:
      state === "ready"
        ? {
            matchedProfiles: 22,
            preferenceEligibleUsers: 18,
            pushReachableUsers: 13,
            activeTokens: 13,
            excludedMalformedDob: 0,
            excludedByPreference: 4,
            excludedWithoutActiveToken: 5,
          }
        : null,
    failureReason: null,
    completedAt: state === "ready" ? now : null,
    testedAt: null,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  };
}

function trends() {
  return {
    series: Array.from({ length: 30 }, (_, index) => ({
      date: `2026-08-${String(index + 1).padStart(2, "0")}`,
      profiles: 1_400 + index * 3,
      users: 6_500 + index * 7,
      events: 3_700 + index * 6,
      groups: 580 + index,
      buzzes: 190 + index,
      expenses: 2_200 + index * 7,
      transactions: 5_700 + index * 12,
      statuses: 2_100 + index * 4,
    })),
  };
}

function adminStats() {
  return {
    generatedAt: now,
    window: { from: now, to: now, days: 7 },
    users: {
      total: 1_482,
      active: 1_370,
      invitedNotJoined: 112,
      inGraph: 6_701,
      created: 82,
      createdPrev: 71,
    },
    events: {
      total: 3_894,
      upcoming: 93,
      live: 7,
      wrapped: 80,
      archived: 3_714,
      recurring: 65,
      created: 104,
      createdPrev: 98,
      byType: [{ type: "HANGOUT", count: 1_300 }],
      rsvp: { going: 8_200, maybe: 900, noReply: 1_300, declined: 420 },
    },
    groups: {
      total: 612,
      withEvents: 430,
      created: 21,
      createdPrev: 18,
      buzzTotal: 220,
      buzzOpen: 12,
      buzzConfirmed: 170,
      buzzExpired: 38,
      buzzCreated: 31,
      buzzCreatedPrev: 27,
    },
    money: {
      expenses: 2_401,
      expenseValue: 2_234_000,
      settlements: 801,
      transactions: 6_100,
      transactionValue: 2_999_000,
      eventsWithExpense: 844,
      created: 72,
      createdValue: 120_400,
      createdPrev: 63,
      transactionsCreated: 150,
      transactionsCreatedPrev: 140,
    },
    vibes: {
      total: 2_210,
      active: 88,
      created: 98,
      createdPrev: 89,
      interest: 942,
    },
    files: {
      documents: 430,
      documentsCreated: 22,
      photos: 3_120,
      photosCreated: 180,
    },
    ratios: {
      guestsPerEvent: 4.3,
      membersPerGroup: 8.8,
      expenseAttachRate: 0.217,
      signupRate: 0.221,
      buzzConversion: 0.817,
      avgExpenseValue: 930.45,
    },
  };
}
