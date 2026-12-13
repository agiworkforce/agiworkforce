import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { readCurve, type Easing } from './reveal-curve';

type Shape = 'sliver' | 'square' | 'dot' | 'curl';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  delay: number;
  life: number;
  rotation: number;
  spin: number;
  tumble: number;
  tumbleSpeed: number;
  sway: number;
  swaySpeed: number;
  swayForce: number;
  drag: number;
  size: number;
  shape: Shape;
  color: string;
}

const BURST = {
  seed: 20261213,
  particles: 112,
  compactParticles: 80,
  compactWidth: 720,
  compactReach: 0.62,
  /** On a phone the title sits close under the mark, so pieces live shorter and fade sooner. */
  compactLife: 0.7,
  compactFadeFrom: 0.3,
  gravity: 1150,
  liftRoom: 143,
  maxStepSeconds: 0.034,
  fadeFrom: 0.45,
  pixelRatioLimit: 2,
} as const;

const NEUTRAL_PROPERTIES = ['--agi-ink', '--agi-ink-2', '--agi-ink-3'] as const;
const SAMPLE_SIZE = 32;

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Three blues from the mark itself: its dark, middle and light ribbon tones. */
function sampleMarkSwatches(image: HTMLImageElement | null): string[] {
  if (!image?.complete || !image.naturalWidth) return [];
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return [];
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
    const colours: Array<{ rgb: string; light: number }> = [];
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3]! < 250) continue;
      const [r, g, b] = [pixels[index]!, pixels[index + 1]!, pixels[index + 2]!];
      colours.push({ rgb: `rgb(${r}, ${g}, ${b})`, light: 0.2126 * r + 0.7152 * g + 0.0722 * b });
    }
    if (colours.length === 0) return [];
    colours.sort((a, b) => a.light - b.light);
    return [0.2, 0.5, 0.85].map((share) => colours[Math.floor(share * (colours.length - 1))]!.rgb);
  } catch {
    return [];
  }
}

function themeNeutrals(root: Element): string[] {
  const style = getComputedStyle(root);
  return NEUTRAL_PROPERTIES.map((name) => style.getPropertyValue(name).trim()).filter(Boolean);
}

function drawParticle(context: CanvasRenderingContext2D, particle: Particle, alpha: number) {
  context.save();
  context.globalAlpha = alpha;
  context.translate(particle.x, particle.y);
  context.rotate(particle.rotation);
  context.fillStyle = particle.color;
  context.strokeStyle = particle.color;
  const s = particle.size;
  if (particle.shape === 'dot') {
    context.beginPath();
    context.arc(0, 0, 2.4 * s, 0, Math.PI * 2);
    context.fill();
  } else if (particle.shape === 'curl') {
    context.lineWidth = 2 * s;
    context.lineCap = 'round';
    context.beginPath();
    context.arc(0, 0, 6 * s, 0, Math.PI * (0.7 + 0.25 * Math.sin(particle.tumble)));
    context.stroke();
  } else {
    context.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(particle.tumble)));
    if (particle.shape === 'sliver') context.fillRect(-1.75 * s, -5.5 * s, 3.5 * s, 11 * s);
    else context.fillRect(-3 * s, -3 * s, 6 * s, 6 * s);
  }
  context.restore();
}

/**
 * One seeded burst thrown in two wings from under the mark's ribbon, drawn on
 * a canvas behind the text that takes no pointer events and clears itself.
 */
export function useConfettiBurst({
  canvasRef,
  rootRef,
  originRef,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  rootRef: RefObject<HTMLElement | null>;
  originRef: RefObject<HTMLElement | null>;
}): () => void {
  const frameRef = useRef(0);

  const stop = useCallback(() => {
    if (!frameRef.current) return;
    cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    const canvas = canvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }, [canvasRef]);

  useEffect(() => stop, [stop]);

  return useCallback(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    const origin = originRef.current;
    if (!canvas || !root || !origin) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    cancelAnimationFrame(frameRef.current);

    const ratio = Math.min(window.devicePixelRatio || 1, BURST.pixelRatioLimit);
    const rootBounds = root.getBoundingClientRect();
    canvas.width = Math.round(rootBounds.width * ratio);
    canvas.height = Math.round(rootBounds.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const markBounds = origin.getBoundingClientRect();
    const originX = markBounds.left + markBounds.width / 2 - rootBounds.left;
    const originY = markBounds.top + markBounds.height * 0.56 - rootBounds.top;
    const compact = rootBounds.width < BURST.compactWidth;
    const reach = compact ? BURST.compactReach : 1;
    const swatches = sampleMarkSwatches(origin.querySelector('img'));
    const palette = [...swatches, ...swatches, ...themeNeutrals(root)];
    if (palette.length === 0) return;
    const fade: Easing = readCurve(root, '--curve-reveal');
    const lift = Math.min(1, Math.max(0.3, (originY - 8) / (BURST.liftRoom * reach)));
    const random = seeded(BURST.seed);

    const particles: Particle[] = Array.from(
      { length: compact ? BURST.compactParticles : BURST.particles },
      () => {
        const side = random() < 0.5 ? -1 : 1;
        const offset = random() < 0.78 ? side * (0.42 + random() * 1.25) : (random() - 0.5) * 0.8;
        const angle = -Math.PI / 2 + offset;
        const speed = (380 + random() * 760) * reach;
        const shape = random();
        return {
          x: originX + Math.cos(angle) * markBounds.width * (0.3 + random() * 0.12),
          y: originY + Math.sin(angle) * markBounds.height * (0.3 + random() * 0.12),
          vx: Math.cos(angle) * speed,
          vy: (Math.sin(angle) * speed * 0.7 - 90 * reach) * lift,
          delay: random() * 70,
          life: (780 + random() * 420) * (compact ? BURST.compactLife : 1),
          rotation: random() * Math.PI * 2,
          spin: (random() - 0.5) * 9,
          tumble: random() * Math.PI * 2,
          tumbleSpeed: 5 + random() * 8,
          sway: random() * Math.PI * 2,
          swaySpeed: 3 + random() * 3,
          swayForce: 30 + random() * 70,
          drag: 2.2 + random() * 1.2,
          size: 0.62 + random() * 0.6,
          shape: shape < 0.38 ? 'sliver' : shape < 0.62 ? 'square' : shape < 0.82 ? 'dot' : 'curl',
          color: palette[Math.floor(random() * palette.length)]!,
        };
      },
    );

    const start = performance.now();
    let previous = start;
    const frame = (now: number) => {
      const dt = Math.min(BURST.maxStepSeconds, (now - previous) / 1000);
      previous = now;
      const elapsed = now - start;
      context.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const particle of particles) {
        const age = elapsed - particle.delay;
        if (age < 0) {
          alive = true;
          continue;
        }
        if (age > particle.life) continue;
        alive = true;
        const damping = Math.exp(-particle.drag * dt);
        particle.vx =
          particle.vx * damping +
          Math.sin(particle.sway + age * 0.001 * particle.swaySpeed) * particle.swayForce * dt;
        particle.vy = particle.vy * damping + BURST.gravity * dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.rotation += particle.spin * dt;
        particle.tumble += particle.tumbleSpeed * dt;
        const fadeFrom = particle.life * (compact ? BURST.compactFadeFrom : BURST.fadeFrom);
        const alpha = age < fadeFrom ? 1 : 1 - fade((age - fadeFrom) / (particle.life - fadeFrom));
        drawParticle(context, particle, alpha);
      }
      frameRef.current = alive ? requestAnimationFrame(frame) : 0;
      if (!alive) context.clearRect(0, 0, canvas.width, canvas.height);
    };
    frameRef.current = requestAnimationFrame(frame);
  }, [canvasRef, rootRef, originRef]);
}
