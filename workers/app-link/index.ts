interface WorkerEnv {
  ANDROID_APP_URL: string;
  IOS_APP_URL?: string;
}

type StoreField = 'ANDROID_APP_URL' | 'IOS_APP_URL';

const APP_LINK = 'https://go.lessgo.in/invite';
const LOGO = 'https://lessgo-asset.s3.ap-south-1.amazonaws.com/images/logo.png';
const PREVIEW_IMAGE_PATH = '/social/app-invite-v4.png';
const PREVIEW_IMAGE = `https://go.lessgo.in${PREVIEW_IMAGE_PATH}`;
const PREVIEW_ALT = 'Fun is on you. Managing is on us. Hangouts made easy with Lessgo.';
const PREVIEW_AGENT = /bot|crawler|spider|facebookexternalhit|facebot|bingpreview|SkypeUriPreview|^WhatsApp\//i;
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Content-Type': 'text/plain; charset=utf-8',
  'Vary': 'User-Agent, Sec-CH-UA-Platform',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://lessgo-asset.s3.ap-south-1.amazonaws.com; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};

class StoreConfigurationError extends Error {
  readonly field: StoreField;

  constructor(field: StoreField) {
    super(`Invalid ${field}`);
    this.field = field;
  }
}

function validateStoreUrl(value: string | undefined, field: StoreField): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new StoreConfigurationError(field);
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new StoreConfigurationError(field);
  }

  const validListing = field === 'ANDROID_APP_URL'
    ? url.hostname === 'play.google.com'
      && url.pathname === '/store/apps/details'
      && url.searchParams.getAll('id').length === 1
      && url.searchParams.get('id') === 'com.lessgo.india'
    : url.hostname === 'apps.apple.com'
      && /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id6812147102\/?$/i.test(url.pathname);

  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !validListing) {
    throw new StoreConfigurationError(field);
  }

  return url.href;
}

function respond(
  request: Request,
  body: string | null,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: { ...RESPONSE_HEADERS, ...headers },
  });
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function downloadPage(androidUrl: string, iosUrl?: string): string {
  const iosButton = iosUrl
    ? `<a class="store" href="${escapeHtml(iosUrl)}" aria-label="Download on the App Store"><img src="/store-badges/app-store.svg" alt="Download on the App Store" width="168" height="56"></a>`
    : '<span class="store unavailable" aria-disabled="true" aria-label="App Store download coming soon"><img src="/store-badges/app-store.svg" alt="Download on the App Store" width="168" height="56"><small>Coming soon</small></span>';
  const availability = iosUrl
    ? ''
    : '<p class="notice" role="status">Lessgo for iOS is coming soon. The App Store link will be available here when it launches.</p>';

  return `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Get Lessgo - Hangouts made easy</title>
  <meta name="description" content="Fun is on you. Managing is on us. Hangouts made easy with Lessgo: plan it, split it, relive it.">
  <meta name="robots" content="noindex, nofollow">
  <link rel="canonical" href="${APP_LINK}">
  <link rel="icon" type="image/x-icon" href="/favicon.ico">
  <link rel="apple-touch-icon" href="${LOGO}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Lessgo">
  <meta property="og:title" content="Fun is on you. Managing is on us.">
  <meta property="og:description" content="Hangouts made easy with Lessgo. Plan it, split it, relive it. Come join the crew.">
  <meta property="og:url" content="${APP_LINK}">
  <meta property="og:image" content="${PREVIEW_IMAGE}">
  <meta property="og:image:secure_url" content="${PREVIEW_IMAGE}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${PREVIEW_ALT}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="Fun is on you. Managing is on us.">
  <meta name="twitter:description" content="Hangouts made easy with Lessgo. Plan it, split it, relive it.">
  <meta name="twitter:image" content="${PREVIEW_IMAGE}">
  <meta name="twitter:image:alt" content="${PREVIEW_ALT}">
  <style>
    :root { color-scheme: light dark; --bg: #ffffff; --surface: #f7f7f8; --ink: #0c0c0f; --muted: #55555f; --line: rgba(10,10,15,.1); --lime: #b4e22e; --on-lime: #16190f; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100svh; display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--ink); font-family: Inter, system-ui, sans-serif; }
    main { width: 100%; max-width: 560px; padding: 48px 32px; border: 1px solid var(--line); border-radius: 28px; background: var(--surface); text-align: center; }
    .brand { display: inline-flex; align-items: center; gap: 12px; font-size: 24px; font-weight: 800; letter-spacing: -.04em; }
    .brand img { width: 52px; height: 52px; object-fit: contain; border-radius: 14px; }
    .poster { display: block; width: 100%; height: auto; margin-top: 28px; border-radius: 20px; }
    h1 { margin: 32px 0 16px; font-family: Outfit, Inter, system-ui, sans-serif; font-size: clamp(32px, 7vw, 48px); line-height: 1.1; letter-spacing: -.04em; }
    p { margin: 0; color: var(--muted); font-size: 16px; line-height: 1.6; }
    .stores { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 32px; }
    .store { flex: 1 1 180px; min-height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 20px; color: var(--ink); background: transparent; text-decoration: none; }
    .store img { display: block; width: auto; max-width: 100%; height: 56px; object-fit: contain; }
    .store small { font-size: 12px; }
    .unavailable { color: var(--muted); }
    a:focus-visible { outline: 3px solid var(--ink); outline-offset: 4px; }
    .notice { margin-top: 24px; font-size: 14px; }
    footer { margin-top: 32px; font-size: 14px; }
    footer a { color: var(--ink); text-underline-offset: 4px; }
    @media (prefers-color-scheme: dark) { :root { --bg: #000000; --surface: #0e0e12; --ink: #f4f4f6; --muted: #a7a7b3; --line: rgba(255,255,255,.18); --lime: #c7f04a; --on-lime: #141210; } }
    @media (max-width: 400px) { body { padding: 16px; } main { padding: 32px 24px; } }
  </style>
</head>
<body>
  <main>
    <div class="brand"><img src="${LOGO}" alt="" width="52" height="52">Lessgo</div>
    <img class="poster" src="${PREVIEW_IMAGE_PATH}" alt="${PREVIEW_ALT}" width="1200" height="630">
    <h1>Hangouts made easy.</h1>
    <p>Fun is on you. Managing is on us.<br>Plan it, split it, relive it with your crew.</p>
    <div class="stores" aria-label="App download options">
      ${iosButton}
      <a class="store android" href="${escapeHtml(androidUrl)}" aria-label="Get it on Google Play"><img src="/store-badges/play-store-badge.png" alt="Get it on Google Play" width="188" height="56"></a>
    </div>
    ${availability}
    <footer>On your phone? Choose your store above.<br><a href="https://lessgo.in">Explore Lessgo</a></footer>
  </main>
</body>
</html>`;
}

const appLinkWorker = {
  fetch(request: Request, env: WorkerEnv): Response {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return respond(request, 'Use GET or HEAD to open a Lessgo download link.', 405, { Allow: 'GET, HEAD' });
    }

    const path = new URL(request.url).pathname;
    if (path !== '/' && path !== '/app' && path !== '/app/' && path !== '/invite' && path !== '/invite/') {
      return respond(request, `Link not found. Get Lessgo at ${APP_LINK}`, 404);
    }

    try {
      const androidUrl = validateStoreUrl(env.ANDROID_APP_URL, 'ANDROID_APP_URL');
      const iosValue = env.IOS_APP_URL;
      const iosUrl = iosValue === undefined || (typeof iosValue === 'string' && !iosValue.trim())
        ? undefined
        : validateStoreUrl(iosValue, 'IOS_APP_URL');
      const userAgent = request.headers.get('User-Agent') || '';
      const platform = (request.headers.get('Sec-CH-UA-Platform') || '').replaceAll('"', '').toLowerCase();

      if (!PREVIEW_AGENT.test(userAgent)) {
        if (/android/i.test(userAgent) || platform === 'android') {
          return respond(request, null, 302, { Location: androidUrl });
        }
        if ((/iphone|ipad|ipod/i.test(userAgent) || platform === 'ios') && iosUrl) {
          return respond(request, null, 302, { Location: iosUrl });
        }
      }

      return respond(request, downloadPage(androidUrl, iosUrl), 200, {
        'Content-Type': 'text/html; charset=utf-8',
      });
    } catch (error) {
      if (!(error instanceof StoreConfigurationError)) throw error;
      console.error('app_link.configuration_invalid', { field: error.field });
      return respond(request, 'Lessgo download links are temporarily unavailable. Please try again shortly.', 503, {
        'Retry-After': '60',
      });
    }
  },
};

export default appLinkWorker;
