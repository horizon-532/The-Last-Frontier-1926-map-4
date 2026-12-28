import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CORE_HALF_SIZE } from './geography';
import {
  groundHeightAt,
  isClearedForForest,
  queryNearestRiver,
  queryNearestRoad,
  terrainNormalAt,
  terrainSlopeAt,
} from './heightfield';
import { fbm2D, mulberry32 } from './math';
import { FrontierMaterials } from './textures';

export interface VegetationResult {
  readonly group: THREE.Group;
  readonly treeInstances: number;
  readonly rockInstances: number;
  readonly dispose: () => void;
}

type TreeSpeciesId =
  | 'matureSpruce'
  | 'douglasFir'
  | 'lodgepolePine'
  | 'youngPine'
  | 'mountainPine'
  | 'valleyAspen'
  | 'deadSnag';

interface TreePlacement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  rot: number;
  tx: number;
  tz: number;
  tint: string;
}

interface FloorPlacement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  nx: number;
  ny: number;
  nz: number;
  rot: number;
  tint: string;
}

/**
 * Normalizes any BufferGeometry so mergeGeometries succeeds reliably
 * (non-indexed, matching position, normal, and uv attributes).
 */
function normalizeGeo(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only the standard attribute set so merges never fail on mismatch
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function finalizeMerged(parts: THREE.BufferGeometry[], label: string): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error(`Failed to merge geometry: ${label}`);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds a smooth curved, tapered tubular wood segment along an ordered chain of points.
 * Used for curved trunks, buttress roots, crooked limbs, and fallen deadwood.
 */
function createTaperedTube(
  points: ReadonlyArray<readonly [number, number, number]>,
  radii: ReadonlyArray<number>,
  radialSegs: number,
  capEnd = false,
  uvVScale = 1
): THREE.BufferGeometry {
  const rings = points.length;
  const positions: number[] = [];
  const uvs: number[] = [];

  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < rings; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(rings - 1, i + 1)];
    const t = new THREE.Vector3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    if (t.lengthSq() < 1e-6) t.set(0, 1, 0);
    tangents.push(t);
  }

  let arcLen = 0;
  const ref = new THREE.Vector3(1, 0, 0);
  const upRef = new THREE.Vector3(0, 0, 1);
  const ringVerts: THREE.Vector3[][] = [];
  const ringVs: number[] = [];

  for (let i = 0; i < rings; i++) {
    if (i > 0) {
      arcLen += Math.hypot(
        points[i][0] - points[i - 1][0],
        points[i][1] - points[i - 1][1],
        points[i][2] - points[i - 1][2]
      );
    }
    ringVs.push(arcLen * uvVScale * 0.25);

    const tan = tangents[i];
    const axisSeed = Math.abs(tan.dot(ref)) > 0.9 ? upRef : ref;
    const binorm = new THREE.Vector3().crossVectors(tan, axisSeed).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, tan).normalize();

    const r = radii[i];
    const cx = points[i][0];
    const cy = points[i][1];
    const cz = points[i][2];
    const row: THREE.Vector3[] = [];
    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      row.push(
        new THREE.Vector3(
          cx + (norm.x * ca + binorm.x * sa) * r,
          cy + (norm.y * ca + binorm.y * sa) * r,
          cz + (norm.z * ca + binorm.z * sa) * r
        )
      );
    }
    ringVerts.push(row);
  }

  for (let i = 0; i < rings - 1; i++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = ringVerts[i][s];
      const b = ringVerts[i][s + 1];
      const c = ringVerts[i + 1][s + 1];
      const d = ringVerts[i + 1][s];
      const u0 = s / radialSegs;
      const u1 = (s + 1) / radialSegs;
      const v0 = ringVs[i];
      const v1 = ringVs[i + 1];

      // Counter-clockwise outward winding
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      uvs.push(u0, v0, u1, v0, u1, v1);

      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      uvs.push(u0, v0, u1, v1, u0, v1);
    }
  }

  if (capEnd && rings >= 2) {
    const top = points[rings - 1];
    const vTop = ringVs[rings - 1];
    for (let s = 0; s < radialSegs; s++) {
      const a = ringVerts[rings - 1][s];
      const b = ringVerts[rings - 1][s + 1];
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, top[0], top[1] + 0.04, top[2]);
      uvs.push(s / radialSegs, vTop, (s + 1) / radialSegs, vTop, 0.5, vTop + 0.05);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates high-detail procedural CanvasTextures scoped locally to vegetation
 * (pine bark albedo+bump, pale aspen bark albedo+bump, weathered snag bark albedo+bump,
 * and neutral-value evergreen needle cluster albedo+bump so instance colors stay faithful).
 */
interface VegetationTextures {
  pineBarkMap: THREE.CanvasTexture;
  pineBarkBump: THREE.CanvasTexture;
  aspenBarkMap: THREE.CanvasTexture;
  aspenBarkBump: THREE.CanvasTexture;
  snagBarkMap: THREE.CanvasTexture;
  snagBarkBump: THREE.CanvasTexture;
  needleMap: THREE.CanvasTexture;
  needleBump: THREE.CanvasTexture;
  foliageRoughnessMap: THREE.CanvasTexture;
}

function createCanvasPair(size: number): [HTMLCanvasElement, CanvasRenderingContext2D, HTMLCanvasElement, CanvasRenderingContext2D] {
  const c1 = document.createElement('canvas');
  c1.width = size;
  c1.height = size;
  const x1 = c1.getContext('2d')!;
  const c2 = document.createElement('canvas');
  c2.width = size;
  c2.height = size;
  const x2 = c2.getContext('2d')!;
  return [c1, x1, c2, x2];
}

function finalizeTexture(canvas: HTMLCanvasElement, isColor: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildVegetationTextures(): VegetationTextures {
  // 1. High-detail Ponderosa / Douglas-fir furrowed bark (512x512)
  const [pineC, pineCtx, pineBC, pineBCtx] = createCanvasPair(512);
  {
    const rand = mulberry32(4109);
    pineCtx.fillStyle = '#3b2b20';
    pineCtx.fillRect(0, 0, 512, 512);
    pineBCtx.fillStyle = '#363636';
    pineBCtx.fillRect(0, 0, 512, 512);

    // Deep vertical furrowed plates
    for (let i = 0; i < 68; i++) {
      const bx = rand() * 512;
      const bw = 9 + rand() * 20;
      const segs = 4 + Math.floor(rand() * 5);
      let cy = rand() * 64;
      for (let s = 0; s < segs; s++) {
        const bh = 64 + rand() * 90;
        const jx = (rand() - 0.5) * 6;
        const warm = rand();
        const r = Math.round(74 + warm * 38);
        const g = Math.round(52 + warm * 24);
        const b = Math.round(37 + warm * 16);
        pineCtx.fillStyle = `rgb(${r},${g},${b})`;
        pineCtx.fillRect((bx + jx + 512) % 512, cy, bw, bh);

        const bumpVal = Math.round(135 + rand() * 95);
        pineBCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        pineBCtx.fillRect((bx + jx + 512) % 512, cy, bw, bh);

        // Dark vertical fissure border
        pineCtx.fillStyle = 'rgba(20,14,10,0.68)';
        pineCtx.fillRect((bx + jx - 2 + 512) % 512, cy, 3, bh);
        pineBCtx.fillStyle = 'rgba(18,18,18,0.85)';
        pineBCtx.fillRect((bx + jx - 2 + 512) % 512, cy, 3, bh);

        // Horizontal plate fracture
        pineCtx.fillStyle = 'rgba(26,18,12,0.52)';
        pineCtx.fillRect((bx + jx + 512) % 512, cy + bh - 3, bw, 3);
        pineBCtx.fillStyle = 'rgba(30,30,30,0.68)';
        pineBCtx.fillRect((bx + jx + 512) % 512, cy + bh - 3, bw, 3);

        cy += bh + 1;
        if (cy > 520) break;
      }
    }

    // Fine cinnamon ridge highlights & vertical grain
    for (let i = 0; i < 900; i++) {
      const gx = rand() * 512;
      const gy = rand() * 512;
      const gh = 10 + rand() * 34;
      pineCtx.fillStyle = rand() > 0.45 ? 'rgba(128,92,64,0.22)' : 'rgba(26,19,14,0.26)';
      pineCtx.fillRect(gx, gy, 1.5, gh);
    }

    // Subtle cool mossy flecks clinging to lower crevices
    for (let i = 0; i < 240; i++) {
      const mx = rand() * 512;
      const my = 320 + rand() * 192; // base area
      const mr = 2 + rand() * 7;
      pineCtx.fillStyle = `rgba(${56 + Math.round(rand() * 24)},${74 + Math.round(rand() * 28)},${46 + Math.round(rand() * 18)},0.32)`;
      pineCtx.beginPath();
      pineCtx.arc(mx, my, mr, 0, Math.PI * 2);
      pineCtx.fill();
    }
  }

  // 2. Pale weathered Aspen / Birch bark (256x256)
  const [aspenC, aspenCtx, aspenBC, aspenBCtx] = createCanvasPair(256);
  {
    const rand = mulberry32(4207);
    aspenCtx.fillStyle = '#c8c4b8';
    aspenCtx.fillRect(0, 0, 256, 256);
    aspenBCtx.fillStyle = '#9c9c9c';
    aspenBCtx.fillRect(0, 0, 256, 256);

    // Subtle chalky vertical mottling
    for (let i = 0; i < 160; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 4 + rand() * 18;
      const h = 16 + rand() * 44;
      const shade = 178 + Math.round(rand() * 42);
      aspenCtx.fillStyle = `rgba(${shade},${shade - 3},${shade - 10},0.28)`;
      aspenCtx.fillRect(x, y, w, h);
    }

    // Characteristic dark horizontal lenticels & diamond knots
    for (let i = 0; i < 95; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 10 + rand() * 34;
      const h = 1.5 + rand() * 3.5;
      aspenCtx.fillStyle = rand() > 0.35 ? 'rgba(54,48,44,0.72)' : 'rgba(84,78,68,0.52)';
      aspenCtx.beginPath();
      aspenCtx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      aspenCtx.fill();

      aspenBCtx.fillStyle = 'rgba(42,42,42,0.8)';
      aspenBCtx.beginPath();
      aspenBCtx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      aspenBCtx.fill();
    }

    // Dark rough corky base zone
    const baseGrad = aspenCtx.createLinearGradient(0, 200, 0, 256);
    baseGrad.addColorStop(0, 'rgba(48,42,38,0)');
    baseGrad.addColorStop(1, 'rgba(48,42,38,0.78)');
    aspenCtx.fillStyle = baseGrad;
    aspenCtx.fillRect(0, 200, 256, 56);
  }

  // 3. Bleached silver-grey Snag / Deadwood bark (256x256)
  const [snagC, snagCtx, snagBC, snagBCtx] = createCanvasPair(256);
  {
    const rand = mulberry32(4311);
    snagCtx.fillStyle = '#6f6c66';
    snagCtx.fillRect(0, 0, 256, 256);
    snagBCtx.fillStyle = '#666666';
    snagBCtx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 320; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 1 + rand() * 3.5;
      const h = 24 + rand() * 88;
      const v = Math.round(78 + rand() * 72);
      snagCtx.fillStyle = `rgba(${v + 4},${v + 2},${v - 2},0.48)`;
      snagCtx.fillRect(x, y, w, h);

      const bv = Math.round(45 + rand() * 175);
      snagBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.6)`;
      snagBCtx.fillRect(x, y, w, h);
    }

    // Deep vertical checking cracks
    for (let i = 0; i < 24; i++) {
      const x = rand() * 256;
      snagCtx.fillStyle = 'rgba(28,26,24,0.65)';
      snagCtx.fillRect(x, rand() * 90, 1.5 + rand() * 1.5, 90 + rand() * 150);
    }
  }

  // 4. Neutral-bright Pine Needle Spray texture (256x256)
  // Kept in ~0.58-1.0 value range so per-instance conifer tints stay authentic and lush!
  const [needleC, needleCtx, needleBC, needleBCtx] = createCanvasPair(256);
  const roughC = document.createElement('canvas');
  roughC.width = 256;
  roughC.height = 256;
  const roughCtx = roughC.getContext('2d')!;
  {
    const rand = mulberry32(4409);
    needleCtx.fillStyle = '#a4aba2';
    needleCtx.fillRect(0, 0, 256, 256);
    needleBCtx.fillStyle = '#404040';
    needleBCtx.fillRect(0, 0, 256, 256);
    roughCtx.fillStyle = '#d8d8d8';
    roughCtx.fillRect(0, 0, 256, 256);

    // Draw overlapping radiating evergreen needle clusters (tiled across edges)
    const drawCluster = (cx: number, cy: number, radius: number, baseShade: number) => {
      const needles = 14 + Math.floor(rand() * 10);
      for (let k = 0; k < needles; k++) {
        const ang = (k / needles) * Math.PI * 2 + (rand() - 0.5) * 0.35;
        const len = radius * (0.65 + rand() * 0.48);
        const shade = Math.min(255, Math.max(135, Math.round(baseShade + (rand() - 0.4) * 52)));
        needleCtx.strokeStyle = `rgb(${shade - 4},${shade + 4},${shade - 6})`;
        needleCtx.lineWidth = 2.2 + rand() * 1.8;
        needleCtx.beginPath();
        needleCtx.moveTo(cx, cy);
        needleCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
        needleCtx.stroke();

        const bVal = Math.min(255, Math.max(95, Math.round(shade * 0.92)));
        needleBCtx.strokeStyle = `rgb(${bVal},${bVal},${bVal})`;
        needleBCtx.lineWidth = 2.2 + rand() * 1.5;
        needleBCtx.beginPath();
        needleBCtx.moveTo(cx, cy);
        needleBCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
        needleBCtx.stroke();

        const rVal = Math.round(190 + rand() * 55);
        roughCtx.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
        roughCtx.lineWidth = 2.5;
        roughCtx.beginPath();
        roughCtx.moveTo(cx, cy);
        roughCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
        roughCtx.stroke();
      }
      // Occluded twig center pocket
      needleCtx.fillStyle = 'rgba(112,118,108,0.55)';
      needleCtx.beginPath();
      needleCtx.arc(cx, cy, radius * 0.19, 0, Math.PI * 2);
      needleCtx.fill();
    };

    for (let i = 0; i < 92; i++) {
      const cx = rand() * 256;
      const cy = rand() * 256;
      const r = 13 + rand() * 16;
      const shade = 180 + rand() * 62;
      drawCluster(cx, cy, r, shade);
      // Seamless wrap duplicates
      if (cx < r) drawCluster(cx + 256, cy, r, shade);
      if (cx > 256 - r) drawCluster(cx - 256, cy, r, shade);
      if (cy < r) drawCluster(cx, cy + 256, r, shade);
      if (cy > 256 - r) drawCluster(cx, cy - 256, r, shade);
    }
  }

  return {
    pineBarkMap: finalizeTexture(pineC, true, 1, 2),
    pineBarkBump: finalizeTexture(pineBC, false, 1, 2),
    aspenBarkMap: finalizeTexture(aspenC, true, 1, 2),
    aspenBarkBump: finalizeTexture(aspenBC, false, 1, 2),
    snagBarkMap: finalizeTexture(snagC, true, 1, 2),
    snagBarkBump: finalizeTexture(snagBC, false, 1, 2),
    needleMap: finalizeTexture(needleC, true, 2, 2),
    needleBump: finalizeTexture(needleBC, false, 2, 2),
    foliageRoughnessMap: finalizeTexture(roughC, false, 2, 2),
  };
}

/**
 * Adds a scalloped, drooping evergreen bough whorl cone with organic star lobes,
 * irregular gaps, and subtle tilt asymmetry.
 */
function buildDroopingWhorl(
  radius: number,
  height: number,
  segs: number,
  lobes: number,
  droop: number,
  rand: () => number
): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(radius, height, segs, 2);
  const pos = cone.attributes.position;
  const phase = rand() * Math.PI * 2;
  const asymAngle = rand() * Math.PI * 2;
  const asymAmp = 0.08 + rand() * 0.14;

  for (let vi = 0; vi < pos.count; vi++) {
    const vx = pos.getX(vi);
    const vy = pos.getY(vi);
    const vz = pos.getZ(vi);
    const rNorm = Math.hypot(vx, vz) / Math.max(0.001, radius);
    const ang = Math.atan2(vz, vx);

    // Lower rim & mid ring get scalloped bough fingers and natural downward droop
    if (vy < height * 0.4) {
      const lobeWave = Math.sin(ang * lobes + phase);
      const fineSerra = Math.cos(ang * (lobes * 2 - 1) - phase * 1.4);
      const directional = 1 + Math.cos(ang - asymAngle) * asymAmp;
      const radialScale =
        (0.76 + 0.24 * (0.5 + 0.5 * lobeWave) + fineSerra * 0.09 + (rand() - 0.5) * 0.08) * directional;
      const midWeight = rNorm;
      const scale = 1 + (radialScale - 1) * midWeight;
      const dropAmt = (droop * (0.55 + 0.45 * Math.max(0, lobeWave)) + (rand() - 0.5) * 0.14) * midWeight;
      pos.setXYZ(vi, vx * scale, vy - dropAmt, vz * scale);
    }
  }
  return normalizeGeo(cone);
}

interface TrunkSpec {
  height: number;
  baseRadius: number;
  topRadius: number;
  bendX: number;
  bendZ: number;
  rootCount: number;
  rootReach: number;
  rootDepth: number;
  stubCount: number;
  stubMinY: number;
  stubMaxY: number;
  boughCount: number;
  boughMinY: number;
  boughMaxY: number;
  boughLength: number;
  radialSegs: number;
  seed: number;
}

function buildDetailedTrunk(spec: TrunkSpec): THREE.BufferGeometry {
  const rand = mulberry32(spec.seed);
  const parts: THREE.BufferGeometry[] = [];

  // Multi-segment gently curving, flared trunk
  const pts: Array<[number, number, number]> = [];
  const rads: number[] = [];
  const segs = 7;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = -spec.rootDepth * 0.5 + t * (spec.height + spec.rootDepth * 0.5);
    const sway = Math.sin(t * Math.PI * 0.85);
    const x = spec.bendX * sway + (rand() - 0.5) * 0.06 * t;
    const z = spec.bendZ * sway + (rand() - 0.5) * 0.06 * t;
    // Root collar flare at base tapering smoothly up the stem
    const flare = Math.pow(Math.max(0, 1 - t * 4.2), 2.1) * spec.baseRadius * 0.42;
    const r = spec.baseRadius * Math.pow(1 - t * 0.92, 0.72) + spec.topRadius * t + flare;
    pts.push([x, y, z]);
    rads.push(r);
  }
  parts.push(normalizeGeo(createTaperedTube(pts, rads, spec.radialSegs, true, 1.3)));

  // Exposed flared buttress roots gripping well below y=0 (prevents floating on steep slopes!)
  for (let r = 0; r < spec.rootCount; r++) {
    const ang = (r / spec.rootCount) * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const reach = spec.rootReach * (0.78 + rand() * 0.46);
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const rootPts: Array<[number, number, number]> = [
      [dx * spec.baseRadius * 0.35, 0.65 + rand() * 0.35, dz * spec.baseRadius * 0.35],
      [dx * reach * 0.52, 0.06 + (rand() - 0.5) * 0.14, dz * reach * 0.52],
      [dx * reach * 0.92, -0.58 - rand() * 0.25, dz * reach * 0.92],
      [dx * reach * 1.15, -spec.rootDepth, dz * reach * 1.15],
    ];
    const r0 = spec.baseRadius * (0.4 + rand() * 0.14);
    parts.push(normalizeGeo(createTaperedTube(rootPts, [r0, r0 * 0.68, r0 * 0.42, r0 * 0.22], 4, false, 1.1)));
  }

  // Lower deadwood branch stubs
  for (let s = 0; s < spec.stubCount; s++) {
    const t = spec.stubMinY + (s / Math.max(1, spec.stubCount)) * (spec.stubMaxY - spec.stubMinY);
    const y0 = t * spec.height;
    const sway = Math.sin(t * Math.PI * 0.85);
    const bx = spec.bendX * sway;
    const bz = spec.bendZ * sway;
    const ang = rand() * Math.PI * 2;
    const len = 0.55 + rand() * 0.85;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const stubPts: Array<[number, number, number]> = [
      [bx, y0, bz],
      [bx + dx * len * 0.55, y0 - 0.14 + (rand() - 0.5) * 0.12, bz + dz * len * 0.55],
      [bx + dx * len, y0 - 0.28 + (rand() - 0.5) * 0.2, bz + dz * len],
    ];
    parts.push(normalizeGeo(createTaperedTube(stubPts, [0.11, 0.075, 0.032], 4, false, 0.8)));
  }

  // Radiating primary wooden boughs tucked beneath canopy whorls
  for (let b = 0; b < spec.boughCount; b++) {
    const frac = b / Math.max(1, spec.boughCount - 1);
    const t = spec.boughMinY + frac * (spec.boughMaxY - spec.boughMinY);
    const y0 = t * spec.height;
    const sway = Math.sin(t * Math.PI * 0.85);
    const bx = spec.bendX * sway;
    const bz = spec.bendZ * sway;
    const ang = b * 2.39996 + (rand() - 0.5) * 0.35; // golden-angle spiral
    const len = spec.boughLength * (1 - frac * 0.45) * (0.85 + rand() * 0.3);
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const bPts: Array<[number, number, number]> = [
      [bx, y0, bz],
      [bx + dx * len * 0.52, y0 - 0.22 - frac * 0.05, bz + dz * len * 0.52],
      [bx + dx * len, y0 - 0.42 + (rand() - 0.5) * 0.16, bz + dz * len],
    ];
    const br0 = 0.12 * (1 - frac * 0.4) + 0.04;
    parts.push(normalizeGeo(createTaperedTube(bPts, [br0, br0 * 0.65, br0 * 0.3], 4, false, 0.9)));
  }

  return finalizeMerged(parts, `trunk_${spec.seed}`);
}

function buildSimpleTrunkLod(height: number, baseR: number, topR: number, bendX: number, bendZ: number): THREE.BufferGeometry {
  const pts: Array<[number, number, number]> = [
    [0, -1.25, 0],
    [bendX * 0.5, height * 0.5, bendZ * 0.5],
    [bendX, height, bendZ],
  ];
  const geo = normalizeGeo(createTaperedTube(pts, [baseR * 1.15, (baseR + topR) * 0.55, topR], 5, true, 1.0));
  geo.computeBoundingSphere();
  return geo;
}

interface SpeciesModelSet {
  trunkNear: THREE.BufferGeometry;
  trunkFar: THREE.BufferGeometry;
  canopyNear: THREE.BufferGeometry | null;
  canopyFar: THREE.BufferGeometry | null;
  barkKind: 'pine' | 'aspen' | 'snag';
  castShadowFar: boolean;
}

function buildAllSpeciesModels(): Record<TreeSpeciesId, SpeciesModelSet> {
  // 1. Tall Mature Alpine Spruce (classic multi-tier drooping spire with flared roots & lower stubs)
  const spruceCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(101);
    const tiers = 8;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const r = (1 - t * 0.72) * (3.15 + (rand() - 0.5) * 0.35);
      const h = (3.35 - t * 0.85) * (0.94 + rand() * 0.14);
      const w = buildDroopingWhorl(r, h, 10, 5 + (i % 3), 0.58 - t * 0.25, rand);
      w.rotateX((rand() - 0.5) * 0.08);
      w.rotateZ((rand() - 0.5) * 0.08);
      w.translate((rand() - 0.5) * 0.22 + t * 0.18, 3.05 + i * 1.56, (rand() - 0.5) * 0.22);
      spruceCanopyParts.push(w);
      // Add nested secondary tuft skirt on lower/mid tiers for thick layered needle depth
      if (i < 5) {
        const sub = buildDroopingWhorl(r * 0.78, h * 0.72, 8, 4, 0.42, rand);
        sub.rotateY(0.62 + i * 0.4);
        sub.translate((rand() - 0.5) * 0.32 + t * 0.18, 2.55 + i * 1.56, (rand() - 0.5) * 0.32);
        spruceCanopyParts.push(sub);
      }
    }
  }
  const spruceFarParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(102);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const w = buildDroopingWhorl((1 - t * 0.66) * 3.0, 4.4 - t * 0.9, 6, 4, 0.42, rand);
      w.translate(t * 0.16, 3.6 + i * 2.85, 0);
      spruceFarParts.push(w);
    }
  }

  // 2. Wide-Canopy Douglas Fir (heavy trunk, wide drooping skirts & interior arms)
  const firCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(201);
    const tiers = 7;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const r = (1 - Math.pow(t, 1.35) * 0.68) * (3.75 + (rand() - 0.5) * 0.4);
      const h = (3.45 - t * 0.65) * (0.94 + rand() * 0.14);
      const w = buildDroopingWhorl(r, h, 10, 6 - (i % 2), 0.72 - t * 0.3, rand);
      w.rotateX((rand() - 0.5) * 0.09);
      w.rotateZ((rand() - 0.5) * 0.09);
      w.translate((rand() - 0.5) * 0.28 - t * 0.12, 2.85 + i * 1.52, (rand() - 0.5) * 0.28);
      firCanopyParts.push(w);
      if (i < 4) {
        const side = buildDroopingWhorl(r * 0.68, h * 0.65, 7, 5, 0.5, rand);
        const a = rand() * Math.PI * 2;
        side.translate(Math.cos(a) * r * 0.25, 2.4 + i * 1.52, Math.sin(a) * r * 0.25);
        firCanopyParts.push(side);
      }
    }
  }
  const firFarParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(202);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const w = buildDroopingWhorl((1 - Math.pow(t, 1.25) * 0.66) * 3.55, 4.2 - t * 0.7, 6, 5, 0.55, rand);
      w.translate(-t * 0.1, 3.3 + i * 2.6, 0);
      firFarParts.push(w);
    }
  }

  // 3. Slender Lodgepole / Medium Pine (tall bare lower trunk with dead stubs, upper crown)
  const lodgeCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(301);
    const tiers = 7;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const env = Math.sin(t * Math.PI * 0.85 + 0.35);
      const r = (1.55 + env * 1.15) * (1 - t * 0.52) * (0.9 + rand() * 0.22);
      const h = (2.8 - t * 0.65) * (0.95 + rand() * 0.14);
      const w = buildDroopingWhorl(r, h, 9, 5, 0.36, rand);
      w.translate((rand() - 0.5) * 0.3 + t * 0.28, 5.4 + i * 1.38, (rand() - 0.5) * 0.3);
      lodgeCanopyParts.push(w);
    }
  }
  const lodgeFarParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(302);
    for (let i = 0; i < 3; i++) {
      const t = i / 2;
      const w = buildDroopingWhorl((1 - t * 0.5) * 2.3, 4.6 - t * 0.9, 6, 4, 0.3, rand);
      w.translate(t * 0.25, 6.2 + i * 2.8, 0);
      lodgeFarParts.push(w);
    }
  }

  // 4. Young Pine Sapling (compact lush conifer clustered at edges and glades)
  const youngCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(401);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const w = buildDroopingWhorl((1 - t * 0.72) * 1.85, 2.1 - t * 0.45, 8, 5, 0.28, rand);
      w.translate((rand() - 0.5) * 0.1, 1.05 + i * 1.02, (rand() - 0.5) * 0.1);
      youngCanopyParts.push(w);
    }
  }
  const youngFarParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(402);
    for (let i = 0; i < 2; i++) {
      const w = buildDroopingWhorl(i === 0 ? 1.8 : 1.15, i === 0 ? 3.2 : 2.6, 5, 4, 0.22, rand);
      w.translate(0, 1.65 + i * 1.9, 0);
      youngFarParts.push(w);
    }
  }

  // 5. Sparse Mountain / Krummholz Timberline Pine (gnarled wind-flagged silhouette)
  const mtnTrunkParts: THREE.BufferGeometry[] = [];
  const mtnCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(501);
    const trunkPts: Array<[number, number, number]> = [
      [0, -1.35, 0],
      [0.24, 0.8, 0.08],
      [0.72, 2.35, -0.14],
      [1.35, 3.85, 0.18],
      [1.92, 5.15, 0.04],
      [2.4, 6.2, -0.1],
    ];
    mtnTrunkParts.push(normalizeGeo(createTaperedTube(trunkPts, [0.42, 0.34, 0.26, 0.2, 0.13, 0.06], 6, true, 1.3)));
    // Thick exposed anchoring roots
    for (let r = 0; r < 4; r++) {
      const ang = r * 1.57 + (rand() - 0.5) * 0.45;
      mtnTrunkParts.push(
        normalizeGeo(
          createTaperedTube(
            [
              [Math.cos(ang) * 0.16, 0.52, Math.sin(ang) * 0.16],
              [Math.cos(ang) * 0.72, -0.05, Math.sin(ang) * 0.72],
              [Math.cos(ang) * 1.25, -1.35, Math.sin(ang) * 1.25],
            ],
            [0.18, 0.11, 0.05],
            4,
            false,
            1.1
          )
        )
      );
    }
    // Wind-flagged crooked limbs holding sparse needle tufts
    const pads: Array<[number, number, number, number, number]> = [
      [1.1, 2.8, 0.45, 1.55, 1.35],
      [1.95, 4.15, -0.25, 1.65, 1.4],
      [2.65, 5.35, 0.18, 1.35, 1.25],
      [2.45, 6.25, -0.12, 1.05, 1.1],
    ];
    pads.forEach(([px, py, pz, pr, ph], idx) => {
      const base = trunkPts[Math.min(trunkPts.length - 1, idx + 2)];
      mtnTrunkParts.push(
        normalizeGeo(
          createTaperedTube(
            [
              [base[0], base[1], base[2]],
              [(base[0] + px) * 0.5, (base[1] + py) * 0.5 - 0.12, (base[2] + pz) * 0.5],
              [px, py - 0.15, pz],
            ],
            [0.12, 0.08, 0.04],
            4,
            false,
            0.9
          )
        )
      );
      const tuft = buildDroopingWhorl(pr, ph, 7, 5, 0.25, rand);
      tuft.scale(1.22, 0.72, 0.88);
      tuft.translate(px, py + 0.18, pz);
      mtnCanopyParts.push(tuft);
    });
  }
  const mtnFarCanopy: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(502);
    const t1 = buildDroopingWhorl(1.65, 1.9, 5, 4, 0.2, rand);
    t1.scale(1.3, 0.75, 0.9);
    t1.translate(1.55, 3.8, 0.1);
    const t2 = buildDroopingWhorl(1.35, 1.7, 5, 4, 0.2, rand);
    t2.translate(2.45, 5.6, -0.05);
    mtnFarCanopy.push(t1, t2);
  }

  // 6. Riparian Valley Aspen (pale forked trunk + airy multi-lobe leaf crown)
  const aspenTrunkParts: THREE.BufferGeometry[] = [];
  const aspenCanopyParts: THREE.BufferGeometry[] = [];
  const aspenFarCanopyParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(601);
    aspenTrunkParts.push(
      normalizeGeo(
        createTaperedTube(
          [
            [0, -1.25, 0],
            [0.08, 1.5, 0.04],
            [0.2, 4.0, -0.06],
            [0.16, 6.2, 0.05],
          ],
          [0.34, 0.24, 0.17, 0.1],
          6,
          true,
          1.6
        )
      )
    );
    // Flared roots
    for (let r = 0; r < 4; r++) {
      const a = r * 1.57 + (rand() - 0.5) * 0.4;
      aspenTrunkParts.push(
        normalizeGeo(
          createTaperedTube(
            [
              [Math.cos(a) * 0.12, 0.48, Math.sin(a) * 0.12],
              [Math.cos(a) * 0.58, -0.08, Math.sin(a) * 0.58],
              [Math.cos(a) * 0.95, -1.25, Math.sin(a) * 0.95],
            ],
            [0.14, 0.08, 0.04],
            4,
            false,
            1.2
          )
        )
      );
    }
    // Spreading fork branches
    const branches: Array<[number, number, number, number, number]> = [
      [-1.05, 6.8, 0.42, 1.75, 1.45],
      [1.12, 7.1, -0.45, 1.65, 1.38],
      [0.28, 8.2, 0.85, 1.55, 1.42],
      [-0.38, 8.45, -0.78, 1.6, 1.35],
      [0.12, 9.45, 0.05, 1.85, 1.68],
      [-0.82, 5.75, -0.58, 1.35, 1.05],
      [0.88, 6.05, 0.68, 1.3, 1.02],
    ];
    branches.forEach(([bx, by, bz, rx, ry], idx) => {
      if (idx < 5) {
        aspenTrunkParts.push(
          normalizeGeo(
            createTaperedTube(
              [
                [0.14, 4.1 + (idx % 2) * 0.7, 0],
                [bx * 0.55, (4.4 + by) * 0.5, bz * 0.55],
                [bx, by - 0.35, bz],
              ],
              [0.11, 0.075, 0.038],
              4,
              false,
              1.1
            )
          )
        );
      }
      const lobe = new THREE.IcosahedronGeometry(1.0, 1);
      const pos = lobe.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        const vx = pos.getX(vi);
        const vy = pos.getY(vi);
        const vz = pos.getZ(vi);
        const wob = 0.84 + fbm2D(vx * 2.1 + idx * 5, vz * 2.1 - idx * 3, 2) * 0.28;
        pos.setXYZ(vi, vx * rx * wob, vy * ry * wob, vz * rx * 0.94 * wob);
      }
      lobe.translate(bx, by, bz);
      aspenCanopyParts.push(normalizeGeo(lobe));
      if (idx < 3) {
        const fLobe = new THREE.IcosahedronGeometry(1.0, 0);
        fLobe.scale(rx * 1.15, ry * 1.12, rx * 1.08);
        fLobe.translate(bx * 0.75, by, bz * 0.75);
        aspenFarCanopyParts.push(normalizeGeo(fLobe));
      }
    });
  }

  // 7. Standing Dead Snag (weathered broken trunk, flared roots, bare crooked limbs)
  const snagTrunkParts: THREE.BufferGeometry[] = [];
  {
    const rand = mulberry32(701);
    const pts: Array<[number, number, number]> = [
      [0, -1.5, 0],
      [0.08, 2.0, -0.04],
      [0.24, 5.1, 0.14],
      [0.12, 8.2, 0.05],
      [0.22, 10.6, -0.1],
      [0.08, 11.4, -0.05],
    ];
    snagTrunkParts.push(normalizeGeo(createTaperedTube(pts, [0.5, 0.39, 0.31, 0.24, 0.15, 0.04], 7, true, 1.3)));
    for (let r = 0; r < 5; r++) {
      const a = r * 1.256 + (rand() - 0.5) * 0.35;
      snagTrunkParts.push(
        normalizeGeo(
          createTaperedTube(
            [
              [Math.cos(a) * 0.2, 0.72, Math.sin(a) * 0.2],
              [Math.cos(a) * 0.78, -0.05, Math.sin(a) * 0.78],
              [Math.cos(a) * 1.25, -1.5, Math.sin(a) * 1.25],
            ],
            [0.22, 0.13, 0.06],
            4,
            false,
            1.1
          )
        )
      );
    }
    // Broken crooked branches
    for (let b = 0; b < 7; b++) {
      const frac = b / 6;
      const y0 = 3.2 + frac * 6.8;
      const a = b * 2.18 + (rand() - 0.5) * 0.4;
      const len = 1.0 + rand() * 1.85 * (1 - frac * 0.35);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      snagTrunkParts.push(
        normalizeGeo(
          createTaperedTube(
            [
              [0.15, y0, 0.02],
              [0.15 + dx * len * 0.55, y0 + (rand() - 0.55) * 0.45, 0.02 + dz * len * 0.55],
              [0.15 + dx * len, y0 - 0.28 + rand() * 0.7, 0.02 + dz * len],
            ],
            [0.12, 0.075, 0.025],
            4,
            false,
            1.0
          )
        )
      );
    }
  }

  return {
    matureSpruce: {
      trunkNear: buildDetailedTrunk({
        height: 12.6,
        baseRadius: 0.48,
        topRadius: 0.06,
        bendX: 0.24,
        bendZ: 0.12,
        rootCount: 5,
        rootReach: 1.25,
        rootDepth: 1.8,
        stubCount: 4,
        stubMinY: 0.12,
        stubMaxY: 0.28,
        boughCount: 7,
        boughMinY: 0.24,
        boughMaxY: 0.68,
        boughLength: 2.35,
        radialSegs: 7,
        seed: 111,
      }),
      trunkFar: buildSimpleTrunkLod(12.2, 0.44, 0.07, 0.2, 0.1),
      canopyNear: finalizeMerged(spruceCanopyParts, 'spruce_canopy_near'),
      canopyFar: finalizeMerged(spruceFarParts, 'spruce_canopy_far'),
      barkKind: 'pine',
      castShadowFar: false,
    },
    douglasFir: {
      trunkNear: buildDetailedTrunk({
        height: 11.4,
        baseRadius: 0.56,
        topRadius: 0.08,
        bendX: -0.18,
        bendZ: 0.18,
        rootCount: 6,
        rootReach: 1.42,
        rootDepth: 1.85,
        stubCount: 3,
        stubMinY: 0.14,
        stubMaxY: 0.26,
        boughCount: 6,
        boughMinY: 0.24,
        boughMaxY: 0.65,
        boughLength: 2.75,
        radialSegs: 7,
        seed: 211,
      }),
      trunkFar: buildSimpleTrunkLod(11.0, 0.52, 0.09, -0.16, 0.16),
      canopyNear: finalizeMerged(firCanopyParts, 'fir_canopy_near'),
      canopyFar: finalizeMerged(firFarParts, 'fir_canopy_far'),
      barkKind: 'pine',
      castShadowFar: false,
    },
    lodgepolePine: {
      trunkNear: buildDetailedTrunk({
        height: 13.8,
        baseRadius: 0.36,
        topRadius: 0.06,
        bendX: 0.34,
        bendZ: -0.15,
        rootCount: 4,
        rootReach: 1.05,
        rootDepth: 1.65,
        stubCount: 7,
        stubMinY: 0.16,
        stubMaxY: 0.42,
        boughCount: 5,
        boughMinY: 0.44,
        boughMaxY: 0.78,
        boughLength: 1.65,
        radialSegs: 6,
        seed: 311,
      }),
      trunkFar: buildSimpleTrunkLod(13.2, 0.34, 0.06, 0.3, -0.12),
      canopyNear: finalizeMerged(lodgeCanopyParts, 'lodgepole_canopy_near'),
      canopyFar: finalizeMerged(lodgeFarParts, 'lodgepole_canopy_far'),
      barkKind: 'pine',
      castShadowFar: false,
    },
    youngPine: {
      trunkNear: buildDetailedTrunk({
        height: 5.2,
        baseRadius: 0.19,
        topRadius: 0.04,
        bendX: 0.08,
        bendZ: -0.05,
        rootCount: 4,
        rootReach: 0.58,
        rootDepth: 1.15,
        stubCount: 2,
        stubMinY: 0.12,
        stubMaxY: 0.24,
        boughCount: 4,
        boughMinY: 0.26,
        boughMaxY: 0.65,
        boughLength: 1.1,
        radialSegs: 6,
        seed: 411,
      }),
      trunkFar: buildSimpleTrunkLod(4.8, 0.18, 0.04, 0.05, -0.04),
      canopyNear: finalizeMerged(youngCanopyParts, 'young_pine_near'),
      canopyFar: finalizeMerged(youngFarParts, 'young_pine_far'),
      barkKind: 'pine',
      castShadowFar: false,
    },
    mountainPine: {
      trunkNear: finalizeMerged(mtnTrunkParts, 'mountain_pine_trunk_near'),
      trunkFar: buildSimpleTrunkLod(6.2, 0.36, 0.08, 2.1, -0.1),
      canopyNear: finalizeMerged(mtnCanopyParts, 'mountain_pine_canopy_near'),
      canopyFar: finalizeMerged(mtnFarCanopy, 'mountain_pine_canopy_far'),
      barkKind: 'pine',
      castShadowFar: false,
    },
    valleyAspen: {
      trunkNear: finalizeMerged(aspenTrunkParts, 'aspen_trunk_near'),
      trunkFar: buildSimpleTrunkLod(6.6, 0.3, 0.08, 0.16, 0.05),
      canopyNear: finalizeMerged(aspenCanopyParts, 'aspen_canopy_near'),
      canopyFar: finalizeMerged(aspenFarCanopyParts, 'aspen_canopy_far'),
      barkKind: 'aspen',
      castShadowFar: false,
    },
    deadSnag: {
      trunkNear: finalizeMerged(snagTrunkParts, 'dead_snag_near'),
      trunkFar: buildSimpleTrunkLod(11.0, 0.45, 0.06, 0.14, -0.06),
      canopyNear: null,
      canopyFar: null,
      barkKind: 'snag',
      castShadowFar: false,
    },
  };
}

function createRockGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const geo = new THREE.DodecahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.72 + fbm2D(x * 1.6 + seed, z * 1.6 - seed, 2) * 0.38 + (rand() - 0.5) * 0.08;
    // Slight horizontal rock flattening for grounded natural boulder silhouettes
    pos.setXYZ(i, x * n * 1.15, Math.max(-0.55, y * n * 0.72), z * n);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createShrubGeometry(): THREE.BufferGeometry {
  const rand = mulberry32(820);
  const parts: THREE.BufferGeometry[] = [];
  const offsets: Array<[number, number, number, number, number]> = [
    [0, 0.46, 0, 0.68, 0.76],
    [-0.48, 0.3, 0.28, 0.5, 0.68],
    [0.46, 0.32, -0.24, 0.54, 0.7],
    [0.14, 0.26, 0.48, 0.45, 0.64],
    [-0.18, 0.25, -0.44, 0.42, 0.62],
  ];
  for (const [x, y, z, r, sy] of offsets) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.8 + (rand() - 0.5) * 0.32;
      pos.setXYZ(i, vx * 1.16 * n, vy * sy * n, vz * 1.08 * n);
    }
    g.translate(x, y, z);
    parts.push(normalizeGeo(g));
  }
  return finalizeMerged(parts, 'shrub_detailed');
}

/**
 * Builds an arched radiating woodland fern rosette with curved tapered fronds.
 */
function createFernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const frondCount = 7;
  for (let f = 0; f < frondCount; f++) {
    const ang = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.16;
    const len = 0.78 + (f % 3) * 0.16;
    const archH = 0.46 + (f % 2) * 0.12;
    const baseW = 0.18;
    const segs = 4;
    const verts: number[] = [];
    const uvs: number[] = [];
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -dz;
    const pz = dx;

    const spine = (t: number): [number, number, number, number] => {
      const dist = t * len;
      const y = Math.sin(t * Math.PI * 0.78) * archH - t * t * 0.12;
      const w = baseW * Math.sin(t * Math.PI * 0.92 + 0.12) * (1 - t * 0.65);
      return [dx * dist, Math.max(-0.08, y), dz * dist, w];
    };

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const [x0, y0, z0, w0] = spine(t0);
      const [x1, y1, z1, w1] = spine(t1);
      // Slight V-fold along center rib for realistic sunlight catch
      const l0x = x0 - px * w0;
      const l0z = z0 - pz * w0;
      const r0x = x0 + px * w0;
      const r0z = z0 + pz * w0;
      const l1x = x1 - px * w1;
      const l1z = z1 - pz * w1;
      const r1x = x1 + px * w1;
      const r1z = z1 + pz * w1;
      const lift0 = w0 * 0.28;
      const lift1 = w1 * 0.28;

      // Left half of frond
      verts.push(l0x, y0 + lift0, l0z, x0, y0, z0, x1, y1, z1);
      uvs.push(0, t0, 0.5, t0, 0.5, t1);
      verts.push(l0x, y0 + lift0, l0z, x1, y1, z1, l1x, y1 + lift1, l1z);
      uvs.push(0, t0, 0.5, t1, 0, t1);

      // Right half of frond
      verts.push(x0, y0, z0, r0x, y0 + lift0, r0z, r1x, y1 + lift1, r1z);
      uvs.push(0.5, t0, 1, t0, 1, t1);
      verts.push(x0, y0, z0, r1x, y1 + lift1, r1z, x1, y1, z1);
      uvs.push(0.5, t0, 1, t1, 0.5, t1);
    }

    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    fg.computeVertexNormals();
    parts.push(fg);
  }
  return finalizeMerged(parts, 'woodland_fern');
}

/**
 * Builds a soft clumped forest/meadow grass tuft from 9 curved tapered blades.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const rand = mulberry32(919);
  const parts: THREE.BufferGeometry[] = [];
  const blades = 9;
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const ox = Math.cos(ang) * (0.08 + rand() * 0.22);
    const oz = Math.sin(ang) * (0.08 + rand() * 0.22);
    const dx = Math.cos(ang + (rand() - 0.5) * 0.5);
    const dz = Math.sin(ang + (rand() - 0.5) * 0.5);
    const px = -dz;
    const pz = dx;
    const h = 0.48 + rand() * 0.42;
    const lean = 0.16 + rand() * 0.26;
    const hw = 0.048 + rand() * 0.025;

    const midX = ox + dx * lean * 0.45;
    const midY = h * 0.56;
    const midZ = oz + dz * lean * 0.45;
    const tipX = ox + dx * lean;
    const tipY = h;
    const tipZ = oz + dz * lean;

    const verts = new Float32Array([
      ox - px * hw, -0.05, oz - pz * hw,
      ox + px * hw, -0.05, oz + pz * hw,
      midX + px * hw * 0.55, midY, midZ + pz * hw * 0.55,

      ox - px * hw, -0.05, oz - pz * hw,
      midX + px * hw * 0.55, midY, midZ + pz * hw * 0.55,
      midX - px * hw * 0.55, midY, midZ - pz * hw * 0.55,

      midX - px * hw * 0.55, midY, midZ - pz * hw * 0.55,
      midX + px * hw * 0.55, midY, midZ + pz * hw * 0.55,
      tipX, tipY, tipZ,
    ]);
    const uvs = new Float32Array([0, 0, 1, 0, 0.85, 0.55, 0, 0, 0.85, 0.55, 0.15, 0.55, 0.15, 0.55, 0.85, 0.55, 0.5, 1]);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    bg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    bg.computeVertexNormals();
    parts.push(bg);
  }
  return finalizeMerged(parts, 'grass_tuft');
}

/**
 * Rooted weathered tree stump with flared buttress roots + pale inner heartwood cap.
 */
function createStumpGeometry(): { bark: THREE.BufferGeometry; cap: THREE.BufferGeometry } {
  const rand = mulberry32(1013);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [0, -0.75, 0],
          [0, 0.25, 0],
          [0.02, 0.88, -0.01],
        ],
        [0.58, 0.44, 0.39],
        7,
        false,
        0.9
      )
    )
  );
  for (let r = 0; r < 5; r++) {
    const a = (r / 5) * Math.PI * 2 + (rand() - 0.5) * 0.32;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    parts.push(
      normalizeGeo(
        createTaperedTube(
          [
            [dx * 0.24, 0.38, dz * 0.24],
            [dx * 0.72, -0.02, dz * 0.72],
            [dx * 1.15, -0.72, dz * 1.15],
          ],
          [0.2, 0.13, 0.05],
          4,
          false,
          0.9
        )
      )
    );
  }
  const cap = new THREE.CylinderGeometry(0.37, 0.38, 0.06, 7);
  cap.translate(0.02, 0.89, -0.01);
  cap.computeBoundingSphere();
  return {
    bark: finalizeMerged(parts, 'tree_stump_bark'),
    cap,
  };
}

/**
 * Curved fallen log with snapped side stubs & jagged taper.
 */
function createFallenLogGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [-3.7, 0.02, 0.08],
          [-1.2, 0.06, -0.1],
          [1.4, 0.03, 0.12],
          [3.65, -0.02, 0.02],
        ],
        [0.42, 0.36, 0.3, 0.22],
        7,
        true,
        1.1
      )
    )
  );
  // Broken branch stubs
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [-1.4, 0.12, 0],
          [-1.1, 0.65, 0.36],
          [-0.95, 1.05, 0.56],
        ],
        [0.12, 0.075, 0.03],
        4,
        false,
        0.9
      )
    )
  );
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [0.95, 0.12, 0.06],
          [1.25, 0.52, -0.42],
          [1.55, 0.78, -0.68],
        ],
        [0.1, 0.065, 0.025],
        4,
        false,
        0.9
      )
    )
  );
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [2.3, 0.06, 0.04],
          [2.55, 0.42, 0.32],
        ],
        [0.085, 0.03],
        4,
        false,
        0.9
      )
    )
  );
  return finalizeMerged(parts, 'fallen_log_deadwood');
}

function createFallenBranchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [-1.25, 0.02, 0.04],
          [-0.25, 0.05, -0.06],
          [0.9, 0.02, 0.1],
          [1.5, 0.04, 0.04],
        ],
        [0.09, 0.07, 0.05, 0.025],
        5,
        false,
        0.8
      )
    )
  );
  parts.push(
    normalizeGeo(
      createTaperedTube(
        [
          [0.15, 0.04, 0],
          [0.52, 0.16, 0.48],
        ],
        [0.05, 0.02],
        4,
        false,
        0.8
      )
    )
  );
  return finalizeMerged(parts, 'fallen_branch');
}

/**
 * Lightweight 2D spatial hash ensuring organic minimum spacing between tree trunks.
 */
class SpatialSpacingGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<number, Array<{ x: number; z: number; r: number }>>();

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  private key(ix: number, iz: number): number {
    return (ix + 512) * 1024 + (iz + 512);
  }

  canPlace(x: number, z: number, minRadius: number): boolean {
    const ix = Math.floor(x / this.cellSize);
    const iz = Math.floor(z / this.cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.cells.get(this.key(ix + dx, iz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const need = minRadius + item.r;
          const ddx = x - item.x;
          const ddz = z - item.z;
          if (ddx * ddx + ddz * ddz < need * need) return false;
        }
      }
    }
    return true;
  }

  insert(x: number, z: number, r: number): void {
    const ix = Math.floor(x / this.cellSize);
    const iz = Math.floor(z / this.cellSize);
    const k = this.key(ix, iz);
    let list = this.cells.get(k);
    if (!list) {
      list = [];
      this.cells.set(k, list);
    }
    list.push({ x, z, r });
  }
}

export function buildIronRidgeVegetation(materials: FrontierMaterials): VegetationResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_VegetationAndRocks';

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const vegTex = buildVegetationTextures();
  disposableTex.push(
    vegTex.pineBarkMap,
    vegTex.pineBarkBump,
    vegTex.aspenBarkMap,
    vegTex.aspenBarkBump,
    vegTex.snagBarkMap,
    vegTex.snagBarkBump,
    vegTex.needleMap,
    vegTex.needleBump,
    vegTex.foliageRoughnessMap
  );

  // Scoped high-detail PBR materials for trees & undergrowth
  const pineBarkMat = new THREE.MeshStandardMaterial({
    map: vegTex.pineBarkMap,
    bumpMap: vegTex.pineBarkBump,
    bumpScale: 0.28,
    roughness: 0.94,
    metalness: 0.0,
  });
  const aspenBarkMat = new THREE.MeshStandardMaterial({
    map: vegTex.aspenBarkMap,
    bumpMap: vegTex.aspenBarkBump,
    bumpScale: 0.16,
    roughness: 0.86,
    metalness: 0.0,
  });
  const snagBarkMat = new THREE.MeshStandardMaterial({
    map: vegTex.snagBarkMap,
    bumpMap: vegTex.snagBarkBump,
    bumpScale: 0.24,
    roughness: 0.96,
    metalness: 0.0,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', // modulated per-instance via setColorAt
    map: vegTex.needleMap,
    bumpMap: vegTex.needleBump,
    bumpScale: 0.42,
    roughnessMap: vegTex.foliageRoughnessMap,
    roughness: 0.92,
    metalness: 0.0,
  });
  const foliageFarMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: vegTex.needleMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  const shrubMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: vegTex.needleMap,
    bumpMap: vegTex.needleBump,
    bumpScale: 0.24,
    roughness: 0.94,
    metalness: 0.0,
  });
  const fernGrassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const stumpCapMat = new THREE.MeshStandardMaterial({
    color: '#b79772',
    roughness: 0.9,
    metalness: 0.0,
  });
  disposableMats.push(
    pineBarkMat,
    aspenBarkMat,
    snagBarkMat,
    foliageMat,
    foliageFarMat,
    shrubMat,
    fernGrassMat,
    stumpCapMat
  );

  const barkMatFor = (kind: 'pine' | 'aspen' | 'snag') =>
    kind === 'aspen' ? aspenBarkMat : kind === 'snag' ? snagBarkMat : pineBarkMat;

  const speciesModels = buildAllSpeciesModels();
  const speciesOrder: TreeSpeciesId[] = [
    'matureSpruce',
    'douglasFir',
    'lodgepolePine',
    'youngPine',
    'mountainPine',
    'valleyAspen',
    'deadSnag',
  ];
  for (const id of speciesOrder) {
    const m = speciesModels[id];
    disposableGeos.push(m.trunkNear, m.trunkFar);
    if (m.canopyNear) disposableGeos.push(m.canopyNear);
    if (m.canopyFar) disposableGeos.push(m.canopyFar);
  }

  const rand = mulberry32(1926);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();

  const placements: Record<TreeSpeciesId, TreePlacement[]> = {
    matureSpruce: [],
    douglasFir: [],
    lodgepolePine: [],
    youngPine: [],
    mountainPine: [],
    valleyAspen: [],
    deadSnag: [],
  };

  // Rich cool evergreen Western mountain palette
  const pinePalette = [
    '#2a4130',
    '#314c35',
    '#355238',
    '#263c31',
    '#3c593b',
    '#2d463c',
    '#435b3a',
    '#25392d',
  ];
  const aspenPalette = ['#9e8c45', '#ae9549', '#7f7e3f', '#ba9b4d', '#8e8842'];
  const spacing = new SpatialSpacingGrid(6.0);

  const minBound = -CORE_HALF_SIZE + 38;
  const maxBound = CORE_HALF_SIZE - 38;

  const isWideClear = (x: number, z: number, extraPad: number): boolean => {
    if (isClearedForForest(x, z)) return false;
    const road = queryNearestRoad(x, z);
    const minDist = road.halfWidth + (road.roadClass === 'trail' ? 2.6 + extraPad * 0.4 : 5.1 + extraPad);
    return road.distance >= minDist;
  };

  // Pass 1: Organic clustered forest & mother trees across Iron Ridge
  const maxPrimaryTrees = 2680;
  let totalTrees = 0;
  const motherEdges: Array<{ x: number; z: number; y: number }> = [];

  for (let i = 0; i < 8800 && totalTrees < maxPrimaryTrees; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);

    const y = groundHeightAt(x, z);
    if (y > 158 || y < 14) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.28) continue;

    // Clumped multi-octave density leaves sunlit natural clearings and thick interiors
    const densityNoise = fbm2D(x * 0.0065 + 12.1, z * 0.0065 - 4.4, 3) * 0.5 + 0.5;
    const clusterMicro = fbm2D(x * 0.022 - 3.7, z * 0.022 + 9.4, 2) * 0.5 + 0.5;
    const isPinewood = x < -90 && z < 160;
    const threshold = isPinewood ? 0.22 : y > 124 ? 0.52 : 0.38;
    const combinedDensity = densityNoise * 0.72 + clusterMicro * 0.28;
    if (combinedDensity < threshold && rand() > 0.1) continue;

    if (!isWideClear(x, z, 1.3)) continue;

    const altitudeFactor = y > 118 ? 0.64 + 0.36 * (1 - (y - 118) / 42) : 1.0;
    const riverNear = queryNearestRiver(x, z);
    const isRiparianAspen =
      y < 52 && riverNear.signedToEdge > 7 && riverNear.signedToEdge < 34 && rand() < 0.24;

    let species: TreeSpeciesId;
    let baseScale: number;
    let minSep: number;
    let tint: string;

    if (isRiparianAspen) {
      species = 'valleyAspen';
      baseScale = (0.88 + rand() * 0.58) * altitudeFactor;
      minSep = 2.4 * baseScale;
      tint = aspenPalette[Math.floor(rand() * aspenPalette.length)];
    } else if (y > 128 && rand() < 0.38) {
      species = 'mountainPine';
      baseScale = 0.8 + rand() * 0.55;
      minSep = 2.6 * baseScale;
      tint = pinePalette[Math.floor(rand() * pinePalette.length)];
    } else if (combinedDensity > 0.55 && rand() < 0.055 && y > 32) {
      species = 'deadSnag';
      baseScale = (0.85 + rand() * 0.55) * altitudeFactor;
      minSep = 2.1 * baseScale;
      tint = '#ffffff';
    } else {
      const pick = rand();
      if (pick < 0.34) {
        species = 'matureSpruce';
        baseScale = (0.94 + rand() * 0.66) * altitudeFactor;
        minSep = 2.75 * baseScale;
      } else if (pick < 0.62) {
        species = 'douglasFir';
        baseScale = (0.9 + rand() * 0.6) * altitudeFactor;
        minSep = 2.9 * baseScale;
      } else if (pick < 0.88) {
        species = 'lodgepolePine';
        baseScale = (0.92 + rand() * 0.64) * altitudeFactor;
        minSep = 2.3 * baseScale;
      } else {
        species = 'youngPine';
        baseScale = (0.78 + rand() * 0.45) * altitudeFactor;
        minSep = 1.65 * baseScale;
      }
      tint = pinePalette[Math.floor(rand() * pinePalette.length)];
    }

    if (!spacing.canPlace(x, z, minSep)) continue;
    spacing.insert(x, z, minSep);

    // Dynamic slope-aware burial so downhill roots never float even on steep flanks
    const anchorY = y - (0.3 + slope * 1.9);
    placements[species].push({
      x,
      y: anchorY,
      z,
      sx: baseScale * (0.86 + rand() * 0.28),
      sy: baseScale * (0.92 + rand() * 0.36),
      rot: rand() * Math.PI * 2,
      tx: (rand() - 0.5) * (species === 'mountainPine' ? 0.1 : 0.05),
      tz: (rand() - 0.5) * (species === 'mountainPine' ? 0.1 : 0.05),
      tint,
    });
    totalTrees++;

    // Record transitional edge candidates to skirt with natural young pine saplings
    if (
      species !== 'deadSnag' &&
      species !== 'youngPine' &&
      combinedDensity < 0.58 &&
      y < 126 &&
      motherEdges.length < 360
    ) {
      motherEdges.push({ x, z, y });
    }
  }

  // Pass 2: Natural sapling skirts blending forest edges softly into meadows & rocky slopes
  for (let i = 0; i < motherEdges.length; i++) {
    const m = motherEdges[i];
    const saplings = 1 + (rand() > 0.48 ? 1 : 0);
    for (let s = 0; s < saplings; s++) {
      const ang = rand() * Math.PI * 2;
      const dist = 4.2 + rand() * 7.8;
      const sx = m.x + Math.cos(ang) * dist;
      const sz = m.z + Math.sin(ang) * dist;
      if (sx < minBound || sx > maxBound || sz < minBound || sz > maxBound) continue;
      const sy = groundHeightAt(sx, sz);
      if (sy > 136 || sy < 14) continue;
      const slope = terrainSlopeAt(sx, sz);
      if (slope > 0.27) continue;
      if (!isWideClear(sx, sz, 0.2)) continue;
      const sc = 0.72 + rand() * 0.52;
      const minSep = 1.45 * sc;
      if (!spacing.canPlace(sx, sz, minSep)) continue;
      spacing.insert(sx, sz, minSep);
      placements.youngPine.push({
        x: sx,
        y: sy - (0.24 + slope * 1.4),
        z: sz,
        sx: sc * (0.88 + rand() * 0.22),
        sy: sc * (0.86 + rand() * 0.34),
        rot: rand() * Math.PI * 2,
        tx: (rand() - 0.5) * 0.06,
        tz: (rand() - 0.5) * 0.06,
        tint: pinePalette[Math.floor(rand() * pinePalette.length)],
      });
      totalTrees++;
    }
  }

  // Pass 3: Sparse gnarled timberline trees clinging to rocky high mountain benches
  for (let i = 0; i < 650; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    if (y < 126 || y > 165) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.34 || isClearedForForest(x, z)) continue;
    if (!spacing.canPlace(x, z, 3.2)) continue;
    spacing.insert(x, z, 3.2);
    const sc = 0.72 + rand() * 0.48;
    placements.mountainPine.push({
      x,
      y: y - (0.4 + slope * 2.1),
      z,
      sx: sc,
      sy: sc * (0.85 + rand() * 0.28),
      rot: rand() * Math.PI * 2,
      tx: (rand() - 0.5) * 0.12,
      tz: (rand() - 0.5) * 0.12,
      tint: pinePalette[Math.floor(rand() * pinePalette.length)],
    });
    totalTrees++;
  }

  // Spatial 3x3 THREE.LOD cells (zero changes needed in IronRidgeScene.ts!)
  const GRID_N = 3;
  const CELL_SPAN = (CORE_HALF_SIZE * 2) / GRID_N;
  const TREE_LOD_DIST = 465;
  const FLOOR_LOD_DIST = 390;

  const cellIndex = (x: number, z: number): number => {
    const cx = Math.min(GRID_N - 1, Math.max(0, Math.floor((x + CORE_HALF_SIZE) / CELL_SPAN)));
    const cz = Math.min(GRID_N - 1, Math.max(0, Math.floor((z + CORE_HALF_SIZE) / CELL_SPAN)));
    return cz * GRID_N + cx;
  };

  const cellCenters: Array<{ cx: number; cy: number; cz: number }> = [];
  for (let cz = 0; cz < GRID_N; cz++) {
    for (let cx = 0; cx < GRID_N; cx++) {
      const wx = -CORE_HALF_SIZE + (cx + 0.5) * CELL_SPAN;
      const wz = -CORE_HALF_SIZE + (cz + 0.5) * CELL_SPAN;
      cellCenters.push({ cx: wx, cy: groundHeightAt(wx, wz), cz: wz });
    }
  }

  const frostColor = new THREE.Color('#4d625a');
  const buildSpeciesCellMeshes = (
    speciesId: TreeSpeciesId,
    list: TreePlacement[],
    cellIdx: number,
    isNear: boolean
  ): THREE.Group | null => {
    if (list.length === 0) return null;
    const model = speciesModels[speciesId];
    const center = cellCenters[cellIdx];
    const subGroup = new THREE.Group();
    const trunkGeo = isNear ? model.trunkNear : model.trunkFar;
    const barkMat = barkMatFor(model.barkKind);

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, list.length);
    trunks.name = `${speciesId}_${cellIdx}_${isNear ? 'Near' : 'Far'}_Trunks`;
    trunks.castShadow = isNear;
    trunks.receiveShadow = true;

    const canopyGeo = isNear ? model.canopyNear : model.canopyFar;
    const canopies = canopyGeo
      ? new THREE.InstancedMesh(canopyGeo, isNear ? foliageMat : foliageFarMat, list.length)
      : null;
    if (canopies) {
      canopies.name = `${speciesId}_${cellIdx}_${isNear ? 'Near' : 'Far'}_Canopies`;
      canopies.castShadow = isNear || model.castShadowFar;
      canopies.receiveShadow = true;
    }

    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x - center.cx, t.y - center.cy, t.z - center.cz);
      dummy.rotation.set(t.tx, t.rot, t.tz);
      dummy.scale.set(t.sx, t.sy, t.sx);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      if (canopies) {
        canopies.setMatrixAt(i, dummy.matrix);
        color.set(t.tint);
        if (t.y > 110 && speciesId !== 'valleyAspen') {
          color.lerp(frostColor, 0.24);
        }
        canopies.setColorAt(i, color);
      }
    }

    trunks.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    subGroup.add(trunks);

    if (canopies) {
      canopies.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      canopies.computeBoundingSphere();
      subGroup.add(canopies);
    }
    return subGroup;
  };

  for (let cellIdx = 0; cellIdx < GRID_N * GRID_N; cellIdx++) {
    const center = cellCenters[cellIdx];
    const nearGroup = new THREE.Group();
    const farGroup = new THREE.Group();
    let cellCount = 0;

    for (const speciesId of speciesOrder) {
      const bucket = placements[speciesId].filter((p) => cellIndex(p.x, p.z) === cellIdx);
      if (bucket.length === 0) continue;
      cellCount += bucket.length;
      const nSub = buildSpeciesCellMeshes(speciesId, bucket, cellIdx, true);
      const fSub = buildSpeciesCellMeshes(speciesId, bucket, cellIdx, false);
      if (nSub) nearGroup.add(nSub);
      if (fSub) farGroup.add(fSub);
    }

    if (cellCount === 0) continue;
    const lod = new THREE.LOD();
    lod.name = `IronRidge_ForestLOD_Cell_${cellIdx}`;
    lod.position.set(center.cx, center.cy, center.cz);
    lod.addLevel(nearGroup, 0);
    lod.addLevel(farGroup, TREE_LOD_DIST);
    group.add(lod);
  }

  // Rocks, cliff outcrops & shoreline boulders (PRESERVED intact)
  const rockGeo = createRockGeometry(77);
  disposableGeos.push(rockGeo);
  const rockPositions: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    tint: string;
  }> = [];
  const rockTints = ['#63615c', '#575652', '#706d66', '#4f4e4b', '#6d5e52'];

  for (let i = 0; i < 1200; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    const river = queryNearestRiver(x, z);

    const nearShore = river.signedToEdge > -2 && river.signedToEdge < 14;
    const isAlpine = y > 135 || slope > 0.2;
    const isScatter = rand() < 0.14;
    if (!nearShore && !isAlpine && !isScatter) continue;

    // Keep building footprints & town center clean
    if (Math.hypot(x + 62, z - 122) < 58 && !nearShore) continue;

    const baseS = nearShore ? 0.9 + rand() * 2.4 : isAlpine ? 2.2 + rand() * 5.8 : 0.8 + rand() * 2.1;
    rockPositions.push({
      x,
      y: y - baseS * 0.28, // embedded solidly into soil
      z,
      sx: baseS * (0.85 + rand() * 0.55),
      sy: baseS * (0.65 + rand() * 0.65),
      sz: baseS * (0.85 + rand() * 0.55),
      rx: (rand() - 0.5) * 0.35,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.35,
      tint: rockTints[Math.floor(rand() * rockTints.length)],
    });

    if (rockPositions.length >= 520) break;
  }

  const rockInst = new THREE.InstancedMesh(rockGeo, materials.graniteRock, rockPositions.length);
  rockInst.name = 'IronRidge_Boulders';
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  for (let i = 0; i < rockPositions.length; i++) {
    const r = rockPositions[i];
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(r.rx, r.ry, r.rz);
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    color.set(r.tint);
    rockInst.setColorAt(i, color);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // Undergrowth evergreen shrubs (clustered near edges, riverbanks & beneath trees)
  const shrubGeo = createShrubGeometry();
  const fernGeo = createFernGeometry();
  const grassGeo = createGrassTuftGeometry();
  const stumpGeo = createStumpGeometry();
  const fallenLogGeo = createFallenLogGeometry();
  const fallenBranchGeo = createFallenBranchGeometry();
  disposableGeos.push(shrubGeo, fernGeo, grassGeo, stumpGeo.bark, stumpGeo.cap, fallenLogGeo, fallenBranchGeo);

  const shrubPoints: FloorPlacement[] = [];
  const shrubTints = ['#394d2f', '#465834', '#31442a', '#535f37', '#4a4930', '#3f5335'];
  for (let i = 0; i < 2400; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    if (y > 132 || y < 14) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.25 || isClearedForForest(x, z)) continue;
    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.72 + rand() * 1.18;
    shrubPoints.push({
      x,
      y: y - 0.14 - slope * 0.25,
      z,
      sx: s * (0.9 + rand() * 0.28),
      sy: s * (0.8 + rand() * 0.34),
      sz: s * (0.9 + rand() * 0.28),
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: shrubTints[Math.floor(rand() * shrubTints.length)],
    });
    if (shrubPoints.length >= 780) break;
  }

  // Radiating woodland ferns clustered inside damp shaded forest floors & river edges
  const fernPoints: FloorPlacement[] = [];
  const fernTints = ['#3b542b', '#456130', '#354b27', '#4e6632', '#3d5830'];
  for (let i = 0; i < 2800; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    if (y > 112 || y < 14) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.24 || isClearedForForest(x, z)) continue;
    const river = queryNearestRiver(x, z);
    const inPinewood = x < -40 && z < 240;
    const dampEnough = inPinewood || river.signedToEdge < 42 || fbm2D(x * 0.015, z * 0.015, 2) > 0.1;
    if (!dampEnough) continue;
    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.85 + rand() * 0.95;
    fernPoints.push({
      x,
      y: y - 0.06,
      z,
      sx: s,
      sy: s * (0.85 + rand() * 0.35),
      sz: s,
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: fernTints[Math.floor(rand() * fernTints.length)],
    });
    if (fernPoints.length >= 960) break;
  }

  // Forest & meadow grass tufts blending glades, Frostfall meadows & trail shoulders
  const grassPoints: FloorPlacement[] = [];
  const grassTints = ['#4f5c31', '#5c6634', '#46522d', '#686b3a', '#555e33', '#706b3f'];
  for (let i = 0; i < 4200; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    if (y > 122 || y < 15) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.22) continue;
    const road = queryNearestRoad(x, z);
    // Keep right off road wheel ruts, allow grass gently along grassy borders & Frostfall meadow
    if (road.distance < road.halfWidth + 1.2) continue;
    const river = queryNearestRiver(x, z);
    if (river.signedToEdge < 2.2) continue;
    // Skip town/mine/sawmill central yards while allowing meadow edges
    if (Math.hypot(x + 68, z - 126) < 64) continue;
    if (Math.hypot(x - 338, z + 236) < 62) continue;
    if (Math.hypot(x + 372, z - 352) < 58) continue;

    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.8 + rand() * 1.1;
    grassPoints.push({
      x,
      y: y - 0.04,
      z,
      sx: s * (0.9 + rand() * 0.45),
      sy: s * (0.85 + rand() * 0.55),
      sz: s * (0.9 + rand() * 0.45),
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: grassTints[Math.floor(rand() * grassTints.length)],
    });
    if (grassPoints.length >= 1350) break;
  }

  // Helper to mount floor undergrowth inside spatial 3x3 THREE.LOD cells (culled cleanly when far)
  const addFloorLodLayer = (
    points: FloorPlacement[],
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cullDist: number,
    alignStrength: number
  ) => {
    for (let cellIdx = 0; cellIdx < GRID_N * GRID_N; cellIdx++) {
      const bucket = points.filter((p) => cellIndex(p.x, p.z) === cellIdx);
      if (bucket.length === 0) continue;
      const center = cellCenters[cellIdx];
      const inst = new THREE.InstancedMesh(geo, mat, bucket.length);
      inst.name = `${name}_Cell_${cellIdx}`;
      inst.receiveShadow = true;
      for (let i = 0; i < bucket.length; i++) {
        const p = bucket[i];
        dummy.position.set(p.x - center.cx, p.y - center.cy, p.z - center.cz);
        normalVec.set(
          p.nx * alignStrength,
          1 - alignStrength + p.ny * alignStrength,
          p.nz * alignStrength
        ).normalize();
        alignQuat.setFromUnitVectors(upVec, normalVec);
        yawQuat.setFromAxisAngle(upVec, p.rot);
        dummy.quaternion.copy(alignQuat).multiply(yawQuat);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.set(p.tint);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();

      const lod = new THREE.LOD();
      lod.position.set(center.cx, center.cy, center.cz);
      lod.addLevel(inst, 0);
      lod.addLevel(new THREE.Group(), cullDist);
      group.add(lod);
    }
  };

  addFloorLodLayer(shrubPoints, shrubGeo, shrubMat, 'IronRidge_Shrubs', 560, 0.28);
  addFloorLodLayer(fernPoints, fernGeo, fernGrassMat, 'IronRidge_Ferns', FLOOR_LOD_DIST, 0.45);
  addFloorLodLayer(grassPoints, grassGeo, fernGrassMat, 'IronRidge_GrassTufts', FLOOR_LOD_DIST - 40, 0.35);

  // Rooted weathered stumps (Pinewood Forest & edges of Blackpine Logging Camp)
  const stumpList: FloorPlacement[] = [];
  for (let i = 0; i < 420; i++) {
    const nearCamp = rand() < 0.55;
    const x = nearCamp ? -540 + rand() * 340 : minBound + rand() * (maxBound - minBound);
    const z = nearCamp ? 160 + rand() * 360 : minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    if (y > 118 || y < 16) continue;
    const slope = terrainSlopeAt(x, z);
    if (slope > 0.24 || isClearedForForest(x, z)) continue;
    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.72 + rand() * 0.65;
    stumpList.push({
      x,
      y: y - 0.14 - slope * 0.3,
      z,
      sx: s,
      sy: s * (0.78 + rand() * 0.48),
      sz: s,
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: '#ffffff',
    });
    if (stumpList.length >= 110) break;
  }
  if (stumpList.length > 0) {
    const stumpBarkInst = new THREE.InstancedMesh(stumpGeo.bark, pineBarkMat, stumpList.length);
    const stumpCapInst = new THREE.InstancedMesh(stumpGeo.cap, stumpCapMat, stumpList.length);
    stumpBarkInst.name = 'IronRidge_TreeStumps';
    stumpCapInst.name = 'IronRidge_TreeStumpCaps';
    stumpBarkInst.castShadow = true;
    stumpBarkInst.receiveShadow = true;
    stumpCapInst.receiveShadow = true;
    for (let i = 0; i < stumpList.length; i++) {
      const s = stumpList[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.sx, s.sy, s.sz);
      dummy.updateMatrix();
      stumpBarkInst.setMatrixAt(i, dummy.matrix);
      stumpCapInst.setMatrixAt(i, dummy.matrix);
    }
    stumpBarkInst.instanceMatrix.needsUpdate = true;
    stumpCapInst.instanceMatrix.needsUpdate = true;
    stumpBarkInst.computeBoundingSphere();
    stumpCapInst.computeBoundingSphere();
    group.add(stumpBarkInst);
    group.add(stumpCapInst);
  }

  // Slope-aligned branching fallen logs & deadwood scattered naturally in Pinewood & slopes
  const fallenList: FloorPlacement[] = [];
  for (let i = 0; i < 280; i++) {
    const inPinewood = rand() < 0.72;
    const x = inPinewood ? -580 + rand() * 520 : minBound + rand() * (maxBound - minBound);
    const z = inPinewood ? -440 + rand() * 820 : minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    if (y > 125 || y < 15 || slope > 0.24 || isClearedForForest(x, z)) continue;
    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.75 + rand() * 0.72;
    fallenList.push({
      x,
      y: y + 0.08,
      z,
      sx: s,
      sy: 0.9 + rand() * 0.35,
      sz: 0.9 + rand() * 0.35,
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: '#ffffff',
    });
    if (fallenList.length >= 96) break;
  }
  if (fallenList.length > 0) {
    const fallenInst = new THREE.InstancedMesh(fallenLogGeo, snagBarkMat, fallenList.length);
    fallenInst.name = 'IronRidge_FallenLogs';
    fallenInst.castShadow = true;
    fallenInst.receiveShadow = true;
    for (let i = 0; i < fallenList.length; i++) {
      const fl = fallenList[i];
      dummy.position.set(fl.x, fl.y, fl.z);
      normalVec.set(fl.nx, fl.ny, fl.nz).normalize();
      alignQuat.setFromUnitVectors(upVec, normalVec);
      yawQuat.setFromAxisAngle(upVec, fl.rot);
      dummy.quaternion.copy(alignQuat).multiply(yawQuat);
      dummy.scale.set(fl.sx, fl.sy, fl.sz);
      dummy.updateMatrix();
      fallenInst.setMatrixAt(i, dummy.matrix);
    }
    fallenInst.instanceMatrix.needsUpdate = true;
    fallenInst.computeBoundingSphere();
    group.add(fallenInst);
  }

  // Smaller scattered fallen branches across forest floors
  const branchList: FloorPlacement[] = [];
  for (let i = 0; i < 620; i++) {
    const x = minBound + rand() * (maxBound - minBound);
    const z = minBound + rand() * (maxBound - minBound);
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);
    if (y > 128 || y < 15 || slope > 0.25 || isClearedForForest(x, z)) continue;
    const [nx, ny, nz] = terrainNormalAt(x, z);
    const s = 0.72 + rand() * 0.95;
    branchList.push({
      x,
      y: y + 0.04,
      z,
      sx: s,
      sy: s * 0.9,
      sz: s,
      nx,
      ny,
      nz,
      rot: rand() * Math.PI * 2,
      tint: '#c9c4bc',
    });
    if (branchList.length >= 220) break;
  }
  addFloorLodLayer(branchList, fallenBranchGeo, snagBarkMat, 'IronRidge_FallenBranches', FLOOR_LOD_DIST, 0.95);

  return {
    group,
    treeInstances: totalTrees,
    rockInstances: rockPositions.length,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
    },
  };
}
