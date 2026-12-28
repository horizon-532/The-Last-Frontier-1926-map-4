import * as THREE from 'three';
import { COMPILED_RIVERS, WATERFALLS } from './geography';
import { riverWaterElevationAt } from './heightfield';
import { mulberry32 } from './math';

export interface WaterSystemResult {
  readonly group: THREE.Group;
  readonly applySkyTint: (skyHex: string, sunHex: string) => void;
  readonly update: (elapsed: number) => void;
  readonly dispose: () => void;
}

function buildRiverRibbonGeometry(
  samples: ReadonlyArray<{ x: number; z: number; t: number; tx: number; tz: number }>,
  riverId: string,
  widthAt: (t: number) => number,
  extraWidth = 3.2
): THREE.BufferGeometry {
  const count = samples.length;
  const positions = new Float32Array(count * 2 * 3);
  const normals = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices = new Uint32Array((count - 1) * 6);

  let lengthAcc = 0;
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    if (i > 0) {
      const prev = samples[i - 1];
      lengthAcc += Math.hypot(s.x - prev.x, s.z - prev.z);
    }

    const halfW = widthAt(s.t) * 0.5 + extraWidth;
    const rx = -s.tz;
    const rz = s.tx;
    const wy = riverWaterElevationAt(riverId, s.t);

    const lx = s.x - rx * halfW;
    const lz = s.z - rz * halfW;
    const rxp = s.x + rx * halfW;
    const rzp = s.z + rz * halfW;

    const vi = i * 2;
    positions[vi * 3] = lx;
    positions[vi * 3 + 1] = wy;
    positions[vi * 3 + 2] = lz;

    positions[(vi + 1) * 3] = rxp;
    positions[(vi + 1) * 3 + 1] = wy;
    positions[(vi + 1) * 3 + 2] = rzp;

    normals[vi * 3] = 0;
    normals[vi * 3 + 1] = 1;
    normals[vi * 3 + 2] = 0;

    normals[(vi + 1) * 3] = 0;
    normals[(vi + 1) * 3 + 1] = 1;
    normals[(vi + 1) * 3 + 2] = 0;

    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = lengthAcc * 0.04;

    uvs[(vi + 1) * 2] = 1;
    uvs[(vi + 1) * 2 + 1] = lengthAcc * 0.04;

    if (i < count - 1) {
      const ii = i * 6;
      indices[ii] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi + 1;
      indices[ii + 4] = vi + 3;
      indices[ii + 5] = vi + 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createWaterFlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(909);

  ctx.fillStyle = '#265363';
  ctx.fillRect(0, 0, size, size);

  // Subtle flowing streaks & riffle foam
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 2 + rand() * 9;
    const h = 18 + rand() * 54;
    const foam = rand() > 0.72;
    ctx.fillStyle = foam
      ? `rgba(218,236,244,${0.12 + rand() * 0.16})`
      : `rgba(24,58,72,${0.25 + rand() * 0.25})`;
    ctx.fillRect(x, y, w, h);
    if (y + h > size) {
      ctx.fillRect(x, y - size, w, h);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterfallTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(607);

  ctx.clearRect(0, 0, size, size);
  const bg = ctx.createLinearGradient(0, 0, size, 0);
  bg.addColorStop(0, 'rgba(195,222,235,0.2)');
  bg.addColorStop(0.5, 'rgba(225,240,248,0.82)');
  bg.addColorStop(1, 'rgba(195,222,235,0.2)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 2 + rand() * 8;
    const h = 28 + rand() * 95;
    ctx.fillStyle = `rgba(248,252,255,${0.25 + rand() * 0.45})`;
    ctx.fillRect(x, y, w, h);
    if (y + h > size) ctx.fillRect(x, y - size, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMistSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(232,242,248,0.42)');
  g.addColorStop(0.55, 'rgba(218,232,242,0.16)');
  g.addColorStop(1, 'rgba(218,232,242,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildSilverwaterSystem(): WaterSystemResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_WaterSystem';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const waterFlowTex = createWaterFlowTexture();
  textures.push(waterFlowTex);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#2c5c6c',
    map: waterFlowTex,
    roughness: 0.11,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
  });
  materials.push(waterMat);

  for (const compiled of COMPILED_RIVERS) {
    const geo = buildRiverRibbonGeometry(
      compiled.samples,
      compiled.def.id,
      compiled.def.widthAt,
      compiled.def.isMain ? 4.4 : 2.6
    );
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, waterMat);
    mesh.name = `River_${compiled.def.id}`;
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // Plunge pools & waterfalls
  const wfTex = createWaterfallTexture();
  textures.push(wfTex);
  const wfMat = new THREE.MeshStandardMaterial({
    map: wfTex,
    transparent: true,
    opacity: 0.84,
    roughness: 0.3,
    metalness: 0.05,
    emissive: '#bcd7e6',
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(wfMat);

  const mistTex = createMistSpriteTexture();
  textures.push(mistTex);

  interface MistPuff {
    sprite: THREE.Sprite;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    speed: number;
    scaleBase: number;
  }
  const mistPuffs: MistPuff[] = [];
  const rand = mulberry32(223);

  for (const wf of WATERFALLS) {
    const poolY = wf.id === 'frostfall-cascade' ? 20.6 : 54.8;
    const topY = wf.id === 'frostfall-cascade' ? 55.2 : 91.5;

    // Circular plunge pool water disc
    const poolGeo = new THREE.CircleGeometry(wf.poolRadius, 32);
    poolGeo.rotateX(-Math.PI / 2);
    geometries.push(poolGeo);
    const pool = new THREE.Mesh(poolGeo, waterMat);
    pool.position.set(wf.poolX, poolY, wf.poolZ);
    pool.receiveShadow = true;
    pool.renderOrder = 2;
    group.add(pool);

    // Curved waterfall cascade curtain connecting upper shelf down to pool
    const dx = wf.bottomX - wf.topX;
    const dz = wf.bottomZ - wf.topZ;
    const horizLen = Math.hypot(dx, dz) || 1;
    const rx = -dz / horizLen;
    const rz = dx / horizLen;

    const segs = 16;
    const pos = new Float32Array((segs + 1) * 2 * 3);
    const uv = new Float32Array((segs + 1) * 2 * 2);
    const idx = new Uint16Array(segs * 6);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const arcX = wf.topX + dx * (t * 0.85 + Math.pow(t, 0.7) * 0.15);
      const arcZ = wf.topZ + dz * (t * 0.85 + Math.pow(t, 0.7) * 0.15);
      const arcY = topY + (poolY - topY) * (t * t);
      const hw = wf.width * (0.5 + t * 0.24);

      const vi = i * 2;
      pos[vi * 3] = arcX - rx * hw;
      pos[vi * 3 + 1] = arcY;
      pos[vi * 3 + 2] = arcZ - rz * hw;
      pos[(vi + 1) * 3] = arcX + rx * hw;
      pos[(vi + 1) * 3 + 1] = arcY;
      pos[(vi + 1) * 3 + 2] = arcZ + rz * hw;

      uv[vi * 2] = 0;
      uv[vi * 2 + 1] = t * 1.6;
      uv[(vi + 1) * 2] = 1;
      uv[(vi + 1) * 2 + 1] = t * 1.6;

      if (i < segs) {
        const ii = i * 6;
        idx[ii] = vi;
        idx[ii + 1] = vi + 1;
        idx[ii + 2] = vi + 2;
        idx[ii + 3] = vi + 1;
        idx[ii + 4] = vi + 3;
        idx[ii + 5] = vi + 2;
      }
    }

    const wfGeo = new THREE.BufferGeometry();
    wfGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    wfGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    wfGeo.setIndex(new THREE.BufferAttribute(idx, 1));
    wfGeo.computeVertexNormals();
    wfGeo.computeBoundingSphere();
    geometries.push(wfGeo);

    const wfMesh = new THREE.Mesh(wfGeo, wfMat);
    wfMesh.name = `Waterfall_${wf.id}`;
    wfMesh.renderOrder = 4;
    group.add(wfMesh);

    // Rising animated mist puffs at plunge pool
    for (let p = 0; p < 12; p++) {
      const sMat = new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      materials.push(sMat);
      const sprite = new THREE.Sprite(sMat);
      const spread = wf.width * 0.9;
      const bx = wf.bottomX + (rand() - 0.5) * spread;
      const bz = wf.bottomZ + (rand() - 0.5) * spread;
      const scaleBase = 10 + rand() * 14;
      sprite.position.set(bx, poolY + 3, bz);
      sprite.scale.set(scaleBase, scaleBase * 0.72, 1);
      sprite.renderOrder = 5;
      group.add(sprite);
      mistPuffs.push({
        sprite,
        baseX: bx,
        baseY: poolY + 1.5,
        baseZ: bz,
        phase: rand() * Math.PI * 2,
        speed: 0.42 + rand() * 0.35,
        scaleBase,
      });
    }
  }

  return {
    group,
    applySkyTint: (skyHex: string, sunHex: string) => {
      const base = new THREE.Color('#235162');
      base.lerp(new THREE.Color(skyHex), 0.24);
      base.lerp(new THREE.Color(sunHex), 0.08);
      waterMat.color.copy(base);
    },
    update: (elapsed: number) => {
      waterFlowTex.offset.y = -elapsed * 0.14;
      wfTex.offset.y = elapsed * 0.95;
      for (const puff of mistPuffs) {
        const cycle = (elapsed * puff.speed * 0.32 + puff.phase / (Math.PI * 2)) % 1;
        puff.sprite.position.y = puff.baseY + cycle * 14;
        puff.sprite.position.x = puff.baseX + Math.sin(elapsed * 0.45 + puff.phase) * 3.5;
        const sc = puff.scaleBase * (0.75 + cycle * 0.9);
        puff.sprite.scale.set(sc, sc * 0.72, 1);
        (puff.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(cycle * Math.PI) * 0.46;
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
