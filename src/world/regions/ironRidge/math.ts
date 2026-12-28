/**
 * Deterministic PRNG, multi-octave value/gradient noise, ridged multifractal
 * noise, domain warping, and spline distance queries for Iron Ridge.
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2D(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz) * 2 - 1;
}

export function fbm2D(x: number, z: number, octaves = 5, lacunarity = 2.02, gain = 0.5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

export function ridgedFbm2D(x: number, z: number, octaves = 5, lacunarity = 2.08, gain = 0.52): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let signal = 1 - Math.abs(valueNoise2D(x * freq, z * freq));
    signal *= signal;
    signal *= weight;
    weight = clamp(signal * 1.9, 0.15, 1.0);
    sum += signal * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

export interface PolylineSample {
  readonly x: number;
  readonly z: number;
  readonly t: number;
  readonly tx: number;
  readonly tz: number;
}

export interface PolylineDistanceResult {
  readonly distance: number;
  readonly t: number;
  readonly closestX: number;
  readonly closestZ: number;
  readonly segmentIndex: number;
}

/**
 * Evaluates a smooth Catmull-Rom curve through 2D control points and returns
 * evenly-sampled polyline points with tangents for fast distance and mesh queries.
 */
export function buildCatmullRom2D(
  controlPoints: ReadonlyArray<readonly [number, number]>,
  samplesPerSegment = 24
): PolylineSample[] {
  const n = controlPoints.length;
  if (n < 2) return [];
  const totalSamples = (n - 1) * samplesPerSegment;
  const raw: Array<{ x: number; z: number; t: number }> = [];

  for (let s = 0; s <= totalSamples; s++) {
    const globalT = s / totalSamples;
    const scaled = globalT * (n - 1);
    const seg = Math.min(Math.floor(scaled), n - 2);
    const lt = scaled - seg;

    const p0 = controlPoints[Math.max(0, seg - 1)];
    const p1 = controlPoints[seg];
    const p2 = controlPoints[seg + 1];
    const p3 = controlPoints[Math.min(n - 1, seg + 2)];

    const lt2 = lt * lt;
    const lt3 = lt2 * lt;

    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * lt +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * lt2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * lt3);

    const z =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * lt +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * lt2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * lt3);

    raw.push({ x, z, t: globalT });
  }

  const out: PolylineSample[] = [];
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    out.push({ x: raw[i].x, z: raw[i].z, t: raw[i].t, tx: dx / len, tz: dz / len });
  }
  return out;
}

export function distanceToPolyline(
  x: number,
  z: number,
  pts: ReadonlyArray<PolylineSample>,
  stride = 1
): PolylineDistanceResult {
  let bestDistSq = Infinity;
  let bestT = 0;
  let bestX = pts[0]?.x ?? 0;
  let bestZ = pts[0]?.z ?? 0;
  let bestSeg = 0;

  for (let i = 0; i < pts.length - stride; i += stride) {
    const a = pts[i];
    const b = pts[Math.min(pts.length - 1, i + stride)];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz;
    let proj = 0;
    if (abLenSq > 1e-6) {
      proj = clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);
    }
    const cx = a.x + abx * proj;
    const cz = a.z + abz * proj;
    const dx = x - cx;
    const dz = z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = lerp(a.t, b.t, proj);
      bestX = cx;
      bestZ = cz;
      bestSeg = i;
    }
  }

  return {
    distance: Math.sqrt(bestDistSq),
    t: bestT,
    closestX: bestX,
    closestZ: bestZ,
    segmentIndex: bestSeg,
  };
}

export function distToOrientedBox(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  rotation: number
): number {
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const dx = px - cx;
  const dz = pz - cz;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const ox = Math.max(Math.abs(lx) - halfW, 0);
  const oz = Math.max(Math.abs(lz) - halfD, 0);
  return Math.hypot(ox, oz);
}

export function radialGaussian(x: number, z: number, cx: number, cz: number, rx: number, rz = rx): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}
