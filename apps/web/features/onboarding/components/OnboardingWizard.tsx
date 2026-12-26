'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCurrentUser } from '@/lib/identity/client';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { toUserMessage } from '@/lib/user-error-message';
import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { WORK_DESCRIPTIONS } from '@/features/settings/constants/work-descriptions';
import { ONBOARDING_USE_CASES } from '../lib/use-cases';
import {
  completeOnboarding,
  loadOnboardingSeed,
  skipOnboarding,
  type OnboardingSeed,
} from '../lib/onboarding-preferences';
import { StarterPrompts } from './StarterPrompts';

const TOTAL_STEPS = 2;
const CHAT_PATH = '/chat';
const USE_CASE_DISCLOSURE =
  'This picks the suggestions below and nothing else. It is not saved to your account, and it does not label you or change which models you can use.';
const DATA_USE_LINK_LABEL = 'Learn more';
const EXPLANATION_SUMMARY = 'How this works';
const EXPLANATION_POINTS: readonly string[] = [
  'Every chat starts with a model you pick, from any provider we support. Change it per message in the composer.',
  'Chats are saved to your history so you can come back to them. Turn on temporary chat for one that stays out of your history.',
  'Your name and the work you described shape how replies are written. Edit or clear both in Settings whenever you like.',
];

type Step = 1 | 2;

const NOTHING_STORED: OnboardingSeed = { preferredName: '', workDescription: '' };

export function OnboardingWizard() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [step, setStep] = useState<Step>(1);
  const [preferredName, setPreferredName] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [primaryUseCase, setPrimaryUseCase] = useState('');
  const [seed, setSeed] = useState<'loading' | 'read' | 'unread'>('loading');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const editedFields = useRef({ preferredName: false, workDescription: false });
  const completionAdmitted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const fallbackName = user?.firstName || user?.fullName?.split(' ')[0] || '';
    const fill = (stored: OnboardingSeed, outcome: 'read' | 'unread') => {
      if (cancelled) return;
      if (!editedFields.current.preferredName) {
        setPreferredName(stored.preferredName || fallbackName);
      }
      if (!editedFields.current.workDescription) setWorkDescription(stored.workDescription);
      setSeed(outcome);
    };
    loadOnboardingSeed().then(
      (stored) => fill(stored, 'read'),
      () => fill(NOTHING_STORED, 'unread'),
    );
    return () => {
      cancelled = true;
    };
  }, [user?.firstName, user?.fullName]);

  useEffect(() => {
    if (seed !== 'loading' && step === 1) nameInputRef.current?.focus();
  }, [seed, step]);

  const finish = useCallback(
    async (prompt?: string) => {
      if (completionAdmitted.current) return;
      completionAdmitted.current = true;
      setSubmitting(true);
      setError(null);
      try {
        // An answer that could not be read is left out, so saving does not clear it.
        const keepsStoredWork = seed === 'unread' && !editedFields.current.workDescription;
        await completeOnboarding(
          keepsStoredWork ? { preferredName } : { preferredName, workDescription },
        );
        router.replace(
          prompt ? `${CHAT_PATH}?starterPrompt=${encodeURIComponent(prompt)}` : CHAT_PATH,
        );
      } catch (caught) {
        setError(toUserMessage(caught, 'Failed to save your preferences'));
        completionAdmitted.current = false;
        setSubmitting(false);
      }
    },
    [preferredName, router, seed, workDescription],
  );

  const skip = useCallback(async () => {
    if (completionAdmitted.current) return;
    completionAdmitted.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await skipOnboarding();
      router.replace(CHAT_PATH);
    } catch (caught) {
      setError(toUserMessage(caught, 'Failed to skip setup'));
      completionAdmitted.current = false;
      setSubmitting(false);
    }
  }, [router]);

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center gap-4 p-6"
    >
      <Card className="w-full">
        <CardHeader>
          <p className="text-xs font-medium text-muted-foreground">
            Step {step} of {TOTAL_STEPS}
          </p>
          {step === 1 ? (
            <>
              <CardTitle as="h1" className="text-h2">
                What should we call you?
              </CardTitle>
              <CardDescription>
                This personalizes your chats. Change it anytime in settings.
              </CardDescription>
            </>
          ) : (
            <>
              <CardTitle as="h1" className="text-h2">
                What do you want to do first?
              </CardTitle>
              <CardDescription>We will suggest a few prompts to get you started.</CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent>
          {error && (
            <p role="alert" className="mb-3 text-sm text-danger">
              {error}
            </p>
          )}

          {step === 1 ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                setStep(2);
              }}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onboarding-name">Preferred name</Label>
                <Input
                  id="onboarding-name"
                  ref={nameInputRef}
                  value={preferredName}
                  onChange={(event) => {
                    editedFields.current.preferredName = true;
                    setPreferredName(event.target.value);
                  }}
                  placeholder="Your name"
                  maxLength={60}
                  autoComplete="given-name"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="onboarding-role">What best describes your work?</Label>
                <Select
                  value={workDescription}
                  onValueChange={(value) => {
                    editedFields.current.workDescription = true;
                    setWorkDescription(value);
                  }}
                >
                  <SelectTrigger id="onboarding-role">
                    <SelectValue placeholder="Select one" />
                  </SelectTrigger>
                  <SelectContent>
                    {WORK_DESCRIPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void skip()}
                  disabled={submitting}
                >
                  Skip for now
                </Button>
                <Button type="submit" disabled={submitting || !preferredName.trim()}>
                  Continue
                </Button>
              </div>
            </form>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void finish();
              }}
            >
              <fieldset className="flex flex-col gap-2">
                <legend className="sr-only">What do you want to do first?</legend>
                <RadioGroup value={primaryUseCase} onValueChange={setPrimaryUseCase}>
                  {ONBOARDING_USE_CASES.map((useCase) => (
                    <Label
                      key={useCase.value}
                      htmlFor={`onboarding-use-case-${useCase.value}`}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm font-normal transition-colors',
                        primaryUseCase === useCase.value
                          ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                          : 'border-input hover:bg-accent',
                      )}
                    >
                      <RadioGroupItem
                        id={`onboarding-use-case-${useCase.value}`}
                        value={useCase.value}
                        className="mt-0.5"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="font-medium text-foreground">{useCase.label}</span>
                        <span className="text-xs text-muted-foreground">{useCase.description}</span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              </fieldset>
              <p className="text-sm text-muted-foreground">
                {USE_CASE_DISCLOSURE}{' '}
                <Link
                  href={CANONICAL_POLICY_ROUTES.dataUse}
                  className="rounded-sm text-[var(--chat-accent-primary-text)] underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {DATA_USE_LINK_LABEL}
                </Link>
              </p>
              <StarterPrompts
                useCase={primaryUseCase || null}
                disabled={submitting}
                onSelect={(prompt) => void finish(prompt)}
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setStep(1)}
                  disabled={submitting}
                >
                  Back
                </Button>
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void skip()}
                    disabled={submitting}
                  >
                    Skip for now
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? 'Finishing…' : 'Finish'}
                  </Button>
                </div>
              </div>
            </form>
          )}

          <details className="mt-5 border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {EXPLANATION_SUMMARY}
            </summary>
            <ul className="mt-3 flex list-disc flex-col gap-2 ps-5 text-sm text-muted-foreground">
              {EXPLANATION_POINTS.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>
    </main>
  );
}
