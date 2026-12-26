import { useCallback } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import { useSignOut } from '@/lib/identity/client';
import { logger } from '@shared/lib/logger';

const LOG_OUT_FAILED_NOTICE_ID = 'log-out-failed';

export function logOutFailedMessage(): string {
  return translateUi(
    'common',
    'logOutFailed',
    'We could not log you out. Check your connection and try again.',
  );
}

/** The account menu's log out. It says so, and offers it again, when the session is still alive. */
export function useLogOut(logout: () => Promise<void>): () => Promise<void> {
  const signOut = useSignOut();
  return useCallback(async () => {
    const attempt = async (): Promise<void> => {
      toast.dismiss(LOG_OUT_FAILED_NOTICE_ID);
      try {
        await logout();
        await signOut({ redirectUrl: '/login' });
      } catch (error) {
        logger.error('Logging out did not end the session:', error);
        toast.error(logOutFailedMessage(), {
          id: LOG_OUT_FAILED_NOTICE_ID,
          duration: Infinity,
          action: {
            label: translateUi('common', 'retry', 'Retry'),
            onClick: () => void attempt(),
          },
        });
      }
    };
    await attempt();
  }, [logout, signOut]);
}
