import * as THREE from 'three';
import { fbm2D, mulberry32 } from './math';
import { LightingPresetConfig } from './types';

export interface AtmosphereSystemResult {
  readonly group: THREE.Group;
  readonly applyPreset: (cfg: LightingPresetConfig) => void;
  readonly update: (elapsed: number) => void;
  readonly dispose: () => void;
}

/**
 * Generates an organic multi-lobe soft volumetric cloud puff texture
 * with internal sunlit top / soft shadowed underside density variation.
 */
function createCloudPuffTexture(seed: number, size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(seed);
  ctx.clearRect(0, 0, size, size);

  const lobes = 14;
  for (let i = 0; i < lobes; i++) {
    const cx = size * (0.22 + rand() * 0.56);
    const cy = size * (0.34 + rand() * 0.34);
    const r = size * (0.14 + rand() * 0.22);
    // Brighter upper lobes, subtly cooler underside lobes for volumetric depth
    const topLight = 1 - Math.min(1, Math.max(0, (cy / size - 0.25) * 1.4));
    const v = Math.round(212 + topLight * 42);
    const b = Math.round(220 + topLight * 35);
    const g = ctx.createRadialGradient(cx, cy - r * 0.12, r * 0.08, cx, cy, r);
    g.addColorStop(0, `rgba(${v},${v + 2},${b},0.46)`);
    g.addColorStop(0.52, `rgba(${v - 18},${v - 16},${b - 8},0.22)`);
    g.addColorStop(1, `rgba(${v - 28},${v - 25},${b - 14},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates high-altitude windswept cirrus/altostratus cloud canvas texture.
 */
function createStratusLayerTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const ny = y / h;
      // Seamless toroidal-style wind-stretched FBM wisps
      const n1 = fbm2D(nx * 6.5 + 2.4, ny * 2.8 - 1.1, 4) * 0.5 + 0.5;
      const n2 = fbm2D(nx * 13.0 - 5.2, ny * 6.0 + 3.7, 3) * 0.5 + 0.5;
      const d = Math.max(0, Math.min(1, (n1 * 0.72 + n2 * 0.28 - 0.44) * 2.35));
      const idx = (y * w + x) * 4;
      img.data[idx] = 248;
      img.data[idx + 1] = 250;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(d * d * 195);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSunbeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const gx = ctx.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgba(255,244,214,0)');
  gx.addColorStop(0.5, 'rgba(255,244,214,0.22)');
  gx.addColorStop(1, 'rgba(255,244,214,0)');
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, w, h);

  // Fade top & bottom softly
  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(0.28, 'rgba(0,0,0,1)');
  gy.addColorStop(0.75, 'rgba(0,0,0,0.45)');
  gy.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildIronRidgeAtmosphere(initial: LightingPresetConfig): AtmosphereSystemResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_Atmosphere';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1. Upgraded Sky Dome with Rayleigh/Mie atmospheric scattering & drifting procedural cirrus wisps
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(initial.skyTop) },
    uHorizonColor: { value: new THREE.Color(initial.skyHorizon) },
    uBottomColor: { value: new THREE.Color(initial.skyBottom) },
    uSunDir: { value: new THREE.Vector3(...initial.sunPosition).normalize() },
    uSunColor: { value: new THREE.Color(initial.sunColor) },
    uTime: { value: 0 },
    uCloudCover: { value: 0.42 },
  };
  const skyGeo = new THREE.SphereGeometry(2250, 40, 26);
  geometries.push(skyGeo);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uCloudCover;
      varying vec3 vWorldPos;

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
                   mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float skyFbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * skyNoise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        vec3 sunD = normalize(uSunDir);
        float h = dir.y;

        // Rayleigh sky vertical gradient + subtle warm horizon glow band
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.52))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 3.2, 0.0, 1.0));

        // Mie forward sunlight scattering halo + crisp solar disc
        float sunAmt = max(dot(dir, sunD), 0.0);
        float horizonBoost = 1.0 + (1.0 - clamp(h * 2.5, 0.0, 1.0)) * 0.7;
        col += uSunColor * (pow(sunAmt, 9.0) * 0.2 * horizonBoost + pow(sunAmt, 64.0) * 0.38 + pow(sunAmt, 520.0) * 1.15);

        // Procedural high-altitude drifting cirrus / mountain cloud deck projected onto sky dome
        if (h > 0.015) {
          vec2 p = dir.xz / (h + 0.14) * 1.65;
          vec2 drift = vec2(uTime * 0.012, uTime * 0.004);
          float w1 = skyFbm(p + drift);
          float w2 = skyFbm(p * 2.15 - drift * 0.65 + vec2(4.2, -3.1));
          float cloudDensity = smoothstep(0.66 - uCloudCover * 0.28, 0.88, w1 * 0.68 + w2 * 0.32);
          float horizonFade = smoothstep(0.015, 0.18, h);
          vec3 cloudBase = mix(uHorizonColor, vec3(0.95, 0.96, 0.99), 0.62);
          // Warm sunlit silver-lining scatter near the sun direction
          cloudBase = mix(cloudBase, uSunColor, pow(sunAmt, 4.0) * 0.45);
          // Subtle darker undersides where density is thickest
          vec3 cloudShade = mix(cloudBase * 0.76, cloudBase, smoothstep(0.85, 0.25, w2));
          col = mix(col, cloudShade, cloudDensity * horizonFade * 0.78);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  materials.push(skyMat);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'IronRidge_ScatteringSky';
  group.add(skyMesh);

  // 2. High-altitude translucent wind-swept stratus plane drifting overhead
  const stratusTex = createStratusLayerTexture();
  textures.push(stratusTex);
  const stratusGeo = new THREE.PlaneGeometry(3600, 3600);
  stratusGeo.rotateX(Math.PI / 2);
  geometries.push(stratusGeo);
  const stratusMat = new THREE.MeshBasicMaterial({
    map: stratusTex,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    fog: false,
    color: '#eef2f6',
    side: THREE.DoubleSide,
  });
  materials.push(stratusMat);
  const stratusPlane = new THREE.Mesh(stratusGeo, stratusMat);
  stratusPlane.position.y = 660;
  stratusPlane.name = 'IronRidge_HighStratus';
  group.add(stratusPlane);

  // 3. Large layered 3D volumetric-style mountain cumulus clusters wrapping around peaks
  const puffTexA = createCloudPuffTexture(31, 256);
  const puffTexB = createCloudPuffTexture(97, 256);
  textures.push(puffTexA, puffTexB);

  interface DriftingCloud {
    sprite: THREE.Sprite;
    baseX: number;
    baseY: number;
    baseZ: number;
    speed: number;
    range: number;
    phase: number;
    baseOpacity: number;
  }
  const clouds: DriftingCloud[] = [];
  const rand = mulberry32(19264);

  const cloudBands: Array<{ cx: number; cy: number; cz: number; count: number; spreadX: number; spreadZ: number; scale: number; op: number }> = [
    // Dramatic High Pass peak-grazing cloud banks
    { cx: -220, cy: 330, cz: -660, count: 9, spreadX: 280, spreadZ: 140, scale: 290, op: 0.56 },
    { cx: 340, cy: 345, cz: -610, count: 8, spreadX: 260, spreadZ: 140, scale: 280, op: 0.52 },
    // Mid-altitude eastern & western horizon clouds
    { cx: 880, cy: 365, cz: -40, count: 7, spreadX: 190, spreadZ: 420, scale: 320, op: 0.48 },
    { cx: -860, cy: 350, cz: 80, count: 7, spreadX: 190, spreadZ: 420, scale: 310, op: 0.46 },
    // Distant southern sky layer
    { cx: 40, cy: 420, cz: 880, count: 6, spreadX: 520, spreadZ: 180, scale: 340, op: 0.4 },
    // High soaring ridge crowns
    { cx: 40, cy: 490, cz: -210, count: 7, spreadX: 680, spreadZ: 420, scale: 360, op: 0.34 },
  ];

  for (const band of cloudBands) {
    for (let i = 0; i < band.count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: i % 2 === 0 ? puffTexA : puffTexB,
        color: '#f2f5f9',
        transparent: true,
        opacity: band.op * (0.72 + rand() * 0.45),
        depthWrite: false,
        fog: true,
      });
      materials.push(mat);
      const sp = new THREE.Sprite(mat);
      const bx = band.cx + (rand() - 0.5) * band.spreadX;
      const by = band.cy + (rand() - 0.5) * 38;
      const bz = band.cz + (rand() - 0.5) * band.spreadZ;
      const sc = band.scale * (0.75 + rand() * 0.65);
      sp.position.set(bx, by, bz);
      sp.scale.set(sc * (1.35 + rand() * 0.55), sc * (0.48 + rand() * 0.2), 1);
      group.add(sp);
      clouds.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speed: 0.045 + rand() * 0.035,
        range: 36 + rand() * 44,
        phase: rand() * Math.PI * 2,
        baseOpacity: mat.opacity,
      });
    }
  }

  // 4. Subtle volumetric crepuscular sunbeams filtering across mountain saddles
  const beamTex = createSunbeamTexture();
  textures.push(beamTex);
  const beamMats: THREE.MeshBasicMaterial[] = [];
  const beamAnchors: Array<[number, number, number, number, number]> = [
    [155, 118, 220, 72, 240],
    [-40, 148, -140, 82, 270],
    [295, 175, -240, 68, 240],
  ];
  const beamMeshes: THREE.Mesh[] = [];
  for (const [bx, by, bz, bw, bh] of beamAnchors) {
    const bGeo = new THREE.PlaneGeometry(bw, bh);
    geometries.push(bGeo);
    const bMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      color: '#ffebd0',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    materials.push(bMat);
    beamMats.push(bMat);
    const bm = new THREE.Mesh(bGeo, bMat);
    bm.position.set(bx, by, bz);
    bm.rotation.set(0.18, 0.35, -0.44);
    group.add(bm);
    beamMeshes.push(bm);
  }

  let cloudTintMult = 1.0;

  const applyPreset = (cfg: LightingPresetConfig) => {
    skyUniforms.uTopColor.value.set(cfg.skyTop);
    skyUniforms.uHorizonColor.value.set(cfg.skyHorizon);
    skyUniforms.uBottomColor.value.set(cfg.skyBottom);
    skyUniforms.uSunColor.value.set(cfg.sunColor);
    skyUniforms.uSunDir.value.set(...cfg.sunPosition).normalize();

    const cloudColor = new THREE.Color(cfg.skyHorizon).lerp(new THREE.Color(cfg.sunColor), 0.38);
    if (cfg.id === 'overcast') {
      skyUniforms.uCloudCover.value = 0.72;
      cloudTintMult = 1.15;
      stratusMat.opacity = 0.44;
      cloudColor.set('#c4ccd2');
      beamMats.forEach((m) => (m.opacity = 0.04));
    } else if (cfg.id === 'sunset') {
      skyUniforms.uCloudCover.value = 0.48;
      cloudTintMult = 1.05;
      stratusMat.opacity = 0.32;
      cloudColor.set('#e8b28d');
      beamMats.forEach((m) => {
        m.color.set('#ffc78f');
        m.opacity = 0.22;
      });
    } else if (cfg.id === 'dusk') {
      skyUniforms.uCloudCover.value = 0.4;
      cloudTintMult = 0.72;
      stratusMat.opacity = 0.22;
      cloudColor.set('#5e7088');
      beamMats.forEach((m) => (m.opacity = 0.0));
    } else {
      // Crisp Morning
      skyUniforms.uCloudCover.value = 0.42;
      cloudTintMult = 0.96;
      stratusMat.opacity = 0.26;
      cloudColor.set('#eef1f4');
      beamMats.forEach((m) => {
        m.color.set('#fff1d6');
        m.opacity = 0.14;
      });
    }

    stratusMat.color.copy(cloudColor);
    for (const c of clouds) {
      const m = c.sprite.material as THREE.SpriteMaterial;
      m.color.copy(cloudColor);
      m.opacity = Math.min(0.82, c.baseOpacity * cloudTintMult);
    }

    // Angle sunbeams slightly to match current sun direction
    const sDir = skyUniforms.uSunDir.value;
    const tiltZ = Math.atan2(-sDir.x, Math.max(0.25, sDir.y)) * 0.55;
    beamMeshes.forEach((bm) => {
      bm.rotation.z = tiltZ;
    });
  };

  applyPreset(initial);

  return {
    group,
    applyPreset,
    update: (elapsed: number) => {
      skyUniforms.uTime.value = elapsed;
      stratusTex.offset.x = elapsed * 0.0045;
      stratusTex.offset.y = elapsed * 0.0018;
      for (const c of clouds) {
        c.sprite.position.x = c.baseX + Math.sin(elapsed * c.speed + c.phase) * c.range;
        c.sprite.position.z = c.baseZ + Math.cos(elapsed * c.speed * 0.7 + c.phase) * (c.range * 0.45);
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
