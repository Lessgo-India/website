import {
  isAllowedAdminDelete,
  isAllowedAdminPatch,
  isAllowedAdminPost,
  isAllowedAdminPut,
  isAllowedAdminRead,
  isAdminPartnerLogoUpload,
  isAdminThemeUpload,
  isBodylessAdminPost,
  isValidAdminAlertUnsubscribeBody,
  isValidAdminPatchBody,
  isValidAdminPostBody,
  isValidAdminPutBody,
} from "./adminGatewayPolicy.js";
import { bodyIsEmpty } from "./requestBody.js";

export type AdminGatewayRouteContext = {
  params: Promise<{ path: string[] }>;
};

interface GatewayCallOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  formData?: FormData;
}

interface AdminGatewayRouteDeps<Session> {
  readSession: (request: Request) => Session | null | Promise<Session | null>;
  callGateway: (
    path: string,
    search: string,
    session: Session,
    options?: GatewayCallOptions,
  ) => Promise<{ status: number; body: unknown }>;
}

function reply(status: number, body: unknown): Response {
  // A 204 from the gateway has no body to relay (Response.json would throw).
  if (status === 204 || status === 205 || status === 304) {
    return new Response(null, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function allowedRequestOrigins(request: Request): Set<string> {
  const url = new URL(request.url);
  const allowed = new Set([url.origin]);
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    .trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim();
  const protocol = /^(http|https)$/.test(forwardedProtocol ?? "")
    ? forwardedProtocol
    : url.protocol.slice(0, -1);

  if (host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
    allowed.add(`${protocol}://${host}`);
  }
  return allowed;
}

function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return !(
    (origin && !allowedRequestOrigins(request).has(origin)) ||
    (fetchSite && fetchSite !== "same-origin")
  );
}

async function readJsonBody(
  request: Request,
): Promise<{ body: unknown } | { response: Response }> {
  if (
    !(request.headers.get("content-type") ?? "").startsWith("application/json")
  ) {
    return {
      response: reply(415, { message: "Admin mutations require JSON." }),
    };
  }
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > 32_768) {
    return { response: reply(413, { message: "Admin request is too large." }) };
  }
  const raw = await request.text();
  if (raw.length > 32_768) {
    return { response: reply(413, { message: "Admin request is too large." }) };
  }
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { response: reply(400, { message: "Invalid admin request." }) };
  }
}

const PARTNER_LOGO_MAX_BYTES = 10 * 1024 * 1024;
/** PNG marks, and the JPEG event cover the editor prepares. */
const THEME_ASSET_TYPES = new Set(["image/png", "image/jpeg"]);
const PARTNER_LOGO_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

async function readImageBody(
  request: Request,
  theme: boolean,
): Promise<{ formData: FormData } | { response: Response }> {
  const label = theme ? "Theme artwork" : "Partner logo";
  const maxBytes = theme ? 512 * 1024 : PARTNER_LOGO_MAX_BYTES;
  const sizeError = `${label} must be ${theme ? "512 KiB" : "10 MB"} or smaller.`;
  if (
    !(request.headers.get("content-type") ?? "").startsWith(
      "multipart/form-data;",
    )
  ) {
    return {
      response: reply(415, {
        message: `${label} uploads require multipart form data.`,
      }),
    };
  }
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > maxBytes + 64 * 1024
  ) {
    return {
      response: reply(413, { message: sizeError }),
    };
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return {
      response: reply(400, { message: `Invalid ${label.toLowerCase()} upload.` }),
    };
  }
  const entries = [...formData.entries()];
  if (
    entries.length !== 1 ||
    entries[0][0] !== "file" ||
    !(entries[0][1] instanceof File)
  ) {
    return {
      response: reply(400, {
        message: `Upload exactly one ${label.toLowerCase()} file.`,
      }),
    };
  }
  const file = entries[0][1];
  if (theme ? !THEME_ASSET_TYPES.has(file.type) : !PARTNER_LOGO_TYPES.has(file.type.toLowerCase())) {
    return {
      response: reply(415, {
        message: theme ? "Theme artwork must be a PNG, or a JPEG event cover." : "Partner logo must be a JPG, PNG or WebP image.",
      }),
    };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    return {
      response: reply(413, { message: sizeError }),
    };
  }
  return { formData };
}

export function createAdminGatewayHandlers<Session>(
  deps: AdminGatewayRouteDeps<Session>,
) {
  async function readAdminRequest(
    request: Request,
    { params }: AdminGatewayRouteContext,
  ): Promise<
    { response: Response } | { session: Session; segments: string[] }
  > {
    const session = await deps.readSession(request);
    if (!session) {
      return {
        response: reply(401, {
          message: "Your session has expired. Please sign in again.",
        }),
      };
    }

    const { path } = await params;
    const segments = path ?? [];
    // Partner ids and user ids carry "_" and "." (ptr_brew_bros,
    // brewbros.owner); the policy still matches every segment exactly.
    if (
      segments.length === 0 ||
      segments.some(
        (segment) =>
          segment.length > 128 || !/^[a-z0-9][a-z0-9_.-]*$/i.test(segment),
      )
    ) {
      return {
        response: reply(404, { message: "Unknown admin endpoint." }),
      };
    }

    return { session, segments };
  }

  async function GET(
    request: Request,
    context: AdminGatewayRouteContext,
  ): Promise<Response> {
    const parsed = await readAdminRequest(request, context);
    if ("response" in parsed) return parsed.response;
    const url = new URL(request.url);
    if (!isAllowedAdminRead(parsed.segments, url.searchParams)) {
      return reply(404, { message: "Unknown admin endpoint." });
    }

    const result = await deps.callGateway(
      parsed.segments.join("/"),
      url.search,
      parsed.session,
    );
    return reply(result.status, result.body);
  }

  async function PATCH(
    request: Request,
    context: AdminGatewayRouteContext,
  ): Promise<Response> {
    const parsed = await readAdminRequest(request, context);
    if ("response" in parsed) return parsed.response;
    if (!isAllowedAdminPatch(parsed.segments)) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (new URL(request.url).search) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (!isSameOriginMutation(request)) {
      return reply(403, { message: "Cross-origin admin mutation denied." });
    }
    const parsedBody = await readJsonBody(request);
    if ("response" in parsedBody) return parsedBody.response;

    if (!isValidAdminPatchBody(parsed.segments, parsedBody.body)) {
      return reply(400, { message: "Invalid admin request." });
    }

    const result = await deps.callGateway(
      parsed.segments.join("/"),
      "",
      parsed.session,
      { method: "PATCH", body: parsedBody.body },
    );
    return reply(result.status, result.body);
  }

  async function PUT(
    request: Request,
    context: AdminGatewayRouteContext,
  ): Promise<Response> {
    const parsed = await readAdminRequest(request, context);
    if ("response" in parsed) return parsed.response;
    if (!isAllowedAdminPut(parsed.segments) || new URL(request.url).search) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (!isSameOriginMutation(request)) {
      return reply(403, { message: "Cross-origin admin mutation denied." });
    }
    const parsedBody = await readJsonBody(request);
    if ("response" in parsedBody) return parsedBody.response;
    if (!isValidAdminPutBody(parsed.segments, parsedBody.body)) {
      return reply(400, { message: "Invalid admin request." });
    }

    const result = await deps.callGateway(
      parsed.segments.join("/"),
      "",
      parsed.session,
      { method: "PUT", body: parsedBody.body },
    );
    return reply(result.status, result.body);
  }

  async function POST(
    request: Request,
    context: AdminGatewayRouteContext,
  ): Promise<Response> {
    const parsed = await readAdminRequest(request, context);
    if ("response" in parsed) return parsed.response;
    if (!isAllowedAdminPost(parsed.segments) || new URL(request.url).search) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (!isSameOriginMutation(request)) {
      return reply(403, { message: "Cross-origin admin mutation denied." });
    }

    const themeUpload = isAdminThemeUpload(parsed.segments);
    if (themeUpload || isAdminPartnerLogoUpload(parsed.segments)) {
      const parsedForm = await readImageBody(request, themeUpload);
      if ("response" in parsedForm) return parsedForm.response;
      const result = await deps.callGateway(
        parsed.segments.join("/"),
        "",
        parsed.session,
        { method: "POST", formData: parsedForm.formData },
      );
      return reply(result.status, result.body);
    }

    const isAction = isBodylessAdminPost(parsed.segments);
    let body: unknown = undefined;
    if (!isAction) {
      const parsedBody = await readJsonBody(request);
      if ("response" in parsedBody) return parsedBody.response;
      body = parsedBody.body;
      if (!isValidAdminPostBody(parsed.segments, body)) {
        return reply(400, { message: "Invalid admin request." });
      }
    } else if (!(await bodyIsEmpty(request))) {
      return reply(400, { message: "This admin action takes no body." });
    }

    const result = await deps.callGateway(
      parsed.segments.join("/"),
      "",
      parsed.session,
      { method: "POST", ...(body === undefined ? {} : { body }) },
    );
    return reply(result.status, result.body);
  }

  async function DELETE(
    request: Request,
    context: AdminGatewayRouteContext,
  ): Promise<Response> {
    const parsed = await readAdminRequest(request, context);
    if ("response" in parsed) return parsed.response;
    if (!isAllowedAdminDelete(parsed.segments)) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (new URL(request.url).search) {
      return reply(404, { message: "Unknown admin endpoint." });
    }
    if (!isSameOriginMutation(request)) {
      return reply(403, { message: "Cross-origin admin mutation denied." });
    }
    const isSubscriptionDelete = parsed.segments[0] === "notifications";
    let body: unknown = undefined;
    if (isSubscriptionDelete) {
      const parsedBody = await readJsonBody(request);
      if ("response" in parsedBody) return parsedBody.response;
      if (!isValidAdminAlertUnsubscribeBody(parsedBody.body)) {
        return reply(400, { message: "Invalid admin request." });
      }
      body = parsedBody.body;
    } else if (!(await bodyIsEmpty(request))) {
      return reply(400, { message: "This admin action takes no body." });
    }

    const result = await deps.callGateway(
      parsed.segments.join("/"),
      "",
      parsed.session,
      {
        method: "DELETE",
        ...(body === undefined ? {} : { body }),
      },
    );
    return reply(result.status, result.body);
  }

  return { GET, POST, PUT, PATCH, DELETE };
}
