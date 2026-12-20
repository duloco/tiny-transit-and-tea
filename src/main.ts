import * as THREE from 'three';
import './style.css';
import { IsoCamera } from './core/IsoCamera';
import { Atmosphere, type TimePreset } from './systems/Atmosphere';
import { AudioSystem } from './systems/AudioSystem';
import { CozyScore, POSTCARDS } from './systems/CozyScore';
import { SaveSystem } from './systems/SaveSystem';
import { DioramaScene } from './world/DioramaScene';
import { TREE_VARIANTS, generateTreeThumbnails } from './world/TreeAssets';
import { LAMP_VARIANTS, generateLampThumbnails } from './world/LampAssets';

type ToolMode =
  | 'inspect'
  | 'track'
  | 'tunnel'
  | 'cottage'
  | 'tea_house'
  | 'bakery'
  | 'greenhouse'
  | 'observatory'
  | 'train_station'
  | 'tree'
  | 'tree_blossom'
  | 'tree_pine'
  | 'tree_oak'
  | 'tree_willow'
  | 'tree_cypress'
  | 'lantern'
  | 'lantern_iron'
  | 'lantern_garden'
  | 'lantern_harbor'
  | 'terrain_up'
  | 'terrain_down'
  | 'terrain_ramp'
  | 'bridge_flat'
  | 'bridge_overpass'
  | 'bridge_ramp'
  | 'erase';

type CategoryKey = 'objects' | 'structures' | 'bridges' | 'terrain';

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

function isRotatableLampTool(tool: ToolMode): boolean {
  return isLampTool(tool) || isTreeTool(tool);
}

const treeThumbs = generateTreeThumbnails(88);
for (const { id } of TREE_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-tree-thumb="${id}"]`);
  if (img && treeThumbs[id]) {
    img.src = treeThumbs[id];
  }
}

const lampThumbs = generateLampThumbnails(88);
for (const { id } of LAMP_VARIANTS) {
  const img = document.querySelector<HTMLImageElement>(`[data-lamp-thumb="${id}"]`);
  if (img && lampThumbs[id]) {
    img.src = lampThumbs[id];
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
let isPainting = false;
let batchChanged = false;
let hoveredTile: ReturnType<DioramaScene['getTileFromObject']> = null;
let hoveredPoint: THREE.Vector3 | null = null;
let lastPaintedTile: ReturnType<DioramaScene['getTileFromObject']> = null;
let bridgeDragLevel: number | null = null;

const statusHint = document.getElementById('status-hint');
const scoreEl = document.getElementById('cozy-score');
const postcardsBtn = document.getElementById('postcards-btn');
const postcardsCountEl = document.getElementById('postcards-count');
const postcardModal = document.getElementById('postcard-modal');
const postcardList = document.getElementById('postcard-list');
const toastEl = document.getElementById('cozy-toast');
const hudEl = document.querySelector<HTMLElement>('.hud');
const photoBarEl = document.getElementById('photo-bar');
const xrayToggleBtn = document.getElementById('xray-toggle');
let photoMode = false;
let xrayUserEnabled = false;
let xrayLevel = 1;
let toastTimer: number | undefined;

function syncXRayState(): void {
  const active = !photoMode && xrayUserEnabled;
  diorama.setTunnelXRay(active, xrayLevel);
  xrayToggleBtn?.classList.toggle('active', xrayUserEnabled);
  document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.level) === xrayLevel);
  });
}

function setPhotoMode(enabled: boolean): void {
  photoMode = enabled;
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

function refreshProgressAndSave(shouldSave = true): void {
  const stats = diorama.getWorldStats(atmosphere.getPreset() === 'twilight');
  const newlyUnlocked = cozy.evaluate(stats);

  if (scoreEl) scoreEl.textContent = `✦ ${cozy.getScore()}`;
  if (postcardsCountEl) {
    postcardsCountEl.textContent = `${cozy.getUnlockedIds().length}/${POSTCARDS.length}`;
  }
  if (newlyUnlocked.length > 0) {
    showToast(`Novo Postal: "${newlyUnlocked[0].title}"!`);
    renderPostcardModal();
  }
  if (shouldSave) {
    saveSystem.save({
      version: 1,
      snapshot: diorama.getSnapshot(),
      unlockedPostcards: cozy.getUnlockedIds(),
      timePreset: atmosphere.getPreset(),
    });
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
      if (asTunnel) {
        if (diorama.placeTunnel(stepTile)) {
          changed = true;
        } else if (prevTile && diorama.openTunnelBetween(prevTile, stepTile)) {
          changed = true;
        }
      } else {
        if (prevTile && diorama.connectTrackRamp(prevTile, stepTile)) {
          changed = true;
        } else if (diorama.placeTrack(stepTile)) {
          changed = true;
        }
      }
      prevTile = stepTile;
    }
  }
  return changed;
}

function applyActiveTool(tile: NonNullable<typeof hoveredTile>): void {
  if (activeTool === 'track' || activeTool === 'tunnel') {
    const asTunnel = activeTool === 'tunnel';
    if (lastPaintedTile && (lastPaintedTile.gx !== tile.gx || lastPaintedTile.gz !== tile.gz)) {
      if (paintTrackPath(lastPaintedTile, tile, asTunnel)) {
        batchChanged = true;
        audio.playPlaceTrack();
        lastPaintedTile = tile;
      } else if (!asTunnel) {
        lastPaintedTile = tile;
      }
    } else if (
      asTunnel
        ? diorama.placeTunnel(tile, true, hoveredPoint ?? undefined)
        : diorama.placeTrack(tile)
    ) {
      batchChanged = true;
      audio.playPlaceTrack();
      lastPaintedTile = tile;
    } else if (!asTunnel) {
      lastPaintedTile = tile;
    }
  } else if (
    isTreeTool(activeTool) ||
    isLampTool(activeTool) ||
    activeTool === 'cottage' ||
    activeTool === 'tea_house' ||
    activeTool === 'bakery' ||
    activeTool === 'greenhouse' ||
    activeTool === 'observatory' ||
    activeTool === 'train_station'
  ) {
    if (diorama.placeProp(tile, activeTool, true, undefined, undefined, hoveredPoint)) {
      batchChanged = true;
      audio.playPlaceProp();
    }
  } else if (activeTool === 'terrain_up') {
    if (diorama.sculptTerrain(tile, 1)) {
      batchChanged = true;
      audio.playPlaceProp();
    }
  } else if (activeTool === 'terrain_down') {
    if (diorama.sculptTerrain(tile, -1)) {
      batchChanged = true;
      audio.playRemove();
    }
  } else if (activeTool === 'terrain_ramp') {
    if (diorama.placeManualRamp(tile)) {
      batchChanged = true;
      audio.playPlaceProp();
    }
  } else if (activeTool === 'bridge_flat') {
    if (!lastPaintedTile || lastPaintedTile.gx !== tile.gx || lastPaintedTile.gz !== tile.gz) {
      const placedLvl = diorama.placeBridgeFlat(tile, bridgeDragLevel ?? undefined);
      if (placedLvl !== null) {
        bridgeDragLevel = placedLvl;
        batchChanged = true;
        audio.playPlaceTrack();
      }
      lastPaintedTile = tile;
    }
  } else if (activeTool === 'bridge_overpass') {
    if (!lastPaintedTile || lastPaintedTile.gx !== tile.gx || lastPaintedTile.gz !== tile.gz) {
      const placedLvl = diorama.placeBridgeOverpass(tile, bridgeDragLevel ?? undefined);
      if (placedLvl !== null) {
        bridgeDragLevel = placedLvl;
        batchChanged = true;
        audio.playPlaceTrack();
      }
      lastPaintedTile = tile;
    }
  } else if (activeTool === 'bridge_ramp') {
    if (diorama.placeBridgeRamp(tile)) {
      batchChanged = true;
      audio.playPlaceTrack();
    }
  } else if (activeTool === 'erase') {
    if (diorama.removeProp(tile, hoveredPoint)) {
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
  | 'train_station' {
  return (
    tool === 'cottage' ||
    tool === 'tea_house' ||
    tool === 'bakery' ||
    tool === 'greenhouse' ||
    tool === 'observatory' ||
    tool === 'train_station'
  );
}

function updateHoveredTile(clientX: number, clientY: number): void {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(pointer, isoCamera.camera);
  if (diorama.isXRayEnabled()) {
    const rayHit = diorama.getTileHitFromRay(raycaster.ray);
    hoveredTile = rayHit?.tile ?? null;
    hoveredPoint = rayHit?.point ?? null;
  } else {
    const hits = raycaster.intersectObjects(diorama.getRaycastTargets(), false);
    hoveredTile = hits.length > 0 ? diorama.getTileFromObject(hits[0].object) : null;
    hoveredPoint = hits.length > 0 ? hits[0].point : null;
  }
  diorama.setHoveredTile(hoveredTile, hoveredPoint);

  if (statusHint) {
    if (activeTool === 'terrain_ramp') {
      statusHint.textContent = `Rampa (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
    } else if (activeTool === 'bridge_ramp') {
      statusHint.textContent = `Rampa de Ponte (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
    } else if (activeTool === 'bridge_overpass') {
      statusHint.textContent = 'Viaduto: passa por cima de trilho/terreno (+1 nível) · Arraste para estender';
    } else if (activeTool === 'bridge_flat') {
      statusHint.textContent = 'Ponte Plana: constrói sobre rio ou continua no mesmo nível · Arraste para estender';
    } else if (isLampTool(activeTool)) {
      statusHint.textContent = `Poste: ${diorama.getLampDirectionLabel()} · Scroll/R girar (45°) · clique no canto/borda`;
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool)) {
      statusHint.textContent = `Estrutura (Frente: ${diorama.getStructureDirectionLabel()}) · Scroll ou R: Girar · Clique: Construir`;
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
        const lvlTag = diorama.isXRayEnabled()
          ? ` · Nível ${xrayLevel === 1 ? '0' : `+${xrayLevel - 1}`}`
          : '';
        statusHint.textContent = `Célula (${hoveredTile.gx}, ${hoveredTile.gz}) · ${hoveredTile.kind}${lvlTag}${propLabel} | Q/E: Girar 90°`;
      }
    } else {
      statusHint.textContent = 'WASD/Arrastar: Mover · Scroll: Zoom · Q/E: Girar 90°';
    }
  }
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (photoMode) return;
  if (isoCamera.isMultiTouchActive()) {
    if (isPainting) {
      diorama.commitEditBatch(batchChanged);
      isPainting = false;
      batchChanged = false;
      lastPaintedTile = null;
      bridgeDragLevel = null;
    }
    return;
  }
  if (e.button === 0 && activeTool !== 'inspect') {
    updateHoveredTile(e.clientX, e.clientY);
    if (!hoveredTile) return;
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
    isPainting = true;
    batchChanged = false;
    lastPaintedTile = null;
    diorama.beginEditBatch();
    applyActiveTool(hoveredTile);
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (photoMode) return;
  if (isoCamera.isMultiTouchActive()) {
    isPainting = false;
    return;
  }
  updateHoveredTile(e.clientX, e.clientY);
  if (isPainting && hoveredTile && activeTool !== 'inspect') {
    applyActiveTool(hoveredTile);
  }
});

window.addEventListener('pointerup', () => {
  if (isPainting) {
    diorama.commitEditBatch(batchChanged);
    if (batchChanged) refreshProgressAndSave();
  }
  isPainting = false;
  batchChanged = false;
  lastPaintedTile = null;
  bridgeDragLevel = null;
});

renderer.domElement.addEventListener('click', (e) => {
  audio.unlock();
  if (photoMode || isoCamera.wasDrag()) return;
  if (activeTool !== 'inspect' && activeTool !== 'track') return;
  updateHoveredTile(e.clientX, e.clientY);
  if (hoveredTile) {
    const activeLvl = diorama.isXRayEnabled()
      ? diorama.getXRayLevel()
      : diorama.getSurfaceLevel(hoveredTile);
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
    refreshProgressAndSave();
  });
});

const rainToggle = document.getElementById('rain-toggle');
const snowToggle = document.getElementById('snow-toggle');
let snowActive = false;

rainToggle?.addEventListener('click', () => {
  const active = audio.toggleRain();
  atmosphere.setRain(active);
  rainToggle.classList.toggle('active', active);
  if (active && snowActive) {
    snowActive = false;
    atmosphere.setSnow(false);
    snowToggle?.classList.remove('active');
  }
});

snowToggle?.addEventListener('click', () => {
  snowActive = !snowActive;
  atmosphere.setSnow(snowActive);
  snowToggle.classList.toggle('active', snowActive);
  if (snowActive && rainToggle?.classList.contains('active')) {
    audio.toggleRain();
    atmosphere.setRain(false);
    rainToggle.classList.remove('active');
  }
});

const soundToggle = document.getElementById('sound-toggle');
soundToggle?.addEventListener('click', () => {
  const muted = !audio.isMuted();
  audio.setMuted(muted);
  soundToggle.textContent = muted ? 'Som: Off' : 'Som: On';
  soundToggle.classList.toggle('active', !muted);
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

document.getElementById('export-btn')?.addEventListener('click', () => {
  saveSystem.exportFile({
    version: 1,
    snapshot: diorama.getSnapshot(),
    unlockedPostcards: cozy.getUnlockedIds(),
    timePreset: atmosphere.getPreset(),
  });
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
    diorama.loadSnapshot(data.snapshot);
    cozy.setUnlockedIds(data.unlockedPostcards ?? []);
    atmosphere.setPreset(data.timePreset ?? 'morning');
    document.querySelectorAll('[data-time]').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.time === data.timePreset);
    });
    refreshProgressAndSave();
    showToast('Maquete importada!');
  } catch {
    showToast('Erro ao importar arquivo .json');
  }
  importInput.value = '';
});

document.getElementById('reset-btn')?.addEventListener('click', () => {
  saveSystem.clear();
  window.location.reload();
});

document.getElementById('photo-btn')?.addEventListener('click', () => {
  setPhotoMode(true);
});

document.getElementById('exit-photo-btn')?.addEventListener('click', () => {
  setPhotoMode(false);
});

document.getElementById('snap-btn')?.addEventListener('click', () => {
  takeScreenshot();
});

const subtoolsBar = document.getElementById('subtools-bar');
const rotatePieceBtn = document.getElementById('rotate-piece-btn');
const envDrawerBtn = document.getElementById('env-drawer-btn');
const envPanelEl = document.getElementById('env-panel');
const camRotLeftBtn = document.getElementById('cam-rot-left');
const camRotRightBtn = document.getElementById('cam-rot-right');
let openCategory: CategoryKey | null = null;

function isRampTool(tool: ToolMode): boolean {
  return tool === 'terrain_ramp' || tool === 'bridge_ramp';
}

function rotateCurrentPiece(): void {
  if (isRampTool(activeTool)) {
    diorama.rotateRamp(1);
    if (statusHint) {
      const label = activeTool === 'bridge_ramp' ? 'Rampa de Ponte' : 'Rampa';
      statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
    }
  } else if (isStructureTool(activeTool)) {
    diorama.rotateStructure(1);
    if (statusHint) {
      statusHint.textContent = `Estrutura (Frente: ${diorama.getStructureDirectionLabel()}) · Scroll ou R: Girar · Clique: Construir`;
    }
  }
}

camRotLeftBtn?.addEventListener('click', () => isoCamera.rotateStep(-1));
camRotRightBtn?.addEventListener('click', () => isoCamera.rotateStep(1));
rotatePieceBtn?.addEventListener('click', () => rotateCurrentPiece());
envDrawerBtn?.addEventListener('click', () => {
  const isOpen = envPanelEl?.classList.toggle('open') ?? false;
  envDrawerBtn.setAttribute('aria-expanded', String(isOpen));
});

function setActiveTool(tool: ToolMode): void {
  activeTool = tool;
  isoCamera.setLeftDragPan(tool === 'inspect');
  isoCamera.setWheelZoom(
    !isRampTool(tool) && !isStructureTool(tool) && !isRotatableLampTool(tool),
  );
  if (tool === 'tunnel' && !xrayUserEnabled) {
    xrayUserEnabled = true;
  } else if (tool === 'track' && xrayUserEnabled) {
    xrayUserEnabled = false;
  }
  syncXRayState();
  diorama.setRampPreviewEnabled(isRampTool(tool));
  diorama.setTrackPreviewEnabled(tool === 'track');
  diorama.setTunnelPreviewEnabled(tool === 'tunnel');
  diorama.setBridgePreviewMode(
    tool === 'bridge_flat' ? 'flat' : tool === 'bridge_overpass' ? 'overpass' : null,
  );
  diorama.setStructurePreviewKind(
    isStructureTool(tool) || isTreeTool(tool) || isLampTool(tool) ? tool : null,
  );
  rotatePieceBtn?.classList.toggle(
    'hidden',
    !isRampTool(tool) && !isStructureTool(tool) && !isRotatableLampTool(tool),
  );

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
    const lvl = Number(btn.dataset.level);
    if (!lvl) return;
    xrayLevel = lvl;
    if (!xrayUserEnabled) xrayUserEnabled = true;
    syncXRayState();
  });
});

renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (isRampTool(activeTool)) {
      e.preventDefault();
      diorama.rotateRamp(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        const label = activeTool === 'bridge_ramp' ? 'Rampa de Ponte' : 'Rampa';
        statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
      }
    } else if (isLampTool(activeTool)) {
      e.preventDefault();
      diorama.rotateLamp(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        statusHint.textContent = `Poste: ${diorama.getLampDirectionLabel()} · Scroll/R girar (45°) · clique no canto/borda`;
      }
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool)) {
      e.preventDefault();
      diorama.rotateStructure(e.deltaY > 0 ? 1 : -1);
      if (statusHint) {
        statusHint.textContent = `Estrutura (Frente: ${diorama.getStructureDirectionLabel()}) · Scroll ou R: Girar · Clique: Construir`;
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

  if (!subtoolsBar) return;
  if (!category) {
    subtoolsBar.classList.add('hidden');
    return;
  }

  subtoolsBar.classList.remove('hidden');
  let firstInGroup: ToolMode | null = null;
  let currentStillInGroup = false;

  subtoolsBar.querySelectorAll<HTMLButtonElement>('[data-group]').forEach((btn) => {
    const match = btn.dataset.group === category;
    btn.classList.toggle('hidden', !match);
    if (match) {
      const t = btn.dataset.tool as ToolMode;
      if (!firstInGroup) firstInGroup = t;
      if (t === activeTool) currentStillInGroup = true;
    }
  });

  if (!currentStillInGroup && firstInGroup) {
    setActiveTool(firstInGroup);
  }
}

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
trainToggle?.addEventListener('click', () => {
  const paused = diorama.toggleTrainPause();
  trainToggle.textContent = paused ? 'Trem: Pausa' : 'Trem: On';
  trainToggle.classList.toggle('active', !paused);
});

document.getElementById('undo-btn')?.addEventListener('click', () => {
  if (diorama.undo()) refreshProgressAndSave();
});

document.getElementById('redo-btn')?.addEventListener('click', () => {
  if (diorama.redo()) refreshProgressAndSave();
});

window.addEventListener('keydown', (e) => {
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
        const label = activeTool === 'bridge_ramp' ? 'Rampa de Ponte' : 'Rampa';
        statusHint.textContent = `${label} (${diorama.getRampDirectionLabel()}) · Scroll ou R: Girar · Clique: Aplicar`;
      }
    } else if (isLampTool(activeTool)) {
      diorama.rotateLamp(1);
      if (statusHint) {
        statusHint.textContent = `Poste: ${diorama.getLampDirectionLabel()} · Scroll/R girar (45°) · clique no canto/borda`;
      }
    } else if (isStructureTool(activeTool) || isTreeTool(activeTool)) {
      diorama.rotateStructure(1);
      if (statusHint) {
        statusHint.textContent = `Estrutura (Frente: ${diorama.getStructureDirectionLabel()}) · Scroll ou R: Girar · Clique: Construir`;
      }
    } else {
      diorama.rotatePlacement();
    }
  } else if (e.code === 'KeyF') {
    setPhotoMode(!photoMode);
  } else if (e.code === 'KeyX') {
    xrayUserEnabled = !xrayUserEnabled;
    syncXRayState();
  } else if (e.code === 'Escape' && photoMode) {
    setPhotoMode(false);
  }
});

// Auto-load saved diorama on startup
const saved = saveSystem.load();
if (saved) {
  diorama.loadSnapshot(saved.snapshot);
  cozy.setUnlockedIds(saved.unlockedPostcards ?? []);
  if (saved.timePreset) {
    atmosphere.setPreset(saved.timePreset);
    document.querySelectorAll('[data-time]').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.time === saved.timePreset);
    });
  }
}
refreshProgressAndSave(false);
renderPostcardModal();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  isoCamera.resize(window.innerWidth / window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  isoCamera.update(dt);
  atmosphere.update(dt);
  diorama.update(dt, elapsed, atmosphere.getLanternStrength());

  renderer.render(scene, isoCamera.camera);
});
