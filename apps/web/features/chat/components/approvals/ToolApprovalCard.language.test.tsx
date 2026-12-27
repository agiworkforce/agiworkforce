import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { resources } from '@agiworkforce/i18n';
import {
  cloudComputerApprovalNotice,
  describeMcpTool,
  mcpToolQuestion,
  toolApprovalReasonText,
  toolApprovalScopeConfirmation,
  toolApprovalTaskScopeConfirmation,
  TOOL_APPROVAL_DESTRUCTIVE_NOTICE,
  TOOL_APPROVAL_EXPIRED,
  TOOL_APPROVAL_NO_PARAMETERS,
  TOOL_APPROVAL_SESSION_SCOPE_NOTE,
  type ToolApprovalSay,
} from '@agiworkforce/cloud-contracts';
import {
  TOOL_APPROVAL_ACTION_LABELS,
  TOOL_APPROVAL_HIGH_RISK_NOTICE,
  TOOL_APPROVAL_POLICY_OPTIONS,
} from '@agiworkforce/types';
import { APPROVAL_MORE_ANSWERS_LABEL } from '@agiworkforce/ui';
import { approvalWords } from './approval-words';
import { ToolApprovalCard } from './ToolApprovalCard';

type Tree = { [key: string]: string | Tree };

function textAt(language: string, key: string): string | undefined {
  let node: string | Tree | undefined = resources[language as keyof typeof resources]
    .chat as unknown as Tree;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

const sayIn =
  (language: string): ToolApprovalSay =>
  (key, _english, values) =>
    (textAt(language, key) ?? `missing ${key}`).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => values?.[name] ?? '',
    );

const NAMES = [
  'mcp__gmail__send_email',
  'mcp__google-calendar__delete_event',
  'mcp__github__update_issue',
  'mcp__gmail__list_labels',
  'mcp__github__create_pull-request',
  'write_file',
  'device_open_app',
];

describe('the words of a permission question', () => {
  it('are the same in English with and without the catalogue', () => {
    for (const name of NAMES) {
      const described = describeMcpTool(name);
      const { question } = approvalWords(name, sayIn('en'));
      if (described) expect(question).toBe(mcpToolQuestion(described));
      else expect(question).toMatch(/^[A-Z].*\?$/);
    }
  });

  it('has the English of the shared contract in the catalogue', () => {
    const said = new Map<string, string>();
    const record: ToolApprovalSay = (key, english) => {
      if (english !== '{{question}}') said.set(key, english);
      return english;
    };
    for (const name of NAMES) approvalWords(name, record);
    for (const reason of [
      'tool_set_to_ask',
      'untrusted_content_can_send',
      'always_asks',
      'cloud_computer_action',
    ] as const) {
      toolApprovalReasonText(reason, undefined, record);
    }
    for (const action of [
      'browse',
      'interact',
      'submit',
      'send',
      'purchase',
      'account_change',
      'credential',
      'payment_details',
      'captcha',
      'unreadable',
    ] as const) {
      cloudComputerApprovalNotice(
        { action, origin: 'a', text: 'b', formActionOrigin: 'c' },
        record,
      );
    }
    toolApprovalScopeConfirmation('session', 'x', {}, record);
    toolApprovalScopeConfirmation('always', 'x', {}, record);
    toolApprovalTaskScopeConfirmation('x', record);
    said.set('approval.allow', TOOL_APPROVAL_ACTION_LABELS.allow);
    said.set('approval.deny', TOOL_APPROVAL_ACTION_LABELS.deny);
    said.set('approval.more', APPROVAL_MORE_ANSWERS_LABEL);
    said.set('approval.forChatHint', TOOL_APPROVAL_SESSION_SCOPE_NOTE);
    said.set('approval.cannotUndo', TOOL_APPROVAL_DESTRUCTIVE_NOTICE);
    said.set('approval.leavesAgi', TOOL_APPROVAL_HIGH_RISK_NOTICE);
    said.set('approval.noDetails', TOOL_APPROVAL_NO_PARAMETERS);
    said.set('approval.expired', TOOL_APPROVAL_EXPIRED);
    for (const { policy, shortLabel, label, hint } of TOOL_APPROVAL_POLICY_OPTIONS) {
      said.set(`approvalMode.${policy}.short`, shortLabel);
      said.set(`approvalMode.${policy}.label`, label);
      said.set(`approvalMode.${policy}.hint`, hint);
    }
    for (const [key, english] of said) expect(textAt('en', key), key).toBe(english);
  });

  it('asks in the language of the person, and names tool and service where no sentence fits', () => {
    const ask = (name: string, language: string) => approvalWords(name, sayIn(language)).question;
    expect(ask('mcp__gmail__send_email', 'es')).toBe('¿Enviar este correo desde Gmail?');
    expect(ask('mcp__google-calendar__delete_event', 'de')).toMatch(
      /^Diesen Termin in .* löschen\?$/,
    );
    expect(ask('mcp__gmail__list_labels', 'es')).toBe('¿Usar «List Labels» en Gmail?');
    expect(ask('write_file', 'fr')).toBe('Écrire ce fichier ?');
    for (const language of Object.keys(resources).filter((code) => code !== 'en')) {
      for (const name of NAMES) expect(ask(name, language)).not.toMatch(/missing|\{\{|this /);
    }
  });
});

describe('the question on screen in Spanish', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'es',
      resources,
      defaultNS: 'common',
      interpolation: { escapeValue: false },
    });
  });
  afterAll(() => i18next.changeLanguage('en'));

  it('has no English word of ours left', async () => {
    render(
      <ToolApprovalCard
        toolCallId="call_1"
        {...approvalWords('mcp__gmail__send_email', (key, english, values) =>
          i18next.t(key, { ...values, ns: 'chat', defaultValue: english }),
        )}
        parameters={{ to: 'lena@example.com', subject: 'Precios' }}
        review={{ riskTier: 'high', destructive: true, scopes: ['once', 'session', 'always'] }}
        decided={false}
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByText('¿Enviar este correo desde Gmail?')).toBeVisible();
    expect(screen.getByText('para')).toBeVisible();
    expect(screen.getByText('asunto')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Denegar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Permitir' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Más respuestas' }));
    const menu = within(await screen.findByRole('menu'));
    expect(menu.getByRole('menuitem', { name: 'Permitir en este chat' })).toHaveTextContent(
      'Hasta que elimines este chat.',
    );
    expect(menu.getByRole('menuitem', { name: 'Permitir siempre' })).toBeVisible();
  });
});
