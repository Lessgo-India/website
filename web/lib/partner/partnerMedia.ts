/**
 * Partner page uploads (POST /api/partner/media → gateway /partner-media):
 * what each kind accepts. The BFF (partnerBff.ts) and the gateway enforce the
 * same limits; these give partners instant feedback.
 */
export type PartnerMediaKind = 'logo' | 'cover' | 'gallery' | 'brochure';

/** The gateway's answer: the stored file's https URL and what it is. */
export interface PartnerMediaUpload {
  url: string;
  kind: PartnerMediaKind;
  fileName: string;
  contentType: string;
  size: number;
}

const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

/** For <input type="file" accept>. */
export const PARTNER_MEDIA_ACCEPT: Record<PartnerMediaKind, string> = {
  logo: IMAGE_TYPES,
  cover: IMAGE_TYPES,
  gallery: IMAGE_TYPES,
  brochure: `application/pdf,${IMAGE_TYPES}`,
};

export const PARTNER_MEDIA_MAX_BYTES: Record<PartnerMediaKind, number> = {
  logo: 10 * 1024 * 1024,
  cover: 10 * 1024 * 1024,
  gallery: 10 * 1024 * 1024,
  brochure: 25 * 1024 * 1024,
};

/** "JPG, PNG or WebP · max 10 MB". */
export function partnerMediaHint(kind: PartnerMediaKind): string {
  return kind === 'brochure' ? 'PDF, JPG, PNG or WebP · max 25 MB' : 'JPG, PNG or WebP · max 10 MB';
}

/** Why `file` can't be uploaded as `kind`, or null. */
export function partnerMediaError(file: File, kind: PartnerMediaKind): string | null {
  if (!PARTNER_MEDIA_ACCEPT[kind].split(',').includes(file.type.toLowerCase())) {
    return kind === 'brochure' ? 'Choose a PDF, JPG, PNG or WebP file.' : 'Choose a JPG, PNG or WebP image.';
  }
  if (file.size <= 0 || file.size > PARTNER_MEDIA_MAX_BYTES[kind]) {
    return kind === 'brochure' ? 'Brochures must be 25 MB or smaller.' : 'Images must be 10 MB or smaller.';
  }
  return null;
}
