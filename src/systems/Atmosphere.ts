import * as THREE from 'three';

export type TimePreset = 'morning' | 'autumn' | 'twilight';
export type SkyTheme = 'valley' | 'desert';

interface SkyPalette {
  zenith: number;
  mid: number;
  horizon: number;
  nadir: number;
  cloudBase: number;
  cloudLit: number;
  hillFar: number;
  hillNear: number;
  sun: number;
  stars: number;
  hillAmp: number;
  cloudSharpness: number;
  hillOpacity: number;
  sunGlow: number;
}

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
  dome: SkyPalette;
  desertDome: Partial<SkyPalette>;
}

const DARK_BACKDROP: Record<TimePreset, number> = {
  morning: 0x1d232f,
  autumn: 0x221d24,
  twilight: 0x151b29,
};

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
    dome: {
      zenith: 0x2a66ba,
      mid: 0x68a3e0,
      horizon: 0xdbe8ef,
      nadir: 0x90abc4,
      cloudBase: 0x95aec8,
      cloudLit: 0xffffff,
      hillFar: 0x5c8499,
      hillNear: 0x3f6960,
      sun: 0xffe49e,
      stars: 0.0,
      hillAmp: 1.15,
      cloudSharpness: 1.0,
      hillOpacity: 0.85,
      sunGlow: 1.25,
    },
    desertDome: {
      zenith: 0x2661b5,
      mid: 0x73aad8,
      horizon: 0xeed1a8,
      nadir: 0xbaa080,
      cloudBase: 0xbda790,
      cloudLit: 0xfff3dc,
      hillFar: 0xb88d60,
      hillNear: 0x91663f,
      hillAmp: 0.78,
    },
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
    dome: {
      zenith: 0x26407a,
      mid: 0xb56468,
      horizon: 0xf5a056,
      nadir: 0x915f58,
      cloudBase: 0x74465d,
      cloudLit: 0xffd085,
      hillFar: 0x6c4a58,
      hillNear: 0x4b3238,
      sun: 0xffb35c,
      stars: 0.14,
      hillAmp: 1.15,
      cloudSharpness: 1.0,
      hillOpacity: 0.88,
      sunGlow: 1.45,
    },
    desertDome: {
      zenith: 0x2b3b72,
      mid: 0xc26853,
      horizon: 0xf2934b,
      nadir: 0x9e634a,
      cloudBase: 0x7e4647,
      cloudLit: 0xffca7a,
      hillFar: 0x8c5045,
      hillNear: 0x63332c,
      hillAmp: 0.78,
    },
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
    dome: {
      zenith: 0x131d36,
      mid: 0x283a61,
      horizon: 0x4b5d82,
      nadir: 0x1f2a42,
      cloudBase: 0x223150,
      cloudLit: 0x839bc9,
      hillFar: 0x293754,
      hillNear: 0x1b263d,
      sun: 0xe3ecff,
      stars: 1.0,
      hillAmp: 1.0,
      cloudSharpness: 0.0,
      hillOpacity: 0.55,
      sunGlow: 1.0,
    },
    desertDome: {
      zenith: 0x171d33,
      mid: 0x333c5d,
      horizon: 0x5c5c78,
      nadir: 0x26283c,
      cloudBase: 0x2d324d,
      cloudLit: 0x9aa3c4,
      hillFar: 0x38384f,
      hillNear: 0x272638,
      hillAmp: 0.68,
    },
  },
};

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform vec3 uCloudBase;
  uniform vec3 uCloudLit;
  uniform vec3 uHillFar;
  uniform vec3 uHillNear;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uStars;
  uniform float uCloudBoost;
  uniform float uSunVisibility;
  uniform float uHillAmp;
  uniform float uDesert;
  uniform float uCloudSharpness;
  uniform float uHillOpacity;
  uniform float uSunGlow;

  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  float starField(vec3 d) {
    vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415926 + 0.5);
    vec2 g = uv * vec2(140.0, 70.0);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float rnd = hash21(id);
    if (rnd < 0.965) return 0.0;
    vec2 off = vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5;
    float dist = length(f - off * 0.45);
    float twinkle = 0.62 + 0.38 * sin(uTime * (1.2 + rnd * 2.4) + rnd * 50.0);
    return smoothstep(0.18, 0.02, dist) * twinkle;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);

    // 1. Painterly Tiny-Glade sky gradient (upper sky + sunlit cloud-sea below)
    vec3 col;
    if (y >= 0.0) {
      float tMid = smoothstep(0.0, 0.34, y);
      float tZen = smoothstep(0.24, 0.92, y);
      col = mix(uHorizon, uMid, tMid);
      col = mix(col, uZenith, tZen);
    } else {
      float tLow = smoothstep(0.0, -0.58, y);
      col = mix(uHorizon, uNadir, tLow);
    }

    // Warm atmospheric sun/horizon glow
    float horizonGlow = exp(-abs(y) * 5.2) * pow(sunDot, 2.2) * uSunVisibility;
    col = mix(col, uSunColor, clamp(horizonGlow * 0.38 * uSunGlow, 0.0, 0.52));

    // 2. Soft sun / pale moon disc + delicate halo
    float discSize = uStars > 0.5 ? 0.9986 : 0.9972;
    float discSoft = uStars > 0.5 ? 0.9975 : 0.9950;
    float sunDisc = smoothstep(discSoft, discSize, sunDot);
    float sunHalo = pow(sunDot, 24.0) * 0.28 + pow(sunDot, 6.0) * 0.12;
    float aboveHorizon = smoothstep(-0.04, 0.09, y);
    col += uSunColor * (sunHalo * 0.85 + sunDisc * 1.15) * aboveHorizon * uSunVisibility * uSunGlow;

    // 3. Delicate twinkling stars (upper clear sky during twilight)
    float cloudMask = 0.0;
    if (y > 0.02) {
      // Soft painterly clouds projected on curved sky dome
      vec2 skyUv = dir.xz / (y + 0.19);
      vec2 wind = vec2(uTime * 0.011, uTime * 0.004);
      float baseNoise = fbm(skyUv * 0.52 + wind);
      float warp = fbm(skyUv * 0.34 - wind * 0.6 + vec2(4.2, 1.8));
      float cloudRaw = baseNoise * 0.72 + warp * 0.38;
      float threshold = mix(0.56, 0.49, uCloudSharpness) - uCloudBoost;
      float cloudWidth = mix(0.26, 0.20, uCloudSharpness);
      float cloudDensity = smoothstep(threshold, threshold + cloudWidth, cloudRaw);
      float cloudFade = smoothstep(0.02, 0.18, y) * (1.0 - smoothstep(0.84, 1.0, y) * 0.25);
      cloudDensity *= cloudFade * mix(0.88, 0.96, uCloudSharpness);
      cloudMask = cloudDensity;

      // Subtle painted lighting on cloud underside/edge facing the sun
      float litSample = fbm(skyUv * 0.52 + wind + normalize(uSunDir.xz + 0.001) * 0.14);
      float rimPower = mix(1.8, 3.0, uCloudSharpness);
      float sunRim = clamp(mix(0.45, 0.32, uCloudSharpness) + (baseNoise - litSample) * rimPower + pow(sunDot, 3.0) * 0.35, 0.0, 1.0);
      vec3 cloudCol = mix(uCloudBase, uCloudLit, sunRim * (1.0 - uCloudBoost * 0.45));

      if (uStars > 0.01) {
        float starMask = smoothstep(0.08, 0.36, y) * (1.0 - cloudDensity * 0.92);
        col += vec3(0.95, 0.97, 1.0) * starField(dir) * starMask * uStars * 0.95;
      }

      col = mix(col, cloudCol, cloudDensity);
    }

    // 4. Soft distant misty valley ridges / dunes melted into the horizon
    float angle = atan(dir.z, dir.x);
    float ridgeFar = (0.042 + 0.026 * sin(angle * 3.0 + 0.8) + 0.015 * sin(angle * 7.0 - 1.1) + 0.008 * cos(angle * 11.0)) * uHillAmp;
    float ridgeNear = (0.022 + 0.016 * sin(angle * 4.0 + 2.3) + 0.011 * sin(angle * 9.0 + 0.5) + 0.006 * sin(angle * 13.0)) * uHillAmp;
    // Gently soften desert dunes compared to alpine hills
    float ridgeSoft = mix(0.018, 0.032, uDesert);
    float farMask = smoothstep(ridgeFar + ridgeSoft, ridgeFar - ridgeSoft * 0.65, y) * smoothstep(-0.06, 0.005, y);
    float nearMask = smoothstep(ridgeNear + ridgeSoft * 0.8, ridgeNear - ridgeSoft * 0.65, y) * smoothstep(-0.055, 0.002, y);
    float hazeAlpha = uHillOpacity * (1.0 - uCloudBoost * 0.35);
    col = mix(col, mix(uHillFar, uHorizon, mix(0.38, 0.16, uCloudSharpness)), farMask * hazeAlpha);
    col = mix(col, mix(uHillNear, uHorizon, mix(0.28, 0.10, uCloudSharpness)), nearMask * hazeAlpha * 0.92);

    // 5. Lower hemisphere sunlit cloud-sea mist (so peeking below diorama edges looks dreamy)
    if (y < 0.04) {
      vec2 mistUv = dir.xz / (abs(y) + 0.28);
      vec2 mistDrift = vec2(uTime * 0.008, -uTime * 0.005);
      float m = vnoise(mistUv * 1.1 + mistDrift) * 0.65 + vnoise(mistUv * 2.1 - mistDrift * 0.7) * 0.35;
      float mistBand = smoothstep(0.04, -0.18, y);
      float wisp = smoothstep(0.38, 0.82, m) * mistBand * 0.36;
      vec3 mistCol = mix(uHorizon, uCloudLit, 0.35);
      col = mix(col, mistCol, wisp);
      // Soft atmospheric veil right across the horizon seam (y = 0)
      float seam = exp(-abs(y) * 26.0) * 0.32;
      col = mix(col, uHorizon, seam);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Atmosphere {
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;

  private targetPreset: TimePreset = 'morning';
  private theme: SkyTheme = 'valley';
  private darkBackdrop = false;
  private currentLanternStrength = PRESETS.morning.lanternStrength;
  private readonly bgColor = new THREE.Color(PRESETS.morning.sky);
  private readonly targetBg = new THREE.Color(PRESETS.morning.sky);
  private readonly scratchColor = new THREE.Color();
  private readonly scratchVec = new THREE.Vector3();

  private readonly skyDome: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private skyTime = 0;
  private skyDesertBlend = 0;
  private skyCloudBoost = 0;
  private skySunVisibility = 1;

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

    // Procedural Tiny-Glade style sky dome (visible only during Cinematic Mode)
    const d0 = initial.dome;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(d0.zenith) },
        uMid: { value: new THREE.Color(d0.mid) },
        uHorizon: { value: new THREE.Color(d0.horizon) },
        uNadir: { value: new THREE.Color(d0.nadir) },
        uCloudBase: { value: new THREE.Color(d0.cloudBase) },
        uCloudLit: { value: new THREE.Color(d0.cloudLit) },
        uHillFar: { value: new THREE.Color(d0.hillFar) },
        uHillNear: { value: new THREE.Color(d0.hillNear) },
        uSunColor: { value: new THREE.Color(d0.sun) },
        uSunDir: { value: new THREE.Vector3(...initial.sunPos).normalize() },
        uTime: { value: 0 },
        uStars: { value: d0.stars },
        uCloudBoost: { value: 0 },
        uSunVisibility: { value: 1 },
        uHillAmp: { value: d0.hillAmp },
        uDesert: { value: 0 },
        uCloudSharpness: { value: d0.cloudSharpness },
        uHillOpacity: { value: d0.hillOpacity },
        uSunGlow: { value: d0.sunGlow },
      },
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(85, 32, 20), this.skyMat);
    this.skyDome.visible = false;
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);
  }

  public setTheme(theme: SkyTheme): void {
    this.theme = theme;
  }

  public setDarkBackdrop(enabled: boolean, immediate = false): void {
    this.darkBackdrop = enabled;
    const hex =
      enabled && !this.skyDome.visible
        ? DARK_BACKDROP[this.targetPreset]
        : PRESETS[this.targetPreset].sky;
    this.targetBg.setHex(hex);
    if (immediate) {
      this.bgColor.setHex(hex);
      this.fog.color.setHex(hex);
      this.fog.density =
        enabled && !this.skyDome.visible
          ? PRESETS[this.targetPreset].fogDensity * 0.65
          : PRESETS[this.targetPreset].fogDensity;
    }
  }

  private prevSkyVis = false;
  private prevRainVis = false;
  private prevSnowVis = false;

  public setDepthPassMode(active: boolean): void {
    if (active) {
      this.prevSkyVis = this.skyDome.visible;
      this.prevRainVis = this.rainLines.visible;
      this.prevSnowVis = this.snowPoints.visible;
      this.skyDome.visible = false;
      this.rainLines.visible = false;
      this.snowPoints.visible = false;
    } else {
      this.skyDome.visible = this.prevSkyVis;
      this.rainLines.visible = this.prevRainVis;
      this.snowPoints.visible = this.prevSnowVis;
    }
  }

  public syncCineCamera(active: boolean, cameraPos?: THREE.Vector3): void {
    const wasVisible = this.skyDome.visible;
    this.skyDome.visible = active;
    if (active) {
      if (cameraPos) this.skyDome.position.copy(cameraPos);
      if (!wasVisible) this.applySkyUniforms(1.0);
    }
  }

  private applySkyUniforms(damp: number): void {
    const cfg = PRESETS[this.targetPreset];
    const dome = cfg.dome;
    const over = this.theme === 'desert' ? cfg.desertDome : undefined;
    const targetDesert = this.theme === 'desert' ? 1 : 0;
    const targetCloudBoost = this.rainEnabled ? 0.16 : this.snowEnabled ? 0.10 : 0.0;
    const targetSunVis = this.rainEnabled ? 0.28 : this.snowEnabled ? 0.45 : 1.0;

    this.skyDesertBlend = THREE.MathUtils.lerp(this.skyDesertBlend, targetDesert, damp);
    this.skyCloudBoost = THREE.MathUtils.lerp(this.skyCloudBoost, targetCloudBoost, damp);
    this.skySunVisibility = THREE.MathUtils.lerp(this.skySunVisibility, targetSunVis, damp);

    const u = this.skyMat.uniforms;
    u.uZenith.value.lerp(this.scratchColor.setHex(over?.zenith ?? dome.zenith), damp);
    u.uMid.value.lerp(this.scratchColor.setHex(over?.mid ?? dome.mid), damp);
    u.uHorizon.value.lerp(this.scratchColor.setHex(over?.horizon ?? dome.horizon), damp);
    u.uNadir.value.lerp(this.scratchColor.setHex(over?.nadir ?? dome.nadir), damp);
    u.uCloudBase.value.lerp(this.scratchColor.setHex(over?.cloudBase ?? dome.cloudBase), damp);
    u.uCloudLit.value.lerp(this.scratchColor.setHex(over?.cloudLit ?? dome.cloudLit), damp);
    u.uHillFar.value.lerp(this.scratchColor.setHex(over?.hillFar ?? dome.hillFar), damp);
    u.uHillNear.value.lerp(this.scratchColor.setHex(over?.hillNear ?? dome.hillNear), damp);
    u.uSunColor.value.lerp(this.scratchColor.setHex(over?.sun ?? dome.sun), damp);
    u.uSunDir.value.copy(this.sunLight.position).normalize();
    u.uTime.value = this.skyTime;
    u.uStars.value = THREE.MathUtils.lerp(u.uStars.value, dome.stars, damp);
    u.uCloudBoost.value = this.skyCloudBoost;
    u.uSunVisibility.value = this.skySunVisibility;
    u.uHillAmp.value = THREE.MathUtils.lerp(u.uHillAmp.value, over?.hillAmp ?? dome.hillAmp, damp);
    u.uDesert.value = this.skyDesertBlend;
    u.uCloudSharpness.value = THREE.MathUtils.lerp(u.uCloudSharpness.value, dome.cloudSharpness, damp);
    u.uHillOpacity.value = THREE.MathUtils.lerp(u.uHillOpacity.value, dome.hillOpacity, damp);
    u.uSunGlow.value = THREE.MathUtils.lerp(u.uSunGlow.value, dome.sunGlow, damp);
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

    const useDarkBg = this.darkBackdrop && !this.skyDome.visible;
    this.targetBg.setHex(useDarkBg ? DARK_BACKDROP[this.targetPreset] : cfg.sky);
    this.bgColor.lerp(this.targetBg, damp);
    this.fog.color.copy(this.bgColor);
    this.fog.density = THREE.MathUtils.lerp(
      this.fog.density,
      useDarkBg ? cfg.fogDensity * 0.65 : cfg.fogDensity,
      damp,
    );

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

    // Update procedural Tiny-Glade sky dome uniforms
    if (this.skyDome.visible) {
      this.skyTime += dt;
      this.applySkyUniforms(damp);
    }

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
