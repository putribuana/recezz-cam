/** Shapes are plain lists of closely spaced points, so any outline can be filled, clipped, shifted or inked. */

export type Pt = readonly [x: number, y: number];
export type Shape = readonly Pt[];

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Path of cubic (6 numbers), quadratic (4) and straight (2) segments, flattened to points. */
export function curve(start: Pt, ...segments: readonly (readonly number[])[]): Pt[] {
  const out: Pt[] = [start];
  let [x0, y0] = start;
  for (const s of segments) {
    const n = s.length;
    const x3 = s[n - 2] ?? 0;
    const y3 = s[n - 1] ?? 0;
    const third = 1 / 3;
    let x1 = lerp(x0, x3, third);
    let y1 = lerp(y0, y3, third);
    let x2 = lerp(x3, x0, third);
    let y2 = lerp(y3, y0, third);
    if (n === 6) [x1, y1, x2, y2] = [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0, s[3] ?? 0];
    if (n === 4) {
      const [qx, qy] = [s[0] ?? 0, s[1] ?? 0];
      [x1, y1, x2, y2] = [lerp(x0, qx, 2 * third), lerp(y0, qy, 2 * third), lerp(x3, qx, 2 * third), lerp(y3, qy, 2 * third)];
    }
    const span = Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2);
    const steps = clamp(Math.ceil(span / 2), 4, 60);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const m = 1 - t;
      out.push([
        m * m * m * x0 + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3,
        m * m * m * y0 + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3,
      ]);
    }
    [x0, y0] = [x3, y3];
  }
  return out;
}

/** Smooth line through every given point. */
export function through(points: Shape, closed = false, perSpan = 10): Pt[] {
  const n = points.length;
  const pick = (i: number): Pt => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]) ?? [0, 0];
  const out: Pt[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const [p0, p1, p2, p3] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
    for (let k = 0; k < perSpan; k++) out.push(catmull(p0, p1, p2, p3, k / perSpan));
  }
  if (!closed) out.push(pick(n - 1));
  return out;
}

function catmull(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  return [axis(p0[0], p1[0], p2[0], p3[0]), axis(p0[1], p1[1], p2[1], p3[1])];
}

export const mirrored = (shape: Shape): Pt[] => shape.map(([x, y]): Pt => [-x, y]);
/** Completes a right half, drawn from top to bottom, with its mirror image. */
export const symmetric = (rightHalf: Shape): Pt[] => [...rightHalf, ...mirrored(rightHalf).reverse()];
export const moved = (shape: Shape, dx: number, dy: number): Pt[] => shape.map(([x, y]): Pt => [x + dx, y + dy]);
export const turned = (shape: Shape, angle: number, about: Pt = [0, 0]): Pt[] => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return shape.map(([x, y]): Pt => {
    const [dx, dy] = [x - about[0], y - about[1]];
    return [about[0] + dx * c - dy * s, about[1] + dx * s + dy * c];
  });
};

export function ellipse(cx: number, cy: number, rx: number, ry: number, angle = 0): Pt[] {
  const steps = rx + ry < 3 ? 8 : clamp(Math.ceil((rx + ry) * 0.9), 14, 90);
  const ring = Array.from({ length: steps }, (_, i): Pt => {
    const a = (i / steps) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
  return angle ? turned(ring, angle, [cx, cy]) : ring;
}

export const CAPSULE_POINTS = 42;

/** Rounded stick with its own radius at each end: fingers, thumbs, sleeves. */
export function capsule(from: Pt, to: Pt, r0: number, r1: number): Pt[] {
  const along = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const cap = (c: Pt, r: number, start: number): Pt[] =>
    Array.from({ length: CAPSULE_POINTS / 2 }, (_, i): Pt => {
      const a = start + (i / (CAPSULE_POINTS / 2 - 1)) * Math.PI;
      return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
    });
  return [...cap(to, r1, along - Math.PI / 2), ...cap(from, r0, along + Math.PI / 2)];
}

/** Same line with evenly spaced points. */
export function evenly(shape: Shape, spacing: number, closed = false): Pt[] {
  const source = closed && shape[0] ? [...shape, shape[0]] : shape;
  const first = source[0];
  if (!first) return [];
  const lengths = [0];
  for (let i = 1; i < source.length; i++) {
    const [a, b] = [source[i - 1] ?? first, source[i] ?? first];
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths[lengths.length - 1] ?? 0;
  const count = Math.max(2, Math.round(total / spacing));
  const out: Pt[] = [];
  let i = 1;
  for (let k = 0; k <= count; k++) {
    const target = (k / count) * total;
    while (i < source.length - 1 && (lengths[i] ?? 0) < target) i++;
    const [a, b] = [source[i - 1] ?? first, source[i] ?? first];
    const [la, lb] = [lengths[i - 1] ?? 0, lengths[i] ?? 0];
    const t = lb > la ? (target - la) / (lb - la) : 0;
    out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
  }
  return out;
}

/** Smooth right half of a symmetric shape. It leaves the middle line without a peak and, unless `open`, meets it again the same way. */
export function halfThrough(points: Shape, open = false, perSpan = 10): Pt[] {
  const [first, second, last, beforeLast] = [points[0], points[1], points[points.length - 1], points[points.length - 2]];
  if (!first || !second || !last || !beforeLast) return [...points];
  const all = through([[-second[0], second[1]], ...points, open ? last : [-beforeLast[0], beforeLast[1]]], false, perSpan);
  return all.slice(perSpan, all.length - perSpan);
}

/** A curved thorn: broad root, needle tip. Lashes and hair flicks. A positive bend turns the tip up when it points right. */
export function thorn(x: number, y: number, angle: number, length: number, halfRoot: number, bend: number): Pt[] {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const swing = (0.42 - t) * t * length * bend * 1.7;
    const [cx, cy] = [x + dx * length * t - dy * swing, y + dy * length * t + dx * swing];
    const half = halfRoot * (1 - t) ** 0.85;
    left.push([cx - dy * half, cy + dx * half]);
    right.push([cx + dy * half, cy - dx * half]);
  }
  return [...left, ...right.reverse()];
}

/** The two sides of a band that follows a path. `half` gives the half width at each part of the length. */
export function sidesOf(path: Shape, half: (t: number) => number): [left: Pt[], right: Pt[]] {
  const n = path.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  path.forEach((p, i) => {
    const [a, b] = [path[Math.max(0, i - 1)] ?? p, path[Math.min(n - 1, i + 1)] ?? p];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = half(i / (n - 1)) / d;
    left.push([p[0] - (b[1] - a[1]) * w, p[1] + (b[0] - a[0]) * w]);
    right.push([p[0] + (b[1] - a[1]) * w, p[1] - (b[0] - a[0]) * w]);
  });
  return [left, right];
}

export function contains(shape: Shape, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [p, q] = [shape[i] ?? [0, 0], shape[j] ?? [0, 0]];
    if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) inside = !inside;
  }
  return inside;
}
