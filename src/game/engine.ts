import { SoundEngine } from './audio';
import {
  generateStage,
  PHYSICS,
  PLAYER_H,
  PLAYER_W,
  VIEW_WIDTH,
  VIRTUAL_HEIGHT,
} from './levelGenerator';
import {
  computeMovingPlatformStep,
  resolveVerticalPlatformCollision,
  shouldSkipHorizontalPushout,
} from './physics';
import {
  computeViewportLayout,
  GameRenderer,
  LightningState,
  ParticlePool,
  PlayerRenderState,
} from './renderer';
import { GameState, GoalDoor, HudSnapshot, Platform, StageData } from './types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStageCleared: (stageNumber: number, deathsOnStage: number, timeMs: number) => void;
  onStageDeath: (stageNumber: number) => void;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new GameRenderer();
  private particles = new ParticlePool(180);
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private timeSec = 0;

  private gameState: GameState = 'title';
  private stage!: StageData;
  private stageDeaths = 0;
  private totalDeaths = 0;
  private highestUnlocked = 1;
  private stageElapsedMs = 0;
  private trapRadarActive = false;

  // Player simulation state
  private px = 64;
  private py = 386;
  private vx = 0;
  private vy = 0;
  private facing: 1 | -1 = 1;
  private grounded = false;
  private groundedPlatform: Platform | null = null;
  private prevPlayerY = 386;
  private prevPlatformY = new Map<Platform, number>();
  private onIce = false;
  private gravityDir: 1 | -1 = 1;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private scaleX = 1;
  private scaleY = 1;
  private walkDist = 0;
  private blinkTimer = 0;
  private nextBlinkWait = 2.5;
  private panicked = false;
  private scarfNodes: Array<{ x: number; y: number }> = [];

  // Death / hitstop / shake
  private dead = false;
  private deathTimer = 0;
  private deathAngle = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private cameraX = 0;
  private dpr = 1;
  private cssW = 960;
  private cssH = 540;
  private lightningTimer = 3.2;
  private lightning: LightningState = { flash: 0, xFrac: 0.5, seed: 42, age: 0 };

  // Input state
  private keysHeld = new Set<string>();
  private jumpJustPressed = false;
  private jumpHeld = false;
  private prevJumpHeld = false;
  private touchLeft = false;
  private touchRight = false;
  private touchJump = false;
  private lastHudEmit = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D Canvas context not available');
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.loadStage(1, 0, 1);
  }

  public setTouchInput(control: 'left' | 'right' | 'jump', pressed: boolean): void {
    if (control === 'left') this.touchLeft = pressed;
    if (control === 'right') this.touchRight = pressed;
    if (control === 'jump') {
      if (pressed && !this.touchJump) {
        this.jumpJustPressed = true;
      }
      this.touchJump = pressed;
    }
  }

  public clearInputs(): void {
    this.keysHeld.clear();
    this.touchLeft = false;
    this.touchRight = false;
    this.touchJump = false;
    this.jumpJustPressed = false;
    this.jumpHeld = false;
  }

  public handleKeyDown(code: string): void {
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'KeyW'
    ) {
      if (!this.keysHeld.has(code)) {
        this.jumpJustPressed = true;
      }
    }
    this.keysHeld.add(code);
  }

  public handleKeyUp(code: string): void {
    this.keysHeld.delete(code);
  }

  public resize(width: number, height: number): void {
    const maxDpr = width < 768 ? 1.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.cssW = Math.max(320, width);
    this.cssH = Math.max(240, height);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
  }

  public setGameState(state: GameState): void {
    this.gameState = state;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = state;
    }
    SoundEngine.setRainActive(state === 'playing');
    if (state !== 'playing') {
      SoundEngine.updateSawbladeProximity(0);
    }
    this.clearInputs();
    this.emitHud(true);
  }

  public setTotalDeaths(total: number, highestUnlocked: number): void {
    this.totalDeaths = total;
    this.highestUnlocked = highestUnlocked;
    this.emitHud(true);
  }

  public activateTrapRadar(): void {
    this.trapRadarActive = true;
    this.emitHud(true);
  }

  public loadStage(
    stageNumber: number,
    totalDeaths = this.totalDeaths,
    highestUnlocked = this.highestUnlocked,
    preserveStageDeaths = false
  ): void {
    this.stage = generateStage(stageNumber);
    if (!preserveStageDeaths) {
      this.stageDeaths = 0;
      this.stageElapsedMs = 0;
      this.trapRadarActive = false;
    }
    this.totalDeaths = totalDeaths;
    this.highestUnlocked = highestUnlocked;
    this.resetPlayerToSpawn();
    this.emitHud(true);
  }

  public restartStage(): void {
    this.stage = generateStage(this.stage.stageNumber);
    this.resetPlayerToSpawn();
    this.emitHud(true);
  }

  private resetPlayerToSpawn(): void {
    this.px = this.stage.spawn.x;
    this.py = this.stage.spawn.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;
    this.groundedPlatform = null;
    this.prevPlayerY = this.py;
    this.prevPlatformY.clear();
    this.onIce = false;
    this.gravityDir = 1;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.dead = false;
    this.deathTimer = 0;
    this.deathAngle = 0;
    this.panicked = false;
    this.hitstopTimer = 0;
    this.cameraX = 0;
    this.particles.clear();
    this.scarfNodes = Array.from({ length: 5 }, (_, i) => ({
      x: this.px + PLAYER_W * 0.5 - i * 5,
      y: this.py + 15,
    }));
  }

  private running = false;

  public startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver === true;
    const tick = (now: number) => {
      if (!this.running) return;
      const frameStart = performance.now();
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.update(dt);
      this.draw(dt);
      if (!this.running) return;
      if (isAutomated) {
        const frameCost = performance.now() - frameStart;
        const delay = frameCost > 4 ? 28 : 20;
        window.setTimeout(() => {
          if (this.running) {
            this.rafId = requestAnimationFrame(tick);
          }
        }, delay);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    this.running = false;
    SoundEngine.setRainActive(false);
    SoundEngine.updateSawbladeProximity(0);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateLightning(dt: number): void {
    if (this.lightning.flash > 0) {
      this.lightning.age += dt;
      this.lightning.flash = Math.max(0, this.lightning.flash - dt * 2.2);
    }
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 7.5 + Math.random() * 6.5;
      this.lightning = {
        flash: 1,
        xFrac: 0.16 + Math.random() * 0.68,
        seed: Math.floor(Math.random() * 100000) + 1,
        age: 0,
      };
      if (this.gameState === 'playing') {
        SoundEngine.playThunder(0.75 + Math.random() * 0.25);
      }
    }
  }

  private update(dt: number): void {
    this.timeSec += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);

    // Title screen: lively camera pan & ambient motion
    if (this.gameState === 'title') {
      this.updateLightning(dt);
      const { visibleWorldW } = computeViewportLayout(this.cssW, this.cssH);
      const maxPan = Math.max(0, this.stage.worldWidth - visibleWorldW);
      this.cameraX = maxPan > 0 ? (Math.sin(this.timeSec * 0.35) * 0.5 + 0.5) * maxPan : 0;
      this.updateScarf(dt);
      this.updateBlink(dt);
      return;
    }

    if (this.gameState !== 'playing') {
      this.particles.update(dt);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.particles.update(dt);
      return;
    }

    this.stageElapsedMs += dt * 1000;
    this.particles.update(dt);
    this.updateBlink(dt);
    this.updateLightning(dt);

    // Death ragdoll sequence (0.40s auto-respawn)
    if (this.dead) {
      SoundEngine.updateSawbladeProximity(0);
      this.deathTimer -= dt;
      this.vy += PHYSICS.gravity * dt;
      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.deathAngle += dt * 14 * this.facing;
      this.updateScarf(dt);
      if (this.deathTimer <= 0) {
        this.stage = generateStage(this.stage.stageNumber);
        this.resetPlayerToSpawn();
        this.emitHud(true);
      }
      return;
    }

    this.prevPlayerY = this.py;
    this.updateTrapsAndPlatforms(dt);
    this.updatePlayerPhysics(dt);
    this.updateGoalDoors(dt);
    this.updateCamera(dt);

    if (this.timeSec - this.lastHudEmit > 0.12) {
      this.emitHud(false);
    }
  }

  private updateBlink(dt: number): void {
    if (this.blinkTimer > 0) {
      this.blinkTimer -= dt;
    } else {
      this.nextBlinkWait -= dt;
      if (this.nextBlinkWait <= 0) {
        this.blinkTimer = 0.12;
        this.nextBlinkWait = 2.2 + Math.random() * 2.6;
      }
    }
  }

  private updateScarf(dt: number): void {
    const anchorX = this.px + PLAYER_W * 0.5 - this.facing * 4;
    const anchorY = this.gravityDir === 1 ? this.py + 15 : this.py + PLAYER_H - 15;
    if (this.scarfNodes.length === 0) return;

    this.scarfNodes[0].x = anchorX;
    this.scarfNodes[0].y = anchorY;

    const windX = -this.facing * 26 + Math.sin(this.timeSec * 8) * 10;
    const segLen = 5.5;
    for (let i = 1; i < this.scarfNodes.length; i++) {
      const prev = this.scarfNodes[i - 1];
      const cur = this.scarfNodes[i];
      cur.x += windX * dt;
      cur.y += 38 * this.gravityDir * dt;

      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > segLen) {
        cur.x = prev.x + (dx / dist) * segLen;
        cur.y = prev.y + (dy / dist) * segLen;
      }
    }
  }

  private updateTrapsAndPlatforms(dt: number): void {
    const pCx = this.px + PLAYER_W * 0.5;
    const pCy = this.py + PLAYER_H * 0.5;
    let nearThreat = false;

    for (const plat of this.stage.platforms) {
      this.prevPlatformY.set(plat, plat.y);
      if (plat.kind === 'moving' && plat.moveRange && plat.moveSpeed) {
        const step = computeMovingPlatformStep(plat, this.timeSec, dt);
        plat.x = step.x;
        plat.y = step.y;
        plat.vx = step.vx;
        plat.vy = step.vy;
        if (this.groundedPlatform === plat) {
          this.px += step.deltaX;
          this.py += step.deltaY;
          this.px = Math.max(0, Math.min(this.stage.worldWidth - PLAYER_W, this.px));
        }
      } else if (plat.kind === 'trapdoor') {
        let shouldTrigger = false;
        if (plat.triggerOnStep) {
          const onFootTop =
            this.px + PLAYER_W > plat.x + 6 &&
            this.px < plat.x + plat.w - 6 &&
            Math.abs(this.py + PLAYER_H - plat.y) <= 10 &&
            this.vy >= -40;
          shouldTrigger = onFootTop;
        } else {
          const cx = plat.x + plat.w * 0.5;
          const cy = plat.y;
          const dist = Math.hypot(pCx - cx, pCy - cy);
          shouldTrigger = dist < (plat.triggerDist ?? 75);
        }
        if (!plat.triggered && shouldTrigger) {
          plat.triggered = true;
          plat.triggerTimer = plat.fallDelay ?? 0.1;
          SoundEngine.playTrapdoor();
        }
        if (plat.triggered && !plat.fallen) {
          nearThreat = true;
          plat.triggerTimer -= dt;
          if (plat.triggerTimer <= 0) {
            plat.fallen = true;
            plat.vy = 120;
            this.particles.burst(
              plat.x + plat.w * 0.5,
              plat.y + 8,
              10,
              this.stage.biome.platformTop,
              150,
              3.5,
              420
            );
          }
        }
        if (plat.fallen) {
          plat.vy += 1750 * dt;
          plat.y += plat.vy * dt;
        }
      } else if (plat.kind === 'crumble') {
        if (plat.triggered && !plat.fallen) {
          nearThreat = true;
          plat.triggerTimer -= dt;
          if (plat.triggerTimer <= 0) {
            plat.fallen = true;
            plat.vy = 95;
            SoundEngine.playTrapdoor();
            this.particles.burst(
              plat.x + plat.w * 0.5,
              plat.y + 8,
              10,
              '#94a3b8',
              140,
              3.5,
              420
            );
          }
        }
        if (plat.fallen) {
          plat.vy += 1650 * dt;
          plat.y += plat.vy * dt;
        }
      }
    }

    let minSawDist = Infinity;
    for (const h of this.stage.hazards) {
      if (h.kind === 'sawblade') {
        if (h.moveRange && h.moveSpeed) {
          const offset = Math.sin(this.timeSec * h.moveSpeed + h.phase) * h.moveRange;
          if (h.moveAxis === 'x') h.x = h.origX + offset;
          else h.y = h.origY + offset;
        }
        const dSaw = Math.hypot(pCx - (h.x + h.w * 0.5), pCy - (h.y + h.h * 0.5));
        if (dSaw < minSawDist) minSawDist = dSaw;
        if (dSaw < 110) {
          nearThreat = true;
        }
      } else if (h.kind === 'pop_spike') {
        const hx = h.x + h.w * 0.5;
        const hy = h.y + h.h * 0.5;
        if (!h.triggered && Math.hypot(pCx - hx, pCy - hy) < (h.triggerDist ?? 80)) {
          h.triggered = true;
          h.active = true;
          SoundEngine.playSpikeSlam();
        }
        if (h.triggered) {
          nearThreat = true;
          h.extendProgress = Math.min(1, h.extendProgress + dt * 11);
        }
      } else if (h.kind === 'ceiling_spike') {
        const hx = h.x + h.w * 0.5;
        const dx = Math.abs(pCx - hx);
        if (!h.triggered && dx < (h.triggerDist ?? 95) && pCy > h.y) {
          h.triggered = true;
          h.active = true;
          SoundEngine.playSpikeSlam();
        }
        if (h.triggered) {
          nearThreat = true;
          h.extendProgress = 1;
          h.y = Math.min(VIRTUAL_HEIGHT - 120, h.y + 680 * dt);
        }
      }
    }

    const sawProximity =
      minSawDist < 310 ? Math.max(0, Math.min(1, 1 - minSawDist / 310)) : 0;
    SoundEngine.updateSawbladeProximity(sawProximity);
    this.panicked = nearThreat;
  }

  private updatePlayerPhysics(dt: number): void {
    // Check gravity zones
    const pCx = this.px + PLAYER_W * 0.5;
    const pCy = this.py + PLAYER_H * 0.5;
    let targetGravity: 1 | -1 = 1;
    for (const gz of this.stage.gravityZones) {
      if (pCx >= gz.x && pCx <= gz.x + gz.w && pCy >= gz.y && pCy <= gz.y + gz.h) {
        targetGravity = gz.gravityScale < 0 ? -1 : 1;
        break;
      }
    }
    if (targetGravity !== this.gravityDir) {
      this.gravityDir = targetGravity;
      this.grounded = false;
      SoundEngine.playGravityFlip();
      this.particles.burst(pCx, pCy, 10, '#38bdf8', 150, 3, 0);
    }

    // Horizontal input
    const moveLeft =
      this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA') || this.touchLeft;
    const moveRight =
      this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD') || this.touchRight;
    const dir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    if (dir !== 0) {
      this.facing = dir > 0 ? 1 : -1;
      const accel = this.grounded
        ? this.onIce
          ? PHYSICS.iceAccel
          : PHYSICS.groundAccel
        : PHYSICS.airAccel;
      this.vx += dir * accel * dt;
      const maxSpd = this.onIce ? PHYSICS.moveSpeed * 1.18 : PHYSICS.moveSpeed;
      if (Math.abs(this.vx) > maxSpd) {
        this.vx = Math.sign(this.vx) * maxSpd;
      }
    } else {
      const decel = this.grounded
        ? this.onIce
          ? PHYSICS.iceFriction
          : PHYSICS.groundFriction
        : PHYSICS.airDrag;
      if (Math.abs(this.vx) <= decel * dt) {
        this.vx = 0;
      } else {
        this.vx -= Math.sign(this.vx) * decel * dt;
      }
    }

    // Jump input buffering & coyote time
    const jumpKeyHeld =
      this.keysHeld.has('Space') ||
      this.keysHeld.has('ArrowUp') ||
      this.keysHeld.has('KeyW') ||
      this.touchJump;
    this.jumpHeld = jumpKeyHeld;

    if (this.jumpJustPressed) {
      this.jumpBufferTimer = PHYSICS.jumpBufferMs / 1000;
      this.jumpJustPressed = false;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.grounded) {
      this.coyoteTimer = PHYSICS.coyoteMs / 1000;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Execute jump
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = PHYSICS.jumpVel * this.gravityDir;
      this.grounded = false;
      this.groundedPlatform = null;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.scaleX = 0.78;
      this.scaleY = 1.24;
      SoundEngine.playJump();
      this.particles.burst(
        this.px + PLAYER_W * 0.5,
        this.gravityDir === 1 ? this.py + PLAYER_H : this.py,
        6,
        '#e2e8f0',
        110,
        3,
        150 * this.gravityDir
      );
    }

    // Variable jump height cut on early release
    if (this.prevJumpHeld && !this.jumpHeld && this.vy * this.gravityDir < -120) {
      this.vy *= 0.48;
    }
    this.prevJumpHeld = this.jumpHeld;

    // Apply gravity
    this.vy += PHYSICS.gravity * this.gravityDir * dt;
    this.vy = Math.max(-980, Math.min(980, this.vy));

    // Horizontal move + collision
    this.px += this.vx * dt;
    if (this.px < 0) {
      this.px = 0;
      this.vx = 0;
    }
    if (this.px + PLAYER_W > this.stage.worldWidth) {
      this.px = this.stage.worldWidth - PLAYER_W;
      this.vx = 0;
    }

    for (const plat of this.stage.platforms) {
      if (plat.kind === 'fake_floor' || plat.fallen) continue;
      if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, plat.x, plat.y, plat.w, plat.h)) {
        const prevPlatY = this.prevPlatformY.get(plat) ?? plat.y;
        if (
          shouldSkipHorizontalPushout({
            py: this.py,
            playerH: PLAYER_H,
            vy: this.vy,
            prevPy: this.prevPlayerY,
            gravityDir: this.gravityDir,
            platY: plat.y,
            platH: plat.h,
            platVy: plat.vy,
            prevPlatY,
            dt,
          })
        ) {
          continue;
        }
        if (this.vx > 0) {
          this.px = plat.x - PLAYER_W;
          this.vx = 0;
        } else if (this.vx < 0) {
          this.px = plat.x + plat.w;
          this.vx = 0;
        }
      }
    }

    // Vertical move + collision
    const wasGrounded = this.grounded;
    this.grounded = false;
    this.groundedPlatform = null;
    this.onIce = false;
    this.py += this.vy * dt;

    for (const plat of this.stage.platforms) {
      if (plat.fallen) continue;
      if (plat.kind === 'fake_floor') {
        if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, plat.x, plat.y, plat.w, plat.h)) {
          if (!plat.triggered) {
            plat.triggered = true;
            plat.fallen = true;
            SoundEngine.playTrapdoor();
            this.particles.burst(plat.x + plat.w * 0.5, plat.y + 10, 12, '#94a3b8', 180, 4, 500);
          }
        }
        continue;
      }

      const prevPlatY = this.prevPlatformY.get(plat) ?? plat.y;
      const resolution = resolveVerticalPlatformCollision({
        px: this.px,
        py: this.py,
        playerW: PLAYER_W,
        playerH: PLAYER_H,
        vy: this.vy,
        prevPy: this.prevPlayerY,
        gravityDir: this.gravityDir,
        platX: plat.x,
        platY: plat.y,
        platW: plat.w,
        platH: plat.h,
        platVy: plat.vy,
        prevPlatY,
      });

      if (resolution === 'top') {
        this.py = plat.y - PLAYER_H;
        if (plat.kind === 'bounce') {
          this.vy = plat.bounceForce ?? PHYSICS.bounceVel;
          plat.triggered = true;
          this.scaleX = 0.72;
          this.scaleY = 1.32;
          SoundEngine.playBounce();
          this.particles.burst(this.px + PLAYER_W * 0.5, plat.y, 10, '#34d399', 180, 3.5, 320);
        } else {
          if (!wasGrounded && this.gravityDir === 1 && this.vy > 180) {
            this.scaleX = 1.24;
            this.scaleY = 0.76;
            SoundEngine.playLand();
            this.particles.burst(this.px + PLAYER_W * 0.5, plat.y, 5, '#cbd5e1', 90, 2.5, 180);
          }
          this.vy = 0;
          if (this.gravityDir === 1) {
            this.grounded = true;
            this.groundedPlatform = plat;
            this.onIce = plat.kind === 'ice';
            if (plat.kind === 'crumble' && !plat.triggered) {
              plat.triggered = true;
              plat.triggerTimer = plat.fallDelay ?? 0.34;
            }
          }
        }
      } else if (resolution === 'bottom') {
        this.py = plat.y + plat.h;
        if (this.gravityDir === -1) {
          if (!wasGrounded) {
            this.scaleX = 1.24;
            this.scaleY = 0.76;
            SoundEngine.playLand();
          }
          this.vy = 0;
          this.grounded = true;
          this.groundedPlatform = plat;
          this.onIce = plat.kind === 'ice';
        } else {
          this.vy = Math.max(0, plat.vy);
        }
      }
    }

    // Walk distance & footsteps
    if (this.grounded && Math.abs(this.vx) > 25) {
      this.walkDist += Math.abs(this.vx) * dt;
      SoundEngine.playFootstep();
    }

    // Smoothly damp squash-and-stretch back to 1
    const damp = 1 - Math.exp(-16 * dt);
    this.scaleX += (1 - this.scaleX) * damp;
    this.scaleY += (1 - this.scaleY) * damp;

    this.updateScarf(dt);

    // Out of bounds fall death
    if (this.py > VIRTUAL_HEIGHT + 55 || this.py < -110) {
      this.triggerDeath();
      return;
    }

    // Hazard collision check (forgiving hitbox inset by 4px)
    for (const h of this.stage.hazards) {
      if (!h.active || h.extendProgress < 0.35) continue;
      if (
        this.overlaps(
          this.px + 4,
          this.py + 4,
          PLAYER_W - 8,
          PLAYER_H - 8,
          h.x + 4,
          h.y + 4,
          h.w - 8,
          h.h - 8
        )
      ) {
        this.triggerDeath();
        return;
      }
    }
  }

  private updateGoalDoors(dt: number): void {
    const updateDoorRunaway = (door: GoalDoor) => {
      if (!door.isRunaway) return;
      const dist = Math.hypot(
        this.px + PLAYER_W * 0.5 - (door.x + door.w * 0.5),
        this.py + PLAYER_H * 0.5 - (door.y + door.h * 0.5)
      );
      if (!door.runawayTriggered && dist < (door.runawayTriggerDist ?? 100)) {
        door.runawayTriggered = true;
        SoundEngine.playDoorRun();
      }
      if (door.runawayTriggered && door.runawayProgress < 1) {
        door.runawayProgress = Math.min(1, door.runawayProgress + dt * 2.1);
        door.legPhase += dt;
        const t = 1 - Math.pow(1 - door.runawayProgress, 3);
        const tx = door.runawayTargetX ?? door.origX;
        const ty = door.runawayTargetY ?? door.origY;
        const hop = Math.sin(door.runawayProgress * Math.PI * 3) * 18;
        door.x = door.origX + (tx - door.origX) * t;
        door.y = door.origY + (ty - door.origY) * t - Math.abs(hop);
      }
    };

    for (const fake of this.stage.fakeGoals) {
      updateDoorRunaway(fake);
    }
    updateDoorRunaway(this.stage.goal);

    // Check reaching real goal door
    const g = this.stage.goal;
    if (
      this.overlaps(
        this.px + 2,
        this.py + 2,
        PLAYER_W - 4,
        PLAYER_H - 4,
        g.x + 6,
        g.y + 6,
        g.w - 12,
        g.h - 6
      )
    ) {
      SoundEngine.playVictory();
      this.particles.burst(g.x + g.w * 0.5, g.y + g.h * 0.5, 24, '#34d399', 260, 4.5, 280);
      this.particles.burst(g.x + g.w * 0.5, g.y + g.h * 0.3, 18, '#fbbf24', 220, 4, 240);
      this.setGameState('gameover');
      this.callbacks.onStageCleared(
        this.stage.stageNumber,
        this.stageDeaths,
        Math.round(this.stageElapsedMs)
      );
    }
  }

  private updateCamera(dt: number): void {
    const { visibleWorldW } = computeViewportLayout(this.cssW, this.cssH);
    const maxCam = Math.max(0, this.stage.worldWidth - visibleWorldW);
    const targetCam = Math.max(
      0,
      Math.min(maxCam, this.px + PLAYER_W * 0.5 - visibleWorldW * 0.36)
    );
    const smooth = 1 - Math.exp(-9 * dt);
    this.cameraX += (targetCam - this.cameraX) * smooth;
  }

  private triggerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.deathTimer = 0.4;
    this.hitstopTimer = 0.045;
    this.trauma = 0.85;
    this.vx = -this.facing * 120;
    this.vy = -420;
    this.stageDeaths += 1;
    this.totalDeaths += 1;

    SoundEngine.playDeath();
    this.particles.burst(
      this.px + PLAYER_W * 0.5,
      this.py + PLAYER_H * 0.5,
      20,
      '#ef4444',
      260,
      4.5,
      460
    );
    this.particles.burst(
      this.px + PLAYER_W * 0.5,
      this.py + PLAYER_H * 0.5,
      10,
      '#fde68a',
      200,
      3.5,
      420
    );

    this.callbacks.onStageDeath(this.stage.stageNumber);
    this.emitHud(true);
  }

  private overlaps(
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number
  ): boolean {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  private draw(dt: number): void {
    this.ctx.save();
    this.ctx.scale(this.dpr, this.dpr);

    const shakeMag = this.trauma * this.trauma * 12;
    const shakeX = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;

    const playerState: PlayerRenderState = {
      x: this.px,
      y: this.py,
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      grounded: this.grounded,
      gravityDir: this.gravityDir,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      walkDist: this.walkDist,
      blinkTimer: this.blinkTimer,
      panicked: this.panicked,
      dead: this.dead,
      deathAngle: this.deathAngle,
      scarfNodes: this.scarfNodes,
    };

    this.renderer.render(
      this.ctx,
      this.cssW,
      this.cssH,
      this.stage,
      playerState,
      this.particles,
      this.cameraX,
      shakeX,
      shakeY,
      this.timeSec,
      this.trapRadarActive,
      dt,
      this.lightning
    );

    this.ctx.restore();
  }

  private emitHud(force: boolean): void {
    if (force) {
      this.lastHudEmit = this.timeSec;
    } else {
      this.lastHudEmit = this.timeSec;
    }
    this.callbacks.onHudUpdate({
      gameState: this.gameState,
      stageNumber: this.stage.stageNumber,
      stageTitle: this.stage.title,
      biomeName: this.stage.biome.name,
      biomeId: this.stage.biome.id,
      stageDeaths: this.stageDeaths,
      totalDeaths: this.totalDeaths,
      elapsedMs: Math.round(this.stageElapsedMs),
      trapRadarActive: this.trapRadarActive,
      skipHighlighted: this.stageDeaths >= 3,
      highestUnlocked: this.highestUnlocked,
      lastClearStats: null,
    });
  }
}
