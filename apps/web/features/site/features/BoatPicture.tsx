import type { CSSProperties } from 'react';

export interface BoatScene {
  ratio: readonly [number, number];
  birds?: boolean;
  moon?: boolean;
  dusk?: boolean;
}

const AREA = 330_000;

/**
 * The example picture: one flat scene drawn far beyond its frame, so a wider or taller shape shows
 * more of the same lake instead of cropping or stretching it.
 */
export function BoatPicture({
  scene,
  className,
  title,
}: {
  scene: BoatScene;
  className?: string;
  title: string;
}) {
  const [w, h] = scene.ratio;
  const width = Math.round(Math.sqrt((AREA * w) / h));
  const height = Math.round((width * h) / w);
  const c = scene.dusk
    ? {
        sky: '#fcd9bd',
        glow: '#fbbf8f',
        far: '#c98b8b',
        near: '#8c5a73',
        water: '#5b6fa0',
        band: '#7587b5',
        deep: '#43568a',
        boat: '#e4572e',
        fold: '#b93c1a',
        sail: '#ff7f51',
        reed: '#3b2f4a',
      }
    : {
        sky: '#dcebf7',
        glow: '#f3e3bf',
        far: '#a9c3cf',
        near: '#6f9a92',
        water: '#7fb0c8',
        band: '#a3cadb',
        deep: '#5b93b0',
        boat: '#ffffff',
        fold: '#cfdbe4',
        sail: '#eef4f8',
        reed: '#2f5d57',
      };
  return (
    <svg
      className={className}
      viewBox={`${-width / 2} ${-height * 0.56} ${width} ${height}`}
      role="img"
      aria-label={title}
      style={{ '--w': w, '--h': h } as CSSProperties}
    >
      <rect x="-900" y="-900" width="1800" height="1800" fill={c.sky} />
      <rect x="-900" y="-110" width="1800" height="150" fill={c.glow} />
      <g data-part="light">
        {scene.moon ? (
          <>
            <circle cx="150" cy="-150" r="46" fill="#f8f5e6" />
            <circle cx="170" cy="-162" r="40" fill={c.sky} />
          </>
        ) : (
          <circle cx="150" cy="-150" r="46" fill={scene.dusk ? '#f25f3a' : '#f2b84b'} />
        )}
      </g>
      {scene.birds ? (
        <g
          data-part="birds"
          fill="none"
          stroke={c.reed}
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-170-190q14-16 26 0 12-16 26 0M-100-222q12-14 22 0 10-14 22 0M-78-168q10-12 19 0 9-12 19 0" />
        </g>
      ) : null}
      <path
        fill={c.far}
        d="M-900 40v-60l130-50 110 26 140-74 120 62 100-30 130 44 90-26 150-66 120 58 110-28 140 60 160-50 130 74v60z"
      />
      <path
        fill={c.near}
        d="M-900 40v-26q120-40 240-14t210 4 190-6 160 8 190-10 230 2 200-18 280 30v30z"
      />
      <rect x="-900" y="38" width="1800" height="900" fill={c.water} />
      <g fill={c.band}>
        <path d="M-700 78h330a7 7 0 0 1 0 14h-330zM210 92h420a7 7 0 0 1 0 14H210a7 7 0 0 1 0-14zM-330 168h170a7 7 0 0 1 0 14h-170a7 7 0 0 1 0-14zM170 206h230a7 7 0 0 1 0 14H170a7 7 0 0 1 0-14zM-150 268h210a7 7 0 0 1 0 14h-210a7 7 0 0 1 0-14zM-520 240h150a7 7 0 0 1 0 14h-150a7 7 0 0 1 0-14z" />
      </g>
      <g data-part="boat">
        <path fill={c.deep} opacity="0.55" d="M-122 112h244l-44 34H-78zM-40 154h80l-40 40z" />
        <path fill={c.sail} d="M0-92 62 60H-62z" />
        <path fill={c.fold} d="M0-92 62 60H0z" />
        <path fill={c.boat} d="M-132 40 0 62l132-22-52 70H-80z" />
        <path fill={c.fold} d="M0 62 132 40 80 110H0z" />
      </g>
      <g
        fill="none"
        stroke={c.reed}
        strokeWidth="7"
        strokeLinecap="round"
        transform="translate(-300 96)"
      >
        <path d="M0 200Q-6 60-34-20M26 200Q24 70 34-40M52 200Q56 90 92 20M-30 200q-10-80-50-140" />
        <path strokeWidth="17" d="M34-52v-34M-38-32l-10-32" />
      </g>
      <g
        fill="none"
        stroke={c.reed}
        strokeWidth="7"
        strokeLinecap="round"
        transform="translate(560 150)"
      >
        <path d="M0 200Q-6 60-34-20M26 200Q24 70 34-40M52 200Q56 90 92 20" />
        <path strokeWidth="17" d="M34-52v-34" />
      </g>
    </svg>
  );
}
