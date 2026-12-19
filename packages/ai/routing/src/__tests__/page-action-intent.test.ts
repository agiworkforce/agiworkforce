import { describe, expect, it } from 'vitest';
import {
  CALLER_PAGE_TOOL_NAMES,
  managedRuntimeProfileForSurfaceTask,
  offersPageActions,
  requestsPageAction,
  routingTaskTypeForPageTurn,
} from '../index';

const act = [{ function: { name: CALLER_PAGE_TOOL_NAMES.browserTask } }];
const readOnly = [{ function: { name: CALLER_PAGE_TOOL_NAMES.readPage } }];

describe('the task type a side-panel turn is routed as', () => {
  it('raises a light request to act on the page to computer use when the turn can act', () => {
    const text = 'On the careers page open in my tab, click the QA Lead job link.';
    expect(requestsPageAction(text)).toBe(true);
    expect(routingTaskTypeForPageTurn('simple_chat', { tools: act, text })).toBe('computer-use');
    expect(routingTaskTypeForPageTurn('simple_chat', { tools: readOnly, text })).toBe(
      'simple_chat',
    );
    expect(routingTaskTypeForPageTurn('simple_chat', { tools: [], text })).toBe('simple_chat');
  });

  it('keeps a question about the page on its own type, and a heavier type as it is', () => {
    expect(
      routingTaskTypeForPageTurn('general', { tools: act, text: 'What is the pay range here?' }),
    ).toBe('general');
    expect(routingTaskTypeForPageTurn('coding', { tools: act, text: 'Click run.' })).toBe('coding');
    expect(
      routingTaskTypeForPageTurn('general', { tools: act, text: 'Compare these', pageCount: 2 }),
    ).toBe('reasoning');
  });

  it('knows which declared tools act on the page', () => {
    expect(offersPageActions(act)).toBe(true);
    expect(offersPageActions([{ function: { name: CALLER_PAGE_TOOL_NAMES.fillForm } }])).toBe(true);
    expect(offersPageActions(readOnly)).toBe(false);
    expect(offersPageActions([{}])).toBe(false);
  });
});

describe('the runtime profile a surface declares for a task', () => {
  it('routes a Chrome page action on the browser-task profile, and web chat on its own', () => {
    expect(managedRuntimeProfileForSurfaceTask('chrome', 'computer-use')).toBe(
      'chrome/managed-browser-task',
    );
    expect(managedRuntimeProfileForSurfaceTask('web', 'computer-use')).toBeNull();
    expect(managedRuntimeProfileForSurfaceTask('web', 'general')).toBe('web/cloud-chat');
  });
});

// EXT-PAGE-ACTION-VERBS-01: editing and deleting a record on the page are page actions; a question
// that only mentions those words is not.
describe('editing and deleting on the page', () => {
  it.each([
    'Edit this contact: change the company to Northwind Traders and save it.',
    'Delete contact CR-0013.',
    'Change the phone number to (555) 010-2222.',
    'Update the stage to Customer and save it.',
    'Remove the VIP tag from this contact.',
    'Rename the list to Q4 leads.',
    'Save the form.',
    'Cancel my subscription on this page.',
    'Archive this conversation.',
    'Can you delete this contact?',
  ])('is a page action: %s', (text) => {
    expect(requestsPageAction(text)).toBe(true);
  });

  it.each([
    'What changed on this page?',
    'Summarize the latest update.',
    'How do I delete my account?',
    'How to change the theme?',
    'Explain how to change the theme.',
    'Is it safe to remove this extension?',
    'What does Save draft do?',
    'Can you tell me how to edit a PDF?',
    'Should I update Chrome?',
    'Did you delete the contact?',
    'Was the record saved?',
    'Update me on what this article says.',
    'This tip will save you time.',
    'Write an update for my team from this page.',
    'Draft a reply about the price change.',
    'Summarize the changes in this release.',
  ])('is not a page action: %s', (text) => {
    expect(requestsPageAction(text)).toBe(false);
  });
});

describe('a request to find something on the page', () => {
  it.each([
    'Find "coral bleaching" on this page.',
    'search for the refund policy in the article',
    'Can you look for\tthe shipping cost\n on the page?',
    'Please find x in this tab',
  ])('counts as an action: %s', (text) => {
    expect(requestsPageAction(text)).toBe(true);
  });

  it.each([
    'find on this page',
    'I looked into it yesterday.',
    `find ${'word '.repeat(30)}on this page`,
    'findings on this page are thin',
  ])('does not count without a short thing to find: %s', (text) => {
    expect(requestsPageAction(text)).toBe(false);
  });

  it('stays fast on a long run of blanks after the verb', () => {
    const blanks = `find${'\t'.repeat(400_000)}`;
    const started = performance.now();
    expect(requestsPageAction(blanks)).toBe(false);
    expect(requestsPageAction(`${blanks}x${'\t'.repeat(400_000)}`)).toBe(false);
    // Quadratic matching took minutes on this input; a linear pass takes milliseconds.
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
