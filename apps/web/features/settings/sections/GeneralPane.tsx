'use client';

import { KeyboardShortcutsPane } from '@/features/chat/components/dialogs/KeyboardShortcutsDialog';
import { KEYBOARD_SHORTCUT_DOCS } from '@/features/chat/hooks/use-keyboard-shortcuts';
import { SettingsPart } from '../components/SettingsPart';
import { GeneralSection } from './GeneralSection';
import { VoiceSection } from './VoiceSection';

/** The General page: the general settings, then Voice and Keyboard as its parts. */
export function GeneralPane() {
  return (
    <div className="flex flex-col gap-8">
      <GeneralSection />
      <SettingsPart part="voice">
        <VoiceSection />
      </SettingsPart>
      <SettingsPart part="keyboard">
        <h2 className="mb-2 text-2xl font-medium text-foreground">Keyboard</h2>
        <KeyboardShortcutsPane shortcuts={KEYBOARD_SHORTCUT_DOCS} showHeading={false} />
      </SettingsPart>
    </div>
  );
}
