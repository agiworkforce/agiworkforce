'use client';

import { useEffect, useRef } from 'react';
import type { DirectoryAdapter, DirectorySectionKey } from '@agiworkforce/ui';
import { DEFAULT_DIRECTORY_QUERY } from '../services/connectors-directory';

/**
 * The three kinds load only when their own panel mounts, so a pane that lists
 * all of them has to ask for each itself. Connectors are asked with the directory's
 * default query, the one that pins the account's own connections onto the first
 * page: a catalogue search left over from the directory would otherwise slice
 * the list of what the account has.
 */
export function usePluginsSections(
  adapter: DirectoryAdapter,
  gated: Partial<Record<DirectorySectionKey, boolean>>,
): void {
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;
  const skillsGated = gated.skills === true;
  const connectorsGated = gated.connectors === true;
  const pluginsGated = gated.plugins === true;
  useEffect(() => {
    if (!skillsGated) void adapterRef.current.loadSection?.('skills');
  }, [skillsGated]);
  useEffect(() => {
    if (!pluginsGated) void adapterRef.current.loadSection?.('plugins');
  }, [pluginsGated]);
  useEffect(() => {
    if (connectorsGated) return;
    const current = adapterRef.current;
    if (current.queryEntries) void current.queryEntries('connectors', DEFAULT_DIRECTORY_QUERY);
    else void current.loadSection?.('connectors');
  }, [connectorsGated]);
}
