import * as THREE from 'three';
import { WATERFALLS } from './geography';
import { groundHeightAt, queryNearestRoad, terrainSlopeAt } from './heightfield';
import { fbm2D, mulberry32 } from './math';
import { FrontierMaterials } from './textures';

export interface MountainFormationsResult {
  readonly group: THREE.Group;
  readonly formationsCount: number;
  readonly dispose: () => void;
}

/**
 * Generates an angular fractured cliff buttress geometry with natural stepped
 * horizontal rock strata ledges and vertical cleavage cracks.
 */
function createCliffButtressGeometry(seed: number, verticalStretch: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const geo = new THREE.CylinderGeometry(0.42, 1.15, 2.6 * verticalStretch, 9, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const ang = Math.atan2(z, x);
    const hNorm = (y + 1.3 * verticalStretch) / (2.6 * verticalStretch);
    // Horizontal rock strata shelving
    const ledge = Math.sin(hNorm * Math.PI * 5.2 + seed) * 0.14;
    // Vertical cliff cleavage planes
    const cleavage = Math.cos(ang * 3.0 + seed * 1.7) * 0.16 + Math.sin(ang * 5.0 - hNorm * 2.1) * 0.08;
    const noise = fbm2D(x * 1.4 + seed, z * 1.4 + y * 0.6, 2) * 0.24;
    const radial = 0.85 + ledge + cleavage + noise + (rand() - 0.5) * 0.04;
    // Slight angular craggy top ridge
    const topBias = hNorm > 0.78 ? 1 - (hNorm - 0.78) * 1.2 : 1.0;
    pos.setXYZ(i, x * radial * topBias * 1.18, y, z * radial * topBias * 0.88);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createRockSpireGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const warp = fbm2D(x * 1.8 + seed, y * 1.3 - seed, 3);
    const facet = 0.78 + Math.abs(warp) * 0.42;
    const strata = Math.sin(y * 5.5 + warp * 2.2) * 0.08;
    pos.setXYZ(
      i,
      x * (facet + strata) * 1.25,
      y * (y > 0 ? 1.65 : 0.75) * facet,
      z * (facet + strata) * 0.95
    );
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds sculpted geological cliff buttresses, craggy granite spires, dark slate
 * ledges, and iron-oxide mining escarpments seated firmly into mountain slopes
 * (zero floating geometry, instanced by rock type for low draw calls).
 */
export function buildMountainFormations(materials: FrontierMaterials): MountainFormationsResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_MountainFormations';

  const buttressGeo = createCliffButtressGeometry(19, 1.35);
  const spireGeo = createRockSpireGeometry(47);
  const ledgeGeo = createCliffButtressGeometry(83, 0.72);

  const rand = mulberry32(2026);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  interface RockPlacement {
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
  }

  const graniteList: RockPlacement[] = [];
  const slateList: RockPlacement[] = [];
  const shaleList: RockPlacement[] = [];

  // 1. Dramatic rock cliff bands framing Frostfall Cascade & Iron Creek Falls
  for (const wf of WATERFALLS) {
    const isFrost = wf.id === 'frostfall-cascade';
    const count = isFrost ? 24 : 16;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (isFrost ? 14 : 9) + rand() * (isFrost ? 32 : 18);
      const px = wf.topX + side * spread * (isFrost ? 0.35 : 0.9) + (rand() - 0.5) * 14;
      const pz = wf.topZ + (isFrost ? side * spread : (rand() - 0.5) * 16);
      const py = groundHeightAt(px, pz);
      const sc = (isFrost ? 7.5 : 5.5) + rand() * (isFrost ? 9 : 6.5);
      slateList.push({
        x: px,
        y: py - sc * 0.45,
        z: pz,
        sx: sc * (0.85 + rand() * 0.6),
        sy: sc * (0.9 + rand() * 0.75),
        sz: sc * (0.75 + rand() * 0.45),
        rx: (rand() - 0.5) * 0.22,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.22,
        tint: rand() > 0.45 ? '#596068' : '#4a4f56',
      });
    }
  }

  // 2. Sculpted alpine cliff buttresses & rocky crags across High Pass, East Wall & West Flanks
  for (let i = 0; i < 2100; i++) {
    const x = -780 + rand() * 1560;
    const z = -780 + rand() * 1560;
    const y = groundHeightAt(x, z);
    const slope = terrainSlopeAt(x, z);

    // Focus heavily on steep mountain slopes, upper alpine peaks & mining backdrop cliffs
    const isHighMountain = y > 118 && slope > 0.14;
    const isSteepCliff = slope > 0.25 && y > 58;
    const isMineBackdrop = z < -258 && z > -390 && x > 240 && x < 480;
    if (!isHighMountain && !isSteepCliff && !isMineBackdrop) continue;

    // Keep roads, trails & overlook clear
    const road = queryNearestRoad(x, z);
    if (road.distance < road.halfWidth + 8) continue;
    if (Math.hypot(x - 52, z + 452) < 28) continue;

    const isGiantPeak = y > 165;
    const baseS = isGiantPeak ? 10 + rand() * 16 : isMineBackdrop ? 7 + rand() * 10 : 6 + rand() * 12;
    const item: RockPlacement = {
      x,
      y: y - baseS * 0.58, // seated deeply into hillside so zero floating!
      z,
      sx: baseS * (0.9 + rand() * 0.7),
      sy: baseS * (0.95 + rand() * 0.9),
      sz: baseS * (0.7 + rand() * 0.65),
      rx: (rand() - 0.5) * 0.28,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.28,
      tint: '#ffffff',
    };

    if (x > 210 && z < -60) {
      // Iron-rich reddish shale & rusty cliff outcrops around Mining District
      item.tint = rand() > 0.45 ? '#9c7d6c' : '#856c5d';
      shaleList.push(item);
    } else if (slope > 0.3 || rand() > 0.52) {
      // Dark weathered slate bands on sheer vertical cliff faces
      item.tint = rand() > 0.5 ? '#6d757e' : '#5e646c';
      slateList.push(item);
    } else {
      // Pale cool alpine granite spires & buttresses
      item.tint = rand() > 0.5 ? '#96989b' : '#82827f';
      graniteList.push(item);
    }

    if (graniteList.length + slateList.length + shaleList.length >= 270) break;
  }

  const addBatch = (
    list: RockPlacement[],
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string
  ) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.name = name;
    inst.castShadow = true;
    inst.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.set(r.tint);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  };

  addBatch(graniteList, spireGeo, materials.graniteRock, 'GraniteButtresses');
  addBatch(slateList, buttressGeo, materials.slateCliff, 'SlateCliffs');
  addBatch(shaleList, ledgeGeo, materials.ironShale, 'IronShaleOutcrops');

  return {
    group,
    formationsCount: graniteList.length + slateList.length + shaleList.length,
    dispose: () => {
      buttressGeo.dispose();
      spireGeo.dispose();
      ledgeGeo.dispose();
    },
  };
}
