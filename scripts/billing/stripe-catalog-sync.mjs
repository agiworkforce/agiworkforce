#!/usr/bin/env node
// Make a Stripe account's products and prices match the repository's global
// USD catalog. Run it with tsx so the catalog is read from the contracts
// package rather than restated:
//
//   STRIPE_SECRET_KEY=sk_test_... pnpm exec tsx scripts/billing/stripe-catalog-sync.mjs --dry-run
//   STRIPE_SECRET_KEY=sk_test_... pnpm exec tsx scripts/billing/stripe-catalog-sync.mjs
//   STRIPE_SECRET_KEY=sk_live_... pnpm exec tsx scripts/billing/stripe-catalog-sync.mjs --live --dry-run
//
// Flags:
//   --dry-run          print the plan and change nothing
//   --live             required for a live-mode key, refused with a test key
//   --archive-retired  also archive retired AGI prices no live subscription uses
//   --keep-product-names  do not rename products; by default each product's name is
//                      set to its plan's catalog label, because checkout, invoices and
//                      the customer portal show the Stripe product name
//   --rename-products  accepted for old runbooks; renaming is now the default
//
// It reuses existing products and any existing price whose amount, currency,
// cadence and tax behaviour already match, creates a price only where none
// does, and never archives a product or a price a live subscription or the
// catalog needs. A second run with nothing changed plans nothing. It prints
// no secret: only the mode, ids, amounts and what it will change.

import process from 'node:process';
import { createHash } from 'node:crypto';

import { planCatalogSync } from './stripe-catalog-plan.mjs';
import { listCatalogPriceTerms } from '../../packages/contracts/types/src/billing-price-points.ts';
import { BILLING_PLAN_PRICING } from '../../packages/contracts/types/src/billing-catalog.ts';
import { REMOVED_PLAN_KEYS } from '../../packages/contracts/types/src/renamed-plan-keys.ts';
import { STRIPE_API_VERSION } from '../../apps/web/lib/stripe-config.ts';

const API = 'https://api.stripe.com/v1';

function parseArgs(argv) {
  const flags = new Set(argv.slice(2));
  const known = new Set([
    '--dry-run',
    '--live',
    '--archive-retired',
    '--rename-products',
    '--keep-product-names',
  ]);
  const unknown = [...flags].filter((flag) => !known.has(flag));
  if (unknown.length > 0) throw new Error(`Unknown flag: ${unknown.join(', ')}`);
  if (flags.has('--rename-products') && flags.has('--keep-product-names')) {
    throw new Error('--rename-products and --keep-product-names contradict each other; pass one');
  }
  return {
    dryRun: flags.has('--dry-run'),
    live: flags.has('--live'),
    archiveRetired: flags.has('--archive-retired'),
    keepProductNames: flags.has('--keep-product-names'),
  };
}

function keyMode(secret) {
  if (/^(sk|rk)_live_/.test(secret)) return 'live';
  if (/^(sk|rk)_test_/.test(secret)) return 'test';
  return null;
}

function formEncode(params, prefix = '', out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((entry, index) => out.append(`${name}[${index}]`, String(entry)));
    } else if (typeof value === 'object') {
      formEncode(value, name, out);
    } else {
      out.append(name, String(value));
    }
  }
  return out;
}

function client(secret) {
  async function request(method, path, params, idempotencyKey) {
    const headers = {
      Authorization: `Bearer ${secret}`,
      'Stripe-Version': STRIPE_API_VERSION,
    };
    let url = `${API}${path}`;
    let body;
    if (method === 'GET') {
      const query = formEncode(params ?? {}).toString();
      if (query) url += `?${query}`;
    } else {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
      body = formEncode(params ?? {}).toString();
    }
    const response = await fetch(url, { method, headers, body });
    const json = await response.json();
    if (!response.ok) {
      const message = json?.error?.message ?? `HTTP ${response.status}`;
      throw new Error(`Stripe ${method} ${path} failed: ${message}`);
    }
    return json;
  }

  async function listAll(path, params) {
    const items = [];
    let startingAfter;
    for (let page = 0; page < 50; page += 1) {
      const result = await request('GET', path, {
        limit: 100,
        ...params,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });
      items.push(...result.data);
      if (!result.has_more || result.data.length === 0) return items;
      startingAfter = result.data[result.data.length - 1].id;
    }
    throw new Error(`Stopped listing ${path} after 50 pages`);
  }

  return { request, listAll };
}

async function readInventory(stripe) {
  const [activeProducts, inactiveProducts, activePrices, inactivePrices, subscriptions] =
    await Promise.all([
      stripe.listAll('/products', { active: true }),
      stripe.listAll('/products', { active: false }),
      stripe.listAll('/prices', { active: true, expand: ['data.currency_options'] }),
      stripe.listAll('/prices', { active: false }),
      stripe.listAll('/subscriptions', { status: 'all' }),
    ]);
  return {
    products: [...activeProducts, ...inactiveProducts],
    prices: [...activePrices, ...inactivePrices],
    subscriptions,
  };
}

function describe(action) {
  const target = action.priceId ?? action.productId ?? action.plan ?? '';
  const fields = Object.entries(action.params)
    .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`)
    .join(' ');
  return `${action.type.padEnd(15)} ${String(target).padEnd(32)} ${action.key ?? ''}\n    ${fields}\n    because ${action.reason}`;
}

function idempotencyKeyFor(mode, action) {
  const digest = createHash('sha256')
    .update(
      JSON.stringify({
        mode,
        type: action.type,
        target: action.priceId ?? action.productId ?? action.plan,
        params: action.params,
      }),
    )
    .digest('hex')
    .slice(0, 32);
  return `agi-catalog-sync-${digest}`;
}

async function apply(stripe, mode, plan) {
  const createdProducts = new Map();
  for (const action of plan.actions.filter((entry) => entry.type === 'create_product')) {
    const product = await stripe.request(
      'POST',
      '/products',
      action.params,
      idempotencyKeyFor(mode, action),
    );
    createdProducts.set(action.plan, product.id);
    console.log(`created product ${product.id} for ${action.plan}`);
  }
  for (const action of plan.actions) {
    if (action.type === 'create_product') continue;
    if (action.type === 'update_product') {
      await stripe.request('POST', `/products/${action.productId}`, action.params);
      console.log(`updated product ${action.productId}`);
    } else if (action.type === 'create_price') {
      const product = action.productId ?? createdProducts.get(action.plan);
      if (!product) throw new Error(`No product to create ${action.key} on`);
      const price = await stripe.request(
        'POST',
        '/prices',
        { ...action.params, product },
        idempotencyKeyFor(mode, action),
      );
      console.log(`created price ${price.id} for ${action.key}`);
    } else if (action.type === 'update_price' || action.type === 'archive_price') {
      await stripe.request('POST', `/prices/${action.priceId}`, action.params);
      console.log(
        `${action.type === 'archive_price' ? 'archived' : 'updated'} price ${action.priceId}`,
      );
    }
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const secret = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
  const mode = keyMode(secret);
  if (!mode) throw new Error('Set STRIPE_SECRET_KEY to a Stripe secret or restricted key.');
  if (mode === 'live' && !args.live) {
    throw new Error('This is a live-mode key. Pass --live to plan or change the live catalog.');
  }
  if (mode === 'test' && args.live) {
    throw new Error('--live was passed with a test-mode key. Use the live key, or drop --live.');
  }

  const stripe = client(secret);
  const inventory = await readInventory(stripe);
  const planLabels = Object.fromEntries(
    Object.entries(BILLING_PLAN_PRICING).map(([plan, pricing]) => [plan, pricing.label]),
  );
  const plan = planCatalogSync({
    mode,
    catalog: listCatalogPriceTerms(),
    planLabels,
    removedPlans: Object.keys(REMOVED_PLAN_KEYS),
    inventory,
    options: { archiveRetired: args.archiveRetired, keepProductNames: args.keepProductNames },
  });

  console.log(
    `Stripe ${mode} mode: ${inventory.products.length} products, ${inventory.prices.length} prices, ` +
      `${inventory.subscriptions.length} subscriptions read.`,
  );
  if (!args.keepProductNames)
    console.log('note: product renames to catalog labels are included in this plan.');
  for (const note of plan.notes) console.log(`note: ${note}`);
  if (plan.problems.length > 0) {
    for (const problem of plan.problems) console.error(`problem: ${problem}`);
    console.error('Nothing was changed. Resolve the problems above first.');
    process.exitCode = 1;
    return;
  }
  if (plan.actions.length === 0) {
    console.log('The account already matches the catalog. Nothing to change.');
    return;
  }
  console.log(`${plan.actions.length} change(s):`);
  for (const action of plan.actions) console.log(describe(action));
  if (args.dryRun) {
    console.log('Dry run: nothing was changed.');
    return;
  }
  await apply(stripe, mode, plan);
  console.log('Done. Run again with --dry-run; it should plan nothing.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
