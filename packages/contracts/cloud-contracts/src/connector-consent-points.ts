import { GOOGLE_CONNECTOR_IDS } from './connectors';
import { isCustomConnectorServerId } from './mcp-tool-name';

export interface ConnectorConsentPoint {
  title: string;
  body: string;
}

const KEPT_WITH_THE_CHAT =
  'Anything a connector returns is kept as part of the chat it was used in and follows that chat’s retention, so deleting the chat deletes it.';

const AFTER_DISCONNECT = {
  google:
    'Disconnecting also removes what it sent to your chats. Your messages and the answers stay, even where they quote it.',
  custom:
    'Disconnecting stops new fetches. Past chats keep what they already hold, unless you signed in to a server at a Google address: what that sent is removed.',
  other: 'Disconnecting stops new fetches but does not remove what past chats already hold.',
} as const;

const SENT_TO_THE_MODEL = 'What a connector returns is sent to the AI provider that answers you.';

const NO_TRAINING_PROVIDERS =
  'goes only to providers whose terms bar training on it, and we do not train on it either.';

/** What a person reads before connecting, in the words that are true for that connector. */
export function connectorConsentPoints(connectorId: string): readonly ConnectorConsentPoint[] {
  const google = (GOOGLE_CONNECTOR_IDS as readonly string[]).includes(connectorId);
  const custom = isCustomConnectorServerId(connectorId);
  const afterDisconnect = google ? 'google' : custom ? 'custom' : 'other';
  return [
    {
      title: 'Tools AGI does not recognise ask before they act',
      body: 'A connector tool AGI does not recognise waits for your approval on every call until you set it to Allow. A tool AGI knows only reads data, such as a pull-request diff, follows your Tool approvals default, which runs it without asking unless you change it.',
    },
    {
      title: 'A Deny is absolute',
      body: 'A tool set to Deny is refused on the server before it runs. A modified client or a direct API call cannot get past it.',
    },
    {
      title: 'Connecting is not the same as granting scopes',
      body: 'Where a provider sign-in is involved, the provider’s own consent screen is what states the permissions being granted. Read it there.',
    },
    {
      title: 'Its tools see the context you send them',
      body: 'A connector receives the conversation content passed to its tools. Only connect services you would hand that content to.',
    },
    {
      title: 'The AI provider sees what it returns',
      body: google
        ? `${SENT_TO_THE_MODEL} Google data ${NO_TRAINING_PROVIDERS}`
        : custom
          ? `${SENT_TO_THE_MODEL} What a server at a Google address returns ${NO_TRAINING_PROVIDERS}`
          : SENT_TO_THE_MODEL,
    },
    {
      title: 'What it fetches stays with the chat',
      body: `${KEPT_WITH_THE_CHAT} ${AFTER_DISCONNECT[afterDisconnect]}`,
    },
    {
      title: 'You can disconnect at any time',
      body: 'Disconnecting removes the connection and deletes every saved per-tool permission for it, so a past “Always allow” does not survive.',
    },
  ];
}
