import * as THREE from 'three';
import { BRIDGE_DEFINITIONS, COMPILED_ROADS } from './geography';
import { groundHeightAt, queryNearestRiver } from './heightfield';
import { FrontierMaterials } from './textures';
import { BridgeDefinition, RoadClass } from './types';

export interface RoadsAndBridgesResult {
  readonly group: THREE.Group;
  readonly roadSegments: number;
  readonly bridgesCount: number;
  readonly dispose: () => void;
}

function getRoadMaterial(roadClass: RoadClass, materials: FrontierMaterials): THREE.MeshStandardMaterial {
  switch (roadClass) {
    case 'mining':
      return materials.miningRoad;
    case 'logging':
      return materials.loggingRoad;
    case 'trail':
      return materials.forestTrail;
    default:
      return materials.dirtRoad;
  }
}

function isInsideAnyBridge(x: number, z: number): boolean {
  for (const br of BRIDGE_DEFINITIONS) {
    const mx = (br.start[0] + br.end[0]) * 0.5;
    const mz = (br.start[1] + br.end[1]) * 0.5;
    const halfLen = Math.hypot(br.end[0] - br.start[0], br.end[1] - br.start[1]) * 0.44;
    if (Math.hypot(x - mx, z - mz) < halfLen) return true;
  }
  return false;
}

function buildBridge(def: BridgeDefinition, materials: FrontierMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = `Bridge_${def.id}`;

  const dx = def.end[0] - def.start[0];
  const dz = def.end[1] - def.start[1];
  const span = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const mx = (def.start[0] + def.end[0]) * 0.5;
  const mz = (def.start[1] + def.end[1]) * 0.5;

  const hStart = groundHeightAt(def.start[0], def.start[1]);
  const hEnd = groundHeightAt(def.end[0], def.end[1]);
  const midRiver = queryNearestRiver(mx, mz);
  const waterY = midRiver.signedToEdge < 28 ? midRiver.waterSurfaceY : Math.min(hStart, hEnd) - 2;
  const deckY = def.deckYOverride ?? Math.max(Math.max(hStart, hEnd) + 0.55, waterY + def.clearance);

  g.position.set(mx, 0, mz);
  g.rotation.y = angle;

  // Stone abutments deeply seated into both river/gorge banks
  const abutGeo = new THREE.BoxGeometry(def.width + 2.4, 16, 4.8);
  for (const sign of [-1, 1]) {
    const abut = new THREE.Mesh(abutGeo, materials.fieldStone);
    abut.position.set(0, deckY - 8.2, sign * (span * 0.5 - 1.2));
    abut.castShadow = true;
    abut.receiveShadow = true;
    g.add(abut);
  }

  // Timber deck planks
  const deckGeo = new THREE.BoxGeometry(def.width, 0.55, span + 2.4);
  const deck = new THREE.Mesh(deckGeo, materials.timberDeck);
  deck.position.set(0, deckY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Heavy longitudinal stringer beams under deck
  const beamGeo = new THREE.BoxGeometry(0.45, 0.72, span + 1.6);
  for (const bx of [-def.width * 0.42, 0, def.width * 0.42]) {
    const beam = new THREE.Mesh(beamGeo, materials.woodDark);
    beam.position.set(bx, deckY - 0.58, 0);
    beam.castShadow = true;
    g.add(beam);
  }

  if (def.style === 'timber-truss') {
    // Classic 1926 Western Pratt through-truss bridge
    const trussH = 6.2;
    const bays = Math.max(4, Math.round(span / 8));
    const bayLen = span / bays;
    for (const side of [-1, 1]) {
      const sx = side * (def.width * 0.5 + 0.25);

      // Top chord
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, span - 4), materials.woodDark);
      topChord.position.set(sx, deckY + trussH, 0);
      topChord.castShadow = true;
      g.add(topChord);

      // End batter posts
      for (const ez of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, trussH + 1.2, 0.55), materials.woodDark);
        post.position.set(sx, deckY + trussH * 0.5, ez * (span * 0.5 - 1.2));
        post.rotation.x = ez * 0.34;
        post.castShadow = true;
        g.add(post);
      }

      // Verticals & diagonal web struts
      for (let i = 1; i < bays; i++) {
        const zPos = -span * 0.5 + i * bayLen;
        const vert = new THREE.Mesh(new THREE.BoxGeometry(0.42, trussH, 0.42), materials.woodDark);
        vert.position.set(sx, deckY + trussH * 0.5, zPos);
        vert.castShadow = true;
        g.add(vert);

        // Diagonal brace
        const diagLen = Math.hypot(bayLen, trussH);
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.28, diagLen, 0.28), materials.woodAged);
        diag.position.set(sx, deckY + trussH * 0.5, zPos - bayLen * 0.5);
        diag.rotation.x = (i % 2 === 0 ? 1 : -1) * Math.atan2(bayLen, trussH);
        g.add(diag);
      }

      // Iron gusset plates & guardrail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, span + 1.8), materials.woodAged);
      rail.position.set(sx, deckY + 1.15, 0);
      g.add(rail);
    }

    // Overhead portal cross-braces
    for (let i = 1; i < bays; i += 2) {
      const zPos = -span * 0.5 + i * bayLen;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(def.width + 0.6, 0.42, 0.42), materials.woodDark);
      brace.position.set(0, deckY + trussH, zPos);
      g.add(brace);
    }

    // Central stone river pier
    const pier = new THREE.Mesh(new THREE.BoxGeometry(def.width + 1.8, 16, 3.2), materials.fieldStone);
    pier.position.set(0, deckY - 8.4, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);
  } else if (def.style === 'stone-arch') {
    // Historic 1926 masonry single-arch gorge bridge
    const archRadius = span * 0.44;
    const archGeo = new THREE.TorusGeometry(archRadius, 1.35, 8, 22, Math.PI);
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(archGeo, materials.fieldStone);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(side * (def.width * 0.45), deckY - archRadius * 0.68 - 1.2, 0);
      arch.castShadow = true;
      arch.receiveShadow = true;
      g.add(arch);

      // Solid masonry parapet wall along deck
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.25, span + 3.2), materials.fieldStone);
      parapet.position.set(side * (def.width * 0.5 + 0.12), deckY + 0.82, 0);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      g.add(parapet);

      // Coping stones
      const coping = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, span + 3.4), materials.graniteRock);
      coping.position.set(side * (def.width * 0.5 + 0.12), deckY + 1.5, 0);
      g.add(coping);
    }
    // Vault underside barrel
    const spandrel = new THREE.Mesh(new THREE.BoxGeometry(def.width + 0.2, 1.8, span), materials.fieldStone);
    spandrel.position.set(0, deckY - 1.0, 0);
    g.add(spandrel);
  } else if (def.style === 'timber-wagon') {
    // Reinforced multi-bent timber trestle wagon bridge
    const piers = span > 45 ? [-span * 0.22, span * 0.22] : [0];
    for (const pz of piers) {
      for (const px of [-def.width * 0.38, 0, def.width * 0.38]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 16, 8), materials.woodDark);
        piling.position.set(px, deckY - 8.2, pz);
        piling.castShadow = true;
        g.add(piling);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(def.width + 0.8, 0.5, 0.65), materials.woodDark);
      cap.position.set(0, deckY - 0.85, pz);
      g.add(cap);
    }
    // Side railings & posts
    const postCount = Math.max(5, Math.floor(span / 4.5));
    for (const side of [-1, 1]) {
      const sx = side * (def.width * 0.5 - 0.18);
      for (let i = 0; i <= postCount; i++) {
        const pz = -span * 0.5 + (i / postCount) * span;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.3, 0.22), materials.woodDark);
        post.position.set(sx, deckY + 0.72, pz);
        g.add(post);
      }
      for (const ry of [0.65, 1.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, span + 1.2), materials.woodAged);
        rail.position.set(sx, deckY + ry, 0);
        g.add(rail);
      }
    }
  } else {
    // Rustic arched wooden footbridge
    const postCount = 6;
    for (const side of [-1, 1]) {
      const sx = side * (def.width * 0.48);
      for (let i = 0; i <= postCount; i++) {
        const pz = -span * 0.5 + (i / postCount) * span;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.25, 6), materials.woodDark);
        post.position.set(sx, deckY + 0.68, pz);
        g.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, span + 0.8), materials.woodAged);
      rail.position.set(sx, deckY + 1.22, 0);
      g.add(rail);
    }
  }

  return g;
}

export function buildRoadsAndBridges(materials: FrontierMaterials): RoadsAndBridgesResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_RoadsAndBridges';
  const geometries: THREE.BufferGeometry[] = [];
  let roadSegments = 0;

  for (const compiled of COMPILED_ROADS) {
    const samples = compiled.samples;
    const hw = compiled.def.width * 0.5;
    const mat = getRoadMaterial(compiled.def.roadClass, materials);

    // Build terrain-hugging road ribbon splitting cleanly around bridge decks
    let runStart = 0;
    const flushRun = (startIdx: number, endIdx: number) => {
      const len = endIdx - startIdx + 1;
      if (len < 2) return;

      const pos = new Float32Array(len * 2 * 3);
      const uv = new Float32Array(len * 2 * 2);
      const idx = new Uint32Array((len - 1) * 6);
      let accDist = 0;

      for (let k = 0; k < len; k++) {
        const s = samples[startIdx + k];
        if (k > 0) {
          const prev = samples[startIdx + k - 1];
          accDist += Math.hypot(s.x - prev.x, s.z - prev.z);
        }
        const rx = -s.tz;
        const rz = s.tx;
        const lx = s.x - rx * hw;
        const lz = s.z - rz * hw;
        const rpx = s.x + rx * hw;
        const rpz = s.z + rz * hw;
        const ly = groundHeightAt(lx, lz) + 0.14;
        const ry = groundHeightAt(rpx, rpz) + 0.14;
        const cy = groundHeightAt(s.x, s.z) + 0.16;

        const vi = k * 2;
        pos[vi * 3] = lx;
        pos[vi * 3 + 1] = Math.max(ly, cy - 0.15);
        pos[vi * 3 + 2] = lz;

        pos[(vi + 1) * 3] = rpx;
        pos[(vi + 1) * 3 + 1] = Math.max(ry, cy - 0.15);
        pos[(vi + 1) * 3 + 2] = rpz;

        uv[vi * 2] = 0;
        uv[vi * 2 + 1] = accDist * 0.12;
        uv[(vi + 1) * 2] = 1;
        uv[(vi + 1) * 2 + 1] = accDist * 0.12;

        if (k < len - 1) {
          const ii = k * 6;
          idx[ii] = vi;
          idx[ii + 1] = vi + 1;
          idx[ii + 2] = vi + 2;
          idx[ii + 3] = vi + 1;
          idx[ii + 4] = vi + 3;
          idx[ii + 5] = vi + 2;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      geometries.push(geo);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `Road_${compiled.def.id}_${startIdx}`;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1;
      group.add(mesh);
      roadSegments += len - 1;
    };

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (isInsideAnyBridge(s.x, s.z)) {
        if (i - 1 > runStart) {
          flushRun(runStart, i - 1);
        }
        runStart = i + 1;
      }
    }
    if (samples.length - 1 > runStart) {
      flushRun(runStart, samples.length - 1);
    }
  }

  for (const br of BRIDGE_DEFINITIONS) {
    group.add(buildBridge(br, materials));
  }

  return {
    group,
    roadSegments,
    bridgesCount: BRIDGE_DEFINITIONS.length,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
    },
  };
}
