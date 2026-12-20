import { audioEngine } from '../audio/AudioEngine';
import { ParsedMap, TILE_SIZE, parseMap } from './map';

export interface HudSnapshot {
  keysCollected: number;
  totalKeys: number;
  stamina: number; // 0..1
  flashCooldown: number; // seconds remaining
  flashMaxCooldown: number;
  elapsedSec: number;
  flashesUsed: number;
  doorUnlocked: boolean;
  threatProximity: number; // 0 (safe) .. 1 (right behind you)
  entityStunned: boolean;
  flashBurstActive: boolean;
  whisperCount: number;
}

export interface GameEndStats {
  elapsedSec: number;
  keysCollected: number;
  totalKeys: number;
  flashesUsed: number;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface KeyItem {
  x: number;
  y: number;
  collected: boolean;
}

const PLAYER_RADIUS = 13;
const ENTITY_RADIUS = 16;
const FLASH_MAX_COOLDOWN = 5.5;
const FLASH_STUN_DURATION = 3.2;
const FLASH_RANGE = 420;
const CONE_RADIUS = 380;
const CONE_HALF_ANGLE = 0.44;
const RAY_COUNT = 54;

export class HorrorGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private map: ParsedMap;

  private rafId: number | null = null;
  private lastTime = 0;
  private paused = false;
  private finished = false;

  // Player state
  private px = 0;
  private py = 0;
  private aimAngle = 0;
  private stamina = 1;
  private bobPhase = 0;

  // Entity ("IT") state
  private ex = 0;
  private ey = 0;
  private eAngle = 0;
  private patrolIdx = 0;
  private stunTimer = 0;
  private chaseTimer = 0;
  private entitySeenTimer = 0;
  private lastTargetX = 0;
  private lastTargetY = 0;
  private hasHeardPlayer = false;

  // World items
  private keys: KeyItem[] = [];
  private dust: DustMote[] = [];
  private keysCollected = 0;
  private doorUnlocked = false;
  private elapsedSec = 0;
  private flashesUsed = 0;

  // Effects
  private flashCooldown = 0;
  private flashBurstTimer = 0;
  private shakeTimer = 0;
  private heartbeatAccum = 0;
  private whisperCooldown = 6;
  private whisperCount = 0;
  private lastHudPush = 0;
  private jumpscareTimer = 0;
  private jumpscareActive = false;
  private deathEndStats: GameEndStats | null = null;

  // Input state
  private pressedKeys = new Set<string>();
  private pointerScreenX = 0;
  private pointerScreenY = 0;
  private pointerMoved = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;

  private viewWidth = 1280;
  private viewHeight = 720;
  private dpr = 1;

  private onHud: (snap: HudSnapshot) => void;
  private onGameOver: (stats: GameEndStats) => void;
  private onEscaped: (stats: GameEndStats) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onHud: (snap: HudSnapshot) => void,
    onGameOver: (stats: GameEndStats) => void,
    onEscaped: (stats: GameEndStats) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;

    this.lightCanvas = document.createElement('canvas');
    const lctx = this.lightCanvas.getContext('2d');
    if (!lctx) throw new Error('Lighting Canvas 2D context unavailable');
    this.lightCtx = lctx;

    this.map = parseMap();
    this.onHud = onHud;
    this.onGameOver = onGameOver;
    this.onEscaped = onEscaped;

    this.reset();
    this.resize();
    this.bindEvents();
  }

  public reset(): void {
    this.map = parseMap();
    this.px = this.map.playerSpawn.x;
    this.py = this.map.playerSpawn.y;
    this.aimAngle = -0.35;
    this.stamina = 1;
    this.bobPhase = 0;

    this.ex = this.map.entitySpawn.x;
    this.ey = this.map.entitySpawn.y;
    this.eAngle = Math.PI * 0.5;
    this.patrolIdx = 0;
    this.stunTimer = 0;
    this.chaseTimer = 0;
    this.entitySeenTimer = 0;
    this.hasHeardPlayer = false;

    this.keys = this.map.keys.map((k) => ({ x: k.x, y: k.y, collected: false }));
    this.keysCollected = 0;
    this.doorUnlocked = false;
    this.elapsedSec = 0;
    this.flashesUsed = 0;

    this.flashCooldown = 0;
    this.flashBurstTimer = 0;
    this.shakeTimer = 0;
    this.heartbeatAccum = 0;
    this.whisperCooldown = 7;
    this.whisperCount = 0;
    this.jumpscareActive = false;
    this.jumpscareTimer = 0;
    this.deathEndStats = null;
    this.finished = false;
    this.paused = false;

    this.dust = Array.from({ length: 65 }, () => ({
      x: Math.random() * this.map.width,
      y: Math.random() * this.map.height,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.5) * 12 - 3,
      size: Math.random() * 1.8 + 0.6,
      alpha: Math.random() * 0.35 + 0.12,
    }));

    this.pushHud(true);
  }

  public start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.paused) {
        this.update(dt, now);
      }
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public setTouchControls(dx: number, dy: number, sprint: boolean): void {
    this.touchMoveX = dx;
    this.touchMoveY = dy;
    this.touchSprint = sprint;
  }

  public triggerFlash(): boolean {
    if (this.paused || this.finished || this.jumpscareActive || this.flashCooldown > 0) return false;
    this.flashCooldown = FLASH_MAX_COOLDOWN;
    this.flashBurstTimer = 0.72;
    this.shakeTimer = 0.18;
    this.flashesUsed += 1;

    const dx = this.ex - this.px;
    const dy = this.ey - this.py;
    const dist = Math.hypot(dx, dy);
    if (dist < FLASH_RANGE) {
      this.stunTimer = FLASH_STUN_DURATION;
      this.chaseTimer = 0;
    }
    this.pushHud(true);
    return true;
  }

  private handleResize = () => this.resize();

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.pressedKeys.add(code);
    if (code === 'KeyF' || code === 'Space') {
      this.triggerFlash();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.pressedKeys.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerScreenX = e.clientX - rect.left;
    this.pointerScreenY = e.clientY - rect.top;
    this.pointerMoved = true;
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    this.triggerFlash();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    this.viewWidth = parent ? parent.clientWidth : window.innerWidth;
    this.viewHeight = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.viewWidth * this.dpr);
    this.canvas.height = Math.floor(this.viewHeight * this.dpr);
    this.canvas.style.width = `${this.viewWidth}px`;
    this.canvas.style.height = `${this.viewHeight}px`;

    // Offscreen darkness mask at 1x CSS resolution for silky 60fps
    this.lightCanvas.width = Math.max(1, Math.floor(this.viewWidth));
    this.lightCanvas.height = Math.max(1, Math.floor(this.viewHeight));
  }

  private isWallAt(wx: number, wy: number): boolean {
    const col = Math.floor(wx / TILE_SIZE);
    const row = Math.floor(wy / TILE_SIZE);
    if (row < 0 || row >= this.map.rows || col < 0 || col >= this.map.cols) return true;
    return this.map.walls[row][col];
  }

  private moveWithCollision(x: number, y: number, dx: number, dy: number, radius: number): { x: number; y: number } {
    let nx = x + dx;
    if (this.collidesCircle(nx, y, radius)) nx = x;
    let ny = y + dy;
    if (this.collidesCircle(nx, ny, radius)) ny = y;
    return { x: nx, y: ny };
  }

  private collidesCircle(cx: number, cy: number, r: number): boolean {
    const minC = Math.floor((cx - r) / TILE_SIZE);
    const maxC = Math.floor((cx + r) / TILE_SIZE);
    const minR = Math.floor((cy - r) / TILE_SIZE);
    const maxR = Math.floor((cy + r) / TILE_SIZE);
    for (let row = minR; row <= maxR; row++) {
      for (let col = minC; col <= maxC; col++) {
        if (row < 0 || row >= this.map.rows || col < 0 || col >= this.map.cols || this.map.walls[row][col]) {
          const rx = col * TILE_SIZE;
          const ry = row * TILE_SIZE;
          const closestX = Math.max(rx, Math.min(cx, rx + TILE_SIZE));
          const closestY = Math.max(ry, Math.min(cy, ry + TILE_SIZE));
          const ddx = cx - closestX;
          const ddy = cy - closestY;
          if (ddx * ddx + ddy * ddy < r * r) return true;
        }
      }
    }
    return false;
  }

  private castRay(ox: number, oy: number, angle: number, maxDist: number): { x: number; y: number; dist: number } {
    const step = 6;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let dist = 0;
    while (dist < maxDist) {
      dist += step;
      const wx = ox + cos * dist;
      const wy = oy + sin * dist;
      if (this.isWallAt(wx, wy)) {
        // One quick binary refine step for sharper wall edges
        const back = dist - step * 0.5;
        const bx = ox + cos * back;
        const by = oy + sin * back;
        return this.isWallAt(bx, by)
          ? { x: bx, y: by, dist: back }
          : { x: wx, y: wy, dist };
      }
    }
    return { x: ox + cos * maxDist, y: oy + sin * maxDist, dist: maxDist };
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 16);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isWallAt(x1 + dx * t, y1 + dy * t)) return false;
    }
    return true;
  }

  private update(dt: number, now: number): void {
    // Handle jumpscare sequence before transitioning to game over screen
    if (this.jumpscareActive) {
      this.jumpscareTimer += dt;
      if (this.jumpscareTimer >= 1.15 && !this.finished) {
        this.finished = true;
        const stats = this.deathEndStats ?? {
          elapsedSec: this.elapsedSec,
          keysCollected: this.keysCollected,
          totalKeys: this.keys.length,
          flashesUsed: this.flashesUsed,
        };
        this.onGameOver(stats);
      }
      return;
    }

    if (this.finished) return;

    this.elapsedSec += dt;
    this.flashCooldown = Math.max(0, this.flashCooldown - dt);
    this.flashBurstTimer = Math.max(0, this.flashBurstTimer - dt);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    this.whisperCooldown = Math.max(0, this.whisperCooldown - dt);
    this.stunTimer = Math.max(0, this.stunTimer - dt);

    // Gather movement input
    let ix = this.touchMoveX;
    let iy = this.touchMoveY;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) ix -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) ix += 1;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) iy -= 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) iy += 1;

    const len = Math.hypot(ix, iy);
    const moving = len > 0.08;
    const wantsSprint =
      this.touchSprint || this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    const sprinting = moving && wantsSprint && this.stamina > 0.04;

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 0.44);
    } else {
      this.stamina = Math.min(1, this.stamina + dt * (moving ? 0.16 : 0.3));
    }

    if (moving) {
      const speed = sprinting ? 230 : 148;
      const nx = ix / Math.max(1, len);
      const ny = iy / Math.max(1, len);
      const moved = this.moveWithCollision(this.px, this.py, nx * speed * dt, ny * speed * dt, PLAYER_RADIUS);
      this.px = moved.x;
      this.py = moved.y;
      this.bobPhase += dt * (sprinting ? 14 : 9);
      audioEngine.playFootstep(sprinting);

      if (!this.pointerMoved) {
        this.aimAngle = Math.atan2(ny, nx);
      }
      if (sprinting) {
        this.lastTargetX = this.px;
        this.lastTargetY = this.py;
        this.hasHeardPlayer = true;
      }
    }

    // Aim flashlight toward cursor
    if (this.pointerMoved) {
      const cx = this.viewWidth / 2;
      const cy = this.viewHeight / 2;
      this.aimAngle = Math.atan2(this.pointerScreenY - cy, this.pointerScreenX - cx);
    }

    // Collect keys
    for (const k of this.keys) {
      if (!k.collected && Math.hypot(k.x - this.px, k.y - this.py) < 34) {
        k.collected = true;
        this.keysCollected += 1;
        audioEngine.playKeyPickup();
        this.shakeTimer = 0.08;
        if (this.keysCollected === this.keys.length && !this.doorUnlocked) {
          this.doorUnlocked = true;
          audioEngine.playDoorUnlock();
        }
        this.pushHud(true);
      }
    }

    // Check exit door escape
    if (this.doorUnlocked) {
      const dExit = Math.hypot(this.map.exitDoor.x - this.px, this.map.exitDoor.y - this.py);
      if (dExit < 42) {
        this.finished = true;
        this.onEscaped({
          elapsedSec: this.elapsedSec,
          keysCollected: this.keysCollected,
          totalKeys: this.keys.length,
          flashesUsed: this.flashesUsed,
        });
        return;
      }
    }

    // Update IT entity AI
    this.updateEntity(dt, sprinting);

    // Update ambient dust motes
    for (const m of this.dust) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += this.map.width;
      if (m.x > this.map.width) m.x -= this.map.width;
      if (m.y < 0) m.y += this.map.height;
      if (m.y > this.map.height) m.y -= this.map.height;
    }

    // Heartbeat & proximity whisper
    const dist = Math.hypot(this.px - this.ex, this.py - this.ey);
    const proximity = Math.max(0, Math.min(1, 1 - (dist - 55) / 380));
    if (proximity > 0.12 && this.stunTimer <= 0) {
      const beatInterval = Math.max(0.42, 1.38 - proximity * 0.96);
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= beatInterval) {
        this.heartbeatAccum = 0;
        audioEngine.playHeartbeat(proximity);
      }
      if (proximity > 0.56 && this.whisperCooldown <= 0) {
        this.whisperCooldown = 11 + Math.random() * 6;
        this.whisperCount += 1;
        this.pushHud(true);
      }
    }

    if (now - this.lastHudPush > 90) {
      this.pushHud(false);
    }
  }

  private updateEntity(dt: number, playerSprinting: boolean): void {
    const dx = this.px - this.ex;
    const dy = this.py - this.ey;
    const dist = Math.hypot(dx, dy) || 1;
    const seesPlayer = dist < 340 && this.hasLineOfSight(this.ex, this.ey, this.px, this.py);

    // Check if player's flashlight cone hits IT
    const angleToEntity = Math.atan2(this.ey - this.py, this.ex - this.px);
    const angleDiff = Math.abs(Math.atan2(Math.sin(angleToEntity - this.aimAngle), Math.cos(angleToEntity - this.aimAngle)));
    const inBeam =
      dist < CONE_RADIUS &&
      angleDiff < CONE_HALF_ANGLE * 0.92 &&
      this.hasLineOfSight(this.px, this.py, this.ex, this.ey);

    if (inBeam && this.stunTimer <= 0) {
      this.entitySeenTimer += dt;
      if (this.entitySeenTimer > 0.45) {
        this.chaseTimer = Math.max(this.chaseTimer, 4.0);
        this.lastTargetX = this.px;
        this.lastTargetY = this.py;
        this.hasHeardPlayer = true;
      }
    } else {
      this.entitySeenTimer = Math.max(0, this.entitySeenTimer - dt * 0.8);
    }

    if (this.stunTimer > 0) {
      // Flee away from player while blinded by flash
      const fleeSpeed = 165;
      const moved = this.moveWithCollision(
        this.ex,
        this.ey,
        (-dx / dist) * fleeSpeed * dt,
        (-dy / dist) * fleeSpeed * dt,
        ENTITY_RADIUS
      );
      this.ex = moved.x;
      this.ey = moved.y;
      return;
    }

    let targetX = this.map.patrolPoints[this.patrolIdx].x;
    let targetY = this.map.patrolPoints[this.patrolIdx].y;
    // Slight ramp in tension as more keys are collected
    const difficultyBoost = this.keysCollected * 10;
    let speed = 78 + difficultyBoost;

    if (seesPlayer || (playerSprinting && dist < 390)) {
      this.chaseTimer = 4.2;
      this.lastTargetX = this.px;
      this.lastTargetY = this.py;
      this.hasHeardPlayer = true;
    }

    if (this.chaseTimer > 0) {
      this.chaseTimer -= dt;
      targetX = seesPlayer ? this.px : this.lastTargetX;
      targetY = seesPlayer ? this.py : this.lastTargetY;
      speed = 112 + difficultyBoost;
    } else if (this.hasHeardPlayer) {
      targetX = this.lastTargetX;
      targetY = this.lastTargetY;
      speed = 96 + difficultyBoost;
      if (Math.hypot(targetX - this.ex, targetY - this.ey) < 28) {
        this.hasHeardPlayer = false;
      }
    } else if (Math.hypot(targetX - this.ex, targetY - this.ey) < 32) {
      this.patrolIdx = (this.patrolIdx + 1) % this.map.patrolPoints.length;
    }

    const tdx = targetX - this.ex;
    const tdy = targetY - this.ey;
    const tdist = Math.hypot(tdx, tdy) || 1;
    const dirX = tdx / tdist;
    const dirY = tdy / tdist;
    this.eAngle = Math.atan2(dirY, dirX);

    // Axis-slide fallback so IT never gets permanently stuck on corners
    const prevX = this.ex;
    const prevY = this.ey;
    const step = speed * dt;
    const attempt = this.moveWithCollision(this.ex, this.ey, dirX * step, dirY * step, ENTITY_RADIUS);
    this.ex = attempt.x;
    this.ey = attempt.y;

    if (Math.hypot(this.ex - prevX, this.ey - prevY) < step * 0.25) {
      const alt = this.moveWithCollision(this.ex, this.ey, -dirY * step, dirX * step, ENTITY_RADIUS);
      this.ex = alt.x;
      this.ey = alt.y;
    }

    // Catch check
    if (dist < PLAYER_RADIUS + ENTITY_RADIUS + 4) {
      this.jumpscareActive = true;
      this.jumpscareTimer = 0;
      this.deathEndStats = {
        elapsedSec: this.elapsedSec,
        keysCollected: this.keysCollected,
        totalKeys: this.keys.length,
        flashesUsed: this.flashesUsed,
      };
      audioEngine.playJumpscare();
    }
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 80) return;
    this.lastHudPush = now;
    const dist = Math.hypot(this.px - this.ex, this.py - this.ey);
    const threatProximity = Math.max(0, Math.min(1, 1 - (dist - 55) / 380));
    this.onHud({
      keysCollected: this.keysCollected,
      totalKeys: this.keys.length,
      stamina: this.stamina,
      flashCooldown: this.flashCooldown,
      flashMaxCooldown: FLASH_MAX_COOLDOWN,
      elapsedSec: this.elapsedSec,
      flashesUsed: this.flashesUsed,
      doorUnlocked: this.doorUnlocked,
      threatProximity,
      entityStunned: this.stunTimer > 0,
      flashBurstActive: this.flashBurstTimer > 0.35,
      whisperCount: this.whisperCount,
    });
  }

  private render(now: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const w = this.viewWidth;
    const h = this.viewHeight;

    // Jumpscare takeover screen
    if (this.jumpscareActive) {
      this.renderJumpscare(ctx, w, h, now);
      ctx.restore();
      return;
    }

    // Camera centering with subtle shake when startled/flashing
    const shakeAmp = this.shakeTimer > 0 ? this.shakeTimer * 26 : 0;
    const sx = shakeAmp ? (Math.random() - 0.5) * shakeAmp : 0;
    const sy = shakeAmp ? (Math.random() - 0.5) * shakeAmp : 0;
    const camX = this.px - w / 2 + sx;
    const camY = this.py - h / 2 + sy;

    ctx.fillStyle = '#040406';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(-camX, -camY);

    // 1. Draw visible floor & walls
    const startCol = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const endCol = Math.min(this.map.cols - 1, Math.ceil((camX + w) / TILE_SIZE) + 1);
    const startRow = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const endRow = Math.min(this.map.rows - 1, Math.ceil((camY + h) / TILE_SIZE) + 1);

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const tx = c * TILE_SIZE;
        const ty = r * TILE_SIZE;
        if (this.map.walls[r][c]) {
          ctx.fillStyle = '#18181d';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(236, 234, 228, 0.08)';
          ctx.lineWidth = 1;
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          // Subtle inner concrete bevel
          ctx.fillStyle = '#101014';
          ctx.fillRect(tx + 5, ty + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        } else {
          const checker = (r + c) % 2 === 0;
          ctx.fillStyle = checker ? '#121215' : '#0f0f13';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
          ctx.lineWidth = 1;
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

          // Occasional subtle floor seam stain
          if ((r * 7 + c * 13) % 11 === 0) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
            ctx.beginPath();
            ctx.arc(tx + TILE_SIZE * 0.5, ty + TILE_SIZE * 0.5, 16, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // 2. Flickering ceiling lamp glow pools
    for (let i = 0; i < this.map.lamps.length; i++) {
      const lamp = this.map.lamps[i];
      const flicker = Math.sin(now * 0.004 + i * 2.1) * Math.sin(now * 0.029 + i * 5.7) > 0.8 ? 0.12 : 1;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 4, lamp.x, lamp.y, 130);
      g.addColorStop(0, `rgba(182, 190, 200, ${0.14 * flicker})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 130, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Exit Door
    const ex = this.map.exitDoor.x;
    const ey = this.map.exitDoor.y;
    const doorPulse = 0.72 + Math.sin(now * 0.005) * 0.28;
    const doorColor = this.doorUnlocked ? `rgba(170, 240, 195, ${doorPulse})` : `rgba(195, 42, 42, ${doorPulse})`;
    ctx.strokeStyle = doorColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(ex - 20, ey - 24, 40, 48);
    ctx.fillStyle = this.doorUnlocked ? 'rgba(130, 220, 165, 0.22)' : 'rgba(160, 24, 24, 0.15)';
    ctx.fillRect(ex - 18, ey - 22, 36, 44);
    ctx.fillStyle = doorColor;
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex, ey + 4);

    // 4. Keys
    for (const k of this.keys) {
      if (k.collected) continue;
      const pulse = Math.sin(now * 0.0045 + k.x) * 2.5;
      const kg = ctx.createRadialGradient(k.x, k.y, 2, k.x, k.y, 22 + pulse);
      kg.addColorStop(0, 'rgba(232, 192, 104, 0.75)');
      kg.addColorStop(1, 'rgba(232, 192, 104, 0)');
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(k.x, k.y, 22 + pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e8c068';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(k.x - 4, k.y, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k.x + 1, k.y);
      ctx.lineTo(k.x + 10, k.y);
      ctx.lineTo(k.x + 10, k.y + 4);
      ctx.moveTo(k.x + 6, k.y);
      ctx.lineTo(k.x + 6, k.y + 3);
      ctx.stroke();
    }

    // 5. Entity ("IT") silhouette under lighting
    this.renderEntityBody(ctx, now);

    // 6. Player body + subtle bob
    const bob = Math.sin(this.bobPhase) * 1.4;
    ctx.save();
    ctx.translate(this.px, this.py + bob);
    ctx.rotate(this.aimAngle);
    // Shoulders shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(-1, 2, 14, 0, Math.PI * 2);
    ctx.fill();
    // Jacket
    ctx.fillStyle = '#2c2e33';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head
    ctx.fillStyle = '#d9d4cb';
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    // Flashlight barrel
    ctx.fillStyle = '#b4b8bf';
    ctx.fillRect(6, 5, 11, 3.5);
    ctx.restore();

    // 7. Dust motes
    for (const m of this.dust) {
      ctx.fillStyle = `rgba(236, 234, 228, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 8. Raycasted Darkness + Flashlight lighting layer
    this.renderLightingMask(w, h, camX, camY, now);
    ctx.drawImage(this.lightCanvas, 0, 0, w, h);

    // 9. Haunting glinting eyes visible faintly even through the gloom
    const entityScreenX = this.ex - camX;
    const entityScreenY = this.ey - camY;
    const dist = Math.hypot(this.px - this.ex, this.py - this.ey);
    if (dist < 460 && entityScreenX > -40 && entityScreenX < w + 40 && entityScreenY > -40 && entityScreenY < h + 40) {
      const eyeAlpha = Math.max(0.18, Math.min(0.95, 1 - dist / 480));
      ctx.save();
      ctx.translate(entityScreenX, entityScreenY);
      const look = Math.atan2(this.py - this.ey, this.px - this.ex);
      const ox = Math.cos(look) * 4;
      const oy = Math.sin(look) * 3;
      const stunned = this.stunTimer > 0;
      const eyeColor = stunned ? `rgba(255, 255, 255, ${eyeAlpha})` : `rgba(220, 38, 38, ${eyeAlpha})`;
      ctx.fillStyle = eyeColor;
      ctx.shadowColor = stunned ? '#ffffff' : '#dc2626';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(-5.5 + ox * 0.6, -4 + oy * 0.4, stunned ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.arc(5.5 + ox * 0.6, -4 + oy * 0.4, stunned ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Faint beacon arrow for unlocked exit or subtle edge vignette
    if (this.doorUnlocked) {
      const dx = this.map.exitDoor.x - this.px;
      const dy = this.map.exitDoor.y - this.py;
      const d = Math.hypot(dx, dy);
      if (d > 260) {
        const ang = Math.atan2(dy, dx);
        const ax = w / 2 + Math.cos(ang) * 92;
        const ay = h / 2 + Math.sin(ang) * 92;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.strokeStyle = 'rgba(170, 240, 195, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 11. Threat crimson vignette pulse
    const proximity = Math.max(0, Math.min(1, 1 - (dist - 55) / 360));
    if (proximity > 0.08 && this.stunTimer <= 0) {
      const pulse = 0.65 + Math.sin(now * 0.011) * 0.35;
      const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.68);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(125, 14, 18, ${proximity * 0.42 * pulse})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    }

    // 12. Camera Flash strobe burst overlay
    if (this.flashBurstTimer > 0) {
      const t = 1 - this.flashBurstTimer / 0.72;
      let alpha = 0;
      if (t < 0.09) alpha = 0.96;
      else if (t < 0.18) alpha = 0.22;
      else if (t < 0.28) alpha = 0.72;
      else alpha = Math.max(0, 0.52 * (1 - (t - 0.28) / 0.72));
      ctx.fillStyle = `rgba(244, 244, 248, ${alpha})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  private renderEntityBody(ctx: CanvasRenderingContext2D, now: number): void {
    const tremor = this.stunTimer > 0 ? Math.sin(now * 0.08) * 3 : 0;
    ctx.save();
    ctx.translate(this.ex + tremor, this.ey);

    // Tall elongated shadow footprint
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Unsettling spindly shoulders & arms
    ctx.rotate(this.eAngle);
    ctx.fillStyle = '#0c0a0d';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 12, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale thin edge outline when illuminated
    ctx.strokeStyle = 'rgba(200, 192, 188, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Elongated skull/head
    ctx.fillStyle = '#201b1d';
    ctx.beginPath();
    ctx.ellipse(4, 0, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderLightingMask(w: number, h: number, camX: number, camY: number, now: number): void {
    const lctx = this.lightCtx;
    lctx.save();
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, w, h);

    // Camera flash briefly illuminates the whole facility
    const flashLift = this.flashBurstTimer > 0 ? Math.min(0.86, this.flashBurstTimer * 1.65) : 0;
    const baseDark = Math.max(0.12, 0.96 - flashLift);
    lctx.fillStyle = `rgba(3, 3, 5, ${baseDark})`;
    lctx.fillRect(0, 0, w, h);

    lctx.globalCompositeOperation = 'destination-out';

    const pxScreen = this.px - camX;
    const pyScreen = this.py - camY;

    // 1. Subtle close ambient halo around player
    const halo = lctx.createRadialGradient(pxScreen, pyScreen, 10, pxScreen, pyScreen, 105);
    halo.addColorStop(0, 'rgba(0,0,0,0.88)');
    halo.addColorStop(0.6, 'rgba(0,0,0,0.34)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = halo;
    lctx.beginPath();
    lctx.arc(pxScreen, pyScreen, 105, 0, Math.PI * 2);
    lctx.fill();

    // 2. Raycasted flashlight cone (occluded by walls!)
    const beamFlicker = Math.sin(now * 0.032) > 0.96 ? 0.72 : 1;
    const coneLen = CONE_RADIUS * beamFlicker;
    const coneGrad = lctx.createRadialGradient(pxScreen, pyScreen, 12, pxScreen, pyScreen, coneLen);
    coneGrad.addColorStop(0, 'rgba(0,0,0,0.98)');
    coneGrad.addColorStop(0.55, 'rgba(0,0,0,0.82)');
    coneGrad.addColorStop(1, 'rgba(0,0,0,0)');

    lctx.fillStyle = coneGrad;
    lctx.beginPath();
    lctx.moveTo(pxScreen, pyScreen);
    for (let i = 0; i <= RAY_COUNT; i++) {
      const a = this.aimAngle - CONE_HALF_ANGLE + (CONE_HALF_ANGLE * 2 * i) / RAY_COUNT;
      const hit = this.castRay(this.px, this.py, a, coneLen);
      lctx.lineTo(hit.x - camX, hit.y - camY);
    }
    lctx.closePath();
    lctx.fill();

    // 3. Soft reveal around overhead lamps
    for (let i = 0; i < this.map.lamps.length; i++) {
      const lamp = this.map.lamps[i];
      const lx = lamp.x - camX;
      const ly = lamp.y - camY;
      if (lx < -140 || lx > w + 140 || ly < -140 || ly > h + 140) continue;
      const flick = Math.sin(now * 0.004 + i * 2.1) * Math.sin(now * 0.029 + i * 5.7) > 0.8 ? 0.14 : 0.42;
      const lg = lctx.createRadialGradient(lx, ly, 4, lx, ly, 118);
      lg.addColorStop(0, `rgba(0,0,0,${flick})`);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = lg;
      lctx.beginPath();
      lctx.arc(lx, ly, 118, 0, Math.PI * 2);
      lctx.fill();
    }

    // 4. Tiny eerie pinhole visibility on exit door so it glints subtly in the dark
    const exS = this.map.exitDoor.x - camX;
    const eyS = this.map.exitDoor.y - camY;
    const eg = lctx.createRadialGradient(exS, eyS, 2, exS, eyS, 68);
    eg.addColorStop(0, this.doorUnlocked ? 'rgba(0,0,0,0.92)' : 'rgba(0,0,0,0.55)');
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = eg;
    lctx.beginPath();
    lctx.arc(exS, eyS, 68, 0, Math.PI * 2);
    lctx.fill();

    lctx.restore();
  }

  private renderJumpscare(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void {
    const strobe = Math.floor(now / 55) % 2 === 0;
    ctx.fillStyle = strobe ? '#0b0405' : '#1c0506';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2 + (Math.random() - 0.5) * 32;
    const cy = h / 2 + (Math.random() - 0.5) * 26;
    const scale = Math.min(w, h) * 0.0022 * (1 + this.jumpscareTimer * 0.48);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Tall hollow face silhouette
    ctx.fillStyle = strobe ? '#040304' : '#e4e0d8';
    ctx.beginPath();
    ctx.ellipse(0, 0, 140, 210, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sunken eye sockets
    ctx.fillStyle = '#030304';
    ctx.beginPath();
    ctx.ellipse(-52, -46, 36, 48, -0.15, 0, Math.PI * 2);
    ctx.ellipse(52, -46, 36, 48, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Glowing pinprick pupils
    ctx.fillStyle = strobe ? '#ef4444' : '#ffffff';
    ctx.beginPath();
    ctx.arc(-48 + (Math.random() - 0.5) * 6, -42, 7, 0, Math.PI * 2);
    ctx.arc(48 + (Math.random() - 0.5) * 6, -42, 7, 0, Math.PI * 2);
    ctx.fill();

    // Screaming hollow mouth
    ctx.fillStyle = '#030304';
    ctx.beginPath();
    ctx.ellipse(0, 88, 56, 86, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (this.jumpscareTimer < 0.25) {
      ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - this.jumpscareTimer / 0.25)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}
