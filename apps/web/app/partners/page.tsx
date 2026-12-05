import { buildMetadata } from '@/lib/seo/metadata';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Eyebrow,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import {
  FactGrid,
  FactLine,
  PageHero,
} from '@/features/marketing/components/pages/surfaces/Shared';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';
import '@/features/marketing/components/pages/company/company.css';
import { PartnerApplicationForm } from './PartnerApplicationForm';

export const metadata = buildMetadata({
  title: 'Partners',
  description: `There is no formal partner program yet. The CLI speaks MCP, so tool servers built against the open protocol work with it. ${CLI_AVAILABILITY_NOTE} Developers can list plugins in the reviewed community directory. Here is what we are looking for.`,
  path: '/partners',
});

const OPPORTUNITIES = [
  {
    meta: 'Open protocol',
    title: 'Build on MCP',
    body: `The CLI implements the Model Context Protocol, so a tool server you build against the open spec works with it, behind explicit tool-approval prompts. ${CLI_AVAILABILITY_NOTE} Desktop is ${SURFACE_STATUS.desktop.toLowerCase()}. You do not need an agreement with us, or our permission, to build one.`,
  },
  {
    meta: 'Available today',
    title: 'List a plugin in the directory',
    body: 'Upload or create a plugin in AGI, then submit it from its page in the plugin directory. Every submission is scanned and reviewed before it is listed; once it is approved anyone can find and install it, and you ship an update by submitting the next version.',
  },
  {
    meta: 'Looking for',
    title: 'Implementation and delivery partners',
    body: 'Consultancies and IT service providers who deploy AGI inside a client engagement, usually Local or BYOK, where the client’s data never reaches our infrastructure. We want to learn what the deployment actually requires before we design a program around it.',
  },
  {
    meta: 'Looking for',
    title: 'Local runtime and model ecosystems',
    body: `The CLI routes to ${CLI_LOCAL_RUNTIMES.label} as local runtimes. If you build a local runtime or distribute open models and want AGI to work well with yours, that is a conversation we want.`,
  },
] as const;

const OPPORTUNITY_FACTS = OPPORTUNITIES.map(
  (opportunity) => `${opportunity.meta}: ${opportunity.title}`,
);

export default function PartnersPage() {
  return (
    <div data-design="agi" className="agi-ds-page agi-co">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-partners-title"
          eyebrow="Partners"
          title="No program yet. Two open doors."
          em="Two open doors."
          lede={`There is no partner program yet: no reseller agreement, no tiers, no certification. What exists is the ${PRODUCT_NAMES.cli}, which implements MCP so that a server built on that protocol works with it, and a community directory where a plugin you build can be listed once it is reviewed. ${CLI_AVAILABILITY_NOTE}`}
          ctas={[
            { href: '#apply', label: 'Apply to partner' },
            { href: '/plugins', label: 'Browse the plugin catalogue', variant: 'secondary' },
          ]}
        />

        <FactLine facts={OPPORTUNITY_FACTS} />

        <Section id="opportunities" labelledBy="agi-partners-opps-title" rule>
          <Stack gap="loose">
            <div>
              <Eyebrow>Where we are</Eyebrow>
              <h2 className="agi-ds-h2" id="agi-partners-opps-title">
                Two things you can build now, two we are exploring.
              </h2>
              <Prose>
                Each of these says plainly whether it is available today or still a conversation, so
                you can tell which is which before you spend time on it.
              </Prose>
            </div>
            <FactGrid items={OPPORTUNITIES} />
          </Stack>
        </Section>

        <Section id="not-offering" labelledBy="agi-partners-honest-title" rule ground="2">
          <Stack gap="loose">
            <div>
              <Eyebrow>What we are not offering</Eyebrow>
              <h2 className="agi-ds-h2" id="agi-partners-honest-title">
                So you do not waste a call.
              </h2>
            </div>
            <Ledger
              caption="What we are not offering"
              rows={[
                {
                  label: 'Reseller pricing',
                  value:
                    'No reseller or volume pricing program. Nothing of the kind exists yet. For a commercial conversation about a specific deal, talk to sales directly.',
                },
                {
                  label: 'OEM / white label',
                  value:
                    'No OEM or white-label licence, and no embeddable gateway SDK. AGI is proprietary and is not currently licensed for embedding in another product.',
                },
                {
                  label: 'Partner directory',
                  value:
                    'No partner directory, tiers, badges, or certification. If we build one, this page will say so.',
                },
              ]}
            />
          </Stack>
        </Section>

        <Section id="apply" labelledBy="agi-partners-close-title" rule>
          <Stack gap="loose">
            <div>
              <Eyebrow>Apply</Eyebrow>
              <h2 className="agi-ds-h2" id="agi-partners-close-title">
                Tell us what you are trying to build.
              </h2>
              <Prose>
                {`Concrete proposals get a real answer; we would rather say no clearly than leave you waiting on a program that does not exist. You can also email ${CONTACT_EMAIL}.`}
              </Prose>
            </div>
            <PartnerApplicationForm />
            <ButtonRow>
              <Button href={contactMailto('Partnership enquiry')} variant="secondary">
                Email partnerships
              </Button>
              <Button href="/contact-sales" variant="secondary">
                Contact sales
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
