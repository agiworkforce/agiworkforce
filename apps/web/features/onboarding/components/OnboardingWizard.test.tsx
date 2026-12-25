import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OnboardingWizard } from './OnboardingWizard';
import { ONBOARDING_USE_CASES } from '../lib/use-cases';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  loadSeed: vi.fn(),
  complete: vi.fn(),
  skip: vi.fn(),
  identityUser: { firstName: 'Ada', fullName: 'Ada Lovelace' } as {
    firstName?: string;
    fullName?: string;
  } | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock('@/lib/identity/client', () => ({
  useCurrentUser: () => ({ isLoaded: true, isSignedIn: true, user: mocks.identityUser }),
}));

vi.mock('../lib/onboarding-preferences', () => ({
  loadOnboardingSeed: () => mocks.loadSeed(),
  completeOnboarding: (input: unknown) => mocks.complete(input),
  skipOnboarding: () => mocks.skip(),
}));

describe('OnboardingWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.identityUser = { firstName: 'Ada', fullName: 'Ada Lovelace' };
    mocks.loadSeed.mockResolvedValue({ preferredName: '', workDescription: '' });
    mocks.complete.mockResolvedValue(undefined);
    mocks.skip.mockResolvedValue(undefined);
  });

  it('seeds the name field from Clerk when nothing is stored yet', async () => {
    render(<OnboardingWizard />);

    expect(await screen.findByDisplayValue('Ada')).toBeInTheDocument();
  });

  it('prefers a previously stored name over the Clerk fallback', async () => {
    mocks.loadSeed.mockResolvedValue({ preferredName: 'Sid', workDescription: 'Design / UX' });

    render(<OnboardingWizard />);

    expect(await screen.findByDisplayValue('Sid')).toBeInTheDocument();
  });

  it('never overwrites a name the user typed while the stored seed was still loading', async () => {
    const user = userEvent.setup();
    let resolveSeed: (seed: { preferredName: string; workDescription: string }) => void = () => {};
    mocks.loadSeed.mockReturnValue(
      new Promise<{ preferredName: string; workDescription: string }>((resolve) => {
        resolveSeed = resolve;
      }),
    );

    render(<OnboardingWizard />);
    const nameInput = screen.getByLabelText('Preferred name');
    await user.type(nameInput, 'Grace');

    resolveSeed({ preferredName: 'Stored Name', workDescription: 'Design / UX' });

    await waitFor(() => expect(screen.getByLabelText('Preferred name')).toHaveFocus());
    expect(nameInput).toHaveValue('Grace');
  });

  it('still fills and focuses the name when the stored answers cannot be read, and keeps them', async () => {
    const user = userEvent.setup();
    mocks.loadSeed.mockRejectedValue(new Error('preferences are down'));

    render(<OnboardingWizard />);

    const nameInput = await screen.findByDisplayValue('Ada');
    await waitFor(() => expect(nameInput).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith({ preferredName: 'Ada' }));
  });

  it('advances to the use-case step and finishes with the chosen use case', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', { name: 'What do you want to do first?' }),
    ).toBeInTheDocument();

    const secondUseCase = ONBOARDING_USE_CASES[1]!;
    await user.click(screen.getByRole('radio', { name: new RegExp(secondUseCase.label) }));
    await user.click(screen.getByRole('button', { name: 'Finish' }));

    await waitFor(() =>
      expect(mocks.complete).toHaveBeenCalledWith({
        preferredName: 'Priya',
        workDescription: '',
      }),
    );
    expect(mocks.replace).toHaveBeenCalledWith('/chat');
  });

  it('completes with the chosen prompt prefilled when a starter prompt is picked', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    const firstUseCase = ONBOARDING_USE_CASES[0]!;
    await user.click(screen.getByRole('radio', { name: new RegExp(firstUseCase.label) }));

    const chosenPrompt = firstUseCase.starterPrompts[0]!;
    await user.click(screen.getByRole('button', { name: chosenPrompt }));

    await waitFor(() =>
      expect(mocks.complete).toHaveBeenCalledWith({
        preferredName: 'Priya',
        workDescription: '',
      }),
    );
    expect(mocks.replace).toHaveBeenCalledWith(
      `/chat?starterPrompt=${encodeURIComponent(chosenPrompt)}`,
    );
  });

  it('shows the default prompts before a use case has been chosen', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    expect(screen.getByText('Start with one of these')).toBeInTheDocument();
  });

  it('returns to the name step on Back without losing what was typed', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    await user.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByDisplayValue('Priya')).toBeInTheDocument();
  });

  it('skips immediately from the first step without requiring input', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    await screen.findByLabelText('Preferred name');
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    await waitFor(() => expect(mocks.skip).toHaveBeenCalledTimes(1));
    expect(mocks.replace).toHaveBeenCalledWith('/chat');
    expect(mocks.complete).not.toHaveBeenCalled();
  });

  it('says what the use-case answer is for before the user gives it', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    await screen.findByDisplayValue('Ada');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    expect(screen.getByText(/not saved to your account, and it does not label you/i)).toBeVisible();
  });

  it('links the use-case disclosure to the data-use page', async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    await screen.findByDisplayValue('Ada');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    const link = screen.getByRole('link', { name: 'Learn more' });
    expect(link).toHaveAttribute('href', '/data-use');
    expect(link).toHaveClass('underline');
    expect(link.closest('p')).toHaveTextContent(/not saved to your account/i);
  });

  it('offers the explanation collapsed, so nobody has to read it to get started', async () => {
    render(<OnboardingWizard />);

    const summary = await screen.findByText('How this works');
    expect(summary.tagName).toBe('SUMMARY');
    expect(summary.closest('details')?.open).toBe(false);
  });

  it('answers what happens to the chat, the models and the details it just took', async () => {
    render(<OnboardingWizard />);

    await screen.findByText('How this works');

    expect(screen.getByText(/any provider we support/i)).toBeInTheDocument();
    expect(screen.getByText(/temporary chat/i)).toBeInTheDocument();
    expect(screen.getByText(/Edit or clear both in Settings/i)).toBeInTheDocument();
  });

  it('surfaces a recoverable error instead of a dead end when saving fails', async () => {
    mocks.complete.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });
    await user.click(screen.getByRole('button', { name: 'Finish' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Finish' })).not.toBeDisabled();
  });

  it('admits one completion while a prompt choice is still saving', async () => {
    let resolveComplete: () => void = () => {};
    mocks.complete.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveComplete = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    const useCase = ONBOARDING_USE_CASES[0]!;
    await user.click(screen.getByRole('radio', { name: new RegExp(useCase.label) }));
    const firstPrompt = useCase.starterPrompts[0]!;
    const secondPrompt = useCase.starterPrompts[1]!;
    await user.click(screen.getByRole('button', { name: firstPrompt }));
    await user.click(screen.getByRole('button', { name: secondPrompt }));
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    expect(screen.getByRole('button', { name: secondPrompt })).toBeDisabled();
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(mocks.skip).not.toHaveBeenCalled();

    resolveComplete();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    expect(mocks.replace).toHaveBeenCalledWith(
      `/chat?starterPrompt=${encodeURIComponent(firstPrompt)}`,
    );
  });

  it('accepts a new completion after a rejected one', async () => {
    mocks.complete.mockRejectedValueOnce(new Error('network down'));
    const user = userEvent.setup();
    render(<OnboardingWizard />);

    const nameInput = await screen.findByLabelText('Preferred name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Priya');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'What do you want to do first?' });

    const useCase = ONBOARDING_USE_CASES[0]!;
    await user.click(screen.getByRole('radio', { name: new RegExp(useCase.label) }));
    const prompt = useCase.starterPrompts[0]!;
    await user.click(screen.getByRole('button', { name: prompt }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: prompt }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    expect(mocks.complete).toHaveBeenCalledTimes(2);
  });
});
