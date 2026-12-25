'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Code2,
  Globe,
  Plus,
  Monitor,
  PanelRight,
  Smartphone,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { NAV_GROUPS, WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { Arrow } from '@/features/site/components/Action';
import { AppBoard, type BoardRow } from '@/features/site/apps/download/AppBoard';
import styles from '@/features/site/apps/download/download.module.css';
import { PublicWaitlistForm } from '@/features/marketing/components/PublicWaitlistForm';
import { SUPPORTED_BROWSERS } from '@/lib/browser-support';
import {
  AVAILABLE_NOW_LABEL,
  NOTIFY_CTA,
  NOTIFY_FORM_ID,
  SURFACE_IDS,
  SURFACE_NAMES,
  SURFACE_PLATFORMS,
  SURFACE_STATUS,
  isReleased,
  joinSurfaceNames,
  surfaceCta,
  type SurfaceId,
  type SurfaceStatusMap,
} from '@/lib/surface-status';
import { ARCHITECTURE_LABELS, macDownloadHref, useDesktopRelease } from './use-desktop-release';
import { CLI_PLATFORM_LABELS, useCliRelease, type CliAvailability } from './use-cli-release';
import type { MacArchitecture } from './detect-architecture';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const DESKTOP_APP_PATH = `/Applications/${PRODUCT_NAMES.desktop}.app`;

const SURFACE_HREFS: Record<SurfaceId, string> = {
  web: '/web',
  desktop: '/desktop',
  cli: '/cli',
  mobile: '/mobile',
  vscode: '/vscode-extension',
  chrome: '/chrome-extension',
};

const SURFACE_ANCHORS: Partial<Record<SurfaceId, string>> = {
  desktop: 'desktop-downloads',
  cli: 'cli-downloads',
};

const SURFACE_ICONS: Record<SurfaceId, LucideIcon> = {
  web: Globe,
  desktop: Monitor,
  cli: SquareTerminal,
  mobile: Smartphone,
  vscode: Code2,
  chrome: PanelRight,
};

const OTHER_MAC: Record<MacArchitecture, string> = {
  arm64: 'a Mac with Apple silicon',
  x64: 'an Intel Mac',
};

const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

function surfaceNav(surface: SurfaceId) {
  const item = NAV_ITEMS.find((entry) => entry.href === SURFACE_HREFS[surface]);
  return { name: item?.label ?? SURFACE_NAMES[surface], description: item?.description };
}

const BROWSER_LIST = joinSurfaceNames(SUPPORTED_BROWSERS);

const NOTIFY_SURFACES = SURFACE_IDS.filter(
  (surface) => surface !== 'web' && surfaceCta(surface) === NOTIFY_CTA,
);

function platformLine(surface: SurfaceId): string {
  return surface === 'web' ? BROWSER_LIST : joinSurfaceNames(SURFACE_PLATFORMS[surface]);
}

function otherArchitecture(
  offered: readonly MacArchitecture[],
  recommended: MacArchitecture,
): MacArchitecture | undefined {
  return offered.find((architecture) => architecture !== recommended);
}

const HERO_ID = 'agi-download-hero-title';

function WebHero() {
  const unreleased = SURFACE_IDS.filter((surface) => !isReleased(surface)).map(
    (surface) => SURFACE_NAMES[surface],
  );
  return (
    <HeroFrame
      status={`${surfaceNav('web').name} is ${SURFACE_STATUS.web.toLowerCase()}`}
      title="Use AGI today, in your browser"
      actions={
        <>
          <Link href={WEB_ENTRY_HREF} className="s-btn">
            Open {PRODUCT_NAMES.chat}
            <Arrow />
          </Link>
          {NOTIFY_SURFACES.length > 0 ? (
            <a href={`#${NOTIFY_FORM_ID}`} className="s-btn" data-kind="line">
              Get notified about the apps
            </a>
          ) : null}
        </>
      }
    >
      <p className="s-lead">
        Chat, projects and artifacts work in any current browser, with nothing to install.
        {unreleased.length > 0 ? ` The ${joinSurfaceNames(unreleased)} apps are on their way.` : ''}
      </p>
      <p className={styles['fine']}>Works in current {BROWSER_LIST}.</p>
    </HeroFrame>
  );
}

function MacHero({
  version,
  offered,
  recommended,
  detected,
}: {
  version: string;
  offered: MacArchitecture[];
  recommended: MacArchitecture;
  detected: MacArchitecture | 'unknown';
}) {
  const other = otherArchitecture(offered, recommended);
  return (
    <HeroFrame
      status={`${surfaceNav('desktop').name} for Mac is available · version ${version}`}
      title={`${PRODUCT_NAMES.desktop} for Mac`}
      actions={
        <>
          <a
            href={macDownloadHref(recommended, version)}
            className="s-btn"
            aria-describedby="agi-download-arch"
          >
            Download for Mac
          </a>
          <Link href={WEB_ENTRY_HREF} className="s-btn" data-kind="line">
            Open {PRODUCT_NAMES.chat}
          </Link>
        </>
      }
    >
      <p className="s-lead">
        {surfaceNav('desktop').description}. One signed and notarized installer for each Mac
        processor.
      </p>
      <p className={styles['fine']} id="agi-download-arch">
        {detected === recommended
          ? `Detected: ${ARCHITECTURE_LABELS[recommended]}.`
          : detected === 'unknown'
            ? `This is the ${ARCHITECTURE_LABELS[recommended]} version. Apple menu, then About This Mac, names your processor.`
            : `This release is published for ${ARCHITECTURE_LABELS[recommended]} only.`}
        {other ? (
          <>
            {` On ${OTHER_MAC[other]}? `}
            <a href={macDownloadHref(other, version)} className={`s-link ${styles['other']}`}>
              Download the {ARCHITECTURE_LABELS[other]} version
            </a>
            .
          </>
        ) : null}
      </p>
    </HeroFrame>
  );
}

function HeroFrame({
  status,
  title,
  actions,
  children,
}: {
  status: string;
  title: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`s-wrap ${styles['hero']}`} aria-labelledby={HERO_ID}>
      <p className={`s-arrive ${styles['status']}`}>{status}</p>
      <h1 className="s-hero s-arrive" id={HERO_ID}>
        {title}
      </h1>
      <div className={`s-arrive ${styles['lead']}`}>
        <div>{children}</div>
        <div className="s-actions">{actions}</div>
      </div>
    </section>
  );
}

function CliArchives({ availability }: { availability: CliAvailability }) {
  if (availability.state !== 'available') return null;
  return (
    <>
      <span>Version {availability.version}</span>
      <ul className={styles['archives']} aria-label="CLI archives">
        {availability.downloads.map((download) => (
          <li key={download.platform}>
            <a
              href={download.downloadUrl}
              className="s-chip"
              rel="noreferrer"
              aria-label={`Download ${CLI_PLATFORM_LABELS[download.platform]} (${download.assetName})`}
            >
              {CLI_PLATFORM_LABELS[download.platform]}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="s-btn" data-kind="line" data-size="small" onClick={onClick}>
      Retry release check
    </button>
  );
}

export function DownloadSurfaces({ windows }: { windows: Record<SurfaceId, ReactNode> }) {
  const desktop = useDesktopRelease();
  const cli = useCliRelease();
  const desktopRelease =
    desktop.availability.state === 'available' && desktop.recommended
      ? { version: desktop.availability.version, recommended: desktop.recommended }
      : null;

  const statuses: SurfaceStatusMap = {
    ...SURFACE_STATUS,
    ...(desktopRelease ? { desktop: AVAILABLE_NOW_LABEL } : {}),
    ...(cli.availability.state === 'available' ? { cli: AVAILABLE_NOW_LABEL } : {}),
  };

  function actionFor(surface: SurfaceId): ReactNode {
    if (surface === 'web') {
      return (
        <Link href={WEB_ENTRY_HREF} className="s-btn" data-size="small">
          Open {PRODUCT_NAMES.chat}
        </Link>
      );
    }
    if (surface === 'desktop') {
      if (desktopRelease) {
        return (
          <a
            href={macDownloadHref(desktopRelease.recommended, desktopRelease.version)}
            className="s-btn"
            data-size="small"
          >
            Download for Mac
          </a>
        );
      }
      return desktop.availability.state === 'error' ? (
        <RetryButton onClick={desktop.retry} />
      ) : null;
    }
    if (surface === 'cli') {
      return cli.availability.state === 'error' ? (
        <RetryButton onClick={cli.retry} />
      ) : (
        <Link href={SURFACE_HREFS.cli} className="s-btn" data-kind="line" data-size="small">
          Install command
        </Link>
      );
    }
    const cta = surfaceCta(surface, statuses);
    return cta === NOTIFY_CTA ? (
      <a
        href={`#${NOTIFY_FORM_ID}`}
        className="s-btn"
        data-kind="line"
        data-size="small"
        aria-label={`${cta.label} about ${surfaceNav(surface).name}`}
      >
        {cta.label}
      </a>
    ) : (
      <Link href={cta.href} className="s-btn" data-kind="line" data-size="small">
        {cta.label}
      </Link>
    );
  }

  const notices: Partial<Record<SurfaceId, string>> = {
    ...(desktop.availability.state === 'error'
      ? { desktop: 'We could not check for a Desktop release.' }
      : {}),
    ...(cli.availability.state === 'error' ? { cli: 'We could not verify the CLI archives.' } : {}),
  };

  const rows = SURFACE_IDS.map((surface): BoardRow => {
    const nav = surfaceNav(surface);
    return {
      surface,
      anchor: SURFACE_ANCHORS[surface],
      icon: SURFACE_ICONS[surface],
      name: nav.name,
      platforms: platformLine(surface),
      status: statuses[surface],
      description: nav.description,
      about: { href: SURFACE_HREFS[surface], label: `More about ${nav.name}` },
      action: actionFor(surface),
      notice: notices[surface],
      extra: surface === 'cli' ? <CliArchives availability={cli.availability} /> : null,
    };
  });

  const installer =
    desktopRelease &&
    (desktop.checksums.find((checksum) => checksum.architecture === desktopRelease.recommended)
      ?.name ??
      `AGI-Cloud-${desktopRelease.version}-${desktopRelease.recommended}.dmg`);

  return (
    <>
      {desktopRelease ? (
        <MacHero
          version={desktopRelease.version}
          offered={desktop.offered}
          recommended={desktopRelease.recommended}
          detected={desktop.detected}
        />
      ) : (
        <WebHero />
      )}

      <AppBoard
        id="agi-download-apps-title"
        title="Every way to use AGI"
        lead="One account works across all of them."
        rows={rows}
        windows={windows}
        leading={desktopRelease ? 'desktop' : 'web'}
      />

      {NOTIFY_SURFACES.length > 0 ? (
        <div className="s-mist s-chapter">
          <section
            id={NOTIFY_FORM_ID}
            aria-labelledby="agi-download-notify-title"
            className={`s-wrap ${styles['notify']}`}
          >
            <div>
              <h2 className="s-h1" id="agi-download-notify-title">
                Hear when an app is ready
              </h2>
              <p className="s-copy" data-notify-lead="">
                Leave your email and we will write when{' '}
                {joinSurfaceNames(NOTIFY_SURFACES.map((surface) => surfaceNav(surface).name))}{' '}
                {NOTIFY_SURFACES.length > 1 ? 'have' : 'has'} a verified installer, and for nothing
                else.
              </p>
            </div>
            <PublicWaitlistForm source="other" ctaLabel={NOTIFY_CTA.label} />
          </section>
        </div>
      ) : null}

      {desktopRelease ? (
        <section
          id="verify"
          aria-labelledby="agi-download-verify-title"
          className={`s-wrap ${styles['verify']}`}
        >
          <details className="s-fold">
            <summary>
              <span className="s-h3" id="agi-download-verify-title">
                Verify your download
              </span>
              <span className={styles['verifyHint']}>Checksums, signature and notarization</span>
              <Plus aria-hidden="true" strokeWidth={1.5} />
            </summary>
            <div className={`s-fold-body ${styles['verifyBody']}`}>
              <p>Compare the file you downloaded with the SHA-256 the release run published.</p>
              <pre>{`shasum -a 256 ~/Downloads/${installer}`}</pre>
              {desktop.checksums.length > 0 ? (
                <ul className={styles['sums']} aria-label="Installer checksums">
                  {desktop.checksums.map((checksum) => (
                    <li key={checksum.name}>
                      <span>{checksum.name}</span>
                      <code>{checksum.sha256}</code>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p>
                Once the app is in Applications, check that it carries our signature and that
                Apple&apos;s notarization ticket is attached.
              </p>
              <pre>{`codesign -dv --verbose=4 "${DESKTOP_APP_PATH}"\nxcrun stapler validate ~/Downloads/${installer}`}</pre>
            </div>
          </details>
        </section>
      ) : null}
    </>
  );
}
