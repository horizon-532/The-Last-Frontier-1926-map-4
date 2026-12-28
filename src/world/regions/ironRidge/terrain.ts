import * as THREE from 'three';
import { CHUNK_SIZE, CHUNKS_PER_SIDE, CORE_HALF_SIZE, OUTER_HALF_SIZE } from './geography';
import { computeTerrainColor, groundHeightAt, terrainNormalAt } from './heightfield';
import { FrontierMaterials } from './textures';

export interface TerrainBuildResult {
  readonly group: THREE.Group;
  readonly coreChunks: number;
  readonly trianglesEstimate: number;
  readonly update: (elapsed: number, cloudShadowStrength: number) => void;
  readonly dispose: () => void;
}

/**
 * Generates a single seamless terrain chunk aligned exactly with global (x, z)
 * coordinates so adjacent chunks share identical vertex positions and normals.
 */
function createTerrainPatch(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  segments: number,
  uvTileMeters: number
): THREE.BufferGeometry {
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cols = segments + 1;
  const rows = segments + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices = new Uint32Array(segments * segments * 6);

  let vi = 0;
  for (let rz = 0; rz < rows; rz++) {
    const vz = minZ + (rz / segments) * depth;
    for (let cx = 0; cx < cols; cx++) {
      const vx = minX + (cx / segments) * width;
      const vy = groundHeightAt(vx, vz);
      const [nx, ny, nz] = terrainNormalAt(vx, vz, 2.0);
      const slope = 1 - Math.max(0, Math.min(1, ny));
      const [cr, cg, cb] = computeTerrainColor(vx, vy, vz, slope);

      positions[vi * 3] = vx;
      positions[vi * 3 + 1] = vy;
      positions[vi * 3 + 2] = vz;

      normals[vi * 3] = nx;
      normals[vi * 3 + 1] = ny;
      normals[vi * 3 + 2] = nz;

      uvs[vi * 2] = vx / uvTileMeters;
      uvs[vi * 2 + 1] = vz / uvTileMeters;

      colors[vi * 3] = cr;
      colors[vi * 3 + 1] = cg;
      colors[vi * 3 + 2] = cb;

      vi++;
    }
  }

  let ii = 0;
  for (let rz = 0; rz < segments; rz++) {
    for (let cx = 0; cx < segments; cx++) {
      const a = rz * cols + cx;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ii++] = a;
      indices[ii++] = c;
      indices[ii++] = b;
      indices[ii++] = b;
      indices[ii++] = c;
      indices[ii++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export function buildIronRidgeTerrain(materials: FrontierMaterials): TerrainBuildResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_Terrain';
  const geometries: THREE.BufferGeometry[] = [];

  const uniforms = {
    uTime: { value: 0 },
    uCloudShadowStrength: { value: 0.24 },
  };

  // Upgraded PBR terrain material:
  // - Higher-resolution vertex coloring (multi-rock geological strata)
  // - Procedural cliff rock strata projection on steep vertical slopes (zero stretched textures!)
  // - Soft drifting atmospheric cloud shadows across peaks & valleys!
  const detailClone = materials.terrainDetailMap.clone();
  detailClone.repeat.set(1, 1);
  detailClone.needsUpdate = true;
  const bumpClone = materials.terrainBumpMap.clone();
  bumpClone.repeat.set(1, 1);
  bumpClone.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailClone,
    bumpMap: bumpClone,
    bumpScale: 0.56,
    roughness: 0.94,
    metalness: 0.02,
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCloudShadowStrength = uniforms.uCloudShadowStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPos;
         varying vec3 vWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 wpCustom = modelMatrix * vec4(transformed, 1.0);
         vWorldPos = wpCustom.xyz;
         vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uCloudShadowStrength;
         varying vec3 vWorldPos;
         varying vec3 vWorldNormal;
         float irHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float irNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(mix(irHash(i), irHash(i + vec2(1.0, 0.0)), u.x),
                      mix(irHash(i + vec2(0.0, 1.0)), irHash(i + vec2(1.0, 1.0)), u.x), u.y);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Procedural triplanar-style rock strata & micro-fissure shading on steep mountain cliffs
         float slopeAmt = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
         float cliffBand = smoothstep(0.14, 0.34, slopeAmt);
         float strataWave = sin(vWorldPos.y * 0.62 + irNoise(vWorldPos.xz * 0.025) * 4.5);
         float fineCrack = irNoise(vec2(vWorldPos.x * 0.09 + vWorldPos.z * 0.09, vWorldPos.y * 0.22));
         float strataShade = mix(0.84, 1.12, strataWave * 0.5 + 0.5) * mix(0.86, 1.06, fineCrack);
         diffuseColor.rgb *= mix(1.0, strataShade, cliffBand * 0.85);

         // Subtle macro ground patchiness so large meadows & forests never look uniform
         float patchN = irNoise(vWorldPos.xz * 0.014) * 0.6 + irNoise(vWorldPos.xz * 0.045) * 0.4;
         diffuseColor.rgb *= mix(0.88, 1.1, patchN);

         // Soft drifting mountain cloud shadows
         vec2 cloudUv = vWorldPos.xz * 0.00145 + vec2(uTime * 0.012, uTime * 0.005);
         float c1 = irNoise(cloudUv);
         float c2 = irNoise(cloudUv * 2.1 + vec2(4.7, -2.3));
         float cloudMask = smoothstep(0.46, 0.78, c1 * 0.65 + c2 * 0.35);
         diffuseColor.rgb *= (1.0 - cloudMask * uCloudShadowStrength);`
      );
  };

  let coreChunks = 0;
  let trianglesEstimate = 0;
  const coreSegments = 64; // Upgraded from 48 -> 64 quads per 400m chunk (256x256 global mesh resolution!)

  for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) {
    for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
      const minX = -CORE_HALF_SIZE + cx * CHUNK_SIZE;
      const maxX = minX + CHUNK_SIZE;
      const minZ = -CORE_HALF_SIZE + cz * CHUNK_SIZE;
      const maxZ = minZ + CHUNK_SIZE;

      const geo = createTerrainPatch(minX, maxX, minZ, maxZ, coreSegments, 36);
      geometries.push(geo);

      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.name = `TerrainChunk_${cx}_${cz}`;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      group.add(mesh);

      coreChunks++;
      trianglesEstimate += coreSegments * coreSegments * 2;
    }
  }

  // Continuous outer panoramic mountain ring (seamless skirt strips extending to ±1240m)
  const outerSegmentsLong = 72;
  const outerSegmentsShort = 22;
  const buildOuterStrip = (minX: number, maxX: number, minZ: number, maxZ: number, segX: number, segZ: number, name: string) => {
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const cols = segX + 1;
    const rows = segZ + 1;
    const vCount = cols * rows;
    const pos = new Float32Array(vCount * 3);
    const nrm = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const col = new Float32Array(vCount * 3);
    const idx = new Uint32Array(segX * segZ * 6);

    let vi = 0;
    for (let r = 0; r < rows; r++) {
      const vz = minZ + (r / segZ) * depth;
      for (let c = 0; c < cols; c++) {
        const vx = minX + (c / segX) * width;
        const vy = groundHeightAt(vx, vz);
        const [nx, ny, nz] = terrainNormalAt(vx, vz, 6.0);
        const slope = 1 - Math.max(0, Math.min(1, ny));
        const [cr, cg, cb] = computeTerrainColor(vx, vy, vz, slope);

        pos[vi * 3] = vx;
        pos[vi * 3 + 1] = vy;
        pos[vi * 3 + 2] = vz;
        nrm[vi * 3] = nx;
        nrm[vi * 3 + 1] = ny;
        nrm[vi * 3 + 2] = nz;
        uv[vi * 2] = vx / 64;
        uv[vi * 2 + 1] = vz / 64;
        col[vi * 3] = cr;
        col[vi * 3 + 1] = cg;
        col[vi * 3 + 2] = cb;
        vi++;
      }
    }

    let ii = 0;
    for (let r = 0; r < segZ; r++) {
      for (let c = 0; c < segX; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const cIdx = a + cols;
        const d = cIdx + 1;
        idx[ii++] = a;
        idx[ii++] = cIdx;
        idx[ii++] = b;
        idx[ii++] = b;
        idx[ii++] = cIdx;
        idx[ii++] = d;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geometries.push(geo);
    trianglesEstimate += segX * segZ * 2;

    const m = new THREE.Mesh(geo, terrainMat);
    m.name = name;
    m.receiveShadow = true;
    group.add(m);
  };

  buildOuterStrip(-OUTER_HALF_SIZE, OUTER_HALF_SIZE, -OUTER_HALF_SIZE, -CORE_HALF_SIZE, outerSegmentsLong, outerSegmentsShort, 'OuterSkirt_North');
  buildOuterStrip(-OUTER_HALF_SIZE, OUTER_HALF_SIZE, CORE_HALF_SIZE, OUTER_HALF_SIZE, outerSegmentsLong, outerSegmentsShort, 'OuterSkirt_South');
  buildOuterStrip(-OUTER_HALF_SIZE, -CORE_HALF_SIZE, -CORE_HALF_SIZE, CORE_HALF_SIZE, outerSegmentsShort, outerSegmentsLong, 'OuterSkirt_West');
  buildOuterStrip(CORE_HALF_SIZE, OUTER_HALF_SIZE, -CORE_HALF_SIZE, CORE_HALF_SIZE, outerSegmentsShort, outerSegmentsLong, 'OuterSkirt_East');

  return {
    group,
    coreChunks,
    trianglesEstimate,
    update: (elapsed: number, cloudShadowStrength: number) => {
      uniforms.uTime.value = elapsed;
      uniforms.uCloudShadowStrength.value = cloudShadowStrength;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      detailClone.dispose();
      bumpClone.dispose();
      terrainMat.dispose();
    },
  };
}
