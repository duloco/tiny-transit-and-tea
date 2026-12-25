import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import './style.css';
import { IsoCamera } from './core/IsoCamera';
import { Atmosphere, type TimePreset } from './systems/Atmosphere';
import { AudioSystem } from './systems/AudioSystem';
import { CozyScore, POSTCARDS } from './systems/CozyScore';
import { SaveSystem } from './systems/SaveSystem';
import { DioramaScene } from './world/DioramaScene';
import { TREE_VARIANTS, generateTreeThumbnails } from './world/TreeAssets';
import {
  DESERT_FLORA_VARIANTS,
  generateDesertFloraThumbnails,
  type DesertFloraVariant,
} from './world/DesertFloraAssets';
import {
  ANIMATED_PROP_VARIANTS,
  generateAnimatedPropThumbnails,
  type AnimatedPropVariant,
} from './world/AnimatedPropAssets';
import { LAMP_VARIANTS, generateLampThumbnails } from './world/LampAssets';
import { DETAIL_VARIANTS, generateDetailThumbnails, type DetailVariant } from './world/DetailAssets';
import { STRUCTURE_VARIANTS, generateStructureThumbnails } from './world/StationAssets';
import { randomSeedString } from './world/MapGenerator';

type ObjectSubCategory = 'trees' | 'desert' | 'lamps' | 'details';

type ToolMode =
  | 'inspect'
  | 'track'
  | 'road'
  | 'road_bridge'
  | 'road_ramp'
  | 'tunnel'
  | 'portal'
  | 'cottage'
  | 'tea_house'
  | 'bakery'
  | 'greenhouse'
  | 'observatory'
  | 'train_station'
  | 'adobe_house'
  | 'oasis_tent'
  | 'spice_market'
  | 'wind_tower'
  | 'sandstone_station'
  | 'tree'
  | 'tree_blossom'
  | 'tree_pine'
  | 'tree_oak'
  | 'tree_willow'
  | 'tree_cypress'
  | DesertFloraVariant
  | AnimatedPropVariant
  | 'lantern'
  | 'lantern_iron'
  | 'lantern_garden'
  | 'lantern_harbor'
  | DetailVariant
  | 'terrain_up'
  | 'terrain_down'
  | 'terrain_ramp'
  | 'terrain_water'
  | 'terrain_grass'
  | 'terrain_stream'
  | 'bridge_flat'
  | 'bridge_overpass'
  | 'bridge_ramp'
  | 'erase';

type CategoryKey = 'rails' | 'roads' | 'objects' | 'structures' | 'terrain';

const container = document.getElementById('app');
if (!container) {
  throw new Error('Elemento #app não encontrado.');
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const isoCamera = new IsoCamera(window.innerWidth / window.innerHeight, renderer.domElement);
const cineCamera = new THREE.PerspectiveCamera(
  48,
  window.innerWidth / window.innerHeight,
  0.08,
  120,
);
const cinePos = new THREE.Vector3();
const cineLook = new THREE.Vector3();
const cineDesiredPos = new THREE.Vector3();
const cineDesiredLook = new THREE.Vector3();
const cineRight = new THREE.Vector3();
const cineSmoothForward = new THREE.Vector3(0, 0, 1);
const worldUp = new THREE.Vector3(0, 1, 0);
let cineMode = false;
let cineTarget: 'train' | 'car' = 'train';
let cineSide: 1 | -1 = 1;
let cineYawOffset = 0; // 0 = right side, PI = left side; user drag orbits freely
let cinePitch = 0.44; // radians above horizon (clamped so it never clips under terrain)
let cineDistance = 2.85;
let cineDragging = false;
let cineDragPointerId: number | null = null;
let cineLastX = 0;
let cineLastY = 0;
let cineManualFpv = false;
let cineInitialized = false;
let cineFxEnabled = true;
let cineUiHidden = false;
let trainPaused = false;
const SPEED_STEPS = [0.5, 1, 2, 3] as const;
let trainSpeedMult = 2;

/**
 * Real 3D Depth-based Cozy Optical DoF (no fake horizontal bars!):
 * - Main color pass renders at full MSAA (samples: 4) preserving exact ACESFilmic colors
 * - Lightweight half-res linear view-Z depth pass (with USE_INSTANCING support) gives
 *   exact per-pixel 3D distance, zero WebGL2 DepthTexture/MSAA conflicts
 * - Auto-focus locks onto the active train/car distance every frame
 * - 16-tap Vogel disc with CoC-aware edge weighting keeps sharp silhouettes razor crisp
 *   while distant mountains, background trees and sky melt smoothly into creamy bokeh
 */
const LinearDepthMaterial = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `
    varying float vViewZ;
    void main() {
      vec4 mvPos = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        mvPos = instanceMatrix * mvPos;
      #endif
      mvPos = modelViewMatrix * mvPos;
      vViewZ = -mvPos.z;
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vViewZ;
    void main() {
      gl_FragColor = vec4(vViewZ, 0.0, 0.0, 1.0);
    }
  `,
});

const OpticalDofShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uFocusDist: { value: 3.0 },
    uFocusRange: { value: 1.8 },
    uFarFalloff: { value: 9.0 },
    uNearFalloff: { value: 1.2 },
    uMaxBlur: { value: 5.5 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uTexelSize;
    uniform float uFocusDist;
    uniform float uFocusRange;
    uniform float uFarFalloff;
    uniform float uNearFalloff;
    uniform float uMaxBlur;
    varying vec2 vUv;

    float computeCoc(float dist) {
      float delta = dist - uFocusDist;
      float halfBand = uFocusRange * 0.5;
      if (delta > halfBand) {
        return clamp((delta - halfBand) / max(0.001, uFarFalloff), 0.0, 1.0);
      }
      if (delta < -halfBand) {
        // Softer near-field blur so close tracks/edges stay pleasant
        return clamp((-delta - halfBand) / max(0.001, uNearFalloff), 0.0, 1.0) * 0.65;
      }
      return 0.0;
    }

    void main() {
      float centerDist = texture2D(tDepth, vUv).r;
      float centerCoc = computeCoc(centerDist);
      vec3 centerCol = texture2D(tDiffuse, vUv).rgb;

      if (centerCoc < 0.02 || uMaxBlur < 0.1) {
        gl_FragColor = vec4(centerCol, 1.0);
        return;
      }

      // Smooth cubic ease for natural optical lens transition
      float radiusPx = centerCoc * centerCoc * (3.0 - 2.0 * centerCoc) * uMaxBlur;
      vec2 radiusUv = uTexelSize * radiusPx;

      vec3 sum = centerCol;
      float totalW = 1.0;

      // 16-tap Vogel (golden-angle) disc for smooth circular bokeh with no bar artifacts
      const float GOLDEN = 2.39996323;
      for (int i = 0; i < 16; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / 16.0);
        float a = fi * GOLDEN;
        vec2 off = vec2(cos(a), sin(a)) * r * radiusUv;
        vec2 sUv = clamp(vUv + off, vec2(0.001), vec2(0.999));

        float sDist = texture2D(tDepth, sUv).r;
        float sCoc = computeCoc(sDist);
        // Prevent crisp foreground objects (train, near trees) from bleeding into background blur
        float bleedWeight = sDist < centerDist - 0.15 ? smoothstep(0.0, 0.35, sCoc) : 1.0;
        float w = bleedWeight * (0.45 + 0.55 * sCoc);
        sum += texture2D(tDiffuse, sUv).rgb * w;
        totalW += w;
      }

      gl_FragColor = vec4(sum / max(0.0001, totalW), 1.0);
    }
  `,
};

let cineComposer: EffectComposer | null = null;
let cineDepthTarget: THREE.WebGLRenderTarget | null = null;
let cineDofPass: ShaderPass | null = null;
const depthClearColor = new THREE.Color(120, 120, 120);
const savedClearColor = new THREE.Color();

function ensureCineComposer(): EffectComposer {
  if (cineComposer) return cineComposer;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = renderer.getPixelRatio();
  const rtW = Math.max(1, Math.floor(w * dpr));
  const rtH = Math.max(1, Math.floor(h * dpr));
  const rt = new THREE.WebGLRenderTarget(rtW, rtH, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });

  cineDepthTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(rtW * 0.5)),
    Math.max(1, Math.floor(rtH * 0.5)),
    {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    },
  );

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, cineCamera));

  const dofPass = new ShaderPass(OpticalDofShader);
  dofPass.uniforms.tDepth.value = cineDepthTarget.texture;
  dofPass.uniforms.uTexelSize.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  composer.addPass(dofPass);

  composer.addPass(new OutputPass());

  cineComposer = composer;
  cineDofPass = dofPass;
  return composer;
}

function renderCineDepthPass(): void {
  if (!cineDepthTarget) return;
  const prevTarget = renderer.getRenderTarget();
  const prevOverride = scene.overrideMaterial;
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  renderer.getClearColor(savedClearColor);
  const prevAlpha = renderer.getClearAlpha();

  renderer.shadowMap.autoUpdate = false;
  atmosphere.setDepthPassMode(true);
  scene.overrideMaterial = LinearDepthMaterial;
  renderer.setRenderTarget(cineDepthTarget);
  renderer.setClearColor(depthClearColor, 1);
  renderer.clear();
  renderer.render(scene, cineCamera);

  scene.overrideMaterial = prevOverride;
  atmosphere.setDepthPassMode(false);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(savedClearColor, prevAlpha);
  renderer.shadowMap.autoUpdate = prevShadowAuto;
}
const atmosphere = new Atmosphere(scene);
function isTreeTool(
  tool: ToolMode,
): tool is 'tree' | 'tree_blossom' | 'tree_pine' | 'tree_oak' | 'tree_willow' | 'tree_cypress' {
  return tool === 'tree' || tool.startsWith('tree_');
}

function isLampTool(
  tool: ToolMode,
): tool is 'lantern' | 'lantern_iron' | 'lantern_garden' | 'lantern_harbor' {
  return tool === 'lantern' || tool.startsWith('lantern_');
}

function isDetailTool(tool: ToolMode): tool is DetailVariant {
  return (
    tool === 'bench_rustic' ||
    tool === 'bench_park' ||
    tool === 'bush_moss' ||
    tool === 'flowers_wild' ||
    tool === 'lavender_field' ||
    tool === 'planter_box' ||
    tool === 'rocks_moss' ||
    tool === 'fence_straight' ||
    tool === 'fence_corner' ||
    tool === 'fence_gate' ||
    tool === 'level_crossing' ||
    tool === 'footbridge'
  );
}

function isDesertTool(tool: ToolMode): tool is DesertFloraVariant {
  return tool === 'oasis' || tool === 'cactus' || tool === 'dry_scrub';
}

function isAnimatedTool(tool: ToolMode): tool is AnimatedPropVariant {
  return tool === 'windmill' || tool === 'waterwheel';
}

function isRotatableLampTool(tool: ToolMode): boolean {
  return isLampTool(tool) || isTreeTool(tool) || isDetailTool(tool) || isDesertTool(tool) || isAnimatedTool(tool);
}

const treeThumbs = generateTreeThumbnails(88);
for (const { id } of TREE_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-tree-thumb="${id}"]`);
  if (img && treeThumbs[id]) {
    img.src = treeThumbs[id];
  }
}

const desertThumbs = generateDesertFloraThumbnails(88);
for (const { id } of DESERT_FLORA_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-desert-thumb="${id}"]`);
  if (img && desertThumbs[id]) {
    img.src = desertThumbs[id];
  }
}

const animThumbs = generateAnimatedPropThumbnails(88);
for (const { id } of ANIMATED_PROP_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-anim-thumb="${id}"]`);
  if (img && animThumbs[id]) {
    img.src = animThumbs[id];
  }
}

const lampThumbs = generateLampThumbnails(88);
for (const { id } of LAMP_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-lamp-thumb="${id}"]`);
  if (img && lampThumbs[id]) {
    img.src = lampThumbs[id];
  }
}

const detailThumbs = generateDetailThumbnails(88);
for (const { id } of DETAIL_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-detail-thumb="${id}"]`);
  if (img && detailThumbs[id]) {
    img.src = detailThumbs[id];
  }
}

const structureThumbs = generateStructureThumbnails(96);
for (const { id } of STRUCTURE_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-structure-thumb="${id}"]`);
  if (img && structureThumbs[id]) {
    img.src = structureThumbs[id];
  }
}

const diorama = new DioramaScene(scene);
const audio = new AudioSystem();
const cozy = new CozyScore();
const saveSystem = new SaveSystem();

diorama.onStationStop = () => {
  audio.playWhistle();
};

// Raycasting & interactive tool state
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let activeTool: ToolMode = 'inspect';
let moveTrainMode = false;
let isPainting = false;
let batchChanged = false;
let hoveredTile: ReturnType<DioramaScene['getTileFromObject']> = null;
let hoveredPoint: THREE.Vector3 | null = null;
let lastPaintedTile: ReturnType<DioramaScene['getTileFromObject']> = null;
let bridgeDragLevel: number | null = null;
let trackDragLevel: number | null = null;
let roadBridgeDragLevel: number | null = null;
let roadDragLevel: number | null = null;

const statusHint = document.getElementById('status-hint');
const postcardsBtn = document.getElementById('postcards-btn');
const postcardModal = document.getElementById('postcard-modal');
const postcardList = document.getElementById('postcard-list');
const helpModal = document.getElementById('help-modal');
const settingsModal = document.getElementById('settings-modal');
const currentMapSizeEl = document.getElementById('current-map-size');
const currentSeedWrapEl = document.getElementById('current-seed-wrap');
const currentMapSeedEl = document.getElementById('current-map-seed');
const seedInput = document.getElementById('seed-input') as HTMLInputElement | null;
const seedRandomChk = document.getElementById('seed-random-chk') as HTMLInputElement | null;

function syncSeedInputState(): void {
  const isRandom = seedRandomChk?.checked ?? true;
  if (!seedInput) return;
  seedInput.disabled = isRandom;
  if (isRandom) {
    seedInput.value = randomSeedString();
  }
}
const portalBarEl = document.getElementById('portal-bar');
let activePortalLetter = 'A';
const toastEl = document.getElementById('cozy-toast');
const hudEl = document.querySelector<HTMLElement>('.hud');
const photoBarEl = document.getElementById('photo-bar');
const cineBarEl = document.getElementById('cine-bar');
const cineBrakeBtn = document.getElementById('cine-brake-btn');
const cineSpeedBtn = document.getElementById('cine-speed-btn');
const cineFpvBtn = document.getElementById('cine-fpv-btn');
const cineFxBtn = document.getElementById('cine-fx-btn');
const cineTargetBtn = document.getElementById('cine-target-btn');
const cineNextCarBtn = document.getElementById('cine-next-car-btn');
const cineTimeBtn = document.getElementById('cine-time-btn');
const cineWeatherBtn = document.getElementById('cine-weather-btn');
const secretWalkDot = document.getElementById('secret-walk-dot');
const walkBarEl = document.getElementById('walk-bar');
const walkRespawnBtn = document.getElementById('walk-respawn-btn');
const walkTimeBtn = document.getElementById('walk-time-btn');
const walkWeatherBtn = document.getElementById('walk-weather-btn');
const walkFxBtn = document.getElementById('walk-fx-btn');
const walkHideUiBtn = document.getElementById('walk-hide-ui-btn');
const exitWalkBtn = document.getElementById('exit-walk-btn');

// Easter Egg #2: Free Fly Camera Mode
let walkAwaitSpawn = false;
let walkMode = false;
let walkFxEnabled = true;
let walkUiHidden = false;
let walkSpeedMult = 1.0;
const walkPos = new THREE.Vector3();
const walkFwd = new THREE.Vector3();
const walkRight = new THREE.Vector3();
let walkYaw = 0;
let walkPitch = -0.1;
let walkDragging = false;
let walkDragPointerId: number | null = null;
let walkLastX = 0;
let walkLastY = 0;
const walkKeys = new Set<string>();

const TIME_LABELS: Record<TimePreset, string> = {
  morning: 'Manhã',
  autumn: 'Outono',
  twilight: 'Crepúsculo',
};

function syncCineAtmosphereUI(): void {
  const preset = atmosphere.getPreset();
  for (const btn of [cineTimeBtn, walkTimeBtn]) {
    if (btn) {
      btn.textContent = TIME_LABELS[preset];
      btn.classList.toggle('active', preset !== 'morning');
    }
  }
  const raining = rainToggle?.classList.contains('active') ?? false;
  const wLabel = raining ? 'Chuva' : snowActive ? 'Neve' : 'Limpo';
  for (const btn of [cineWeatherBtn, walkWeatherBtn]) {
    if (btn) {
      btn.textContent = wLabel;
      btn.classList.toggle('active', raining || snowActive);
    }
  }
}

function setWalkAwaitSpawn(enabled: boolean): void {
  walkAwaitSpawn = enabled;
  document.body.classList.toggle('walk-await-spawn', enabled);
  secretWalkDot?.classList.toggle('awaiting-spawn', enabled);
  if (enabled) {
    if (cineMode) setCineMode(false);
    if (photoMode) setPhotoMode(false);
    showToast('Câmera Livre secreta! Clique em qualquer lugar do mapa para entrar...');
  }
}

function syncWalkUI(): void {
  hudEl?.classList.toggle('walk-active', walkMode);
  walkBarEl?.classList.toggle('hidden', !walkMode || walkUiHidden);
  hudEl?.classList.toggle('cine-ui-hidden', walkMode ? walkUiHidden : cineUiHidden);
  cineShowUiBtn?.classList.toggle('hidden', !(walkMode ? walkUiHidden : cineUiHidden));
  walkFxBtn?.classList.toggle('active', walkFxEnabled);
  syncCineAtmosphereUI();
}

function enterWalkModeAt(spawnPoint: THREE.Vector3): void {
  setWalkAwaitSpawn(false);
  if (cineMode) setCineMode(false);
  if (photoMode) setPhotoMode(false);
  walkMode = true;
  walkUiHidden = false;
  walkDragging = false;
  walkDragPointerId = null;
  walkKeys.clear();
  const eyeY = Math.max(spawnPoint.y, diorama.getGroundHeightAt(spawnPoint.x, spawnPoint.z)) + 0.55;
  walkPos.set(spawnPoint.x, eyeY, spawnPoint.z);
  // Look gently toward the center of the diorama on entry
  walkYaw = Math.atan2(-walkPos.x, -walkPos.z);
  walkPitch = -0.08;
  hoveredTile = null;
  diorama.setHoveredTile(null);
  xrayUserEnabled = false;
  syncXRayState();
  diorama.setPortalBadgesVisible(false);
  diorama.setTunnelFpvCutout(false);
  diorama.setLeadCarHidden(false);
  atmosphere.syncCineCamera(true, walkPos);
  isoCamera.setLeftDragPan(false);
  isoCamera.setWheelZoom(false);
  syncWalkUI();
  audio.playSwitch();
  showToast('WASD: Voar · Q/E: Altura · Arraste: Olhar · Scroll: Velocidade · H: UI · Esc: Sair');
}

function exitWalkMode(returnToRespawn = false): void {
  walkMode = false;
  walkUiHidden = false;
  walkDragging = false;
  walkDragPointerId = null;
  walkKeys.clear();
  diorama.setPortalBadgesVisible(!cineMode && !photoMode);
  atmosphere.syncCineCamera(cineMode, cineCamera.position);
  isoCamera.setLeftDragPan(activeTool === 'inspect' || photoMode);
  isoCamera.setWheelZoom(true);
  syncWalkUI();
  if (returnToRespawn) {
    setWalkAwaitSpawn(true);
  }
}

function syncCineTargetUI(): void {
  const isCar = cineTarget === 'car';
  if (cineTargetBtn) {
    cineTargetBtn.textContent = isCar ? 'Carro ↔ Trem' : 'Trem ↔ Carro';
    cineTargetBtn.classList.toggle('active', isCar);
  }
  if (cineNextCarBtn) {
    cineNextCarBtn.style.display = isCar ? '' : 'none';
  }
}

function toggleCineTarget(): void {
  if (cineTarget === 'train') {
    if (!diorama.getCarCinematicState().ready) {
      showToast('Construa estradas com carros ativos para acompanhar!');
      return;
    }
    cineTarget = 'car';
    diorama.setLeadCarHidden(false);
    cineDistance = 1.75;
  } else {
    if (!diorama.getTrainCinematicState().ready) {
      showToast('Coloque um trilho para acompanhar o trem!');
      return;
    }
    cineTarget = 'train';
    diorama.setFollowedCarHidden(false);
    cineDistance = 2.85;
  }
  cineInitialized = false;
  syncCineTargetUI();
}
const cineHideUiBtn = document.getElementById('cine-hide-ui-btn');
const cineShowUiBtn = document.getElementById('cine-show-ui-btn');
const xrayToggleBtn = document.getElementById('xray-toggle');
let photoMode = false;
let xrayUserEnabled = false;
let xrayLevel = 1;
let buildLevelLock: number | null = null;
let toastTimer: number | undefined;

function syncXRayState(): void {
  const active = !photoMode && xrayUserEnabled;
  diorama.setTunnelXRay(active, xrayLevel);
  diorama.setBuildLevelLock(photoMode ? null : buildLevelLock);
  xrayToggleBtn?.classList.toggle('active', xrayUserEnabled);
  document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) => {
    const val = b.dataset.level;
    const isActive =
      val === 'auto' ? buildLevelLock === null : buildLevelLock !== null && Number(val) === buildLevelLock;
    b.classList.toggle('active', isActive);
  });
}

function setPhotoMode(enabled: boolean): void {
  if (enabled && cineMode) setCineMode(false);
  photoMode = enabled;
  diorama.setPortalBadgesVisible(!cineMode && !photoMode);
  hudEl?.classList.toggle('hidden', enabled);
  photoBarEl?.classList.toggle('hidden', !enabled);
  syncXRayState();
  if (enabled) {
    hoveredTile = null;
    diorama.setHoveredTile(null);
    isoCamera.setLeftDragPan(true);
  } else {
    isoCamera.setLeftDragPan(activeTool === 'inspect');
  }
}

function setCineUiHidden(hidden: boolean): void {
  if (walkMode) {
    walkUiHidden = hidden;
    syncWalkUI();
    return;
  }
  cineUiHidden = hidden && cineMode;
  hudEl?.classList.toggle('cine-ui-hidden', cineUiHidden);
  cineBarEl?.classList.toggle('hidden', !cineMode || cineUiHidden);
  cineShowUiBtn?.classList.toggle('hidden', !cineUiHidden);
}

function syncTrainPauseUI(paused: boolean): void {
  trainPaused = paused;
  if (trainToggle) {
    trainToggle.textContent = paused ? 'Trem: Pausa' : 'Trem: On';
    trainToggle.classList.toggle('active', !paused);
  }
  if (cineBrakeBtn) {
    cineBrakeBtn.textContent = paused ? 'Continuar' : 'Frear';
    cineBrakeBtn.classList.toggle('active', paused);
  }
}

function setTrainSpeed(mult: number, save = true): void {
  trainSpeedMult = mult;
  diorama.setTrainSpeedMultiplier(mult);
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.speed) === mult);
  });
  if (cineSpeedBtn) {
    cineSpeedBtn.textContent = `${mult}x`;
  }
  if (save) {
    refreshProgressAndSave();
  }
}

function setCineMode(enabled: boolean): void {
  if (enabled) {
    if (walkMode) exitWalkMode(false);
    if (walkAwaitSpawn) setWalkAwaitSpawn(false);
    const trainReady = diorama.getTrainCinematicState().ready;
    const carReady = diorama.getCarCinematicState().ready;
    if (!trainReady && !carReady) {
      showToast('Coloque um trilho ou estrada com carros para usar a câmera!');
      return;
    }
    if (cineTarget === 'train' && !trainReady) cineTarget = 'car';
    else if (cineTarget === 'car' && !carReady) cineTarget = 'train';
    if (photoMode) setPhotoMode(false);
  }
  cineMode = enabled;
  diorama.setPortalBadgesVisible(!cineMode && !photoMode);
  atmosphere.syncCineCamera(cineMode, cineCamera.position);
  cineInitialized = false;
  hudEl?.classList.toggle('cine-active', enabled);
  setCineUiHidden(false);
  syncCineTargetUI();
  syncCineAtmosphereUI();
  diorama.setTrainHeadlamp(atmosphere.getPreset() !== 'morning');
  if (enabled) {
    hoveredTile = null;
    diorama.setHoveredTile(null);
    xrayUserEnabled = false;
    syncXRayState();
    syncTrainPauseUI(trainPaused);
    cineYawOffset = cineSide === 1 ? 0 : Math.PI;
    cinePitch = 0.44;
    cineDistance = cineTarget === 'car' ? 1.75 : 2.85;
    isoCamera.setLeftDragPan(false);
    isoCamera.setWheelZoom(false);
    showToast('Arraste: Girar · Scroll: Zoom · C: Trem/Carro · H: UI · V/Esc: Sair');
  } else {
    cineDragging = false;
    cineDragPointerId = null;
    cineManualFpv = false;
    cineFpvBtn?.classList.remove('active');
    diorama.setTunnelFpvCutout(false);
    diorama.setLeadCarHidden(false);
    diorama.setFollowedCarHidden(false);
    isoCamera.setLeftDragPan(activeTool === 'inspect');
    isoCamera.setWheelZoom(
      !isRampTool(activeTool) && !isStructureTool(activeTool) && !isRotatableLampTool(activeTool),
    );
  }
}

function takeScreenshot(): void {
  diorama.setHoveredTile(null);
  renderer.render(scene, isoCamera.camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = 'tiny-transit-and-tea.png';
  a.click();
  showToast('Foto salva!');
}

function showToast(msg: string): void {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3200);
}

function renderPostcardModal(): void {
  if (!postcardList) return;
  const unlocked = new Set(cozy.getUnlockedIds());
  postcardList.innerHTML = POSTCARDS.map((card) => {
    const isUnlocked = unlocked.has(card.id);
    return `<div class="postcard ${isUnlocked ? '' : 'locked'}">
      <h3>${isUnlocked ? card.title : 'Cartão Bloqueado'}</h3>
      <div class="sender">${isUnlocked ? `De: ${card.sender}` : 'Dica para desbloquear'}</div>
      <p>${isUnlocked ? card.message : card.hint}</p>
    </div>`;
  }).join('');
}

const darkModeBtn = document.getElementById('dark-mode-btn');
let darkMode = false;

function setDarkMode(enabled: boolean, immediate = false): void {
  darkMode = enabled;
  document.body.classList.toggle('dark-mode', enabled);
  if (darkModeBtn) {
    darkModeBtn.classList.toggle('active', enabled);
    darkModeBtn.setAttribute('aria-pressed', String(enabled));
    const label = darkModeBtn.querySelector('.rail-label');
    if (label) label.textContent = enabled ? 'Claro' : 'Escuro';
  }
  atmosphere.setDarkBackdrop(enabled, immediate);
}

function buildSavePayload() {
  return {
    version: 1 as const,
    snapshot: diorama.getSnapshot(),
    unlockedPostcards: cozy.getUnlockedIds(),
    timePreset: atmosphere.getPreset(),
    rainEnabled: rainToggle?.classList.contains('active') ?? false,
    snowEnabled: snowActive,
    trainSpeedMult,
    muted: audio.isMuted(),
    audioChannels: audio.getChannels(),
    trainStyle: diorama.getTrainStyle(),
    carsEnabled: diorama.getCarsEnabled(),
    darkMode,
  };
}

function syncAudioUI(): void {
  const muted = audio.isMuted();
  const channels = audio.getChannels();
  if (soundToggle) {
    soundToggle.textContent = muted ? 'Som: Off ▾' : 'Som: On ▾';
    soundToggle.classList.toggle('active', !muted);
  }
  document.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach((btn) => {
    const key = btn.dataset.audio;
    if (key === 'master') {
      btn.classList.toggle('active', !muted);
    } else if (key === 'train' || key === 'whistle' || key === 'sfx' || key === 'rain') {
      btn.classList.toggle('active', !muted && channels[key]);
    }
  });
}

function applySavedSettings(data: ReturnType<SaveSystem['load']>): void {
  if (!data) return;
  diorama.loadSnapshot(data.snapshot);
  atmosphere.setTheme(diorama.getTheme());
  atmosphere.setBoardSize(diorama.getGridSize());
  cozy.setUnlockedIds(data.unlockedPostcards ?? []);
  const preset = data.timePreset ?? 'morning';
  atmosphere.setPreset(preset);
  document.querySelectorAll('[data-time]').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.time === preset);
  });
  diorama.setTrainHeadlamp(preset !== 'morning');
  syncCineAtmosphereUI();
  if (typeof data.muted === 'boolean') {
    audio.setMuted(data.muted);
  }
  if (typeof data.carsEnabled === 'boolean') {
    diorama.setCarsEnabled(data.carsEnabled);
    syncCarsUI(data.carsEnabled);
  }
  if (typeof data.darkMode === 'boolean') {
    setDarkMode(data.darkMode, true);
  }
  if (data.audioChannels) {
    audio.setChannels(data.audioChannels);
  }
  syncAudioUI();
  const wantRain = Boolean(data.rainEnabled);
  const wantSnow = Boolean(data.snowEnabled) && !wantRain;
  atmosphere.setRain(wantRain);
  rainToggle?.classList.toggle('active', wantRain);
  audio.setRainEnabled(wantRain);
  snowActive = wantSnow;
  atmosphere.setSnow(wantSnow);
  snowToggle?.classList.toggle('active', wantSnow);
  syncCineAtmosphereUI();

  if (typeof data.trainSpeedMult === 'number' && data.trainSpeedMult > 0) {
    setTrainSpeed(data.trainSpeedMult, false);
  }
  if (data.trainStyle === 'shinkansen' || data.trainStyle === 'steam') {
    diorama.setTrainStyle(data.trainStyle, true);
  }
}

function refreshProgressAndSave(shouldSave = true): void {
  if (shouldSave && diorama.trySpawnTrainOnCompletedLoop()) {
    if (diorama.getTrainStyle() === 'shinkansen') {
      audio.playShinkansenChime();
    } else {
      audio.playChooChoo();
    }
    showToast('Circuito completo! O trenzinho partiu!');
  }
  const stats = {
    ...diorama.getWorldStats(atmosphere.getPreset() === 'twilight'),
    shinkansenActive: diorama.getTrainStyle() === 'shinkansen',
  };
  const newlyUnlocked = cozy.evaluate(stats);

  if (newlyUnlocked.length > 0) {
    showToast(`Novo Postal: "${newlyUnlocked[0].title}"!`);
    renderPostcardModal();
  }
  if (shouldSave) {
    saveSystem.save(buildSavePayload());
  }
}

function paintTrackPath(
  from: NonNullable<typeof hoveredTile>,
  to: NonNullable<typeof hoveredTile>,
  asTunnel: boolean,
): boolean {
  let changed = false;
  let cx = from.gx;
  let cz = from.gz;

  let prevTile: NonNullable<typeof hoveredTile> | null = diorama.getTileAt(cx, cz);
  while (cx !== to.gx || cz !== to.gz) {
    if (Math.abs(to.gx - cx) >= Math.abs(to.gz - cz)) {
      cx += Math.sign(to.gx - cx);
    } else {
      cz += Math.sign(to.gz - cz);
    }
    const stepTile = diorama.getTileAt(cx, cz);
    if (stepTile) {
      const prevState = snapshotDragLevels();
      const beforeLevels = new Set(diorama.getTrackLevelsAt(stepTile.gx, stepTile.gz));
      let stepChanged = false;
      if (asTunnel) {
        if (diorama.placeTunnel(stepTile)) {
          stepChanged = true;
        } else if (prevTile && diorama.openTunnelBetween(prevTile, stepTile)) {
          stepChanged = true;
        }
      } else if (diorama.getBuildLevelLock() !== null) {
        // Explicit build level locked: place track/bridge strictly on that level (never drop underneath!)
        if (diorama.placeTrack(stepTile)) {
          stepChanged = true;
        }
      } else {
        const stepLvl = diorama.getSurfaceLevel(stepTile);
        if (bridgeDragLevel !== null) {
          if (stepLvl === bridgeDragLevel) {
            if (diorama.placeTrack(stepTile)) stepChanged = true;
            bridgeDragLevel = null;
            trackDragLevel = null;
          } else if (stepLvl < bridgeDragLevel) {
            if (diorama.placeBridgeFlat(stepTile, bridgeDragLevel) !== null) {
              stepChanged = true;
            }
          }
        } else {
          const prevLvl =
            trackDragLevel !== null
              ? trackDragLevel
              : prevTile
                ? diorama.getSurfaceLevel(prevTile)
                : null;
          if (
            prevTile &&
            prevLvl !== null &&
            prevLvl - stepLvl >= 2 &&
            diorama.placeBridgeFlat(stepTile, prevLvl) !== null
          ) {
            bridgeDragLevel = prevLvl;
            stepChanged = true;
          } else if (prevTile && diorama.connectTrackRamp(prevTile, stepTile)) {
            trackDragLevel = stepLvl;
            stepChanged = true;
          } else if (diorama.placeTrack(stepTile)) {
            trackDragLevel = stepLvl;
            stepChanged = true;
          }
        }
      }
      if (stepChanged) changed = true;
      recordStrokeStep(stepTile, 'track', beforeLevels, prevState);
      prevTile = stepTile;
    }
  }
  return changed;
}

function applyActiveTool(tile: NonNullable<typeof hoveredTile>): void {
  if (activeTool === 'road' || activeTool === 'road_bridge') {
    const isBridgeTool = activeTool === 'road_bridge';
    const lockedLvl = diorama.getBuildLevelLock();
    if (!isBridgeTool && !lastPaintedTile) {
      roadDragLevel = lockedLvl !== null ? lockedLvl : diorama.getSurfaceLevel(tile);
    }
    const activePlaneLvl =
      lockedLvl !== null
        ? lockedLvl
        : !isBridgeTool && lastPaintedTile
          ? roadBridgeDragLevel ?? (roadDragLevel !== null && roadDragLevel >= 2 ? roadDragLevel : null)
          : null;
    const targetTile =
      activePlaneLvl !== null
        ? diorama.getTileAtRayPlane(raycaster.ray, activePlaneLvl) ?? tile
        : tile;
    let changed = false;
    if (lastPaintedTile && lastPaintedTile.gx === targetTile.gx && lastPaintedTile.gz === targetTile.gz) {
      return; // Same tile during drag — never overwrite an auto-created ramp or bridge back to flat!
    }
    if (lastPaintedTile && (lastPaintedTile.gx !== targetTile.gx || lastPaintedTile.gz !== targetTile.gz)) {
      let cx = lastPaintedTile.gx;
      let cz = lastPaintedTile.gz;
      let prevStep: NonNullable<typeof hoveredTile> = lastPaintedTile;
      while (cx !== targetTile.gx || cz !== targetTile.gz) {
        const dx = targetTile.gx - cx;
        const dz = targetTile.gz - cz;
        if (Math.abs(dx) >= Math.abs(dz)) cx += Math.sign(dx);
        else cz += Math.sign(dz);
        const stepTile = diorama.getTileAt(cx, cz);
        if (stepTile) {
          const prevState = snapshotDragLevels();
          const beforeLevels = new Set(diorama.getRoadLevelsAt(stepTile.gx, stepTile.gz));
          if (isBridgeTool) {
            if (diorama.placeRoadBridge(stepTile)) changed = true;
          } else {
            const stepLvl = diorama.getSurfaceLevel(stepTile);
            if (roadBridgeDragLevel !== null) {
              if (stepLvl === roadBridgeDragLevel) {
                if (diorama.placeRoad(stepTile, prevStep)) changed = true;
                roadBridgeDragLevel = null;
                roadDragLevel = stepLvl;
              } else if (stepLvl < roadBridgeDragLevel) {
                if (diorama.placeRoadBridge(stepTile, roadBridgeDragLevel)) {
                  changed = true;
                }
              }
            } else {
              const prevLvl =
                roadDragLevel !== null ? roadDragLevel : diorama.getSurfaceLevel(prevStep);
              if (
                lockedLvl === null &&
                prevLvl - stepLvl >= 2 &&
                diorama.placeRoadBridge(stepTile, prevLvl)
              ) {
                roadBridgeDragLevel = prevLvl;
                changed = true;
              } else if (diorama.placeRoad(stepTile, prevStep)) {
                roadDragLevel = stepLvl;
                changed = true;
              }
            }
          }
          recordStrokeStep(stepTile, 'road', beforeLevels, prevState);
          prevStep = stepTile;
        }
      }
      lastPaintedTile = targetTile;
    } else {
      const prevState = snapshotDragLevels();
      const beforeLevels = new Set(diorama.getRoadLevelsAt(targetTile.gx, targetTile.gz));
      if (isBridgeTool ? diorama.placeRoadBridge(targetTile) : diorama.placeRoad(targetTile)) {
        changed = true;
      }
      recordStrokeStep(targetTile, 'road', beforeLevels, prevState);
      lastPaintedTile = targetTile;
    }
    if (changed) {
      batchChanged = true;
      audio.playPlaceTrack();
    }
    return;
  }
  if (activeTool === 'road_ramp') {
    if (diorama.placeRoadRamp(tile)) {
      batchChanged = true;
      audio.playPlaceTrack();
    }
    return;
  }
  if (activeTool === 'track' || activeTool === 'tunnel') {
    const asTunnel = activeTool === 'tunnel';
    const lockedLvl = !asTunnel ? diorama.getBuildLevelLock() : null;
    if (!asTunnel && !lastPaintedTile) {
      if (lockedLvl !== null) {
        trackDragLevel = lockedLvl;
      } else {
        // Starting a track click/drag: detect if ray hits an elevated viaduct deck first
        const elevHit = diorama.getElevatedTrackAtRay(raycaster.ray, hoveredPoint);
        if (elevHit) {
          const prevState = snapshotDragLevels();
          trackDragLevel = elevHit.level;
          bridgeDragLevel = elevHit.level;
          lastPaintedTile = elevHit.tile;
          recordStrokeStep(
            elevHit.tile,
            'track',
            new Set(diorama.getTrackLevelsAt(elevHit.tile.gx, elevHit.tile.gz)),
            prevState,
          );
          return;
        }
        trackDragLevel = diorama.getSurfaceLevel(tile);
      }
    }
    const activePlaneLvl =
      lockedLvl !== null
        ? lockedLvl
        : !asTunnel && lastPaintedTile
          ? bridgeDragLevel ?? (trackDragLevel !== null && trackDragLevel >= 2 ? trackDragLevel : null)
          : null;
    const targetTile =
      activePlaneLvl !== null
        ? diorama.getTileAtRayPlane(raycaster.ray, activePlaneLvl) ?? tile
        : tile;
    if (lastPaintedTile && lastPaintedTile.gx === targetTile.gx && lastPaintedTile.gz === targetTile.gz) {
      return; // Same tile during drag — never stamp a ground track underneath an auto-created bridge!
    }
    if (lastPaintedTile && (lastPaintedTile.gx !== targetTile.gx || lastPaintedTile.gz !== targetTile.gz)) {
      if (paintTrackPath(lastPaintedTile, targetTile, asTunnel)) {
        batchChanged = true;
        audio.playPlaceTrack();
        lastPaintedTile = targetTile;
      } else if (!asTunnel) {
        lastPaintedTile = targetTile;
      }
    } else {
      const prevState = snapshotDragLevels();
      const beforeLevels = new Set(diorama.getTrackLevelsAt(targetTile.gx, targetTile.gz));
      const ok = asTunnel
        ? diorama.placeTunnel(targetTile, true, hoveredPoint ?? undefined)
        : diorama.placeTrack(targetTile);
      if (ok) {
        batchChanged = true;
        audio.playPlaceTrack();
      }
      recordStrokeStep(targetTile, 'track', beforeLevels, prevState);
      if (ok || !asTunnel) {
        lastPaintedTile = targetTile;
      }
    }
  } else if (activeTool === 'portal') {
    const res = diorama.setPortalAtTile(tile, activePortalLetter);
    if (res === 'set') {
      batchChanged = true;
      audio.playSwitch();
      showToast(`Portal ${activePortalLetter} posicionado!`);
    } else if (res === 'removed') {
      batchChanged = true;
      audio.playRemove();
      showToast(`Portal ${activePortalLetter} removido`);
    } else {
      showToast('Clique sobre um trilho na borda do mapa.');
    }
  } else if (
    isTreeTool(activeTool) ||
    isDesertTool(activeTool) ||
    isAnimatedTool(activeTool) ||
    isLampTool(activeTool) ||
    isDetailTool(activeTool) ||
    activeTool === 'cottage' ||
    activeTool === 'tea_house' ||
    activeTool === 'bakery' ||
    activeTool === 'greenhouse' ||
    activeTool === 'observatory' ||
    activeTool === 'train_station' ||
    activeTool === 'adobe_house' ||
    activeTool === 'oasis_tent' ||
    activeTool === 'spice_market' ||
    activeTool === 'wind_tower' ||
    activeTool === 'sandstone_station'
  ) {
    if (diorama.placeProp(tile, activeTool, true, undefined, undefined, hoveredPoint)) {
      batchChanged = true;
      audio.playPlaceProp();
    }
  } else if (activeTool === 'terrain_up' || activeTool === 'terrain_down') {
    // On desktop mouse, left-click raises (+1) and short right-click lowers (-1).
    // On touch/mobile, keep each dedicated button doing its own action.
    const delta: 1 | -1 =
      activeTool === 'terrain_down' && lastPointerWasTouch ? -1 : 1;
    if (diorama.sculptTerrain(tile, delta)) {
      batchChanged = true;
      if (delta === 1) audio.playPlaceProp();
      else audio.playRemove();
    }
  } else if (activeTool === 'terrain_stream') {
    const isClick = !lastPaintedTile;
    const res = diorama.paintStream(tile, isClick);
    if (res === 'placed') {
      batchChanged = true;
      audio.playPlaceProp();
    } else if (res === 'cycled') {
      batchChanged = true;
      audio.playPlaceProp();
      showToast(`Margem: ${diorama.getStreamVariantLabel(tile)}`);
    } else if (res === 'blocked_tunnel') {
      showToast('Remova o túnel abaixo antes de criar um riacho aqui.');
    }
  } else if (activeTool === 'terrain_water' || activeTool === 'terrain_grass') {
    const target = activeTool === 'terrain_water' ? 'water' : 'grass';
    if (diorama.paintTerrainKind(tile, target)) {
      batchChanged = true;
      if (target === 'water') audio.playRemove();
      else audio.playPlaceProp();
    }
  } else if (activeTool === 'terrain_ramp') {
    if (diorama.placeManualRamp(tile)) {
      batchChanged = true;
      audio.playPlaceProp();
    }
  } else if (activeTool === 'bridge_flat' || activeTool === 'bridge_overpass') {
    if (!lastPaintedTile) {
      // Starting a drag on an existing bridge/viaduct locks to its level (e.g. +3 stays +3!)
      const existingLvl = diorama.getTopBridgeLevelAt(tile);
      if (existingLvl !== null) {
        bridgeDragLevel = existingLvl;
      }
    }
    if (!lastPaintedTile || lastPaintedTile.gx !== tile.gx || lastPaintedTile.gz !== tile.gz) {
      const prevState = snapshotDragLevels();
      const beforeLevels = new Set(diorama.getTrackLevelsAt(tile.gx, tile.gz));
      const placedLvl =
        activeTool === 'bridge_overpass'
          ? diorama.placeBridgeOverpass(tile, bridgeDragLevel ?? undefined)
          : diorama.placeBridgeFlat(tile, bridgeDragLevel ?? undefined);
      if (placedLvl !== null) {
        bridgeDragLevel = placedLvl;
        batchChanged = true;
        audio.playPlaceTrack();
      }
      recordStrokeStep(tile, 'track', beforeLevels, prevState);
      lastPaintedTile = tile;
    }
  } else if (activeTool === 'bridge_ramp') {
    if (diorama.placeBridgeRamp(tile)) {
      batchChanged = true;
      audio.playPlaceTrack();
    }
  } else if (activeTool === 'erase') {
    if (diorama.removeProp(tile, hoveredPoint, raycaster.ray)) {
      batchChanged = true;
      audio.playRemove();
    }
  }
}

function isStructureTool(
  tool: ToolMode,
): tool is
  | 'cottage'
  | 'tea_house'
  | 'bakery'
  | 'greenhouse'
  | 'observatory'
  | 'train_station'
  | 'adobe_house'
  | 'oasis_tent'
  | 'spice_market'
  | 'wind_tower'
  | 'sandstone_station' {
  return (
    tool === 'cottage' ||
    tool === 'tea_house' ||
    tool === 'bakery' ||
    tool === 'greenhouse' ||
    tool === 'observatory' ||
    tool === 'train_station' ||
    tool === 'adobe_house' ||
    tool === 'oasis_tent' ||
    tool === 'spice_market' ||
    tool === 'wind_tower' ||
    tool === 'sandstone_station'
  );
}

function updateHoveredTile(clientX: number, clientY: number): void {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(pointer, isoCamera.camera);
  if (diorama.isXRayEnabled() || buildLevelLock !== null) {
    const rayHit = diorama.getTileHitFromRay(raycaster.ray);
    hoveredTile = rayHit?.tile ?? null;
    hoveredPoint = rayHit?.point ?? null;
  } else {
    const hits = raycaster.intersectObjects(diorama.getRaycastTargets(), false);
    hoveredTile = hits.length > 0 ? diorama.getTileFromObject(hits[0].object, hits[0].instanceId) : null;
    hoveredPoint = hits.length > 0 ? hits[0].point : null;
  }
  diorama.setHoveredTile(hoveredTile, hoveredPoint);

  if (statusHint) {
    if (activeTool === 'terrain_ramp') {
      statusHint.textContent = `Rampa (${diorama.getRampDirectionLabel()}) · Shift+Scroll ou R: Girar · Clique dir.: Remover`;
    } else if (activeTool === 'road_ramp') {
      statusHint.textContent = `Rampa de Asfalto (${diorama.getRampDirectionLabel()}) · Shift+Scroll ou R: Girar · Clique dir.: Remover`;
    } else if (activeTool === 'road_bridge') {
      statusHint.textContent = 'Ponte de Estrada · Arraste para estender sobre água ou níveis elevados · Clique dir.: Remover';
    } else if (activeTool === 'bridge_ramp') {
      statusHint.textContent = `Rampa de Ponte (${diorama.getRampDirectionLabel()}) · Shift+Scroll ou R: Girar · Clique dir.: Remover`;
    } else if (activeTool === 'bridge_flat' || activeTool === 'bridge_overpass') {
      statusHint.textContent = 'Ponte / Viaduto · 0: Madeira · +1+: Pedra em arco · Arraste para estender · Clique dir.: Remover';
    } else if (activeTool === 'terrain_stream') {
      statusHint.textContent = 'Riacho / Lagoa: arraste para desenhar · Clique simples na borda muda o formato da margem';
    } else if (activeTool === 'terrain_water') {
      statusHint.textContent = 'Pincel Água: arraste sobre tiles de nível 0 (grama/areia) para criar rios e lagos';
    } else if (activeTool === 'terrain_grass') {
      statusHint.textContent = 'Pincel Grama: arraste para transformar água ou elevações em terreno plano nível 0';
    } else if (activeTool === 'portal') {
      statusHint.textContent = `Portal ${activePortalLetter}: clique em um trilho na borda para ligar ${activePortalLetter} ↔ ${activePortalLetter}`;
    } else if (activeTool === 'level_crossing') {
      statusHint.textContent = 'Passagem de Nível: clique sobre um trilho plano (cancelas descem com o trem!)';
    } else if (isLampTool(activeTool) || isDetailTool(activeTool)) {
      statusHint.textContent = `Objeto: ${diorama.getLampDirectionLabel()} · Shift+Scroll/R girar · Clique dir.: Remover`;
    } else if (activeTool === 'oasis') {
      statusHint.textContent = `Oásis (2 tiles · Frente: ${diorama.getStructureDirectionLabel()}) · Shift+Scroll/R: Girar · Clique dir.: Remover`;
    } else if (activeTool === 'waterwheel') {
      statusHint.textContent = `Roda d'Água (sobre água · Frente: ${diorama.getStructureDirectionLabel()}) · Shift+Scroll/R: Girar`;
    } else if (activeTool === 'windmill') {
      statusHint.textContent = `Moinho de Vento (Frente: ${diorama.getStructureDirectionLabel()}) · Shift+Scroll/R: Girar`;
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool) || isDesertTool(activeTool)) {
      statusHint.textContent = `Frente: ${diorama.getStructureDirectionLabel()} · Shift+Scroll ou R: Girar · Clique dir.: Remover`;
    } else if (hoveredTile) {
      const activeLvl = diorama.isXRayEnabled()
        ? diorama.getXRayLevel()
        : diorama.getSurfaceLevel(hoveredTile);
      if (diorama.isTJunction(hoveredTile.gx, hoveredTile.gz, activeLvl)) {
        statusHint.textContent = `Célula (${hoveredTile.gx}, ${hoveredTile.gz}) · Bifurcação (Clique para alternar o Switch)`;
      } else {
        const propLabel = hoveredTile.prop
          ? ` · ${hoveredTile.prop.type}`
          : diorama.isTunnel(hoveredTile.gx, hoveredTile.gz)
            ? ' · túnel'
            : diorama.hasSurfaceTrack(hoveredTile)
              ? ' · trilho'
              : '';
        const lvlTag =
          buildLevelLock !== null
            ? ` · Plano ${buildLevelLock === 1 ? '0' : `+${buildLevelLock - 1}`}`
            : diorama.isXRayEnabled()
              ? ` · Nível ${xrayLevel === 1 ? '0' : `+${xrayLevel - 1}`}`
              : '';
        statusHint.textContent = `Célula (${hoveredTile.gx}, ${hoveredTile.gz}) · ${hoveredTile.kind}${lvlTag}${propLabel} | Q/E: Girar 90°`;
      }
    } else {
      statusHint.textContent = 'WASD/Arrastar: Mover · Scroll: Zoom · Q/E: Girar 90°';
    }
  }
}

let rightDownPos: { x: number; y: number } | null = null;
let leftTerrainDownPos: { x: number; y: number } | null = null;
let lastPointerWasTouch = false;
let pendingTouchTap: {
  x: number;
  y: number;
  tile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>;
  moved: boolean;
} | null = null;
let pendingTouchDragTimer: number | undefined;
let pendingTouchDragTile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>> | null = null;
interface DragLevelState {
  bridgeDragLevel: number | null;
  trackDragLevel: number | null;
  roadBridgeDragLevel: number | null;
  roadDragLevel: number | null;
}
interface StrokeStep {
  tile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>;
  created: { kind: 'track' | 'road'; level: number }[];
  prevState: DragLevelState;
}
const strokeSteps: StrokeStep[] = [];

function snapshotDragLevels(): DragLevelState {
  return {
    bridgeDragLevel,
    trackDragLevel,
    roadBridgeDragLevel,
    roadDragLevel,
  };
}

function isStrokeBacktrackTool(tool: ToolMode): boolean {
  return (
    tool === 'track' ||
    tool === 'tunnel' ||
    tool === 'bridge_flat' ||
    tool === 'bridge_overpass' ||
    tool === 'road' ||
    tool === 'road_bridge'
  );
}

function recordStrokeStep(
  tile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>,
  kind: 'track' | 'road',
  beforeLevels: Set<number>,
  prevState: DragLevelState,
): void {
  const afterLevels =
    kind === 'track'
      ? diorama.getTrackLevelsAt(tile.gx, tile.gz)
      : diorama.getRoadLevelsAt(tile.gx, tile.gz);
  const created = afterLevels
    .filter((lvl) => !beforeLevels.has(lvl))
    .map((level) => ({ kind, level }));
  const top = strokeSteps[strokeSteps.length - 1];
  if (top && top.tile.gx === tile.gx && top.tile.gz === tile.gz) {
    for (const c of created) {
      if (!top.created.some((e) => e.kind === c.kind && e.level === c.level)) {
        top.created.push(c);
      }
    }
    return;
  }
  strokeSteps.push({ tile, created, prevState });
}

function getActiveStrokePlaneLevel(): number | null {
  const lockedLvl = diorama.getBuildLevelLock();
  if (activeTool === 'track') {
    if (lockedLvl !== null) return lockedLvl;
    return bridgeDragLevel ?? (trackDragLevel !== null && trackDragLevel >= 2 ? trackDragLevel : null);
  }
  if (activeTool === 'road') {
    if (lockedLvl !== null) return lockedLvl;
    return roadBridgeDragLevel ?? (roadDragLevel !== null && roadDragLevel >= 2 ? roadDragLevel : null);
  }
  if (activeTool === 'bridge_flat' || activeTool === 'bridge_overpass') {
    return bridgeDragLevel ?? lockedLvl;
  }
  if (activeTool === 'road_bridge') {
    return lockedLvl;
  }
  return null;
}

function tryBacktrackStroke(
  hovered: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>,
): boolean {
  if (!isStrokeBacktrackTool(activeTool) || strokeSteps.length < 2) return false;
  const planeLvl = getActiveStrokePlaneLevel();
  const targetTile =
    planeLvl !== null
      ? diorama.getTileAtRayPlane(raycaster.ray, planeLvl) ?? hovered
      : hovered;
  const prev = strokeSteps[strokeSteps.length - 2];
  if (targetTile.gx !== prev.tile.gx || targetTile.gz !== prev.tile.gz) return false;
  const tip = strokeSteps.pop();
  if (!tip) return false;
  let removedAny = false;
  for (const item of tip.created) {
    if (diorama.removeStrokeNode(tip.tile, item.kind, item.level)) {
      removedAny = true;
    }
  }
  bridgeDragLevel = tip.prevState.bridgeDragLevel;
  trackDragLevel = tip.prevState.trackDragLevel;
  roadBridgeDragLevel = tip.prevState.roadBridgeDragLevel;
  roadDragLevel = tip.prevState.roadDragLevel;
  lastPaintedTile = prev.tile;
  if (removedAny) audio.playRemove();
  return true;
}

function isSingleTapTool(tool: ToolMode): boolean {
  return (
    tool === 'inspect' ||
    tool === 'portal' ||
    isStructureTool(tool) ||
    isTreeTool(tool) ||
    isDesertTool(tool) ||
    isAnimatedTool(tool) ||
    isLampTool(tool) ||
    isDetailTool(tool) ||
    isRampTool(tool) ||
    tool === 'terrain_up' ||
    tool === 'terrain_down'
  );
}

function clearPendingTouch(): void {
  pendingTouchTap = null;
  pendingTouchDragTile = null;
  if (pendingTouchDragTimer !== undefined) {
    window.clearTimeout(pendingTouchDragTimer);
    pendingTouchDragTimer = undefined;
  }
}

function startPaintOnTile(tile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>): void {
  isPainting = true;
  batchChanged = false;
  lastPaintedTile = null;
  strokeSteps.length = 0;
  diorama.beginEditBatch();
  applyActiveTool(tile);
}

function pickEyedropperTool(tile: NonNullable<ReturnType<DioramaScene['getTileFromObject']>>): void {
  const picked = diorama.getEyedropperToolAt(tile);
  if (!picked) return;
  let tool: ToolMode | null = null;
  let category: CategoryKey | null = null;
  if (
    picked === 'track' ||
    picked === 'tunnel' ||
    picked === 'bridge_flat' ||
    picked === 'bridge_ramp'
  ) {
    tool = picked;
    category = 'rails';
  } else if (picked === 'road' || picked === 'road_bridge' || picked === 'road_ramp') {
    tool = picked;
    category = 'roads';
  } else if (picked === 'tree') {
    tool = 'tree_oak';
    category = 'objects';
  } else if (picked === 'lantern') {
    tool = 'lantern_iron';
    category = 'objects';
  } else if (picked.startsWith('tree_') || picked.startsWith('lantern_')) {
    tool = picked as ToolMode;
    category = 'objects';
    openObjectSub = picked.startsWith('tree_') ? 'trees' : 'lamps';
  } else if (isDetailTool(picked as ToolMode)) {
    tool = picked as ToolMode;
    category = 'objects';
    openObjectSub = 'details';
  } else if (isDesertTool(picked as ToolMode)) {
    tool = picked as ToolMode;
    category = 'objects';
    openObjectSub = 'desert';
  } else if (isAnimatedTool(picked as ToolMode)) {
    tool = picked as ToolMode;
    category = 'objects';
    openObjectSub = 'details';
  } else {
    tool = picked as ToolMode;
    category = 'structures';
  }
  if (tool) {
    setOpenCategory(category);
    setActiveTool(tool);
    showToast(`Ferramenta: ${tool}`);
  }
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (walkAwaitSpawn && e.button === 0) {
    updateHoveredTile(e.clientX, e.clientY);
    if (hoveredPoint) {
      enterWalkModeAt(hoveredPoint);
    } else if (hoveredTile) {
      const w = diorama.gridToWorld(hoveredTile.gx, hoveredTile.gz);
      enterWalkModeAt(new THREE.Vector3(w.x, hoveredTile.topY, w.z));
    }
    return;
  }
  if (walkMode) {
    walkDragging = true;
    walkDragPointerId = e.pointerId;
    walkLastX = e.clientX;
    walkLastY = e.clientY;
    return;
  }
  if (cineMode) {
    cineDragging = true;
    cineDragPointerId = e.pointerId;
    cineLastX = e.clientX;
    cineLastY = e.clientY;
    return;
  }
  if (photoMode) return;
  lastPointerWasTouch = e.pointerType === 'touch';
  if (e.button === 2) {
    rightDownPos = { x: e.clientX, y: e.clientY };
    return;
  }
  if (isoCamera.isMultiTouchActive()) {
    clearPendingTouch();
    if (isPainting) {
      diorama.commitEditBatch(batchChanged);
      isPainting = false;
      batchChanged = false;
      lastPaintedTile = null;
      bridgeDragLevel = null;
      trackDragLevel = null;
      roadBridgeDragLevel = null;
      roadDragLevel = null;
      strokeSteps.length = 0;
    }
    return;
  }
  if (e.button === 0 && e.altKey) {
    updateHoveredTile(e.clientX, e.clientY);
    if (hoveredTile) pickEyedropperTool(hoveredTile);
    return;
  }
  if (e.button === 0 && activeTool !== 'inspect') {
    updateHoveredTile(e.clientX, e.clientY);
    if (!hoveredTile) return;

    // Mobile/touch: 1-finger drag pans on single-tap tools; short tap places on pointerup
    if (e.pointerType === 'touch') {
      clearPendingTouch();
      if (isSingleTapTool(activeTool)) {
        pendingTouchTap = { x: e.clientX, y: e.clientY, tile: hoveredTile, moved: false };
        return;
      }
      // For drag-paint tools on touch, briefly wait 80ms so 2-finger pinch/pan never paints accidentally
      const targetTile = hoveredTile;
      pendingTouchDragTile = targetTile;
      pendingTouchDragTimer = window.setTimeout(() => {
        pendingTouchDragTimer = undefined;
        if (!isoCamera.isMultiTouchActive() && pendingTouchDragTile === targetTile) {
          startPaintOnTile(targetTile);
        }
        pendingTouchDragTile = null;
      }, 80);
      return;
    }

    // Allow starting track drag from an existing surface track (e.g. hill -> grass to build a ramp).
    // On an existing tunnel, allow a single click to open an extra portal on a closed exterior side
    // without starting a tunnel drag.
    if (activeTool === 'tunnel' && diorama.isTunnel(hoveredTile.gx, hoveredTile.gz)) {
      diorama.beginEditBatch();
      const opened = diorama.placeTunnel(hoveredTile, true, hoveredPoint ?? undefined);
      if (opened) {
        audio.playPlaceTrack();
      }
      diorama.commitEditBatch(opened);
      return;
    }
    if (activeTool === 'terrain_up' || activeTool === 'terrain_down') {
      // Mirror right-click logic: record down position and sculpt (+1) only on a short click on pointerup
      leftTerrainDownPos = { x: e.clientX, y: e.clientY };
      return;
    }
    startPaintOnTile(hoveredTile);
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (walkMode) {
    if (!walkDragging || (walkDragPointerId !== null && e.pointerId !== walkDragPointerId)) return;
    const dx = e.clientX - walkLastX;
    const dy = e.clientY - walkLastY;
    walkLastX = e.clientX;
    walkLastY = e.clientY;
    walkYaw -= dx * 0.0055;
    walkPitch = THREE.MathUtils.clamp(walkPitch - dy * 0.0045, -1.35, 1.35);
    return;
  }
  if (cineMode) {
    if (!cineDragging || (cineDragPointerId !== null && e.pointerId !== cineDragPointerId)) return;
    const dx = e.clientX - cineLastX;
    const dy = e.clientY - cineLastY;
    cineLastX = e.clientX;
    cineLastY = e.clientY;
    if (cineManualFpv) return;
    cineYawOffset -= dx * 0.0075;
    cinePitch = THREE.MathUtils.clamp(cinePitch + dy * 0.0055, 0.09, 1.18);
    return;
  }
  if (photoMode) return;
  if (isoCamera.isMultiTouchActive()) {
    clearPendingTouch();
    isPainting = false;
    return;
  }
  if (pendingTouchTap) {
    if (Math.hypot(e.clientX - pendingTouchTap.x, e.clientY - pendingTouchTap.y) >= 10) {
      pendingTouchTap.moved = true;
    }
  }
  if (e.pointerType === 'touch' && pendingTouchDragTile && !isPainting) {
    updateHoveredTile(e.clientX, e.clientY);
    if (hoveredTile && (hoveredTile.gx !== pendingTouchDragTile.gx || hoveredTile.gz !== pendingTouchDragTile.gz)) {
      window.clearTimeout(pendingTouchDragTimer);
      pendingTouchDragTimer = undefined;
      const firstTile = pendingTouchDragTile;
      pendingTouchDragTile = null;
      startPaintOnTile(firstTile);
    }
  }
  updateHoveredTile(e.clientX, e.clientY);
  if (isPainting && hoveredTile && activeTool !== 'inspect') {
    // Safe exact-layer backtrack undo during drag (never touches pre-existing pieces)
    if (tryBacktrackStroke(hoveredTile)) {
      return;
    }
    applyActiveTool(hoveredTile);
  }
});

window.addEventListener('pointerup', (e) => {
  if (walkMode && (walkDragPointerId === null || e.pointerId === walkDragPointerId)) {
    walkDragging = false;
    walkDragPointerId = null;
    return;
  }
  if (cineMode && (cineDragPointerId === null || e.pointerId === cineDragPointerId)) {
    cineDragging = false;
    cineDragPointerId = null;
    return;
  }
  // Touch single-tap placement (only if finger didn't drag to pan the camera)
  if (e.pointerType === 'touch' && pendingTouchTap) {
    const tap = pendingTouchTap;
    pendingTouchTap = null;
    if (!tap.moved && !isoCamera.isMultiTouchActive() && activeTool !== 'inspect') {
      diorama.beginEditBatch();
      batchChanged = false;
      applyActiveTool(tap.tile);
      diorama.commitEditBatch(batchChanged);
      if (batchChanged) refreshProgressAndSave();
      batchChanged = false;
    }
  }
  // Touch quick tap on a drag-paint tool (released before 80ms)
  if (e.pointerType === 'touch' && pendingTouchDragTile && !isPainting && !isoCamera.isMultiTouchActive()) {
    const targetTile = pendingTouchDragTile;
    clearPendingTouch();
    if (activeTool === 'tunnel' && diorama.isTunnel(targetTile.gx, targetTile.gz)) {
      diorama.beginEditBatch();
      const opened = diorama.placeTunnel(targetTile, true, hoveredPoint ?? undefined);
      if (opened) audio.playPlaceTrack();
      diorama.commitEditBatch(opened);
    } else {
      startPaintOnTile(targetTile);
      diorama.commitEditBatch(batchChanged);
      if (batchChanged) refreshProgressAndSave();
      isPainting = false;
      batchChanged = false;
      lastPaintedTile = null;
      bridgeDragLevel = null;
      trackDragLevel = null;
      roadBridgeDragLevel = null;
      roadDragLevel = null;
      strokeSteps.length = 0;
    }
  }
  clearPendingTouch();
  // Short left-click on terrain tools raises (+1); left-drag pans the camera without sculpting
  if (e.button === 0 && leftTerrainDownPos && !photoMode) {
    const moved = Math.hypot(
      e.clientX - leftTerrainDownPos.x,
      e.clientY - leftTerrainDownPos.y,
    );
    leftTerrainDownPos = null;
    if (moved < 6 && (activeTool === 'terrain_up' || activeTool === 'terrain_down')) {
      updateHoveredTile(e.clientX, e.clientY);
      if (hoveredTile) {
        diorama.beginEditBatch();
        const raised = diorama.sculptTerrain(hoveredTile, 1);
        diorama.commitEditBatch(raised);
        if (raised) {
          audio.playPlaceProp();
          refreshProgressAndSave();
        }
      }
    }
  }
  // Short right-click deletes the hovered item (right-drag continues panning the camera)
  if (e.button === 2 && rightDownPos && !photoMode) {
    const moved = Math.hypot(e.clientX - rightDownPos.x, e.clientY - rightDownPos.y);
    rightDownPos = null;
    if (moved < 6) {
      updateHoveredTile(e.clientX, e.clientY);
      if (hoveredTile) {
        if (activeTool === 'terrain_up' || activeTool === 'terrain_down') {
          // Short right-click lowers terrain (-1) without conflicting with right-drag pan
          diorama.beginEditBatch();
          const lowered = diorama.sculptTerrain(hoveredTile, -1);
          diorama.commitEditBatch(lowered);
          if (lowered) {
            audio.playRemove();
            refreshProgressAndSave();
          }
        } else {
          diorama.beginEditBatch();
          const removed = diorama.removeProp(hoveredTile, hoveredPoint ?? undefined, raycaster.ray);
          diorama.commitEditBatch(removed);
          if (removed) {
            audio.playRemove();
            refreshProgressAndSave();
          }
        }
      }
    }
  }
  if (isPainting) {
    diorama.commitEditBatch(batchChanged);
    if (batchChanged) refreshProgressAndSave();
  }
  isPainting = false;
  batchChanged = false;
  lastPaintedTile = null;
  bridgeDragLevel = null;
  trackDragLevel = null;
  roadBridgeDragLevel = null;
  roadDragLevel = null;
  strokeSteps.length = 0;
});

renderer.domElement.addEventListener('click', (e) => {
  audio.unlock();
  if (cineMode || photoMode || isoCamera.wasDrag()) return;
  if (activeTool !== 'inspect' && activeTool !== 'track') return;
  updateHoveredTile(e.clientX, e.clientY);
  if (hoveredTile) {
    const activeLvl = diorama.isXRayEnabled()
      ? diorama.getXRayLevel()
      : diorama.getSurfaceLevel(hoveredTile);
    if (moveTrainMode) {
      if (diorama.moveTrainToTile(hoveredTile)) {
        audio.playWhistle();
        showToast('Trem reposicionado!');
        moveTrainMode = false;
        moveTrainBtn?.classList.remove('active');
      } else {
        showToast('Clique sobre um trilho para mover o trem.');
      }
      return;
    }
    if (diorama.isTJunction(hoveredTile.gx, hoveredTile.gz, activeLvl)) {
      diorama.toggleSwitch(hoveredTile.gx, hoveredTile.gz, activeLvl);
      audio.playSwitch();
      refreshProgressAndSave();
    }
  }
});

// HUD button bindings
document.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.time as TimePreset | undefined;
    if (!preset) return;
    document.querySelectorAll('[data-time]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    atmosphere.setPreset(preset);
    syncCineAtmosphereUI();
    diorama.setTrainHeadlamp(preset !== 'morning');
    refreshProgressAndSave();
  });
});

const rainToggle = document.getElementById('rain-toggle');
const snowToggle = document.getElementById('snow-toggle');
let snowActive = false;

function setWeatherMode(mode: 'clear' | 'rain' | 'snow'): void {
  const wantRain = mode === 'rain';
  const wantSnow = mode === 'snow';
  audio.setRainEnabled(wantRain);
  atmosphere.setRain(wantRain);
  rainToggle?.classList.toggle('active', wantRain);
  snowActive = wantSnow;
  atmosphere.setSnow(wantSnow);
  snowToggle?.classList.toggle('active', wantSnow);
  syncCineAtmosphereUI();
  refreshProgressAndSave();
}

rainToggle?.addEventListener('click', () => {
  const active = !(rainToggle.classList.contains('active'));
  setWeatherMode(active ? 'rain' : 'clear');
});

snowToggle?.addEventListener('click', () => {
  setWeatherMode(!snowActive ? 'snow' : 'clear');
});

function cycleDayPreset(): void {
  const order: TimePreset[] = ['morning', 'autumn', 'twilight'];
  const cur = atmosphere.getPreset();
  const next = order[(order.indexOf(cur) + 1) % order.length];
  document.querySelectorAll('[data-time]').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.time === next);
  });
  atmosphere.setPreset(next);
  syncCineAtmosphereUI();
  diorama.setTrainHeadlamp(next !== 'morning');
  refreshProgressAndSave();
}

function cycleWeatherPreset(): void {
  const raining = rainToggle?.classList.contains('active') ?? false;
  const next = !raining && !snowActive ? 'rain' : raining ? 'snow' : 'clear';
  setWeatherMode(next);
}

cineTimeBtn?.addEventListener('click', cycleDayPreset);
cineWeatherBtn?.addEventListener('click', cycleWeatherPreset);
walkTimeBtn?.addEventListener('click', cycleDayPreset);
walkWeatherBtn?.addEventListener('click', cycleWeatherPreset);

secretWalkDot?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (walkMode) {
    exitWalkMode(false);
    return;
  }
  setWalkAwaitSpawn(!walkAwaitSpawn);
});

walkRespawnBtn?.addEventListener('click', () => {
  exitWalkMode(true);
});

walkFxBtn?.addEventListener('click', () => {
  walkFxEnabled = !walkFxEnabled;
  syncWalkUI();
});

walkHideUiBtn?.addEventListener('click', () => {
  setCineUiHidden(true);
});

exitWalkBtn?.addEventListener('click', () => {
  exitWalkMode(false);
});

const soundToggle = document.getElementById('sound-toggle');
const soundSubmenu = document.getElementById('sound-submenu');
soundToggle?.addEventListener('click', () => {
  const isHidden = soundSubmenu?.classList.toggle('hidden') ?? true;
  soundToggle.setAttribute('aria-expanded', String(!isHidden));
});

document.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.audio;
    if (key === 'master') {
      audio.setMuted(!audio.isMuted());
    } else if (key === 'train' || key === 'whistle' || key === 'sfx' || key === 'rain') {
      const current = audio.getChannels()[key];
      if (audio.isMuted() && !current) {
        audio.setMuted(false);
      }
      audio.setChannel(key, !current);
    }
    syncAudioUI();
    refreshProgressAndSave();
  });
});

postcardsBtn?.addEventListener('click', () => {
  renderPostcardModal();
  postcardModal?.classList.remove('hidden');
});

document.getElementById('close-postcards')?.addEventListener('click', () => {
  postcardModal?.classList.add('hidden');
});

postcardModal?.addEventListener('click', (e) => {
  if (e.target === postcardModal) postcardModal.classList.add('hidden');
});

darkModeBtn?.addEventListener('click', () => {
  setDarkMode(!darkMode);
  refreshProgressAndSave();
});

document.getElementById('help-btn')?.addEventListener('click', () => {
  helpModal?.classList.remove('hidden');
});

document.getElementById('close-help')?.addEventListener('click', () => {
  helpModal?.classList.add('hidden');
});

helpModal?.addEventListener('click', (e) => {
  if (e.target === helpModal) helpModal.classList.add('hidden');
});

document.getElementById('export-btn')?.addEventListener('click', () => {
  saveSystem.exportFile(buildSavePayload());
  showToast('Maquete exportada em .json!');
});

const importInput = document.getElementById('import-file') as HTMLInputElement | null;
document.getElementById('import-btn')?.addEventListener('click', () => {
  importInput?.click();
});
importInput?.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  try {
    const data = await saveSystem.importFile(file);
    applySavedSettings(data);
    refreshProgressAndSave();
    showToast('Maquete importada!');
  } catch {
    showToast('Erro ao importar arquivo .json');
  }
  importInput.value = '';
});

function syncSettingsModalInfo(): void {
  if (currentMapSizeEl) {
    const sz = diorama.getGridSize();
    currentMapSizeEl.textContent = `${sz}×${sz}`;
  }
  const activeSeed = diorama.getCurrentSeed();
  if (currentSeedWrapEl && currentMapSeedEl) {
    currentSeedWrapEl.classList.toggle('hidden', !activeSeed);
    currentMapSeedEl.textContent = activeSeed || '—';
  }
  const curTheme = diorama.getTheme();
  document.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) => {
    b.classList.toggle('active', b.dataset.themePick === curTheme);
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const theme = btn.dataset.themePick as 'valley' | 'desert' | undefined;
    if (!theme) return;
    diorama.setTheme(theme);
    atmosphere.setTheme(theme);
    syncSettingsModalInfo();
    refreshProgressAndSave();
    showToast(theme === 'desert' ? 'Tema Deserto aplicado!' : 'Tema Vale Verde aplicado!');
  });
});

document.getElementById('settings-btn')?.addEventListener('click', () => {
  syncSettingsModalInfo();
  if (seedRandomChk?.checked) {
    syncSeedInputState();
  } else if (seedInput && !seedInput.value.trim()) {
    seedInput.value = diorama.getCurrentSeed() || randomSeedString();
  }
  settingsModal?.classList.remove('hidden');
});

seedRandomChk?.addEventListener('change', () => {
  syncSeedInputState();
  if (!seedRandomChk.checked) {
    seedInput?.focus();
    seedInput?.select();
  }
});

document.getElementById('close-settings')?.addEventListener('click', () => {
  settingsModal?.classList.add('hidden');
});

settingsModal?.addEventListener('click', (e) => {
  if (e.target === settingsModal) settingsModal.classList.add('hidden');
});

document.getElementById('reset-default-btn')?.addEventListener('click', () => {
  saveSystem.clear();
  window.location.reload();
});

document.querySelectorAll<HTMLButtonElement>('[data-new-map]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sz = Number(btn.dataset.newMap) as 16 | 20 | 24;
    const mode = (btn.dataset.mapMode as 'empty' | 'starter' | 'generative') ?? 'empty';
    const isRandomSeed = seedRandomChk?.checked ?? true;
    const seed =
      mode === 'generative'
        ? (seedInput?.value.trim() || randomSeedString())
        : undefined;
    diorama.createNewMap(sz, mode, seed, diorama.getTheme());
    if (mode === 'generative' && seedInput) {
      seedInput.value = isRandomSeed ? randomSeedString() : (seed ?? '');
    }
    atmosphere.setBoardSize(diorama.getGridSize());
    syncSettingsModalInfo();
    settingsModal?.classList.add('hidden');
    isoCamera.resetView(true);
    refreshProgressAndSave();
    showToast(
      mode === 'generative'
        ? `Novo vale ${sz}×${sz} criado (seed: ${seed})!`
        : `Novo mapa ${sz}×${sz} plano criado!`,
    );
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-portal-letter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const letter = btn.dataset.portalLetter;
    if (!letter) return;
    activePortalLetter = letter;
    document.querySelectorAll<HTMLButtonElement>('[data-portal-letter]').forEach((b) => {
      b.classList.toggle('active', b.dataset.portalLetter === letter);
    });
  });
});

document.getElementById('photo-btn')?.addEventListener('click', () => {
  setPhotoMode(true);
});

document.getElementById('cine-btn')?.addEventListener('click', () => {
  setCineMode(!cineMode);
});

document.getElementById('exit-cine-btn')?.addEventListener('click', () => {
  setCineMode(false);
});

cineTargetBtn?.addEventListener('click', () => {
  toggleCineTarget();
});

cineNextCarBtn?.addEventListener('click', () => {
  if (cineTarget !== 'car') return;
  const idx = diorama.cycleFollowCar();
  cineInitialized = false;
  showToast(`Acompanhando carro #${idx + 1}`);
});

document.getElementById('cine-side-btn')?.addEventListener('click', () => {
  cineManualFpv = false;
  cineFpvBtn?.classList.remove('active');
  cineSide = cineSide === 1 ? -1 : 1;
  cineYawOffset += Math.PI;
});

cineFpvBtn?.addEventListener('click', () => {
  cineManualFpv = !cineManualFpv;
  cineFpvBtn.classList.toggle('active', cineManualFpv);
});

cineFxBtn?.addEventListener('click', () => {
  cineFxEnabled = !cineFxEnabled;
  cineFxBtn.classList.toggle('active', cineFxEnabled);
});

cineBrakeBtn?.addEventListener('click', () => {
  syncTrainPauseUI(diorama.toggleTrainPause());
});

cineSpeedBtn?.addEventListener('click', () => {
  const idx = SPEED_STEPS.indexOf(trainSpeedMult as (typeof SPEED_STEPS)[number]);
  const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
  setTrainSpeed(next);
});

document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mult = Number(btn.dataset.speed);
    if (!Number.isFinite(mult) || mult <= 0) return;
    setTrainSpeed(mult);
  });
});

cineHideUiBtn?.addEventListener('click', () => {
  setCineUiHidden(true);
});

cineShowUiBtn?.addEventListener('click', () => {
  setCineUiHidden(false);
});

document.getElementById('exit-photo-btn')?.addEventListener('click', () => {
  setPhotoMode(false);
});

document.getElementById('snap-btn')?.addEventListener('click', () => {
  takeScreenshot();
});

const subtoolsBar = document.getElementById('subtools-bar');
const objectSubcatsBar = document.getElementById('object-subcats');
const rotatePieceBtn = document.getElementById('rotate-piece-btn');
const autoRotTreeWrap = document.getElementById('auto-rot-tree-wrap');
const autoRotTreeInput = document.getElementById('auto-rot-tree') as HTMLInputElement | null;
const envDrawerBtn = document.getElementById('env-drawer-btn');
const envPanelEl = document.getElementById('env-panel');
const camRotLeftBtn = document.getElementById('cam-rot-left');
const camRotRightBtn = document.getElementById('cam-rot-right');
let openCategory: CategoryKey | null = null;
let openObjectSub: ObjectSubCategory = 'trees';

function isRampTool(tool: ToolMode): boolean {
  return tool === 'terrain_ramp' || tool === 'bridge_ramp' || tool === 'road_ramp';
}

function rotateCurrentPiece(): void {
  if (isRampTool(activeTool)) {
    diorama.rotateRamp(1);
    if (statusHint) {
      const label =
        activeTool === 'bridge_ramp'
          ? 'Rampa de Ponte'
          : activeTool === 'road_ramp'
            ? 'Rampa de Asfalto'
            : 'Rampa';
      statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
    }
  } else if (isLampTool(activeTool) || isDetailTool(activeTool)) {
    diorama.rotateLamp(1);
    if (statusHint) {
      statusHint.textContent = `Objeto: ${diorama.getLampDirectionLabel()} · Shift+Scroll/R girar`;
    }
  } else if (isStructureTool(activeTool) || isTreeTool(activeTool) || isDesertTool(activeTool) || isAnimatedTool(activeTool)) {
    diorama.rotateStructure(1);
    if (statusHint) {
      statusHint.textContent = `Frente: ${diorama.getStructureDirectionLabel()} · Scroll ou R: Girar · Clique: Construir`;
    }
  }
}

camRotLeftBtn?.addEventListener('click', () => isoCamera.rotateStep(-1));
camRotRightBtn?.addEventListener('click', () => isoCamera.rotateStep(1));
rotatePieceBtn?.addEventListener('click', () => rotateCurrentPiece());
autoRotTreeInput?.addEventListener('change', () => {
  diorama.setAutoRotateTrees(autoRotTreeInput.checked);
});
envDrawerBtn?.addEventListener('click', () => {
  const isOpen = envPanelEl?.classList.toggle('open') ?? false;
  envDrawerBtn.setAttribute('aria-expanded', String(isOpen));
});

function setActiveTool(tool: ToolMode): void {
  activeTool = tool;
  isoCamera.setLeftDragPan(
    tool === 'inspect' || tool === 'terrain_up' || tool === 'terrain_down',
  );
  isoCamera.setTouchSinglePan(isSingleTapTool(tool));
  isoCamera.setWheelZoom(
    !isRampTool(tool) && !isStructureTool(tool) && !isRotatableLampTool(tool),
  );
  if (tool === 'tunnel' && !xrayUserEnabled) {
    xrayUserEnabled = true;
  } else if (tool === 'track' && xrayUserEnabled) {
    xrayUserEnabled = false;
  }
  syncXRayState();
  diorama.setRampPreviewMode(
    tool === 'terrain_ramp'
      ? 'terrain'
      : tool === 'bridge_ramp'
        ? 'bridge'
        : tool === 'road_ramp'
          ? 'road'
          : null,
  );
  diorama.setTrackPreviewEnabled(tool === 'track');
  diorama.setRoadPreviewMode(
    tool === 'road' ? 'flat' : tool === 'road_bridge' ? 'bridge' : null,
  );
  diorama.setTunnelPreviewEnabled(tool === 'tunnel');
  diorama.setBridgePreviewMode(
    tool === 'bridge_flat' ? 'flat' : tool === 'bridge_overpass' ? 'overpass' : null,
  );
  diorama.setStructurePreviewKind(
    isStructureTool(tool) ||
      isTreeTool(tool) ||
      isDesertTool(tool) ||
      isAnimatedTool(tool) ||
      isLampTool(tool) ||
      isDetailTool(tool)
      ? tool
      : null,
  );
  rotatePieceBtn?.classList.toggle(
    'hidden',
    !isRampTool(tool) && !isStructureTool(tool) && !isRotatableLampTool(tool),
  );
  autoRotTreeWrap?.classList.toggle(
    'hidden',
    !isTreeTool(tool) && tool !== 'cactus' && tool !== 'dry_scrub',
  );
  portalBarEl?.classList.toggle('hidden', tool !== 'portal');

  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });
}

xrayToggleBtn?.addEventListener('click', () => {
  xrayUserEnabled = !xrayUserEnabled;
  syncXRayState();
});

document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const raw = btn.dataset.level;
    if (raw === 'auto') {
      buildLevelLock = null;
      syncXRayState();
      showToast('Nível: Automático (superfície)');
      return;
    }
    const lvl = Number(raw);
    if (!lvl) return;
    xrayLevel = lvl;
    buildLevelLock = lvl;
    // Do not auto-enable X-Ray transparency; show only the subtle guide plane at this height.
    syncXRayState();
    showToast(`Plano travado no nível ${lvl === 1 ? '0' : `+${lvl - 1}`}`);
  });
});

renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (walkMode) {
      e.preventDefault();
      walkSpeedMult = THREE.MathUtils.clamp(walkSpeedMult - e.deltaY * 0.0012, 0.5, 3.5);
      showToast(`Velocidade: ${walkSpeedMult.toFixed(1)}x`);
      return;
    }
    if (cineMode) {
      e.preventDefault();
      cineDistance = THREE.MathUtils.clamp(cineDistance + e.deltaY * 0.0022, 1.45, 6.4);
      return;
    }
    // Plain Scroll always zooms the camera; Shift+Scroll rotates the active piece
    if (!e.shiftKey) return;
    if (isRampTool(activeTool)) {
      e.preventDefault();
      diorama.rotateRamp(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        const label =
        activeTool === 'bridge_ramp'
          ? 'Rampa de Ponte'
          : activeTool === 'road_ramp'
            ? 'Rampa de Asfalto'
            : 'Rampa';
        statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Shift+Scroll ou R: Girar`;
      }
    } else if (isLampTool(activeTool) || isDetailTool(activeTool)) {
      e.preventDefault();
      diorama.rotateLamp(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        statusHint.textContent = `Objeto: ${diorama.getLampDirectionLabel()} · Shift+Scroll/R girar`;
      }
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool) || isDesertTool(activeTool) || isAnimatedTool(activeTool)) {
      e.preventDefault();
      diorama.rotateStructure(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        statusHint.textContent = `Frente: ${diorama.getStructureDirectionLabel()} · Shift+Scroll ou R: Girar`;
      }
    }
  },
  { passive: false },
);

function setOpenCategory(category: CategoryKey | null): void {
  openCategory = category;
  document.querySelectorAll<HTMLButtonElement>('[data-category]').forEach((b) => {
    b.classList.toggle('active', b.dataset.category === category);
  });

  objectSubcatsBar?.classList.toggle('hidden', category !== 'objects');
  if (category === 'objects') {
    document.querySelectorAll<HTMLButtonElement>('#object-subcats [data-obj-sub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.objSub === openObjectSub);
    });
  }

  if (!subtoolsBar) return;
  if (!category) {
    subtoolsBar.classList.add('hidden');
    return;
  }

  subtoolsBar.classList.remove('hidden');
  let firstInGroup: ToolMode | null = null;
  let currentStillInGroup = false;

  subtoolsBar.querySelectorAll<HTMLElement>('[data-group]').forEach((btn) => {
    let match = btn.dataset.group === category;
    if (match && category === 'objects' && btn.dataset.objSub) {
      match = btn.dataset.objSub === openObjectSub;
    }
    btn.classList.toggle('hidden', !match);
    if (match && btn.dataset.tool) {
      const t = btn.dataset.tool as ToolMode;
      if (!firstInGroup) firstInGroup = t;
      if (t === activeTool) currentStillInGroup = true;
    }
  });

  if (!currentStillInGroup && firstInGroup) {
    setActiveTool(firstInGroup);
  }
}

document.querySelectorAll<HTMLButtonElement>('#object-subcats [data-obj-sub]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sub = btn.dataset.objSub as ObjectSubCategory | undefined;
    if (!sub) return;
    openObjectSub = sub;
    setOpenCategory('objects');
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-category]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cat = btn.dataset.category as CategoryKey | undefined;
    if (!cat) return;
    setOpenCategory(openCategory === cat ? null : cat);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tool = btn.dataset.tool as ToolMode | undefined;
    if (!tool) return;
    if (!btn.dataset.group) {
      setOpenCategory(null);
    }
    setActiveTool(tool);
  });
});

const trainToggle = document.getElementById('train-toggle');
const carsToggle = document.getElementById('cars-toggle');
function syncCarsUI(enabled: boolean): void {
  if (!carsToggle) return;
  carsToggle.textContent = enabled ? 'Carros: On' : 'Carros: Off';
  carsToggle.classList.toggle('active', enabled);
}
carsToggle?.addEventListener('click', () => {
  syncCarsUI(diorama.toggleCarsEnabled());
  refreshProgressAndSave();
});
const whistleCordBtn = document.getElementById('whistle-cord-btn');
const whistlePullTimes: number[] = [];
whistleCordBtn?.addEventListener('click', () => {
  whistleCordBtn.classList.remove('pulling');
  void whistleCordBtn.offsetWidth;
  whistleCordBtn.classList.add('pulling');

  const now = performance.now();
  whistlePullTimes.push(now);
  while (whistlePullTimes.length > 0 && now - whistlePullTimes[0] > 3200) {
    whistlePullTimes.shift();
  }

  if (whistlePullTimes.length >= 5) {
    whistlePullTimes.length = 0;
    const nextStyle = diorama.toggleTrainStyle();
    audio.playSmokePoof();
    if (nextStyle === 'shinkansen') {
      audio.playShinkansenChime();
      showToast('Easter Egg! Expresso Shinkansen ativado!');
    } else {
      audio.playChooChoo();
      showToast('Maria Fumaça de volta aos trilhos!');
    }
    refreshProgressAndSave();
    return;
  }

  if (diorama.getTrainStyle() === 'shinkansen') {
    audio.playShinkansenChime();
  } else {
    audio.playChooChoo();
    diorama.blowWhistle();
  }
});
const moveTrainBtn = document.getElementById('move-train-btn');
moveTrainBtn?.addEventListener('click', () => {
  moveTrainMode = !moveTrainMode;
  moveTrainBtn.classList.toggle('active', moveTrainMode);
  if (moveTrainMode) {
    setOpenCategory(null);
    setActiveTool('inspect');
    showToast('Clique em um trilho para mover o trem!');
  }
});

renderer.domElement.addEventListener('dblclick', (e) => {
  if (photoMode || activeTool !== 'inspect') return;
  updateHoveredTile(e.clientX, e.clientY);
  if (hoveredTile && diorama.moveTrainToTile(hoveredTile)) {
    audio.playWhistle();
    showToast('Trem reposicionado!');
  }
});

trainToggle?.addEventListener('click', () => {
  syncTrainPauseUI(diorama.toggleTrainPause());
});

document.getElementById('undo-btn')?.addEventListener('click', () => {
  if (diorama.undo()) refreshProgressAndSave();
});

document.getElementById('redo-btn')?.addEventListener('click', () => {
  if (diorama.redo()) refreshProgressAndSave();
});

window.addEventListener('keyup', (e) => {
  walkKeys.delete(e.code);
});

window.addEventListener('blur', () => {
  walkKeys.clear();
  walkDragging = false;
  walkDragPointerId = null;
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (walkMode) {
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    walkKeys.add(e.code);
    if (e.code === 'KeyH') {
      setCineUiHidden(!walkUiHidden);
      return;
    }
    if (e.code === 'Escape') {
      exitWalkMode(false);
      return;
    }
    return;
  }
  if (walkAwaitSpawn && e.code === 'Escape') {
    setWalkAwaitSpawn(false);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
    e.preventDefault();
    if (e.shiftKey) {
      if (diorama.redo()) refreshProgressAndSave();
    } else {
      if (diorama.undo()) refreshProgressAndSave();
    }
  } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
    e.preventDefault();
    if (diorama.redo()) refreshProgressAndSave();
  } else if (e.code === 'KeyR') {
    if (isRampTool(activeTool)) {
      diorama.rotateRamp(1);
      if (statusHint) {
        const label =
        activeTool === 'bridge_ramp'
          ? 'Rampa de Ponte'
          : activeTool === 'road_ramp'
            ? 'Rampa de Asfalto'
            : 'Rampa';
        statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
      }
    } else if (isLampTool(activeTool) || isDetailTool(activeTool)) {
      diorama.rotateLamp(1);
      if (statusHint) {
        statusHint.textContent = `Objeto: ${diorama.getLampDirectionLabel()} · Shift+Scroll/R girar`;
      }
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool) || isDesertTool(activeTool) || isAnimatedTool(activeTool)) {
      diorama.rotateStructure(1);
      if (statusHint) {
        statusHint.textContent = `Frente: ${diorama.getStructureDirectionLabel()} · Scroll ou R: Girar · Clique: Construir`;
      }
    } else {
      diorama.rotatePlacement();
    }
  } else if (e.code === 'KeyF') {
    setPhotoMode(!photoMode);
  } else if (e.code === 'KeyV') {
    setCineMode(!cineMode);
  } else if (cineMode && e.code === 'KeyC') {
    toggleCineTarget();
  } else if (cineMode && cineTarget === 'car' && e.code === 'Tab') {
    e.preventDefault();
    const idx = diorama.cycleFollowCar();
    cineInitialized = false;
    showToast(`Acompanhando carro #${idx + 1}`);
  } else if (cineMode && (e.code === 'KeyQ' || e.code === 'KeyE' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    cineManualFpv = false;
    cineFpvBtn?.classList.remove('active');
    diorama.setTunnelFpvCutout(false);
    diorama.setLeadCarHidden(false);
    cineSide = cineSide === 1 ? -1 : 1;
    cineYawOffset += e.code === 'KeyQ' || e.code === 'ArrowLeft' ? -Math.PI : Math.PI;
  } else if (cineMode && e.code === 'KeyH') {
    setCineUiHidden(!cineUiHidden);
  } else if (cineMode && e.code === 'Space') {
    e.preventDefault();
    syncTrainPauseUI(diorama.toggleTrainPause());
  } else if (e.code === 'KeyX') {
    xrayUserEnabled = !xrayUserEnabled;
    syncXRayState();
  } else if (e.code === 'KeyC') {
    isoCamera.resetView();
    showToast('Câmera centralizada');
  } else if (e.code === 'Digit1') {
    setOpenCategory(null);
    setActiveTool('inspect');
  } else if (e.code === 'Digit2') {
    setOpenCategory('rails');
  } else if (e.code === 'Digit3') {
    setOpenCategory('roads');
  } else if (e.code === 'Digit4') {
    setOpenCategory('objects');
  } else if (e.code === 'Digit5') {
    setOpenCategory('structures');
  } else if (e.code === 'Digit6') {
    setOpenCategory('terrain');
  } else if (e.code === 'Digit7' || e.code === 'Digit8') {
    setOpenCategory(null);
    setActiveTool('erase');
  } else if (e.code === 'Escape') {
    if (cineMode) {
      setCineMode(false);
    } else if (photoMode) {
      setPhotoMode(false);
    } else if (settingsModal && !settingsModal.classList.contains('hidden')) {
      settingsModal.classList.add('hidden');
    } else if (helpModal && !helpModal.classList.contains('hidden')) {
      helpModal.classList.add('hidden');
    } else if (postcardModal && !postcardModal.classList.contains('hidden')) {
      postcardModal.classList.add('hidden');
    } else if (openCategory) {
      setOpenCategory(null);
    } else if (activeTool !== 'inspect') {
      setActiveTool('inspect');
    }
  }
});

// Auto-load saved diorama on startup
const saved = saveSystem.load();
if (saved) {
  applySavedSettings(saved);
}
refreshProgressAndSave(false);
renderPostcardModal();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  const aspect = window.innerWidth / window.innerHeight;
  isoCamera.resize(aspect);
  cineCamera.aspect = aspect;
  cineCamera.updateProjectionMatrix();
  if (cineComposer) {
    cineComposer.setSize(window.innerWidth, window.innerHeight);
  }
  if (cineDepthTarget) {
    const dpr = renderer.getPixelRatio();
    cineDepthTarget.setSize(
      Math.max(1, Math.floor(window.innerWidth * dpr * 0.5)),
      Math.max(1, Math.floor(window.innerHeight * dpr * 0.5)),
    );
  }
  if (cineDofPass) {
    cineDofPass.uniforms.uTexelSize.value.set(
      1 / Math.max(1, window.innerWidth),
      1 / Math.max(1, window.innerHeight),
    );
  }
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (!cineMode && !walkMode) {
    isoCamera.update(dt);
  }
  atmosphere.update(dt);
  diorama.update(
    dt,
    elapsed,
    atmosphere.getLanternStrength(),
    snowActive,
    rainToggle?.classList.contains('active') ?? false,
  );
  audio.updateTrainAmbience(
    dt,
    diorama.getTrainSpeedRatio(),
    diorama.getTrainStyle(),
    diorama.getTrainCinematicState().inTunnel,
  );

  if (walkMode) {
    const sprint = walkKeys.has('ShiftLeft') || walkKeys.has('ShiftRight') ? 2.1 : 1.0;
    const moveSpeed = 3.2 * walkSpeedMult * sprint * dt;
    const fwdInput =
      (walkKeys.has('KeyW') || walkKeys.has('ArrowUp') ? 1 : 0) -
      (walkKeys.has('KeyS') || walkKeys.has('ArrowDown') ? 1 : 0);
    const sideInput =
      (walkKeys.has('KeyD') || walkKeys.has('ArrowRight') ? 1 : 0) -
      (walkKeys.has('KeyA') || walkKeys.has('ArrowLeft') ? 1 : 0);
    const vertInput =
      (walkKeys.has('KeyE') || walkKeys.has('Space') ? 1 : 0) -
      (walkKeys.has('KeyQ') || walkKeys.has('KeyC') ? 1 : 0);

    // Facing vector from yaw/pitch
    const cp = Math.cos(walkPitch);
    walkFwd.set(Math.sin(walkYaw) * cp, Math.sin(walkPitch), Math.cos(walkYaw) * cp).normalize();
    walkRight.crossVectors(walkFwd, worldUp).normalize();

    if (fwdInput !== 0) {
      walkPos.addScaledVector(walkFwd, fwdInput * moveSpeed);
    }
    if (sideInput !== 0) {
      walkPos.addScaledVector(walkRight, sideInput * moveSpeed);
    }
    if (vertInput !== 0) {
      walkPos.y += vertInput * moveSpeed;
    }

    const targetFov = 60;
    if (Math.abs(cineCamera.fov - targetFov) > 0.05) {
      cineCamera.fov = THREE.MathUtils.lerp(cineCamera.fov, targetFov, 1 - Math.exp(-6 * dt));
      cineCamera.updateProjectionMatrix();
    }
    cineCamera.position.copy(walkPos);
    cineLook.copy(walkPos).add(walkFwd);
    cineCamera.lookAt(cineLook);
    atmosphere.syncCineCamera(true, cineCamera.position);

    if (walkFxEnabled) {
      const composer = ensureCineComposer();
      renderCineDepthPass();
      if (cineDofPass) {
        cineDofPass.uniforms.uFocusDist.value = 4.5;
        cineDofPass.uniforms.uFocusRange.value = 5.5;
        cineDofPass.uniforms.uFarFalloff.value = 12.0;
        cineDofPass.uniforms.uNearFalloff.value = 1.0;
        cineDofPass.uniforms.uMaxBlur.value = 3.2;
      }
      composer.render();
    } else {
      renderer.render(scene, cineCamera);
    }
    return;
  }

  if (cineMode) {
    let state =
      cineTarget === 'car'
        ? diorama.getCarCinematicState()
        : diorama.getTrainCinematicState();
    if (!state.ready) {
      // Fallback cleanly if the active subject disappeared
      const fallback =
        cineTarget === 'car'
          ? diorama.getTrainCinematicState()
          : diorama.getCarCinematicState();
      if (fallback.ready) {
        cineTarget = cineTarget === 'car' ? 'train' : 'car';
        syncCineTargetUI();
        state = fallback;
        cineInitialized = false;
      } else {
        setCineMode(false);
        renderer.render(scene, isoCamera.camera);
        return;
      }
    }
    if (state.justTeleported) {
      cineInitialized = false;
    }
    const isCarCam = cineTarget === 'car';
    const useFpv = cineManualFpv || state.inTunnel;
    const isMorning = atmosphere.getPreset() === 'morning';
    diorama.setTrainHeadlamp(!isMorning || diorama.getTrainCinematicState().inTunnel);
    diorama.setTunnelFpvCutout(!isCarCam && state.inTunnel);
    diorama.setLeadCarHidden(!isCarCam && useFpv);
    diorama.setFollowedCarHidden(isCarCam && useFpv);

    if (!cineInitialized) {
      cineSmoothForward.copy(state.forward);
    } else if (useFpv) {
      cineSmoothForward.lerp(state.forward, 1 - Math.exp(-5.0 * dt)).normalize();
    } else {
      // Heavily damped forward basis in 3rd-person so tight curves don't whip the camera (no motion sickness)
      cineSmoothForward.lerp(state.forward, 1 - Math.exp(-1.2 * dt)).normalize();
    }

    if (useFpv) {
      const camH = isCarCam ? 0.14 : state.inTunnel ? 0.23 : 0.36;
      const lookH = isCarCam ? 0.12 : state.inTunnel ? 0.19 : 0.22;
      const fwdOff = isCarCam ? 0.16 : 0.42;
      cineDesiredPos
        .copy(state.pos)
        .addScaledVector(state.forward, fwdOff)
        .addScaledVector(worldUp, camH);
      cineDesiredLook
        .copy(state.pos)
        .addScaledVector(state.forward, 3.2)
        .addScaledVector(worldUp, lookH);
    } else {
      // Third-person orbitable tracking shot around the active vehicle using smoothed heading
      cineRight.crossVectors(cineSmoothForward, worldUp).normalize();
      const horiz = Math.cos(cinePitch) * cineDistance;
      const vert = Math.sin(cinePitch) * cineDistance + (isCarCam ? 0.18 : 0.3);
      const cosY = Math.cos(cineYawOffset);
      const sinY = Math.sin(cineYawOffset);
      cineDesiredPos
        .copy(state.pos)
        .addScaledVector(cineRight, cosY * horiz)
        .addScaledVector(cineSmoothForward, sinY * horiz + (isCarCam ? 0.06 : 0.12))
        .addScaledVector(worldUp, vert);
      const groundY = diorama.getGroundHeightAt(cineDesiredPos.x, cineDesiredPos.z);
      cineDesiredPos.y = Math.max(cineDesiredPos.y, groundY + 0.3);

      cineDesiredLook
        .copy(state.pos)
        .addScaledVector(cineSmoothForward, isCarCam ? 0.35 : 0.55)
        .addScaledVector(worldUp, isCarCam ? 0.12 : 0.28);
    }
    if (!cineInitialized) {
      cinePos.copy(cineDesiredPos);
      cineLook.copy(cineDesiredLook);
      cineInitialized = true;
    } else {
      const damp = 1 - Math.exp(-(useFpv ? 6.5 : 3.2) * dt);
      cinePos.lerp(cineDesiredPos, damp);
      cineLook.lerp(cineDesiredLook, damp);
    }
    const targetFov = useFpv && state.inTunnel ? 68 : useFpv ? 56 : 48;
    if (Math.abs(cineCamera.fov - targetFov) > 0.05) {
      cineCamera.fov = THREE.MathUtils.lerp(
        cineCamera.fov,
        targetFov,
        1 - Math.exp(-5.0 * dt),
      );
      cineCamera.updateProjectionMatrix();
    }
    if (!useFpv) {
      const clampedY = diorama.getGroundHeightAt(cinePos.x, cinePos.z) + 0.26;
      if (cinePos.y < clampedY) cinePos.y = clampedY;
    }
    cineCamera.position.copy(cinePos);
    cineCamera.lookAt(cineLook);
    atmosphere.syncCineCamera(true, cineCamera.position);

    if (cineFxEnabled && !state.inTunnel) {
      const composer = ensureCineComposer();
      renderCineDepthPass();
      if (cineDofPass) {
        const focusDist = useFpv
          ? 2.8
          : Math.max(1.0, cineCamera.position.distanceTo(state.pos));
        cineDofPass.uniforms.uFocusDist.value = focusDist;
        cineDofPass.uniforms.uFocusRange.value = useFpv ? 3.2 : 2.2;
        cineDofPass.uniforms.uFarFalloff.value = useFpv ? 11.0 : 8.5;
        cineDofPass.uniforms.uNearFalloff.value = useFpv ? 0.9 : 1.4;
        cineDofPass.uniforms.uMaxBlur.value = useFpv ? 4.2 : 5.6;
      }
      composer.render();
    } else {
      renderer.render(scene, cineCamera);
    }
    return;
  }

  renderer.render(scene, isoCamera.camera);
});
