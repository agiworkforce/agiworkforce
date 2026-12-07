import 'server-only';

import { getNextUpgradeTier } from '@agiworkforce/types';
import { AppError, ErrorCode, createError } from '@/lib/errors';
import { UPGRADE_HREF } from '@/lib/services/managed-usage-request-service';
import {
  SCHEDULES_NOT_IN_PLAN_CODE,
  SCHEDULE_LIMIT_REACHED_CODE,
} from '@/lib/services/schedule-service-plan-allowance';
import {
  ScheduleConflictError,
  ScheduleLimitError,
  ScheduleNotFoundError,
  ScheduleValidationError,
} from '@/lib/services/schedule-service';

/**
 * The one answer every schedules route gives when the plan's allowance refuses
 * a schedule, whether it is being added or turned back on.
 */
export function scheduleLimitRefusal(error: ScheduleLimitError): AppError {
  return new AppError(ErrorCode.SUBSCRIPTION_REQUIRED, error.message, 403, {
    code: error.limit === 0 ? SCHEDULES_NOT_IN_PLAN_CODE : SCHEDULE_LIMIT_REACHED_CODE,
    limit: error.limit,
    ...(getNextUpgradeTier(error.planTier) === null
      ? {}
      : { recovery: { action: 'upgrade', href: UPGRADE_HREF } }),
  }).asUserSafe();
}

export function rethrowScheduleError(error: unknown): never {
  if (error instanceof ScheduleLimitError) throw scheduleLimitRefusal(error);
  if (error instanceof ScheduleValidationError) throw createError.validation(error.message);
  if (error instanceof ScheduleNotFoundError) throw createError.notFound('Schedule not found');
  if (error instanceof ScheduleConflictError) throw createError.conflict(error.message);
  throw error;
}
