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
    body: `AGI loads a content script into every http and https page you open, which is what Chrome’s “read and change all your data on all websites” warning refers to. On a site that is not on your approved list it adds no panel and sends nothing. Page text leaves the browser only with something you send or start: a message, a slash command that needs the page, or the Summarize entry in the right-click menu. On sites you have allowed, the page you are on goes with each message you send. The chip above the message box shows it, its cross takes the page off, and Share the open page by default in the plus menu turns this off. Sharing a page takes up to ${MAX_PAGE_TEXT_CHARACTERS.toLocaleString()} characters from that tab: the visible text of the page and what is currently in its visible form fields, such as a name, an address or a message you have typed but not sent. Fields the extension recognizes as password, payment card, one-time code, PIN or Social Security number fields are left out, and their contents are blanked where they appear in the page text. Strings that look like keys, tokens, card numbers or passwords are redacted before anything is sent. The approved-sites list below governs the in-page panel, the page tools and browser automation.`,
  },
  {
    id: 'debugger',
    label: 'The debugger permission drives computer use',
    body: 'AGI holds the Chrome debugger permission because computer use drives the page through the Chrome DevTools Protocol. An approved browser-control run keeps the debugger attached for its page observation and actions, then detaches when the run ends. Chrome shows its "being debugged" banner while it is attached.',
  },
  {
    id: 'cookies',
    label: 'The cookies permission reads only your AGI sign-in',
    body: 'AGI holds the cookies permission so it can read your own agiworkforce.com sign-in session and act as the account you already signed into on the web. It never sets a cookie and never reads cookies from any other site.',
  },
  {
    id: 'cloud-mirroring',
    label: 'Managed Cloud chats are mirrored to your account',
    body: 'Chats you run on AGI Managed Cloud are copied to your AGI account so they appear on the web and mobile apps. Turn the mirror off to keep those chats in this browser only; nothing already stored locally is sent while it is off. AGI Cloud still answers them, and when an answer uses a web tool or Deep Research it keeps a working record of that answer for up to three days, so an interrupted reply can resume, then deletes it.',
  },
  {
    id: 'training',
    label: 'Model training',
    body: `We do not sell your data, and we do not train AGI-owned models on your prompts, responses or files. There is no training opt-in, because that data path does not exist. Each request goes to the hosted provider serving the model you selected, under that provider’s terms. On the Free plan, a chat on the default model goes to a provider AGI chooses, not one you pick: in this extension that is ${FREE_PLAN_DEFAULT_PROVIDER}, answering with ${FREE_PLAN_DEFAULT_MODEL}. While a free model promotion runs, a Free chat on the promoted model goes to that model’s provider, and a turn the promotion cannot take is answered by the default model instead. Each reply shows the model that answered. What a provider does with a prompt is governed by its terms, not ours; to keep your chats out of training, turn on Only use models that do not train on your chats in your account’s privacy settings.`,
  },
  {
    id: 'retention',
    label: 'How long chats are kept',
    body: 'A chat saved to your account stays in your history until you delete it, and a deleted chat stays in Recently deleted for 30 days, then is deleted for good. A temporary chat is never saved. This browser keeps your 100 most recent chats until you delete them or remove the extension. When you delete your account, erasure starts 24 hours after you confirm, and you can cancel until then.',
  },
];

export const CLOUD_MIRRORING_LABEL = 'Save Managed Cloud chats to my account';

export function describeCloudMirroring(enabled: boolean): string {
  return enabled
    ? 'Managed Cloud chats are mirrored to your AGI account.'
    : 'Managed Cloud chats stay in this browser only.';
}
