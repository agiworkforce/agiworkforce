import 'server-only';

import type { NextRequest } from 'next/server';

import { actorHolds, guardFirst } from '@/app/api/admin/staff-actor';
import type { Capability } from '@/features/admin/lib/staff-capabilities';
import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { AppError, ErrorCode, createError, type ErrorCodeValue } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import {
  AssigneeNotEligibleError,
  CaseNotFoundError,
  ConversationNotFoundError,
  FinishedCaseError,
  InvalidCaseTransitionError,
  PersonOnlyCaseError,
  StaleCaseVersionError,
  UnseenCustomerMessageError,
} from '@/lib/support/tickets/case-service';
import type { DeskViewer } from '@/lib/support/tickets/desk-service';
import { InvalidDeskCursorError } from '@/lib/support/tickets/desk-store';
import {
  SupportTicketIdSchema,
  type SupportErrorDetails,
} from '@agiworkforce/cloud-contracts/support';

/**
 * The guard every support desk route runs first: the capability (a refusal is a
 * 404 so the desk's existence is not confirmed), then CSRF on writes, then the
 * staff rate limit. The capability is checked on the server for every request;
 * what the desk hides is never the enforcement.
 */
export async function requireDeskActor(
  request: NextRequest,
  options: { write: boolean; capability?: Capability } = { write: false },
): Promise<StaffAuthResult | Response> {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, options.capability ?? 'tickets.manage'),
  );
  if (options.write) {
    const csrf = await requireCsrfToken(request);
    if (csrf) return csrf;
  }
  const limited = await withRateLimit(request, 'support-desk', `user:${auth.userId}`);
  if (limited) return limited;
  return auth;
}

export function deskViewerOf(auth: StaffAuthResult): DeskViewer {
  return {
    userId: auth.userId,
    canSeeAccount: actorHolds(auth, 'account.lookup_full'),
  };
}

export type TicketRouteContext = { params: Promise<{ ticketId: string }> };

export async function ticketIdFrom(context: TicketRouteContext): Promise<string> {
  const { ticketId } = await context.params;
  const parsed = SupportTicketIdSchema.safeParse(ticketId);
  if (!parsed.success) throw createError.notFound('No such case');
  return parsed.data;
}

function supportError(
  code: ErrorCodeValue,
  status: number,
  message: string,
  details: SupportErrorDetails,
) {
  return new AppError(code, message, status, details).asUserSafe();
}

/** The case service's refusals as the canonical API errors the desk reads. */
export function translateDeskError(error: unknown): never {
  if (error instanceof CaseNotFoundError || error instanceof ConversationNotFoundError) {
    throw supportError(ErrorCode.NOT_FOUND, 404, 'No such case.', { reason: 'case_not_found' });
  }
  if (error instanceof StaleCaseVersionError) {
    throw supportError(
      ErrorCode.CONFLICT,
      409,
      'Someone changed this case while you were looking at it. It has been reloaded; check it and try again.',
      { reason: 'stale_version', currentVersion: error.currentVersion },
    );
  }
  if (error instanceof UnseenCustomerMessageError) {
    throw supportError(
      ErrorCode.CONFLICT,
      409,
      'The customer wrote again before this was sent, so the case was not resolved.',
      { reason: 'unseen_customer_message', currentVersion: error.currentVersion },
    );
  }
  if (error instanceof InvalidCaseTransitionError) {
    throw supportError(
      ErrorCode.VALIDATION_ERROR,
      400,
      'The case cannot move to that status from where it is.',
      { reason: 'invalid_transition' },
    );
  }
  if (error instanceof AssigneeNotEligibleError) {
    throw supportError(ErrorCode.VALIDATION_ERROR, 400, 'That person cannot take support cases.', {
      reason: 'assignee_not_eligible',
    });
  }
  if (error instanceof PersonOnlyCaseError) {
    throw supportError(
      ErrorCode.VALIDATION_ERROR,
      400,
      'Access recovery and appeals are answered by a person, so this case cannot go back to the assistant.',
      { reason: 'invalid_transition' },
    );
  }
  if (error instanceof FinishedCaseError) {
    throw supportError(
      ErrorCode.VALIDATION_ERROR,
      400,
      'This case is finished. Answer the customer or change its status to open it again.',
      { reason: 'invalid_transition' },
    );
  }
  if (error instanceof InvalidDeskCursorError) {
    throw supportError(ErrorCode.VALIDATION_ERROR, 400, 'The page link is not valid.', {
      reason: 'invalid_cursor',
    });
  }
  throw error;
}

export { dispatchSupportNotificationsAfterResponse as dispatchNotificationsAfterResponse } from '@/lib/support/notifications/after-response';

export const NO_STORE = { 'cache-control': 'no-store' } as const;
