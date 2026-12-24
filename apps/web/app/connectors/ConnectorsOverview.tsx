import Link from 'next/link';
import { connectorsAvailabilityNote } from '@agiworkforce/types';

import { Ledger, Prose, Section, Stack } from '@/features/marketing/components/system';

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });

export function ConnectorsOverview({ names }: { names: readonly string[] }) {
  return (
    <>
      {names.length > 0 ? (
        <Section id="available" labelledBy="agi-connectors-available" rule>
          <Stack>
            <h2 className="agi-ds-h2" id="agi-connectors-available">
              Apps you can connect today
            </h2>
            <Prose>{LIST.format(names)}.</Prose>
            <Prose>{connectorsAvailabilityNote()}</Prose>
          </Stack>
        </Section>
      ) : null}
      <Section id="how" labelledBy="agi-connectors-how" rule>
        <Stack gap="loose">
          <h2 className="agi-ds-h2" id="agi-connectors-how">
            What a connected app can do
          </h2>
          <Ledger
            caption="What a connected app can do"
            rows={[
              {
                label: 'You sign in to the app',
                value:
                  'Connecting opens the app’s own sign-in page. Your password for it never reaches us, and you can disconnect at any time.',
              },
              {
                label: 'It reads when a chat needs it',
                value:
                  'The assistant calls the app’s tools to find a file, a message or a record, and shows which tool it used in the reply.',
              },
              {
                label: 'It asks before it changes things',
                value:
                  'Sending a message, editing a record or deleting something in the app waits for your approval unless you have allowed that tool.',
              },
              {
                label: 'Your admin can limit it',
                value:
                  'In a team workspace, an owner or admin decides which connectors members may use.',
              },
            ]}
          />
        </Stack>
      </Section>
      <Section id="more" labelledBy="agi-connectors-more" rule ground="2">
        <Stack>
          <h2 className="agi-ds-h2" id="agi-connectors-more">
            If your app is not listed
          </h2>
          <Prose>
            Search the{' '}
            <Link href="/connectors/mcp-directory" className="agi-ds-link">
              MCP server directory
            </Link>{' '}
            for a server that covers it. The command line can also mount any MCP server you run
            yourself. The{' '}
            <Link href="/integrations" className="agi-ds-link">
              integrations page
            </Link>{' '}
            compares the ways to connect, and{' '}
            <Link href="/features/tools" className="agi-ds-link">
              tool permissions
            </Link>{' '}
            explains every approval setting.
          </Prose>
        </Stack>
      </Section>
    </>
  );
}
