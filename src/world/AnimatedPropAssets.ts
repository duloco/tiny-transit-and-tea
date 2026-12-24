import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type AnimatedPropVariant = 'windmill' | 'waterwheel';

export const ANIMATED_PROP_VARIANTS: { id: AnimatedPropVariant; label: string }[] = [
  { id: 'windmill', label: 'Moinho' },
  { id: 'waterwheel', label: 'Roda d’Água' },
];

export interface SpinPart {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

export interface AnimatedPropVisual {
  group: THREE.Group;
  spinParts: SpinPart[];
  windowMat?: THREE.MeshStandardMaterial;
  glowMat?: THREE.MeshStandardMaterial;
  lightOffset?: THREE.Vector3;
}

const C = {
  stucco: 0xf2e8d6,
  stuccoShade: 0xe2d4bc,
  stone: 0x87837b,
  stoneLight: 0xa29d94,
  stoneDark: 0x67635c,
  woodDark: 0x5c3e27,
  woodMid: 0x8a5f40,
  woodLight: 0xb78b5e,
  roof: 0xc26946,
  roofDark: 0xa05134,
  sailCloth: 0xfaefd8,
  sailTrim: 0xd8c39b,
  moss: 0x6e9453,
  bush: 0x5c8248,
  iron: 0x3b3d40,
  brass: 0xd6a64c,
  flowerRed: 0xd96152,
  flowerGold: 0xebb84d,
  foam: 0xdff5f7,
};

const opaqueMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  metalness: 0.0,
  flatShading: true,
});

const foamMat = new THREE.MeshStandardMaterial({
  color: C.foam,
  roughness: 0.35,
  transparent: true,
  opacity: 0.72,
  flatShading: true,
});

const geoCache = new Map<string, THREE.BufferGeometry>();

const _color = new THREE.Color();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

function push(
  bucket: THREE.BufferGeometry[],
  rawGeo: THREE.BufferGeometry,
  hex: number,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();

  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _pos.set(px, py, pz);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  geo.applyMatrix4(_mat);

  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  _color.setHex(hex);
  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    colors[idx] = _color.r;
    colors[idx + 1] = _color.g;
    colors[idx + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  bucket.push(geo);
}

function mergeBucket(bucket: THREE.BufferGeometry[], label: string): THREE.BufferGeometry {
  const merged = mergeGeometries(bucket, false);
  for (const g of bucket) g.dispose();
  if (!merged) throw new Error(`Failed to merge ${label}`);
  merged.computeVertexNormals();
  return merged;
}

function buildWindmillBodyGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Stone circular foundation & grassy rim pebbles
  push(b, new THREE.CylinderGeometry(0.32, 0.36, 0.14, 8), C.stone, 0, 0.07, 0);
  push(b, new THREE.CylinderGeometry(0.34, 0.37, 0.036, 8), C.stoneLight, 0, 0.145, 0);
  // Subtle stone base plinth accent
  push(b, new THREE.DodecahedronGeometry(0.068, 0), C.stoneLight, -0.28, 0.04, 0.24, 0.2, 0.5, 0.1, 1.15, 0.65, 0.9);
  push(b, new THREE.DodecahedronGeometry(0.052, 0), C.stone, 0.28, 0.03, -0.22, 0.1, 0.9, 0.2, 1.1, 0.6, 0.95);
  push(b, new THREE.IcosahedronGeometry(0.085, 0), C.moss, -0.25, 0.05, -0.20, 0, 0, 0, 1.2, 0.72, 1.0);
  push(b, new THREE.IcosahedronGeometry(0.068, 0), C.bush, 0.26, 0.045, 0.22, 0, 0, 0, 1.15, 0.72, 1.0);

  // Tapered cream stucco tower
  push(b, new THREE.CylinderGeometry(0.21, 0.30, 0.68, 8), C.stucco, 0, 0.49, 0);
  // Mid timber belt collar
  push(b, new THREE.CylinderGeometry(0.262, 0.272, 0.042, 8), C.woodDark, 0, 0.46, 0);
  // Upper timber gallery ring
  push(b, new THREE.CylinderGeometry(0.232, 0.222, 0.048, 8), C.woodDark, 0, 0.82, 0);

  // Terracotta conical cap roof
  push(b, new THREE.ConeGeometry(0.275, 0.30, 8), C.roof, 0, 0.985, 0);
  push(b, new THREE.CylinderGeometry(0.012, 0.018, 0.10, 5), C.brass, 0, 1.15, 0);
  push(b, new THREE.SphereGeometry(0.024, 6, 4), C.brass, 0, 1.20, 0);

  // Front wooden dormer housing for the sail axle (+Z)
  push(b, new THREE.BoxGeometry(0.14, 0.12, 0.16), C.woodMid, 0, 0.86, 0.20);
  push(b, new THREE.BoxGeometry(0.17, 0.03, 0.18), C.roofDark, 0, 0.92, 0.20, 0.18, 0, 0);
  // Rear wooden maintenance ladder resting cleanly against the stone base & mid gallery collar
  push(b, new THREE.BoxGeometry(0.022, 0.56, 0.024), C.woodDark, -0.075, 0.31, -0.345, 0.22, 0, 0);
  push(b, new THREE.BoxGeometry(0.022, 0.56, 0.024), C.woodDark, 0.075, 0.31, -0.345, 0.22, 0, 0);
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const ry = 0.14 + t * 0.38;
    const rz = -0.385 + t * 0.086;
    push(b, new THREE.BoxGeometry(0.16, 0.018, 0.022), C.woodMid, 0, ry, rz);
  }

  // Cute recessed arched front door (+Z) with step & tiny flower box
  push(b, new THREE.BoxGeometry(0.16, 0.22, 0.04), C.woodDark, 0, 0.25, 0.285);
  push(b, new THREE.BoxGeometry(0.12, 0.19, 0.045), C.woodMid, 0, 0.24, 0.295);
  push(b, new THREE.BoxGeometry(0.20, 0.036, 0.10), C.stoneLight, 0, 0.165, 0.33);
  // Tiny side flower box on right wall
  push(b, new THREE.BoxGeometry(0.045, 0.042, 0.14), C.woodMid, 0.265, 0.49, 0);
  push(b, new THREE.DodecahedronGeometry(0.024, 0), C.flowerRed, 0.27, 0.525, -0.035);
  push(b, new THREE.DodecahedronGeometry(0.022, 0), C.flowerGold, 0.27, 0.525, 0.03);

  return mergeBucket(b, 'windmill_body');
}

function buildWindmillSailsGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Central iron/brass hub centered at (0, 0, 0)
  push(b, new THREE.CylinderGeometry(0.042, 0.048, 0.10, 7), C.woodDark, 0, 0, 0.02, Math.PI / 2, 0, 0);
  push(b, new THREE.SphereGeometry(0.032, 6, 4), C.brass, 0, 0, 0.07);

  // 4 radial lattice windmill sails with warm cream cloth blades (slight pitch twist)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const armLen = 0.56;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Main wooden spar radiating outward in XY plane
    push(
      b,
      new THREE.BoxGeometry(0.028, armLen, 0.026),
      C.woodDark,
      -sin * (armLen * 0.5),
      cos * (armLen * 0.5),
      0.035,
      0,
      0,
      a,
    );
    // Offset cream cloth sail panel alongside the spar
    const sailW = 0.135;
    const sailL = 0.40;
    const midR = 0.34;
    // Local sail frame: rotated around Z by `a`, offset laterally along rotated +X
    const sx = -sin * midR + cos * (sailW * 0.5 + 0.01);
    const sy = cos * midR + sin * (sailW * 0.5 + 0.01);
    push(
      b,
      new THREE.BoxGeometry(sailW, sailL, 0.012),
      C.sailCloth,
      sx,
      sy,
      0.042,
      0.16,
      0.0,
      a,
    );
    // Cross lattice ribs on each sail
    for (const rOff of [0.18, 0.30, 0.42, 0.52]) {
      const rx = -sin * rOff + cos * (sailW * 0.5 + 0.01);
      const ry = cos * rOff + sin * (sailW * 0.5 + 0.01);
      push(
        b,
        new THREE.BoxGeometry(sailW + 0.016, 0.014, 0.018),
        C.sailTrim,
        rx,
        ry,
        0.048,
        0.16,
        0.0,
        a,
      );
    }
  }
  return mergeBucket(b, 'windmill_sails');
}

function buildWaterwheelBaseGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Two low stone masonry stream abutments supporting the axle on the sides
  push(b, new THREE.BoxGeometry(0.18, 0.34, 0.58), C.stone, -0.34, 0.07, 0);
  push(b, new THREE.BoxGeometry(0.20, 0.04, 0.62), C.stoneLight, -0.34, 0.25, 0);
  push(b, new THREE.BoxGeometry(0.18, 0.30, 0.44), C.stoneDark, 0.34, 0.05, 0);
  push(b, new THREE.BoxGeometry(0.20, 0.036, 0.48), C.stoneLight, 0.34, 0.21, 0);

  // Small moss cushions on stones
  push(b, new THREE.IcosahedronGeometry(0.058, 0), C.moss, -0.35, 0.27, -0.22, 0, 0, 0, 1.3, 0.42, 1.1);
  push(b, new THREE.IcosahedronGeometry(0.048, 0), C.bush, 0.35, 0.23, 0.16, 0, 0, 0, 1.2, 0.4, 1.0);

  // Sturdy timber A-frame mill shelter posts on the left abutment
  push(b, new THREE.BoxGeometry(0.055, 0.38, 0.055), C.woodDark, -0.34, 0.45, -0.22);
  push(b, new THREE.BoxGeometry(0.055, 0.38, 0.055), C.woodDark, -0.34, 0.45, 0.22);
  push(b, new THREE.BoxGeometry(0.05, 0.05, 0.52), C.woodDark, -0.34, 0.64, 0);
  // Sloped cozy terracotta mini-canopy roof sheltering the mill side
  push(b, new THREE.BoxGeometry(0.32, 0.032, 0.58), C.roof, -0.34, 0.68, 0, 0, 0, 0.32);
  push(b, new THREE.BoxGeometry(0.06, 0.04, 0.60), C.roofDark, -0.34, 0.72, 0);
  // Timber walkway plank over the back edge (pushed cleanly clear of the spinning paddles)
  push(b, new THREE.BoxGeometry(0.86, 0.036, 0.11), C.woodLight, 0, 0.27, -0.425);
  push(b, new THREE.BoxGeometry(0.04, 0.18, 0.04), C.woodDark, -0.38, 0.37, -0.455);
  push(b, new THREE.BoxGeometry(0.04, 0.18, 0.04), C.woodDark, 0.38, 0.37, -0.455);
  push(b, new THREE.BoxGeometry(0.80, 0.025, 0.025), C.woodDark, 0, 0.45, -0.455);

  // Small horizontal timber axle bearing bracket on right stone pier
  push(b, new THREE.BoxGeometry(0.08, 0.12, 0.10), C.woodDark, 0.32, 0.27, 0);
  push(b, new THREE.BoxGeometry(0.08, 0.12, 0.10), C.woodDark, -0.24, 0.27, 0);

  // Iron bracket for cozy riverside lantern on front-left post
  push(b, new THREE.BoxGeometry(0.018, 0.018, 0.10), C.iron, -0.34, 0.56, 0.28);
  push(b, new THREE.ConeGeometry(0.045, 0.032, 4), C.iron, -0.34, 0.545, 0.33, 0, Math.PI / 4, 0);

  return mergeBucket(b, 'waterwheel_base');
}

function buildWaterwheelSpinnerGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  const wheelR = 0.245;
  const wheelW = 0.24;

  // Central wooden & iron axle running cleanly along X
  push(b, new THREE.CylinderGeometry(0.036, 0.036, 0.64, 8), C.woodDark, 0, 0, 0, 0, 0, Math.PI / 2);
  push(b, new THREE.CylinderGeometry(0.052, 0.052, 0.04, 8), C.iron, -wheelW * 0.5, 0, 0, 0, 0, Math.PI / 2);
  push(b, new THREE.CylinderGeometry(0.052, 0.052, 0.04, 8), C.iron, wheelW * 0.5, 0, 0, 0, 0, Math.PI / 2);

  // Two clean continuous circular wooden rim rings + inner iron bands (rotated into YZ plane)
  for (const wx of [-wheelW * 0.5, wheelW * 0.5]) {
    push(b, new THREE.TorusGeometry(wheelR, 0.026, 6, 16), C.woodMid, wx, 0, 0, 0, Math.PI / 2, 0);
    push(b, new THREE.TorusGeometry(wheelR - 0.045, 0.013, 5, 16), C.woodDark, wx, 0, 0, 0, Math.PI / 2, 0);
  }

  // 8 crisp radial spokes (rotated cleanly around X so they meet both circular rims dead-on)
  const spokeCount = 8;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    for (const wx of [-wheelW * 0.5, wheelW * 0.5]) {
      push(b, new THREE.BoxGeometry(0.024, wheelR * 2.0, 0.028), C.woodDark, wx, 0, 0, a, 0, 0);
    }
  }

  // 10 evenly spaced broad wooden paddle blades sticking radially outward from the rim
  const paddleCount = 10;
  for (let i = 0; i < paddleCount; i++) {
    const a = (i / paddleCount) * Math.PI * 2;
    const pGeo = new THREE.BoxGeometry(wheelW + 0.05, 0.072, 0.022);
    // Offset radially along +Y in local space, THEN rotate around X so normal always faces tangentially
    pGeo.translate(0, wheelR + 0.02, 0);
    pGeo.rotateX(a);
    push(b, pGeo, i % 2 === 0 ? C.woodLight : C.woodMid);
  }

  return mergeBucket(b, 'waterwheel_spinner');
}

function getCachedGeo(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = geoCache.get(key);
  if (!geo) {
    geo = build();
    geoCache.set(key, geo);
  }
  return geo;
}

export function createAnimatedPropMesh(variant: AnimatedPropVariant): AnimatedPropVisual {
  const group = new THREE.Group();
  const spinParts: SpinPart[] = [];

  if (variant === 'windmill') {
    const body = new THREE.Mesh(getCachedGeo('windmill_body', buildWindmillBodyGeo), opaqueMat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.sharedGeo = true;
    group.add(body);

    const sails = new THREE.Mesh(getCachedGeo('windmill_sails', buildWindmillSailsGeo), opaqueMat);
    sails.position.set(0, 0.86, 0.285);
    sails.castShadow = true;
    sails.receiveShadow = true;
    sails.userData.sharedGeo = true;
    group.add(sails);
    spinParts.push({ obj: sails, axis: 'z', speed: -0.95 });

    const windowMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc864,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const winA = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.025), windowMat);
    winA.position.set(0, 0.62, 0.245);
    group.add(winA);
    const winB = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.085, 0.085), windowMat);
    winB.position.set(0.245, 0.60, 0);
    group.add(winB);

    return { group, spinParts, windowMat };
  }

  // waterwheel — placed over water tiles (y sits at water level ~0.14)
  const base = new THREE.Mesh(getCachedGeo('waterwheel_base', buildWaterwheelBaseGeo), opaqueMat);
  base.castShadow = true;
  base.receiveShadow = true;
  base.userData.sharedGeo = true;
  group.add(base);

  const wheel = new THREE.Mesh(getCachedGeo('waterwheel_spinner', buildWaterwheelSpinnerGeo), opaqueMat);
  wheel.position.set(0.04, 0.22, 0.01);
  wheel.castShadow = true;
  wheel.receiveShadow = true;
  wheel.userData.sharedGeo = true;
  group.add(wheel);
  spinParts.push({ obj: wheel, axis: 'x', speed: 1.15 });

  // Soft water splash foam strip beneath the dipping wheel paddles
  const foamGeo = getCachedGeo('waterwheel_foam', () => {
    const fg = new THREE.CylinderGeometry(0.19, 0.22, 0.018, 9);
    fg.scale(0.95, 1, 1.35);
    return fg;
  });
  const foam = new THREE.Mesh(foamGeo, foamMat);
  foam.position.set(0.04, 0.015, 0);
  foam.userData.sharedGeo = true;
  group.add(foam);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffc662,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.048), glowMat);
  bulb.position.set(-0.34, 0.50, 0.33);
  group.add(bulb);

  return {
    group,
    spinParts,
    glowMat,
    lightOffset: bulb.position.clone(),
  };
}

export function generateAnimatedPropThumbnails(size = 88): Record<AnimatedPropVariant, string> {
  const result = {} as Record<AnimatedPropVariant, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8aa078, 1.38));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.48);
  dir.position.set(2.6, 4.0, 2.8);
  scene.add(dir);

  const grassMat = new THREE.MeshStandardMaterial({ color: 0x8cb86f, roughness: 0.9, flatShading: true });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x4eaab5, roughness: 0.25, flatShading: true });

  for (const { id } of ANIMATED_PROP_VARIANTS) {
    const { group } = createAnimatedPropMesh(id);
    let baseGeo: THREE.BufferGeometry;
    let cam: THREE.OrthographicCamera;
    if (id === 'windmill') {
      baseGeo = new THREE.CylinderGeometry(0.42, 0.45, 0.06, 8);
      const base = new THREE.Mesh(baseGeo, grassMat);
      base.position.y = -0.03;
      group.add(base);
      cam = new THREE.OrthographicCamera(-0.82, 0.82, 0.82, -0.82, 0.1, 12);
      cam.position.set(2.8, 2.1, 2.9);
      cam.lookAt(0, 0.62, 0);
    } else {
      baseGeo = new THREE.BoxGeometry(0.92, 0.06, 0.92);
      const base = new THREE.Mesh(baseGeo, waterMat);
      base.position.y = -0.03;
      group.add(base);
      cam = new THREE.OrthographicCamera(-0.68, 0.68, 0.68, -0.68, 0.1, 12);
      cam.position.set(2.5, 1.75, 2.6);
      cam.lookAt(0, 0.30, 0);
    }
    scene.add(group);
    offRenderer.render(scene, cam);
    result[id] = offRenderer.domElement.toDataURL('image/png');
    scene.remove(group);
    baseGeo.dispose();
  }

  grassMat.dispose();
  waterMat.dispose();
  offRenderer.dispose();
  return result;
}
