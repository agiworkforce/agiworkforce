'use client';

import Link from 'next/link';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import type { ReactNode } from 'react';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { COMING_SOON_LABEL } from '@/lib/surface-status';
import type { DetectedArchitecture, MacArchitecture } from './detect-architecture';
import { ARCHITECTURE_LABELS, macDownloadHref, useDesktopRelease } from './use-desktop-release';
import styles from './desktop-availability.module.css';

const INSTALL_STEPS: readonly string[] = [
  'Download the installer for your Mac. The buttons above appear only for an architecture this release actually publishes.',
  'Check the file against the published SHA-256 below with shasum -a 256, and compare the two strings before you open anything.',
  `Open the .dmg and drag ${PRODUCT_NAMES.desktop} into your Applications folder. Installing anywhere else leaves updates unable to find the app.`,
  'Launch it from Applications. macOS verifies the notarization ticket on first launch, so no Gatekeeper override is needed.',
  'Sign in with the same account you use on the web. Nothing installs or updates on its own.',
];

const UNAVAILABLE_PLATFORMS: readonly { platform: string; detail: string }[] = [
  {
    platform: 'Windows',
    detail: 'Windows installer not published. No release date is available for it.',
  },
  {
    platform: 'Linux',
    detail: 'Linux installer not published. No release date is available for it.',
  },
];

function Alternatives() {
  return (
    <span className={styles['links']}>
      <Link href={WEB_ENTRY_HREF}>Use {PRODUCT_NAMES.chat}</Link>
      <Link href="/cli">See CLI availability</Link>
    </span>
  );
}

function DownloadButton({
  architecture,
  version,
  detected,
}: {
  architecture: MacArchitecture;
  version: string;
  detected: DetectedArchitecture;
}) {
  const recommended = detected === architecture;
  return (
    <a
      href={macDownloadHref(architecture, version)}
      className="s-btn"
      data-kind={recommended ? 'solid' : 'line'}
      aria-describedby={recommended ? 'desktop-arch-detected' : undefined}
    >
      Download for {ARCHITECTURE_LABELS[architecture]}
      {recommended ? ' (this Mac)' : ''}
    </a>
  );
}

export function DesktopDownloadAvailability({ children }: { children?: ReactNode }) {
  const { availability, offered, checksums: shownChecksums, detected, retry } = useDesktopRelease();

  return (
    <section
      id="desktop-downloads"
      aria-labelledby="desktop-downloads-title"
      className="s-wrap s-chapter"
    >
      <div className={styles['intro']}>
        <h2 id="desktop-downloads-title" className={`s-h1 ${styles['title']}`}>
          {PRODUCT_NAMES.desktop} installer availability
        </h2>
        <div className="s-copy">
          <p>
            The public {PRODUCT_NAMES.desktop} release channel targets one signed and notarized
            macOS installer per architecture. Windows and Linux installers have not been published,
            and no release date is available for them.
          </p>
          {children}
        </div>
      </div>

      <ul className={styles['platforms']} aria-label={`${PRODUCT_NAMES.desktop} platforms`}>
        <li className={styles['platform']}>
          <span className={styles['name']}>macOS</span>
          {availability.state === 'loading' && (
            <span
              role="status"
              aria-label={`Checking ${PRODUCT_NAMES.desktop} downloads`}
              aria-live="polite"
              aria-busy="true"
              className={styles['waiting']}
            >
              Checking the release channel…
            </span>
          )}
          {availability.state === 'available' && (
            <span className={styles['ready']}>
              <span className="s-soft">Signed and notarized · version {availability.version}</span>
              <span className="s-actions">
                {offered.map((architecture) => (
                  <DownloadButton
                    key={architecture}
                    architecture={architecture}
                    version={availability.version}
                    detected={detected}
                  />
                ))}
              </span>
              <span className="s-small s-soft" id="desktop-arch-detected">
                {detected === 'unknown'
                  ? 'We could not read this machine’s processor from the browser, so both installers are offered. Apple menu, then About This Mac, names yours.'
                  : `This browser reports ${ARCHITECTURE_LABELS[detected]}. The other installer stays available if that is wrong.`}
              </span>
            </span>
          )}
          {availability.state === 'empty' && (
            <span
              role="status"
              aria-label={`${PRODUCT_NAMES.desktop} downloads unavailable`}
              aria-live="polite"
              className={styles['state']}
            >
              <span>
                <strong>{COMING_SOON_LABEL}.</strong> No signed {PRODUCT_NAMES.desktop} installer is
                available right now.
              </span>
              <Alternatives />
            </span>
          )}
          {availability.state === 'error' && (
            <span role="alert" className={styles['state']}>
              <span>We could not verify the {PRODUCT_NAMES.desktop} installer.</span>
              <button type="button" className="s-btn" data-size="small" onClick={retry}>
                Retry release check
              </button>
              <Alternatives />
            </span>
          )}
        </li>

        {UNAVAILABLE_PLATFORMS.map((row) => (
          <li className={styles['platform']} key={row.platform}>
            <span className={styles['name']}>{row.platform}</span>
            <span
              role="status"
              aria-label={`${row.platform} downloads unavailable`}
              aria-live="polite"
            >
              {row.detail}
            </span>
          </li>
        ))}
      </ul>

      {shownChecksums.length > 0 || availability.state === 'available' ? (
        <div className={styles['after']}>
          {availability.state === 'available' && (
            <div>
              <h3 className="s-h3">Install it</h3>
              <ol
                className={styles['steps']}
                aria-label={`Install ${PRODUCT_NAMES.desktop} on macOS`}
              >
                {INSTALL_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}
          {shownChecksums.length > 0 && (
            <div>
              <h3 className="s-h3">Published checksums</h3>
              <p className="s-small">
                Run <code className="s-mono">shasum -a 256</code> against the file you downloaded
                and compare it with the SHA-256 the release run published for it.
              </p>
              <ul className={styles['sums']} aria-label="Installer checksums">
                {shownChecksums.map((checksum) => (
                  <li key={checksum.name}>
                    <span>{checksum.name}</span>
                    <code>{checksum.sha256}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
