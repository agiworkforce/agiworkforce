import i18next from 'i18next';

/** The reader's direction, for controls that lay themselves out left to right unless told. */
export function textDirection(): 'ltr' | 'rtl' {
  return i18next.isInitialized && i18next.language ? i18next.dir(i18next.language) : 'ltr';
}
