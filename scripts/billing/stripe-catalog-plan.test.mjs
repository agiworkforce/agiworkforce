import assert from 'node:assert/strict';
import test from 'node:test';

import { METADATA, planCatalogSync, priceMismatches } from './stripe-catalog-plan.mjs';

const CATALOG = [
  ['agi_premium_monthly', 'premium', 'monthly', 2000],
  ['agi_max_monthly', 'max', 'monthly', 10000],
  ['agi_ultra_monthly', 'ultra', 'monthly', 20000],
  ['agi_team_monthly', 'team', 'monthly', 2500],
  ['agi_team_yearly', 'team', 'yearly', 24000],
  ['agi_team_premium_monthly', 'team_premium', 'monthly', 12500],
  ['agi_team_premium_yearly', 'team_premium', 'yearly', 120000],
].map(([key, plan, interval, unitAmountMinor]) => ({
  key,
  plan,
  interval,
  currency: 'usd',
  unitAmountMinor,
  taxBehavior: 'exclusive',
  catalogVersion: 6,
}));

const LABELS = {
  premium: 'Premium',
  max: 'Max',
  ultra: 'Ultra',
  team: 'Team',
  team_premium: 'Team Premium',
};

function product(id, name, active = true) {
  return { id, name, active, metadata: {} };
}

function price(id, productId, fields) {
  return {
    id,
    product: productId,
    active: true,
    type: 'recurring',
    currency: 'usd',
    tax_behavior: 'unspecified',
    lookup_key: null,
    metadata: {},
    recurring: { interval: 'month', interval_count: 1 },
    livemode: false,
    created: 1,
    ...fields,
  };
}

// The shape of the account on 2026-11-28, with synthetic ids: USD prices with
// legacy keys and unspecified tax, a $7 Basic, tax-inclusive INR prices (one
// without a key), an archived legacy product, an unmapped rehearsal product
// and live subscriptions on two of the prices.
function accountAsFound() {
  return {
    products: [
      product('prod_basic', 'Basic'),
      product('prod_pro', 'Pro'),
      product('prod_max', 'Max'),
      product('prod_ultra', 'Max 20x'),
      product('prod_team', 'Team'),
      product('prod_teamprem', 'Team Premium'),
      product('prod_rehearsal', 'Unmapped rehearsal product'),
      product('prod_hobby', 'Hobby', false),
    ],
    prices: [
      price('price_basic7', 'prod_basic', { unit_amount: 700, lookup_key: 'basic_monthly_usd' }),
      price('price_basicinr', 'prod_basic', {
        unit_amount: 39900,
        currency: 'inr',
        tax_behavior: 'inclusive',
      }),
      price('price_pro20', 'prod_pro', { unit_amount: 2000, lookup_key: 'pro_monthly' }),
      price('price_proinr', 'prod_pro', {
        unit_amount: 199900,
        currency: 'inr',
        tax_behavior: 'inclusive',
        lookup_key: 'pro_monthly_inr',
      }),
      price('price_proyear', 'prod_pro', {
        unit_amount: 20000,
        active: false,
        lookup_key: 'pro_annual',
        recurring: { interval: 'year', interval_count: 1 },
      }),
      price('price_max100', 'prod_max', { unit_amount: 10000, lookup_key: 'max_monthly' }),
      price('price_ultra200', 'prod_ultra', { unit_amount: 20000, lookup_key: 'max_15x_monthly' }),
      price('price_team25', 'prod_team', { unit_amount: 2500, lookup_key: 'team_monthly' }),
      price('price_team240', 'prod_team', {
        unit_amount: 24000,
        lookup_key: 'team_annual',
        recurring: { interval: 'year', interval_count: 1 },
      }),
      price('price_tp125', 'prod_teamprem', {
        unit_amount: 12500,
        lookup_key: 'team_premium_monthly',
      }),
      price('price_tp1200', 'prod_teamprem', {
        unit_amount: 120000,
        lookup_key: 'team_premium_annual',
        recurring: { interval: 'year', interval_count: 1 },
      }),
      price('price_rehearsal', 'prod_rehearsal', { unit_amount: 5000 }),
      price('price_hobby10', 'prod_hobby', { unit_amount: 1000, active: false }),
    ],
    subscriptions: [
      { status: 'active', items: { data: [{ price: { id: 'price_pro20' } }] } },
      { status: 'active', items: { data: [{ price: { id: 'price_basicinr' } }] } },
      { status: 'canceled', items: { data: [{ price: { id: 'price_basic7' } }] } },
    ],
  };
}

function plan(inventory, options) {
  return planCatalogSync({
    mode: 'test',
    catalog: CATALOG,
    planLabels: LABELS,
    removedPlans: ['basic'],
    inventory,
    options,
  });
}

// An account whose Max product is stamped with its plan and holds no price for it yet.
function accountWithoutMaxPrice() {
  const inventory = accountAsFound();
  inventory.products.find((entry) => entry.id === 'prod_max').metadata = { [METADATA.plan]: 'max' };
  inventory.prices = inventory.prices.filter((entry) => entry.id !== 'price_max100');
  return inventory;
}

// Apply a plan to an inventory the way Stripe would, so a second run can be checked.
function applied(inventory, result) {
  const next = structuredClone(inventory);
  let created = 0;
  for (const action of result.actions) {
    if (action.type === 'create_price') {
      if (action.params.transfer_lookup_key) {
        for (const entry of next.prices) {
          if (entry.lookup_key === action.params.lookup_key) entry.lookup_key = null;
        }
      }
      const { transfer_lookup_key: _transfer, ...fields } = action.params;
      next.prices.push(
        price(`price_new${(created += 1)}`, action.productId, {
          ...fields,
          metadata: { ...fields.metadata },
        }),
      );
    } else if (action.type === 'update_price' || action.type === 'archive_price') {
      const entry = next.prices.find((candidate) => candidate.id === action.priceId);
      const { metadata, transfer_lookup_key: transfer, ...fields } = action.params;
      if (transfer) {
        for (const other of next.prices) {
          if (other.lookup_key === fields.lookup_key) other.lookup_key = null;
        }
      }
      Object.assign(entry, fields);
      entry.metadata = { ...entry.metadata, ...metadata };
    } else if (action.type === 'update_product') {
      const entry = next.products.find((candidate) => candidate.id === action.productId);
      const { metadata, ...fields } = action.params;
      Object.assign(entry, fields);
      entry.metadata = { ...entry.metadata, ...metadata };
    }
  }
  return next;
}

test('creates nothing for the removed Basic plan and reuses every price whose amount already matches', () => {
  const result = plan(accountAsFound());
  assert.deepEqual(result.problems, []);
  const creates = result.actions.filter((action) => action.type === 'create_price');
  assert.deepEqual(creates, []);

  const reuse = Object.fromEntries(
    result.actions
      .filter((action) => action.type === 'update_price' && action.key)
      .map((action) => [action.key, action]),
  );
  assert.equal(reuse.agi_premium_monthly.priceId, 'price_pro20');
  assert.equal(reuse.agi_ultra_monthly.priceId, 'price_ultra200');
  assert.equal(reuse.agi_team_premium_yearly.priceId, 'price_tp1200');
  for (const action of Object.values(reuse)) {
    assert.equal(action.params.tax_behavior, 'exclusive');
    assert.equal(action.params.lookup_key, action.key);
  }
});

test('stamps every retired price on a catalog product so it still resolves, and nothing else', () => {
  const result = plan(accountAsFound());
  const stamped = Object.fromEntries(
    result.actions
      .filter((action) => action.type === 'update_price' && !action.key)
      .map((action) => [action.priceId, action.params.metadata]),
  );
  assert.deepEqual(stamped.price_basic7, { agi_plan: 'basic', agi_interval: 'monthly' });
  assert.deepEqual(stamped.price_basicinr, { agi_plan: 'basic', agi_interval: 'monthly' });
  assert.deepEqual(stamped.price_proinr, { agi_plan: 'premium', agi_interval: 'monthly' });
  assert.deepEqual(stamped.price_proyear, { agi_plan: 'premium', agi_interval: 'yearly' });
  assert.equal(stamped.price_rehearsal, undefined);
  assert.equal(stamped.price_hobby10, undefined);
});

test('archives nothing unless asked, and never a price a live subscription uses', () => {
  assert.equal(
    plan(accountAsFound()).actions.filter((action) => action.type === 'archive_price').length,
    0,
  );
  const archived = plan(accountAsFound(), { archiveRetired: true })
    .actions.filter((action) => action.type === 'archive_price')
    .map((action) => action.priceId)
    .sort();
  assert.deepEqual(archived, ['price_basic7', 'price_proinr']);
});

test('hands a retired default price over to the catalog price before archiving it', () => {
  const inventory = accountAsFound();
  inventory.products.find((entry) => entry.id === 'prod_max').default_price = 'price_maxold';
  inventory.prices.push(price('price_maxold', 'prod_max', { unit_amount: 9900 }));

  const actions = plan(inventory, { archiveRetired: true }).actions;
  const handover = actions.findIndex(
    (action) => action.type === 'update_product' && action.params.default_price,
  );
  const archive = actions.findIndex(
    (action) => action.type === 'archive_price' && action.priceId === 'price_maxold',
  );
  assert.deepEqual(actions[handover], {
    type: 'update_product',
    productId: 'prod_max',
    params: { default_price: 'price_max100' },
    reason: 'make price_max100 the default so price_maxold can be archived',
  });
  assert.ok(handover >= 0 && handover < archive);
});

test('creates the price of a plan the account does not sell yet, from the catalog terms', () => {
  const inventory = accountWithoutMaxPrice();
  const creates = plan(inventory).actions.filter((action) => action.type === 'create_price');
  assert.equal(creates.length, 1);
  assert.equal(creates[0].key, 'agi_max_monthly');
  assert.equal(creates[0].productId, 'prod_max');
  assert.deepEqual(creates[0].params.recurring, { interval: 'month', interval_count: 1 });
  assert.equal(creates[0].params.unit_amount, 10_000);
  assert.equal(creates[0].params.tax_behavior, 'exclusive');
  assert.equal(creates[0].params.metadata[METADATA.plan], 'max');
  assert.equal(creates[0].params.currency_options, undefined);
});

test('archives the removed plan’s own catalog price, unless someone still pays it', () => {
  const withKeyedPrice = (subscriptions) => {
    const inventory = accountAsFound();
    inventory.prices.push(
      price('price_agibasic8', 'prod_basic', {
        unit_amount: 800,
        lookup_key: 'agi_basic_monthly',
        tax_behavior: 'exclusive',
        metadata: { agi_plan: 'basic', agi_interval: 'monthly' },
      }),
    );
    inventory.subscriptions.push(...subscriptions);
    return plan(inventory, { archiveRetired: true });
  };
  const archives = (result) =>
    result.actions.some(
      (action) => action.type === 'archive_price' && action.priceId === 'price_agibasic8',
    );
  assert.equal(archives(withKeyedPrice([])), true);
  const paid = withKeyedPrice([
    { status: 'active', items: { data: [{ price: { id: 'price_agibasic8' } }] } },
  ]);
  assert.equal(archives(paid), false);
  assert.ok(paid.notes.some((note) => note.includes('price_agibasic8') && note.includes('live')));
});

test('keeps a retired default price active while its catalog price is still to be created', () => {
  const inventory = accountWithoutMaxPrice();
  inventory.prices.push(price('price_maxold', 'prod_max', { unit_amount: 9900 }));
  inventory.products.find((entry) => entry.id === 'prod_max').default_price = 'price_maxold';
  inventory.products.find((entry) => entry.id === 'prod_basic').default_price = 'price_basic7';

  const result = plan(inventory, { archiveRetired: true });
  for (const priceId of ['price_maxold', 'price_basic7']) {
    assert.ok(
      !result.actions.some(
        (action) => action.type === 'archive_price' && action.priceId === priceId,
      ),
    );
    assert.ok(result.notes.some((note) => note.includes(`${priceId} is the default price`)));
  }
  assert.ok(result.notes.some((note) => note.includes('archive that product in Stripe')));
});

test('plans nothing on a second run', () => {
  const first = accountAsFound();
  const second = applied(first, plan(first));
  const rerun = plan(second);
  assert.deepEqual(rerun.problems, []);
  assert.deepEqual(rerun.actions, []);
});

test('renames products to the catalog labels by default, and keeps names only when asked', () => {
  const renamed = plan(accountAsFound()).actions.filter(
    (action) => action.type === 'update_product' && action.params.name,
  );
  assert.deepEqual(renamed.map((action) => [action.productId, action.params.name]).sort(), [
    ['prod_pro', 'Premium'],
    ['prod_ultra', 'Ultra'],
  ]);
  const kept = plan(accountAsFound(), { keepProductNames: true });
  assert.ok(!kept.actions.some((action) => action.params.name));
  assert.ok(kept.notes.some((note) => note.includes('"Max 20x"')));
});

test('moves a key off a price that cannot be sold rather than editing its amount', () => {
  const inventory = accountAsFound();
  inventory.prices.push(
    price('price_agimax90', 'prod_max', {
      unit_amount: 9000,
      lookup_key: 'agi_max_monthly',
      tax_behavior: 'exclusive',
      metadata: { agi_plan: 'max', agi_interval: 'monthly' },
    }),
  );
  inventory.prices = inventory.prices.filter((entry) => entry.id !== 'price_max100');
  const create = plan(inventory).actions.find((action) => action.type === 'create_price');
  assert.equal(create.key, 'agi_max_monthly');
  assert.equal(create.params.transfer_lookup_key, true);
});

test('refuses a product its prices name for two plans, and a price from the other mode', () => {
  const inventory = accountAsFound();
  inventory.prices.push(
    price('price_confused', 'prod_max', { unit_amount: 1, lookup_key: 'pro_annual' }),
  );
  inventory.prices[0].livemode = true;
  const result = plan(inventory);
  assert.ok(result.problems.some((problem) => problem.includes('prod_max')));
  assert.ok(result.problems.some((problem) => problem.includes('live mode')));
});

test('treats a tax-inclusive or hand-converted price as unusable for the catalog', () => {
  const terms = CATALOG.find((entry) => entry.key === 'agi_premium_monthly');
  const base = price('price_x', 'prod_pro', { unit_amount: 2000 });
  assert.deepEqual(priceMismatches(base, terms), []);
  assert.deepEqual(priceMismatches({ ...base, tax_behavior: 'inclusive' }, terms), [
    'tax inclusive',
  ]);
  assert.deepEqual(priceMismatches({ ...base, currency_options: { usd: {}, eur: {} } }, terms), [
    'hand-set currencies',
  ]);
});
