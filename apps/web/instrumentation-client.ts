import * as Sentry from '@sentry/nextjs';
import { initBotId } from 'botid/client/core';

import { clientSentryInitOptions } from './lib/client/sentry-client-options';
import { BOT_CHALLENGED_ROUTES } from './lib/security/bot-challenge-routes';
import { BOT_PROTECTION_MODES, clientBotProtectionMode } from './lib/security/bot-protection';
import { shouldInitializeSentry } from './lib/sentry-shared';
import { noteRouterMove } from './shared/lib/router-move';

if (clientBotProtectionMode() === BOT_PROTECTION_MODES.platform) {
  initBotId({ protect: BOT_CHALLENGED_ROUTES });
}

if (shouldInitializeSentry()) {
  Sentry.init(clientSentryInitOptions());
}

export function onRouterTransitionStart(
  ...transition: Parameters<typeof Sentry.captureRouterTransitionStart>
): void {
  noteRouterMove(transition[0]);
  Sentry.captureRouterTransitionStart(...transition);
}
