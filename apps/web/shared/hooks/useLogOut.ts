import { useCallback } from 'react';
import { toast } from 'sonner';
import { translateUi } from '@agiworkforce/ui';
import { useSignOut } from '@/lib/identity/client';
import { logger } from '@shared/lib/logger';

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
      try {
        await logout();
        await signOut({ redirectUrl: '/login' });
      } catch (error) {
        logger.error('Logging out did not end the session:', error);
        toast.error(logOutFailedMessage(), {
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
