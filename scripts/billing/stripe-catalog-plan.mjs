// Pure planner for the Stripe catalog sync: given the account's products,
// prices and subscriptions and the catalog the repository sells, it returns the
// writes that make the account match, and the problems that must stop it. It
// never calls Stripe, so it can be tested against fixtures of the real account.

export const METADATA = Object.freeze({
  plan: 'agi_plan',
  interval: 'agi_interval',
  catalogVersion: 'agi_catalog_version',
});

const STRIPE_INTERVAL = Object.freeze({ monthly: 'month', yearly: 'year' });
const CATALOG_INTERVAL = Object.freeze({ month: 'monthly', year: 'yearly' });

// Subscriptions in these states can still be charged or restored, so a price
// one of them uses is never archived.
const LIVE_SUBSCRIPTION_STATUSES = new Set([
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'incomplete',
  'paused',
]);

/**
 * Lookup keys the account used before the global catalog. They are not read by
 * the application; the planner uses them once, to recognise which product is
 * which plan and to keep the prices behind them resolvable after their key is
 * replaced.
 */
export const LEGACY_LOOKUP_KEYS = Object.freeze({
  basic_monthly_usd: { plan: 'basic', interval: 'monthly' },
  basic_monthly_inr: { plan: 'basic', interval: 'monthly' },
  agi_basic_monthly: { plan: 'basic', interval: 'monthly' },
  pro_monthly: { plan: 'premium', interval: 'monthly' },
  pro_monthly_inr: { plan: 'premium', interval: 'monthly' },
  pro_annual: { plan: 'premium', interval: 'yearly' },
  max_monthly: { plan: 'max', interval: 'monthly' },
  max_monthly_inr: { plan: 'max', interval: 'monthly' },
  max_20x_monthly: { plan: 'ultra', interval: 'monthly' },
  max_20x_monthly_inr: { plan: 'ultra', interval: 'monthly' },
  max_15x_monthly: { plan: 'ultra', interval: 'monthly' },
  team_monthly: { plan: 'team', interval: 'monthly' },
  team_monthly_inr: { plan: 'team', interval: 'monthly' },
  team_annual: { plan: 'team', interval: 'yearly' },
  team_annual_inr: { plan: 'team', interval: 'yearly' },
  team_premium_monthly: { plan: 'team_premium', interval: 'monthly' },
  team_premium_annual: { plan: 'team_premium', interval: 'yearly' },
});

function idOf(value) {
  if (!value) return null;
  return typeof value === 'string' ? value : (value.id ?? null);
}

function metadataPlanOf(object, plans) {
  const plan = object?.metadata?.[METADATA.plan];
  return plan && plans.has(plan) ? plan : null;
}

function priceIdentity(price, plans) {
  const plan = metadataPlanOf(price, plans);
  const interval = price?.metadata?.[METADATA.interval];
  return plan && (interval === 'monthly' || interval === 'yearly') ? { plan, interval } : null;
}

function cadenceOf(price) {
  const recurring = price.recurring;
  if (!recurring || (recurring.interval_count ?? 1) !== 1) return null;
  return CATALOG_INTERVAL[recurring.interval] ?? null;
}

function extraCurrencies(price, currency) {
  return Object.keys(price.currency_options ?? {}).filter((code) => code !== currency);
}

/** Why an existing price cannot stand for a catalog point; empty when it can. */
export function priceMismatches(price, terms) {
  const problems = [];
  if (!price.active) problems.push('archived');
  if (price.type && price.type !== 'recurring') problems.push('not recurring');
  if (price.currency !== terms.currency) problems.push(`currency ${price.currency}`);
  if (price.unit_amount !== terms.unitAmountMinor) problems.push(`amount ${price.unit_amount}`);
  if (cadenceOf(price) !== terms.interval) problems.push('cadence');
  if (price.tax_behavior && !['exclusive', 'unspecified'].includes(price.tax_behavior)) {
    problems.push(`tax ${price.tax_behavior}`);
  }
  if (extraCurrencies(price, terms.currency).length > 0) problems.push('hand-set currencies');
  return problems;
}

function priceStamp(plan, interval, catalogVersion) {
  return {
    [METADATA.plan]: plan,
    [METADATA.interval]: interval,
    ...(catalogVersion === undefined ? {} : { [METADATA.catalogVersion]: String(catalogVersion) }),
  };
}

function needsStamp(price, stamp) {
  return Object.entries(stamp).some(([key, value]) => price.metadata?.[key] !== value);
}

/**
 * The plan each active product sells: its own `agi_plan` metadata, or the one
 * plan its keyed prices (current or legacy keys) agree on. A product whose
 * prices name two plans is a problem, never a guess.
 */
function productPlans(inventory, catalogKeys, knownPlans, problems) {
  const byProduct = new Map();
  for (const product of inventory.products) {
    if (!product.active) continue;
    const own = metadataPlanOf(product, knownPlans);
    const named = new Set(own ? [own] : []);
    for (const price of inventory.prices) {
      if (idOf(price.product) !== product.id || !price.lookup_key) continue;
      const point = catalogKeys.get(price.lookup_key) ?? LEGACY_LOOKUP_KEYS[price.lookup_key];
      if (point) named.add(point.plan);
    }
    if (named.size > 1) {
      problems.push(
        `product ${product.id} (${product.name}) is named for ${[...named].join(' and ')}`,
      );
      continue;
    }
    const [plan] = named;
    if (plan) byProduct.set(product.id, plan);
  }
  const productOfPlan = new Map();
  for (const [productId, plan] of byProduct) {
    if (productOfPlan.has(plan)) {
      problems.push(
        `plan ${plan} is sold by two products, ${productOfPlan.get(plan)} and ${productId}`,
      );
    } else {
      productOfPlan.set(plan, productId);
    }
  }
  return { planOfProduct: byProduct, productOfPlan };
}

/**
 * @param {object} input
 * @param {'test'|'live'} input.mode
 * @param {Array<object>} input.catalog terms from `listCatalogPriceTerms()`
 * @param {Record<string,string>} input.planLabels customer-facing plan names
 * @param {readonly string[]} [input.removedPlans] plans no longer in the product, whose prices
 *   in the account stay resolvable and can be archived, and are never created or reused
 * @param {{products: object[], prices: object[], subscriptions: object[]}} input.inventory
 * @param {{archiveRetired?: boolean, keepProductNames?: boolean}} [input.options]
 */
export function planCatalogSync({
  mode,
  catalog,
  planLabels,
  removedPlans = [],
  inventory,
  options = {},
}) {
  const problems = [];
  const actions = [];
  const notes = [];
  const plans = new Set(catalog.map((terms) => terms.plan));
  const knownPlans = new Set([...plans, ...removedPlans]);
  const catalogKeys = new Map(catalog.map((terms) => [terms.key, terms]));

  for (const price of inventory.prices) {
    if (price.livemode !== undefined && price.livemode !== (mode === 'live')) {
      problems.push(`price ${price.id} is ${price.livemode ? 'live' : 'test'} mode, not ${mode}`);
    }
  }

  const { planOfProduct, productOfPlan } = productPlans(
    inventory,
    catalogKeys,
    knownPlans,
    problems,
  );

  for (const plan of plans) {
    if (productOfPlan.has(plan)) continue;
    actions.push({
      type: 'create_product',
      plan,
      params: { name: planLabels[plan] ?? plan, metadata: { [METADATA.plan]: plan } },
      reason: `no active product sells ${plan}`,
    });
  }

  for (const product of inventory.products) {
    const plan = planOfProduct.get(product.id);
    if (!plan) continue;
    const set = {};
    if (product.metadata?.[METADATA.plan] !== plan) set.metadata = { [METADATA.plan]: plan };
    const label = planLabels[plan];
    if (!options.keepProductNames && label && product.name !== label) set.name = label;
    if (Object.keys(set).length > 0) {
      actions.push({
        type: 'update_product',
        productId: product.id,
        params: set,
        reason: set.name ? `name ${product.name} -> ${label}` : `stamp ${plan}`,
      });
    }
    if (!set.name && label && product.name !== label) {
      notes.push(
        `product ${product.id} is named "${product.name}"; the plan is "${label}" (--keep-product-names)`,
      );
    }
  }

  const chosen = new Map();
  const claimed = new Set();
  for (const terms of catalog) {
    const productId = productOfPlan.get(terms.plan) ?? null;
    const stamp = priceStamp(terms.plan, terms.interval, terms.catalogVersion);
    const keyed = inventory.prices.find((price) => price.lookup_key === terms.key) ?? null;
    if (keyed && idOf(keyed.product) !== productId && productId !== null) {
      problems.push(`${terms.key} is on product ${idOf(keyed.product)}, not ${productId}`);
      continue;
    }
    if (keyed && priceMismatches(keyed, terms).length === 0) {
      chosen.set(terms.key, keyed.id);
      claimed.add(keyed.id);
      const set = {};
      if (needsStamp(keyed, stamp)) set.metadata = stamp;
      if (keyed.tax_behavior !== terms.taxBehavior) set.tax_behavior = terms.taxBehavior;
      if (Object.keys(set).length > 0) {
        actions.push({
          type: 'update_price',
          priceId: keyed.id,
          key: terms.key,
          params: set,
          reason: 'current price: stamp metadata and tax behaviour',
        });
      }
      continue;
    }

    const candidate =
      productId === null
        ? null
        : (inventory.prices
            .filter(
              (price) =>
                idOf(price.product) === productId &&
                !claimed.has(price.id) &&
                priceMismatches(price, terms).length === 0 &&
                !(price.lookup_key && catalogKeys.has(price.lookup_key)),
            )
            .sort((left, right) => {
              const legacy = (price) =>
                LEGACY_LOOKUP_KEYS[price.lookup_key]?.plan === terms.plan ? 0 : 1;
              return legacy(left) - legacy(right) || (right.created ?? 0) - (left.created ?? 0);
            })[0] ?? null);

    if (candidate) {
      chosen.set(terms.key, candidate.id);
      claimed.add(candidate.id);
      actions.push({
        type: 'update_price',
        priceId: candidate.id,
        key: terms.key,
        params: {
          lookup_key: terms.key,
          ...(keyed ? { transfer_lookup_key: true } : {}),
          metadata: stamp,
          ...(candidate.tax_behavior === terms.taxBehavior
            ? {}
            : { tax_behavior: terms.taxBehavior }),
        },
        reason: candidate.lookup_key
          ? `reuse ${candidate.lookup_key}; its amount already matches`
          : 'reuse a matching price',
      });
      continue;
    }

    chosen.set(terms.key, null);
    actions.push({
      type: 'create_price',
      key: terms.key,
      plan: terms.plan,
      productId,
      params: {
        currency: terms.currency,
        unit_amount: terms.unitAmountMinor,
        recurring: { interval: STRIPE_INTERVAL[terms.interval], interval_count: 1 },
        tax_behavior: terms.taxBehavior,
        lookup_key: terms.key,
        ...(keyed ? { transfer_lookup_key: true } : {}),
        nickname: `${planLabels[terms.plan] ?? terms.plan} ${terms.interval}`,
        metadata: stamp,
      },
      reason: keyed
        ? `${terms.key} is on ${keyed.id}, which cannot be sold (${priceMismatches(keyed, terms).join(', ')}); the key moves to a new price`
        : `no price charges ${terms.unitAmountMinor} ${terms.currency} ${terms.interval}`,
    });
  }

  const current = new Set([...chosen.values()].filter(Boolean));
  // A product's default price cannot be archived, so a retired default first
  // hands that role to a catalog price already on the same product.
  const productById = new Map(inventory.products.map((product) => [product.id, product]));
  const catalogPriceOfProduct = new Map();
  for (const terms of catalog) {
    const priceId = chosen.get(terms.key);
    const productId = productOfPlan.get(terms.plan);
    if (priceId && productId && !catalogPriceOfProduct.has(productId)) {
      catalogPriceOfProduct.set(productId, priceId);
    }
  }
  const usedBySubscriptions = new Set();
  for (const subscription of inventory.subscriptions ?? []) {
    if (!LIVE_SUBSCRIPTION_STATUSES.has(subscription.status)) continue;
    for (const item of subscription.items?.data ?? []) {
      const priceId = idOf(item.price);
      if (priceId) usedBySubscriptions.add(priceId);
    }
  }

  for (const price of inventory.prices) {
    const plan = planOfProduct.get(idOf(price.product));
    if (!plan || current.has(price.id)) continue;
    const interval = cadenceOf(price);
    if (!interval) {
      notes.push(
        `price ${price.id} on the ${plan} product does not renew monthly or yearly; left unstamped`,
      );
      continue;
    }
    const identity = priceIdentity(price, knownPlans);
    if (identity && (identity.plan !== plan || identity.interval !== interval)) {
      problems.push(
        `price ${price.id} says ${identity.plan} ${identity.interval} but sits on the ${plan} product`,
      );
      continue;
    }
    if (!identity) {
      actions.push({
        type: 'update_price',
        priceId: price.id,
        params: { metadata: priceStamp(plan, interval) },
        reason: `keep resolvable as ${plan} ${interval} (${price.currency} ${price.unit_amount}${price.lookup_key ? `, key ${price.lookup_key}` : ''})`,
      });
    }
    if (price.active && options.archiveRetired) {
      if (usedBySubscriptions.has(price.id)) {
        notes.push(`price ${price.id} is retired but a live subscription uses it; kept active`);
      } else {
        const productId = idOf(price.product);
        if (idOf(productById.get(productId)?.default_price) === price.id) {
          const replacement = catalogPriceOfProduct.get(productId);
          if (!replacement && !plans.has(plan)) {
            notes.push(
              `price ${price.id} is the default price of ${productId}, whose plan was removed; archive that product in Stripe to retire both`,
            );
            continue;
          }
          if (!replacement) {
            notes.push(
              `price ${price.id} is the default price of ${productId}; kept active until its catalog price exists, so run again`,
            );
            continue;
          }
          actions.push({
            type: 'update_product',
            productId,
            params: { default_price: replacement },
            reason: `make ${replacement} the default so ${price.id} can be archived`,
          });
        }
        actions.push({
          type: 'archive_price',
          priceId: price.id,
          params: { active: false },
          reason: `retired ${plan} ${interval} ${price.currency} ${price.unit_amount}; no live subscription uses it`,
        });
      }
    } else if (price.active) {
      notes.push(
        `price ${price.id} (${plan} ${interval} ${price.currency} ${price.unit_amount}) is retired; archive it with --archive-retired`,
      );
    }
  }

  return { mode, actions, problems, notes };
}
