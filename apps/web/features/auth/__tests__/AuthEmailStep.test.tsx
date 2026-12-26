import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AuthEmailStep } from '../AuthEmailStep';

const EMAIL = 'person@example.com';
const AGREEMENT_SENTENCE = 'By continuing, you agree to our Terms and Privacy Policy.';

function stepProps(overrides: Partial<Parameters<typeof AuthEmailStep>[0]> = {}) {
  return {
    entry: 'log_in' as const,
    ready: true,
    phase: 'idle' as const,
    error: null,
    fieldError: null,
    onSubmit: vi.fn(),
    onBack: vi.fn(),
    ...overrides,
  };
}

function renderStep(overrides: Partial<Parameters<typeof AuthEmailStep>[0]> = {}) {
  const props = stepProps(overrides);
  render(<AuthEmailStep {...props} />);
  return props;
}

afterEach(() => vi.clearAllMocks());

describe('the address step', () => {
  it.each([
    ['log_in', 'Log In'],
    ['sign_up', 'Sign Up'],
  ] as const)('names what the person chose: %s', (entry, heading) => {
    renderStep({ entry });

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveFocus();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('states the agreement under Continue and ties it to that button', () => {
    renderStep();

    const submit = screen.getByRole('button', { name: 'Continue' });
    expect(submit).toHaveAccessibleDescription(AGREEMENT_SENTENCE);
    const links = within(screen.getByTestId('auth-signup-agreement')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/terms', '/privacy']);
  });

  it('submits the trimmed email from Continue and from Enter', async () => {
    const props = renderStep();

    await userEvent.type(screen.getByLabelText('Email address'), `  ${EMAIL}  `);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.type(screen.getByLabelText('Email address'), '{Enter}');

    expect(props.onSubmit).toHaveBeenNthCalledWith(1, EMAIL);
    expect(props.onSubmit).toHaveBeenNthCalledWith(2, EMAIL);
  });

  it('goes back to the other ways in', async () => {
    const props = renderStep();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it('shows a failure inline rather than as a banner', () => {
    renderStep({ error: 'Could not continue.' });

    expect(screen.getByRole('alert')).toHaveTextContent('Could not continue.');
  });

  it('ties an address problem to the address field, with no way to switch screens', () => {
    renderStep({ fieldError: 'Enter a valid email address.' });

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('link', { name: /instead/ })).toBeNull();
  });

  it('waits for the identity client before letting the form start', () => {
    renderStep({ ready: false });

    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it('holds every control while a request is in flight', () => {
    renderStep({ phase: 'checking_account' });

    expect(screen.getByLabelText('Email address')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
  });

  it('offers a retry for the attempt that failed, and not once the address has changed', async () => {
    const onRetry = vi.fn();
    const onSubmit = vi.fn();
    const { rerender } = render(<AuthEmailStep {...stepProps({ onSubmit })} />);
    await userEvent.type(screen.getByLabelText('Email address'), `${EMAIL}{Enter}`);
    rerender(<AuthEmailStep {...stepProps({ onSubmit, retryOffered: true, onRetry })} />);

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    await userEvent.type(screen.getByLabelText('Email address'), 'x');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('declares a form a script-less submit could never write into the address bar', () => {
    renderStep();

    expect(screen.getByLabelText('Email address').closest('form')).toHaveAttribute(
      'method',
      'post',
    );
  });
});
