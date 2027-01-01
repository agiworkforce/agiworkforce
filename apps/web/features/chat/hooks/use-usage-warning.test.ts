import { act, renderHook } from '@testing-library/react';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FREE_USAGE_LIMIT_NEAR_HEADLINE,
  type ManagedUsageSummaryResponse,
} from '@agiworkforce/types';
import { SUPPORTED_LANGUAGES } from '@agiworkforce/i18n/languages';
import { resources } from '@agiworkforce/i18n/resources';
import { formatUsageResetMoment } from '@/lib/usage-reset-moment';
import { useUsageWarning } from './use-usage-warning';

const NOW = new Date(2027, 0, 4, 12, 0).getTime();
const at = (day: number, hour: number) => new Date(2027, 0, day, hour, 10).toISOString();
const SESSION_RESET = at(4, 15);
const WEEK_RESET = at(7, 9);

function summary(
  used: { session?: number; weekly?: number; period?: number },
  planTier = 'premium',
): ManagedUsageSummaryResponse {
  return {
    plan_tier: planTier,
    usage_percentage: used.period ?? 0,
    usage_reset_at: at(28, 0),
    session_usage_percentage: used.session ?? 0,
    session_reset_at: SESSION_RESET,
    weekly_usage_percentage: used.weekly ?? 0,
    weekly_reset_at: WEEK_RESET,
    flagship_weekly_usage_percentage: 0,
  } as unknown as ManagedUsageSummaryResponse;
}

const warningOf = (usage: ManagedUsageSummaryResponse) =>
  renderHook(() => useUsageWarning(usage, 'user-1')).result.current.warning;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  await i18next
    .use(initReactI18next)
    .init({ resources, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('useUsageWarning', () => {
  it('says nothing while there is room', () => {
    expect(warningOf(summary({ session: 74, weekly: 60, period: 50 }))).toBeNull();
  });

  it.each<[string, Parameters<typeof summary>[0], string, string]>([
    ['five-hour', { session: 75 }, '75% used this session', SESSION_RESET],
    ['weekly', { weekly: 75 }, '75% used this week', WEEK_RESET],
    ['monthly', { period: 75 }, '75% used this period', at(28, 0)],
  ])(
    'names the %s limit ahead of time, with the day and hour it resets',
    (_w, used, line, reset) => {
      const warning = warningOf(summary(used));

      expect(warning).toMatchObject({ severity: 'warning', headline: line });
      expect(warning?.resetLabel).toBe(`Resets ${formatUsageResetMoment(reset, NOW)}`);
      expect(warning?.resetLabel).toMatch(/:10/);
    },
  );

  it('tells a Free account it is close, with the reset and without a figure', () => {
    const warning = warningOf(summary({ weekly: 80 }, 'free'));

    expect(warning?.headline).toBe(FREE_USAGE_LIMIT_NEAR_HEADLINE);
    expect(warning?.resetLabel).toContain(formatUsageResetMoment(WEEK_RESET, NOW));
  });

  it('warns once for a window, again near its end, and then not until it resets', () => {
    const view = renderHook(({ usage }) => useUsageWarning(usage, 'user-1'), {
      initialProps: { usage: summary({ weekly: 76 }) },
    });
    act(() => view.result.current.dismiss());
    expect(view.result.current.warning).toBeNull();

    view.rerender({ usage: summary({ weekly: 84 }) });
    expect(view.result.current.warning).toBeNull();

    view.rerender({ usage: summary({ weekly: 95 }) });
    expect(view.result.current.warning).toMatchObject({ severity: 'critical' });
    act(() => view.result.current.dismiss());
    view.rerender({ usage: summary({ weekly: 98 }) });
    expect(view.result.current.warning).toBeNull();
  });

  it('still warns about the five hours after the weekly warning was closed', () => {
    const view = renderHook(({ usage }) => useUsageWarning(usage, 'user-1'), {
      initialProps: { usage: summary({ weekly: 96 }) },
    });
    act(() => view.result.current.dismiss());

    view.rerender({ usage: summary({ weekly: 96, session: 90 }) });
    expect(view.result.current.warning).toMatchObject({
      bucket: 'session',
      headline: '90% used this session',
    });
  });

  it.each(SUPPORTED_LANGUAGES.map(({ code }) => code))('speaks %s', async (code) => {
    await i18next.changeLanguage(code);
    const view = renderHook(() => useUsageWarning(summary({ weekly: 80 }), 'user-1'));
    const words = resources[code as keyof typeof resources].chat.usageWarning;
    const moment = formatUsageResetMoment(WEEK_RESET, NOW, { language: code });

    expect(view.result.current.warning).toMatchObject({
      headline: words.usedWeek.replace('{{percent}}', '80'),
      resetLabel: words.resets.replace('{{moment}}', String(moment)),
    });
    expect(view.result.current.upgradeLabel).toBe(words.seePlans);
    if (code !== 'en') {
      expect(words.usedWeek).not.toBe(resources.en.chat.usageWarning.usedWeek);
    }
  });
});
