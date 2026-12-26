import {
  classifyAuthError as classifyVendorError,
  readVendorAuthError,
  type AuthErrorDescriptor,
} from '@agiworkforce/client-runtime';

export {
  AUTH_ERROR_KINDS,
  AUTH_NOTICE_KINDS,
  classifyProviderCallbackError,
  isAuthNoticeKind,
  isRetryableAuthError,
  readVendorAuthError,
} from '@agiworkforce/client-runtime';
export type {
  AuthErrorDescriptor,
  AuthErrorField,
  AuthErrorKind,
  AuthNoticeKind,
  VendorAuthError,
} from '@agiworkforce/client-runtime';

// What the browser identity SDK throws when a request never got an answer. It
// is an SDK error of its own, not the TypeError a failed fetch throws.
const UNREACHED_CODES: ReadonlySet<string> = new Set(['network_error', 'clerk_offline']);

export function classifyAuthError(error: unknown): AuthErrorDescriptor {
  const code = readVendorAuthError(error)?.code;
  if (code !== undefined && UNREACHED_CODES.has(code)) return { kind: 'network_unreachable' };
  return classifyVendorError(error);
}
