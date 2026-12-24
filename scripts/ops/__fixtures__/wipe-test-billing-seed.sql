-- One billing row in every table scripts/ops/wipe-test-billing.mjs wipes, plus
-- rows it must keep: a user, a workspace, a conversation and an audit event.
-- Loaded by wipe-test-billing.live.test.mjs into a scratch database only.
insert into public.profiles (id) values ('user_wipe_a'), ('user_wipe_b');
insert into public.organizations (id, name, slug, billing_plan_tier, stripe_customer_id,
                                  stripe_subscription_id, licensed_premium_seats)
  values ('00000000-0000-4000-8000-00000000a001', 'Wipe', 'wipe-org', 'team', 'cus_wipe',
          'sub_wipe', 1);
insert into public.web_conversations (id, user_id, title)
  values ('00000000-0000-4000-8000-00000000c001', 'user_wipe_a', 'kept conversation');
insert into public.security_audit_logs (event_type, severity, details)
  values ('wipe_test.kept', 'info', '{}'::jsonb);
insert into public.usage_limit_promotions (id, kind, starts_at, ends_at, plans,
                                           cost_ceiling_microusd, reset_source, resets_per_grant,
                                           reset_valid_days, apply_at_percent)
  values ('wipe-promo', 'limit_reset', now() - interval '1 day', now() + interval '1 day',
          array['premium'], 1000, 'promotion', 1, 7, 80);

insert into public.subscriptions (id, user_id, plan_tier, status)
  values ('00000000-0000-4000-8000-00000000b001', 'user_wipe_a', 'premium', 'active');
insert into public.token_credits (id, user_id, subscription_id, period_start, period_end)
  values ('00000000-0000-4000-8000-00000000d001', 'user_wipe_a',
          '00000000-0000-4000-8000-00000000b001', now(), now() + interval '30 days');
insert into public.credit_transactions (id, user_id, credit_account_id, transaction_type, amount_cents)
  values ('00000000-0000-4000-8000-00000000e001', 'user_wipe_a',
          '00000000-0000-4000-8000-00000000d001', 'allocation', 100);
insert into public.expiring_credit_purchases (user_id, purchase_country, reference, purchased_microusd,
                                              remaining_microusd, expires_at, credit_account_id,
                                              credit_transaction_id)
  values ('user_wipe_a', 'US', 'wipe-top-up', 1000, 1000, now() + interval '365 days',
          '00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000e001');
insert into public.bonus_credit_grants (user_id, source, microusd_per_credit, granted_microusd,
                                        remaining_microusd, expires_at, reference_id, credit_account_id)
  values ('user_wipe_a', 'promo', 1000, 1000, 1000, now() + interval '30 days', 'wipe-bonus',
          '00000000-0000-4000-8000-00000000d001');
insert into public.credit_settlement_jobs (user_id, idempotency_key, amount_cents)
  values ('user_wipe_a', 'wipe-settlement', 5);
insert into public.credit_idempotency_keys (idempotency_key, user_id)
  values ('wipe-idempotency', 'user_wipe_a');

insert into public.organization_subscription_state_transitions (organization_id, payment_provider,
                                                                subscription_reference, status)
  values ('00000000-0000-4000-8000-00000000a001', 'stripe', 'sub_wipe', 'active');
insert into public.organization_billing_invoices (stripe_invoice_id, organization_id, status, currency)
  values ('in_wipe', '00000000-0000-4000-8000-00000000a001', 'open', 'usd');
insert into public.enterprise_offline_payment_records (organization_id, stripe_invoice_id, method,
                                                       amount_cents, currency, remittance_reference,
                                                       received_on, reported_by)
  values ('00000000-0000-4000-8000-00000000a001', 'in_wipe', 'wire', 100, 'usd', 'wire-wipe',
          current_date, 'owner');
insert into public.organization_commercial_agreements (id, organization_id, version, customer_legal_entity,
                                                       committed_seats, billing_cadence,
                                                       contract_term_start, contract_term_end,
                                                       payment_terms_days, payment_method_policy,
                                                       tax_exempt_status)
  values ('00000000-0000-4000-8000-00000000f001', '00000000-0000-4000-8000-00000000a001', 1,
          'Wipe Inc', 1, 'annual', current_date, current_date + 365, 30, 'card_only', 'none');
insert into public.organization_billing_contracts (organization_id, stripe_product_id,
                                                   commercial_agreement_id)
  values ('00000000-0000-4000-8000-00000000a001', 'prod_wipe',
          '00000000-0000-4000-8000-00000000f001');
insert into public.billing_refund_requests (user_id, charge_id, charge_kind, charge_amount_cents,
                                            charge_currency, charge_created_at, reason, assessment)
  values ('user_wipe_a', 'ch_wipe', 'plan', 800, 'usd', now(), 'other', 'needs_review');
insert into public.billing_disputes (id, charge_id, amount_cents, currency, stripe_status, opened_at,
                                     user_id)
  values ('dp_wipe', 'ch_wipe', 800, 'usd', 'needs_response', now(), 'user_wipe_a');
insert into public.mobile_iap_transactions (user_id, platform, product_key, product_id, product_kind,
                                            store_transaction_id, purchase_token_hash, plan_tier, status)
  values ('user_wipe_a', 'ios', 'subscription_premium_monthly', 'prod.premium', 'subscription',
          'txn-wipe', 'hash-wipe', 'premium', 'active');
insert into public.mobile_iap_notification_receipts (platform, notification_id)
  values ('ios', 'notice-wipe');
insert into public.usage_limit_promotion_grants (promotion_id, user_id, reference_id, expires_at)
  values ('wipe-promo', 'user_wipe_a', 'wipe-grant', now() + interval '7 days');

insert into public.managed_usage_requests (id, user_id, idempotency_key, request_hash, provider, model,
                                           estimated_cost_cents, lease_token, lease_expires_at)
  values ('00000000-0000-4000-8000-0000000a0001', 'user_wipe_a', 'wipe-usage-1',
          repeat('a', 64), 'openai', 'wipe-model', 1, 'lease', now() + interval '1 minute');
insert into public.managed_usage_request_extensions (request_id, user_id, operation_key,
                                                     estimated_cost_cents, status)
  values ('00000000-0000-4000-8000-0000000a0001', 'user_wipe_a', 'wipe-op-key', 1, 'extended');
insert into public.usage_events (user_id, event_type) values ('user_wipe_a', 'chat');
insert into public.organization_usage_ledger (user_id, privacy_mode, provider, model, gross_margin_usd)
  values ('user_wipe_a', 'managed', 'openai', 'wipe-model', 0);
insert into public.free_daily_usage_reservations (user_id, request_id, window_started_at, reserved_microusd)
  values ('user_wipe_b', 'wipe-free-1', now(), 10);
insert into public.website_auto_economy_trial_usage (user_id) values ('user_wipe_b');
insert into public.organization_spend_alerts (organization_id, period_start, kind, enforcement,
                                              spent_cents, monthly_cap_cents, alert_threshold_pct)
  values ('00000000-0000-4000-8000-00000000a001', current_date, 'threshold', 'notify', 10, 100, 80);
insert into public.provider_cost_events (capability, provider, unit_basis, units, provider_cost_cents,
                                         source_ref)
  values ('chat', 'openai', 'token', 10, 1, 'wipe-cost');
insert into public.provider_cost_reconciliation_days (provider, day, reported_cost_microusd, source)
  values ('openai', current_date, 10, 'wipe');
insert into public.cogs_adjustments (kind, amount_cents, source_ref, currency)
  values ('stripe_fee', 3, 'wipe-fee', 'usd');

-- Tables from migrations 0436 to 0441. wipe_line is operator configuration the
-- wipe keeps; the counters, alerts and spend rows against it are history.
insert into public.free_usage_budget_lines (id, funding_class, period, providers, limit_microusd)
  values ('wipe_line', 'public_free', 'month', array['wipe-provider'], 1000);
insert into public.free_usage_external_spend (user_id, funding_class, provider, feature,
                                              spent_microusd, source_ref)
  values ('user_wipe_b', 'public_free', 'wipe-provider', 'voice', 10, 'wipe-voice');
insert into public.free_usage_budget_counters (line_id, period_start, spent_microusd)
  values ('wipe_line', date_trunc('month', now())::date, 10)
  on conflict (line_id, period_start) do nothing;
insert into public.free_usage_budget_alerts (line_id, period_start, threshold_pct,
                                             committed_microusd, limit_microusd)
  values ('wipe_line', date_trunc('month', now())::date, 50, 500, 1000);
insert into public.managed_usage_plan_breaker_holds (user_id, idempotency_key, plan_tier, day,
                                                     admitted_microusd)
  values ('user_wipe_a', 'wipe-usage-1', 'premium', current_date, 10);
insert into public.managed_usage_plan_daily_accounts (plan_tier, day, user_id, legitimate_microusd)
  values ('premium', current_date, 'user_wipe_a', 1000);
insert into public.managed_usage_plan_daily_spend (plan_tier, day, committed_microusd)
  values ('premium', current_date, 10)
  on conflict (plan_tier, day) do nothing;
insert into public.managed_usage_plan_daily_spend_changes (plan_tier, day, delta_microusd)
  values ('premium', current_date, -10);
insert into public.managed_usage_plan_breaker_alerts (plan_tier, day, kind, committed_microusd,
                                                      threshold_microusd)
  values ('premium', current_date, 'alert', 10, 5);
insert into public.organization_spend_ceiling_alerts (organization_id, period_start, threshold_pct,
                                                      billing_state, ceiling_microusd, used_microusd)
  values ('00000000-0000-4000-8000-00000000a001', date_trunc('month', now())::date, 80, 'active',
          1000, 800);
