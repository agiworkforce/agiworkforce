import { execFile } from 'node:child_process';
import { readdir, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { ComputerUseRefused, computerUseSupport, requireAvailable } from './computerUseService';

const LOOKUP_TIMEOUT_MS = 5_000;
const BUNDLE_ID_PATTERN = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const BUNDLE_ID_CHARACTERS = /^[A-Za-z0-9.-]+$/;
const APP_SUFFIX = '.app';
const CORE_SERVICES = '/System/Library/CoreServices';
const FINDER_PATH = path.join(CORE_SERVICES, 'Finder.app');
/** Where `/Applications/Safari.app` and its link siblings really live. */
const SYSTEM_CRYPTEX_APPLICATIONS = '/System/Cryptexes/App/System/Applications';
const LISTING_CONCURRENCY = 8;

export interface InstalledApplication {
  name: string;
  bundleId: string;
  path: string;
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: LOOKUP_TIMEOUT_MS }, (error, stdout) => {
      if (error) reject(error);
      else resolve(String(stdout));
    });
  });
}

function applicationFolders(): string[] {
  return [
    '/Applications',
    '/Applications/Utilities',
    '/System/Applications',
    '/System/Applications/Utilities',
    CORE_SERVICES,
    path.join(os.homedir(), 'Applications'),
  ];
}

function notInstalled(application: string): ComputerUseRefused {
  return new ComputerUseRefused(
    'failed',
    `No app called "${application}" is installed on this computer. Use the name it has in Applications, or its bundle id.`,
  );
}

async function bundleIdAt(appPath: string): Promise<string | null> {
  try {
    const bundleId = (
      await run('/usr/bin/plutil', [
        '-extract',
        'CFBundleIdentifier',
        'raw',
        '-o',
        '-',
        path.join(appPath, 'Contents', 'Info.plist'),
      ])
    ).trim();
    return BUNDLE_ID_CHARACTERS.test(bundleId) ? bundleId : null;
  } catch {
    return null;
  }
}

async function pathByName(name: string): Promise<string | null> {
  const wanted = `${name}${APP_SUFFIX}`.toLowerCase();
  for (const folder of applicationFolders()) {
    let entries: string[];
    try {
      entries = await readdir(folder);
    } catch {
      continue;
    }
    const match = entries.find((entry) => entry.toLowerCase() === wanted);
    if (match) return path.join(folder, match);
  }
  return null;
}

async function bundlesIn(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder))
      .filter((entry) => entry.endsWith(APP_SUFFIX))
      .map((entry) => path.join(folder, entry));
  } catch {
    return [];
  }
}

async function inBatches<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
  done: (results: readonly R[]) => boolean = () => false,
): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(work))));
    if (done(results)) break;
  }
  return results;
}

/**
 * Every bundle in the application folders, and Finder. CoreServices holds
 * system helpers nobody picks by name, so only Finder is read from it.
 */
async function installedBundlePaths(): Promise<string[]> {
  const folders = applicationFolders().filter((folder) => folder !== CORE_SERVICES);
  return [...(await Promise.all(folders.map(bundlesIn))).flat(), FINDER_PATH];
}

/**
 * The first bundle in the application folders that carries `bundleId`. A
 * search of the whole disk would accept a bundle in a cloned repository or
 * any other folder a program can write, and launch it outside every sandbox.
 */
async function pathByBundleId(bundleId: string): Promise<string | null> {
  const paths = await installedBundlePaths();
  const ids = await inBatches(paths, LISTING_CONCURRENCY, bundleIdAt, (found) =>
    found.includes(bundleId),
  );
  const index = ids.indexOf(bundleId);
  return index === -1 ? null : (paths[index] ?? null);
}

/**
 * Whether the bundle at `appPath`, with every link on the way followed, sits
 * directly in an application folder or in the system cryptex
 * `/Applications/Safari.app` links into. A link in Applications that leads
 * into a project folder is not an installed app.
 */
async function isInstalledBundle(appPath: string): Promise<boolean> {
  const real = await realpath(appPath).catch(() => null);
  if (real === null) return false;
  const locations = await Promise.all(
    [...applicationFolders(), SYSTEM_CRYPTEX_APPLICATIONS].map((folder) =>
      realpath(folder).catch(() => folder),
    ),
  );
  return locations.includes(path.dirname(real));
}

function ownBundlePath(): string {
  return path.resolve(process.execPath, '..', '..', '..');
}

/**
 * The installed app a step names, resolved before anything is asked or opened,
 * so the permission prompt and the launch both name the same bundle.
 */
export async function findInstalledApplication(application: string): Promise<InstalledApplication> {
  requireAvailable();
  const byBundleId = BUNDLE_ID_PATTERN.test(application) ? await pathByBundleId(application) : null;
  const appPath = byBundleId ?? (await pathByName(application));
  if (!appPath || !(await isInstalledBundle(appPath))) throw notInstalled(application);
  const bundleId = await bundleIdAt(appPath);
  if (!bundleId) throw notInstalled(application);
  const own = ownBundlePath();
  if (appPath === own || bundleId === (await bundleIdAt(own))) {
    throw new ComputerUseRefused(
      'failed',
      `That is ${PRODUCT_NAMES.desktop} itself, which AGI does not open or control. Name the app you want to work in.`,
    );
  }
  return { name: path.basename(appPath, APP_SUFFIX), bundleId, path: appPath };
}

export async function launchApplication(target: InstalledApplication): Promise<true> {
  requireAvailable();
  try {
    await run('/usr/bin/open', ['-a', target.path]);
  } catch {
    throw new ComputerUseRefused('failed', `${target.name} did not open.`);
  }
  return true;
}

export async function listInstalledApplications(): Promise<InstalledApplication[]> {
  const support = computerUseSupport();
  if (!support.supported) throw new ComputerUseRefused('unsupported', support.reason);
  const paths = await installedBundlePaths();
  const ownPath = ownBundlePath();
  const ownBundleId = await bundleIdAt(ownPath);
  const found = await inBatches(paths, LISTING_CONCURRENCY, async (appPath) => {
    if (appPath === ownPath) return null;
    const bundleId = await bundleIdAt(appPath);
    if (!bundleId || bundleId === ownBundleId) return null;
    return { name: path.basename(appPath, APP_SUFFIX), bundleId, path: appPath };
  });
  const byBundleId = new Map<string, InstalledApplication>();
  for (const application of found) {
    if (application && !byBundleId.has(application.bundleId)) {
      byBundleId.set(application.bundleId, application);
    }
  }
  return [...byBundleId.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}
