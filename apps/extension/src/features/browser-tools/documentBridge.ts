import { UUID_PATTERN } from '../../lib/uuid';
import { TOOL_CALL_ID_MAX_LENGTH, WEB_PAGE_URL_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
export interface PageDocumentReference {
  tabId: number;
  url: string;
  documentId: string;
}

export interface FormObservationReference extends PageDocumentReference {
  formSnapshotId: string;
}

export function isPageDocumentId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= TOOL_CALL_ID_MAX_LENGTH &&
    ![...value].some(
      (character) => character.charCodeAt(0) <= 0x20 || character.charCodeAt(0) === 0x7f,
    )
  );
}

export function parseFormObservationReference(value: unknown): FormObservationReference | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (
    Object.keys(raw).some(
      (key) => !['tabId', 'url', 'documentId', 'formSnapshotId'].includes(key),
    ) ||
    typeof raw['tabId'] !== 'number' ||
    !Number.isSafeInteger(raw['tabId']) ||
    raw['tabId'] < 0 ||
    typeof raw['url'] !== 'string' ||
    raw['url'].length > WEB_PAGE_URL_MAX_LENGTH ||
    !isPageDocumentId(raw['documentId']) ||
    typeof raw['formSnapshotId'] !== 'string' ||
    !UUID_PATTERN.test(raw['formSnapshotId'])
  )
    return null;
  try {
    const url = new URL(raw['url']);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  } catch {
    return null;
  }
  return {
    tabId: raw['tabId'],
    url: raw['url'],
    documentId: raw['documentId'],
    formSnapshotId: raw['formSnapshotId'],
  };
}

const PAGE_ANSWER_LIMIT_MS = 30_000;

/** What a page is asked by a script has no end of its own when the page's script never ends. */
export async function whilePageResponds<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      answer,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('The page stopped responding.')),
          PAGE_ANSWER_LIMIT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function readPageDocument(
  tabId: number,
  expectedUrl: string,
  expectedDocumentId?: string,
  frame?: { id: number; topUrl: string },
): Promise<PageDocumentReference> {
  const [observed] = await whilePageResponds(
    chrome.scripting.executeScript({
      target: frame ? { tabId, frameIds: [frame.id] } : { tabId },
      func: (topUrl?: string) => {
        if (topUrl !== undefined) {
          for (let ancestor = window.parent; ; ancestor = ancestor.parent) {
            if (ancestor.location.origin !== location.origin) return null;
            if (ancestor === window.top) {
              if (ancestor.location.href !== topUrl) return null;
              break;
            }
          }
        }
        return location.href;
      },
      ...(frame ? { args: [frame.topUrl] } : {}),
    }),
  );
  if (
    !isPageDocumentId(observed?.documentId) ||
    observed.result !== expectedUrl ||
    (expectedDocumentId !== undefined && observed.documentId !== expectedDocumentId)
  )
    throw new Error('The page changed while it was being read.');
  return { tabId, url: expectedUrl, documentId: observed.documentId };
}

export async function sendPageDocumentMessage(
  reference: PageDocumentReference,
  message: unknown,
  injectIfMissing = false,
): Promise<unknown> {
  const options = { documentId: reference.documentId };
  try {
    return await chrome.tabs.sendMessage(reference.tabId, message, options);
  } catch (error) {
    if (
      !injectIfMissing ||
      !(error instanceof Error) ||
      !/receiving end does not exist|could not establish connection/i.test(error.message)
    )
      throw error;
    await chrome.scripting.executeScript({
      target: { tabId: reference.tabId, documentIds: [reference.documentId] },
      files: ['src/content.js'],
    });
    return chrome.tabs.sendMessage(reference.tabId, message, options);
  }
}

/**
 * The saved task only accepts a form observation of the document it was admitted on.
 * A page read after a single-page site moved its address is a newer view of the same
 * tab: it answers the question but is not saved as that task's observation, so a later
 * form fill asks for a fresh read of the page instead.
 */
/**
 * The form observation a chat turn carries. Only one the turn's browser context owns travels: a turn with
 * no browser context (a Free plan, which gets answers about the page and no browser tools) carries none,
 * so the page is still read and answered about and nothing is left to be admitted.
 */
export function observationToSend(
  observation: FormObservationReference | undefined,
  context: { tabId: number; url: string; documentId?: string } | undefined,
): FormObservationReference | undefined {
  return observationOwnedByContext(observation, context) ?? undefined;
}

/**
 * The worker's side: a turn's form observation is admitted only against the browser context it arrives
 * with. No context (a plan with no browser tools) means there is nothing to admit and the turn is answered
 * without it; a context that does not own the observation is refused, as it always was.
 */
export function admitFormObservation(
  raw: unknown,
  context: { tabId: number; url: string; documentId?: string } | undefined,
): FormObservationReference | undefined {
  if (raw === undefined || context === undefined) return undefined;
  const parsed = parseFormObservationReference(raw);
  if (
    !parsed ||
    parsed.tabId !== context.tabId ||
    parsed.url !== context.url ||
    parsed.documentId !== context.documentId
  )
    throw new Error('The original form observation could not be admitted.');
  return parsed;
}

export function observationOwnedByContext(
  observation: FormObservationReference | undefined,
  context: { tabId: number; url: string; documentId?: string } | undefined,
): FormObservationReference | null {
  if (!observation || !context || context.documentId === undefined) return null;
  return observation.tabId === context.tabId &&
    observation.url === context.url &&
    observation.documentId === context.documentId
    ? observation
    : null;
}
