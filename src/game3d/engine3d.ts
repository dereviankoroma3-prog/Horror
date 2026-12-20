import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../audio/AudioEngine';
import { GameEndStats } from '../game/engine';
import { JumpscareFaceModel, buildJumpscareFace } from './entity';
import {
  BoxCollider,
  BuiltHouse,
  FLOOR2_Y,
  STAIR_BOTTOM_Z,
  STAIR_TOP_Z,
  buildGrannyHouse,
} from './houseBuilder';
import { HouseTextures, createHouseTextures } from './textures';

export interface Hud3DSnapshot {
  keysCollected: number;
  totalKeys: number;
  floor: 1 | 2;
  stamina: number;
  flashCooldown: number;
  flashMaxCooldown: number;
  elapsedSec: number;
  flashesUsed: number;
  doorUnlocked: boolean;
  crouching: boolean;
  pointerLocked: boolean;
  promptText: string | null;
  threatProximity: number;
  entityStunned: boolean;
  whisperCount: number;
  flashBurstAlpha: number;
}

const EYE_STAND = 1.66;
const EYE_CROUCH = 1.02;
const PLAYER_RADIUS = 0.36;
const FLASH_COOLDOWN = 5.5;
const JUMPSCARE_TRIGGER_SEC = 30.0;
const JUMPSCARE_DURATION_SEC = 4.6;

// Pre-allocated math helpers outside render loop (zero GC)
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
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

export class HorrorGame3DEngine {
  private container: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private flashlight: THREE.SpotLight;
  private flashBurstLight: THREE.PointLight;
  private textures: HouseTextures;
  private house: BuiltHouse;
  private face: JumpscareFaceModel;
  private isSoftwareGl: boolean;

  private frameId = 0;
  private disposed = false;
  private paused = false;
  private finished = false;
  private lastTime = 0;

  // Player state
  private px = 0;
  private py = FLOOR2_Y;
  private pz = 0;
  private eyeY = EYE_STAND;
  private yaw = -Math.PI * 0.5;
  private pitch = 0;
  private stamina = 1;
  private crouching = false;
  private bobPhase = 0;

  // Stalker AI state
  private ex = 0;
  private ey = 0;
  private ez = 0;
  private eYaw = 0;
  private patrolIdx = 0;
  private stunTimer = 0;
  private chaseTimer = 0;
  private heardPos = new THREE.Vector3();
  private hasHeard = false;
  private walkAnim = 0;

  // World & stats
  private keysCollected = 0;
  private doorUnlocked = false;
  private elapsedSec = 0;
  private flashesUsed = 0;
  private flashCooldown = 0;
  private flashBurstTimer = 0;
  private heartbeatAccum = 0;
  private whisperCooldown = 9;
  private whisperCount = 0;
  private jumpscareActive = false;
  private jumpscareTimer = 0;
  private deathStats: GameEndStats | null = null;
  private lastHudPush = 0;

  // Input state
  private pressedKeys = new Set<string>();
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private contextLost = false;

  private onHud: (snap: Hud3DSnapshot) => void;
  private onGameOver: (stats: GameEndStats) => void;
  private onEscaped: (stats: GameEndStats) => void;

  constructor(
    container: HTMLDivElement,
    onHud: (snap: Hud3DSnapshot) => void,
    onGameOver: (stats: GameEndStats) => void,
    onEscaped: (stats: GameEndStats) => void
  ) {
    this.container = container;
    this.onHud = onHud;
    this.onGameOver = onGameOver;
    this.onEscaped = onEscaped;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.56;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene, pitch-dark misty fog & severely dimmed environment reflections (5x darker)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020203);
    this.scene.fog = new THREE.FogExp2(0x020203, 0.135);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.12;
    pmrem.dispose();

    // Very dim cool moonlit ambient hemisphere fill (5x darker)
    const hemi = new THREE.HemisphereLight(0x2d3b52, 0x0d0906, 0.09);
    this.scene.add(hemi);

    // Camera + dim narrow first-person flashlight
    this.camera = new THREE.PerspectiveCamera(70, width / Math.max(1, height), 0.1, 45);
    this.scene.add(this.camera);

    this.flashlight = new THREE.SpotLight(0xffe7c2, 3.4, 12.5, Math.PI / 5.0, 0.62, 1.7);
    this.flashlight.position.set(0.18, -0.14, 0);
    this.flashlight.target.position.set(0, -0.05, -5);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    // Bright visual camera flash burst light (NO flash sound!)
    this.flashBurstLight = new THREE.PointLight(0xffffff, 0, 18, 1.4);
    this.camera.add(this.flashBurstLight);

    // Procedural PBR textures & full 2-story Granny's House
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createHouseTextures(maxAniso);
    this.house = buildGrannyHouse(this.textures);
    this.scene.add(this.house.group);

    // Procedural 3D Jumpscare Face ONLY (hidden until 30.0s)
    this.face = buildJumpscareFace();
    this.scene.add(this.face.group);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Preload jumpscare audio so it fires instantly at 30.0s
    audioEngine.preloadJumpscare();

    this.reset();
    this.bindEvents();
  }

  public reset(): void {
    this.px = this.house.playerSpawn.x;
    this.py = this.house.playerSpawn.y;
    this.pz = this.house.playerSpawn.z;
    this.yaw = this.house.playerSpawn.yaw;
    this.pitch = -0.04;
    this.eyeY = EYE_STAND;
    this.stamina = 1;
    this.crouching = false;
    this.bobPhase = 0;

    // Entity stays completely hidden until the 30-second jumpscare!
    this.ex = this.house.entitySpawn.x;
    this.ey = this.house.entitySpawn.y;
    this.ez = this.house.entitySpawn.z;
    this.eYaw = Math.PI;
    this.patrolIdx = 0;
    this.stunTimer = 0;
    this.chaseTimer = 0;
    this.hasHeard = false;
    this.walkAnim = 0;
    this.face.group.visible = false;

    this.keysCollected = 0;
    this.doorUnlocked = false;
    this.elapsedSec = 0;
    this.flashesUsed = 0;
    this.flashCooldown = 0;
    this.flashBurstTimer = 0;
    this.heartbeatAccum = 0;
    this.whisperCooldown = 9;
    this.whisperCount = 0;
    this.jumpscareActive = false;
    this.jumpscareTimer = 0;
    this.deathStats = null;
    this.paused = false;
    this.finished = false;

    this.house.frontDoorLockBars.forEach((b) => (b.visible = true));
    this.house.frontDoorPadlock.visible = true;
    this.syncCamera();
    this.pushHud(true);
  }

  public start(): void {
    this.lastTime = performance.now();
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      if (!this.paused && !this.contextLost) {
        this.update(dt, now);
      }
      if (!this.contextLost) {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    audioEngine.stopJumpscare();
    this.unbindEvents();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.house.dispose();
    this.face.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public setTouchMove(dx: number, dy: number): void {
    this.touchMoveX = dx;
    this.touchMoveY = dy;
  }

  public toggleCrouch(): void {
    this.crouching = !this.crouching;
    this.pushHud(true);
  }

  public triggerFlash(): boolean {
    if (this.paused || this.finished || this.jumpscareActive || this.flashCooldown > 0) return false;
    this.flashCooldown = FLASH_COOLDOWN;
    this.flashBurstTimer = 0.65;
    this.flashesUsed += 1;
    // Note: Intentionally NO flash sound per user request!
    this.pushHud(true);
    return true;
  }

  public interact(): void {
    // Keys removed; front door stays sealed while you explore the dark house
  }

  private getNearbyPrompt(): string | null {
    return null;
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.pressedKeys.add(code);
    if (code === 'KeyF' || code === 'Space') this.triggerFlash();
    else if (code === 'KeyE') this.interact();
    else if (code === 'KeyC') this.toggleCrouch();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.pressedKeys.delete(e.code);
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.pushHud(true);
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.paused || this.finished) return;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * 0.0022;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0022, -1.1, 1.1);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * 0.0042;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0042, -1.1, 1.1);
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.paused || this.finished) return;
    this.draggingLook = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    // Try pointer lock on desktop mouse click
    if (e.pointerType === 'mouse' && !this.pointerLocked) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag-to-look stays active if sandbox blocks pointer lock
      }
    }
  };

  private handlePointerUp = () => {
    this.draggingLook = false;
  };

  private handleTouchMove = (e: TouchEvent) => {
    if (!this.draggingLook || this.paused || this.finished || e.touches.length === 0) return;
    const t = e.touches[0];
    const dx = t.clientX - this.lastPointerX;
    const dy = t.clientY - this.lastPointerY;
    this.lastPointerX = t.clientX;
    this.lastPointerY = t.clientY;
    this.yaw -= dx * 0.0055;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, -1.0, 1.0);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private collidesAt(x: number, y: number, z: number, r: number): boolean {
    const bodyBot = y + 0.25;
    const bodyTop = y + 1.55;
    for (let i = 0; i < this.house.colliders.length; i++) {
      const c: BoxCollider = this.house.colliders[i];
      if (bodyTop < c.minY || bodyBot > c.maxY) continue;
      const closestX = Math.max(c.minX, Math.min(x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  private moveWithSlide(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    radius: number
  ): { x: number; y: number; z: number } {
    let nx = x + dx;
    if (this.collidesAt(nx, y, z, radius)) nx = x;
    let nz = z + dz;
    if (this.collidesAt(nx, y, nz, radius)) nz = z;
    const ny = this.house.getFloorHeight(nx, nz, y);
    return { x: nx, y: ny, z: nz };
  }

  private syncCamera(): void {
    const bob = Math.sin(this.bobPhase) * 0.045;
    this.camera.position.set(this.px, this.py + this.eyeY + bob, this.pz);
    _euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);
  }

  private update(dt: number, now: number): void {
    // Animate eerie house props continuously
    this.house.rockingChair.rotation.x = Math.sin(now * 0.0022) * 0.14;
    this.house.clockPendulum.position.x = Math.sin(now * 0.0034) * 0.1;

    // Flickering tungsten bulbs
    for (const b of this.house.flickerBulbs) {
      const f =
        Math.sin(now * 0.006 + b.phase) * Math.sin(now * 0.031 + b.phase * 2.7) > 0.78
          ? 0.25
          : 0.92 + Math.sin(now * 0.003 + b.phase) * 0.08;
      b.light.intensity = b.baseIntensity * f;
      b.bulbMat.emissiveIntensity = 1.8 * f;
    }

    // Float & spin brass keys
    for (const k of this.house.keys) {
      if (k.collected) continue;
      k.mesh.position.y = k.baseY + Math.sin(now * 0.003 + k.id) * 0.08;
      k.mesh.rotation.y += dt * 1.15;
    }

    // Jumpscare sequence at 30 seconds: ONLY her terrifying screaming face flies into the camera!
    if (this.jumpscareActive) {
      this.jumpscareTimer += dt;
      this.face.group.visible = true;
      const strobe = Math.floor(now / 58) % 2 === 0;
      this.face.eyesMat.color.setHex(strobe ? 0xff1f1f : 0xffffff);
      this.face.faceMat.emissive.setHex(strobe ? 0x3b0808 : 0x160a0a);
      this.face.faceMat.emissiveIntensity = strobe ? 0.95 : 0.35;

      // Rapidly lunge the disembodied face straight into the camera lens
      const lungeProgress = Math.min(1, this.jumpscareTimer / 0.19);
      const easeOut = 1 - Math.pow(1 - lungeProgress, 3);
      const distFront = THREE.MathUtils.lerp(4.2, 0.56, easeOut);

      // Slowly vibrate even closer during the scream
      const pulseDist = distFront - Math.sin(now * 0.045) * 0.05;

      _fwd.set(0, 0, -1).applyEuler(_euler.set(this.pitch * 0.3, this.yaw, 0, 'YXZ'));
      this.face.group.position.set(
        this.px + _fwd.x * pulseDist + (Math.random() - 0.5) * 0.045,
        this.py + this.eyeY + _fwd.y * pulseDist - 0.02 + (Math.random() - 0.5) * 0.045,
        this.pz + _fwd.z * pulseDist + (Math.random() - 0.5) * 0.045
      );
      this.face.group.lookAt(this.px, this.py + this.eyeY, this.pz);
      this.face.group.rotation.z += Math.sin(now * 0.052) * 0.14;

      // Jaw snaps wide open violently as it screams
      const jawOpen = 0.08 + Math.sin(now * 0.065) * 0.06;
      this.face.jaw.position.y = -0.17 - jawOpen;
      this.face.jaw.rotation.x = 0.18 + Math.sin(now * 0.05) * 0.1;

      // Harsh strobe lighting directly on the face so it fills the pitch-black frame
      this.flashBurstLight.intensity = strobe ? 18 : 4.2;
      this.flashBurstLight.color.setHex(strobe ? 0xfff0eb : 0x7a1111);
      this.flashlight.intensity = 10;

      this.camera.position.set(
        this.px + (Math.random() - 0.5) * 0.075,
        this.py + this.eyeY + (Math.random() - 0.5) * 0.075,
        this.pz + (Math.random() - 0.5) * 0.075
      );
      this.pitch = THREE.MathUtils.damp(this.pitch, 0, 14, dt);
      _euler.set(this.pitch, this.yaw, Math.sin(now * 0.058) * 0.08, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);

      if (this.jumpscareTimer >= JUMPSCARE_DURATION_SEC && !this.finished) {
        this.finished = true;
        audioEngine.stopJumpscare();
        if (document.pointerLockElement === this.renderer.domElement) {
          document.exitPointerLock?.();
        }
        this.onGameOver(
          this.deathStats ?? {
            elapsedSec: this.elapsedSec,
            keysCollected: 0,
            totalKeys: 0,
            flashesUsed: this.flashesUsed,
          }
        );
      }
      return;
    }

    if (this.finished) return;

    this.elapsedSec += dt;
    this.flashCooldown = Math.max(0, this.flashCooldown - dt);
    this.flashBurstTimer = Math.max(0, this.flashBurstTimer - dt);

    // Visual camera flash burst intensity
    if (this.flashBurstTimer > 0) {
      const t = 1 - this.flashBurstTimer / 0.65;
      this.flashBurstLight.color.setHex(0xffffff);
      this.flashBurstLight.intensity = t < 0.14 ? 26 : Math.max(0, 14 * (1 - t));
    } else {
      this.flashBurstLight.intensity = 0;
    }

    // Trigger the 30-second jumpscare!
    if (this.elapsedSec >= JUMPSCARE_TRIGGER_SEC) {
      this.jumpscareActive = true;
      this.jumpscareTimer = 0;
      this.deathStats = {
        elapsedSec: this.elapsedSec,
        keysCollected: 0,
        totalKeys: 0,
        flashesUsed: this.flashesUsed,
      };
      audioEngine.stopGameHorrorMusic();
      audioEngine.playJumpscare();
      this.pushHud(true);
      return;
    }

    // Keyboard turn fallback (Q / ArrowLeft, ArrowRight)
    if (this.pressedKeys.has('ArrowLeft') || this.pressedKeys.has('KeyQ')) this.yaw += dt * 2.1;
    if (this.pressedKeys.has('ArrowRight')) this.yaw -= dt * 2.1;

    // Movement vector relative to yaw
    let forwardInput = -this.touchMoveY;
    let strafeInput = this.touchMoveX;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) forwardInput += 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) forwardInput -= 1;
    if (this.pressedKeys.has('KeyA')) strafeInput -= 1;
    if (this.pressedKeys.has('KeyD')) strafeInput += 1;

    const moving = Math.hypot(forwardInput, strafeInput) > 0.08;
    const wantsSprint = this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    const sprinting = moving && wantsSprint && !this.crouching && this.stamina > 0.05;

    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 0.34);
    else this.stamina = Math.min(1, this.stamina + dt * (moving ? 0.12 : 0.25));

    const speed = sprinting ? 4.35 : this.crouching ? 1.55 : 2.75;
    if (moving) {
      _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      _move
        .set(0, 0, 0)
        .addScaledVector(_fwd, forwardInput)
        .addScaledVector(_right, strafeInput)
        .normalize()
        .multiplyScalar(speed * dt);

      const moved = this.moveWithSlide(this.px, this.py, this.pz, _move.x, _move.z, PLAYER_RADIUS);
      this.px = moved.x;
      this.py = THREE.MathUtils.damp(this.py, moved.y, 14, dt);
      this.pz = moved.z;
      this.bobPhase += dt * (sprinting ? 13 : this.crouching ? 5.5 : 8.5);
      audioEngine.playFootstep(sprinting, this.crouching);
    } else {
      const targetY = this.house.getFloorHeight(this.px, this.pz, this.py);
      this.py = THREE.MathUtils.damp(this.py, targetY, 12, dt);
    }

    const targetEye = this.crouching ? EYE_CROUCH : EYE_STAND;
    this.eyeY = THREE.MathUtils.damp(this.eyeY, targetEye, 10, dt);
    this.syncCamera();

    // Subtle rising dread in the final 10 seconds before she strikes
    const dread = Math.max(0, Math.min(1, (this.elapsedSec - 18) / 12));
    audioEngine.setThreatLevel(dread * 0.72);

    if (now - this.lastHudPush > 90) {
      this.pushHud(false);
    }
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 85) return;
    this.lastHudPush = now;
    const flashBurstAlpha =
      this.flashBurstTimer > 0
        ? Math.max(0, Math.min(0.85, (this.flashBurstTimer / 0.65) * 0.85))
        : 0;

    this.onHud({
      keysCollected: 0,
      totalKeys: 0,
      floor: this.py > FLOOR2_Y * 0.5 ? 2 : 1,
      stamina: this.stamina,
      flashCooldown: this.flashCooldown,
      flashMaxCooldown: FLASH_COOLDOWN,
      elapsedSec: this.elapsedSec,
      flashesUsed: this.flashesUsed,
      doorUnlocked: false,
      crouching: this.crouching,
      pointerLocked: this.pointerLocked,
      promptText: this.getNearbyPrompt(),
      threatProximity: this.jumpscareActive ? 1 : 0,
      entityStunned: false,
      whisperCount: 0,
      flashBurstAlpha,
    });
  }
}
