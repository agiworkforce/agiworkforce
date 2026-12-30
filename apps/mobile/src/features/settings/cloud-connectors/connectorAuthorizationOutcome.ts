import type { InAppConnectorAuthorization } from '@/services/connectors';

export interface ConnectorAuthorizationNotice {
  title: string;
  body: string;
}

export function connectorAuthorizationNotice(
  name: string,
  outcome: InAppConnectorAuthorization,
): ConnectorAuthorizationNotice | null {
  switch (outcome) {
    case 'connected':
    case 'dismissed':
      return null;
    case 'denied':
      return {
        title: `${name} was not connected`,
        body: 'The authorization was declined. Nothing was connected.',
      };
    case 'invalid_state':
      return {
        title: `Could not connect ${name}`,
        body: 'The sign-in link expired. Nothing was connected. Start again.',
      };
    case 'reauthorize':
      return {
        title: `${name} needs you to sign in again`,
        body: 'The provider wants a new sign-in. Nothing was connected. Start again.',
      };
    case 'unavailable':
      return {
        title: `${name} is unavailable`,
        body: "Couldn't reach the provider. Nothing was connected. Try again later.",
      };
    case 'registration_rejected':
      return {
        title: `${name} refused this app`,
        body: `${name} didn't accept the connection. Nothing was connected.`,
      };
    case 'failed':
      return {
        title: `Could not connect ${name}`,
        body: "Couldn't connect. Try again in a moment.",
      };
  }
}
