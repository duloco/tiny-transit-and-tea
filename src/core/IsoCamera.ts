import * as THREE from 'three';

const ISO_PITCH = Math.atan(1 / Math.SQRT2); // ~35.264° true isometric angle
const BASE_YAW = Math.PI / 4; // 45°
const MAX_ORBIT_YAW = THREE.MathUtils.degToRad(32); // ±32° subtle side orbit
const MIN_ORBIT_PITCH = -THREE.MathUtils.degToRad(18); // slightly lower angle
const MAX_ORBIT_PITCH = THREE.MathUtils.degToRad(24); // slightly higher angle

export class IsoCamera {
  public readonly camera: THREE.OrthographicCamera;
  private frustumSize = 16;

  private target = new THREE.Vector3(0, 0.5, 0);
  private currentTarget = new THREE.Vector3(0, 0.5, 0);

  private yawStep = 0;
  private orbitYawOffset = 0;
  private currentYaw = BASE_YAW;

  private orbitPitchOffset = 0;
  private currentPitch = ISO_PITCH;

  private targetZoom = 1.05;
  private currentZoom = 1.05;

  private readonly distance = 36;
  private readonly keys = new Set<string>();

  private isDragging = false;
  private isOrbitDragging = false;
  private orbitDragMoved = false;
  private orbitPointerId: number | null = null;
  private threeFingerMoved = false;
  private lastThreeMid = new THREE.Vector2();
  private dragMoved = false;
  private wasMultiTouch = false;
  private allowLeftDragPan = true;
  private allowTouchSinglePan = true;
  private allowWheelZoom = true;
  private lastPointer = new THREE.Vector2();
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastPinchMid = new THREE.Vector2();

  constructor(aspect: number, domElement: HTMLElement) {
    this.updateFrustumForAspect(aspect);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      150,
    );
    this.camera.zoom = this.currentZoom;
    this.camera.updateProjectionMatrix();

    this.bindEvents(domElement);
    this.applyTransform();
  }

  private updateFrustumForAspect(aspect: number): void {
    // Expand frustum slightly on portrait mobile screens so the island fits horizontally
    this.frustumSize = aspect < 1 ? THREE.MathUtils.clamp(16 / Math.max(0.62, aspect * 1.08), 16, 25) : 16;
  }

  public resize(aspect: number): void {
    this.updateFrustumForAspect(aspect);
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  public isMultiTouchActive(): boolean {
    return this.activePointers.size >= 2 || this.wasMultiTouch;
  }

  public rotateStep(delta: number): void {
    this.yawStep += delta;
  }

  public resetView(preserveZoom = false): void {
    this.target.set(0, 0.5, 0);
    if (!preserveZoom) {
      this.targetZoom = 1.05;
    }
    this.yawStep = 0;
    this.orbitYawOffset = 0;
    this.orbitPitchOffset = 0;
  }

  public resetOrbit(): void {
    this.orbitYawOffset = 0;
    this.orbitPitchOffset = 0;
  }

  public setLeftDragPan(enabled: boolean): void {
    this.allowLeftDragPan = enabled;
  }

  public setTouchSinglePan(enabled: boolean): void {
    this.allowTouchSinglePan = enabled;
  }

  public setWheelZoom(enabled: boolean): void {
    this.allowWheelZoom = enabled;
  }

  public wasDrag(): boolean {
    return this.dragMoved;
  }

  public update(dt: number): void {
    const panSpeed = (11 / this.currentZoom) * dt;
    const forward = new THREE.Vector3(
      -Math.sin(this.currentYaw),
      0,
      -Math.cos(this.currentYaw),
    ).normalize();
    const right = new THREE.Vector3(
      Math.cos(this.currentYaw),
      0,
      -Math.sin(this.currentYaw),
    ).normalize();

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      this.target.addScaledVector(forward, panSpeed);
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      this.target.addScaledVector(forward, -panSpeed);
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      this.target.addScaledVector(right, panSpeed);
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      this.target.addScaledVector(right, -panSpeed);
    }

    // Keep camera target comfortably within the diorama bounds
    this.target.x = THREE.MathUtils.clamp(this.target.x, -9, 9);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -9, 9);

    const damp = 1 - Math.exp(-10 * dt);
    this.currentTarget.lerp(this.target, damp);

    const targetYaw = BASE_YAW + this.yawStep * (Math.PI / 2) + this.orbitYawOffset;
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, targetYaw, damp);

    const targetPitch = ISO_PITCH + this.orbitPitchOffset;
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, targetPitch, damp);

    this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, this.targetZoom, damp);
    if (Math.abs(this.camera.zoom - this.currentZoom) > 0.0005) {
      this.camera.zoom = this.currentZoom;
      this.camera.updateProjectionMatrix();
    }

    this.applyTransform();
  }

  private applyTransform(): void {
    const horiz = Math.cos(this.currentPitch) * this.distance;
    const vert = Math.sin(this.currentPitch) * this.distance;

    this.camera.position.set(
      this.currentTarget.x + Math.sin(this.currentYaw) * horiz,
      this.currentTarget.y + vert,
      this.currentTarget.z + Math.cos(this.currentYaw) * horiz,
    );
    this.camera.lookAt(this.currentTarget);
  }

  private bindEvents(domElement: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyQ') {
        this.rotateStep(-1);
        return;
      }
      if (e.code === 'KeyE') {
        this.rotateStep(1);
        return;
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const panByDelta = (dx: number, dy: number): void => {
      const scale = (this.frustumSize / window.innerHeight) / this.currentZoom;
      const right = new THREE.Vector3(
        Math.cos(this.currentYaw),
        0,
        -Math.sin(this.currentYaw),
      ).normalize();
      const forward = new THREE.Vector3(
        -Math.sin(this.currentYaw),
        0,
        -Math.cos(this.currentYaw),
      ).normalize();

      this.target.addScaledVector(right, -dx * scale);
      this.target.addScaledVector(forward, dy * scale * 1.35);
    };

    const orbitByDelta = (dx: number, dy: number): void => {
      this.orbitYawOffset = THREE.MathUtils.clamp(
        this.orbitYawOffset - dx * 0.0055,
        -MAX_ORBIT_YAW,
        MAX_ORBIT_YAW,
      );
      this.orbitPitchOffset = THREE.MathUtils.clamp(
        this.orbitPitchOffset + dy * 0.0045,
        MIN_ORBIT_PITCH,
        MAX_ORBIT_PITCH,
      );
    };

    const getThreeFingerMid = (): { x: number; y: number } => {
      const pts = Array.from(this.activePointers.values()).slice(0, 3);
      return {
        x: (pts[0].x + pts[1].x + pts[2].x) / 3,
        y: (pts[0].y + pts[1].y + pts[2].y) / 3,
      };
    };

    domElement.addEventListener('pointerdown', (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 3-finger touch on mobile: subtle camera tilt/orbit (short tap resets)
      if (this.activePointers.size >= 3) {
        const mid = getThreeFingerMid();
        this.lastThreeMid.set(mid.x, mid.y);
        this.threeFingerMoved = false;
        this.wasMultiTouch = true;
        this.isDragging = false;
        this.dragMoved = true;
        return;
      }

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchMid.set((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        this.wasMultiTouch = true;
        this.isDragging = false;
        this.dragMoved = true;
        return;
      }

      // Middle mouse button: drag for subtle orbit/tilt, short click to reset
      if (e.button === 1 && this.activePointers.size === 1) {
        e.preventDefault();
        this.isOrbitDragging = true;
        this.orbitDragMoved = false;
        this.orbitPointerId = e.pointerId;
        this.isDragging = false;
        this.dragMoved = false;
        this.lastPointer.set(e.clientX, e.clientY);
        return;
      }

      const canPan =
        e.button === 2 ||
        (e.button === 0 && this.allowLeftDragPan) ||
        (e.pointerType === 'touch' && this.allowTouchSinglePan);
      if (canPan && this.activePointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.lastPointer.set(e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size >= 3) {
        const mid = getThreeFingerMid();
        const dx = mid.x - this.lastThreeMid.x;
        const dy = mid.y - this.lastThreeMid.y;
        if (Math.hypot(dx, dy) > 3) {
          this.threeFingerMoved = true;
        }
        orbitByDelta(dx, dy);
        this.lastThreeMid.set(mid.x, mid.y);
        this.dragMoved = true;
        return;
      }

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;

        if (this.lastPinchDist > 8) {
          const factor = dist / this.lastPinchDist;
          this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * factor, 0.55, 2.6);
        }
        panByDelta(midX - this.lastPinchMid.x, midY - this.lastPinchMid.y);
        this.lastPinchDist = dist;
        this.lastPinchMid.set(midX, midY);
        this.dragMoved = true;
        return;
      }

      if (this.isOrbitDragging && this.orbitPointerId === e.pointerId) {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        if (Math.hypot(dx, dy) > 4) {
          this.orbitDragMoved = true;
          this.dragMoved = true;
        }
        this.lastPointer.set(e.clientX, e.clientY);
        orbitByDelta(dx, dy);
        return;
      }

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      if (Math.hypot(dx, dy) > 4) {
        this.dragMoved = true;
      }
      this.lastPointer.set(e.clientX, e.clientY);
      panByDelta(dx, dy);
    });

    const endPointer = (e: PointerEvent): void => {
      const wasThreeFinger = this.activePointers.size >= 3;
      this.activePointers.delete(e.pointerId);

      if (wasThreeFinger && this.activePointers.size < 3 && !this.threeFingerMoved) {
        this.resetOrbit();
      }
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchMid.set((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      }

      if (this.isOrbitDragging && this.orbitPointerId === e.pointerId) {
        if (!this.orbitDragMoved) {
          this.resetOrbit();
        }
        this.isOrbitDragging = false;
        this.orbitPointerId = null;
      }

      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
      }
      if (this.activePointers.size === 0) {
        this.isDragging = false;
        this.wasMultiTouch = false;
        this.threeFingerMoved = false;
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    domElement.addEventListener('auxclick', (e) => {
      if (e.button === 1) e.preventDefault();
    });

    domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // Always zoom with plain Scroll; Shift+Scroll is reserved for rotating active pieces
        if (e.shiftKey && !this.allowWheelZoom) return;
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * factor, 0.55, 2.6);
      },
      { passive: false },
    );

    domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
