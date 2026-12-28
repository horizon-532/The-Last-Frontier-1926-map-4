import * as THREE from 'three';
import { BUILDING_FOOTPRINTS, MINING_PORTALS } from './geography';
import { groundHeightAt } from './heightfield';
import { FrontierMaterials } from './textures';
import { BuildingFootprint } from './types';

export interface BuildingsResult {
  readonly group: THREE.Group;
  readonly buildingsCount: number;
  readonly chimneyPositions: ReadonlyArray<THREE.Vector3>;
  readonly dispose: () => void;
}

function addFoundation(g: THREE.Group, w: number, d: number, mat: THREE.Material, depthDown = 4.5) {
  const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, depthDown, d + 0.4), mat);
  f.position.y = -depthDown * 0.5 + 0.25;
  f.receiveShadow = true;
  f.castShadow = true;
  g.add(f);
}

function addGableRoof(
  g: THREE.Group,
  w: number,
  d: number,
  baseY: number,
  ridgeH: number,
  roofMat: THREE.Material,
  gableMat: THREE.Material
) {
  const overhang = 0.7;
  const shape = new THREE.Shape();
  shape.moveTo(-d * 0.5 - 0.1, 0);
  shape.lineTo(0, ridgeH);
  shape.lineTo(d * 0.5 + 0.1, 0);
  shape.closePath();

  const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-w * 0.5, baseY, 0);
  const gable = new THREE.Mesh(gableGeo, gableMat);
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  const slopeLen = Math.hypot(d * 0.5 + overhang, ridgeH + 0.25);
  const slopeAngle = Math.atan2(ridgeH, d * 0.5);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w + overhang * 2, 0.24, slopeLen), roofMat);
    panel.position.set(0, baseY + ridgeH * 0.5 + 0.12, side * (d * 0.25 + overhang * 0.2));
    panel.rotation.x = side * slopeAngle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
  }
}

function addWindowRow(
  g: THREE.Group,
  count: number,
  span: number,
  y: number,
  z: number,
  materials: FrontierMaterials,
  w = 1.05,
  h = 1.5,
  withShutters = false
) {
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : -span * 0.5 + (i / (count - 1)) * span;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, h + 0.3, 0.22), materials.woodDark);
    frame.position.set(x, y, z);
    g.add(frame);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.14, 0.32), materials.creamTrim);
    sill.position.set(x, y - h * 0.5 - 0.12, z + 0.06);
    g.add(sill);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.26), materials.windowGlass);
    pane.position.set(x, y, z);
    g.add(pane);
    // Cross-mullion bars
    const mullH = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.08, 0.29), materials.creamTrim);
    mullH.position.set(x, y, z);
    g.add(mullH);
    const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.08, h + 0.04, 0.29), materials.creamTrim);
    mullV.position.set(x, y, z);
    g.add(mullV);
    if (withShutters) {
      for (const side of [-1, 1]) {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, h + 0.06, 0.12), materials.woodSlate);
        shutter.position.set(x + side * (w * 0.68), y, z + 0.08);
        g.add(shutter);
      }
    }
  }
}

function addSideWindows(
  g: THREE.Group,
  x: number,
  y: number,
  zOffsets: ReadonlyArray<number>,
  materials: FrontierMaterials,
  w = 0.95,
  h = 1.25
) {
  for (const dz of zOffsets) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, h + 0.24, w + 0.24), materials.woodDark);
    frame.position.set(x, y, dz);
    g.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.26, h, w), materials.windowGlass);
    pane.position.set(x, y, dz);
    g.add(pane);
  }
}

function addFrontDoor(
  g: THREE.Group,
  x: number,
  baseY: number,
  frontZ: number,
  materials: FrontierMaterials,
  double = false
) {
  const dw = double ? 1.85 : 1.1;
  const dh = 2.35;
  const casing = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.34, dh + 0.26, 0.24), materials.woodDark);
  casing.position.set(x, baseY + dh * 0.5, frontZ + 0.04);
  g.add(casing);
  const door = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.28), materials.woodDoor);
  door.position.set(x, baseY + dh * 0.5, frontZ + 0.04);
  g.add(door);
  // Transom window above doorway
  const transom = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.42, 0.28), materials.windowGlass);
  transom.position.set(x, baseY + dh + 0.26, frontZ + 0.04);
  g.add(transom);
}

function addCornerTrim(g: THREE.Group, w: number, d: number, h: number, mat: THREE.Material) {
  const geo = new THREE.BoxGeometry(0.32, h + 0.1, 0.32);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const trim = new THREE.Mesh(geo, mat);
      trim.position.set(sx * (w * 0.5 - 0.04), h * 0.5, sz * (d * 0.5 - 0.04));
      g.add(trim);
    }
  }
}

function addPorch(
  g: THREE.Group,
  w: number,
  depth: number,
  frontZ: number,
  posts: number,
  awningY: number,
  materials: FrontierMaterials,
  deckY = 0.36
) {
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, depth), materials.timberDeck);
  deck.position.set(0, deckY, frontZ + depth * 0.5);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Wooden front entrance steps meeting the ground flush
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(Math.min(3.4, w * 0.36), 0.2, 0.72), materials.timberDeck);
  step1.position.set(0, deckY - 0.18, frontZ + depth + 0.34);
  step1.receiveShadow = true;
  g.add(step1);
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(Math.min(3.4, w * 0.36), 0.2, 0.55), materials.woodDark);
  step2.position.set(0, deckY - 0.34, frontZ + depth + 0.85);
  g.add(step2);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.22, depth + 0.45), materials.shingleRoof);
  roof.position.set(0, awningY, frontZ + depth * 0.5 + 0.1);
  roof.rotation.x = 0.16;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  for (let i = 0; i < posts; i++) {
    const px = -w * 0.46 + (i / Math.max(1, posts - 1)) * (w * 0.92);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, awningY - deckY, 0.24), materials.woodDark);
    post.position.set(px, deckY + (awningY - deckY) * 0.5, frontZ + depth - 0.18);
    post.castShadow = true;
    g.add(post);
  }

  // Porch hanging lantern
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), materials.lanternGlow);
  lantern.position.set(0, awningY - 0.52, frontZ + depth - 0.4);
  g.add(lantern);
}

function addSignBoard(
  g: THREE.Group,
  title: string,
  subtitle: string | undefined,
  w: number,
  h: number,
  y: number,
  z: number,
  materials: FrontierMaterials,
  bg = '#2c221a',
  fg = '#e8d9be'
) {
  const signMat = materials.createSignMaterial(title, subtitle, bg, fg);
  const backing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.2), materials.woodDark);
  backing.position.set(0, y, z);
  g.add(backing);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat);
  face.position.set(0, y, z + 0.12);
  g.add(face);
}

function addChimney(
  g: THREE.Group,
  x: number,
  baseY: number,
  z: number,
  h: number,
  mat: THREE.Material,
  chimneyList: THREE.Vector3[]
) {
  const isStone = mat === null;
  void isStone;
  const ch = new THREE.Mesh(new THREE.BoxGeometry(1.15, h, 1.15), mat);
  ch.position.set(x, baseY + h * 0.5, z);
  ch.castShadow = true;
  ch.receiveShadow = true;
  g.add(ch);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 1.4), mat);
  cap.position.set(x, baseY + h + 0.12, z);
  g.add(cap);
  const worldPos = new THREE.Vector3(x, baseY + h + 0.35, z);
  g.updateMatrixWorld(true);
  worldPos.applyMatrix4(g.matrixWorld);
  chimneyList.push(worldPos);
}

function buildWesternCommercial(
  fp: BuildingFootprint,
  materials: FrontierMaterials,
  chimneys: THREE.Vector3[]
): THREE.Group {
  const g = new THREE.Group();
  g.name = `Building_${fp.id}`;
  const yBase = fp.targetElevation ?? groundHeightAt(fp.x, fp.z);
  g.position.set(fp.x, yBase, fp.z);
  g.rotation.y = fp.rotation;

  const w = fp.width;
  const d = fp.depth;

  if (fp.id === 'hotel') {
    // Grand Ridge Hotel — 2-story 1926 frontier landmark
    addFoundation(g, w, d, materials.fieldStone, 4.8);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 8.6, d), materials.woodPale);
    body.position.y = 4.3;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Classic stepped false-front parapet
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 2.2, 0.85), materials.woodPale);
    parapet.position.set(0, 9.3, d * 0.5 - 0.15);
    parapet.castShadow = true;
    g.add(parapet);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.55, 1.2), materials.woodDark);
    cornice.position.set(0, 10.5, d * 0.5 - 0.05);
    g.add(cornice);

    addGableRoof(g, w - 0.3, d - 0.5, 8.4, 2.6, materials.shingleRoof, materials.woodPale);
    addPorch(g, w + 0.3, 3.0, d * 0.5, 6, 4.1, materials);

    // Upper balcony deck & railing
    const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.25, 2.7), materials.timberDeck);
    balcDeck.position.set(0, 4.45, d * 0.5 + 1.35);
    g.add(balcDeck);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.16, 0.16), materials.woodDark);
    railTop.position.set(0, 5.45, d * 0.5 + 2.62);
    g.add(railTop);
    for (let i = 0; i < 6; i++) {
      const px = -w * 0.46 + (i / 5) * w * 0.92;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 0.18), materials.woodDark);
      p.position.set(px, 4.95, d * 0.5 + 2.6);
      g.add(p);
    }

    addWindowRow(g, 5, w * 0.78, 6.2, d * 0.5 + 0.02, materials, 1.2, 1.75);
    addWindowRow(g, 4, w * 0.72, 2.25, d * 0.5 + 0.02, materials, 1.2, 1.7);
    addSignBoard(g, 'GRAND RIDGE HOTEL', 'IRON RIDGE · EST. 1908', 9.2, 1.9, 9.25, d * 0.5 + 0.32, materials, '#2b2119', '#ebd9b4');
    addChimney(g, -w * 0.36, 7.6, -d * 0.22, 4.2, materials.fieldStone, chimneys);
    addChimney(g, w * 0.36, 7.6, -d * 0.22, 3.8, materials.fieldStone, chimneys);
  } else if (fp.id === 'saloon') {
    addFoundation(g, w, d, materials.fieldStone, 4.8);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 6.6, d), materials.woodWarm);
    body.position.y = 3.3;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const facade = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 2.4, 0.75), materials.woodWarm);
    facade.position.set(0, 7.4, d * 0.5 - 0.1);
    facade.castShadow = true;
    g.add(facade);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.85, 0.48, 1.05), materials.woodDark);
    crown.position.set(0, 8.75, d * 0.5 - 0.02);
    g.add(crown);

    addGableRoof(g, w - 0.2, d - 0.6, 6.4, 2.1, materials.shingleRoof, materials.woodWarm);
    addPorch(g, w + 0.2, 2.8, d * 0.5, 5, 3.8, materials);
    addWindowRow(g, 3, w * 0.66, 2.2, d * 0.5 + 0.02, materials, 1.4, 1.65);
    addWindowRow(g, 3, w * 0.64, 5.2, d * 0.5 + 0.02, materials, 1.1, 1.4);
    addSignBoard(g, 'SILVERWATER SALOON', 'BILLIARDS & SPIRITS', 7.8, 1.75, 7.35, d * 0.5 + 0.3, materials, '#422019', '#f0d7a8');
    addChimney(g, w * 0.35, 5.8, -d * 0.25, 3.6, materials.fieldStone, chimneys);
  } else if (fp.id === 'general-store') {
    addFoundation(g, w, d, materials.fieldStone, 4.5);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 5.2, d), materials.woodAged);
    body.position.y = 2.6;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 1.8, 0.65), materials.woodAged);
    frontWall.position.set(0, 5.9, d * 0.5 - 0.1);
    g.add(frontWall);
    addGableRoof(g, w - 0.2, d - 0.4, 5.1, 2.2, materials.shingleRoof, materials.woodAged);
    addPorch(g, w + 0.2, 2.5, d * 0.5, 4, 3.55, materials);
    addWindowRow(g, 2, w * 0.62, 2.1, d * 0.5 + 0.02, materials, 2.2, 1.7);
    addSignBoard(g, 'GENERAL STORE', 'DRY GOODS · HARDWARE', 7.4, 1.45, 5.95, d * 0.5 + 0.26, materials, '#243028', '#e6dfcc');
    addChimney(g, -w * 0.34, 4.8, -d * 0.2, 3.2, materials.darkSteel, chimneys);
  } else if (fp.id === 'sheriff') {
    addFoundation(g, w, d, materials.fieldStone, 4.5);
    // Solid dressed fieldstone civic jail/office
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 4.8, d), materials.fieldStone);
    body.position.y = 2.4;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addGableRoof(g, w + 0.1, d + 0.1, 4.75, 2.1, materials.shingleRoof, materials.woodDark);
    addPorch(g, w, 2.1, d * 0.5, 4, 3.45, materials);
    addWindowRow(g, 2, w * 0.6, 2.25, d * 0.5 + 0.02, materials, 1.15, 1.3);
    addSignBoard(g, "SHERIFF'S OFFICE", 'IRON RIDGE COUNTY', 6.4, 1.35, 4.25, d * 0.5 + 0.18, materials, '#1f2329', '#e5ddc8');
    addChimney(g, w * 0.3, 4.6, -d * 0.25, 3.2, materials.fieldStone, chimneys);
  } else if (fp.id === 'blacksmith') {
    addFoundation(g, w, d, materials.fieldStone, 4.8);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 4.9, d), materials.woodDark);
    body.position.set(-w * 0.14, 2.45, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addGableRoof(g, w * 0.72, d, 4.85, 2.4, materials.rustyIron, materials.woodDark);

    // Open side forge lean-to roof
    const shedRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, 0.24, d * 0.88), materials.rustyIron);
    shedRoof.position.set(w * 0.36, 3.4, 0);
    shedRoof.rotation.z = -0.22;
    shedRoof.castShadow = true;
    g.add(shedRoof);
    for (const pz of [-d * 0.38, d * 0.38]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 0.28), materials.woodDark);
      post.position.set(w * 0.48, 1.6, pz);
      post.castShadow = true;
      g.add(post);
    }
    // Forge anvil block
    const anvilBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.85, 8), materials.logWall);
    anvilBase.position.set(w * 0.35, 0.42, 1.4);
    g.add(anvilBase);
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.3), materials.darkSteel);
    anvil.position.set(w * 0.35, 1.0, 1.4);
    g.add(anvil);

    addSignBoard(g, 'BLACKSMITH & FORGE', 'WAGON & IRON WORK', 6.8, 1.3, 4.2, d * 0.5 + 0.18, materials, '#211c19', '#dfcba9');
    addChimney(g, -w * 0.44, 0, -d * 0.1, 8.6, materials.fieldStone, chimneys);
  } else if (fp.id === 'freight-depot') {
    addFoundation(g, w, d, materials.woodDark, 4.8);
    // Elevated freight loading dock platform
    const dock = new THREE.Mesh(new THREE.BoxGeometry(w + 2.2, 1.15, d + 3.2), materials.timberDeck);
    dock.position.set(0, 0.58, 1.0);
    dock.castShadow = true;
    dock.receiveShadow = true;
    g.add(dock);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 5.4, d), materials.woodBarnRed);
    body.position.y = 3.8;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addGableRoof(g, w + 0.4, d + 1.2, 6.45, 2.7, materials.corrugatedIron, materials.woodBarnRed);

    // Sliding freight doors
    for (const dx of [-4.2, 4.2]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.28), materials.woodDark);
      door.position.set(dx, 2.95, d * 0.5 + 0.08);
      g.add(door);
    }
    addSignBoard(g, 'FREIGHT & SUPPLY DEPOT', 'IRON RIDGE HAULING CO.', 8.8, 1.45, 5.65, d * 0.5 + 0.22, materials, '#241e18', '#e6dac1');
  } else if (fp.id === 'livery-barn' || fp.id === 'valley-barn-1') {
    addFoundation(g, w, d, materials.fieldStone, 4.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 5.6, d), materials.woodBarnRed);
    body.position.y = 2.8;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addGableRoof(g, w + 0.3, d + 0.4, 5.55, 3.9, materials.shingleRoof, materials.woodBarnRed);
    // Double barn door
    const door = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.0, 0.24), materials.woodDark);
    door.position.set(0, 2.0, d * 0.5 + 0.08);
    g.add(door);
    // Hayloft door
    const loft = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.24), materials.woodDark);
    loft.position.set(0, 6.1, d * 0.5 + 0.08);
    g.add(loft);
  } else if (fp.id === 'town-gazebo') {
    // Historic octagonal town square bandstand
    addFoundation(g, w * 0.85, d * 0.85, materials.fieldStone, 3.8);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.9, 8), materials.fieldStone);
    base.position.y = 0.45;
    base.receiveShadow = true;
    g.add(base);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.95, 3.95, 0.22, 8), materials.timberDeck);
    deck.position.y = 0.96;
    g.add(deck);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.22), materials.woodPale);
      post.position.set(Math.cos(a) * 3.3, 2.55, Math.sin(a) * 3.3);
      post.castShadow = true;
      g.add(post);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.7, 2.4, 8), materials.shingleRoof);
    roof.position.y = 5.25;
    roof.castShadow = true;
    g.add(roof);
  } else if (fp.id === 'town-water-tower') {
    addFoundation(g, 6.5, 6.5, materials.fieldStone, 4.6);
    for (const sx of [-1.9, 1.9]) {
      for (const sz of [-1.9, 1.9]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.38, 8.6, 0.38), materials.woodDark);
        leg.position.set(sx, 4.3, sz);
        leg.rotation.z = sx > 0 ? 0.06 : -0.06;
        leg.rotation.x = sz > 0 ? -0.06 : 0.06;
        leg.castShadow = true;
        g.add(leg);
      }
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 4.8, 16), materials.woodAged);
    tank.position.y = 10.6;
    tank.castShadow = true;
    g.add(tank);
    // Steel tension hoops
    for (const hy of [8.9, 10.2, 11.4, 12.4]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.07, 6, 18), materials.darkSteel);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      g.add(hoop);
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.95, 1.9, 16), materials.shingleRoof);
    cone.position.y = 13.9;
    cone.castShadow = true;
    g.add(cone);
  } else if (fp.id === 'mine-headframe') {
    // Iconic 1926 Iron Mine A-frame timber headframe tower
    addFoundation(g, w, d, materials.fieldStone, 6.5);
    const towerH = 19;
    const legGeo = new THREE.BoxGeometry(0.62, towerH, 0.62);
    for (const sx of [-3.2, 3.2]) {
      const frontLeg = new THREE.Mesh(legGeo, materials.woodDark);
      frontLeg.position.set(sx, towerH * 0.46, 2.8);
      frontLeg.rotation.x = -0.14;
      frontLeg.castShadow = true;
      g.add(frontLeg);

      const backLeg = new THREE.Mesh(legGeo, materials.woodDark);
      backLeg.position.set(sx, towerH * 0.44, -2.8);
      backLeg.rotation.x = 0.24;
      backLeg.castShadow = true;
      g.add(backLeg);
    }
    // Cross decks & crown sheave platform
    for (const hy of [6, 12, 17.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 4.4), materials.woodAged);
      beam.position.set(0, hy, 0);
      g.add(beam);
    }
    // Steel sheave pulley wheel
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.22, 8, 22), materials.darkSteel);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0, 18.8, 0.6);
    wheel.castShadow = true;
    g.add(wheel);

    // Shaft collar shed
    const shed = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.8, 6.8), materials.rustyIron);
    shed.position.set(0, 2.4, 2.2);
    shed.castShadow = true;
    g.add(shed);
    addSignBoard(g, 'IRON RIDGE SHAFT NO. 4', 'EST. 1912', 6.4, 1.35, 5.2, 5.75, materials, '#2b2019', '#ebd7b5');
  } else if (fp.id === 'mine-ore-tipple') {
    // Stepped wooden ore storage bins & loading trestle
    addFoundation(g, w, d, materials.fieldStone, 6.5);
    const bin = new THREE.Mesh(new THREE.BoxGeometry(w, 7.2, d * 0.72), materials.woodDark);
    bin.position.set(0, 6.8, -0.8);
    bin.castShadow = true;
    bin.receiveShadow = true;
    g.add(bin);
    addGableRoof(g, w + 0.4, d * 0.72, 10.4, 2.5, materials.corrugatedIron, materials.woodDark);
    // Support bents underneath bunker
    for (const bx of [-w * 0.42, -w * 0.14, w * 0.14, w * 0.42]) {
      for (const bz of [-d * 0.34, d * 0.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), materials.woodDark);
        col.position.set(bx, 2.0, bz);
        col.castShadow = true;
        g.add(col);
      }
    }
    // Iron chute spouts
    for (const sx of [-4, 0, 4]) {
      const chute = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 2.6), materials.rustyIron);
      chute.position.set(sx, 4.1, d * 0.32);
      chute.rotation.x = 0.55;
      g.add(chute);
    }
  } else if (fp.id === 'sawmill-hall') {
    // Blackpine Historic Steam Sawmill Hall
    addFoundation(g, w, d, materials.fieldStone, 5.2);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, 1.1, d + 2.0), materials.timberDeck);
    deck.position.y = 0.55;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    // Tall timber columns supporting open-sided saw deck roof
    const colsX = [-w * 0.46, -w * 0.16, w * 0.16, w * 0.46];
    for (const cx of colsX) {
      for (const cz of [-d * 0.44, d * 0.44]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.4, 0.45), materials.woodDark);
        post.position.set(cx, 3.8, cz);
        post.castShadow = true;
        g.add(post);
      }
    }
    // Partial back wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6.0, 0.5), materials.woodAged);
    wall.position.set(0, 3.8, -d * 0.44);
    wall.castShadow = true;
    g.add(wall);

    addGableRoof(g, w + 1.8, d + 1.2, 6.9, 3.2, materials.corrugatedIron, materials.woodAged);
    // Log haul ramp projecting outward
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.4, 3.6), materials.timberDeck);
    ramp.position.set(-w * 0.5 - 4.4, 0.1, 0);
    ramp.rotation.z = 0.14;
    ramp.castShadow = true;
    g.add(ramp);
    // Circular saw hood housing
    const sawHood = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.55, 16), materials.rustyIron);
    sawHood.rotation.x = Math.PI / 2;
    sawHood.position.set(0, 2.6, 0.2);
    g.add(sawHood);
    addSignBoard(g, 'BLACKPINE SAWMILL', 'TIMBER & LUMBER CO.', 8.4, 1.4, 6.4, d * 0.5 + 0.15, materials, '#2c2219', '#e5d4b2');
  } else if (fp.id === 'sawmill-boiler' || fp.id === 'mine-hoist-house' || fp.id === 'mine-machine-shop' || fp.id === 'mine-storage-1') {
    addFoundation(g, w, d, materials.fieldStone, 5.2);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, 5.2, d),
      fp.id === 'mine-storage-1' ? materials.woodAged : materials.rustyIron
    );
    body.position.y = 2.6;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addGableRoof(g, w + 0.2, d + 0.2, 5.15, 2.1, materials.corrugatedIron, materials.woodDark);
    addWindowRow(g, 3, w * 0.65, 2.5, d * 0.5 + 0.02, materials, 1.2, 1.4);
    // Tall riveted iron smokestack for steam boiler / hoist houses
    if (fp.id === 'sawmill-boiler' || fp.id === 'mine-hoist-house') {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 12.5, 12), materials.darkSteel);
      stack.position.set(w * 0.34, 8.8, -d * 0.25);
      stack.castShadow = true;
      g.add(stack);
      const wp = new THREE.Vector3(w * 0.34, 15.2, -d * 0.25);
      g.updateMatrixWorld(true);
      wp.applyMatrix4(g.matrixWorld);
      chimneys.push(wp);
    }
  } else if (fp.id === 'high-pass-overlook') {
    // High Pass Summit stone & timber viewpoint overlook deck
    addFoundation(g, w, d, materials.fieldStone, 8.0);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), materials.timberDeck);
    deck.position.y = 0.4;
    deck.receiveShadow = true;
    g.add(deck);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, 0.2), materials.woodDark);
      rail.position.set(0, 1.5, side * (d * 0.47));
      g.add(rail);
      for (let i = 0; i < 4; i++) {
        const px = -w * 0.44 + (i / 3) * w * 0.88;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.35, 0.24), materials.woodDark);
        post.position.set(px, 0.9, side * (d * 0.47));
        g.add(post);
      }
    }
    // Mountain elevation signpost
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 0.32), materials.woodDark);
    post.position.set(-w * 0.34, 2.0, -d * 0.25);
    g.add(post);
    const sMat = materials.createSignMaterial('HIGH PASS SUMMIT', 'ELEV. 7,840 FT', '#2b231b', '#ece0c7');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.35), sMat);
    sign.position.set(-w * 0.34, 3.2, -d * 0.25 + 0.19);
    g.add(sign);
  } else if (fp.id === 'town-bank') {
    // Iron Ridge Bank & Trust — 2-story 1926 dressed-stone civic landmark
    addFoundation(g, w, d, materials.fieldStone, 5.2);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 8.2, d), materials.fieldStone);
    body.position.y = 4.1;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addCornerTrim(g, w, d, 8.4, materials.creamTrim);

    // Classical front pilasters & pediment parapet
    for (const px of [-w * 0.42, -w * 0.16, w * 0.16, w * 0.42]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.75, 7.6, 0.42), materials.creamTrim);
      pilaster.position.set(px, 4.1, d * 0.5 + 0.12);
      g.add(pilaster);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.72, d + 0.8), materials.creamTrim);
    cornice.position.y = 8.4;
    cornice.castShadow = true;
    g.add(cornice);
    const pediment = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 1.4, 0.7), materials.creamTrim);
    pediment.position.set(0, 9.35, d * 0.5 + 0.05);
    g.add(pediment);

    // Front stone entry steps
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 0.65), materials.graniteRock);
      step.position.set(0, 0.12 + s * 0.22, d * 0.5 + 1.45 - s * 0.52);
      g.add(step);
    }
    addFrontDoor(g, 0, 0.6, d * 0.5, materials, true);
    addWindowRow(g, 4, w * 0.74, 6.0, d * 0.5 + 0.02, materials, 1.2, 1.65);
    addSideWindows(g, w * 0.5, 5.8, [-3, 0, 3], materials);
    addSideWindows(g, -w * 0.5, 5.8, [-3, 0, 3], materials);
    addSignBoard(g, 'IRON RIDGE BANK', 'TRUST & SAVINGS · 1916', 8.2, 1.45, 7.55, d * 0.5 + 0.24, materials, '#22262b', '#e8dcc3');
  } else if (fp.id === 'town-chapel') {
    // Historic 1926 Frontier Timber Chapel with tall belfry steeple & stained glass
    addFoundation(g, w, d, materials.fieldStone, 5.0);
    const nave = new THREE.Mesh(new THREE.BoxGeometry(w, 5.8, d), materials.woodPale);
    nave.position.y = 2.9;
    nave.castShadow = true;
    nave.receiveShadow = true;
    g.add(nave);
    addCornerTrim(g, w, d, 5.9, materials.creamTrim);
    addGableRoof(g, w + 0.3, d + 0.3, 5.75, 4.2, materials.shingleRoof, materials.woodPale);

    // Tall front square bell tower & belfry spire
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 8.8, 4.2), materials.woodPale);
    tower.position.set(0, 5.4, d * 0.5 - 1.6);
    tower.castShadow = true;
    g.add(tower);
    const belfryBase = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 4.6), materials.creamTrim);
    belfryBase.position.set(0, 9.9, d * 0.5 - 1.6);
    g.add(belfryBase);
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1.4, 1.4]) {
        const bp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.5, 0.32), materials.creamTrim);
        bp.position.set(sx, 11.2, d * 0.5 - 1.6 + sz);
        g.add(bp);
      }
    }
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.65, 0.9, 10), materials.rustyIron);
    bell.position.set(0, 11.2, d * 0.5 - 1.6);
    g.add(bell);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.55, 6.2, 4), materials.shingleRoof);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(0, 15.5, d * 0.5 - 1.6);
    spire.castShadow = true;
    g.add(spire);
    // Simple wooden cross finial
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.8, 0.18), materials.creamTrim);
    crossV.position.set(0, 19.3, d * 0.5 - 1.6);
    g.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.18, 0.18), materials.creamTrim);
    crossH.position.set(0, 19.65, d * 0.5 - 1.6);
    g.add(crossH);

    // Tall stained-glass windows along both sides
    for (const sx of [-w * 0.5, w * 0.5]) {
      for (const sz of [-4.2, 0, 4.2]) {
        const sgFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1, 1.3), materials.woodDark);
        sgFrame.position.set(sx, 3.1, sz);
        g.add(sgFrame);
        const sg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.7, 0.95), materials.stainedGlass);
        sg.position.set(sx, 3.1, sz);
        g.add(sg);
      }
    }
    addFrontDoor(g, 0, 0.45, d * 0.5 + 0.45, materials, true);
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 0.6), materials.timberDeck);
      step.position.set(0, 0.11 + s * 0.2, d * 0.5 + 1.8 - s * 0.48);
      g.add(step);
    }
  } else if (fp.id === 'town-apothecary' || fp.id === 'town-barber' || fp.id === 'town-feed-warehouse' || fp.id === 'town-wheelwright') {
    const isWarehouse = fp.id === 'town-feed-warehouse' || fp.id === 'town-wheelwright';
    const wallMat = fp.id === 'town-apothecary'
      ? materials.woodSlate
      : fp.id === 'town-barber'
        ? materials.woodPale
        : fp.id === 'town-wheelwright'
          ? materials.woodDark
          : materials.woodBarnRed;
    const hWall = isWarehouse ? 5.2 : 5.6;
    addFoundation(g, w, d, materials.fieldStone, 4.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, hWall, d), wallMat);
    body.position.y = hWall * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addCornerTrim(g, w, d, hWall, materials.woodDark);
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 1.5, 0.65), wallMat);
    parapet.position.set(0, hWall + 0.65, d * 0.5 - 0.1);
    g.add(parapet);
    addGableRoof(g, w - 0.2, d - 0.4, hWall - 0.05, 2.2, isWarehouse ? materials.corrugatedIron : materials.shingleRoof, wallMat);
    addPorch(g, w + 0.1, 2.4, d * 0.5, 4, 3.65, materials);
    addFrontDoor(g, 0, 0.36, d * 0.5, materials, isWarehouse);
    addWindowRow(g, 2, w * 0.64, 2.15, d * 0.5 + 0.02, materials, 1.5, 1.5, !isWarehouse);
    addSideWindows(g, w * 0.5, 2.2, [-2.2, 2.2], materials);
    addSideWindows(g, -w * 0.5, 2.2, [-2.2, 2.2], materials);

    if (fp.id === 'town-apothecary') {
      addSignBoard(g, 'DOCTOR & APOTHECARY', 'MEDICINE · SUNDRIES', 7.2, 1.3, hWall + 0.72, d * 0.5 + 0.25, materials, '#21302e', '#ebe3cf');
    } else if (fp.id === 'town-barber') {
      addSignBoard(g, 'BARBER SHOP', 'SHAVES & HAIRCUTS', 6.2, 1.25, hWall + 0.72, d * 0.5 + 0.25, materials, '#3d211d', '#f0e2c8');
    } else if (fp.id === 'town-feed-warehouse') {
      addSignBoard(g, 'FEED & GRAIN', 'WHOLESALE SUPPLY', 7.8, 1.35, hWall + 0.72, d * 0.5 + 0.25, materials, '#2b2019', '#e8d8b7');
    } else {
      addSignBoard(g, 'WHEELWRIGHT', 'WAGONS & REPAIR', 7.2, 1.3, hWall + 0.72, d * 0.5 + 0.25, materials, '#241e19', '#e5d3b2');
    }
    addChimney(g, -w * 0.32, hWall - 0.2, -d * 0.2, 3.0, materials.fieldStone, chimneys);
  } else {
    // Authentic 1926 Frontier Cabins, Bunkhouses, Workshops & Expanded Residential Homes
    const isLog = fp.area === 'pinewood-forest' || fp.id.startsWith('valley-cabin');
    const wallMat = isLog
      ? materials.logWall
      : fp.id === 'assay-office' || fp.id === 'post-telegraph'
        ? materials.woodSlate
        : fp.id === 'town-home-8' || fp.id === 'town-home-11'
          ? materials.woodPale
          : fp.id.startsWith('mine-bunk') || fp.id.startsWith('camp-bunk') || fp.id === 'mine-assay-shed' || fp.id === 'camp-repair-shed'
            ? materials.woodAged
            : materials.woodWarm;
    const roofMat = fp.id.startsWith('mine-bunk') || fp.id.startsWith('camp-bunk')
      ? materials.tarRoof
      : fp.id === 'mine-assay-shed' || fp.id === 'camp-repair-shed'
        ? materials.rustyIron
        : materials.shingleRoof;

    const wallH = fp.id === 'camp-cookhouse' || fp.id === 'camp-warehouse' ? 4.4 : 3.65;
    addFoundation(g, w, d, materials.fieldStone, 4.8);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    body.position.y = wallH * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    addCornerTrim(g, w, d, wallH, materials.woodDark);

    addGableRoof(g, w + 0.3, d + 0.3, wallH - 0.05, 2.05, roofMat, wallMat);
    addPorch(g, w * 0.88, 2.0, d * 0.5, 3, wallH - 0.52, materials, 0.28);
    addFrontDoor(g, 0, 0.3, d * 0.5, materials, false);
    addWindowRow(g, 2, w * 0.68, 1.9, d * 0.5 + 0.02, materials, 1.0, 1.15, !isLog);
    addSideWindows(g, w * 0.5, 1.9, [0], materials);
    addSideWindows(g, -w * 0.5, 1.9, [0], materials);

    if (fp.id === 'assay-office' || fp.id === 'mine-assay-shed') {
      addSignBoard(g, 'ASSAY OFFICE', 'ORE SAMPLES', 5.2, 1.1, wallH + 0.28, d * 0.5 + 0.2, materials);
    } else if (fp.id === 'post-telegraph') {
      addSignBoard(g, 'POST & TELEGRAPH', 'U.S. MAIL', 5.6, 1.1, wallH + 0.28, d * 0.5 + 0.2, materials);
    } else if (fp.id === 'camp-cookhouse') {
      addSignBoard(g, 'MESS HALL', 'BLACKPINE CAMP', 6.0, 1.15, wallH + 0.2, d * 0.5 + 0.2, materials);
    } else if (fp.id === 'camp-repair-shed') {
      addSignBoard(g, 'GEAR & REPAIR', 'LOGGING WORKS', 5.6, 1.1, wallH + 0.28, d * 0.5 + 0.2, materials);
    }

    addChimney(g, w * 0.3, wallH, -d * 0.2, 2.9, isLog ? materials.fieldStone : materials.darkSteel, chimneys);
  }

  return g;
}

function buildMinePortal(
  portal: { x: number; z: number; yaw: number; label: string },
  materials: FrontierMaterials
): THREE.Group {
  const g = new THREE.Group();
  g.name = `MinePortal_${portal.label}`;
  const y = groundHeightAt(portal.x, portal.z);
  g.position.set(portal.x, y, portal.z);
  g.rotation.y = portal.yaw;

  // Deep timber-cribbed dark tunnel portal cut into the mountain cliff
  const darkMat = new THREE.MeshBasicMaterial({ color: '#0b0c0e' });
  const backing = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.4, 5.5), darkMat);
  backing.position.set(0, 2.2, -2.5);
  g.add(backing);

  // Heavy creosote timber portal frame posts & lintel
  for (const sx of [-2.4, 2.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.4, 0.85), materials.woodDark);
    post.position.set(sx, 2.4, 0.2);
    post.castShadow = true;
    g.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.72, 1.05), materials.woodDark);
  lintel.position.set(0, 5.0, 0.2);
  lintel.castShadow = true;
  g.add(lintel);

  // Stone retaining wing walls flanking portal
  for (const sx of [-4.2, 4.2]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.8, 2.2), materials.fieldStone);
    wing.position.set(sx, 1.8, -0.6);
    wing.rotation.y = sx > 0 ? -0.35 : 0.35;
    wing.castShadow = true;
    wing.receiveShadow = true;
    g.add(wing);
  }

  // Hanging warning lantern
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.38), materials.lanternGlow);
  lantern.position.set(2.0, 4.15, 0.75);
  g.add(lantern);

  addSignBoard(g, portal.label, 'DANGER · KEEP OUT', 5.2, 1.15, 5.9, 0.55, materials, '#2d1c15', '#ebd5b2');

  return g;
}

export function buildAllStructures(materials: FrontierMaterials): BuildingsResult {
  const group = new THREE.Group();
  group.name = 'IronRidge_Structures';
  const chimneyPositions: THREE.Vector3[] = [];

  for (const fp of BUILDING_FOOTPRINTS) {
    const building = buildWesternCommercial(fp, materials, chimneyPositions);
    group.add(building);
  }

  for (const portal of MINING_PORTALS) {
    group.add(buildMinePortal(portal, materials));
  }

  return {
    group,
    buildingsCount: BUILDING_FOOTPRINTS.length + MINING_PORTALS.length,
    chimneyPositions,
    dispose: () => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    },
  };
}
