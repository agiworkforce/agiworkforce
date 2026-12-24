'use client';

import { useState } from 'react';
import { CodeLook } from '@/features/code/CodeLook';
import { CloudApprovalCard } from '@/features/code/components/CloudApprovalCard';
import { LocalApprovalCard } from '@/features/code/components/LocalApprovalCard';
import { LocalQuestionCard } from '@/features/code/components/LocalQuestionCard';
import {
  EXAMPLE_APPROVAL,
  EXAMPLE_CLOUD_APPROVAL,
  EXAMPLE_QUESTIONS,
  EXAMPLE_RISKY_APPROVAL,
  EXAMPLE_TEXT_QUESTION,
} from './example-prompts';

export type PromptView = 'question' | 'many' | 'text' | 'approval' | 'risk' | 'cloud';

const MANY_FIRST = {
  ...EXAMPLE_QUESTIONS,
  requestId: 'example-many',
  questions: [...EXAMPLE_QUESTIONS.questions].reverse(),
};

export function PromptsHarness({ view }: { view: PromptView }) {
  const [sent, setSent] = useState('');
  const record = async (_asked: unknown, answer: unknown) => setSent(JSON.stringify(answer));

  return (
    <CodeLook>
      <main className="min-h-dvh bg-background px-3 py-8" data-testid="agi-code-prompts">
        <div className="mx-auto max-w-[768px]">
          {(view === 'question' || view === 'many' || view === 'text') && (
            <LocalQuestionCard
              question={
                view === 'text'
                  ? EXAMPLE_TEXT_QUESTION
                  : view === 'many'
                    ? MANY_FIRST
                    : EXAMPLE_QUESTIONS
              }
              waiting={0}
              onAnswer={record}
              onStop={() => setSent('stop')}
            />
          )}
          {(view === 'approval' || view === 'risk') && (
            <LocalApprovalCard
              approval={view === 'risk' ? EXAMPLE_RISKY_APPROVAL : EXAMPLE_APPROVAL}
              folder="/work/orders-api"
              waiting={1}
              allDecisions
              onDecide={record}
            />
          )}
          {view === 'cloud' && (
            <CloudApprovalCard
              approval={EXAMPLE_CLOUD_APPROVAL}
              waiting={0}
              busy={false}
              onDecide={(asked, decision) => void record(asked, decision)}
            />
          )}
          <output className="mt-4 block text-sm text-muted-foreground" data-testid="sent">
            {sent}
          </output>
        </div>
      </main>
    </CodeLook>
  );
}
