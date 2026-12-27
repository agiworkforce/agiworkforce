'use client';

import {
  siAirtable,
  siAnthropic,
  siAsana,
  siAtlassian,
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
  siModelcontextprotocol,
  siMongodb,
  siN8n,
  siNeon,
  siNotion,
  siOllama,
  siPagerduty,
  siPaypal,
  siPostgresql,
  siPosthog,
  siQuickbooks,
  siRedis,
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
  siWeightsandbiases,
  siWhatsapp,
  siX,
  siXero,
  siYoutube,
  siZendesk,
  siZoom,
} from 'simple-icons';
import { cn } from '../cn';
import { OPENAI_PATH, visibleMarkColor } from '../provider-mark-paths';

interface SimpleIconData {
  path: string;
  hex: string;
  title: string;
}

const ICON_MAP: Record<string, SimpleIconData> = {
  gmail: siGmail,
  'google-calendar': siGooglecalendar,
  'google-drive': siGoogledrive,
  'google-sheets': siGooglesheets,
  'google-analytics': siGoogleanalytics,
  bigquery: siGooglebigquery,
  gcp: siGooglecloud,

  notion: siNotion,
  airtable: siAirtable,
  clickup: siClickup,
  trello: siTrello,
  todoist: siTodoist,
  basecamp: siBasecamp,
  evernote: siEvernote,
  asana: siAsana,

  github: siGithub,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
  linear: siLinear,
  sentry: siSentry,
  datadog: siDatadog,
  pagerduty: siPagerduty,
  circleci: siCircleci,
  vercel: siVercel,
  n8n: siN8n,
  neon: siNeon,

  confluence: siConfluence,
  atlassian: siAtlassian,
  jira: siJira,
  zoom: siZoom,
  discord: siDiscord,
  telegram: siTelegram,
  whatsapp: siWhatsapp,

  hubspot: siHubspot,
  calendly: siCalendly,
  intercom: siIntercom,
  zendesk: siZendesk,

  mailchimp: siMailchimp,
  mixpanel: siMixpanel,
  posthog: siPosthog,

  twitter: siX,
  instagram: siInstagram,
  facebook: siFacebook,
  youtube: siYoutube,

  stripe: siStripe,
  shopify: siShopify,
  quickbooks: siQuickbooks,
  xero: siXero,
  paypal: siPaypal,
  square: siSquare,

  figma: siFigma,

  'anthropic-api': siAnthropic,
  openai: { path: OPENAI_PATH, hex: '000000', title: 'OpenAI' },
  huggingface: siHuggingface,
  wandb: siWeightsandbiases,
  replicate: siReplicate,
  ollama: siOllama,
  elevenlabs: siElevenlabs,

  modelcontextprotocol: siModelcontextprotocol,
  context7: siModelcontextprotocol,

  cloudflare: siCloudflare,
  digitalocean: siDigitalocean,

  snowflake: siSnowflake,
  databricks: siDatabricks,
  postgresql: siPostgresql,
  mongodb: siMongodb,
  redis: siRedis,
  elasticsearch: siElasticsearch,

  dropbox: siDropbox,
  box: siBox,
};

function getIcon(id: string): SimpleIconData | null {
  return ICON_MAP[id.toLowerCase()] ?? null;
}

function normalizeLogoId(connectorId: string): string {
  return connectorId.toLowerCase().replace(/_/g, '-');
}

export function hasConnectorLogo(connectorId: string): boolean {
  return getIcon(normalizeLogoId(connectorId)) !== null;
}

const SIZE = {
  sm: { wrapper: 'h-8 w-8 rounded-lg', svg: 16, letters: 'text-xs' },
  md: { wrapper: 'h-9 w-9 rounded-lg', svg: 18, letters: 'text-xs' },
  lg: { wrapper: 'h-11 w-11 rounded-xl', svg: 22, letters: 'text-sm' },
  xl: { wrapper: 'h-16 w-16 rounded-xl', svg: 32, letters: 'text-lg' },
  '2xl': { wrapper: 'h-20 w-20 rounded-2xl', svg: 40, letters: 'text-xl' },
} as const;

export type ConnectorLogoSize = keyof typeof SIZE;

export interface ConnectorLogoProps {
  connectorId: string;
  fallbackGradient?: string;
  fallbackText?: string;
  size?: ConnectorLogoSize;
  className?: string;
}

export function ConnectorLogo({
  connectorId,
  fallbackGradient = 'bg-muted text-foreground',
  fallbackText,
  size = 'md',
  className,
}: ConnectorLogoProps) {
  const icon = getIcon(normalizeLogoId(connectorId));
  const { wrapper, svg, letters } = SIZE[size];

  if (icon) {
    return (
      <div
        className={cn(
          'flex shrink-0 items-center justify-center border border-border bg-card text-foreground',
          wrapper,
          className,
        )}
        aria-hidden="true"
      >
        <svg
          role="img"
          aria-label={`${icon.title} logo`}
          viewBox="0 0 24 24"
          width={svg}
          height={svg}
          style={{ fill: visibleMarkColor(icon.hex) ?? 'currentColor', flexShrink: 0 }}
        >
          <path d={icon.path} />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center font-semibold',
        fallbackGradient.includes('from-') && 'bg-gradient-to-br',
        fallbackGradient,
        letters,
        wrapper,
        className,
      )}
      aria-hidden="true"
    >
      {fallbackText ?? connectorId.slice(0, 2).toUpperCase()}
    </div>
  );
}
