import type { CodeApprovalPrompt } from '@agiworkforce/cloud-contracts';
import type { LocalApproval, LocalQuestion } from '@/features/code/local-code';

const TURN_ID = 'example-turn';

export const EXAMPLE_QUESTIONS = {
  turnId: TURN_ID,
  requestId: 'example-question',
  question: 'What should happen after the fifth failed try?',
  questions: [
    {
      id: 'q1',
      header: 'Failed deliveries',
      question: 'What should happen after the fifth failed try?',
      multiSelect: false,
      options: [
        {
          label: 'Keep it and mark it as failed',
          description: 'You can send it again from the delivery log.',
        },
        {
          label: 'Move it to a separate list',
          description: 'Someone has to look at the list and clear it.',
        },
        { label: 'Delete it', description: 'The delivery and its data cannot be recovered.' },
      ],
    },
    {
      id: 'q2',
      header: 'Wait',
      question: 'How long should the first wait be?',
      multiSelect: false,
      options: [
        { label: '2 seconds', preview: 'const FIRST_WAIT_MS = 2_000;' },
        { label: '30 seconds', preview: 'const FIRST_WAIT_MS = 30_000;' },
      ],
    },
    {
      id: 'q3',
      header: 'Tests',
      question: 'Which cases should the tests cover?',
      multiSelect: true,
      options: [
        {
          label: 'One failure, then success',
          description: 'The delivery goes through on the second try.',
        },
        {
          label: 'Five failures in a row',
          description: 'The delivery is marked as failed and not sent again.',
        },
        { label: 'The wait between tries', description: 'Checks 2, 4, 8 and 16 seconds.' },
        { label: 'Two deliveries at once', description: 'They do not hold each other up.' },
      ],
    },
  ],
} satisfies LocalQuestion;

export const EXAMPLE_TEXT_QUESTION: LocalQuestion = {
  turnId: TURN_ID,
  requestId: 'example-text',
  question: 'What should the retry log be called?',
};

export const EXAMPLE_APPROVAL: LocalApproval = {
  turnId: TURN_ID,
  requestId: 'example-approval',
  kind: 'Exec',
  summary: 'Allow this command?',
  detail: '',
  command: 'git push --set-upstream origin fix/webhook-retries',
  riskLevel: 'medium',
  reversible: null,
  proposedCommandPrefix: ['git', 'push', '--set-upstream', 'origin', 'fix/webhook-retries'],
  askReason: 'permission_mode',
  agentMode: 'ask',
  sessionAllowSaved: true,
};

export const EXAMPLE_RISKY_APPROVAL: LocalApproval = {
  turnId: TURN_ID,
  requestId: 'example-risk',
  kind: 'Exec',
  summary: 'This command could be destructive. Allow it?',
  detail: 'Force-delete ../orders-old recursively\nReaches outside the workspace: ../orders-old',
  command: 'rm -rf ../orders-old',
  riskLevel: 'high',
  reversible: false,
  askReason: 'outside_folder',
  agentMode: 'auto',
  sessionAllowSaved: false,
};

export const EXAMPLE_CLOUD_APPROVAL: CodeApprovalPrompt = {
  turnId: TURN_ID,
  stepIndex: 1,
  command: 'pnpm install --frozen-lockfile',
  reason: 'This command installs packages from the internet.',
  goal: 'Retry failed webhooks',
};
