import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import i18n from '@/app/i18n/index';
import { ENGLISH_ONLY } from '@shared/lib/english-only';
import { SettingName, namedAsSetting } from '../SettingName';

describe('the name of a setting on a page whose text is still English', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('stands in the language of the reader and says so', async () => {
    await i18n.changeLanguage('es');
    render(
      <div {...ENGLISH_ONLY}>
        <SettingName id="deleteAccount" />
        <button type="button" {...namedAsSetting('exportData')} />
      </div>,
    );

    expect(screen.getByText('Eliminar la cuenta')).toHaveAttribute('lang', 'es');
    expect(screen.getByRole('button', { name: 'Exportar datos' })).toHaveAttribute('lang', 'es');
  });
});
