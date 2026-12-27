import { isDangerousDownloadUrl } from '../browser-tools/downloadKind';
import { ELEMENT_LABEL_MAX_CHARS } from '../content/elementReader';
import { namesDestructiveControl } from './approvalPolicy';
import { describeComputerUseAction } from './describeAction';

/**
 * What a person reads on an approval card. It names the control or field by the label the page shows
 * and the site in plain words; it never carries an element number, a tool name or a selector, which
 * mean nothing to the person asked.
 */
/** The approval card's name for answering a page's own dialog; never a tool the model can call. */
export const PAGE_DIALOG_TOOL = 'answer_page_dialog';

export interface ApprovalWording {
  /** The question, one line: `Submit "Send order" to shop.example.com?` */
  readonly title: string;
  /** One short sentence of why it asks, or empty when the question says it all. */
  readonly description: string;
  /** The button that approves; the other button is always Skip. */
  readonly allowLabel: string;
}

/**
 * A name a page wrote, made safe to show a person: control and format characters (the bidirectional
 * overrides and isolates, zero-width marks, line separators) are removed so a label cannot visually
 * reorder the words around it, whitespace is collapsed and the length is capped.
 */
export function sanitizeCardLabel(text: string, max = 60): string {
  return text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

const FIRST_STRONG_ISOLATE = '\u2068';
const POP_ISOLATE = '\u2069';

/**
 * The label inside quotes, in a first-strong isolate: whatever direction the label's own letters run,
 * it cannot change how the words outside it are ordered.
 */
export function isolatedQuote(label: string): string {
  return `\u201c${FIRST_STRONG_ISOLATE}${label}${POP_ISOLATE}\u201d`;
}

/**
 * The label of a control from its signature (`tag|role|type|name|label|name-for-assistive-tech|shown`),
 * or null. The words the control shows win over the name assistive technology reads, since the person
 * sees the first and a page can set the second to anything.
 */
export function labelFromSignature(signature: string | null | undefined): string | null {
  if (typeof signature !== 'string') return null;
  const parts = signature.split('|');
  if (parts.length < 5) return null;
  const clean = (text: string | undefined): string => sanitizeCardLabel(text ?? '');
  const shown = parts.length >= 7 ? clean(parts.slice(6).join('|')) : '';
  const rest = clean(parts.slice(4, 6).join(' '));
  const name = clean((parts[3] ?? '').replace(/[_-]+/gu, ' '));
  const chosen = shown || clean(parts[4]) || clean(parts[5]) || rest || name;
  if (!chosen) return null;
  // The reader cuts before this file trims, so a cut that lands on a space is still a full-length part.
  const wasCut = parts.slice(4).some((part) => part.length >= ELEMENT_LABEL_MAX_CHARS);
  return wasCut && chosen.length >= ELEMENT_LABEL_MAX_CHARS - 1 ? endAtWholeWord(chosen) : chosen;
}

/**
 * The page reader keeps at most `ELEMENT_LABEL_MAX_CHARS` of each label, so a label of that length was
 * most likely cut. It then ends at the last whole word with an ellipsis, so a consent line reads "may
 * store my application for…" and not "may store my application for 12".
 */
function endAtWholeWord(label: string): string {
  const lastSpace = label.lastIndexOf(' ');
  const kept = lastSpace > ELEMENT_LABEL_MAX_CHARS / 2 ? label.slice(0, lastSpace) : label;
  return `${kept.replace(/[\s,;:.\-\u2013]+$/u, '')}\u2026`;
}

function hostOf(address: unknown): string {
  try {
    return new URL(String(address)).host;
  } catch {
    return '';
  }
}

function quoted(label: string | null): string {
  return label ? isolatedQuote(label) : 'this control';
}

function plainSentence(text: string, label: string | null): string {
  return text
    .replace(/\b(?:element|dropdown) \[\d+\]/gu, quoted(label))
    .replace(/\btask tab \d+/gu, 'a task tab')
    .replace(/\s{2,}/gu, ' ')
    .trim();
}

export function approvalWording(input: {
  toolName: string;
  args: Record<string, unknown>;
  controlLabel: string | null;
  host: string;
  /** Why it always asks, in the policy's own words; may be null. */
  reason: string | null;
  /** The policy reason code, used only to tell a form submit from any other click. */
  reasonCode?: string;
}): ApprovalWording {
  const { toolName, args, controlLabel, host, reason, reasonCode } = input;
  const site = host || 'this site';
  const control = quoted(controlLabel);
  if (toolName === PAGE_DIALOG_TOOL) {
    // The page's own question, in its words: OK on the card is OK in the page's dialog, Skip is Cancel.
    // It names the site of the frame that asked (an embedded frame may be another site than the tab).
    const asker =
      typeof args['site'] === 'string' && args['site'] ? sanitizeCardLabel(args['site'], 80) : site;
    const message = sanitizeCardLabel(
      typeof args['message'] === 'string' ? args['message'] : '',
      160,
    );
    return {
      title: message
        ? `${asker} asks: ${isolatedQuote(message)}`
        : `Answer OK to ${asker}\u2019s question?`,
      description: reason ?? '',
      allowLabel: 'OK',
    };
  }
  if (reasonCode === 'commitment' && (toolName === 'click' || toolName === 'press_key')) {
    return {
      title: controlLabel ? `Confirm ${control} on ${site}?` : `Confirm this step on ${site}?`,
      description: reason ?? '',
      allowLabel: 'Confirm',
    };
  }
  if (reasonCode === 'publish' && (toolName === 'click' || toolName === 'press_key')) {
    // A control the policy holds as a delete is named as one, so nobody approves a delete as a "Submit".
    if (controlLabel && namesDestructiveControl(controlLabel))
      return {
        title: `Delete with ${control} on ${site}?`,
        description: 'This deletes or removes something, which may not be undone.',
        allowLabel: 'Delete',
      };
    return {
      title: controlLabel ? `Submit ${control} to ${site}?` : `Send this form to ${site}?`,
      description: '',
      allowLabel: 'Submit',
    };
  }
  const because = reason ?? '';
  switch (toolName) {
    case 'click':
      return { title: `Click ${control} on ${site}?`, description: because, allowLabel: 'Allow' };
    case 'type':
      return {
        title: `Type into ${control} on ${site}?`,
        description: because,
        allowLabel: 'Allow',
      };
    case 'press_key':
      return {
        title: `Press ${typeof args['key'] === 'string' ? args['key'] : 'a key'} in ${control}?`,
        description: because,
        allowLabel: 'Allow',
      };
    case 'select_option':
      return {
        title: `Choose an option in ${control} on ${site}?`,
        description: because,
        allowLabel: 'Allow',
      };
    case 'download_file': {
      // The card names the file and the site the file comes from, which can be another site than the
      // page's, and says so when the file is a program or a script.
      let name = '';
      let from = '';
      try {
        const address = new URL(String(args['url'] ?? ''), `https://${host || 'invalid.invalid'}/`);
        from = address.hostname;
        name = sanitizeCardLabel(decodeURIComponent(address.pathname.split('/').pop() ?? ''), 80);
      } catch {
        // The page's own site is named instead.
      }
      const code = isDangerousDownloadUrl(args['url']);
      return {
        title: name
          ? `Download ${isolatedQuote(name)} from ${from || site}?`
          : `Download a file from ${from || site}?`,
        description: code
          ? 'This file is a program or a script, so it can run code once it is opened. Allow it only if you expect it.'
          : because,
        allowLabel: 'Download',
      };
    }
    case 'navigate': {
      const destination = hostOf(args['url']);
      return {
        title:
          destination && destination !== host
            ? `Open ${destination}?`
            : `Open another page from ${site}?`,
        description: because,
        allowLabel: 'Allow',
      };
    }
    default: {
      const described = plainSentence(describeComputerUseAction(toolName, args), controlLabel);
      // A step AGI cannot describe is not named by its tool: the name means nothing to the person.
      const sentence = /not one AGI can describe in detail/u.test(described)
        ? 'AGI wants to take a step on this page that it cannot describe in detail. Approve it only if you expect it.'
        : described;
      return {
        title: 'Approve this step?',
        description: [because, sentence].filter(Boolean).join(' '),
        allowLabel: 'Allow',
      };
    }
  }
}
