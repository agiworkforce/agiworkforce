import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type ReactModule = typeof import('react');

vi.mock('react', async (load) => ({
  ...(await load<ReactModule>()),
  ViewTransition: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import { AgentFile } from '../AgentFile';
import { ImageBench } from '../ImageBench';
import { MemoryList } from '../MemoryList';
import { SlashDeck } from '../SlashDeck';
import { GateRun } from '../ToolDesk';
import { VersionDesk } from '../VersionDesk';
import { VoiceDesk } from '../VoiceDesk';

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('the slash commands', () => {
  it('puts the picked command in a form that opens a chat with it', () => {
    render(
      <SlashDeck
        label="Commands"
        field="Message"
        send="Send"
        commands={[
          { command: '/search', example: '/search latest AI news', body: 'Search the web.' },
          { command: '/code', example: '/code chart primes', body: 'Run code.' },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '/code' }));

    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });
    expect(field.value).toBe('/code chart primes');
    expect(field.name).toBe('starterPrompt');
    expect(field.form?.getAttribute('action')).toBe('/chat');
    expect(field.form?.getAttribute('method')).toBe('get');
  });
});

describe('the version desk', () => {
  const desk = () =>
    render(
      <VersionDesk
        title="Checklist"
        drafts={[['One'], ['Two'], ['Three'], ['Four']]}
        rules={[
          { id: 'new', label: 'New', body: '', action: 'Change' },
          { id: 'same', label: 'Same', body: '', action: 'Repeat' },
          { id: 'browse', label: 'Browse', body: '' },
          { id: 'restore', label: 'Restore', body: '', action: 'Restore' },
        ]}
        labels={{
          group: 'Versions',
          previous: 'Previous',
          next: 'Next',
          unchanged: 'Unchanged.',
          added: 'Added',
        }}
      />,
    );
  const count = () =>
    within(screen.getByRole('group', { name: 'Versions' })).getAllByRole('button');

  it('adds a version for new text and none for the same text', () => {
    desk();
    press('Repeat');
    expect(count()).toHaveLength(3);
    expect(screen.getByText('Unchanged.')).toBeInTheDocument();
    press('Change');
    expect(count()).toHaveLength(4);
  });

  it('restores an earlier version as a new latest one and keeps those between', () => {
    desk();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled();
    press('Previous');
    press('Restore');
    const sheets = count();
    expect(sheets).toHaveLength(4);
    expect(sheets[3]).toHaveTextContent('Two');
    expect(sheets[2]).toHaveTextContent('Three');
  });
});

describe('the memory list', () => {
  const list = () =>
    render(
      <MemoryList
        facts={['I use metric units.', 'I work in Pacific time.']}
        limit={200}
        label="Memory"
        words={{
          add: 'Add',
          addField: 'New fact',
          search: 'Search',
          edit: 'Edit',
          save: 'Save',
          remove: 'Delete',
          count: { one: '{n} fact', many: '{n} facts' },
          forget: 'Forget everything',
          forgetAsk: { one: 'Delete {n}?', many: 'Delete all {n}?' },
          forgetYes: 'Yes',
          forgetNo: 'Cancel',
          again: 'Restore example',
          empty: 'Empty.',
          none: 'None.',
        }}
      />,
    );

  it('adds, rewrites and deletes a line, and an emptied line goes', () => {
    list();
    fireEvent.change(screen.getByRole('textbox', { name: 'New fact' }), {
      target: { value: 'I write in British English.' },
    });
    press('Add');
    expect(screen.getByText('3 facts')).toBeInTheDocument();

    press('Edit: I use metric units.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit' }), { target: { value: ' ' } });
    press('Save');
    expect(screen.queryByText('I use metric units.')).toBeNull();

    press('Delete: I work in Pacific time.');
    expect(screen.getByText('1 fact')).toBeInTheDocument();
  });

  it('forgets everything only after a question that names how many', () => {
    list();
    press('Forget everything');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Delete all 2?');
    press('Cancel');
    expect(screen.getByText('2 facts')).toBeInTheDocument();
    press('Forget everything');
    press('Yes');
    expect(screen.getByText('Empty.')).toBeInTheDocument();
  });
});

describe('the approval gate', () => {
  it('marks the rule that settles the chosen call and says how', () => {
    render(
      <GateRun
        label="Call"
        list="Order"
        words={{ allow: 'Runs', ask: 'Asks', deny: 'Refused' }}
        rules={[
          { id: 'deny', label: 'Deny', body: '' },
          { id: 'account', label: 'Account default', body: '' },
        ]}
        cases={[
          { id: 'a', label: 'A search', stopsAt: 'account', verdict: 'allow' },
          { id: 'b', label: 'A blocked tool', stopsAt: 'deny', verdict: 'deny' },
        ]}
      />,
    );
    const rules = within(screen.getByRole('list', { name: 'Order' })).getAllByRole('listitem');
    expect(rules[1]).toHaveTextContent('Runs');
    fireEvent.click(screen.getByRole('radio', { name: 'A blocked tool' }));
    expect(rules[0]).toHaveTextContent('Refused');
    expect(rules[1]).not.toHaveTextContent('Runs');
  });
});

describe('the agent file', () => {
  it('writes every choice into the lines the CLI reads', () => {
    const { container } = render(
      <AgentFile
        label="Agent file"
        tools={['read_file', 'write_file']}
        modes={['default', 'plan']}
        first={{
          name: 'reviewer',
          description: 'Reviews',
          allowed: ['read_file'],
          mode: 'plan',
          body: 'Read.',
        }}
        words={{
          name: 'Name',
          tools: 'Tools',
          mode: 'Mode',
          copy: 'Copy',
          copied: 'Copied',
          run: '',
        }}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Release Notes!' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'write_file' }));
    fireEvent.click(screen.getByRole('radio', { name: 'default' }));

    const file = container.querySelector('pre')?.textContent ?? '';
    expect(file).toContain('name: release-notes');
    expect(file).toContain('tools: [read_file, write_file]');
    expect(file).toContain('disallowedTools: []');
    expect(file).toContain('permissionMode: default');
    expect(container).toHaveTextContent('agi --agent release-notes');
  });
});

describe('the voice bar', () => {
  it('mutes with Space only while its field is empty, and ends with Escape', () => {
    render(
      <VoiceDesk
        label="Voice"
        list="Controls"
        lines={[{ speaker: 'You', text: 'Hello' }]}
        controls={[{ id: 'mute', label: 'Mute', value: '' }]}
        words={{
          start: 'Start',
          field: 'Type',
          empty: 'Ask',
          mute: 'Mute',
          unmute: 'Unmute',
          captions: 'Captions',
          pause: 'Pause',
          resume: 'Resume',
          menu: 'More',
          end: 'End',
          live: 'Live',
          muted: 'Muted',
          paused: 'Paused',
          ended: 'Ended',
        }}
      />,
    );
    const field = screen.getByRole('textbox', { name: 'Type' });
    fireEvent.keyDown(field, { key: ' ' });
    expect(screen.getByText('Muted')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: ' ' });
    fireEvent.change(field, { target: { value: 'a' } });
    fireEvent.keyDown(field, { key: ' ' });
    expect(screen.getByText('Live')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.getByText('Ended')).toBeInTheDocument();
    press('Start');
    expect(screen.getByText('Live')).toBeInTheDocument();
  });
});

describe('the picture', () => {
  it('keeps every change as a version that can be gone back to', () => {
    render(
      <ImageBench
        title="Example"
        list="Ways"
        words={{ previous: 'Previous', next: 'Next' }}
        ways={[
          { id: 'describe', label: 'Describe', body: '', action: 'Add birds' },
          { id: 'area', label: 'Select area', body: '', action: 'Redraw the sun' },
        ]}
      />,
    );
    const birds = () =>
      screen.getByRole('img', { name: 'Example' }).querySelector('[data-part="birds"]');
    expect(birds()).toBeNull();
    press('Add birds');
    press('Redraw the sun');
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    expect(birds()).not.toBeNull();
    press('Previous');
    press('Previous');
    expect(birds()).toBeNull();
  });
});
