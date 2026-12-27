'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import i18next, { type Namespace } from 'i18next';
import { useTranslation as useCurrentTranslation } from 'react-i18next';

import {
  englishPlural,
  interpolate,
  pluralOptions,
  type PluralCopy,
  type UiNamespace,
} from './lib/translate';

export type { PluralCopy, UiNamespace };

export interface UiTranslate {
  /**
   * @param key Key inside the namespace passed to `useUiTranslation`.
   * @param english Source copy. Required, and used verbatim when the key has
   *   no translation in the active locale.
   * @param values Interpolation values for `{{placeholders}}` in the copy.
   */
  (key: string, english: string, values?: Record<string, unknown>): string;
}

export interface UiTranslatePlural {
  (key: string, count: number, english: PluralCopy, values?: Record<string, unknown>): string;
}

export interface UiTranslation {
  t: UiTranslate;
  plural: UiTranslatePlural;
}

/** The language of every page the server sends; it does not know the one the person chose. */
const SERVED_LANGUAGE = 'en';
const neverChanges = () => () => {};

/**
 * `useTranslation` for anything the server draws. While React takes over the served page, the words
 * stay those of the server and change right after; another language in that first drawing makes
 * React throw the served page away and build it again.
 */
export const useTranslation = ((...[namespaces, options]) => {
  const translation = useCurrentTranslation(namespaces, options);
  const { i18n } = translation;
  const chosen = i18n?.language;
  const shown = useSyncExternalStore(
    neverChanges,
    () => chosen,
    () => SERVED_LANGUAGE,
  );
  if (shown === chosen || !i18n?.getFixedT) return translation;
  const t = i18n.getFixedT(
    SERVED_LANGUAGE,
    (namespaces ?? null) as Namespace | null,
    options?.keyPrefix,
  );
  return Object.assign([t, i18n, translation.ready], { t, i18n, ready: translation.ready });
}) as typeof useCurrentTranslation;

export function useUiTranslation(namespace: UiNamespace): UiTranslation {
  const { t } = useTranslation(namespace, { i18n: i18next, useSuspense: false });
  const hasInstance = i18next.isInitialized;

  const translate = useCallback<UiTranslate>(
    (key, english, values) => {
      if (!hasInstance) return interpolate(english, values);
      return t(key, { ...values, defaultValue: english }) as string;
    },
    [t, hasInstance],
  );

  const plural = useCallback<UiTranslatePlural>(
    (key, count, english, values) => {
      if (!hasInstance) return englishPlural(count, english, values);
      return t(key, pluralOptions(count, english, values)) as string;
    },
    [t, hasInstance],
  );

  return useMemo(() => ({ t: translate, plural }), [translate, plural]);
}
