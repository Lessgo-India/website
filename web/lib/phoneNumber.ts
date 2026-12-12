import {
  AsYouType,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js';
import mobileExamples from 'libphonenumber-js/mobile/examples';

/**
 * Lessgo identifies people by their verified phone number.
 *
 * Indian (+91) numbers keep the original 10-digit id. Every other country uses
 * "00" + the E.164 digits, so ids stay digits-only and never collide with an
 * Indian id (which never starts with 0). Keep in sync with the gateway's
 * `src/auth/user-id.ts` and the app's `utils/phoneNumber.ts`.
 */
export const USER_ID_PATTERN = /^(?:\d{10}|00\d{7,15})$/;
export const DEFAULT_COUNTRY: CountryCode = 'IN';

const INDIA_CALLING_CODE = '91';

export type { CountryCode };

/** Canonical user id for a verified E.164 number, or null when it isn't one. */
export function userIdFromE164(phone: string | null | undefined): string | null {
  const value = (phone ?? '').trim();
  if (!value.startsWith('+')) return null;
  const digits = value.slice(1).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith(INDIA_CALLING_CODE)) {
    return digits.slice(INDIA_CALLING_CODE.length);
  }
  return digits.length >= 7 && digits.length <= 15 ? `00${digits}` : null;
}

export function isValidUserId(value: unknown): value is string {
  return typeof value === 'string' && USER_ID_PATTERN.test(value);
}

/** E.164 number for a user id ("+919876543210", "+14155552671"), or null. */
export function userIdToE164(userId: string | null | undefined): string | null {
  const value = (userId ?? '').trim();
  if (!isValidUserId(value)) return null;
  return value.startsWith('00') ? `+${value.slice(2)}` : `+${INDIA_CALLING_CODE}${value}`;
}

/** Country of a user id's number; legacy ids are always Indian. */
export function regionForUserId(userId: string | null | undefined): CountryCode | null {
  const e164 = userIdToE164(userId);
  if (!e164) return null;
  if (!(userId ?? '').startsWith('00')) return DEFAULT_COUNTRY;
  return parsePhoneNumberFromString(e164)?.country ?? null;
}

/** "+91 98765 43210" / "+1 415 555 2671". */
export function formatPhoneForDisplay(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

/** Plausible length for its country; Indian mobile numbers have exactly 10 digits. */
function isUsablePhone(parsed: PhoneNumber): boolean {
  if (!parsed.isPossible()) return false;
  return parsed.countryCallingCode !== INDIA_CALLING_CODE || parsed.nationalNumber.length === 10;
}

/** E.164 for a national number typed with a chosen country, once it looks complete. */
export function phoneInputToE164(nationalInput: string, country: CountryCode): string | null {
  const digits = nationalInput.replace(/\D/g, '');
  if (!digits) return null;
  const parsed = parsePhoneNumberFromString(digits, country);
  return parsed && isUsablePhone(parsed) ? parsed.number : null;
}

/** Example mobile number for the country, without its calling code. */
export function phonePlaceholder(country: CountryCode): string {
  if (country === DEFAULT_COUNTRY) return '98765 43210';
  const example = getExampleNumber(country, mobileExamples);
  return example ? new AsYouType(country).input(example.nationalNumber) : '';
}

/**
 * Split a pasted or autofilled number ("+44 7400 123456", "0044…") into its
 * country and national digits. Returns null when the text has no country code.
 */
export function splitInternationalInput(
  text: string,
): { country: CountryCode; national: string } | null {
  const value = text.trim();
  if (!value.startsWith('+') && !value.startsWith('00')) return null;
  const parsed = parsePhoneNumberFromString(value.startsWith('00') ? `+${value.slice(2)}` : value);
  if (!parsed?.country) return null;
  return { country: parsed.country, national: String(parsed.nationalNumber) };
}
