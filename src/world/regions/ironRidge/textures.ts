import * as THREE from 'three';
import { mulberry32 } from './math';

export interface FrontierMaterials {
  readonly terrainDetailMap: THREE.CanvasTexture;
  readonly terrainBumpMap: THREE.CanvasTexture;
  readonly woodAged: THREE.MeshStandardMaterial;
  readonly woodWarm: THREE.MeshStandardMaterial;
  readonly woodPale: THREE.MeshStandardMaterial;
  readonly woodDark: THREE.MeshStandardMaterial;
  readonly woodBarnRed: THREE.MeshStandardMaterial;
  readonly woodSlate: THREE.MeshStandardMaterial;
  readonly logWall: THREE.MeshStandardMaterial;
  readonly shingleRoof: THREE.MeshStandardMaterial;
  readonly tarRoof: THREE.MeshStandardMaterial;
  readonly corrugatedIron: THREE.MeshStandardMaterial;
  readonly rustyIron: THREE.MeshStandardMaterial;
  readonly darkSteel: THREE.MeshStandardMaterial;
  readonly fieldStone: THREE.MeshStandardMaterial;
  readonly graniteRock: THREE.MeshStandardMaterial;
  readonly slateCliff: THREE.MeshStandardMaterial;
  readonly ironShale: THREE.MeshStandardMaterial;
  readonly creamTrim: THREE.MeshStandardMaterial;
  readonly woodDoor: THREE.MeshStandardMaterial;
  readonly stainedGlass: THREE.MeshStandardMaterial;
  readonly dirtRoad: THREE.MeshStandardMaterial;
  readonly miningRoad: THREE.MeshStandardMaterial;
  readonly loggingRoad: THREE.MeshStandardMaterial;
  readonly forestTrail: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly windowGlass: THREE.MeshStandardMaterial;
  readonly lanternGlow: THREE.MeshStandardMaterial;
  readonly timberDeck: THREE.MeshStandardMaterial;
  readonly orePile: THREE.MeshStandardMaterial;
  readonly sawdust: THREE.MeshStandardMaterial;
  readonly createSignMaterial: (
    title: string,
    subtitle?: string,
    bg?: string,
    fg?: string,
    width?: number,
    height?: number
  ) => THREE.MeshStandardMaterial;
  readonly disposeAll: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function generateTerrainGrainCanvas(): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(4102);

  cctx.fillStyle = '#cfcfc8';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Subtle multi-scale organic grain so terrain stays detailed even up close
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 5.2;
    const v = Math.floor(175 + (rand() - 0.5) * 65);
    cctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.16)`;
    cctx.beginPath();
    cctx.arc(x, y, r, 0, Math.PI * 2);
    cctx.fill();

    const bv = Math.floor(128 + (rand() - 0.5) * 105);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    bctx.fill();
  }

  // Fine pebble/needle speckles
  for (let i = 0; i < 12000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const dark = rand() > 0.5;
    cctx.fillStyle = dark ? 'rgba(85,82,74,0.14)' : 'rgba(240,236,225,0.12)';
    cctx.fillRect(x, y, 2, 1.5);
    bctx.fillStyle = dark ? 'rgba(65,65,65,0.22)' : 'rgba(200,200,200,0.18)';
    bctx.fillRect(x, y, 2, 2);
  }

  return { color: cc, bump: bc };
}

function generateClapboardCanvas(baseHex: string, plankCount: number, seed: number): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(seed);
  const base = new THREE.Color(baseHex);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  const ph = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y = p * ph;
    const delta = Math.round((rand() - 0.5) * 24);
    cctx.fillStyle = `rgb(${Math.max(12, Math.min(245, br + delta))},${Math.max(12, Math.min(245, bg + delta))},${Math.max(12, Math.min(245, bb + delta))})`;
    cctx.fillRect(0, y, size, ph);

    // Subtle vertical wood grain streaks
    for (let s = 0; s < 18; s++) {
      const sy = y + rand() * ph;
      const sx = rand() * size;
      const sw = 40 + rand() * 140;
      cctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,245,228,0.06)';
      cctx.fillRect(sx, sy, sw, 1 + rand() * 2);
    }

    // Bottom plank lap shadow
    const grad = cctx.createLinearGradient(0, y + ph - 5, 0, y + ph);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.42)');
    cctx.fillStyle = grad;
    cctx.fillRect(0, y + ph - 5, size, 5);

    // Bump height
    const bgrad = bctx.createLinearGradient(0, y, 0, y + ph);
    bgrad.addColorStop(0, '#444');
    bgrad.addColorStop(0.85, '#c8c8c8');
    bgrad.addColorStop(1, '#222');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, y, size, ph);

    // Occasional board butt joint
    const jointX = Math.floor(rand() * size);
    cctx.fillStyle = 'rgba(0,0,0,0.38)';
    cctx.fillRect(jointX, y, 2, ph);
    bctx.fillStyle = '#181818';
    bctx.fillRect(jointX, y, 3, ph);
  }

  return { color: cc, bump: bc };
}

function generateLogWallCanvas(): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(789);
  const rows = 9;
  const rh = size / rows;

  for (let i = 0; i < rows; i++) {
    const y = i * rh;
    const tone = (rand() - 0.5) * 18;
    const grad = cctx.createLinearGradient(0, y, 0, y + rh);
    grad.addColorStop(0, `rgb(${68 + tone},${48 + tone * 0.7},${32 + tone * 0.5})`);
    grad.addColorStop(0.32, `rgb(${112 + tone},${82 + tone * 0.8},${54 + tone * 0.6})`);
    grad.addColorStop(0.7, `rgb(${94 + tone},${66 + tone * 0.7},${44 + tone * 0.5})`);
    grad.addColorStop(1, `rgb(${38 + tone * 0.4},${28 + tone * 0.3},${20 + tone * 0.3})`);
    cctx.fillStyle = grad;
    cctx.fillRect(0, y, size, rh);

    // Pale lime chinking seam
    cctx.fillStyle = 'rgba(182, 168, 144, 0.38)';
    cctx.fillRect(0, y + rh - 5, size, 3.5);

    const bgrad = bctx.createLinearGradient(0, y, 0, y + rh);
    bgrad.addColorStop(0, '#1e1e1e');
    bgrad.addColorStop(0.45, '#e8e8e8');
    bgrad.addColorStop(0.9, '#333');
    bgrad.addColorStop(1, '#121212');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, y, size, rh);

    // Bark fissures
    for (let s = 0; s < 22; s++) {
      cctx.fillStyle = 'rgba(20,14,9,0.22)';
      cctx.fillRect(rand() * size, y + 6 + rand() * (rh - 14), 24 + rand() * 90, 1.5);
    }
  }
  return { color: cc, bump: bc };
}

function generateShingleCanvas(tintHex: string, seed: number): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(seed);
  const base = new THREE.Color(tintHex);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  const rows = 14;
  const cols = 12;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset;
      const y = r * rh;
      const d = Math.round((rand() - 0.5) * 26);
      cctx.fillStyle = `rgb(${Math.max(10, br + d)},${Math.max(10, bg + d)},${Math.max(10, bb + d)})`;
      cctx.fillRect(x, y, cw - 1, rh - 1);
      cctx.fillStyle = 'rgba(0,0,0,0.45)';
      cctx.fillRect(x, y + rh - 3, cw, 3);
      cctx.fillRect(x + cw - 2, y, 2, rh);

      bctx.fillStyle = `rgb(${150 + d},${150 + d},${150 + d})`;
      bctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
      bctx.fillStyle = '#242424';
      bctx.fillRect(x, y + rh - 3, cw, 3);
    }
  }
  return { color: cc, bump: bc };
}

function generateCorrugatedIronCanvas(rusty: boolean, seed: number): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(seed);
  const ribs = 24;
  const rw = size / ribs;

  for (let i = 0; i < ribs; i++) {
    const x = i * rw;
    const grad = cctx.createLinearGradient(x, 0, x + rw, 0);
    if (rusty) {
      grad.addColorStop(0, '#4d3a30');
      grad.addColorStop(0.35, '#785a48');
      grad.addColorStop(0.55, '#685042');
      grad.addColorStop(1, '#392b24');
    } else {
      grad.addColorStop(0, '#4c5358');
      grad.addColorStop(0.35, '#869096');
      grad.addColorStop(0.55, '#6f777c');
      grad.addColorStop(1, '#3c4145');
    }
    cctx.fillStyle = grad;
    cctx.fillRect(x, 0, rw, size);

    const bgrad = bctx.createLinearGradient(x, 0, x + rw, 0);
    bgrad.addColorStop(0, '#222');
    bgrad.addColorStop(0.5, '#eaeaea');
    bgrad.addColorStop(1, '#222');
    bctx.fillStyle = bgrad;
    bctx.fillRect(x, 0, rw, size);
  }

  // Weathering rust mottling
  const patchCount = rusty ? 160 : 65;
  for (let i = 0; i < patchCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 44;
    const h = 18 + rand() * 88;
    cctx.fillStyle = rusty
      ? `rgba(116,58,30,${0.12 + rand() * 0.22})`
      : `rgba(102,66,42,${0.06 + rand() * 0.14})`;
    cctx.fillRect(x, y, w, h);
  }
  return { color: cc, bump: bc };
}

function generateStoneCanvas(baseTone: string, seed: number): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const size = 512;
  const [cc, cctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rand = mulberry32(seed);
  const base = new THREE.Color(baseTone);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  cctx.fillStyle = '#383632';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#202020';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rand() * 30;
    const y = r * rh;
    while (x < size) {
      const w = 48 + rand() * 72;
      const d = Math.round((rand() - 0.5) * 42);
      const pad = 4;
      cctx.fillStyle = `rgb(${Math.max(25, br + d)},${Math.max(25, bg + d)},${Math.max(25, bb + d)})`;
      cctx.fillRect(x + pad, y + pad, w - pad * 2, rh - pad * 2);

      // Subtle rock mottling inside stone
      for (let m = 0; m < 6; m++) {
        cctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
        cctx.fillRect(x + pad + rand() * (w - 14), y + pad + rand() * (rh - 14), 10 + rand() * 18, 6 + rand() * 10);
      }

      const bv = Math.round(150 + (rand() - 0.5) * 70);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + pad, y + pad, w - pad * 2, rh - pad * 2);
      x += w;
    }
  }
  return { color: cc, bump: bc };
}

function generateRoadCanvas(baseHex: string, rutDarkHex: string, seed: number, withRuts = true): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const w = 512;
  const h = 512;
  const [cc, cctx] = makeCanvas(w, h);
  const [bc, bctx] = makeCanvas(w, h);
  const rand = mulberry32(seed);

  cctx.fillStyle = baseHex;
  cctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, w, h);

  // Soft darker dirt shoulder edges
  const leftEdge = cctx.createLinearGradient(0, 0, 72, 0);
  leftEdge.addColorStop(0, 'rgba(42,46,28,0.65)');
  leftEdge.addColorStop(1, 'rgba(42,46,28,0)');
  cctx.fillStyle = leftEdge;
  cctx.fillRect(0, 0, 72, h);

  const rightEdge = cctx.createLinearGradient(w - 72, 0, w, 0);
  rightEdge.addColorStop(0, 'rgba(42,46,28,0)');
  rightEdge.addColorStop(1, 'rgba(42,46,28,0.65)');
  cctx.fillStyle = rightEdge;
  cctx.fillRect(w - 72, 0, 72, h);

  if (withRuts) {
    // 1926 wagon wheel ruts running along V
    for (const rx of [w * 0.31, w * 0.69]) {
      const grad = cctx.createLinearGradient(rx - 32, 0, rx + 32, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, rutDarkHex);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      cctx.fillStyle = grad;
      cctx.fillRect(rx - 32, 0, 64, h);

      const bgrad = bctx.createLinearGradient(rx - 28, 0, rx + 28, 0);
      bgrad.addColorStop(0, 'rgba(128,128,128,0)');
      bgrad.addColorStop(0.5, 'rgba(45,45,45,0.75)');
      bgrad.addColorStop(1, 'rgba(128,128,128,0)');
      bctx.fillStyle = bgrad;
      bctx.fillRect(rx - 28, 0, 56, h);
    }
  }

  // Scattered gravel & pebbles
  for (let i = 0; i < 4800; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const sz = 1 + rand() * 3.8;
    const v = Math.round(65 + rand() * 120);
    cctx.fillStyle = `rgba(${v},${Math.round(v * 0.92)},${Math.round(v * 0.78)},0.25)`;
    cctx.fillRect(px, py, sz, sz);
    const bv = Math.round(80 + rand() * 130);
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bctx.fillRect(px, py, sz, sz);
  }

  return { color: cc, bump: bc };
}

function generateBarkCanvas(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(321);
  ctx.fillStyle = '#3c2c20';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const w = 3 + rand() * 7;
    ctx.fillStyle = rand() > 0.45 ? '#261a12' : '#4e392a';
    ctx.fillRect(x, 0, w, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFrontierMaterials(renderer: THREE.WebGLRenderer): FrontierMaterials {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const createdTextures: THREE.Texture[] = [];
  const createdMaterials: THREE.Material[] = [];

  const trackTex = (t: THREE.CanvasTexture) => {
    createdTextures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    createdMaterials.push(m);
    return m;
  };

  const tGrain = generateTerrainGrainCanvas();
  const terrainDetailMap = trackTex(configureTexture(tGrain.color, true, maxAniso, 64, 64));
  const terrainBumpMap = trackTex(configureTexture(tGrain.bump, false, maxAniso, 64, 64));

  const mkWood = (hex: string, planks: number, seed: number, rough = 0.88) => {
    const { color, bump } = generateClapboardCanvas(hex, planks, seed);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(configureTexture(color, true, maxAniso, 2, 2)),
        bumpMap: trackTex(configureTexture(bump, false, maxAniso, 2, 2)),
        bumpScale: 0.08,
        roughness: rough,
        metalness: 0.02,
      })
    );
  };

  const woodAged = mkWood('#7c6750', 12, 101, 0.9);
  const woodWarm = mkWood('#8d6946', 12, 102, 0.86);
  const woodPale = mkWood('#9b8d74', 12, 103, 0.89);
  const woodDark = mkWood('#4d3e31', 11, 104, 0.92);
  const woodBarnRed = mkWood('#6d382d', 12, 105, 0.87);
  const woodSlate = mkWood('#586063', 12, 106, 0.88);
  const timberDeck = mkWood('#66513c', 10, 107, 0.91);

  const logData = generateLogWallCanvas();
  const logWall = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(logData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(logData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.02,
    })
  );

  const shingleData = generateShingleCanvas('#3e3934', 201);
  const shingleRoof = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(shingleData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(shingleData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.1,
      roughness: 0.91,
      metalness: 0.04,
    })
  );

  const tarData = generateShingleCanvas('#2a2b2d', 202);
  const tarRoof = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(tarData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(tarData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.06,
      roughness: 0.85,
      metalness: 0.06,
    })
  );

  const galvData = generateCorrugatedIronCanvas(false, 301);
  const corrugatedIron = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(galvData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(galvData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.12,
      roughness: 0.52,
      metalness: 0.65,
    })
  );

  const rustData = generateCorrugatedIronCanvas(true, 302);
  const rustyIron = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(rustData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(rustData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.12,
      roughness: 0.72,
      metalness: 0.45,
    })
  );

  const darkSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c3034',
      roughness: 0.42,
      metalness: 0.82,
    })
  );

  const stoneData = generateStoneCanvas('#6e6c66', 401);
  const fieldStone = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(stoneData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(stoneData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.16,
      roughness: 0.92,
      metalness: 0.03,
    })
  );

  const rockData = generateStoneCanvas('#5c5b58', 402);
  const graniteRock = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(rockData.color, true, maxAniso, 1, 1)),
      bumpMap: trackTex(configureTexture(rockData.bump, false, maxAniso, 1, 1)),
      bumpScale: 0.24,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    })
  );

  const slateData = generateStoneCanvas('#3d4248', 405);
  const slateCliff = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(slateData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(slateData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.28,
      roughness: 0.91,
      metalness: 0.08,
      flatShading: true,
    })
  );

  const shaleData = generateStoneCanvas('#684a3c', 409);
  const ironShale = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(configureTexture(shaleData.color, true, maxAniso, 2, 2)),
      bumpMap: trackTex(configureTexture(shaleData.bump, false, maxAniso, 2, 2)),
      bumpScale: 0.25,
      roughness: 0.95,
      metalness: 0.1,
      flatShading: true,
    })
  );

  const creamTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbbca1',
      roughness: 0.86,
      metalness: 0.02,
    })
  );

  const woodDoor = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#352418',
      roughness: 0.82,
      metalness: 0.05,
    })
  );

  const stainedGlass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6b7e96',
      emissive: '#e6b16c',
      emissiveIntensity: 0.35,
      roughness: 0.16,
      metalness: 0.28,
    })
  );

  const mkRoad = (base: string, rut: string, seed: number, withRuts: boolean) => {
    const { color, bump } = generateRoadCanvas(base, rut, seed, withRuts);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(configureTexture(color, true, maxAniso, 1, 1)),
        bumpMap: trackTex(configureTexture(bump, false, maxAniso, 1, 1)),
        bumpScale: 0.08,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    );
  };

  const dirtRoad = mkRoad('#7c674f', 'rgba(64,50,35,0.52)', 501, true);
  const miningRoad = mkRoad('#745441', 'rgba(54,36,26,0.58)', 502, true);
  const loggingRoad = mkRoad('#5c4936', 'rgba(38,29,20,0.62)', 503, true);
  const forestTrail = mkRoad('#665844', 'rgba(48,40,30,0.35)', 504, false);

  const bark = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(generateBarkCanvas()),
      roughness: 0.96,
      metalness: 0.0,
    })
  );

  const windowGlass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#46586b',
      emissive: '#ffbc6b',
      emissiveIntensity: 0.3,
      roughness: 0.18,
      metalness: 0.35,
    })
  );

  const lanternGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffe2ad',
      emissive: '#ffb248',
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.0,
    })
  );

  const orePile = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a3a2c',
      roughness: 0.95,
      metalness: 0.18,
      flatShading: true,
    })
  );

  const sawdust = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b48f5a',
      roughness: 0.98,
      metalness: 0.0,
    })
  );

  const createSignMaterial = (
    title: string,
    subtitle?: string,
    bg = '#2c221a',
    fg = '#e6d8bd',
    width = 512,
    height = 160
  ): THREE.MeshStandardMaterial => {
    const [c, ctx] = makeCanvas(width, height);
    const rand = mulberry32(title.length * 91 + height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle weathered wood grain behind lettering
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,210,0.05)';
      ctx.fillRect(0, rand() * height, width, 1 + rand() * 3);
    }

    // Painted border rule
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.globalAlpha = 1;

    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleSize = subtitle ? Math.min(46, Math.floor(width / Math.max(8, title.length * 0.72))) : Math.min(54, Math.floor(width / Math.max(7, title.length * 0.68)));
    ctx.font = `700 ${titleSize}px Georgia, serif`;
    ctx.fillText(title, width / 2, subtitle ? height * 0.41 : height * 0.52);

    if (subtitle) {
      ctx.globalAlpha = 0.85;
      ctx.font = `600 ${Math.max(18, Math.floor(titleSize * 0.44))}px Georgia, serif`;
      ctx.fillText(subtitle, width / 2, height * 0.72);
    }

    const tex = trackTex(configureTexture(c, true, maxAniso, 1, 1));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.84,
        metalness: 0.04,
      })
    );
  };

  return {
    terrainDetailMap,
    terrainBumpMap,
    woodAged,
    woodWarm,
    woodPale,
    woodDark,
    woodBarnRed,
    woodSlate,
    logWall,
    shingleRoof,
    tarRoof,
    corrugatedIron,
    rustyIron,
    darkSteel,
    fieldStone,
    graniteRock,
    slateCliff,
    ironShale,
    creamTrim,
    woodDoor,
    stainedGlass,
    dirtRoad,
    miningRoad,
    loggingRoad,
    forestTrail,
    bark,
    windowGlass,
    lanternGlow,
    timberDeck,
    orePile,
    sawdust,
    createSignMaterial,
    disposeAll: () => {
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}
