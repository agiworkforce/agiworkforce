import assert from 'node:assert/strict';
import test from 'node:test';

import { isCandidateHost, referenceTurnCost, reviewRoute } from '../scripts/gateway-hosts.mjs';

const reference = {
  referenceInputTokens: 1_000_000,
  referenceOutputTokens: 1_000_000,
  cachedShareOfInput: 0.5,
};
const perMillion = (input, cached, output) => ({
  prompt: String(input / 1e6),
  input_cache_read: String(cached / 1e6),
  completion: String(output / 1e6),
});
const endpoint = (tag, pricing, extra = {}) => ({
  tag,
  pricing,
  quantization: 'fp8',
  supported_parameters: ['tools'],
  uptime_last_1d: 100,
  ...extra,
});
const provider = (extra = {}) => ({
  headquarters: 'US',
  isProvisional: false,
  dataPolicy: { hasRecordedPolicy: true, training: false, retainsPrompts: false },
  ...extra,
});
const route = (endpoints) => ({
  upstreamPin: { endpoints },
  pricing: { inputPerMillion: 2, outputPerMillion: 4 },
});
const context = (...tags) => ({ excludedCountries: ['CN'], zeroRetentionTags: new Set(tags) });

test('the reference turn prices cached input apart, or as input when no cache price is listed', () => {
  assert.equal(referenceTurnCost(perMillion(2, 1, 4), reference), 5.5);
  assert.equal(referenceTurnCost({ prompt: '0.000002', completion: '0.000004' }, reference), 6);
});

test('a host is proposed only when operator, data policy, retention, tools and uptime all pass', () => {
  const host = endpoint('host/fp8', perMillion(1, 1, 1));
  const listed = context('host/fp8', 'host/flex');
  assert.equal(isCandidateHost(host, provider(), listed), true);
  for (const refused of [
    [host, undefined, listed],
    [host, provider({ headquarters: 'CN' }), listed],
    [host, provider({ headquarters: null }), listed],
    [host, provider({ isProvisional: true }), listed],
    [host, provider({ dataPolicy: { ...provider().dataPolicy, training: true } }), listed],
    [host, provider({ dataPolicy: { ...provider().dataPolicy, retainsPrompts: true } }), listed],
    [host, provider(), context()],
    [{ ...host, supported_parameters: [] }, provider(), listed],
    [{ ...host, uptime_last_1d: 90 }, provider(), listed],
    [endpoint('host/flex', perMillion(1, 1, 1)), provider(), listed],
  ]) {
    assert.equal(isCandidateHost(...refused), false);
  }
});

test('a route is told when its order, a listing or its ceiling is out of date', () => {
  const review = reviewRoute({
    route: route(['first', 'second', 'gone']),
    endpoints: [endpoint('first', perMillion(3, 3, 4)), endpoint('second', perMillion(1, 1, 1))],
    providers: new Map(),
    reference,
    context: context(),
  });
  assert.deepEqual(review.problems, [
    "first charges more than the route's price ceiling",
    'gone is no longer listed',
    'second is now cheaper than first',
  ]);
});

test('cheaper hosts are listed by saving and never applied', () => {
  const review = reviewRoute({
    route: route(['ours']),
    endpoints: [
      endpoint('ours', perMillion(1, 1, 1)),
      endpoint('less/fp8', perMillion(0.75, 0.75, 0.75)),
      endpoint('least/fp8', perMillion(0.5, 0.5, 0.5)),
      endpoint('dearer/fp8', perMillion(2, 2, 2)),
    ],
    providers: new Map(['less', 'least', 'dearer'].map((slug) => [slug, provider()])),
    reference,
    context: context('less/fp8', 'least/fp8', 'dearer/fp8'),
  });
  assert.deepEqual(review.problems, []);
  assert.deepEqual(
    review.cheaper.map(({ tag, saving }) => [tag, saving]),
    [
      ['least/fp8', 0.5],
      ['less/fp8', 0.25],
    ],
  );
});
