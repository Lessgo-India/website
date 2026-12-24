Workspace: Collecting workspace information# Lessgo — Hangouts made easy

![Lessgo Logo](https://lessgo-asset.s3.ap-south-1.amazonaws.com/images/logo.png)

The Lessgo website. It does four jobs:

1. **Marketing site** — static, server-rendered pages that explain the product and
   drive app installs.
2. **Web client** — shareable event deep links (`/e/:id`) so an invited guest can
   RSVP in a browser without installing the app.
3. **Admin portal** — an authenticated operations dashboard with service
   health, product activity, platform insights and Bug House triage. Its **Partners** section
   (`/admin/partners`, dummy data for now) onboards merchants — their category
   decides the partner type: in-store, online checkout code or bookings via
   the partner's API — issues their logins (user ID + one-time temporary
   password), approves online integrations for production ("go-live"), and
   reviews their campaigns before they reach the app. Its **Flights** section
   (`/admin/flights`, below) rolls app features out by ring and region.
5. **Design system** — the public `/design` catalogue documents the native
   app's brand, color palettes, typography, iconography, components, layout,
   motion and voice. A host rewrite serves the same page at
   `https://design.lessgo.in`.
4. **Partner portal** (`/partner`, prototype on dummy data) — brands sign in
   with the user ID Lessgo issues them and run offer campaigns for the app's
   Vibes tray (State/District, age and gender targeting). In-store partners
   redeem guests' vouchers at the counter; online partners (shops,
   ticketing/travel platforms) see their orders or bookings and connect their
   checkout or booking API under Integrations. Every partner edits a Partner
   page (shown in the app and on the website at `/venues/<handle>`) and
   answers groups' queries; in-store partners also take Lessgo-hosted venue
   bookings per outlet and see booking insights. New bookings and questions show
   up under a bell and, once turned on, as device (PWA) notifications. Demo
   logins are listed on
   `/partner/login`, and logins issued from Admin → Partners work there in the
   same browser. The backend switch-over steps are in
   `web/lib/partner/config.ts` and `web/lib/adminPartnersApi.ts`.

## ✨ What's here

- **Install-first marketing pages** built on the native app's real design
  language — five domain accents (Events lime, Groups orange, Split emerald,
  Vibes coral, Profile purple) over the `#F1EEFF` / `#0E0B24` bases.
- **App mockups drawn in HTML/CSS**, not screenshots. Zero image weight, sharp at
  any DPR, and they restyle with the theme.
- **Light and dark themes**, applied before first paint so there is no flash.
- **Consent-gated analytics** — PostHog only loads after opt-in.
- **WCAG 2.2 AA baseline** — skip link, visible focus, keyboard-operable FAQ,
  and a full `prefers-reduced-motion` fallback for every animation.
- **SEO plumbing** — per-route metadata, `sitemap.xml`, `robots.txt` and JSON-LD
  (`Organization`, `MobileApplication`, `FAQPage`, `BreadcrumbList`).

## 🛠 Technologies

- **Next.js 16** (App Router) — marketing routes are static, `/e/:id` is SSR
- **React 19** and **TypeScript**
- **Tailwind CSS** — tokens mirror the app's `constants/theme.ts`
- **MongoDB** — persistent, duplicate-safe early-access signups
- **Firebase Web SDK** — phone/OTP auth for the web client
- **Lucide React** — icons
- **PostHog** — product analytics, loaded via snippet only after consent

No animation library and no analytics SDK: entrances use a small
IntersectionObserver hook, and everything else is CSS. Node 20.19+ is required.
Linting is ESLint 9 flat config (`eslint.config.mjs`) — `next lint` was removed
in Next 16.

## 🚀 Getting started

### Prerequisites

- Node.js 20.19 or newer
- npm

### Installation

1. Clone and install

   ```bash
   git clone https://github.com/yourusername/lessgo-website.git
   cd lessgo-website
   npm install
   ```

2. Configure the environment

   ```bash
   cp .env.local.example .env.local
   ```

   The marketing pages render without any of it. The web client needs
   `NEXT_PUBLIC_BACKEND_API` and the `NEXT_PUBLIC_FIREBASE_*` values; analytics
   needs `NEXT_PUBLIC_POSTHOG_KEY`; the early-access form needs the server-only
   `MONGODB_URL` and, optionally, `MONGODB_DB`. `/admin` additionally needs
   `ADMIN_USERS`, `ADMIN_SESSION_SECRET`, `ADMIN_GATEWAY_URL`, and
   `ADMIN_GATEWAY_KEY` as documented in `.env.local.example`.

3. Run it

   ```bash
   npm run dev        # dev server
   npm run lint       # eslint (flat config)
   npm run typecheck  # tsc --noEmit
   ```

4. Open `http://localhost:3000`

## Account deletion

The consumer `/delete-account` page uses the same durable gateway workflow as
the mobile app:

1. `POST /users/:userId/account-deletion` authenticates the verified Firebase
   account and sends `{ jobId }` with `Idempotency-Key: jobId`.
2. The browser saves the returned job ID and scoped recovery token before
   `POST /account-deletions/:jobId/start`. Starting sends the same idempotency
   key and `x-account-deletion-token`, without Firebase authentication.
3. `GET /account-deletions/:jobId` polls every two seconds using only the recovery
   token. Success requires `completed` and confirmed cleanup of every component.

Recovery progress is kept in localStorage under
`lessgo.account-deletion-recovery.v1`. Reloading or returning to the page in the
same browser resumes the job, even after Firebase access is removed. Blocked or
failed storage prevents destructive submission; do not clear site data while
deletion is pending. The completed phase retains the original Firebase UID
until identity-safe local sign-out and storage cleanup finish, so a newer
signed-in account is not signed out by the old deletion.

The gateway must have its durable account-deletion storage enabled. No legacy
`DELETE /users/:userId/account` call is used by the website.

Run the focused workflow and deletion-route analytics tests with
`npm run test:delete-account` (Node 22.6+ for `--experimental-strip-types`).

## 📦 Building for production

```bash
npm run build
npm run start   # respects $PORT
```

`next/font` downloads the Outfit, Inter and Space Mono files at build time, so
the build step needs network access.

### Design subdomain

The app rewrites only `/` on the `design.lessgo.in` host to `/design`, leaving
Next.js assets and the main Lessgo routes untouched. To publish the subdomain:

1. Add `design.lessgo.in` as a custom domain on the Railway website service.
2. Create the CNAME Railway provides in Cloudflare DNS for the `design` host.
3. Keep Cloudflare SSL/TLS in **Full (strict)** mode and verify
   `https://design.lessgo.in` after Railway issues the certificate.

For the Bug House feedback tab, deploy the notification service, then the
gateway, this website, and mobile last. Feedback and feature requests share
the report queue and alerts but have a Feedback tag and no app logs.
The website never receives the gateway admin key in browser code;
its route handler keeps that credential server-side and
allowlists only documented admin operations.

### Smart app download link

Share **`https://go.lessgo.in/invite`** in generic app invitations. The standalone
[Cloudflare Worker](workers/app-link/index.ts) redirects Android to Google Play
and recognized iOS devices to the configured App Store listing. Desktop,
unknown-device, iPad desktop-mode, and messaging-preview requests receive a
branded page with manual store choices and a large illustrated Open Graph/Twitter
preview. `/`, `/app`, `/app/`, and `/invite/` also work for existing links.
Page responses are not cached, and incoming query parameters never select
a destination or enter the page.

The fresh `/invite` URL avoids messaging-app caches of the old logo preview;
already-sent messages can retain their cached cards. The versioned
[1200x630 PNG](workers/app-link/assets/social/app-invite-v4.png) uses the app's
Outfit/Inter typography and domain colours. It is served as a static Worker
asset before platform routing, so an Android image request cannot be redirected
to Google Play. The image has an immutable cache policy; change its filename
and metadata together when publishing a new image. Earlier versions stay
published for previews that still reference them.

The banner and landing controls reuse the website's official, unmodified
App Store/Google Play badges on neutral backgrounds, and both link to the live
listings. If the iOS binding is ever empty, its badge falls back to a
non-clickable state explicitly marked "Coming soon" instead of a broken link.
The Go endpoint also serves the same multi-resolution favicon as the website
at `/favicon.ico`, with a matching icon link and Apple touch icon.

To regenerate the committed banner from the website root, run
`npm run preview:generate`. The [generator](scripts/generate-app-invite-preview.mjs)
uses the existing Next.js image renderer and fetches pinned public Google Font
files and the existing Lessgo logo; it requires network access but no new
dependencies. It also copies the existing website badges and favicon into
the static asset directory. The generated assets are committed, so Worker CI/deployments do not
need the font downloads.

The Worker is an independent package/deployment, not a Railway route, so the
website's Node runtime and dependencies stay unchanged. It requires Node
**22.12+**; CI uses Node 24:

```bash
cd workers/app-link
npm ci
npm test
npm run typecheck
npm run deploy:check
npm run dev
```

Store URLs are public bindings in [wrangler.json](workers/app-link/wrangler.json).
`ANDROID_APP_URL` must be the HTTPS Google Play listing for `com.lessgo.india`,
and `IOS_APP_URL` the HTTPS App Store listing for app ID `6812147102`
(`https://apps.apple.com/in/app/lessgo-hangouts-made-easy/id6812147102`).
Production and staging use the same bindings, and the tests require both to
match the live listings. An empty `IOS_APP_URL` is only a safety fallback: iOS
visitors then get the branded page with an explicit "Coming soon" badge instead
of a broken redirect. The Next.js site's store badges, structured data and
Safari Smart App Banner read the same listings from `web/lib/config.ts`; change
both places together.

Deployment:

1. Use an account authorized for the active `lessgo.in` Cloudflare zone.
   Authenticate with `npx wrangler login`, or supply a suitably scoped
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` outside source control.
2. From the reviewed staging branch, run `npm run deploy:staging`. This publishes
   a separate `lessgo-app-link-staging` Worker on its `workers.dev` hostname;
   it never attaches to the production domain.
3. Promote staging to main through the normal release/version workflow, then
   run `npm run deploy` from main. Cloudflare creates the `go.lessgo.in` DNS
   record and HTTPS certificate. Do not create a CNAME to `workers.dev` or
   overwrite an existing hostname without checking its owner.
4. Verify an Android request returns `302` to Google Play, an iOS request
   returns `302` to the App Store listing, and desktop and
   preview requests return the branded HTML. Check `Cache-Control: no-store`.
5. Publish the endpoint before distributing the mobile app update that uses it.

The [Worker CI workflow](.github/workflows/app-link.yml) validates both deployment
configurations without credentials; deployment is explicit from the approved
release branch. No database, app-install detection, tracking script, or
deferred-deep-link SDK is involved. Existing `/e/:id` browser RSVP links are
unchanged. Opening installed-app content and preserving invitations through
installation require a separate Universal Links/App Links implementation.

## 🤝 Partner portal

### Installable mobile app

Every `/partner` route publishes the Partner Portal manifest and registers a
service worker scoped to `/partner`. Partners can install it from the browser
or from **Settings → Partner app**; iPhone and iPad users use Safari's
**Share → Add to Home Screen** action.

The worker caches only versioned frontend assets, app icons, and the dedicated
offline reconnect screen. It never caches authenticated partner pages or
`/api/*` responses, so campaign, redemption, order, and account data still
requires a live connection. It also shows booking and question alerts sent
with Web Push (see [Notifications](#notifications)).

### Backend mode

The merchant portal (`/partner`) and Admin → Partners run on dummy data kept in
the browser until the site is built with
`NEXT_PUBLIC_PARTNER_PORTAL_BACKEND=true`. Then:

- **Portal** → this site's BFF, `app/api/partner/*`
  ([`web/lib/partner/partnerBff.ts`](web/lib/partner/partnerBff.ts)) → the
  gateway's BFF-only `/partner-auth/*` and `/partner/*` routes (it sends
  `x-partner-portal-key` from the server-only `PARTNER_GATEWAY_KEY`) →
  `backend-offers-service`. The session token lives only in the httpOnly
  `lessgo_partner_session` cookie (SameSite=Lax, Secure in production, at most
  8 hours); the browser never sees it or the key.
- **Admin → Partners** → the existing admin BFF
  (`/api/admin/gateway/*`, allowlisted in
  [`web/lib/adminGatewayPolicy.js`](web/lib/adminGatewayPolicy.js)) → the
  gateway's `/admin/partners…` routes.

| Browser → this site | → Gateway | Session cookie |
| --- | --- | --- |
| `POST /api/partner/login` | `POST /partner-auth/login` | set when `kind` is `signed_in` (token stripped from the body) |
| `POST /api/partner/login/first-password` | `POST /partner-auth/first-password` | set (token stripped) |
| `GET /api/partner/session` | `GET /partner-auth/session` | cleared on a 401 |
| `POST /api/partner/logout` | `POST /partner-auth/logout` | always cleared (204) |
| `POST /api/partner/media` | `POST /partner-media` (multipart `kind` + `file`) | sent as `x-partner-session`; cleared on a 401 |
| `GET/POST/PUT/PATCH/DELETE /api/partner/<path>` | same method on `/partner/<path>` + query | sent as `x-partner-session`; cleared on a 401 |

Only `x-partner-session`, `idempotency-key`, `x-partner-client-ip`,
`x-request-id` and `content-type` are forwarded. Mutations must be same-origin
JSON (64 KB max), paths are plain `[A-Za-z0-9_.:-]` segments, and gateway
statuses and JSON bodies (`message`, `code`, `details`) pass through unchanged.
The two uploads are the exception to JSON: the public application logo and
Partner page media, one file per request — `kind` `logo`, `cover` or `gallery`
takes a JPG, PNG or WebP up to 10 MB, `brochure` a PDF or image up to 25 MB.

Submitting a campaign and confirming a redemption send an `Idempotency-Key`
that names the user's action, not the request: the campaign wizard and the
Redeem console reuse it on every retry until one succeeds
([`web/lib/partner/idempotency.ts`](web/lib/partner/idempotency.ts)), so a
retry after a timeout gets the first result back instead of writing twice.

To run it locally:

1. Start `backend-offers-service` on port 8790 (`npm run seed:demo` creates
   the demo partners).
2. Start `gateway-service` on port 8090 (`PORT=8090`) with
   `OFFERS_SERVICE_URL=http://localhost:8790`, the offers service's
   `INTERNAL_API_KEY` and a random `PARTNER_PORTAL_API_KEY`.
3. In this site's `.env.local`:

   ```bash
   NEXT_PUBLIC_PARTNER_PORTAL_BACKEND=true
   PARTNER_GATEWAY_URL=http://localhost:8090
   PARTNER_GATEWAY_KEY=<the gateway's PARTNER_PORTAL_API_KEY>
   # Admin → Partners goes through the admin BFF:
   ADMIN_GATEWAY_URL=http://localhost:8090
   ADMIN_GATEWAY_KEY=<the gateway's ADMIN_API_KEY>
   ```

4. Restart `npm run dev` (or rebuild): `NEXT_PUBLIC_*` values are inlined at
   build time. Sign in at `/partner/login` with a seeded login, e.g.
   `stylecart.owner` / `Lessgo@2026`.

Without `PARTNER_GATEWAY_URL` (or its fallbacks) and `PARTNER_GATEWAY_KEY`,
`/api/partner/*` answers `503 not_configured`. Run `npm run test:partner` for
the BFF and portal rules and `npm run test:admin-policy` for the admin
allowlist and the admin/portal Content-Security-Policy.

### Partner page, venue bookings & queries

| Page | Who | Calls (`/api/partner/…`) |
| --- | --- | --- |
| `/partner/page` — public page editor with a live phone preview | owners, managers | `venue-profile` (GET/PUT), `venue-profile/publish`, `media` |
| `/partner/venue-bookings` — bookings (with the guest's phone) and their actions | owners, managers; cashiers see their outlet | `bookings`, `bookings/:id`, `bookings/:id/actions` |
| `/partner/venue-bookings/insights` — bookings, guests, requests answered, auto-declines, questions and advances for 7–180 days; daily bookings, popular times (IST weekday × hour), top units and outlets | owners, managers | `venue-analytics?days&outletId` |
| `/partner/venue-bookings/setup` — one booking type per outlet, how new bookings are handled, how guests pay, dates, availability preview; payment details and online payments for owners | owners, managers | `booking-setup` (+ `/:outletId`, `/dates`, `/availability`), `payout`, `online-payments` (+ `/start`, `/onboarding-link`, `/refresh`) |
| `/partner/queries` — inbox and replies | owners, managers | `queries`, `queries/:id`, `queries/:id/messages` |

Venue bookings exist for in-store partners only; every partner type has a page
and queries. The shapes are in
[`web/lib/partner/venueTypes.ts`](web/lib/partner/venueTypes.ts), mirrored
from `backend-offers-service`. Saving the page's hours or an outlet's setup can
answer `409 bookings_exist` with `details.refs` when the change would move
active upcoming bookings off the slots; both editors show the message and the
refs. Renaming a unit keeps its `id` and is always allowed.

Each outlet handles new bookings one way — ask me (`manual`), accept
automatically (`instant`) or decline automatically (`decline`) — and a date can
switch bookings off or use a different approval (`PUT …/dates`
`{ date, closed, note?, approval? }`). Pending bookings wait for the partner and
close by themselves only once their time has passed. Auto-declined bookings
show an “Auto-declined” badge and offer “Accept anyway” while the slot is free
(`409 slot_unavailable` otherwise, shown as the server's message). In dummy mode the
bookings are re-made for the current day each day, and uploads stay in the
browser (images shrunk to data URLs, PDFs as object URLs for that tab).
Insights are worked out with the offers service's rules
([`web/lib/partner/venueAnalytics.ts`](web/lib/partner/venueAnalytics.ts))
from the demo bookings and questions.

A published page links to its public web page (below). When Lessgo hides a
page from the app (`hiddenByLessgo` on `venue-profile`), the Partner page shows
why and who to contact, the page stays editable, and every outlet's setup lists
it as the reason guests can't book.

**Admin → Partners** shows each partner's **Partner page & bookings**: page
status (live, draft, hidden by Lessgo with who, when and why), what's missing
to publish, a link to the public page, every outlet's booking type, on/off,
approval and blockers, and the window's stats (bookings by status,
auto-declined, guests, upcoming, advances received and to refund, questions by
status) — `GET /admin/partners/:id/venue?days`. **Hide from the app** (a reason
of 5+ characters, which the partner sees) and **Show again** call `PUT
/admin/partners/:id/venue/visibility { hidden, reason? }`; the directory has
the totals across partners (`GET /admin/venues/stats?days`: pages live,
drafts and hidden, outlets taking bookings, bookings by status, the most
booked partners). The admin BFF allowlists those paths (`?days` 1–365; the
PUT's body is checked by shape), and dummy mode computes the same views from
the demo store.

### Online advances (Cashfree)

An outlet can take its advance (full price, a fixed amount, per guest or a
percentage, like **Advance via UPI**) as an **Online advance**
(`online_prepay`): guests pay online — UPI, cards or netbanking — into the
partner's **own Cashfree account**. Lessgo is a Cashfree *Embedded Payments
Partner*: it creates each partner as a Cashfree sub-merchant, the money
settles to the venue, Cashfree's fees apply and Lessgo takes none. UPI
advances (`upi_prepay`) are unchanged.

- **Online payments card** (setup page, owners only — permission `payouts`,
  feature `bookings`; hidden, with the **Online advance** option, when
  `GET online-payments` says `available: false`): *not started* → a short
  explainer and **Start online payments** (registered business name prefilled
  from the legal name, email from the owner, a required 10-digit mobile;
  `POST online-payments/start`) → *pending* → **Verify with Cashfree** (`POST
  online-payments/onboarding-link` opens Cashfree's KYC page in a new tab,
  valid about an hour, also shown as a link) and **Check status** (`POST
  online-payments/refresh`) → *active* (merchant ID and contact on file).
  *Rejected* and *suspended* accounts point to Cashfree support. A **Test
  mode** / **Sandbox** badge shows outside production. Cashfree sends the owner
  back to `/partner/venue-bookings/setup?payments=onboarding`, which re-checks
  the account once and says where it stands. 409 `merchant_email_taken`, 422
  `payments_rejected` and 409 `not_configured` show the server's message.
- **Setup form**: “Online advance” takes the same advance fields as UPI; until
  online payments are active it explains what's missing and links to the
  card, and the outlet's `problems` include “Finish setting up online payments
  under Payment details to take online advances.” Managers can't see the
  account (owners only), so they always get the option; where online payments
  aren't offered the server refuses it with a 422.
- **Bookings**: online advances read “Paid online <time>”, “Waiting for the
  online advance” or “Last try failed”; refunds “Refund in progress”,
  “Refunded”, or “Automatic refund failed — refund the guest yourself, then
  mark it refunded”. There's no **Mark advance received** for them (the gateway
  verifies payments) and **Mark refunded** only appears once an automatic
  refund failed. The inbox adds `booking_paid` (“Advance paid online”) and
  `booking_refund_failed` (“Refund failed — refund it yourself”).
- **Checkout pages** (public, `noindex`, no site chrome, analytics, consent
  banner or website sign-in): the app opens
  `/pay/venue/<bookingId>#session=<payment_session_id>&mode=<sandbox|production>&order=<orderId>&amount=<paise>&venue=<name>`
  in the phone's browser. The session stays in the fragment — read in the
  browser, never sent to the server — and the page shows “Pay ₹X advance to
  <venue>”, loads Cashfree's JS SDK v3 and opens its checkout
  (`Cashfree({ mode }).checkout({ paymentSessionId, redirectTarget: '_self' })`)
  by itself once per order, with a **Pay** button for retries. A missing or
  malformed fragment (or one for another booking) says “This payment link is
  incomplete. Go back to Lessgo and tap Pay again.” Cashfree returns guests to
  `/pay/venue/<bookingId>/done?order_id=…`, which never claims success (the
  offers service learns it from Cashfree's webhook): “Payment submitted —
  we’re confirming it” and **Open Lessgo** (`myapp://venues/bookings/<id>`).
  [`proxy.ts`](proxy.ts) gives `/pay/*` its own nonce CSP: scripts from
  `https://sdk.cashfree.com` only, and `connect-src`, `frame-src` and
  `form-action` limited to `sdk.cashfree.com`, `api.cashfree.com`,
  `sandbox.cashfree.com`, `payments.cashfree.com` and
  `payments-test.cashfree.com` (the rest of the site is unchanged); `/pay/`
  is also `X-Robots-Tag: noindex` and disallowed in `robots.txt`. Cashfree
  only opens checkouts on whitelisted domains — add the site's domain in the
  Cashfree dashboard before going live.

In dummy mode online payments are available in test mode: starting them makes
the account active at once and there's never a verification link. Brew Bros'
account is already active, and its Whitefield outlet takes ₹200-a-guest
online advances (paid, waiting, a failed try, refunded and a failed refund);
declining or cancelling a paid one refunds it automatically a minute later.

### Public Partner pages

`/venues/<handle>` is a partner's page on the website, server-rendered from
`GET {NEXT_PUBLIC_BACKEND_API}/public/venues/:handle` (the gateway's
`/public/venues*`, no sign-in): cover, logo, venue type, open now, about,
photos, menus, hours, outlets with directions and whether they take bookings,
contacts, amenities, price and live offers, with an app download section. It
sets OG/Twitter cards from the cover (or logo), a canonical URL, `index,
follow`, and JSON-LD (a `LocalBusiness` per outlet with address, pin, phone
and opening hours, plus breadcrumbs). Unknown, unpublished, hidden or
suspended pages are a 404; a backend outage is an error, not a 404.
`/venues` lists every live page by name (`GET /public/venues`), and the sitemap
adds each page with its `updatedAt` (it still renders when the backend is
unreachable). Images load straight from the partner media storage, as these
marketing pages sit outside the portal's Content-Security-Policy.

### Notifications

New bookings (request, confirmed, advance due, declined automatically),
advances reported or paid online, failed online refunds, guest cancellations
and guest questions or replies reach
the logins on the partner's **alert list** — by default the owners; counter
staff on it only get bookings at their own outlet, never questions. Owners
choose the list under **Settings → Notifications** (`PUT
notifications/settings { recipientUserIds }`, permission
`notifications.settings`); everyone else sees it read-only and whether they
get alerts (`GET notifications/settings`).

- **Bell** (every login, permission `notifications`): in the sidebar on
  desktop and the header on phones, with the unread count (`9+` past nine) from
  `GET /api/partner/notifications/unread` — every minute while the tab is
  visible, when it comes back into focus, and as soon as the service worker
  shows a push. It opens the login's inbox (`GET notifications?before&limit`,
  newest first; **Load older** sends the opaque `nextBefore` cursor back
  unchanged as `before`) with **Mark all read** (`POST notifications/read`).
  Opening a notification marks it read (`{ ids }`) and follows its link.
- **Deep links**: `/partner/venue-bookings?booking=<id>` opens that booking and
  `/partner/queries?query=<id>` that thread, even outside the page's filters
  (they're loaded by id). The query string survives signing in again.
- **This device (Web Push)**: **Turn on notifications** asks for permission,
  subscribes the `/partner` service worker with the server's VAPID key
  (`push.publicKey`) and sends the browser's `PushSubscription.toJSON()` to
  `POST notifications/push-subscriptions`; **Turn off** and signing out send
  `DELETE notifications/push-subscriptions { endpoint }` and unsubscribe the
  browser. A browser belongs to the login that turned it on last (up to 10
  devices a login), and only the big browser push services are accepted.
  [`public/partner-sw.js`](public/partner-sw.js) shows each push
  (`{ title, body, url, tag, kind }`; a newer alert for the same booking or
  question replaces the older one) and on a click focuses an open portal
  window and navigates it to `url`, or opens one. iPhone and iPad only get
  Web Push in the app added to the Home Screen (iOS 16.4+), which the card
  explains; without VAPID keys on the server only the bell works.

In dummy mode the inboxes are made from the demo bookings and questions (Brew
Bros alerts its owner, manager and HSR counter login), and nothing can reach a
device, so **This device** offers **Send a sample notification** instead —
shown through the service worker and opening its booking or question like a
real alert.

### Outlets, campaigns & team

Partners run their own account; every change below is also checked by the
offers service, and the portal mirrors its rules in
[`web/lib/partner/rules.ts`](web/lib/partner/rules.ts).

- **Outlets** (`/partner/outlets`; changes: owners, permission `outlets.write`):
  **Edit** (`PUT outlets/:id`, the same checks as adding one; a new name
  carries over to upcoming bookings, while moving the outlet — another
  district, or the map pin more than ~10 m — is refused with 409
  `bookings_exist` until its upcoming venue bookings are over or cancelled),
  **Pause / Reopen**, and **Remove**. The removal dialog asks `GET
  outlets/:id/removal` first: while active counter staff work there (→
  **Settings → Team**) or a running campaign — in review, scheduled, live or
  paused — has no other open outlet (→ the campaign), it explains what to do
  instead. Otherwise it says what will happen: upcoming bookings are cancelled
  and guests told, online advances are refunded automatically, paid UPI
  advances become **Refund due** for the partner to refund, and campaigns that
  list other outlets too drop it. `DELETE outlets/:id` archives the outlet
  (`status: "removed"`: gone from the portal, the app and booking; the admin
  partner page shows it as **Removed**) and returns what it did, with a link to
  Venue bookings when refunds or leftover bookings need attention. Repeating it
  is safe: it finishes a removal that was cut short.
- **Campaigns** (permission `campaigns.write`: owners and managers): besides
  Pause / Resume, **End now** for live or paused ones (no new claims; coupons
  already claimed stay valid until they expire), **Change end date** for live
  or paused ones (`PATCH campaigns/:id/schedule { endAt }` — at least an hour
  from now and at most 180 days after the start, checked before it's sent), and
  **Withdraw from review** (`PATCH campaigns/:id { status: "draft" }`): a
  withdrawn campaign is shown as **Withdrawn**, and **Edit & submit** sends it
  back to review with the wizard, like a rejected one (`PUT campaigns/:id {
  draft }`). Scheduled campaigns can't be ended.
- **Team** (**Settings → Team**; owners and managers see the list, owners —
  permission `team.write` — change it): **Add login** for a manager or counter
  staff at one outlet (`POST team`) shows the temporary password once, with a
  copy button, the invite text and whether it was emailed. For each login other
  than the owners and your own: **Turn off / Turn on** (turning off signs it
  out), **Move to outlet** for counter staff, and **Reset password** (a new
  temporary password, shown once). Counter staff can't be turned back on at a
  removed outlet — move them first.

In the admin console a campaign review is pinned to the submission on screen:
`POST /admin/campaigns/:id/review` sends the campaign's `reviewRevision`, and
when the partner has withdrawn and resubmitted it meanwhile (409
`review_stale`) the card says so and reloads the campaign.

Dummy mode applies the same rules to the demo data: Brew Bros' Indiranagar and
HSR outlets have counter-staff logins, so their removal points to Team, while
Whitefield can go (its online advances are refunded); removing Strike Zone's
Lower Parel outlet leaves UPI advances to refund.

## Admin → Operations

`/admin` → **Overview** puts service health and Lessgo product activity alongside
four independent reports:

| Source | Metrics |
| --- | --- |
| Sentry | Error events and distinct issues |
| Cloudflare | HTTP requests, cache hit rate, 5xx responses and data served |
| Google Play Console | User-perceived crash and ANR rates from Android vitals |
| Firebase Analytics (GA4) | Active users, new users and sessions. GA4 new users are not Lessgo account signups. |

The 1/7/15/30-day selector changes both the rolling product window and the
requested report window. Each source shows its own coverage and check time:
completed days can differ by time zone, and Play may publish crash and ANR
rates for different days. Gaps in daily charts are not zeroes. **Refresh**
requests a new snapshot on demand; the gateway can reuse readings for up to
five minutes. Service health and **All time** are independent of the window.

The browser makes one authenticated `GET /api/admin/gateway/insights?days=7`
request for the reports. The [admin policy](web/lib/adminGatewayPolicy.js)
requires exactly one `days` value from the selector and forwards the read to
`GET /admin/insights?days=7`. Configure providers on **gateway-service** only;
no provider credentials or additional public environment variables belong in
this site. Only links to the providers' HTTPS consoles open outside the site.

An unconfigured source, an empty report and a failed request are shown
separately from service health. An older gateway without this endpoint still
serves the rest of Operations. After a failed refresh, only a snapshot for the
same window can remain visible, with a warning.

Run `npm run test:admin-policy` for the authenticated route and query rules.
After `npm run build`, `npm run test:admin-e2e -- --grep operations` exercises
the overview with local Playwright fixtures, without live provider access.

## 🛫 Admin → Flights

`/admin/flights` rolls features out by ring and region. The gateway evaluates
flights from a Firebase Remote Config server template per environment (local:
a JSON template file) and publishes the changes made here to it. The page
shows the environment (production in red), the template's source and version,
and the last change and who made it, with a link to the Firebase console.

- **Rings**: Devs and Team are lists of Lessgo user ids (a phone number such as
  `+91 90000 00010` becomes its id); everyone else is Beta on staging and
  Everyone on production. **Save** → `PUT /admin/flight-rings { etag, devs, team }`.
- **A card per flight**: a kill switch (off = off for everyone; the ring
  settings are kept), On/Off per ring, regions for Beta and Everyone (states
  and districts from the partner portal's India geo data; none = everywhere),
  a share of Everyone (1–100%, sticky per user) and a minimum app version,
  with a line saying in plain words what the card does. **Save** (only once
  something changed) → `PUT /admin/flights/:key { etag, enabled,
  minAppVersion, rings }`; **Reset** discards the changes.
- **Set in the Firebase console**: when the template has its own `<key>`
  parameter (`controlledBy: "console"`), that parameter decides the flight.
  The card lists its rules read-only and only the kill switch can change (it
  beats the console); remove the parameter in the console to manage the
  flight here.
- **Check a user**: a phone number or user id, with an optional app version
  and platform → their ring, home region and flights (`GET
  /admin/flights/check?userId&appVersion&platform`).

Every save sends the view's `etag`, and in production asks for confirmation
first. When someone else published meanwhile (409 `flights_changed`) the page
reloads and says so; unsaved changes on other cards are kept unless someone
changed the same flight, which its card then points out. 422 `invalid_input`
and 503 `flights_unavailable` show the gateway's message, and when the gateway
has nowhere to publish (`writable: false`) the page is read-only and says why.
The admin BFF allowlists exactly these routes and checks both bodies' shape
([`web/lib/adminGatewayPolicy.js`](web/lib/adminGatewayPolicy.js)); the gateway
records the admin (`x-admin-user`) with each change. Flights has no dummy
mode. `npm run test:admin-policy` covers the allowlist and the page's rules
([`web/lib/adminFlightsView.ts`](web/lib/adminFlightsView.ts)).

## Admin → Themes

1. Choose **Themes** between **Flights** and **Settings** in the admin sidebar
   (bottom navigation on smaller screens), or open `/admin/themes` directly.
   Check the environment badge, then choose **New campaign**, **Edit** or **Copy**.
   The preview appears beside the editor on tablets and desktops. On phones,
   use **Jump to preview**. Unsaved changes stay in the browser only.
2. Name the campaign, choose **Worldwide** or add account countries, and set
   the UTC start and exclusive end. Local equivalents are shown for reference.
   A country campaign wins over a simultaneous worldwide campaign. Two enabled
   schedules sharing a country (or two worldwide schedules) cannot overlap.
3. **Launcher icon** defaults to **No seasonal icon**. In New, Edit or Copy,
   select a card to offer a bundled Home Screen icon. The thumbnails and
   minimum app versions come from the gateway's release catalog for this
   environment. Switch iOS/Android to see the selection in the Day and Night
   previews. Older builds still get the in-app theme. Users apply the icon in
   Profile → Appearance and can restore the default there even after expiry.
   Clearing the selection stops offering it, not a user's existing choice.
4. Edit Day and Night separately. Each tab inherits its usual palette until
   customized. The editor lightens or darkens **On fill** against the tab fill
   and **Text** against the tab's surfaces until both reach at least 4.5:1.
   It previews and publishes the adjusted colors without changing the fill,
   secondary color or brand gradient. Check white action labels in both previews. The
   motif decorates the in-app mark and Home. Optional header, About and Home artwork must be static
   public PNGs up to 512 KiB and 1024 × 1024 each. These uploads do not change
   the device launcher, fonts or app controls.
   Select **Splash** beside the platform controls to preview the Day and Night
   launch covers. Every campaign uses its brand gradient, Home colors and
   motif automatically, even if it was published before this feature. No
   extra JSON field, image or launcher selection is required. Use **About icon**
   for the large mark (468 px) and **Header logo** for small marks (108 px).
   iOS uses verified images and falls back between the two logo slots. Android
   can show the same logo when its stored digest matches an image shipped in
   the app; the Android preview checks the published image, not an unsaved
   replacement. The phone's native first frame stays unchanged.
   A worldwide logo can appear on Splash and Welcome before sign-in only
   with an unrestricted 100% rollout for the environment's default ring.
   If the app hasn't confirmed an eligible theme in time, it launches with
   its standard cover rather than waiting. Choose **Screens** to return.
   **Event banner** (optional) invites people to plan an event for the
   campaign. Set the event type (such as Christmas, up to 24 characters), an
   emoji, the banner text and a cover photo. Any JPG, PNG or WebP works: the
   browser crops it to 16:9 at 1200 × 675. In the app an animated banner about
   half an event card tall appears above Live Events; tapping it opens Create
   Event with that cover and type, and the type is listed first in the event
   editors. It appears and disappears with the campaign and the `custom_theme`
   flight, on iOS and Android. Events already created keep their type and cover.
   Older app versions ignore it.
5. **Publish campaign** uploads changed art and saves the schedule. Production
   requires confirmation. A concurrent edit reloads the published schedule;
   review it before keeping your draft. A failed publish leaves the previous
   schedule in force. Remove expired or disabled entries to free catalog space.
6. Separately, set the `custom_theme` flight's minimum app version and audience
   in `/admin/flights`. Start with Devs, then Team, Beta and a small percentage
   of Everyone. Check an account with its mobile platform and version. The app
   discovers the switch at sign-in or on a stale foreground refresh; enabled
   apps also refresh while open and at schedule boundaries.

Edit a campaign, uncheck **Enabled** and publish to allow the next eligible
theme. Turn off `custom_theme` to restore the standard app for everyone on
refresh. Offline branding expires within five minutes, or sooner at a schedule
boundary. To restore an older look, republish just that campaign. The admin
proxy allows only GET/PUT `themes` and POST `themes/assets`; the gateway owns
the shared Firebase version and ETag. No storage credentials are sent to the editor.

### Reuse colors as JSON

In **New campaign**, **Edit** or **Copy**, open **Colors**. **Download JSON**
exports the complete current palette, including inherited values, before you
publish. For a blank template use a new campaign. Pick a tab, enable **Customize
tab accents** and expand **Screen shades** to edit individual colors and opacity.
Selecting a tab in either preview changes both previews. Turning off customization
restores that tab's defaults for the selected appearance.

**Import JSON** reads one UTF-8 `.json` file (maximum 32 KiB) in the browser.
It replaces only the draft's colors after checking the whole file. Invalid
files leave the previous draft intact. Names, schedule, countries, launcher icon,
motif, images and the flight do not travel with the file. Review the adjusted colors and use
**Publish campaign** to save. The full published catalog is limited to 32,000
bytes; remove expired campaigns when needed.

The file has `schemaVersion: 1`, `light` (Day) and `dark` (Night). Each appearance
has a three-color `brand` array and a `screens` object. Include **all five**
palettes: `home` (Events), `groups`, `split` (Balances), `updates` (Vibes) and
`profile`. Related screens and sheets inherit these palettes; this is not a
list of navigation routes. Each palette has these required fields:

| Fields | Value |
| --- | --- |
| `accent`, `accent2`, `accentText`, `onAccent` | Fill, secondary, accent text, and label on fill, each `#RRGGBB` |
| `bg`, `bg2`, `surface`, `surface2`, `ink`, `muted` | Backgrounds, cards and text, each `#RRGGBB` |
| `grad` | Two `#RRGGBB` hero stops, separate from the three brand stops |
| `faint`, `overlay`, `glass`, `glassBorder`, `glow`, `chipGlow` | `#RRGGBBAA`, where `00` is transparent and `FF` opaque |

Text colors are adjusted to at least 4.5:1 against their surfaces. Keep Day
surfaces light and Night surfaces dark to preserve the fixed money and status
colors. Fonts, layout, image-backed scrims, executable code and URLs are not
configurable. An older mobile build may show only the accents and brand gradient.

## 📂 Project structure

```
lessgo-website/
├── app/
│   ├── (marketing)/         # Static marketing pages
│   │   ├── page.tsx         # Home
│   │   ├── features/
│   │   ├── download/
│   │   ├── help/
│   │   ├── whats-new/
│   │   ├── privacy/
│   │   └── terms/
│   ├── api/early-access/    # MongoDB-backed interest signup endpoint
│   ├── e/[id]/              # Event deep link (SSR, indexable)
│   ├── pay/venue/[bookingId]/ # Online advance checkout (Cashfree) and /done
│   ├── onboarding/          # Phone + OTP
│   ├── me/                  # Signed-in home
│   ├── globals.css          # Design tokens, base styles, luma-* compat layer
│   ├── layout.tsx           # Fonts, metadata, theme script, consent banner
│   ├── sitemap.ts
│   └── robots.ts
├── components/              # Site UI (@ui/*)
│   ├── phone/               # HTML/CSS recreations of the app screens
│   └── sections/            # Homepage sections
├── content/site.ts          # Every user-facing string (@content/*)
└── web/                     # Event/OTP web-client lib + components (@web/*)
```

All marketing copy lives in `content/site.ts`. Nothing is hardcoded in
components, so adding Hindi later is a config change rather than a rewrite.

## 🚩 Before public launch

- [ ] Have counsel review `/privacy` and `/terms`, and confirm the Grievance
      Officer contact.
- [ ] Set the server-only `MONGODB_URL` and optional `MONGODB_DB`. Until MongoDB
      is configured, the signup form honestly tells visitors to email instead
      of silently dropping their address.
- [x] Link the live App Store and Google Play listings. Both are configured in
      `web/lib/config.ts` and the `go.lessgo.in` Worker bindings.
- [ ] Set `NEXT_PUBLIC_SITE_URL` so canonicals, OG tags and the sitemap resolve.

## 📄 License

MIT — see the LICENSE file.

## 👥 Contributors

- Priytosh Tripathi

---

Built with ❤️ in India
