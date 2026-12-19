// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { autofillGreenhouse } from '../src/features/content/autofill/filler';

describe('job autofill never chooses an option it was not given', () => {
  it('leaves a select alone when the saved value is empty after cleaning', async () => {
    document.body.innerHTML = `<form><select id="first_name"><option value="a">Alpha</option><option value="b" selected>Beta</option></select></form>`;
    const result = await autofillGreenhouse({ firstName: '<b></b>' } as never, 0);
    const select = document.getElementById('first_name') as HTMLSelectElement;
    expect(select.value).toBe('b');
    expect(result.filled.find((field) => field.key === 'firstName')?.success).toBe(false);
  });
});
