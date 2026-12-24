import { BILLING_PLAN_PRICING, COMPANY_SITE_NAME } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import '@/features/marketing/components/system/public-reference.css';
import QueryRuntimeProvider from '../QueryRuntimeProvider';

const { free, basic, premium, max, ultra, team } = BILLING_PLAN_PRICING;

export const metadata = buildMetadata({
  title: `Pricing: ${free.label}, ${basic.label}, ${premium.label}, ${max.label}, ${ultra.label}, ${team.label}`,
  description: `${COMPANY_SITE_NAME} plans compared: ${free.label} at $${free.monthlyPriceUsd}, ${basic.label} $${basic.monthlyPriceUsd}, ${premium.label} $${premium.monthlyPriceUsd}, ${max.label} $${max.monthlyPriceUsd} and ${ultra.label} $${ultra.monthlyPriceUsd} a month, and ${team.label} seats from $${team.monthlyPriceUsd}.`,
  path: '/pricing',
});

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return <QueryRuntimeProvider>{children}</QueryRuntimeProvider>;
}
