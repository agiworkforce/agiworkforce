---
id: "PLAN-web-083"
type: "test-plan"
title: "Web · 83. Billing and subscription screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "83"
---
# Web · 83. Billing and subscription screens

30 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S83.01 Plan-comparison dialog.

- **Expected:** A plan-comparison view/dialog lets the user compare plans (price, usage, features) before choosing.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:1384 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:1529 (quoted code not found in the file now); apps/web/features/chat/components/dialogs/UpgradePlanDialog.tsx:174 (quoted code not found in the file now); apps/web/app/upgrade/UpgradeChooser.tsx:213
- **Where to find it:** Pricing > Compare plans (labels found in the code)

## S83.02 Monthly/annual toggle.

- **Expected:** A monthly/annual toggle changes displayed prices and the cadence charged.
- **Code:** done. Evidence present: apps/web/app/pricing/page.tsx:1056; apps/web/app/pricing/page.tsx:748; apps/web/app/pricing/page.tsx:748; apps/web/app/pricing/page.tsx:690
- **Where to find it:** Pricing > Team & Enterprise > Monthly / Annual (labels found in the code)

## S83.03 Upgrade checkout.

- **Expected:** A signed-in user can start and complete a paid upgrade checkout.
- **Code:** done. Evidence present: apps/web/app/api/checkout/route.ts:529; apps/web/app/api/checkout/route.ts:501; apps/web/features/billing/components/PendingCheckoutConfirmation.tsx:33; apps/web/app/pricing/page.tsx:1304
- **Owner decision is open on this item.**
- **Where to find it:** Settings > Billing > Upgrade plan (labels found in the code)
- **Needs:** a Free account and a card for the Stripe checkout

## S83.04 Downgrade review.

- **Expected:** Before a downgrade the user reviews what changes (price, features, limits, when it applies) and confirms.
- **Code:** done. Evidence present: apps/web/features/billing/components/DowngradeReviewDialog.tsx:167
- **Where to find it:** Settings > Billing > Switch to a smaller plan (labels found in the code)
- **Needs:** a paid account billed through Stripe

## S83.05 Proration explanation.

- **Expected:** Upgrades explain proration: credit for unused time, the charge today and when the next renewal happens.
- **Code:** done. Evidence moved: apps/web/app/upgrade/UpgradeChooser.tsx:99 (quoted code not found in the file now); apps/web/features/billing/components/UpgradeConfirmDialog.tsx:280; apps/web/features/billing/components/UpgradeConfirmDialog.tsx:339 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing > Upgrade plan > choose a paid plan (labels found in the code)
- **Needs:** a Free account

## S83.06 Tax and total-price display.

- **Expected:** Before paying, the user sees tax and the total price.
- **Code:** done. Evidence moved: apps/web/features/billing/components/UpgradeOrderPanel.tsx:415; apps/web/lib/billing/tax-policy.ts:98; apps/web/app/api/checkout/route.ts:408 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing > Upgrade plan > choose a paid plan (labels found in the code)
- **Needs:** a Free account

## S83.07 Coupon entry.

- **Expected:** Users can enter a coupon/promotion code when buying.
- **Code:** done. Evidence present: apps/web/app/api/checkout/route.ts:522; apps/web/features/billing/components/UpgradePromotionCode.tsx:37; apps/web/features/billing/components/UpgradeConfirmDialog.tsx:390; apps/web/app/api/upgrade/route.ts:260
- **Where to find it:** Settings > Billing > Upgrade plan > choose a paid plan > Add a promotion code (labels found in the code)
- **Needs:** a Free account and a valid promotion code

## S83.08 Trial terms.

- **Expected:** When a plan starts as a trial, the user sees the trial terms: length, end date, what is charged after and how to cancel.
- **Code:** done. Evidence moved: apps/web/app/api/checkout/route.ts:73; apps/web/app/api/checkout/route.ts:88; apps/web/features/settings/sections/BillingSection.tsx:544 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing (status row "Trial ends on" or badge "Free trial") (labels found in the code)
- **Needs:** an account on a trial (or a plan offered with a trial)

## S83.09 Payment-method entry.

- **Expected:** Users can add a payment method.
- **Code:** done. Evidence present: apps/web/app/api/portal/route.ts:154; apps/web/app/api/portal/route.ts:399; apps/web/app/api/checkout/route.ts:529
- **Where to find it:** Settings > Billing > Payment > Add payment method (labels found in the code)
- **Needs:** a Free or paid account with no saved card

## S83.10 Payment-method management.

- **Expected:** Users can see and manage saved payment methods (default card, update, remove).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:1031; apps/web/app/api/billing/payment-methods/route.ts:78; apps/web/features/billing/services/stripe-payments.ts:112 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing > Payment (labels found in the code)
- **Needs:** a saved card on a paid or Stripe-billed account

## S83.11 Billing address.

- **Expected:** Users can enter and update a billing address.
- **Code:** done. Evidence present: apps/web/lib/billing/tax-policy.ts:84; apps/web/lib/billing/tax-policy.ts:98; apps/web/app/api/portal/route.ts:154
- **Where to find it:** not found in the code. The billing address form is collected on the Stripe checkout page (tax-policy.ts sets billing_address_collection to 'required'); I found no in-app billing address field, and searched apps/web for 'billing address'.
- **Needs:** a paid checkout or a Stripe billing portal session

## S83.12 Tax identifier.

- **Expected:** Business buyers can enter a tax identifier (VAT/GST) that is applied to their invoices.
- **Code:** done. Evidence moved: apps/web/lib/billing/tax-policy.ts:103; apps/web/app/api/checkout/route.ts:408 (quoted code not found in the file now); apps/web/app/api/billing/top-up/route.ts:250
- **Where to find it:** not found in the code. Tax identifier collection is enabled on Stripe checkout (apps/web/lib/billing/tax-policy.ts); I found no in-app tax ID field, and searched apps/web for 'Tax ID' and 'VAT'.
- **Needs:** a business buyer account and a paid checkout

## S83.13 Purchase confirmation.

- **Expected:** After paying, the user sees a confirmation of what was bought and that it is active.
- **Code:** done. Evidence present: apps/web/features/billing/components/PendingCheckoutConfirmation.tsx:33; apps/web/features/billing/components/PendingCheckoutConfirmation.tsx:55; apps/web/app/AppRuntimeMounts.tsx:27; apps/web/features/billing/services/stripe-payments.ts:252
- **Where to find it:** Finish a paid checkout > Billing > You're all set. (labels found in the code)
- **Needs:** a Free account and a completed paid checkout

## S83.14 Payment failure.

- **Expected:** When a payment fails, the user is told clearly (checkout or renewal) and shown how to fix it.
- **Code:** done. Evidence present: apps/web/features/billing/components/BillingPlanNotices.tsx:115
- **Where to find it:** Settings > Billing (past-due notice) (labels found in the code)
- **Needs:** a paid account with a failed renewal

## S83.15 Retry payment.

- **Expected:** After a failed payment the user can retry it (pay the open invoice or update the card) from the product.
- **Code:** done. Evidence present: apps/web/app/payment-failure/page.tsx:48; apps/web/app/pricing/page.tsx:502; apps/web/app/pricing/page.tsx:982; apps/web/app/upgrade/UpgradeChooser.tsx:169; apps/web/features/settings/sections/BillingSection.tsx:606
- **Where to find it:** Settings > Billing > Update payment method (labels found in the code)
- **Needs:** a paid account with a failed payment

## S83.16 Billing-history list.

- **Expected:** Users can see a list of past bills (invoices and credit purchases).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:1273 (quoted code not found in the file now); apps/web/lib/services/billing-invoice-service.ts:56; apps/web/app/api/billing/credit-history/route.ts:104
- **Earlier check in the running app:** UI_ONLY: E010 [UI_ONLY; empty-state UI]: Billing shows current Free plan, credit-history and invoice areas. No paid invoice, purchase or payment flow exercised.
- **Where to find it:** Settings > Billing > Invoices (and Settings > Billing > Credit history) (labels found in the code)
- **Needs:** a paid account with invoices and credit purchases

## S83.17 Invoice download.

- **Expected:** Users can download an invoice (PDF).
- **Code:** done. Evidence present: apps/web/app/billing/invoices/InvoiceList.tsx:166; apps/web/features/settings/sections/BillingSection.tsx:1136; apps/web/lib/services/billing-invoice-service.ts:56
- **Where to find it:** Settings > Billing > Invoices > Pay / View (labels found in the code)
- **Needs:** a paid account with an issued invoice

## S83.18 Receipt download.

- **Expected:** Users can download a receipt for every payment, including one-off credit purchases.
- **Code:** done. Evidence present: apps/web/features/billing/components/BillingPaymentHistory.tsx:150; apps/web/app/api/billing/receipts/route.ts:1
- **Where to find it:** Settings > Billing (payment history table, column "Receipt") (labels found in the code)
- **Needs:** an account with at least one credit purchase

## S83.20 Refund status.

- **Expected:** Users can see the status of a refund (requested, processing, refunded).
- **Code:** done. Evidence present: apps/web/features/billing/components/BillingPaymentHistory.tsx:212; apps/web/app/api/billing/refunds/route.ts:15
- **Where to find it:** Settings > Billing > Refunds table (labels found in the code)
- **Needs:** an account with a refund request

## S83.21 Cancel subscription.

- **Expected:** Users can cancel their subscription themselves.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:908; apps/web/features/billing/services/stripe-payments.ts:112 (quoted code not found in the file now); apps/web/app/api/portal/route.ts:400
- **Where to find it:** Settings > Billing > Cancel plan (labels found in the code)
- **Needs:** a paid account billed through Stripe

## S83.22 Resume subscription.

- **Expected:** A user who scheduled a cancellation can resume the subscription before it ends.
- **Code:** done. Evidence moved: apps/web/app/api/billing/resume-cancellation/route.ts:42 (quoted code not found in the file now)
- **Where to find it:** Settings > Billing > Resume button in the scheduled-cancellation notice (labels found in the code)
- **Needs:** a paid account with a scheduled cancellation

## S83.23 Scheduled cancellation.

- **Expected:** A scheduled (end-of-period) cancellation is shown with its date.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:757 (quoted code not found in the file now); apps/web/lib/services/subscription-service.ts:145
- **Where to find it:** Settings > Billing (notice "Your ... plan ends on ...") (labels found in the code)
- **Needs:** a paid account with a scheduled cancellation

## S83.24 End-of-term access explanation.

- **Expected:** After cancelling, the user is told what they keep until the end of the term and what happens after.
- **Code:** done. Evidence present: apps/web/features/billing/components/BillingPlanNotices.tsx:214; apps/web/app/upgrade/UpgradeChooser.tsx:151
- **Where to find it:** Settings > Billing (notice "You keep ... features and credits until then") (labels found in the code)
- **Needs:** a paid account with a scheduled cancellation

## S83.26 Store-managed subscription instructions.

- **Expected:** Users whose subscription is billed by Apple or Google are told to manage it in that store, with a link.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:883; apps/web/features/settings/sections/BillingSection.tsx:350 (quoted code not found in the file now); apps/web/lib/server/subscription-billing-owner.ts:109
- **Where to find it:** Settings > Billing > Manage in the App Store / Manage on Google Play (labels found in the code)
- **Needs:** an account billed through Apple or Google

## S83.27 Duplicate-subscription warning.

- **Expected:** Before a purchase that would double-bill, the user is warned (existing subscription elsewhere).
- **Code:** done. Evidence moved: apps/web/features/settings/sections/BillingSection.tsx:350 (quoted code not found in the file now); apps/web/app/api/checkout/route.ts:332 (quoted code not found in the file now); apps/web/lib/server/subscription-billing-owner.ts:109
- **Where to find it:** Settings > Billing > Upgrade plan > choose a paid plan (warning appears when checkout is refused) (labels found in the code)
- **Needs:** an account that already has an active paid subscription

## S83.28 Team seat purchase.

- **Expected:** A team owner can buy seats (choose a seat count at purchase and add seats later).
- **Code:** done. Evidence present: apps/web/app/pricing/page.tsx:1119; apps/web/app/api/checkout/route.ts:464; apps/web/app/api/upgrade/route.ts:287
- **Where to find it:** Settings > Billing > "Upgrade plan" (opens the pricing page), then the Team plan card's "Seats" box; on a plan already owned, "Update seats" is the button (labels found in the code)
- **Needs:** a Free account for the purchase, or a paid team owner account to change seats

## S83.29 Seat assignment.

- **Expected:** Admins can assign seats to members and see seats used vs licensed.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceBillingSummary.tsx:126; apps/web/app/api/settings/team/invitations/route.ts:83
- **Where to find it:** Workspace > Members (seat counts appear on Workspace > Billing under "Plan and seats") (labels found in the code)
- **Needs:** a workspace admin account in a workspace with seats, and a second account in the same workspace to assign

## S83.30 Enterprise billing contacts.

- **Expected:** Enterprise admins can see (and have on record) billing and procurement contacts for their contract.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceEnterpriseContract.tsx:301; apps/web/app/api/settings/organization/billing-contract/route.ts:124; apps/web/lib/services/enterprise-contracts/agreement-store.ts:30
- **Where to find it:** Workspace > Billing, then the "Enterprise contract" section and its "Contacts" part (labels found in the code)
- **Needs:** an enterprise contract on the workspace and an admin account

## S83.31 Purchase-order and invoicing workflows.

- **Expected:** Enterprise customers can buy through purchase orders and invoices (PO numbers on invoices, invoice terms, offline payment reporting).
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceEnterpriseContract.tsx:280; apps/web/lib/services/enterprise-contracts/invoicing.ts:269; apps/web/db/neon/0288_enterprise_offline_payment_records.sql:33
- **Where to find it:** Workspace > Billing, then the "Enterprise contract" section: "Purchase order" row and "Invoices" section (labels found in the code)
- **Needs:** an enterprise contract with a purchase order number and an admin account

## S83.32 Credit-purchase history.

- **Expected:** Users can see a history of their credit purchases.
- **Code:** done. Evidence present: apps/web/features/settings/sections/BillingSection.tsx:108; apps/web/features/settings/sections/BillingSection.tsx:1246; apps/web/app/api/billing/credit-history/route.ts:24
- **Earlier check in the running app:** UI_ONLY: E010 [UI_ONLY; empty-state UI]: Billing shows current Free plan, credit-history and invoice areas. No paid invoice, purchase or payment flow exercised.
- **Where to find it:** Settings > Billing > "Credit history" (labels found in the code)
- **Needs:** a Free account shows the empty state; a paid or top-up account shows purchase rows
