import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Alert } from '../Alert';

describe('Alert', () => {
  it('announces politely by default', () => {
    render(<Alert>Heads up</Alert>);
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBe('polite');
    expect(alert.getAttribute('aria-atomic')).toBe('true');
  });

  it('announces assertively for the destructive variant', () => {
    render(<Alert variant="destructive">Boom</Alert>);
    expect(screen.getByRole('alert').getAttribute('aria-live')).toBe('assertive');
  });

  it.each([
    ['success', 'text-success-text'],
    ['warning', 'text-warning-text'],
    ['destructive', 'text-danger'],
  ] as const)('says %s with the colour of its words, on a plain box', (variant, ink) => {
    render(<Alert variant={variant}>Done</Alert>);
    const classes = screen.getByRole('alert').className.split(' ');
    expect(classes).toContain(ink);
    expect(classes).toEqual(expect.arrayContaining(['border-border', 'bg-card']));
    expect(classes.filter((name) => name.startsWith('border-'))).toEqual(['border-border']);
  });

  it('lets callers override aria-live', () => {
    render(
      <Alert variant="destructive" aria-live="polite">
        Quiet
      </Alert>,
    );
    expect(screen.getByRole('alert').getAttribute('aria-live')).toBe('polite');
  });
});
