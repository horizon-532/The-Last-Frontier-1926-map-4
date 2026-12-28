import {
  BRIDGE_DEFINITIONS,
  BUILDING_FOOTPRINTS,
  COMPILED_RIVERS,
  COMPILED_ROADS,
  WATERFALLS,
} from './geography';
import {
  clamp,
  distToOrientedBox,
  distanceToPolyline,
  fbm2D,
  lerp,
  radialGaussian,
  ridgedFbm2D,
  smoothstep,
} from './math';
import { RoadClass } from './types';

export interface RiverQuery {
  readonly distance: number;
  readonly signedToEdge: number; // < 0 inside water channel
  readonly width: number;
  readonly depth: number;
  readonly t: number;
  readonly isMain: boolean;
  readonly riverId: string;
  readonly waterSurfaceY: number;
  readonly waterSurfaceOffset: number;
}

export interface RoadQuery {
  readonly distance: number;
  readonly halfWidth: number;
  readonly roadClass: RoadClass;
  readonly edgeFactor: number; // 1 = center of road, 0 = outside shoulder
}

/**
 * Computes the uncarved natural mountain elevation before river channels,
 * waterfall cliffs, settlement terraces, or road grading are applied.
 */
function baseMountainElevation(x: number, z: number): number {
  // Subtle domain warping breaks artificial grid alignment in mountain ridges
  const wx = x + fbm2D(x * 0.0014 + 3.1, z * 0.0014 - 7.4, 3) * 145;
  const wz = z + fbm2D(x * 0.0014 - 11.2, z * 0.0014 + 5.8, 3) * 145;

  // Base undulating mountain topography
  const lowFreq = fbm2D(wx * 0.0011, wz * 0.0011, 4) * 28;
  const midHills = fbm2D(wx * 0.0032 + 19.3, wz * 0.0032 - 4.7, 4) * 18;
  const fineDetail = fbm2D(x * 0.011 - 8.2, z * 0.011 + 14.1, 3) * 4.5;

  // Sharp realistic mountain ridges (never polygonal cones!)
  const ridgeA = ridgedFbm2D(wx * 0.00185 + 2.4, wz * 0.00185 - 6.1, 5);
  const ridgeB = ridgedFbm2D(wx * 0.0036 - 9.5, wz * 0.0036 + 3.7, 4);
  const ridgedCombined = ridgeA * 0.72 + ridgeB * 0.28;

  // Base valley floor starts around 36m
  let h = 38 + lowFreq * 0.45 + midHills * 0.4 + fineDetail * 0.55;

  // High Pass Mountains massif across the North (z < -260)
  const northMassif = smoothstep(-140, -560, z) * (0.65 + 0.35 * ridgedCombined);
  const peakWestNorth = radialGaussian(wx, wz, -360, -590, 290, 250) * (135 + ridgeA * 68);
  const peakCenterNorth = radialGaussian(wx, wz, 145, -620, 270, 230) * (152 + ridgeA * 66);
  const peakEastNorth = radialGaussian(wx, wz, 540, -490, 280, 260) * (145 + ridgeA * 72);
  const passRidge = radialGaussian(x, z, 52, -455, 190, 140) * (88 + ridgeB * 32);

  // Subtle carved saddle at the High Pass overlook so the switchback climbs naturally
  const passSaddle = radialGaussian(x, z, 40, -430, 88, 70);
  h += northMassif * (75 + ridgeA * 68) + peakWestNorth + peakCenterNorth + peakEastNorth + passRidge;
  h -= passSaddle * 28;

  // Eastern granite mountain wall behind Frostfall Valley & Mining District
  const eastWall = smoothstep(260, 740, x) * (0.45 + 0.55 * ridgedCombined);
  const eastPeak = radialGaussian(wx, wz, 640, 80, 260, 320) * (108 + ridgeA * 56);
  const eastSouthRidge = radialGaussian(wx, wz, 610, 460, 270, 260) * (112 + ridgeA * 58);
  h += eastWall * (58 + ridgeA * 48) + eastPeak + eastSouthRidge;

  // Western forested mountain flanks behind Pinewood & Blackpine
  const westFlank = smoothstep(-280, -760, x) * (0.5 + 0.5 * ridgedCombined);
  const westRidge = radialGaussian(wx, wz, -660, -80, 280, 340) * (92 + ridgeA * 54);
  const westSouthHill = radialGaussian(wx, wz, -690, 470, 250, 250) * (84 + ridgeA * 44);
  h += westFlank * (44 + ridgeA * 38) + westRidge + westSouthHill;

  // Outer panoramic horizon mountains (ensures endless natural mountain enclosure with ZERO clipped edges!)
  const distFromCenter = Math.hypot(x, z);
  const outerRing = smoothstep(690, 1120, distFromCenter);
  const outerRidges = ridgedFbm2D(wx * 0.0017 + 14.0, wz * 0.0017 - 11.0, 5);
  // Leave a slight valley exit south-southwest where Silverwater River leaves the region
  const riverExitMask =
    1 - radialGaussian(x, z, -520, 860, 220, 240) * 0.85 - radialGaussian(x, z, -90, -880, 160, 180) * 0.55;
  h += outerRing * (72 + outerRidges * 125) * clamp(riverExitMask, 0.15, 1.0);

  // Subtle carved basin around Frostfall Valley so meadows read wide and serene
  const frostfallBasin = radialGaussian(x, z, 155, 325, 190, 155);
  h = lerp(h, 24 + fineDetail * 0.45 + midHills * 0.12, frostfallBasin * 0.82);

  // Iron Ridge Town natural glacial bench (elev ~44m, backed by steep western & northern hills)
  const townBench = radialGaussian(x, z, -64, 122, 108, 92);
  h = lerp(h, 44.2 + fineDetail * 0.15, townBench * 0.92);

  // Blackpine Logging Camp cleared basin (elev ~38.8m)
  const campBasin = radialGaussian(x, z, -372, 344, 104, 88);
  h = lerp(h, 38.8 + fineDetail * 0.25, campBasin * 0.88);

  // Iron Mining District rocky amphitheater bench (elev ~96m against eastern mountain wall)
  const mineBench = radialGaussian(x, z, 342, -252, 112, 86);
  const mineCliffBack = smoothstep(-258, -325, z) * radialGaussian(x, z, 360, -330, 150, 95);
  h = lerp(h, 96.0 + fineDetail * 0.35, mineBench * 0.78);
  h += mineCliffBack * 42;

  // Frostfall Waterfall Shelf (creates dramatic rock escarpment between x=348 and x=304)
  const shelfMask = radialGaussian(x, z, 398, 286, 130, 95);
  const eastStep = smoothstep(300, 354, x);
  h = lerp(h, lerp(24.5, 58.0, eastStep) + fineDetail * 0.3, shelfMask * 0.9);

  // Upper Iron Creek Waterfall shelf near High Pass ravine
  const ironShelfMask = radialGaussian(x, z, 194, -328, 70, 58);
  const ironStep = smoothstep(-298, -336, z);
  h = lerp(h, lerp(58, 92, ironStep) + fineDetail * 0.25, ironShelfMask * 0.85);

  // Subtle geological rock strata ledges & erosion gullies on upper mountain faces
  const erosionZone = smoothstep(82, 165, h);
  if (erosionZone > 0.01) {
    const strataStep = Math.sin(h * 0.24 + fbm2D(wx * 0.008, wz * 0.008, 2) * 3.4) * 1.9;
    const gully = Math.abs(fbm2D(wx * 0.011 + 5.2, wz * 0.011 - 3.7, 3));
    h += (strataStep - gully * 2.8) * erosionZone;
  }

  return Math.max(h, 8);
}

/**
 * Water surface elevation along any river parameter t ∈ [0, 1]
 */
export function riverWaterElevationAt(riverId: string, t: number): number {
  if (riverId === 'silverwater-river') {
    // Gentle continuous downhill flow from northern basin (54m) through town (20.5m)
    // and Frostfall Valley (16.5m) out past Blackpine (11.5m)
    if (t < 0.34) {
      return lerp(54, 29, smoothstep(0, 0.34, t));
    }
    if (t < 0.56) {
      return lerp(29, 20.5, smoothstep(0.34, 0.56, t));
    }
    return lerp(20.5, 11.2, smoothstep(0.56, 1.0, t));
  }
  if (riverId === 'frostfall-brook') {
    // High shelf -> Frostfall Cascade drop (54m -> 20.5m) -> meander into main river (16.2m)
    const drop = smoothstep(0.38, 0.54, t);
    const upper = lerp(58.5, 54.5, clamp(t / 0.38, 0, 1));
    const lower = lerp(20.8, 16.4, clamp((t - 0.54) / 0.46, 0, 1));
    return lerp(upper, lower, drop);
  }
  // upper-iron-creek
  const drop = smoothstep(0.32, 0.5, t);
  const upper = lerp(96.0, 90.0, clamp(t / 0.32, 0, 1));
  const lower = lerp(56.0, 29.0, clamp((t - 0.5) / 0.5, 0, 1));
  return lerp(upper, lower, drop);
}

export function queryNearestRiver(x: number, z: number): RiverQuery {
  let best: RiverQuery = {
    distance: Infinity,
    signedToEdge: Infinity,
    width: 10,
    depth: 2,
    t: 0,
    isMain: false,
    riverId: 'silverwater-river',
    waterSurfaceY: 16,
    waterSurfaceOffset: 1,
  };

  for (const compiled of COMPILED_RIVERS) {
    const res = distanceToPolyline(x, z, compiled.samples, 2);
    const w = compiled.def.widthAt(res.t);
    const signed = res.distance - w * 0.5;
    if (signed < best.signedToEdge) {
      best = {
        distance: res.distance,
        signedToEdge: signed,
        width: w,
        depth: compiled.def.depthAt(res.t),
        t: res.t,
        isMain: compiled.def.isMain,
        riverId: compiled.def.id,
        waterSurfaceY: riverWaterElevationAt(compiled.def.id, res.t),
        waterSurfaceOffset: compiled.def.waterSurfaceOffset,
      };
    }
  }

  return best;
}

export function queryNearestRoad(x: number, z: number): RoadQuery {
  let bestDist = Infinity;
  let bestHalfWidth = 3.5;
  let bestClass: RoadClass = 'main';
  let bestEdge = 0;

  for (const compiled of COMPILED_ROADS) {
    const res = distanceToPolyline(x, z, compiled.samples, 2);
    const hw = compiled.def.width * 0.5;
    const edge = 1 - smoothstep(hw * 0.72, hw * 1.48, res.distance);
    if (res.distance - hw < bestDist - bestHalfWidth) {
      bestDist = res.distance;
      bestHalfWidth = hw;
      bestClass = compiled.def.roadClass;
      bestEdge = edge;
    }
  }

  return {
    distance: bestDist,
    halfWidth: bestHalfWidth,
    roadClass: bestClass,
    edgeFactor: bestEdge,
  };
}

/**
 * Un-graded height with rivers carved, used as a stable reference for roadbeds.
 */
function heightWithRiversAndPads(x: number, z: number): number {
  let h = baseMountainElevation(x, z);

  // Carve smooth riverbeds & valley embankments for Silverwater River + tributaries
  for (const compiled of COMPILED_RIVERS) {
    const res = distanceToPolyline(x, z, compiled.samples, 2);
    const w = compiled.def.widthAt(res.t);
    const halfW = w * 0.5;
    const bankOuter = halfW + (compiled.def.isMain ? 28 : 13);
    if (res.distance < bankOuter) {
      const waterY = riverWaterElevationAt(compiled.def.id, res.t);
      const bedY = waterY - compiled.def.depthAt(res.t);
      const bankBlend = 1 - smoothstep(halfW * 0.45, bankOuter, res.distance);
      const channelCarve = 1 - smoothstep(halfW * 0.25, halfW * 1.15, res.distance);
      const targetBankY = Math.min(h, waterY + 5.2);
      h = lerp(h, targetBankY, bankBlend * 0.72);
      h = lerp(h, bedY, channelCarve * 0.96);
    }
  }

  // Carve plunge pools below waterfalls
  for (const wf of WATERFALLS) {
    const d = Math.hypot(x - wf.poolX, z - wf.poolZ);
    if (d < wf.poolRadius * 1.8) {
      const poolY = wf.id === 'frostfall-cascade' ? 17.0 : 51.0;
      const f = 1 - smoothstep(wf.poolRadius * 0.4, wf.poolRadius * 1.8, d);
      h = lerp(h, poolY, f * 0.9);
    }
  }

  // Flatten building pads softly so foundations seat neatly into the mountains
  for (const pad of BUILDING_FOOTPRINTS) {
    const d = distToOrientedBox(x, z, pad.x, pad.z, pad.width * 0.5, pad.depth * 0.5, pad.rotation);
    if (d < pad.padMargin) {
      const refY = pad.targetElevation ?? baseMountainElevation(pad.x, pad.z);
      const f = 1 - smoothstep(0.5, pad.padMargin, d);
      h = lerp(h, refY, f * 0.85);
    }
  }

  return h;
}

/**
 * Single source of truth ground elevation for all terrain chunks, roads,
 * buildings, trees, rocks, fences, and camera terrain-avoidance.
 */
export function groundHeightAt(x: number, z: number): number {
  let h = heightWithRiversAndPads(x, z);

  // Subtle roadbed shoulder smoothing so winding roads hug hillsides cleanly
  // (skipped across bridges where the roadway spans open river/gorge)
  let onBridge = false;
  for (const br of BRIDGE_DEFINITIONS) {
    const mx = (br.start[0] + br.end[0]) * 0.5;
    const mz = (br.start[1] + br.end[1]) * 0.5;
    const halfLen = Math.hypot(br.end[0] - br.start[0], br.end[1] - br.start[1]) * 0.45;
    if (Math.hypot(x - mx, z - mz) < halfLen) {
      onBridge = true;
      break;
    }
  }

  if (!onBridge) {
    const roadRes = queryNearestRoad(x, z);
    const outerShoulder = roadRes.halfWidth + (roadRes.roadClass === 'trail' ? 2.5 : 5.5);
    if (roadRes.distance < outerShoulder) {
      // Sample centerline height softly to flatten cross-slope along mountain roads
      let closestSampleX = x;
      let closestSampleZ = z;
      let bestD = Infinity;
      for (const compiled of COMPILED_ROADS) {
        const q = distanceToPolyline(x, z, compiled.samples, 2);
        if (q.distance < bestD) {
          bestD = q.distance;
          closestSampleX = q.closestX;
          closestSampleZ = q.closestZ;
        }
      }
      const centerH = heightWithRiversAndPads(closestSampleX, closestSampleZ);
      const blend = 1 - smoothstep(roadRes.halfWidth * 0.7, outerShoulder, roadRes.distance);
      h = lerp(h, centerH, blend * 0.65);
    }
  }

  return h;
}

export function terrainNormalAt(x: number, z: number, step = 1.8): [number, number, number] {
  const hL = groundHeightAt(x - step, z);
  const hR = groundHeightAt(x + step, z);
  const hD = groundHeightAt(x, z - step);
  const hU = groundHeightAt(x, z + step);
  const nx = hL - hR;
  const ny = 2 * step;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function terrainSlopeAt(x: number, z: number): number {
  const [, ny] = terrainNormalAt(x, z, 2.2);
  return 1 - clamp(ny, 0, 1); // 0 = flat, >0.25 = steep cliff
}

/**
 * Returns true when a point should remain clear of dense forest trees
 * (inside rivers, roads, building pads, town square, mining yard, sawmill yard).
 */
export function isClearedForForest(x: number, z: number): boolean {
  const river = queryNearestRiver(x, z);
  if (river.signedToEdge < (river.isMain ? 7.5 : 4.5)) return true;

  for (const wf of WATERFALLS) {
    if (Math.hypot(x - wf.poolX, z - wf.poolZ) < wf.poolRadius + 9) return true;
    if (Math.hypot(x - wf.topX, z - wf.topZ) < wf.width + 8) return true;
  }

  const road = queryNearestRoad(x, z);
  if (road.distance < road.halfWidth + (road.roadClass === 'trail' ? 2.4 : 4.8)) return true;

  // Town center square & expanded residential streets clearing
  if (Math.hypot(x + 68, z - 126) < 76) return true;
  if (distToOrientedBox(x, z, -66, 128, 118, 86, 0) < 12) return true;

  // Mining district industrial bench clearing
  if (Math.hypot(x - 338, z + 236) < 72) return true;

  // Blackpine sawmill & log yard clearing
  if (Math.hypot(x - -372, z - 352) < 68) return true;

  // Frostfall meadow open grassland clearing
  if (radialGaussian(x, z, 155, 326, 92, 74) > 0.52) return true;

  // High pass overlook clearing
  if (Math.hypot(x - 52, z + 452) < 18) return true;

  for (const pad of BUILDING_FOOTPRINTS) {
    if (distToOrientedBox(x, z, pad.x, pad.z, pad.width * 0.5 + 4, pad.depth * 0.5 + 4, pad.rotation) < 3.5) {
      return true;
    }
  }

  return false;
}

/**
 * Computes physically grounded natural terrain biome tint at (x, y, z)
 * blending meadow grass, pine needle soil, granite cliffs, iron-oxide mining
 * rock, river cobble/mud, road gravel, and alpine snow patches.
 */
export function computeTerrainColor(x: number, y: number, z: number, slope: number): [number, number, number] {
  const macro = fbm2D(x * 0.0085 + 4.2, z * 0.0085 - 2.9, 3) * 0.5 + 0.5;
  const micro = fbm2D(x * 0.042 - 11.7, z * 0.042 + 8.3, 2) * 0.5 + 0.5;

  // Cool Western mountain palette (subtle, weathered, natural — never neon green!)
  let r = lerp(0.24, 0.34, macro);
  let g = lerp(0.30, 0.38, macro);
  let b = lerp(0.18, 0.22, macro);

  // Pinewood Forest darker mossy needle soil
  const forestWeight =
    smoothstep(34, 58, y) *
    (0.35 + 0.65 * smoothstep(20, -140, x)) *
    (1 - smoothstep(0.18, 0.32, slope));
  r = lerp(r, 0.19 + micro * 0.04, forestWeight * 0.68);
  g = lerp(g, 0.24 + micro * 0.04, forestWeight * 0.68);
  b = lerp(b, 0.14 + micro * 0.02, forestWeight * 0.68);

  // Frostfall Valley muted alpine sedge meadow
  const meadowWeight = radialGaussian(x, z, 155, 326, 150, 120) * (1 - smoothstep(0.12, 0.26, slope));
  r = lerp(r, 0.33 + micro * 0.06, meadowWeight * 0.72);
  g = lerp(g, 0.38 + micro * 0.06, meadowWeight * 0.72);
  b = lerp(b, 0.20 + micro * 0.04, meadowWeight * 0.72);

  // Iron Mining District iron-oxide rusty shale & disturbed gravel
  const mineWeight = radialGaussian(x, z, 342, -242, 118, 92);
  r = lerp(r, 0.42 + micro * 0.08, mineWeight * 0.78);
  g = lerp(g, 0.29 + micro * 0.05, mineWeight * 0.78);
  b = lerp(b, 0.22 + micro * 0.04, mineWeight * 0.78);

  // Blackpine Logging Camp churned brown soil & wood-chip ground
  const campWeight = radialGaussian(x, z, -372, 350, 82, 68);
  r = lerp(r, 0.34 + micro * 0.06, campWeight * 0.68);
  g = lerp(g, 0.27 + micro * 0.05, campWeight * 0.68);
  b = lerp(b, 0.19 + micro * 0.03, campWeight * 0.68);

  // Town compacted dry frontier dirt/gravel yard
  const townWeight = radialGaussian(x, z, -60, 125, 86, 68);
  r = lerp(r, 0.40 + micro * 0.06, townWeight * 0.66);
  g = lerp(g, 0.34 + micro * 0.05, townWeight * 0.66);
  b = lerp(b, 0.25 + micro * 0.04, townWeight * 0.66);

  // Exposed multi-rock stratified mountain cliffs (granite, dark slate, iron-stained shale & mossy ledges!)
  const strataWarp = fbm2D(x * 0.018 + 1.9, z * 0.018 - 4.3, 3) * 5.2;
  const strata = Math.sin(y * 0.34 + strataWarp) * 0.5 + 0.5;
  const strataFine = Math.sin(y * 1.05 + strataWarp * 1.8) * 0.5 + 0.5;
  const rockBiome = fbm2D(x * 0.0048 - 7.1, z * 0.0048 + 3.8, 3) * 0.5 + 0.5;
  const crevice = clamp(Math.pow(1 - Math.abs(fbm2D(x * 0.025, z * 0.025, 2)), 3.2), 0, 1);

  const rockMask = clamp(smoothstep(0.12, 0.30, slope) + smoothstep(126, 170, y) * 0.6, 0, 1);
  // Cool blue-grey alpine granite base
  let rockR = lerp(0.28, 0.45, strata * 0.7 + strataFine * 0.3);
  let rockG = lerp(0.29, 0.44, strata * 0.7 + strataFine * 0.3);
  let rockB = lerp(0.31, 0.45, strata * 0.7 + strataFine * 0.3);
  // Dark weathered slate bands
  const slateMix = smoothstep(0.52, 0.78, rockBiome);
  rockR = lerp(rockR, 0.21 + strataFine * 0.06, slateMix * 0.65);
  rockG = lerp(rockG, 0.22 + strataFine * 0.06, slateMix * 0.65);
  rockB = lerp(rockB, 0.24 + strataFine * 0.07, slateMix * 0.65);
  // Warm iron-oxide mineral veins on eastern massif & Mining District cliffs
  const ironVein = smoothstep(120, 380, x) * smoothstep(0.35, 0.7, fbm2D(x * 0.009, z * 0.009, 2) * 0.5 + 0.5);
  rockR = lerp(rockR, 0.44 + strata * 0.08, ironVein * 0.48);
  rockG = lerp(rockG, 0.30 + strata * 0.05, ironVein * 0.48);
  rockB = lerp(rockB, 0.24 + strata * 0.04, ironVein * 0.48);
  // Crevice ambient darkening + subtle lichen on flatter rock ledges
  const lichen = (1 - smoothstep(0.16, 0.27, slope)) * smoothstep(85, 130, y) * (1 - smoothstep(130, 158, y));
  rockR = lerp(rockR, 0.31, lichen * 0.35);
  rockG = lerp(rockG, 0.34, lichen * 0.35);
  rockB = lerp(rockB, 0.24, lichen * 0.35);
  const aoFactor = 1 - crevice * 0.26;
  rockR = (rockR + (micro - 0.5) * 0.07) * aoFactor;
  rockG = (rockG + (micro - 0.5) * 0.06) * aoFactor;
  rockB = (rockB + (micro - 0.5) * 0.06) * aoFactor;

  r = lerp(r, rockR, rockMask);
  g = lerp(g, rockG, rockMask);
  b = lerp(b, rockB, rockMask);

  // High-elevation iron-grey talus & sub-alpine snow caps (clinging naturally to flatter upper bowls & north shelves)
  const snowAlt = smoothstep(158, 194, y + (macro - 0.5) * 26);
  const snowSlope = 1 - smoothstep(0.22, 0.39, slope);
  const snowMask = clamp(snowAlt * snowSlope, 0, 1);
  r = lerp(r, 0.84, snowMask);
  g = lerp(g, 0.87, snowMask);
  b = lerp(b, 0.91, snowMask);

  // Wet rocky riverbanks, cobbles & submerged gravel bed
  const river = queryNearestRiver(x, z);
  if (river.signedToEdge < 12) {
    const shoreMask = 1 - smoothstep(0, 12, river.signedToEdge);
    const wet = 1 - smoothstep(-0.5, 3.0, river.signedToEdge);
    r = lerp(r, lerp(0.34, 0.19, wet) + micro * 0.05, shoreMask * 0.88);
    g = lerp(g, lerp(0.33, 0.21, wet) + micro * 0.05, shoreMask * 0.88);
    b = lerp(b, lerp(0.30, 0.22, wet) + micro * 0.04, shoreMask * 0.88);
  }

  return [clamp(r, 0.06, 0.92), clamp(g, 0.06, 0.92), clamp(b, 0.06, 0.95)];
}
