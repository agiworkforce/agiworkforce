import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';

const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

const privacy = readFileSync(
  join(process.cwd(), 'features/settings/sections/PrivacySection.tsx'),
  'utf8',
);
const capabilities = readFileSync(
  join(process.cwd(), 'features/settings/sections/CapabilitiesSection.tsx'),
  'utf8',
);

// Local, BYOK and Managed Cloud are separate trust boundaries. Describing the
// first two on a WEB settings screen without saying they are not web invites a
// user to believe this browser can keep a conversation on-device.
describe('privacy copy names the surface each trust boundary applies to', () => {
  it('retires privacy and chat-manager subtrees on close before the shared dialog exit animation', () => {
    const modal = readFileSync(
      join(process.cwd(), 'features/settings/components/WebSettingsModal.tsx'),
      'utf8',
    );
    expect(modal).toContain('open ? <PrivacySection key="privacy" /> : <Fragment key="privacy" />');
    expect(modal).toContain('archived: open ? <ArchivedChatsSection /> : <></>');
    expect(modal).toContain("'deleted-chats': open ? <DeletedChatsSection /> : <></>");
    expect(privacy).toContain('<BulkConversationControls />');
  });
  it('scopes Local Mode and BYOK to the surfaces that have them', () => {
    expect(privacy).toMatch(/Local Mode and your own key belong to the CLI\./);
    expect(privacy).toMatch(/\{BYOK_SURFACES\.availability\}/);
  });

  it('says plainly that hosted web has neither', () => {
    expect(privacy).toMatch(/Hosted Web and\s+Desktop\s+have neither mode/);
    expect(privacy).toMatch(new RegExp(`everything you send\\s+there is\\s+a ${CLOUD}\\s+request`));
  });

  it('says the same thing where a reader asks about their own provider keys', () => {
    // The BYOK settings page was deleted with the rest of the web BYOK surface,
    // so this section is where the question now gets its answer.
    expect(capabilities).toMatch(
      /provider keys belongs to the \$\{BYOK_SURFACES\.label\}\. \$\{BYOK_SURFACES\.availability\}/,
    );
    expect(capabilities).toMatch(new RegExp(`Hosted Web and Desktop chat are ${CLOUD} only`));
    expect(capabilities).toMatch(/never store a provider key of yours/);
    expect(capabilities).not.toMatch(/\/settings\/byok/);
  });

  it('does not describe Local or BYOK unscoped anywhere in the section', () => {
    const code = privacy.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(code).not.toMatch(/All Local Mode conversations stay on your device/);
  });
});
