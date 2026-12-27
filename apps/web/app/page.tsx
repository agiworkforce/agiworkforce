import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { MarketingLanding } from '@/features/marketing/components/MarketingLanding';
import { buildMetadata } from '@/lib/seo/metadata';
import { EndedSessionSignIn } from '@shared/components/EndedSessionSignIn';
import { SignedOutNotice } from '@shared/components/SignedOutNotice';

export const metadata = buildMetadata({
  title: `${COMPANY_SITE_NAME}: one AI workspace for GPT, Claude and Gemini`,
  description: `${COMPANY_SITE_NAME} is an AI workspace for chat, research, projects and code with models from OpenAI, Anthropic, Google and more. Start free in your browser.`,
  path: '/',
});

export default function Home() {
  return (
    <>
      <EndedSessionSignIn />
      <SignedOutNotice />
      <MarketingLanding />
    </>
  );
}
