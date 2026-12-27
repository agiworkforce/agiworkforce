'use client';

import type { SimpleIcon } from 'simple-icons';
import {
  siAirtable,
  siAnthropic,
  siAsana,
  siBasecamp,
  siBitbucket,
  siBox,
  siCalendly,
  siCircleci,
  siClickup,
  siCloudflare,
  siConfluence,
  siDatabricks,
  siDatadog,
  siDigitalocean,
  siDiscord,
  siDropbox,
  siElasticsearch,
  siElevenlabs,
  siEvernote,
  siFacebook,
  siFigma,
  siGithub,
  siGitlab,
  siGmail,
  siGoogleanalytics,
  siGooglebigquery,
  siGooglecalendar,
  siGooglecloud,
  siGoogledrive,
  siGooglesheets,
  siHubspot,
  siHuggingface,
  siInstagram,
  siIntercom,
  siJira,
  siLinear,
  siMailchimp,
  siMixpanel,
  siNotion,
  siOllama,
  siPagerduty,
  siPaypal,
  siPosthog,
  siQuickbooks,
  siReplicate,
  siSentry,
  siShopify,
  siSnowflake,
  siSquare,
  siStripe,
  siTelegram,
  siTodoist,
  siTrello,
  siVercel,
  siWhatsapp,
  siWeightsandbiases,
  siX,
  siXero,
  siYoutube,
  siZendesk,
  siZoom,
} from 'simple-icons';
import { ProviderMark, hasProviderMark } from '@shared/components/ProviderMark';
import { cn } from '@shared/lib/utils';

type ConnectorLogoSource = {
  id: string;
  name: string;
  iconBg: string;
  iconText: string;
};

const SIMPLE_ICON_BY_CONNECTOR_ID: Record<string, SimpleIcon> = {
  gmail: siGmail,
  'google-calendar': siGooglecalendar,
  'google-drive': siGoogledrive,
  notion: siNotion,
  github: siGithub,
  'google-sheets': siGooglesheets,
  linear: siLinear,
  jira: siJira,
  confluence: siConfluence,
  asana: siAsana,
  zoom: siZoom,
  hubspot: siHubspot,
  calendly: siCalendly,
  intercom: siIntercom,
  'google-analytics': siGoogleanalytics,
  mailchimp: siMailchimp,
  stripe: siStripe,
  shopify: siShopify,
  twitter: siX,
  discord: siDiscord,
  elevenlabs: siElevenlabs,
  airtable: siAirtable,
  clickup: siClickup,
  trello: siTrello,
  todoist: siTodoist,
  basecamp: siBasecamp,
  evernote: siEvernote,
  vercel: siVercel,
  sentry: siSentry,
  datadog: siDatadog,
  pagerduty: siPagerduty,
  circleci: siCircleci,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
  telegram: siTelegram,
  whatsapp: siWhatsapp,
  gcp: siGooglecloud,
  cloudflare: siCloudflare,
  digitalocean: siDigitalocean,
  snowflake: siSnowflake,
  bigquery: siGooglebigquery,
  databricks: siDatabricks,
  elasticsearch: siElasticsearch,
  zendesk: siZendesk,
  figma: siFigma,
  quickbooks: siQuickbooks,
  xero: siXero,
  paypal: siPaypal,
  square: siSquare,
  dropbox: siDropbox,
  box: siBox,
  instagram: siInstagram,
  facebook: siFacebook,
  youtube: siYoutube,
  posthog: siPosthog,
  mixpanel: siMixpanel,
  huggingface: siHuggingface,
  wandb: siWeightsandbiases,
  'anthropic-api': siAnthropic,
  replicate: siReplicate,
  ollama: siOllama,
  // `epic-fhir` deliberately has NO glyph: the connector is Epic Systems, the
  // healthcare EHR vendor, and Simple Icons carries only Epic Games. Showing one
  // company's trademark for another is worse than showing none.
};

const DEVICE_MARK_BY_CONNECTOR_ID: Record<string, string> = {
  'local-filesystem': '/icons/filesystem.svg',
  terminal: '/icons/terminal.svg',
  'browser-automation': '/icons/browser.svg',
  'screen-vision': '/icons/vision.svg',
};

const MARK_BOX =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--plate-rule)] bg-[var(--plate-fill)]';

const LETTERS_VIEWBOX = '0 0 24 24';
const SHORT_LETTERS_SIZE = 14;
const LONG_LETTERS_SIZE = 10;

export function OfficialConnectorLogo({
  connector,
  className,
}: {
  connector: ConnectorLogoSource;
  className?: string;
}) {
  const simpleIcon = SIMPLE_ICON_BY_CONNECTOR_ID[connector.id];
  const deviceMark = DEVICE_MARK_BY_CONNECTOR_ID[connector.id];

  if (simpleIcon) {
    return (
      <div className={cn(MARK_BOX, className)} aria-hidden="true">
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" focusable="false">
          <path d={simpleIcon.path} fill={`#${simpleIcon.hex}`} />
        </svg>
      </div>
    );
  }

  if (hasProviderMark(connector.id)) {
    return (
      <div className={cn(MARK_BOX, 'text-[var(--plate-on-fill)]', className)} aria-hidden="true">
        <ProviderMark providerKey={connector.id} size={24} />
      </div>
    );
  }

  if (deviceMark) {
    return (
      <div className={cn(MARK_BOX, 'overflow-hidden', className)} aria-hidden="true">
        <img
          src={deviceMark}
          alt=""
          width={32}
          height={32}
          className="max-h-7 max-w-7 object-contain"
          loading="lazy"
          decoding="async"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-foreground',
        connector.iconBg,
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox={LETTERS_VIEWBOX} className="h-6 w-6" aria-hidden="true" focusable="false">
        <text
          x="50%"
          y="50%"
          dy="0.35em"
          textAnchor="middle"
          fontSize={connector.iconText.length > 2 ? LONG_LETTERS_SIZE : SHORT_LETTERS_SIZE}
          className="fill-current font-semibold"
        >
          {connector.iconText}
        </text>
      </svg>
    </div>
  );
}
