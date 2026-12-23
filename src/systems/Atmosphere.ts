import * as THREE from 'three';

export type TimePreset = 'morning' | 'autumn' | 'twilight';

interface PresetConfig {
  sky: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  fogDensity: number;
  lanternStrength: number;
}

const PRESETS: Record<TimePreset, PresetConfig> = {
  morning: {
    sky: 0xe6eff2,
    hemiSky: 0xfff8eb,
    hemiGround: 0x7c946b,
    hemiIntensity: 1.05,
    sunColor: 0xfff1d6,
    sunIntensity: 1.85,
    sunPos: [16, 24, 12],
    fogDensity: 0.0085,
    lanternStrength: 0.15,
  },
  autumn: {
    sky: 0xf4dec6,
    hemiSky: 0xffd7a8,
    hemiGround: 0x8b6748,
    hemiIntensity: 0.95,
    sunColor: 0xffb36b,
    sunIntensity: 2.1,
    sunPos: [20, 14, 10],
    fogDensity: 0.011,
    lanternStrength: 0.55,
  },
  twilight: {
    sky: 0x26314a,
    hemiSky: 0x6f85b8,
    hemiGround: 0x2a2f3d,
    hemiIntensity: 0.72,
    sunColor: 0xaec4ff,
    sunIntensity: 0.7,
    sunPos: [-14, 18, -12],
    fogDensity: 0.012,
    lanternStrength: 1.45,
  },
};

export class Atmosphere {
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;

  private targetPreset: TimePreset = 'morning';
  private currentLanternStrength = PRESETS.morning.lanternStrength;
  private readonly bgColor = new THREE.Color(PRESETS.morning.sky);
  private readonly targetBg = new THREE.Color(PRESETS.morning.sky);
  private readonly scratchColor = new THREE.Color();
  private readonly scratchVec = new THREE.Vector3();

  private rainEnabled = false;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainCount = 150;

  private snowEnabled = false;
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowPhases: Float32Array;
  private readonly snowCount = 220;
  private snowTime = 0;
  private weatherSpan = 18;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const initial = PRESETS.morning;

    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2(initial.sky, initial.fogDensity);
    this.scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight(
      initial.hemiSky,
      initial.hemiGround,
      initial.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initial.sunColor, initial.sunIntensity);
    this.sunLight.position.set(...initial.sunPos);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    const d = 15;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);

    // Lightweight falling rain streaks
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (Math.random() - 0.5) * 18;
      const y = Math.random() * 10 + 0.5;
      const z = (Math.random() - 0.5) * 18;
      const idx = i * 6;
      this.rainPositions[idx] = x;
      this.rainPositions[idx + 1] = y;
      this.rainPositions[idx + 2] = z;
      this.rainPositions[idx + 3] = x - 0.08;
      this.rainPositions[idx + 4] = y - 0.42;
      this.rainPositions[idx + 5] = z;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe2f0,
      transparent: true,
      opacity: 0.45,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Lightweight gentle falling snow
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowPhases = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      const idx = i * 3;
      this.snowPositions[idx] = (Math.random() - 0.5) * 18;
      this.snowPositions[idx + 1] = Math.random() * 10 + 0.5;
      this.snowPositions[idx + 2] = (Math.random() - 0.5) * 18;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 4.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  public setPreset(preset: TimePreset): void {
    this.targetPreset = preset;
    this.targetBg.setHex(PRESETS[preset].sky);
  }

  public getPreset(): TimePreset {
    return this.targetPreset;
  }

  public setRain(enabled: boolean): void {
    this.rainEnabled = enabled;
    this.rainLines.visible = enabled;
  }

  public setSnow(enabled: boolean): void {
    this.snowEnabled = enabled;
    this.snowPoints.visible = enabled;
  }

  public setBoardSize(gridSize: number): void {
    const nextSpan = Math.max(18, gridSize + 2);
    const d = Math.max(15, gridSize * 0.92);
    const cam = this.sunLight.shadow.camera;
    if (Math.abs(cam.right - d) > 0.05) {
      cam.left = -d;
      cam.right = d;
      cam.top = d;
      cam.bottom = -d;
      cam.updateProjectionMatrix();
    }
    if (Math.abs(this.weatherSpan - nextSpan) > 0.05) {
      this.weatherSpan = nextSpan;
      for (let i = 0; i < this.rainCount; i++) {
        const x = (Math.random() - 0.5) * nextSpan;
        const y = Math.random() * 10 + 0.5;
        const z = (Math.random() - 0.5) * nextSpan;
        const idx = i * 6;
        this.rainPositions[idx] = x;
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 2] = z;
        this.rainPositions[idx + 3] = x - 0.08;
        this.rainPositions[idx + 4] = y - 0.42;
        this.rainPositions[idx + 5] = z;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;

      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        this.snowPositions[idx] = (Math.random() - 0.5) * nextSpan;
        this.snowPositions[idx + 1] = Math.random() * 10 + 0.5;
        this.snowPositions[idx + 2] = (Math.random() - 0.5) * nextSpan;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  public getLanternStrength(): number {
    return this.currentLanternStrength;
  }

  public update(dt: number): void {
    const cfg = PRESETS[this.targetPreset];
    const damp = 1 - Math.exp(-4.5 * dt);

    this.bgColor.lerp(this.targetBg, damp);
    this.fog.color.copy(this.bgColor);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, cfg.fogDensity, damp);

    this.hemiLight.color.lerp(this.scratchColor.setHex(cfg.hemiSky), damp);
    this.hemiLight.groundColor.lerp(this.scratchColor.setHex(cfg.hemiGround), damp);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      cfg.hemiIntensity,
      damp,
    );

    this.sunLight.color.lerp(this.scratchColor.setHex(cfg.sunColor), damp);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      cfg.sunIntensity,
      damp,
    );
    this.sunLight.position.lerp(this.scratchVec.set(...cfg.sunPos), damp);

    this.currentLanternStrength = THREE.MathUtils.lerp(
      this.currentLanternStrength,
      cfg.lanternStrength,
      damp,
    );

    if (this.rainEnabled) {
      const fallY = 11 * dt;
      const driftX = 2.1 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        this.rainPositions[idx] -= driftX;
        this.rainPositions[idx + 1] -= fallY;
        this.rainPositions[idx + 3] -= driftX;
        this.rainPositions[idx + 4] -= fallY;
        if (this.rainPositions[idx + 1] < 0) {
          const x = (Math.random() - 0.5) * this.weatherSpan;
          const y = 9 + Math.random() * 2;
          const z = (Math.random() - 0.5) * this.weatherSpan;
          this.rainPositions[idx] = x;
          this.rainPositions[idx + 1] = y;
          this.rainPositions[idx + 2] = z;
          this.rainPositions[idx + 3] = x - 0.08;
          this.rainPositions[idx + 4] = y - 0.42;
          this.rainPositions[idx + 5] = z;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    if (this.snowEnabled) {
      this.snowTime += dt;
      const fallY = 1.55 * dt;
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        const sway = Math.sin(this.snowTime * 1.4 + this.snowPhases[i]) * 0.45 * dt;
        this.snowPositions[idx] += sway;
        this.snowPositions[idx + 1] -= fallY;
        this.snowPositions[idx + 2] += sway * 0.6;
        if (this.snowPositions[idx + 1] < 0) {
          this.snowPositions[idx] = (Math.random() - 0.5) * this.weatherSpan;
          this.snowPositions[idx + 1] = 9.5 + Math.random() * 2;
          this.snowPositions[idx + 2] = (Math.random() - 0.5) * this.weatherSpan;
        }
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
