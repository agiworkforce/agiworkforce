import 'server-only';

import { z } from 'zod';

import { actorHolds } from '@/app/api/admin/staff-actor';
import type { StaffAuthResult } from '@/lib/auth-guards';
import { AppError, ErrorCode, createError, type ErrorCodeValue } from '@/lib/errors';
import {
  InvalidAgentChangeError,
  StaleAgentVersionError,
  UnknownAgentError,
} from '@/lib/improvement/agents';
import { ImprovementCapabilityError } from '@/lib/improvement/capability';
import {
  IssueAssigneeError,
  StatusNotSetByHandError,
} from '@/lib/improvement/console/issue-changes';
import type { ImprovementErrorReason } from '@/lib/improvement/console/contract';
import { ImprovementReportNotFoundError } from '@/lib/improvement/console/report-changes';
import { InvalidConsoleCursorError, type ConsoleViewer } from '@/lib/improvement/console/shared';
import {
  ApprovalAlreadyDecidedError,
  ApprovalCommitChangedError,
  ApprovalNeedsCeoError,
  ApprovalNotFoundError,
  AreaNotPausedError,
} from '@/lib/improvement/delivery';
import { ReportChangedError, ReportNotPossibleError } from '@/lib/improvement/intake';
import {
  ImprovementIssueNotFoundError,
  InvalidIssueTransitionError,
  IssueEvidenceMissingError,
  IssueHasFixError,
  StaleIssueVersionError,
} from '@/lib/improvement/issue-service';
import { ImprovementTaskNotFoundError, TaskNotPossibleError } from '@/lib/improvement/tasks';
import { auditViewerOf } from '@/lib/server/audit-last-change';

/**
 * Shared by the improvement console's routes. The capability, the CSRF check and the rate
 * limit are called in each route itself, where `check:admin-route-guards` reads them.
 */
export const NO_STORE = { 'cache-control': 'private, no-store' } as const;

export function consoleViewerOf(auth: StaffAuthResult): ConsoleViewer {
  return {
    ...auditViewerOf(auth.staff),
    holds: (capability) => actorHolds(auth, capability),
  };
}

const IdSchema = z.string().uuid();

/** An id from the address. One that is not an id names nothing, so it is not found. */
export function idFrom(value: string, missing: string): string {
  const parsed = IdSchema.safeParse(value);
  if (!parsed.success) throw createError.notFound(missing);
  return parsed.data;
}

function refusal(
  code: ErrorCodeValue,
  status: number,
  message: string,
  details: { reason: ImprovementErrorReason; currentVersion?: number },
): AppError {
  return new AppError(code, message, status, details).asUserSafe();
}

const stale = (what: string, currentVersion?: number) =>
  refusal(
    ErrorCode.CONFLICT,
    409,
    `${what} changed while you were looking at it. It has been reloaded; check it and try again.`,
    { reason: 'stale_version', ...(currentVersion === undefined ? {} : { currentVersion }) },
  );

export function needsCeo(message: string): AppError {
  return createError.forbidden(message).asUserSafe();
}

/** The engine's refusals as the answers the console shows, in one place. */
export function translateImprovementError(error: unknown): never {
  if (error instanceof ImprovementIssueNotFoundError) {
    throw createError.notFound('No such problem.').asUserSafe();
  }
  if (error instanceof StaleIssueVersionError) throw stale('This problem', error.currentVersion);
  if (error instanceof InvalidIssueTransitionError) {
    throw refusal(
      ErrorCode.VALIDATION_ERROR,
      400,
      'The problem cannot move there from where it is now.',
      { reason: 'invalid_transition' },
    );
  }
  if (error instanceof IssueEvidenceMissingError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, `That needs ${error.missing} first.`, {
      reason: 'evidence_missing',
    });
  }
  if (error instanceof IssueHasFixError) {
    throw refusal(
      ErrorCode.CONFLICT,
      409,
      `Pull request ${error.pullRequestNumber} fixes this problem. Join the other problem into this one, or close that pull request first.`,
      { reason: 'not_possible' },
    );
  }
  if (error instanceof StatusNotSetByHandError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, 'The work sets that status, not a person.', {
      reason: 'invalid_transition',
    });
  }
  if (error instanceof IssueAssigneeError) {
    throw refusal(
      ErrorCode.VALIDATION_ERROR,
      400,
      'That person cannot open product problems, so they cannot take one.',
      { reason: 'not_possible' },
    );
  }
  if (error instanceof ImprovementCapabilityError) {
    if (error.capability === 'improvement.engineer') {
      throw createError.forbidden('Only engineering can start work on a problem.').asUserSafe();
    }
    throw needsCeo(
      error.capability === 'improvement.configure'
        ? `Agents are stopped in ${error.areas.join(', ')}. Only the CEO can take that off a problem or let them back in.`
        : 'Only the CEO can close a security or billing problem, or take it or its reports out of that.',
    );
  }
  if (error instanceof InvalidConsoleCursorError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, 'The page link is not valid.', {
      reason: 'not_possible',
    });
  }
  if (error instanceof ImprovementReportNotFoundError) {
    throw createError.notFound('No such report.').asUserSafe();
  }
  if (error instanceof ReportChangedError) throw stale('This report');
  if (error instanceof ReportNotPossibleError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, error.message, { reason: 'not_possible' });
  }
  if (error instanceof ApprovalNotFoundError) {
    throw createError.notFound('No such approval.').asUserSafe();
  }
  if (error instanceof ApprovalNeedsCeoError) {
    throw needsCeo('Only the CEO can decide this one: it is high risk, or it goes live.');
  }
  if (error instanceof ApprovalAlreadyDecidedError) {
    throw refusal(
      ErrorCode.CONFLICT,
      409,
      error.state === 'superseded'
        ? 'The change moved on, so this question no longer applies.'
        : 'Somebody has already decided this.',
      { reason: 'stale_version' },
    );
  }
  if (error instanceof ApprovalCommitChangedError) {
    throw refusal(
      ErrorCode.CONFLICT,
      409,
      'The change has a newer commit than the one you were shown. Look at it again before you decide.',
      { reason: 'stale_version' },
    );
  }
  if (error instanceof AreaNotPausedError) {
    throw refusal(ErrorCode.CONFLICT, 409, 'Agents are not stopped in that area any more.', {
      reason: 'stale_version',
    });
  }
  if (error instanceof ImprovementTaskNotFoundError) {
    throw createError.notFound('No such task.').asUserSafe();
  }
  if (error instanceof TaskNotPossibleError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, error.message, { reason: 'not_possible' });
  }
  if (error instanceof UnknownAgentError) {
    throw createError.notFound('No such AI employee.').asUserSafe();
  }
  if (error instanceof StaleAgentVersionError) {
    throw stale('This AI employee', error.currentVersion);
  }
  if (error instanceof InvalidAgentChangeError) {
    throw refusal(ErrorCode.VALIDATION_ERROR, 400, error.message, { reason: 'not_possible' });
  }
  throw error;
}
