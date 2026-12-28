import * as THREE from 'three';
import { MINING_PORTALS, TOWN_CENTER } from './geography';
import { groundHeightAt } from './heightfield';
import { FrontierMaterials } from './textures';

export interface PropsResult {
  readonly group: THREE.Group;
  readonly dispose: () => void;
}

function addFenceLine(
  g: THREE.Group,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  posts: number,
  materials: FrontierMaterials
) {
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    const py = groundHeightAt(px, pz);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.45, 0.18), materials.woodDark);
    post.position.set(px, py + 0.55, pz);
    post.castShadow = true;
    g.add(post);

    if (i < posts) {
      const nt = (i + 1) / posts;
      const nx = x1 + (x2 - x1) * nt;
      const nz = z1 + (z2 - z1) * nt;
      const ny = groundHeightAt(nx, nz);
      const len = Math.hypot(nx - px, nz - pz);
      const yaw = Math.atan2(nx - px, nz - pz);
      const slopePitch = -Math.atan2(ny - py, len);
      for (const ry of [0.58, 1.05]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, len), materials.woodAged);
        rail.position.set((px + nx) * 0.5, (py + ny) * 0.5 + ry, (pz + nz) * 0.5);
        rail.rotation.y = yaw;
        rail.rotation.x = slopePitch;
        g.add(rail);
      }
    }
  }
}

function addCrateBarrelCluster(g: THREE.Group, x: number, z: number, materials: FrontierMaterials) {
  const y = groundHeightAt(x, z);
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.95, 1.0), materials.woodAged);
  c1.position.set(x, y + 0.48, z);
  c1.rotation.y = 0.25;
  c1.castShadow = true;
  g.add(c1);

  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 1.05, 10), materials.woodDark);
  b1.position.set(x + 0.95, y + 0.52, z + 0.3);
  b1.castShadow = true;
  g.add(b1);

  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 1.0, 10), materials.woodWarm);
  b2.position.set(x + 0.65, y + 0.5, z - 0.55);
  b2.castShadow = true;
  g.add(b2);
}

function addLogPile(g: THREE.Group, x: number, z: number, yaw: number, rows: number, cols: number, materials: FrontierMaterials) {
  const pg = new THREE.Group();
  pg.position.set(x, groundHeightAt(x, z), z);
  pg.rotation.y = yaw;
  const logGeo = new THREE.CylinderGeometry(0.34, 0.38, 9.2, 8);
  logGeo.rotateZ(Math.PI / 2);

  for (let r = 0; r < rows; r++) {
    const cCount = cols - r;
    for (let c = 0; c < cCount; c++) {
      const m = new THREE.Mesh(logGeo, materials.bark);
      m.position.set(0, 0.35 + r * 0.58, (c - (cCount - 1) * 0.5) * 0.72);
      m.castShadow = true;
      m.receiveShadow = true;
      pg.add(m);
    }
  }
  g.add(pg);
}

function addLumberStack(g: THREE.Group, x: number, z: number, yaw: number, materials: FrontierMaterials) {
  const pg = new THREE.Group();
  pg.position.set(x, groundHeightAt(x, z), z);
  pg.rotation.y = yaw;
  for (let i = 0; i < 4; i++) {
    const layer = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.28, 2.2), i % 2 === 0 ? materials.woodPale : materials.woodWarm);
    layer.position.set(0, 0.22 + i * 0.36, 0);
    layer.castShadow = true;
    layer.receiveShadow = true;
    pg.add(layer);
  }
  g.add(pg);
}

function addFreightWagon(g: THREE.Group, x: number, z: number, yaw: number, materials: FrontierMaterials) {
  // Static 1926 wooden supply wagon prop (no horses, no characters)
  const wg = new THREE.Group();
  wg.position.set(x, groundHeightAt(x, z), z);
  wg.rotation.y = yaw;

  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 4.2), materials.woodWarm);
  bed.position.y = 1.25;
  bed.castShadow = true;
  wg.add(bed);

  const railGeo = new THREE.BoxGeometry(0.14, 0.6, 4.2);
  for (const sx of [-0.95, 0.95]) {
    const side = new THREE.Mesh(railGeo, materials.woodDark);
    side.position.set(sx, 1.7, 0);
    wg.add(side);
  }

  const wheelGeo = new THREE.TorusGeometry(0.68, 0.08, 6, 14);
  for (const sx of [-1.1, 1.1]) {
    for (const sz of [-1.35, 1.35]) {
      const wheel = new THREE.Mesh(wheelGeo, materials.darkSteel);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(sx, 0.72, sz);
      wheel.castShadow = true;
      wg.add(wheel);
    }
  }
  g.add(wg);
}

function addOreCartTrack(
  g: THREE.Group,
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  length: number,
  materials: FrontierMaterials
) {
  const angle = Math.atan2(dirX, dirZ);
  const steps = Math.floor(length / 1.4);
  for (let i = 0; i <= steps; i++) {
    const d = i * 1.4;
    const x = startX + dirX * d;
    const z = startZ + dirZ * d;
    const y = groundHeightAt(x, z);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.22), materials.woodDark);
    tie.position.set(x, y + 0.08, z);
    tie.rotation.y = angle;
    g.add(tie);
  }
  // Twin iron rails
  const midX = startX + dirX * (length * 0.5);
  const midZ = startZ + dirZ * (length * 0.5);
  const startY = groundHeightAt(startX, startZ);
  const endY = groundHeightAt(startX + dirX * length, startZ + dirZ * length);
  const pitch = -Math.atan2(endY - startY, length);
  const perpX = -dirZ;
  const perpZ = dirX;
  for (const side of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, length), materials.darkSteel);
    rail.position.set(midX + perpX * side, (startY + endY) * 0.5 + 0.18, midZ + perpZ * side);
    rail.rotation.y = angle;
    rail.rotation.x = pitch;
    g.add(rail);
  }

  // Static iron ore cart perched on tracks
  const cartD = length * 0.55;
  const cx = startX + dirX * cartD;
  const cz = startZ + dirZ * cartD;
  const cy = groundHeightAt(cx, cz);
  const cart = new THREE.Group();
  cart.position.set(cx, cy + 0.2, cz);
  cart.rotation.y = angle;
  const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 1.85), materials.rustyIron);
  hopper.position.y = 0.78;
  hopper.castShadow = true;
  cart.add(hopper);
  const ore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), materials.orePile);
  ore.scale.set(0.95, 0.52, 1.2);
  ore.position.y = 1.25;
  cart.add(ore);
  g.add(cart);
}

function addLanternPost(g: THREE.Group, x: number, z: number, materials: FrontierMaterials) {
  const y = groundHeightAt(x, z);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.1, 0.22), materials.woodDark);
  post.position.set(x, y + 2.0, z);
  post.castShadow = true;
  g.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.16), materials.woodDark);
  arm.position.set(x + 0.35, y + 3.85, z);
  g.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.32), materials.lanternGlow);
  lamp.position.set(x + 0.72, y + 3.55, z);
  g.add(lamp);
}

function addTelegraphLine(
  g: THREE.Group,
  points: ReadonlyArray<readonly [number, number]>,
  materials: FrontierMaterials
) {
  const wireMat = new THREE.LineBasicMaterial({ color: '#1b1d1f' });
  const poleTops: THREE.Vector3[] = [];
  for (const [px, pz] of points) {
    const py = groundHeightAt(px, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 8.6, 6), materials.woodDark);
    pole.position.set(px, py + 4.1, pz);
    pole.castShadow = true;
    g.add(pole);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.18), materials.woodDark);
    cross.position.set(px, py + 7.9, pz);
    g.add(cross);
    poleTops.push(new THREE.Vector3(px, py + 7.95, pz));
  }
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i];
    const b = poleTops[i + 1];
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= 0.85; // natural wire sag
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
    g.add(new THREE.Line(lineGeo, wireMat));
  }
}

export function buildEnvironmentalProps(materials: FrontierMaterials): PropsResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_Props';

  // --- AREA A: Iron Ridge Town Street Details ---
  // Timber boardwalks along both sides of Main Street
  for (const bz of [108.5, 134.8]) {
    const bw = new THREE.Mesh(new THREE.BoxGeometry(126, 0.3, 2.8), materials.timberDeck);
    bw.position.set(-56, groundHeightAt(-56, bz) + 0.15, bz);
    bw.receiveShadow = true;
    group.add(bw);
  }

  // Flagpole in Historic Town Square
  const fy = groundHeightAt(TOWN_CENTER.x + 12, TOWN_CENTER.z + 24);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 12.5, 8), materials.woodPale);
  pole.position.set(TOWN_CENTER.x + 12, fy + 6.2, TOWN_CENTER.z + 24);
  pole.castShadow = true;
  group.add(pole);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.5, 0.06),
    new THREE.MeshStandardMaterial({ color: '#8f3229', roughness: 0.9 })
  );
  flag.position.set(TOWN_CENTER.x + 13.35, fy + 11.4, TOWN_CENTER.z + 24);
  group.add(flag);

  // Town street lantern posts
  for (const [lx, lz] of [
    [-112, 111],
    [-82, 111],
    [-46, 111],
    [-18, 111],
    [-92, 132],
    [-58, 132],
    [-22, 132],
    [22, 132],
  ]) {
    addLanternPost(group, lx, lz, materials);
  }

  // Static freight wagons & mercantile crates
  addFreightWagon(group, -12, 136, Math.PI * 0.48, materials);
  addFreightWagon(group, 22, 152, Math.PI * 0.18, materials);
  addCrateBarrelCluster(group, -96, 108.5, materials);
  addCrateBarrelCluster(group, -38, 109.2, materials);
  addCrateBarrelCluster(group, 4, 141, materials);
  addCrateBarrelCluster(group, 16, 141, materials);
  addCrateBarrelCluster(group, -26, 139, materials);

  // Town corral & residential wooden fences
  addFenceLine(group, -122, 158, -94, 158, 5, materials);
  addFenceLine(group, -122, 158, -122, 174, 3, materials);
  addFenceLine(group, -94, 158, -94, 174, 3, materials);
  addFenceLine(group, -122, 60, -70, 60, 8, materials);

  // 1926 Telegraph pole line along main road into Iron Ridge Town
  addTelegraphLine(
    group,
    [
      [-185, 290],
      [-145, 220],
      [-115, 162],
      [-92, 136],
      [-45, 136],
      [6, 136],
      [48, 136],
      [118, 140],
      [168, 106],
      [212, 42],
      [226, -38],
      [252, -120],
      [295, -188],
    ],
    materials
  );

  // --- AREA B: Iron Mining District Props ---
  // Narrow-gauge tracks & ore carts exiting portals
  for (const portal of MINING_PORTALS) {
    const dx = Math.sin(portal.yaw);
    const dz = Math.cos(portal.yaw);
    addOreCartTrack(group, portal.x, portal.z, dx, dz, 22, materials);
  }
  // Iron ore tailings mounds
  for (const [ox, oz, s] of [
    [352, -220, 7.5],
    [382, -238, 6.2],
    [322, -276, 5.4],
  ]) {
    const mound = new THREE.Mesh(new THREE.ConeGeometry(s, s * 0.62, 10), materials.orePile);
    mound.position.set(ox, groundHeightAt(ox, oz) + s * 0.22, oz);
    mound.castShadow = true;
    mound.receiveShadow = true;
    group.add(mound);
  }
  addCrateBarrelCluster(group, 308, -224, materials);
  addCrateBarrelCluster(group, 348, -198, materials);
  addLanternPost(group, 326, -242, materials);
  addLanternPost(group, 358, -252, materials);

  // --- AREA D: Frostfall Valley Homestead Fences & Details ---
  addFenceLine(group, 174, 248, 218, 266, 8, materials);
  addFenceLine(group, 174, 248, 166, 274, 5, materials);
  addFenceLine(group, 228, 352, 256, 346, 5, materials);
  addCrateBarrelCluster(group, 192, 262, materials);

  // --- AREA E: Blackpine Logging Camp Yards ---
  addLogPile(group, -384, 368, 0.35, 3, 6, materials);
  addLogPile(group, -396, 384, 0.28, 3, 5, materials);
  addLogPile(group, -366, 350, -0.42, 2, 5, materials);
  addLumberStack(group, -342, 362, -0.48, materials);
  addLumberStack(group, -328, 368, -0.48, materials);
  addLumberStack(group, -388, 338, 0.25, materials);
  addFreightWagon(group, -372, 322, 0.62, materials);
  addCrateBarrelCluster(group, -398, 330, materials);
  addLanternPost(group, -362, 314, materials);
  addLanternPost(group, -348, 372, materials);

  // Massive sawdust cone beside sawmill
  const sawCone = new THREE.Mesh(new THREE.ConeGeometry(8.5, 4.6, 14), materials.sawdust);
  sawCone.position.set(-374, groundHeightAt(-374, 396) + 1.8, 396);
  sawCone.castShadow = true;
  sawCone.receiveShadow = true;
  group.add(sawCone);

  // --- Crossroads Wooden Trail Signpost ---
  const spX = 112;
  const spZ = 142;
  const spY = groundHeightAt(spX, spZ);
  const spPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.24), materials.woodDark);
  spPost.position.set(spX, spY + 1.8, spZ);
  group.add(spPost);
  const mineSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.72),
    materials.createSignMaterial('IRON MINE ↑ 1 MI', undefined, '#2b221a', '#ebe0c8', 384, 96)
  );
  mineSign.position.set(spX + 0.9, spY + 3.0, spZ + 0.14);
  group.add(mineSign);
  const valleySign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.72),
    materials.createSignMaterial('FROSTFALL →', undefined, '#2b221a', '#ebe0c8', 384, 96)
  );
  valleySign.position.set(spX + 0.9, spY + 2.25, spZ + 0.14);
  group.add(valleySign);

  return {
    group,
    dispose: () => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    },
  };
}
