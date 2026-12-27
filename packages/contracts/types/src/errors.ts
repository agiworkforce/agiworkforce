/**
 * Error Types
 *
 * Standardized error types and codes used across all applications.
 * These provide consistent error handling and reporting.
 *
 * @module errors
 * @packageDocumentation
 */

export const ErrorCode = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  MFA_REQUIRED: 'MFA_REQUIRED',
  IP_NOT_ALLOWED: 'IP_NOT_ALLOWED',
  PASSKEY_REQUIRED: 'PASSKEY_REQUIRED',
  ACCOUNT_UNAVAILABLE: 'ACCOUNT_UNAVAILABLE',

  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_INPUT: 'INVALID_INPUT',

  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',

  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  /**
   * A capability this deployment does not offer, as opposed to one that broke.
   *
   * Separate from SERVICE_UNAVAILABLE so its message can reach the reader: the
   * generic 503 text is deliberately opaque because most 503s carry internal
   * detail, but "Managed Code is not enabled for this deployment" is written
   * for the reader and is useless if replaced.
   */
  CAPABILITY_UNAVAILABLE: 'CAPABILITY_UNAVAILABLE',

  /**
   * The build making the request speaks a contract older than the oldest this
   * deployment still answers. Nothing about the request is malformed, so
   * correcting a field does not help: the reader has to move to a newer build.
   */
  CLIENT_UPDATE_REQUIRED: 'CLIENT_UPDATE_REQUIRED',
  TIMEOUT: 'TIMEOUT',

  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',

  STRIPE_ERROR: 'STRIPE_ERROR',
  CLOUD_DB_ERROR: 'CLOUD_DB_ERROR',
  PGRST116: 'PGRST116',

  NETWORK_ERROR: 'NETWORK_ERROR',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  INVALID_RESPONSE: 'INVALID_RESPONSE',

  PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
  SUBSCRIPTION_REQUIRED: 'SUBSCRIPTION_REQUIRED',
  ORG_TRANSFER_ENTITLEMENT_REQUIRED: 'ORG_TRANSFER_ENTITLEMENT_REQUIRED',
  STEP_UP_REQUIRED: 'STEP_UP_REQUIRED',
  /**
   * The account's stored plan key is not one the billing catalog names. It is
   * never read as Free or as any paid plan, so nothing is granted until
   * support reconciles the record; repeating the request cannot help. The
   * OpenAI-shaped gateway carries it as `billing_plan_unrecognized`
   * (BILLING_PLAN_UNRECOGNIZED_CODE), as the Rust readers do.
   */
  BILLING_PLAN_UNRECOGNIZED: 'BILLING_PLAN_UNRECOGNIZED',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Refusal codes, one per thing that can refuse a request. FORBIDDEN and
 * CAPABILITY_UNAVAILABLE stood for all of these, so no reader could tell an
 * admin switch from a missing plan from an unsupported route.
 */
export const DenialErrorCode = {
  DISABLED_BY_USER: 'DISABLED_BY_USER',
  DISABLED_BY_ORGANIZATION: 'DISABLED_BY_ORGANIZATION',
  DISABLED_BY_WORKSPACE: 'DISABLED_BY_WORKSPACE',
  DISABLED_BY_ROLE: 'DISABLED_BY_ROLE',
  DISABLED_BY_DEVICE_POLICY: 'DISABLED_BY_DEVICE_POLICY',

  UNSUPPORTED_BY_MODEL: 'UNSUPPORTED_BY_MODEL',
  UNSUPPORTED_BY_PROVIDER: 'UNSUPPORTED_BY_PROVIDER',
  UNSUPPORTED_BY_ROUTE: 'UNSUPPORTED_BY_ROUTE',
  UNSUPPORTED_BY_SURFACE: 'UNSUPPORTED_BY_SURFACE',
  UNSUPPORTED_BY_OPERATING_SYSTEM: 'UNSUPPORTED_BY_OPERATING_SYSTEM',
  UNSUPPORTED_BY_REGION: 'UNSUPPORTED_BY_REGION',

  PERMISSION_REQUIRED: 'PERMISSION_REQUIRED',
  CONNECTED_ACCOUNT_REQUIRED: 'CONNECTED_ACCOUNT_REQUIRED',
  DESKTOP_HOST_REQUIRED: 'DESKTOP_HOST_REQUIRED',
  BROWSER_EXTENSION_REQUIRED: 'BROWSER_EXTENSION_REQUIRED',

  UPGRADE_REQUIRED: 'UPGRADE_REQUIRED',
  SEAT_REQUIRED: 'SEAT_REQUIRED',
  ENTITLEMENT_REQUIRED: 'ENTITLEMENT_REQUIRED',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',

  POLICY_BLOCKED: 'POLICY_BLOCKED',

  PROVIDER_DEGRADED: 'PROVIDER_DEGRADED',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  OFFLINE: 'OFFLINE',
  TEMPORARILY_UNAVAILABLE: 'TEMPORARILY_UNAVAILABLE',
  MAINTENANCE: 'MAINTENANCE',

  FEATURE_COMING_SOON: 'FEATURE_COMING_SOON',
  FEATURE_EXPERIMENTAL: 'FEATURE_EXPERIMENTAL',
  FEATURE_CLOSED_BETA: 'FEATURE_CLOSED_BETA',
  FEATURE_DEPRECATED: 'FEATURE_DEPRECATED',
  FEATURE_REMOVED: 'FEATURE_REMOVED',
} as const;

export type DenialErrorCodeValue = (typeof DenialErrorCode)[keyof typeof DenialErrorCode];

/**
 * What broke, for the subsystems whose failures used to arrive as
 * INTERNAL_ERROR. A blob write, a search backend, a tool, a connector and a
 * sandbox each fail for their own reasons and each earns its own remedy, and
 * none of them is the transport failing.
 */
export const DomainErrorCode = {
  RESOURCE_DELETED: 'RESOURCE_DELETED',

  STORAGE_ERROR: 'STORAGE_ERROR',
  SEARCH_ERROR: 'SEARCH_ERROR',
  TOOL_ERROR: 'TOOL_ERROR',
  CONNECTOR_ERROR: 'CONNECTOR_ERROR',
  SANDBOX_ERROR: 'SANDBOX_ERROR',

  SAFETY_BLOCKED: 'SAFETY_BLOCKED',
} as const;

export type DomainErrorCodeValue = (typeof DomainErrorCode)[keyof typeof DomainErrorCode];

export type AnyErrorCodeValue = ErrorCodeValue | DenialErrorCodeValue;

export type ClassifiedErrorCode = AnyErrorCodeValue | DomainErrorCodeValue;

/**
 * Standard API error response format.
 *
 * @example
 * ```typescript
 * const error: ApiError = {
 *   code: ErrorCode.VALIDATION_ERROR,
 *   message: 'Email is required',
 *   statusCode: 400,
 *   details: { field: 'email' },
 * };
 * ```
 */
export interface ApiError {
  code: ErrorCodeValue;
  message: string;
  details?: unknown;
  statusCode: number;
}

export interface CodedError extends Error {
  code: string;
}

/**
 * Type guard to check if an error has a code property.
 *
 * @param error - Value to check
 * @returns Whether the value is a CodedError
 *
 * @example
 * ```typescript
 * try {
 *   await someOperation();
 * } catch (error) {
 *   if (isCodedError(error)) {
 *     console.log('Error code:', error.code);
 *   }
 * }
 * ```
 */
export function isCodedError(error: unknown): error is CodedError {
  return (
    error instanceof Error && 'code' in error && typeof (error as CodedError).code === 'string'
  );
}

export const ERROR_CODE_TO_HTTP_STATUS: Record<ErrorCodeValue, number> = {
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.MFA_REQUIRED]: 403,
  [ErrorCode.IP_NOT_ALLOWED]: 403,
  [ErrorCode.PASSKEY_REQUIRED]: 403,
  [ErrorCode.ACCOUNT_UNAVAILABLE]: 403,
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.INVALID_INPUT]: 400,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.BILLING_PLAN_UNRECOGNIZED]: 409,
  [ErrorCode.INTERNAL_ERROR]: 500,
  [ErrorCode.SERVICE_UNAVAILABLE]: 503,
  [ErrorCode.CAPABILITY_UNAVAILABLE]: 503,
  [ErrorCode.CLIENT_UPDATE_REQUIRED]: 426,
  [ErrorCode.TIMEOUT]: 504,
  [ErrorCode.RATE_LIMIT_EXCEEDED]: 429,
  [ErrorCode.STRIPE_ERROR]: 502,
  [ErrorCode.CLOUD_DB_ERROR]: 502,
  [ErrorCode.PGRST116]: 404,
  [ErrorCode.NETWORK_ERROR]: 503,
  [ErrorCode.PAYLOAD_TOO_LARGE]: 413,
  [ErrorCode.INVALID_RESPONSE]: 502,
  [ErrorCode.PAYMENT_REQUIRED]: 402,
  [ErrorCode.SUBSCRIPTION_REQUIRED]: 403,
  [ErrorCode.ORG_TRANSFER_ENTITLEMENT_REQUIRED]: 409,
  [ErrorCode.STEP_UP_REQUIRED]: 403,
};

export const DENIAL_ERROR_CODE_TO_HTTP_STATUS: Record<DenialErrorCodeValue, number> = {
  [DenialErrorCode.DISABLED_BY_USER]: 403,
  [DenialErrorCode.DISABLED_BY_ORGANIZATION]: 403,
  [DenialErrorCode.DISABLED_BY_WORKSPACE]: 403,
  [DenialErrorCode.DISABLED_BY_ROLE]: 403,
  [DenialErrorCode.DISABLED_BY_DEVICE_POLICY]: 403,
  [DenialErrorCode.UNSUPPORTED_BY_MODEL]: 501,
  [DenialErrorCode.UNSUPPORTED_BY_PROVIDER]: 501,
  [DenialErrorCode.UNSUPPORTED_BY_ROUTE]: 501,
  [DenialErrorCode.UNSUPPORTED_BY_SURFACE]: 501,
  [DenialErrorCode.UNSUPPORTED_BY_OPERATING_SYSTEM]: 501,
  [DenialErrorCode.UNSUPPORTED_BY_REGION]: 451,
  [DenialErrorCode.PERMISSION_REQUIRED]: 403,
  [DenialErrorCode.CONNECTED_ACCOUNT_REQUIRED]: 428,
  [DenialErrorCode.DESKTOP_HOST_REQUIRED]: 428,
  [DenialErrorCode.BROWSER_EXTENSION_REQUIRED]: 428,
  [DenialErrorCode.UPGRADE_REQUIRED]: 402,
  [DenialErrorCode.SEAT_REQUIRED]: 402,
  [DenialErrorCode.ENTITLEMENT_REQUIRED]: 403,
  [DenialErrorCode.QUOTA_EXCEEDED]: 429,
  [DenialErrorCode.POLICY_BLOCKED]: 403,
  [DenialErrorCode.PROVIDER_DEGRADED]: 503,
  [DenialErrorCode.PROVIDER_UNAVAILABLE]: 503,
  [DenialErrorCode.OFFLINE]: 503,
  [DenialErrorCode.TEMPORARILY_UNAVAILABLE]: 503,
  [DenialErrorCode.MAINTENANCE]: 503,
  [DenialErrorCode.FEATURE_COMING_SOON]: 403,
  [DenialErrorCode.FEATURE_EXPERIMENTAL]: 403,
  [DenialErrorCode.FEATURE_CLOSED_BETA]: 403,
  [DenialErrorCode.FEATURE_DEPRECATED]: 410,
  [DenialErrorCode.FEATURE_REMOVED]: 410,
};

export const DOMAIN_ERROR_CODE_TO_HTTP_STATUS: Record<DomainErrorCodeValue, number> = {
  [DomainErrorCode.RESOURCE_DELETED]: 410,
  [DomainErrorCode.STORAGE_ERROR]: 502,
  [DomainErrorCode.SEARCH_ERROR]: 502,
  [DomainErrorCode.TOOL_ERROR]: 502,
  [DomainErrorCode.CONNECTOR_ERROR]: 502,
  [DomainErrorCode.SANDBOX_ERROR]: 502,
  [DomainErrorCode.SAFETY_BLOCKED]: 403,
};

export function isDenialErrorCode(code: string): code is DenialErrorCodeValue {
  return Object.prototype.hasOwnProperty.call(DENIAL_ERROR_CODE_TO_HTTP_STATUS, code);
}

export function isDomainErrorCode(code: string): code is DomainErrorCodeValue {
  return Object.prototype.hasOwnProperty.call(DOMAIN_ERROR_CODE_TO_HTTP_STATUS, code);
}

export function errorCodeHttpStatus(code: ClassifiedErrorCode): number {
  if (isDenialErrorCode(code)) return DENIAL_ERROR_CODE_TO_HTTP_STATUS[code];
  if (isDomainErrorCode(code)) return DOMAIN_ERROR_CODE_TO_HTTP_STATUS[code];
  return ERROR_CODE_TO_HTTP_STATUS[code] ?? 500;
}

export interface FriendlyError {
  title: string;
  message: string;
  suggestion?: string;
  /** The suggestion sends the person to support, so a screen with its own support line leaves it out. */
  suggestsSupport?: true;
  icon?: 'error' | 'warning' | 'info' | 'network' | 'payment' | 'auth';
  copyKey?: string;
}
