'use client';

import { useCallback } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { SELECTABLE_LANGUAGES } from '@/app/i18n/index';
import { SETTINGS_SELECT_CLASS } from './SettingsPreferenceRow';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

export function LanguageSelector({ describedBy }: { describedBy?: string }) {
  const { i18n } = useTranslation('settings');

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const code = e.target.value;
      void i18n.changeLanguage(code);
    },
    [i18n],
  );

  return (
    <select
      value={i18n.language}
      onChange={handleChange}
      aria-label={settingsRowName('displayLanguage')}
      aria-describedby={describedBy}
      className={SETTINGS_SELECT_CLASS}
    >
      {SELECTABLE_LANGUAGES.map((lang) => (
        <option key={lang.code} value={lang.code}>
          {lang.nativeName}
        </option>
      ))}
    </select>
  );
}
