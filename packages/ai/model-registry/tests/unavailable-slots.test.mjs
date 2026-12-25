import assert from 'node:assert/strict';
import test from 'node:test';

import { withdrawUnavailableSlots } from '../scripts/compile.mjs';

const policy = (slot) => ({
  slots: { served: { modelKey: 'm' }, empty: slot },
  tierAllowedSlots: { free: ['served', 'empty'], max: ['empty'] },
});

test('an unavailable slot leaves the served slots and every plan list, and keeps its reason', () => {
  const resolved = withdrawUnavailableSlots(policy({ unavailable: 'its model shut down' }));
  assert.deepEqual(resolved.slots, { served: { modelKey: 'm' } });
  assert.deepEqual(resolved.unavailableSlots, { empty: { reason: 'its model shut down' } });
  assert.deepEqual(resolved.tierAllowedSlots, { free: ['served'], max: [] });
});

test('an unavailable slot must say why and may not also name a model', () => {
  assert.throws(() => withdrawUnavailableSlots(policy({ unavailable: ' ' })), /must say why/u);
  assert.throws(
    () => withdrawUnavailableSlots(policy({ unavailable: 'gone', modelKey: 'm' })),
    /may declare nothing else/u,
  );
});
