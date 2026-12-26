import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** The first screen asks for no address; the field comes after choosing to log in or sign up. */
export async function openAddressStep(choice: 'Log In' | 'Sign Up' = 'Log In'): Promise<void> {
  if (screen.queryByLabelText('Email address')) return;
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${choice}`, 'u') }));
}
