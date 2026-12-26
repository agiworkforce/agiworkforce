import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { SeatOrder } from './SeatOrder';

it('lets a person empty a seat count and type another, and applies the minimum on leaving it', async () => {
  const person = userEvent.setup();
  render(
    <SeatOrder
      caption="Seats"
      kinds={[
        { id: 'standard', name: 'Standard', price: 25, includes: 'Everything in Premium' },
        { id: 'premium', name: 'Premium', price: 125, includes: 'More usage' },
      ]}
      min={2}
      max={150}
      plansPath="/pricing"
      plansAnchor="team"
    >
      Choose Team
    </SeatOrder>,
  );
  const standard = screen.getByRole('spinbutton', { name: 'Standard seat' });

  await person.clear(standard);
  expect(standard).toHaveValue(null);
  await person.type(standard, '12');
  expect(standard).toHaveValue(12);
  expect(screen.getByText('12 seats a month')).toBeVisible();

  await person.clear(standard);
  await person.type(standard, '1');
  expect(standard).toHaveValue(1);
  await person.tab();
  expect(standard).toHaveValue(2);
});
