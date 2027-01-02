import type { ToolApprovalSay } from '@agiworkforce/cloud-contracts';
import i18next from 'i18next';

/** The words the shared chat helpers ask for, in the language the app is shown in. */
export const sayInChat: ToolApprovalSay = (key, english, values) =>
  i18next.isInitialized
    ? (i18next.t(key, { ...values, ns: 'chat', defaultValue: english }) as string)
    : english.replace(/\{\{(\w+)\}\}/g, (match, name: string) => values?.[name] ?? match);
