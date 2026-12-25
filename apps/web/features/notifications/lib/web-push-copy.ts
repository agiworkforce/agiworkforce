import type { WebPushEnableResult } from './web-push-client';

export const WEB_PUSH_REFUSAL_COPY: Readonly<
  Record<Exclude<WebPushEnableResult, 'enabled'>, string>
> = {
  denied: 'Notifications are blocked for this site in your browser settings.',
  dismissed: 'Not turned on: your browser asked for permission and got no answer. Try again.',
  unavailable: 'Not turned on: this browser could not be registered for notifications.',
  not_offered: 'Not turned on: browser notifications are not set up on this server.',
  failed: 'Not turned on: our server could not save this browser. Check your connection and retry.',
};
