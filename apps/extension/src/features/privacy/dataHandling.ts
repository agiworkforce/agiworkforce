import {
  getDefaultModelFor,
  getModelMetadataById,
  getProviderDisplayLabel,
  normalizeBillingPlanTier,
} from '@agiworkforce/types';
import { MAX_PAGE_TEXT_CHARACTERS } from '../content/in-page-panel/pageActions';

const freePlanDefaultModel = getModelMetadataById(
  getDefaultModelFor(normalizeBillingPlanTier(null), 'chat'),
);
if (!freePlanDefaultModel) throw new Error('The Free plan default model is not in the catalog.');
const FREE_PLAN_DEFAULT_MODEL = freePlanDefaultModel.name;
const FREE_PLAN_DEFAULT_PROVIDER = getProviderDisplayLabel(freePlanDefaultModel.provider);

export interface DataHandlingDisclosure {
  id: 'page-injection' | 'debugger' | 'cookies' | 'cloud-mirroring' | 'training' | 'retention';
  label: string;
  body: string;
}

export const DATA_HANDLING_DISCLOSURES: DataHandlingDisclosure[] = [
  {
    id: 'page-injection',
    label: 'A content script loads on every page',
    body: `AGI loads on every http and https page, which is why Chrome says it can “read and change all your data on all websites”. On sites you haven’t approved it adds no panel and sends nothing. Page text leaves the browser only with something you send or start. On approved sites, the open page goes with each message; remove it with the cross on its chip, or turn off Share the open page by default in the plus menu. Sharing sends up to ${MAX_PAGE_TEXT_CHARACTERS.toLocaleString()} characters: the visible text and what is in visible form fields, even if you haven’t sent it. Fields it recognizes as password, card, one-time code, PIN or Social Security fields are left out, and text that looks like a key, token, card number or password is removed.`,
  },
  {
    id: 'debugger',
    label: 'The debugger permission drives computer use',
    body: 'Browser control uses Chrome’s debugger. It is attached only while a task you approved runs, and Chrome shows a banner.',
  },
  {
    id: 'cookies',
    label: 'The cookies permission reads only your AGI sign-in',
    body: 'AGI reads only your agiworkforce.com sign-in, so you are signed in here too. It never sets cookies or reads them from other sites.',
  },
  {
    id: 'cloud-mirroring',
    label: 'Managed Cloud chats are mirrored to your account',
    body: 'Chats on AGI Managed Cloud are copied to your account, so they appear on the web and in the mobile app. Turn this off to keep them in this browser only. AGI Cloud still answers them, and keeps a working record of answers that use a web tool or Deep Research for up to three days.',
  },
  {
    id: 'training',
    label: 'Model training',
    body: `We don’t sell your data or train AGI models on your prompts, responses or files. Each request goes to the provider of the model you chose, under that provider’s terms. On the Free plan, AGI chooses the provider: here that is ${FREE_PLAN_DEFAULT_PROVIDER}, answering with ${FREE_PLAN_DEFAULT_MODEL}. During a free model promotion, a chat on the promoted model goes to that model’s provider. Each reply shows the model that answered. To avoid providers that may train on chats, turn on Only use models that don’t train on your chats in your account’s privacy settings.`,
  },
  {
    id: 'retention',
    label: 'How long chats are kept',
    body: 'Saved chats stay until you delete them, then 30 days in Recently deleted. Temporary chats are never saved. This browser keeps your 100 most recent chats until you delete them or remove the extension. Account erasure starts 24 hours after you confirm, and you can cancel until then.',
  },
];

export const CLOUD_MIRRORING_LABEL = 'Save Managed Cloud chats to my account';

export function describeCloudMirroring(enabled: boolean): string {
  return enabled
    ? 'Managed Cloud chats are mirrored to your AGI account.'
    : 'Managed Cloud chats stay in this browser only.';
}
