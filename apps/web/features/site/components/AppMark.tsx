import {
  siAirtable,
  siCloudflare,
  siDatadog,
  siGmail,
  siGooglecalendar,
  siGoogledrive,
  siLinear,
  siNotion,
  siSentry,
  siTodoist,
  type SimpleIcon,
} from 'simple-icons';
import { SELECTIVELY_RELEASED_CONNECTOR_IDS } from '@agiworkforce/types';
import FIRST_PARTY from '@/lib/connectors/directory/sources/first-party.json';

type ReleasedApp = (typeof SELECTIVELY_RELEASED_CONNECTOR_IDS)[number];

const MARKS: Partial<Record<ReleasedApp, SimpleIcon>> = {
  airtable: siAirtable,
  cloudflare: siCloudflare,
  datadog: siDatadog,
  gmail: siGmail,
  'google-calendar': siGooglecalendar,
  'google-drive': siGoogledrive,
  linear: siLinear,
  notion: siNotion,
  sentry: siSentry,
  todoist: siTodoist,
};

/** Apps that connect today and have an official mark to show, with the server that answers for them. */
export const CONNECTED_APPS = SELECTIVELY_RELEASED_CONNECTOR_IDS.flatMap((id) => {
  const mark = MARKS[id];
  const server = FIRST_PARTY.find((entry) => entry.connectorId === id);
  return mark ? [{ id, name: server?.name ?? mark.title, mark, server: server ?? null }] : [];
});

/** Perceived lightness from 0 to 1, so a logo too dark for a dark page takes the ink there. */
const DIM_BELOW = 0.42;

function lightness(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  );
  return 0.299 * red + 0.587 * green + 0.114 * blue;
}

export function AppMark({ mark, size = 16 }: { mark: SimpleIcon; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="s-app-mark"
      data-dim={lightness(mark.hex) < DIM_BELOW || undefined}
      aria-hidden="true"
    >
      <path d={mark.path} fill={`#${mark.hex}`} />
    </svg>
  );
}
