import { BILLING_PLAN_PRICING, COMPANY_SITE_NAME } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import '@/features/marketing/components/system/public-reference.css';
import QueryRuntimeProvider from '../QueryRuntimeProvider';

const { free, premium, max, ultra, team } = BILLING_PLAN_PRICING;

export const metadata = buildMetadata({
  title: `Pricing: ${free.label}, ${premium.label}, ${max.label}, ${ultra.label} and ${team.label} plans`,
  description: `${COMPANY_SITE_NAME} plans compared: ${free.label} at $${free.monthlyPriceUsd}, ${premium.label} $${premium.monthlyPriceUsd}, ${max.label} $${max.monthlyPriceUsd} and ${ultra.label} $${ultra.monthlyPriceUsd} a month, and ${team.label} seats from $${team.monthlyPriceUsd}. Models, limits and features.`,
  path: '/pricing',
});

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return <QueryRuntimeProvider>{children}</QueryRuntimeProvider>;
}
