import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import i18next from 'i18next';
import { beforeEach, describe, expect, it } from 'vitest';

import { useTranslation, useUiTranslation } from '../i18n';

function Words() {
  const { t } = useUiTranslation('common');
  const { t: named } = useTranslation('common', { i18n: i18next, useSuspense: false });
  return (
    <p>
      <span>{t('save', 'Save')}</span> <span>{named('close')}</span>
    </p>
  );
}

async function takeOver() {
  const page = document.createElement('div');
  page.innerHTML = renderToString(<Words />);
  const served = page.querySelector('p');
  return { page, served };
}

describe('words of a page the server drew in English', () => {
  beforeEach(async () => {
    await i18next.init({
      lng: 'en',
      fallbackLng: 'en',
      ns: ['common'],
      defaultNS: 'common',
      resources: {
        en: { common: { save: 'Save', close: 'Close' } },
        es: { common: { save: 'Guardar', close: 'Cerrar' } },
      },
    });
  });

  it('are taken over as they are and change right after, when the person reads Spanish', async () => {
    const { page, served } = await takeOver();
    expect(page.textContent).toBe('Save Close');
    await i18next.changeLanguage('es');
    const errors: unknown[] = [];

    await act(async () => {
      hydrateRoot(page, <Words />, { onRecoverableError: (error) => errors.push(error) });
    });

    expect(errors).toEqual([]);
    expect(page.textContent).toBe('Guardar Cerrar');
    expect(page.querySelector('p')).toBe(served);
  });

  it('follow a language that is chosen later', async () => {
    const { page } = await takeOver();
    await act(async () => {
      hydrateRoot(page, <Words />);
    });
    await act(async () => {
      await i18next.changeLanguage('es');
    });
    expect(page.textContent).toBe('Guardar Cerrar');
  });
});
