import 'server-only';

import firstPartyTargets from './directory/sources/first-party.json';
import { offeredConnectorIds } from './offered-connectors';

const NAMES: ReadonlyMap<string, string> = new Map(
  firstPartyTargets.map((target) => [target.connectorId, target.name]),
);

/**
 * The apps this deployment can connect right now, by name. The release registry
 * alone does not decide it: a connector also needs its provider app configured.
 */
export function offeredConnectorNames(): readonly string[] {
  return offeredConnectorIds()
    .flatMap((id) => NAMES.get(id) ?? [])
    .sort((a, b) => a.localeCompare(b));
}
