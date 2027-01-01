import type { Rgb } from '../../types';
import { css } from './color';
import { clamp, evenly, type Pt, type Shape } from './geometry';
import { between, createWander, type Rng } from './random';

type Painter = CanvasRenderingContext2D;

/** Lines per fill. One huge path is as slow as a fill for every line. */
const BATCH = 24;

interface StrokeStyle {
  color: Rgb;
  alpha?: number;
  /** Thickness at the start, the middle and the end, as a share of the width. */
  taper?: readonly [start: number, middle: number, end: number];
  /** How far the line wanders from its path, in drawing units. */
  wobble?: number;
}

/**
 * Draws in the units of the current transform: 200 units are one face width.
 * Lines are filled ribbons, never canvas strokes, so each has a swelling, living thickness.
 */
export class Brush {
  constructor(
    readonly ctx: Painter,
    /** Device pixels per drawing unit. Canvas blur ignores the transform and needs it. */
    readonly scale: number,
    readonly rng: Rng,
  ) {}

  /** Share of the fine lines that is worth drawing at this scale: small heads in a group need fewer hairs. */
  get detail(): number {
    return this.scale > 1.7 ? 1 : this.scale > 1.05 ? 0.62 : 0.42;
  }

  trace(shape: Shape): void {
    shape.forEach(([x, y], i) => (i ? this.ctx.lineTo(x, y) : this.ctx.moveTo(x, y)));
  }

  fill(shape: Shape, color: Rgb, alpha = 1): void {
    this.ctx.fillStyle = css(color, alpha);
    this.ctx.beginPath();
    this.trace(shape);
    this.ctx.closePath();
    this.ctx.fill();
  }

  /** Runs `draw` with everything outside the shape masked away. */
  inside(shape: Shape, draw: () => void): void {
    this.ctx.save();
    this.ctx.beginPath();
    this.trace(shape);
    this.ctx.closePath();
    this.ctx.clip();
    draw();
    this.ctx.restore();
  }

  /** Runs `draw` so that it lands only on what is already painted. Shadows must never reach the white paper. */
  onPaint(draw: () => void): void {
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-atop';
    draw();
    this.ctx.restore();
  }

  /** Runs `draw` in a moved, turned and possibly mirrored space. */
  placed(x: number, y: number, angle: number, flip: boolean, draw: () => void): void {
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(angle);
    if (flip) this.ctx.scale(-1, 1);
    draw();
    this.ctx.restore();
  }

  /** Fills a shape with a soft edge. Uses a far-away shape's shadow because Safari has no canvas blur filter. */
  soft(shape: Shape, color: Rgb, alpha: number, blur: number): void {
    const { ctx } = this;
    const away = 6000;
    ctx.save();
    const m = ctx.getTransform();
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e - away, m.f);
    ctx.shadowColor = css(color, alpha);
    ctx.shadowBlur = blur * this.scale;
    ctx.shadowOffsetX = away;
    this.fill(shape, color);
    ctx.restore();
  }

  /** Soft shade that creeps inwards from the edge of a shape. Call it inside a clip of the same shape. */
  softRing(shape: Shape, color: Rgb, alpha: number, blur: number): void {
    const { ctx } = this;
    const away = 6000;
    const m = ctx.getTransform();
    ctx.save();
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e - away, m.f);
    ctx.shadowColor = css(color, alpha);
    ctx.shadowBlur = blur * this.scale;
    ctx.shadowOffsetX = away;
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.rect(-400, -400, 800, 800);
    this.trace(shape);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();
  }

  /** Airbrushed oval, strongest in the middle. */
  glow(x: number, y: number, rx: number, ry: number, color: Rgb, alpha: number, angle = 0): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const steps: [number, number][] = [[0, 1], [0.25, 0.88], [0.5, 0.55], [0.75, 0.19], [1, 0]];
    for (const [at, share] of steps) gradient.addColorStop(at, css(color, alpha * share));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** One pencil line. */
  line(path: Shape, width: number, style: StrokeStyle): void {
    this.lines([path], width, style);
  }

  /** Many small shapes of one colour in a single fill: crumbs, freckles. */
  fillAll(shapes: readonly Shape[], color: Rgb, alpha: number): void {
    this.ctx.fillStyle = css(color, alpha);
    this.ctx.beginPath();
    for (const shape of shapes) {
      this.trace(shape);
      this.ctx.closePath();
    }
    this.ctx.fill();
  }

  /** Many pencil lines of one colour in a few fills, which keeps hundreds of hairs fast. */
  lines(paths: readonly Shape[], width: number, { color, alpha = 1, taper = [0.15, 1, 0.1], wobble = 0 }: StrokeStyle): void {
    const { ctx } = this;
    ctx.fillStyle = css(color, alpha);
    for (let i = 0; i < paths.length; i += BATCH) {
      ctx.beginPath();
      for (const path of paths.slice(i, i + BATCH)) this.ribbon(path, width, taper, wobble);
      ctx.fill();
    }
  }

  /** Uneven warm line around a closed shape. */
  outline(shape: Shape, width: number, color: Rgb, alpha = 1): void {
    const around = shape.reduce((sum, [x, y], i) => sum + Math.hypot(x - (shape[i - 1]?.[0] ?? x), y - (shape[i - 1]?.[1] ?? y)), 0);
    // Small shapes such as fingertips need closer points to stay round.
    const step = clamp(around / 70, 0.8, 3);
    const ring = evenly(shape, step, true).slice(0, -1);
    const n = ring.length;
    const wander = createWander(this.rng);
    const swell = (i: number): number => width * (0.72 + 0.4 * wander(i * step * 0.043));
    const side = (direction: number): Pt[] =>
      ring.map((p, i): Pt => {
        const [nx, ny] = normalAt(ring, i, true);
        const seam = Math.min(1, i / 8, (n - i) / 8);
        const shift = wander(200 + i * step * 0.03) * 0.28 * seam + direction * (swell(i) / 2) * (0.6 + 0.4 * seam);
        return [p[0] + nx * shift, p[1] + ny * shift];
      });
    const { ctx } = this;
    ctx.fillStyle = css(color, alpha);
    ctx.beginPath();
    this.trace(side(1));
    ctx.closePath();
    this.trace(side(-1));
    ctx.closePath();
    ctx.fill('evenodd');
  }

  /** Runs hundreds of times per head, so it avoids making objects. */
  private ribbon(path: Shape, width: number, [a, b, c]: readonly [number, number, number], wobble: number): void {
    const n = path.length;
    if (n < 2) return;
    const { ctx } = this;
    const drift = wobble ? createWander(this.rng) : null;
    for (let i = 0; i < n; i++) {
      const p = path[i] as Pt;
      const u = path[i > 0 ? i - 1 : 0] as Pt;
      const v = path[i < n - 1 ? i + 1 : n - 1] as Pt;
      const [dx, dy] = [v[0] - u[0], v[1] - u[1]];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const t = i / (n - 1);
      const end = t < 0.5 ? a : c;
      const half = ((end + (b - end) * Math.sin(t * Math.PI)) * width) / 2;
      const shift = drift ? drift(i * 0.22) * wobble : 0;
      const [nx, ny] = [-dy / d, dx / d];
      if (i) ctx.lineTo(p[0] + nx * (shift + half), p[1] + ny * (shift + half));
      else ctx.moveTo(p[0] + nx * (shift + half), p[1] + ny * (shift + half));
      farSide[i * 2] = p[0] + nx * (shift - half);
      farSide[i * 2 + 1] = p[1] + ny * (shift - half);
    }
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(farSide[i * 2] ?? 0, farSide[i * 2 + 1] ?? 0);
    ctx.closePath();
  }

  /** Short pencil hatching that gives a flat area the look of paper and crayon without shifting its colour. */
  hatch(area: { x: number; y: number; w: number; h: number }, angle: number, dark: Rgb, light: Rgb, alpha: number, count: number): void {
    const sets: [Pt[][], Pt[][]] = [[], []];
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    for (let i = 0; i < count * this.detail; i++) {
      const x = area.x + this.rng() * area.w;
      const y = area.y + this.rng() * area.h;
      const half = between(this.rng, 4, 13);
      const bend = between(this.rng, -1, 1);
      sets[i % 2 ? 1 : 0].push([[x - dx * half, y - dy * half], [x - dy * bend, y + dx * bend], [x + dx * half, y + dy * half]]);
    }
    this.lines(sets[0], 0.9, { color: dark, alpha });
    this.lines(sets[1], 0.9, { color: light, alpha });
  }
}

/** Scratch memory for the second side of a ribbon. Plain and growing, because long hems have many points. */
const farSide: number[] = [];

function normalAt(path: Shape, i: number, closed: boolean): Pt {
  const n = path.length;
  const a = path[closed ? (i - 1 + n) % n : clamp(i - 1, 0, n - 1)] ?? [0, 0];
  const b = path[closed ? (i + 1) % n : clamp(i + 1, 0, n - 1)] ?? [0, 0];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.hypot(dx, dy) || 1;
  return [-dy / d, dx / d];
}
