'use client';

import i18next from 'i18next';
import { settingsRowName, type SettingsRowId } from '@/features/settings/lib/settings-rows';

const readerLanguage = () => ({ lang: i18next.resolvedLanguage ?? 'en' });

/** The name of a setting in the reader's language, said to be that where the page around it is `ENGLISH_ONLY`. */
export function SettingName({ id }: { id: SettingsRowId }) {
  return <span {...readerLanguage()}>{settingsRowName(id)}</span>;
}

/** The same name for a control that shows none of its own. */
export function namedAsSetting(id: SettingsRowId) {
  return { 'aria-label': settingsRowName(id), ...readerLanguage() };
}
