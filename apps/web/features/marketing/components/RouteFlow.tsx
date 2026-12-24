import Link from 'next/link';
import { PROVIDERS_IN_ORDER } from '@agiworkforce/types';
import { ProviderMark, hasProviderMark } from '@agiworkforce/ui';
import { DrawOnView } from './motion/DrawOnView';
import { Container } from './system';
import { providerLabel } from './landing/landing-content';
import './route-flow.css';

const PROVIDERS = PROVIDERS_IN_ORDER.filter((id) => hasProviderMark(id)).map((id) => ({
  id,
  name: providerLabel(id),
}));

const SURFACES = ['Web', 'Desktop', 'Mobile', 'CLI', 'Chrome', 'VS Code'];

const W = 960;
const H = 520;
const HUB_X = W / 2;
const HUB_Y = H / 2;
const EDGE_X = 240;
const LANE_PAD = 34;
const HUB_HALO_R = 46;
const HUB_CORE_R = 30;
const HUB_GAP = 34;
const CURVE_OUT = 130;
const CURVE_IN = 150;
const MARK_SIZE = 16;

const STACK_W = 120;
const STACK_H = 220;
const STACK_X = STACK_W / 2;
const STACK_Y = STACK_H / 2;
const STACK_IN = `M ${STACK_X} 0 L ${STACK_X} ${STACK_Y - HUB_GAP}`;
const STACK_OUT = `M ${STACK_X} ${STACK_Y + HUB_GAP} L ${STACK_X} ${STACK_H}`;

function laneY(index: number, count: number): number {
  return LANE_PAD + (index * (H - LANE_PAD * 2)) / (count - 1);
}

function lanePosition(index: number, count: number): string {
  return `${(laneY(index, count) / H) * 100}%`;
}

function inPath(y: number): string {
  return `M ${EDGE_X} ${y} C ${EDGE_X + CURVE_OUT} ${y}, ${HUB_X - CURVE_IN} ${HUB_Y}, ${HUB_X - HUB_GAP} ${HUB_Y}`;
}

function outPath(y: number): string {
  return `M ${HUB_X + HUB_GAP} ${HUB_Y} C ${HUB_X + CURVE_IN} ${HUB_Y}, ${W - EDGE_X - CURVE_OUT} ${y}, ${W - EDGE_X} ${y}`;
}

function Hub({ x, y }: { x: number; y: number }) {
  return (
    <g className="agi-route-hub">
      <circle cx={x} cy={y} r={HUB_HALO_R} className="agi-route-hub-halo" />
      <circle cx={x} cy={y} r={HUB_CORE_R} className="agi-route-hub-core" />
      <image href="/agi-symbol.png" x={x - 22} y={y - 22} width={44} height={44} />
    </g>
  );
}

export function RouteFlow({
  title,
  lede,
  more,
}: {
  title: string;
  lede: string;
  more: { href: string; label: string };
}) {
  return (
    <section className="agi-home-router agi-ds-slab" aria-labelledby="agi-route-title">
      <Container>
        <div className="agi-home-router-head">
          <h2 id="agi-route-title" className="agi-ds-h2">
            {title}
          </h2>
          <div>
            <p className="agi-ds-prose">{lede}</p>
            <p>
              <Link href={more.href} className="agi-ds-link">
                {more.label}
              </Link>
            </p>
          </div>
        </div>

        <DrawOnView>
          <div
            className="agi-route"
            role="img"
            aria-label="Providers route through AGI to six surfaces"
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="agi-route-svg agi-route-svg--fan"
              aria-hidden="true"
            >
              {PROVIDERS.map((provider, i) => (
                <path
                  key={`in-${provider.id}`}
                  d={inPath(laneY(i, PROVIDERS.length))}
                  className="agi-route-path"
                  pathLength={1}
                />
              ))}
              {SURFACES.map((surface, i) => (
                <path
                  key={`out-${surface}`}
                  d={outPath(laneY(i, SURFACES.length))}
                  className="agi-route-path"
                  pathLength={1}
                />
              ))}
              <Hub x={HUB_X} y={HUB_Y} />
            </svg>

            <ul className="agi-route-col agi-route-col--in" aria-hidden="true">
              {PROVIDERS.map((provider, i) => (
                <li
                  key={provider.id}
                  className="agi-route-node"
                  style={{ top: lanePosition(i, PROVIDERS.length) }}
                >
                  <ProviderMark providerKey={provider.id} size={MARK_SIZE} />
                  {provider.name}
                </li>
              ))}
            </ul>

            <svg
              viewBox={`0 0 ${STACK_W} ${STACK_H}`}
              className="agi-route-svg agi-route-svg--stack"
              aria-hidden="true"
            >
              <path d={STACK_IN} className="agi-route-path" pathLength={1} />
              <path d={STACK_OUT} className="agi-route-path" pathLength={1} />
              <Hub x={STACK_X} y={STACK_Y} />
            </svg>

            <ul className="agi-route-col agi-route-col--out" aria-hidden="true">
              {SURFACES.map((surface, i) => (
                <li
                  key={surface}
                  className="agi-route-node"
                  style={{ top: lanePosition(i, SURFACES.length) }}
                >
                  {surface}
                </li>
              ))}
            </ul>
          </div>
        </DrawOnView>
      </Container>
    </section>
  );
}
