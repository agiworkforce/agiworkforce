import { useEffect } from 'react';
import { create } from 'zustand';

/**
 * How many usage notices that say the allowance is spent are on screen. The
 * notice reports itself from where it renders, so a thread hides its own
 * failure for that event only while a person can read the notice: not when the
 * notice was dismissed, replaced by the Work card, hidden by the voice view, or
 * only warns that the limit is near (mobile/VQ-2).
 */
const useShownNotices = create<{ shown: number }>(() => ({ shown: 0 }));

export function useUsageLimitNoticeVisible(): boolean {
  return useShownNotices((state) => state.shown > 0);
}

/** Called by the notice itself with whether it is showing the spent-allowance state. */
export function useReportUsageLimitNotice(spent: boolean): void {
  useEffect(() => {
    if (!spent) return undefined;
    useShownNotices.setState((state) => ({ shown: state.shown + 1 }));
    return () => useShownNotices.setState((state) => ({ shown: Math.max(0, state.shown - 1) }));
  }, [spent]);
}
