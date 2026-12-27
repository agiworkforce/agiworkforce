import type { LocalContextStatus } from '@agiworkforce/types/protocol';

import { currentLocale, t, type MessageKey } from '../../l10n';
import { providerDisplayLabel } from '../model-picker/modelConstants';

const REMEDY_WORDS: Readonly<Record<LocalContextStatus['remedy'], MessageKey>> = Object.freeze({
  'raise-context': 'localContext.raise',
  'raise-context-for-coding': 'localContext.raiseForCoding',
  'choose-another-model': 'localContext.chooseAnother',
});

function whatHappened(context: LocalContextStatus): MessageKey {
  if (context.loadedTokens === undefined) return 'localContext.exceededUnstated';
  if (context.state === 'small') return 'localContext.small';
  if (context.state === 'full') return 'localContext.full';
  return context.neededTokens === undefined ? 'localContext.exceeded' : 'localContext.needs';
}

/** What became of a local model's context and the one thing to do about it. */
export function localContextWords(context: LocalContextStatus): string {
  const figure = (tokens: number | undefined): string =>
    tokens === undefined ? '' : new Intl.NumberFormat(currentLocale()).format(tokens);
  const provider = providerDisplayLabel(context.provider);
  return t('localContext.withRemedy', {
    what: t(whatHappened(context), {
      provider,
      model: context.model,
      loaded: figure(context.loadedTokens),
      needed: figure(context.neededTokens),
    }),
    remedy: t(REMEDY_WORDS[context.remedy], { provider }),
  });
}
