import { CATALOG_SCOPES } from '@/lib/catalog-scopes';
import {
  AVAILABLE_NOW_LABEL,
  BYOK_SURFACES,
  CLI_LOCAL_RUNTIMES,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';

const SURFACES = {
  Web: SURFACE_STATUS.web,
  CLI: SURFACE_STATUS.cli,
  Desktop: SURFACE_STATUS.desktop,
  Mobile: SURFACE_STATUS.mobile,
  'VS Code': SURFACE_STATUS.vscode,
} as const;

function listLiveSurfaces(candidates: readonly (keyof typeof SURFACES)[]): string {
  const live = candidates.filter((name) => SURFACES[name] === AVAILABLE_NOW_LABEL);
  if (live.length <= 1) return live[0] ?? 'Not shipped yet';
  if (live.length === 2) return `${live[0]} and ${live[1]}`;
  return `${live.slice(0, -1).join(', ')}, and ${live[live.length - 1]}`;
}

/** What the home page's receipt prints for each route, in the order local, your key, cloud. */
export const ROUTE_ROWS = [
  {
    label: 'Where it runs',
    values: [
      `Your hardware, through ${CLI_LOCAL_RUNTIMES.label} in the CLI`,
      `Your account at one of the ${CATALOG_SCOPES.byokProviders.text}, from one key list`,
      'Capacity we run. The router names the provider and model on the answer',
    ],
  },
  {
    label: 'What leaves the device',
    values: [
      'Nothing. Moving a session to another route is an explicit fork with a preview and a secret scan',
      'Your prompt and files, straight to your provider',
      'Your prompt and files, to the provider we route to',
    ],
  },
  {
    label: 'Who bills the usage',
    values: [
      'No one. There is no key and no account',
      'Your provider. We are not in the payment path',
      'Your plan, metered per turn',
    ],
  },
  {
    label: 'Surfaces today',
    values: [
      listLiveSurfaces(['CLI']),
      `${listLiveSurfaces(['CLI', 'VS Code'])}. ${BYOK_SURFACES.exclusion}`,
      `${listLiveSurfaces(['Web', 'Desktop', 'Mobile'])}. The free plan needs no card`,
    ],
  },
] as const;
