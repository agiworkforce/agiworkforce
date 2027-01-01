import { reviewedYear } from '@/lib/comparisons/reviewed-label';

export const BLOG_DESCRIPTION = 'Practical guides to AI models, plans and workflows.';

/** The day the facts about other products in the guide were last read on their own pages. */
const SUBSCRIPTION_GUIDE_CHECKED = '2027-01-01';

export const SUBSCRIPTION_GUIDE = {
  slug: 'multi-model-ai-vs-separate-subscriptions',
  path: '/blog/multi-model-ai-vs-separate-subscriptions',
  title: `One AI subscription or separate apps in ${reviewedYear(SUBSCRIPTION_GUIDE_CHECKED)}?`,
  description:
    'Compare multi-model workspaces, your own API key and separate AI subscriptions. Check model access, usage limits, native features and total cost before switching.',
  summary:
    'A multi-model AI workspace can replace some separate subscriptions if it supports the models, tasks and usage you need. It does not automatically include subscriptions to the providers’ own apps.',
  updated: SUBSCRIPTION_GUIDE_CHECKED,
} as const;

export const BLOG_POSTS = [SUBSCRIPTION_GUIDE] as const;
