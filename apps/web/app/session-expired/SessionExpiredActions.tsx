import { Action } from '@/features/site/components/Action';

const FALLBACK_RETURN_PATH = '/chat';

export function SessionExpiredActions({ returnPath }: { returnPath: string | null }) {
  const returnTo = returnPath ?? FALLBACK_RETURN_PATH;

  return (
    <Action href={`/login/complete?redirectTo=${encodeURIComponent(returnTo)}`}>
      Sign in again
    </Action>
  );
}
