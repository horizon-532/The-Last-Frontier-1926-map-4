import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildIronRidgeAtmosphere } from './atmosphere';
import { buildAllStructures } from './buildings';
import { IRON_RIDGE_AREAS, LIGHTING_PRESETS } from './geography';
import { groundHeightAt } from './heightfield';
import { mulberry32 } from './math';
import { buildMountainFormations } from './mountains';
import { buildEnvironmentalProps } from './props';
import { buildRoadsAndBridges } from './roads';
import { buildIronRidgeTerrain } from './terrain';
import { createFrontierMaterials } from './textures';
import { IronRidgeAreaId, LightingPresetId, ScenePerformanceStats } from './types';
import { buildIronRidgeVegetation } from './vegetation';
import { buildSilverwaterSystem } from './water';

export interface IronRidgeSceneController {
  readonly setAreaPreset: (id: IronRidgeAreaId) => void;
  readonly setLightingPreset: (id: LightingPresetId) => void;
  readonly resetCamera: () => void;
  readonly getStats: () => ScenePerformanceStats;
  readonly dispose: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Sky dome, volumetric clouds, high stratus & sunbeams moved to ./atmosphere.ts

function createSoftCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(220,232,240,0.45)');
  g.addColorStop(0.5, 'rgba(205,220,232,0.18)');
  g.addColorStop(1, 'rgba(205,220,232,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function mountIronRidgeScene(
  container: HTMLElement,
  onContextLost: () => void,
  onReady: (stats: ScenePerformanceStats) => void
): IronRidgeSceneController {
  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING_PRESETS.morning.exposure;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LIGHTING_PRESETS.morning.fogColor);
  const fog = new THREE.FogExp2(LIGHTING_PRESETS.morning.fogColor, LIGHTING_PRESETS.morning.fogDensity);
  scene.fog = fog;

  // Procedural studio PMREM environment so iron/steel/water/glass read realistically
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    48,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    1.2,
    3600
  );
  const initialPreset = IRON_RIDGE_AREAS[0];
  camera.position.set(...initialPreset.position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...initialPreset.target);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.055;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 18;
  controls.maxDistance = 1120;
  controls.panSpeed = 1.1;
  controls.update();

  // Atmospheric Scattering Sky, High Stratus, Volumetric Clouds & Sunbeams
  const atmosphere = buildIronRidgeAtmosphere(LIGHTING_PRESETS.morning);
  scene.add(atmosphere.group);

  // Balanced outdoor lighting rig
  const sunLight = new THREE.DirectionalLight(
    LIGHTING_PRESETS.morning.sunColor,
    LIGHTING_PRESETS.morning.sunIntensity
  );
  sunLight.position.set(...LIGHTING_PRESETS.morning.sunPosition);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(2048, 2048);
    const d = 620;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 60;
    sunLight.shadow.camera.far = 1600;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.65;
  }
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(
    LIGHTING_PRESETS.morning.fillColor,
    LIGHTING_PRESETS.morning.fillIntensity
  );
  fillLight.position.set(-460, 260, -340);
  scene.add(fillLight);

  const hemiLight = new THREE.HemisphereLight(
    LIGHTING_PRESETS.morning.hemiSky,
    LIGHTING_PRESETS.morning.hemiGround,
    LIGHTING_PRESETS.morning.hemiIntensity
  );
  scene.add(hemiLight);

  // Build world modules
  const materials = createFrontierMaterials(renderer);
  const terrain = buildIronRidgeTerrain(materials);
  scene.add(terrain.group);

  const mountainFormations = buildMountainFormations(materials);
  scene.add(mountainFormations.group);

  const water = buildSilverwaterSystem();
  scene.add(water.group);

  const roads = buildRoadsAndBridges(materials);
  scene.add(roads.group);

  const structures = buildAllStructures(materials);
  scene.add(structures.group);

  const vegetation = buildIronRidgeVegetation(materials);
  scene.add(vegetation.group);

  const props = buildEnvironmentalProps(materials);
  scene.add(props.group);

  // Subtle drifting valley mist ribbons (Frostfall Valley, River Gorge, High Pass flanks)
  const mistTex = createSoftCloudTexture();
  const mistGroup = new THREE.Group();
  mistGroup.name = 'IronRidge_ValleyMist';
  const mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseZ: number; phase: number; baseOpacity: number }> = [];
  const rand = mulberry32(808);
  const mistAnchors: Array<[number, number, number, number]> = [
    [155, 36, 330, 175],
    [108, 40, 240, 140],
    [65, 42, 48, 160],
    [-20, 58, -190, 150],
    [-245, 58, 455, 170],
    [180, 118, -335, 180],
    [-190, 130, -470, 220],
    [420, 128, -310, 170],
    [325, 46, 290, 120],
    [-390, 62, 345, 140],
  ];
  for (const [mx, my, mz, sc] of mistAnchors) {
    const mMat = new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: LIGHTING_PRESETS.morning.mistOpacity,
      depthWrite: false,
      fog: true,
    });
    const sp = new THREE.Sprite(mMat);
    sp.position.set(mx, my, mz);
    sp.scale.set(sc * 1.65, sc * 0.42, 1);
    mistGroup.add(sp);
    mistSprites.push({
      sprite: sp,
      baseX: mx,
      baseZ: mz,
      phase: rand() * Math.PI * 2,
      baseOpacity: 0.72 + rand() * 0.35,
    });
  }
  scene.add(mistGroup);

  // Rising chimney smoke wisps above town cabins, blacksmith, sawmill boiler & mine hoist
  const smokeSprites: Array<{ sprite: THREE.Sprite; origin: THREE.Vector3; phase: number; speed: number }> = [];
  const smokeMatPool: THREE.SpriteMaterial[] = [];
  structures.chimneyPositions.slice(0, 18).forEach((origin, idx) => {
    for (let k = 0; k < 3; k++) {
      const sm = new THREE.SpriteMaterial({
        map: mistTex,
        color: '#d8d6d2',
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });
      smokeMatPool.push(sm);
      const sp = new THREE.Sprite(sm);
      sp.position.copy(origin);
      scene.add(sp);
      smokeSprites.push({
        sprite: sp,
        origin: origin.clone(),
        phase: (idx * 0.37 + k / 3) % 1,
        speed: 0.14 + (idx % 3) * 0.03,
      });
    }
  });

  // Apply lighting preset helper
  let currentMistFactor = LIGHTING_PRESETS.morning.mistOpacity;
  let currentCloudShadow = 0.24;
  const applyLighting = (id: LightingPresetId) => {
    const cfg = LIGHTING_PRESETS[id];
    atmosphere.applyPreset(cfg);
    water.applySkyTint(cfg.skyHorizon, cfg.sunColor);

    scene.background = new THREE.Color(cfg.fogColor);
    fog.color.set(cfg.fogColor);
    fog.density = cfg.fogDensity;

    sunLight.color.set(cfg.sunColor);
    sunLight.intensity = cfg.sunIntensity;
    sunLight.position.set(...cfg.sunPosition);

    fillLight.color.set(cfg.fillColor);
    fillLight.intensity = cfg.fillIntensity;

    hemiLight.color.set(cfg.hemiSky);
    hemiLight.groundColor.set(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiIntensity;

    renderer.toneMappingExposure = cfg.exposure;
    currentMistFactor = cfg.mistOpacity;
    currentCloudShadow = id === 'overcast' ? 0.14 : id === 'dusk' ? 0.12 : id === 'sunset' ? 0.28 : 0.24;
    materials.lanternGlow.emissiveIntensity = cfg.lanternEmissive;
    materials.windowGlass.emissiveIntensity = cfg.windowEmissive;
    materials.stainedGlass.emissiveIntensity = cfg.windowEmissive * 1.1;
  };
  applyLighting('morning');

  // Pre-warm shaders once on hardware GPUs
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const stats: ScenePerformanceStats = {
    coreChunks: terrain.coreChunks,
    treeInstances: vegetation.treeInstances,
    rockInstances: vegetation.rockInstances,
    buildingsCount: structures.buildingsCount,
    bridgesCount: roads.bridgesCount,
    roadSegments: roads.roadSegments,
    trianglesEstimate: terrain.trianglesEstimate,
  };
  onReady(stats);

  // Camera transition state (smoothly damped; canceled immediately on user control start)
  let transitionActive = false;
  const targetCamPos = new THREE.Vector3(...initialPreset.position);
  const targetLookAt = new THREE.Vector3(...initialPreset.target);

  const onControlsStart = () => {
    transitionActive = false;
  };
  controls.addEventListener('start', onControlsStart);

  // Smooth keyboard aerial free-roam (WASD / Arrows / Q / E / Shift)
  const keys = new Set<string>();
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const onResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const onLost = (e: Event) => {
    e.preventDefault();
    onContextLost();
  };
  renderer.domElement.addEventListener('webglcontextlost', onLost);

  // Reusable module-scope math helpers (zero GC in render loop)
  const _forward = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _move = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  let frameId = 0;
  let disposed = false;
  let lastTime = performance.now();
  const startTime = lastTime;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 90);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const elapsed = (now - startTime) / 1000;

    // Animated atmosphere, clouds, terrain cloud shadows, water & waterfalls
    atmosphere.update(elapsed);
    terrain.update(elapsed, currentCloudShadow);
    water.update(elapsed);

    // Subtle valley fog drift
    for (const m of mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(elapsed * 0.08 + m.phase) * 24;
      m.sprite.position.z = m.baseZ + Math.cos(elapsed * 0.06 + m.phase) * 14;
      (m.sprite.material as THREE.SpriteMaterial).opacity = currentMistFactor * m.baseOpacity;
    }

    // Gentle rising chimney smoke wisps
    for (const sm of smokeSprites) {
      const cyc = (elapsed * sm.speed + sm.phase) % 1;
      sm.sprite.position.set(
        sm.origin.x + cyc * 9.5 + Math.sin(elapsed * 0.7 + sm.phase * 6) * 1.4,
        sm.origin.y + cyc * 17.5,
        sm.origin.z + cyc * 3.8
      );
      const sc = 1.6 + cyc * 6.5;
      sm.sprite.scale.set(sc, sc * 0.85, 1);
      (sm.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(cyc * Math.PI) * 0.24;
    }

    // Keyboard aerial free-roam
    if (keys.size > 0) {
      const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 190 : 88) * dt;
      camera.getWorldDirection(_forward);
      _forward.y = 0;
      _forward.normalize();
      _right.crossVectors(_forward, _up).normalize();
      _move.set(0, 0, 0);
      if (keys.has('KeyW') || keys.has('ArrowUp')) _move.add(_forward);
      if (keys.has('KeyS') || keys.has('ArrowDown')) _move.sub(_forward);
      if (keys.has('KeyD') || keys.has('ArrowRight')) _move.add(_right);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) _move.sub(_right);
      if (keys.has('KeyE')) _move.y += 1;
      if (keys.has('KeyQ')) _move.y -= 1;

      if (_move.lengthSq() > 0) {
        transitionActive = false;
        _move.normalize().multiplyScalar(speed);
        camera.position.add(_move);
        controls.target.add(_move);
      }
    }

    // Smooth camera preset damping
    if (transitionActive) {
      const lambda = 4.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, lambda, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookAt.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookAt.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookAt.z, lambda, dt);
      if (
        camera.position.distanceTo(targetCamPos) < 0.8 &&
        controls.target.distanceTo(targetLookAt) < 0.8
      ) {
        transitionActive = false;
      }
    }

    // Keep camera safely above the mountain terrain
    const minCamY = groundHeightAt(camera.position.x, camera.position.z) + 5.5;
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
    }

    controls.update();
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  tick();

  return {
    setAreaPreset: (id: IronRidgeAreaId) => {
      const preset = IRON_RIDGE_AREAS.find((p) => p.id === id);
      if (!preset) return;
      targetCamPos.set(...preset.position);
      targetLookAt.set(...preset.target);
      transitionActive = true;
    },
    setLightingPreset: applyLighting,
    resetCamera: () => {
      targetCamPos.set(...initialPreset.position);
      targetLookAt.set(...initialPreset.target);
      transitionActive = true;
    },
    getStats: () => stats,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      terrain.dispose();
      mountainFormations.dispose();
      water.dispose();
      roads.dispose();
      structures.dispose();
      vegetation.dispose();
      props.dispose();
      materials.disposeAll();
      atmosphere.dispose();
      mistTex.dispose();
      mistSprites.forEach((m) => (m.sprite.material as THREE.Material).dispose());
      smokeMatPool.forEach((m) => m.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
