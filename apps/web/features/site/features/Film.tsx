import type { CSSProperties } from 'react';
import styles from './film.module.css';

/** Drawn, not generated: a paper boat going down a rain gutter while the camera moves in. */
export function Film({ along }: { along: number }) {
  return (
    <svg
      viewBox="0 0 1280 720"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={styles['film']}
      style={{ '--along': along } as CSSProperties}
    >
      <rect width="1280" height="720" fill="#24324a" />
      <g fill="#2d3d59">
        <path d="M0 40h190v70H0zM206 40h230v70H206zM452 40h230v70H452zM698 40h230v70H698zM944 40h336v70H944zM0 126h300v70H0zM316 126h230v70H316zM562 126h230v70H562zM808 126h230v70H808zM1054 126h226v70h-226zM0 212h190v70H0zM206 212h230v70H206zM452 212h230v70H452zM698 212h230v70H698zM944 212h336v70H944zM0 298h300v70H0zM316 298h230v70H316zM562 298h230v70H562zM808 298h230v70H808zM1054 298h226v70h-226z" />
      </g>
      <path fill="#f3c969" d="M880 0h150l-40 260H920z" opacity="0.18" />
      <g
        className={styles['rain']}
        stroke="#8fb3d9"
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.6"
      >
        <path d="M80 60l-14 60M210 140l-14 60M330 30l-14 60M470 170l-14 60M600 60l-14 60M740 190l-14 60M870 40l-14 60M1000 150l-14 60M1140 70l-14 60M1230 210l-14 60M150 270l-14 60M400 290l-14 60M680 300l-14 60M940 280l-14 60" />
      </g>
      <path fill="#7d8ea6" d="M0 372h1280v22H0z" />
      <path
        fill="#3f78b5"
        d="M0 430q80-22 160 0t160 0 160 0 160 0 160 0 160 0 160 0 160 0v180H0z"
      />
      <g className={styles['boat']}>
        <path fill="#e3ebf3" d="M0-128 74 10H-74z" />
        <path fill="#b9c8d8" d="M0-128 74 10H0z" />
        <path fill="#ffffff" d="M-142-14 0 14 142-14 92 66H-92z" />
        <path fill="#cbd8e5" d="M0 14 142-14 92 66H0z" />
      </g>
      <path
        fill="#5c97d1"
        d="M0 492q70-20 140 0t140 0 140 0 140 0 140 0 140 0 140 0 140 0 160 0v130H0z"
        opacity="0.92"
      />
      <path fill="#5f6f86" d="M0 590h1280v130H0z" />
      <path fill="#a9b7c9" d="M0 582h1280v26H0z" />
    </svg>
  );
}
