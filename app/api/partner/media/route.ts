import { partnerBff } from '@web/lib/partnerGateway.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Partner page uploads (logo, cover, gallery images and brochures) → gateway
 * POST /partner-media as multipart `kind` + `file`, with the session from the
 * httpOnly cookie. Returns { url, kind, fileName, contentType, size }.
 */
export const POST = partnerBff.media;
