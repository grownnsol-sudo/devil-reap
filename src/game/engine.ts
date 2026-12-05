import { SoundEngine } from './audio';
import { CHAPTERS, getChapterConfig, TOTAL_STAGES } from './biomes';
import {
  generateStage,
  PHYSICS,
  PLAYER_H,
  PLAYER_W,
  VIRTUAL_HEIGHT,
} from './levelGenerator';
import {
  computeGeyserState,
  computeMovingPlatformStep,
  computeWindForceAt,
  findFloorYBelow,
  resolveCritterInteraction,
  resolveShellHitAction,
  resolveVerticalPlatformCollision,
  shouldSkipHorizontalPushout,
  stepPowerUpItem,
} from './physics';
import {
  computeViewportLayout,
  GameRenderer,
  LightningState,
  ParticlePool,
  PlayerRenderState,
} from './renderer';
import {
  Coin,
  FloatingPopup,
  GameState,
  GoalDoor,
  HudSnapshot,
  PatrolCritter,
  Platform,
  PowerUpItem,
  StageData,
  WarpPipe,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStageCleared: (stageNumber: number, deathsOnStage: number, timeMs: number) => void;
  onStageDeath: (stageNumber: number) => void;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new GameRenderer();
  private particles = new ParticlePool(140);
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private timeSec = 0;

  private gameState: GameState = 'title';
  private stage!: StageData;
  private stageDeaths = 0;
  private totalDeaths = 0;
  private totalStars = 0;
  private coinsCollected = 0;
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
  private inQuicksand = false;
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

  // Death / hitstop / shake / adaptive quality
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
  private avgFrameCostMs = 4;
  private qualityScale = 1;

  // Input state
  private keysHeld = new Set<string>();
  private jumpJustPressed = false;
  private jumpHeld = false;
  private prevJumpHeld = false;
  private touchLeft = false;
  private touchRight = false;
  private touchJump = false;
  private lastHudEmit = 0;

  // Bonus room, warp pipes, midway checkpoint, and Mario power-up / score state
  private inBonusRoom = false;
  private checkpointReached = false;
  private onEntryPipe: WarpPipe | null = null;
  private activeEntryPipe: WarpPipe | null = null;
  private pipeWarpPhase: 'none' | 'entering' | 'exiting' = 'none';
  private pipeWarpTimer = 0;
  private isSuper = false;
  private score = 0;
  private damageInvulnTimer = 0;
  private shellKickSafeTimer = 0;
  private powerUps: PowerUpItem[] = [];
  private popups: FloatingPopup[] = [];
  private lastHudKey = '';

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('2D Canvas context not available');
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.loadStage(1, 0, 0);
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

  public tryEnterPipe(): boolean {
    if (
      this.gameState !== 'playing' ||
      this.dead ||
      this.inBonusRoom ||
      this.pipeWarpPhase !== 'none' ||
      !this.onEntryPipe ||
      !this.stage.bonusRoom
    ) {
      return false;
    }
    this.beginEnterBonusPipe(this.onEntryPipe);
    return true;
  }

  public handleKeyDown(code: string): void {
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      if (!this.keysHeld.has(code)) {
        this.jumpJustPressed = true;
      }
    }
    if (code === 'ArrowDown' || code === 'KeyS') {
      this.tryEnterPipe();
    }
    this.keysHeld.add(code);
  }

  public handleKeyUp(code: string): void {
    this.keysHeld.delete(code);
  }

  public resize(width: number, height: number): void {
    this.cssW = Math.max(320, width);
    this.cssH = Math.max(240, height);
    const rawDpr = window.devicePixelRatio || 1;
    // Cap backing store pixel count to ~1.6M pixels so Retina laptops and high-DPI phones stay cool at 60 FPS
    const maxPixels = 1_600_000;
    const pixelCapDpr = Math.sqrt(maxPixels / Math.max(1, this.cssW * this.cssH));
    const deviceCap = this.cssW < 768 ? 1.35 : 1.5;
    this.dpr = Math.max(1, Math.min(rawDpr, deviceCap, pixelCapDpr));
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
  }

  public setGameState(state: GameState): void {
    this.gameState = state;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = state;
    }
    SoundEngine.setBonusRoomMode(this.inBonusRoom);
    SoundEngine.setChapterAmbience(this.stage.biome.weatherKind, state === 'playing', this.stage.chapterNumber);
    if (this.inBonusRoom) {
      SoundEngine.setRainActive(false);
    }
    if (state !== 'playing') {
      SoundEngine.updateSawbladeProximity(0);
      SoundEngine.updateWindIntensity(0);
    }
    this.clearInputs();
    this.emitHud(true);
  }

  public setProgressTotals(totalDeaths: number, totalStars: number): void {
    this.totalDeaths = totalDeaths;
    this.totalStars = totalStars;
    this.emitHud(true);
  }

  public activateTrapRadar(): void {
    this.trapRadarActive = true;
    this.emitHud(true);
  }

  public loadStage(
    stageNumber: number,
    totalDeaths = this.totalDeaths,
    totalStars = this.totalStars,
    preserveStageDeaths = false
  ): void {
    const clamped = Math.max(1, Math.min(TOTAL_STAGES, stageNumber));
    this.stage = generateStage(clamped);
    if (!preserveStageDeaths) {
      this.stageDeaths = 0;
      this.stageElapsedMs = 0;
      this.trapRadarActive = false;
      this.score = 0;
    }
    this.totalDeaths = totalDeaths;
    this.totalStars = totalStars;
    this.checkpointReached = false;
    this.resetPlayerToSpawn(true);
    if (this.gameState === 'playing') {
      SoundEngine.setChapterAmbience(this.stage.biome.weatherKind, true, this.stage.chapterNumber);
    }
    this.emitHud(true);
  }

  public restartStage(): void {
    this.stage = generateStage(this.stage.stageNumber);
    this.checkpointReached = false;
    this.score = 0;
    this.resetPlayerToSpawn(true);
    if (this.gameState === 'playing') {
      SoundEngine.setChapterAmbience(this.stage.biome.weatherKind, true, this.stage.chapterNumber);
    }
    this.emitHud(true);
  }

  private getActivePlatforms(): Platform[] {
    return this.inBonusRoom && this.stage.bonusRoom
      ? this.stage.bonusRoom.platforms
      : this.stage.platforms;
  }

  private getActivePipes(): WarpPipe[] {
    return this.inBonusRoom && this.stage.bonusRoom
      ? this.stage.bonusRoom.pipes
      : this.stage.pipes;
  }

  private getActiveCoins(): Coin[] {
    return this.inBonusRoom && this.stage.bonusRoom
      ? this.stage.bonusRoom.coins
      : this.stage.coins;
  }

  private getActiveCritters(): PatrolCritter[] {
    return this.inBonusRoom && this.stage.bonusRoom
      ? this.stage.bonusRoom.critters
      : this.stage.critters;
  }

  private getActiveWorldWidth(): number {
    return this.inBonusRoom && this.stage.bonusRoom
      ? this.stage.bonusRoom.worldWidth
      : this.stage.worldWidth;
  }

  private getTotalStageCoins(): number {
    return this.stage.coins.length + (this.stage.bonusRoom ? this.stage.bonusRoom.coins.length : 0);
  }

  private resetPlayerToSpawn(resetCoins = true): void {
    this.inBonusRoom = false;
    this.onEntryPipe = null;
    this.activeEntryPipe = null;
    this.pipeWarpPhase = 'none';
    this.pipeWarpTimer = 0;
    SoundEngine.setBonusRoomMode(false);

    if (this.checkpointReached && this.stage.checkpoint) {
      this.px = this.stage.checkpoint.x - PLAYER_W * 0.5;
      this.py = this.stage.checkpoint.y - PLAYER_H;
      const { visibleWorldW } = computeViewportLayout(this.cssW, this.cssH);
      const maxCam = Math.max(0, this.stage.worldWidth - visibleWorldW);
      this.cameraX = Math.max(0, Math.min(maxCam, this.px - visibleWorldW * 0.36));
    } else {
      this.px = this.stage.spawn.x;
      this.py = this.stage.spawn.y;
      this.cameraX = 0;
    }

    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;
    this.groundedPlatform = null;
    this.prevPlayerY = this.py;
    this.prevPlatformY.clear();
    this.onIce = false;
    this.inQuicksand = false;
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
    this.isSuper = false;
    this.damageInvulnTimer = 0;
    this.shellKickSafeTimer = 0;
    this.powerUps = [];
    this.popups = [];
    if (resetCoins) {
      this.coinsCollected = 0;
    }
    this.particles.clear();
    this.scarfNodes = Array.from({ length: 5 }, (_, i) => ({
      x: this.px + PLAYER_W * 0.5 - i * 5,
      y: this.py + 15,
    }));
  }

  private addPopup(x: number, y: number, text: string, color = '#fde047'): void {
    this.popups.push({
      x,
      y,
      vy: -44,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  private respawnPreservingCoins(): void {
    const collectedSurface = new Set(
      this.stage.coins.filter((c) => c.collected).map((c) => c.id)
    );
    const collectedBonus = new Set(
      (this.stage.bonusRoom?.coins ?? []).filter((c) => c.collected).map((c) => c.id)
    );
    const usedMysteries = new Set(
      this.stage.platforms.filter((p) => p.kind === 'mystery' && p.used).map((p) => p.id)
    );
    const usedBonusMysteries = new Set(
      (this.stage.bonusRoom?.platforms ?? [])
        .filter((p) => p.kind === 'mystery' && p.used)
        .map((p) => p.id)
    );

    this.stage = generateStage(this.stage.stageNumber);

    if (this.checkpointReached) {
      for (const c of this.stage.coins) {
        if (collectedSurface.has(c.id)) c.collected = true;
      }
      if (this.stage.bonusRoom) {
        for (const c of this.stage.bonusRoom.coins) {
          if (collectedBonus.has(c.id)) c.collected = true;
        }
        for (const p of this.stage.bonusRoom.platforms) {
          if (usedBonusMysteries.has(p.id)) p.used = true;
        }
      }
      for (const p of this.stage.platforms) {
        if (usedMysteries.has(p.id)) p.used = true;
      }
    }

    this.resetPlayerToSpawn(!this.checkpointReached);
    if (this.gameState === 'playing') {
      SoundEngine.setRainActive(true);
    }
    this.emitHud(true);
  }

  private beginEnterBonusPipe(pipe: WarpPipe): void {
    this.pipeWarpPhase = 'entering';
    this.pipeWarpTimer = 0.28;
    this.activeEntryPipe = pipe;
    this.onEntryPipe = null;
    this.vx = 0;
    this.vy = 0;
    this.px = pipe.x + (pipe.w - PLAYER_W) * 0.5;
    SoundEngine.playPipeWarp();
    SoundEngine.updateSawbladeProximity(0);
    SoundEngine.updateWindIntensity(0);
    this.particles.burst(pipe.x + pipe.w * 0.5, pipe.y, 12, '#34d399', 180, 3.5, 220);
    this.emitHud(true);
  }

  private beginExitBonusRoom(): void {
    if (this.pipeWarpPhase !== 'none') return;
    this.pipeWarpPhase = 'exiting';
    this.pipeWarpTimer = 0.28;
    this.vx = 0;
    this.vy = 0;
    SoundEngine.playPipeWarp();
    const exitPipe = this.stage.bonusRoom?.pipes.find((p) => p.kind === 'exit');
    if (exitPipe) {
      this.px = exitPipe.x + (exitPipe.w - PLAYER_W) * 0.5;
      this.particles.burst(exitPipe.x + exitPipe.w * 0.5, exitPipe.y, 12, '#fbbf24', 180, 3.5, 220);
    }
    this.emitHud(true);
  }

  private running = false;
  private modalOpen = false;

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (!open) {
      this.lastTimestamp = performance.now();
    }
  }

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
      if (!this.modalOpen) {
        this.update(dt);
        this.draw(dt);
      }
      if (!this.running) return;

      const frameCost = performance.now() - frameStart;
      if (!isAutomated && !this.modalOpen) {
        this.avgFrameCostMs = this.avgFrameCostMs * 0.92 + frameCost * 0.08;
        this.qualityScale = this.avgFrameCostMs > 12 ? 0.65 : 1;
        this.rafId = requestAnimationFrame(tick);
      } else {
        const delay = this.modalOpen ? 100 : frameCost > 4 ? 48 : 30;
        window.setTimeout(() => {
          if (this.running) {
            this.rafId = requestAnimationFrame(tick);
          }
        }, delay);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    this.running = false;
    SoundEngine.setRainActive(false);
    SoundEngine.setMusicActive(false);
    SoundEngine.updateSawbladeProximity(0);
    SoundEngine.updateWindIntensity(0);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateLightning(dt: number): void {
    if (!this.stage.biome.hasLightning) {
      this.lightning.flash = 0;
      return;
    }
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
    if (this.damageInvulnTimer > 0) {
      this.damageInvulnTimer = Math.max(0, this.damageInvulnTimer - dt);
    }
    if (this.shellKickSafeTimer > 0) {
      this.shellKickSafeTimer = Math.max(0, this.shellKickSafeTimer - dt);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y += pop.vy * dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
      }
    }
    this.particles.update(dt);
    this.updateBlink(dt);
    this.updateLightning(dt);

    if (this.pipeWarpPhase !== 'none') {
      this.pipeWarpTimer -= dt;
      this.py += 92 * dt;
      this.updateScarf(dt);
      if (this.pipeWarpTimer <= 0) {
        if (this.pipeWarpPhase === 'entering' && this.stage.bonusRoom) {
          this.inBonusRoom = true;
          this.gravityDir = 1;
          this.inQuicksand = false;
          this.onIce = false;
          this.powerUps = [];
          this.px = this.stage.bonusRoom.spawn.x;
          this.py = this.stage.bonusRoom.spawn.y;
          this.prevPlayerY = this.py;
          this.vx = 0;
          this.vy = 0;
          this.grounded = true;
          this.groundedPlatform = null;
          this.cameraX = 0;
          this.pipeWarpPhase = 'none';
          this.scarfNodes.forEach((n, idx) => {
            n.x = this.px + PLAYER_W * 0.5 - idx * 5;
            n.y = this.py + 15;
          });
          SoundEngine.setBonusRoomMode(true);
          SoundEngine.setRainActive(false);
          this.particles.burst(this.px + PLAYER_W * 0.5, this.py + PLAYER_H * 0.5, 12, '#fde047', 180, 3.5, 220);
          this.emitHud(true);
        } else if (this.pipeWarpPhase === 'exiting') {
          this.inBonusRoom = false;
          this.gravityDir = 1;
          this.inQuicksand = false;
          this.onIce = false;
          this.powerUps = [];
          const fallbackPipe = this.stage.pipes.find((p) => p.kind === 'entry');
          const refPipe = this.activeEntryPipe ?? fallbackPipe;
          this.px = refPipe?.destX ?? this.stage.spawn.x;
          this.py = (refPipe?.destY ?? this.stage.spawn.y) - 6;
          this.prevPlayerY = this.py;
          this.vx = 85;
          this.vy = -345;
          this.grounded = false;
          this.groundedPlatform = null;
          const { visibleWorldW } = computeViewportLayout(this.cssW, this.cssH);
          const maxCam = Math.max(0, this.stage.worldWidth - visibleWorldW);
          this.cameraX = Math.max(0, Math.min(maxCam, this.px - visibleWorldW * 0.36));
          this.pipeWarpPhase = 'none';
          this.scarfNodes.forEach((n, idx) => {
            n.x = this.px + PLAYER_W * 0.5 - idx * 5;
            n.y = this.py + 15;
          });
          SoundEngine.setBonusRoomMode(false);
          SoundEngine.setRainActive(true);
          this.particles.burst(this.px + PLAYER_W * 0.5, this.py + PLAYER_H, 14, '#fbbf24', 200, 3.5, 240);
          this.emitHud(true);
        } else {
          this.pipeWarpPhase = 'none';
        }
      }
      return;
    }

    if (this.dead) {
      SoundEngine.updateSawbladeProximity(0);
      SoundEngine.updateWindIntensity(0);
      this.deathTimer -= dt;
      this.vy += PHYSICS.gravity * dt;
      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.deathAngle += dt * 14 * this.facing;
      this.updateScarf(dt);
      if (this.deathTimer <= 0) {
        this.respawnPreservingCoins();
      }
      return;
    }

    this.prevPlayerY = this.py;
    this.updateTrapsAndPlatforms(dt);
    this.updatePlayerPhysics(dt);
    if (!this.inBonusRoom) {
      this.updateGoalDoors(dt);
    }
    this.updateCamera(dt);

    if (this.timeSec - this.lastHudEmit > 0.15) {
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
    const activePlatforms = this.getActivePlatforms();
    const activeCoins = this.getActiveCoins();
    const activeCritters = this.getActiveCritters();
    const activeWorldW = this.getActiveWorldWidth();

    for (const plat of activePlatforms) {
      this.prevPlatformY.set(plat, plat.y);
      if (plat.bumpOffset && Math.abs(plat.bumpOffset) > 0.1) {
        plat.bumpOffset *= Math.exp(-16 * dt);
        if (Math.abs(plat.bumpOffset) < 0.25) plat.bumpOffset = 0;
      }
      if (plat.kind === 'moving' && plat.moveRange && plat.moveSpeed) {
        const step = computeMovingPlatformStep(plat, this.timeSec, dt);
        plat.x = step.x;
        plat.y = step.y;
        plat.vx = step.vx;
        plat.vy = step.vy;
        if (this.groundedPlatform === plat) {
          this.px += step.deltaX;
          this.py += step.deltaY;
          this.prevPlayerY += step.deltaY;
          this.px = Math.max(0, Math.min(activeWorldW - PLAYER_W, this.px));
        }
      } else if (plat.kind === 'trapdoor') {
        let shouldTrigger = false;
        if (plat.triggerOnStep) {
          if (this.gravityDir === 1) {
            shouldTrigger =
              this.px + PLAYER_W > plat.x + 6 &&
              this.px < plat.x + plat.w - 6 &&
              Math.abs(this.py + PLAYER_H - plat.y) <= 10 &&
              this.vy >= -40;
          } else {
            shouldTrigger =
              this.px + PLAYER_W > plat.x + 6 &&
              this.px < plat.x + plat.w - 6 &&
              Math.abs(this.py - (plat.y + plat.h)) <= 10 &&
              this.vy <= 40;
          }
        } else {
          const dist = Math.hypot(pCx - (plat.x + plat.w * 0.5), pCy - plat.y);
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
              8,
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
            this.particles.burst(plat.x + plat.w * 0.5, plat.y + 8, 8, '#94a3b8', 140, 3.5, 420);
          }
        }
        if (plat.fallen) {
          plat.vy += 1650 * dt;
          plat.y += plat.vy * dt;
        }
      }
    }

    let minSawDist = Infinity;
    if (!this.inBonusRoom) {
      for (const h of this.stage.hazards) {
        if (h.kind === 'sawblade') {
          if (h.moveRange && h.moveSpeed) {
            const offset = Math.sin(this.timeSec * h.moveSpeed + h.phase) * h.moveRange;
            if (h.moveAxis === 'x') h.x = h.origX + offset;
            else h.y = h.origY + offset;
          }
          const dSaw = Math.hypot(pCx - (h.x + h.w * 0.5), pCy - (h.y + h.h * 0.5));
          if (dSaw < minSawDist) minSawDist = dSaw;
          if (dSaw < 110) nearThreat = true;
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
          const dx = Math.abs(pCx - (h.x + h.w * 0.5));
          if (!h.triggered && dx < (h.triggerDist ?? 95) && pCy > h.y) {
            h.triggered = true;
            h.active = true;
            SoundEngine.playSpikeSlam();
          }
          if (h.triggered && !h.landed) {
            nearThreat = true;
            h.extendProgress = 1;
            const floorY = findFloorYBelow(this.stage.platforms, h.x, h.w, h.origY + h.h, VIRTUAL_HEIGHT + 20);
            const stopY = floorY - h.h;
            h.y += 680 * dt;
            if (h.y >= stopY) {
              h.y = stopY;
              h.landed = true;
              this.particles.burst(h.x + h.w * 0.5, floorY, 6, '#cbd5e1', 120, 3, 280);
            }
          }
        } else if (h.kind === 'icicle') {
          const dx = Math.abs(pCx - (h.x + h.w * 0.5));
          if (!h.triggered && dx < (h.triggerDist ?? 90) && pCy > h.y) {
            h.triggered = true;
            h.active = true;
            h.extendProgress = 1;
            SoundEngine.playIcicleSnap();
            this.particles.burst(h.x + h.w * 0.5, h.y + 4, 6, '#e0f2fe', 110, 3, 280);
          }
          if (h.triggered && !h.landed) {
            nearThreat = true;
            const floorY = findFloorYBelow(this.stage.platforms, h.x, h.w, h.origY + h.h, VIRTUAL_HEIGHT + 40);
            h.y += 610 * dt;
            if (h.y + h.h >= floorY) {
              if (floorY <= VIRTUAL_HEIGHT) {
                h.landed = true;
                h.active = false;
                this.particles.burst(h.x + h.w * 0.5, floorY, 10, '#bae6fd', 150, 3.2, 340);
              } else {
                h.active = false;
                h.landed = true;
              }
            }
          }
        } else if (h.kind === 'geyser') {
          const prevActive = h.active;
          const gs = computeGeyserState(this.timeSec, h.phase, h.cycleDuration ?? 3.2);
          h.active = gs.active;
          h.extendProgress = gs.extendProgress;
          if (!prevActive && gs.active && Math.abs(pCx - (h.x + h.w * 0.5)) < 360) {
            SoundEngine.playGeyserErupt();
          }
          if (gs.phaseName !== 'dormant' && Math.abs(pCx - (h.x + h.w * 0.5)) < 110) {
            nearThreat = true;
          }
        }
      }
    }

    // Update coins (bobbing + popped coins from ? blocks)
    for (const coin of activeCoins) {
      if (coin.popTimer !== undefined && coin.popTimer > 0) {
        coin.popTimer -= dt;
        coin.vy = (coin.vy ?? 0) + 900 * dt;
        coin.y += coin.vy * dt;
        if (coin.popTimer <= 0) {
          coin.collected = true;
        }
      }
    }

    // Update Mario-style patrol critters & sliding shells
    const activePipes = this.getActivePipes();
    for (const c of activeCritters) {
      if (c.squashed) {
        c.squashTimer -= dt;
        continue;
      }
      if (c.critterKind === 'shell' && c.shellState === 'tucked') {
        continue;
      }
      c.x += c.vx * dt;
      const isSliding = c.critterKind === 'shell' && c.shellState === 'sliding';
      if (isSliding) {
        // Sliding shell patrols full platform/stage span and bounces off walls & pipes
        if (c.x < 4) {
          c.x = 4;
          c.vx = Math.abs(c.vx);
        } else if (c.x + c.w > activeWorldW - 4) {
          c.x = activeWorldW - 4 - c.w;
          c.vx = -Math.abs(c.vx);
        }
        for (const pipe of activePipes) {
          if (this.overlaps(c.x, c.y, c.w, c.h, pipe.x, pipe.y, pipe.w, pipe.h)) {
            if (c.vx > 0) {
              c.x = pipe.x - c.w;
              c.vx = -Math.abs(c.vx);
            } else {
              c.x = pipe.x + pipe.w;
              c.vx = Math.abs(c.vx);
            }
          }
        }
        // Knock out other critters along path
        for (const other of activeCritters) {
          if (other === c || other.squashed) continue;
          if (this.overlaps(c.x, c.y, c.w, c.h, other.x, other.y, other.w, other.h)) {
            other.squashed = true;
            other.squashTimer = 0.4;
            this.score += 200;
            SoundEngine.playStomp();
            this.addPopup(other.x + other.w * 0.5, other.y - 6, '+200', '#38bdf8');
            this.particles.burst(other.x + other.w * 0.5, other.y + 8, 10, '#fbbf24', 180, 3.5, 320);
          }
        }
        // Bounce off patrol edge bounds too so shell doesn't walk off abyss edges
        if (c.x <= c.minX) {
          c.x = c.minX;
          c.vx = Math.abs(c.vx);
        } else if (c.x + c.w >= c.maxX) {
          c.x = c.maxX - c.w;
          c.vx = -Math.abs(c.vx);
        }
      } else {
        if (c.x <= c.minX) {
          c.x = c.minX;
          c.vx = Math.abs(c.vx);
        } else if (c.x + c.w >= c.maxX) {
          c.x = c.maxX - c.w;
          c.vx = -Math.abs(c.vx);
        }
      }
    }

    // Update active Power-Up Mushrooms
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const item = this.powerUps[i];
      stepPowerUpItem(item, activePlatforms, activePipes, activeWorldW, dt);
      if (!item.active) {
        this.powerUps.splice(i, 1);
      }
    }

    const sawProximity = minSawDist < 310 ? Math.max(0, Math.min(1, 1 - minSawDist / 310)) : 0;
    SoundEngine.updateSawbladeProximity(sawProximity);
    this.panicked = nearThreat;
  }

  private updatePlayerPhysics(dt: number): void {
    const pCx = this.px + PLAYER_W * 0.5;
    const pCy = this.py + PLAYER_H * 0.5;
    const activePlatforms = this.getActivePlatforms();
    const activePipes = this.getActivePipes();
    const activeCoins = this.getActiveCoins();
    const activeCritters = this.getActiveCritters();
    const activeWorldW = this.getActiveWorldWidth();

    // Gravity zones (Chapter 6, surface only)
    let targetGravity: 1 | -1 = 1;
    if (!this.inBonusRoom) {
      for (const gz of this.stage.gravityZones) {
        if (pCx >= gz.x && pCx <= gz.x + gz.w && pCy >= gz.y && pCy <= gz.y + gz.h) {
          targetGravity = gz.gravityScale < 0 ? -1 : 1;
          break;
        }
      }
    }
    if (targetGravity !== this.gravityDir) {
      this.gravityDir = targetGravity;
      this.grounded = false;
      SoundEngine.playGravityFlip();
      this.particles.burst(pCx, pCy, 10, '#38bdf8', 150, 3, 0);
    }

    // Wind zones (Chapter 2, surface only)
    const wind = this.inBonusRoom
      ? { fx: 0, fy: 0, intensity: 0 }
      : computeWindForceAt(
          this.stage.windZones,
          this.px,
          this.py,
          PLAYER_W,
          PLAYER_H,
          this.timeSec
        );
    SoundEngine.updateWindIntensity(wind.intensity);

    // Check quicksand overlap before horizontal movement (Chapter 3, surface only)
    let activeQuicksand: Platform | null = null;
    if (!this.inBonusRoom) {
      for (const plat of activePlatforms) {
        if (plat.kind !== 'quicksand') continue;
        if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, plat.x, plat.y, plat.w, plat.h)) {
          activeQuicksand = plat;
          break;
        }
      }
    }
    this.inQuicksand = activeQuicksand !== null;

    // Horizontal input
    const moveLeft =
      this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA') || this.touchLeft;
    const moveRight =
      this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD') || this.touchRight;
    const dir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    if (dir !== 0) {
      this.facing = dir > 0 ? 1 : -1;
      const accel = this.inQuicksand
        ? 1100
        : this.grounded
        ? this.onIce
          ? PHYSICS.iceAccel
          : PHYSICS.groundAccel
        : PHYSICS.airAccel;
      this.vx += dir * accel * dt;
      const maxSpd = this.inQuicksand
        ? PHYSICS.moveSpeed * 0.52
        : this.onIce
        ? PHYSICS.moveSpeed * 1.18
        : PHYSICS.moveSpeed;
      if (Math.abs(this.vx) > maxSpd) {
        this.vx = Math.sign(this.vx) * maxSpd;
      }
    } else {
      const decel = this.inQuicksand
        ? 1800
        : this.grounded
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

    // Apply external wind force
    if (wind.fx !== 0) {
      this.vx += wind.fx * dt;
      const maxWindVx = PHYSICS.moveSpeed * 1.38;
      if (Math.abs(this.vx) > maxWindVx) {
        this.vx = Math.sign(this.vx) * maxWindVx;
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

    if (this.grounded || this.inQuicksand) {
      this.coyoteTimer = PHYSICS.coyoteMs / 1000;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = (this.inQuicksand ? -465 : PHYSICS.jumpVel) * this.gravityDir;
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
        this.inQuicksand ? '#fcd34d' : '#e2e8f0',
        110,
        3,
        150 * this.gravityDir
      );
    }

    if (this.prevJumpHeld && !this.jumpHeld && this.vy * this.gravityDir < -120) {
      this.vy *= 0.48;
    }
    this.prevJumpHeld = this.jumpHeld;

    // Gravity + Wind updraft / Quicksand sinking
    if (activeQuicksand) {
      if (this.vy > 0) {
        this.vy = Math.min(this.vy, 62);
      }
      this.vy += 260 * dt;
    } else {
      this.vy += (PHYSICS.gravity * this.gravityDir + wind.fy) * dt;
      this.vy = Math.max(-980, Math.min(980, this.vy));
    }

    // Horizontal move + collision
    this.px += this.vx * dt;
    if (this.px < 0) {
      this.px = 0;
      this.vx = 0;
    }
    if (this.px + PLAYER_W > activeWorldW) {
      this.px = activeWorldW - PLAYER_W;
      this.vx = 0;
    }

    for (const plat of activePlatforms) {
      if (plat.kind === 'fake_floor' || plat.kind === 'quicksand' || plat.fallen) continue;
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

    // Solid horizontal collision with Warp Pipes (plus bonus room exit pipe portal)
    for (const pipe of activePipes) {
      if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, pipe.x, pipe.y, pipe.w, pipe.h)) {
        if (pipe.kind === 'exit' && this.inBonusRoom) {
          this.beginExitBonusRoom();
          return;
        }
        if (
          shouldSkipHorizontalPushout({
            py: this.py,
            playerH: PLAYER_H,
            vy: this.vy,
            prevPy: this.prevPlayerY,
            gravityDir: this.gravityDir,
            platY: pipe.y,
            platH: pipe.h,
            platVy: 0,
            prevPlatY: pipe.y,
            dt,
          })
        ) {
          continue;
        }
        if (this.vx > 0) {
          this.px = pipe.x - PLAYER_W;
          this.vx = 0;
        } else if (this.vx < 0) {
          this.px = pipe.x + pipe.w;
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

    for (const plat of activePlatforms) {
      if (plat.fallen || plat.kind === 'quicksand') continue;
      if (plat.kind === 'fake_floor') {
        if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, plat.x, plat.y, plat.w, plat.h)) {
          if (!plat.triggered) {
            plat.triggered = true;
            plat.fallen = true;
            SoundEngine.playTrapdoor();
            this.particles.burst(plat.x + plat.w * 0.5, plat.y + 10, 10, '#f59e0b', 180, 4, 500);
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
          this.particles.burst(this.px + PLAYER_W * 0.5, plat.y, 8, '#34d399', 180, 3.5, 320);
        } else {
          if (!wasGrounded && this.gravityDir === 1 && this.vy > 180) {
            this.scaleX = 1.24;
            this.scaleY = 0.76;
            SoundEngine.playLand();
            this.particles.burst(this.px + PLAYER_W * 0.5, plat.y, 4, '#cbd5e1', 90, 2.5, 180);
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
          if (plat.kind === 'crumble' && !plat.triggered) {
            plat.triggered = true;
            plat.triggerTimer = plat.fallDelay ?? 0.34;
          }
        } else {
          if (plat.kind === 'mystery' && !plat.used && this.vy < -40) {
            plat.used = true;
            plat.bumpOffset = -10;
            SoundEngine.playBlockBump();
            if (plat.mysteryReward === 'mushroom') {
              this.powerUps.push({
                id: `${plat.id}_mush`,
                kind: 'mushroom',
                x: plat.x + (plat.w - 24) * 0.5,
                y: plat.y - 6,
                w: 24,
                h: 24,
                vx: 84,
                vy: 0,
                active: true,
                emergeTargetY: plat.y - 25,
              });
              this.particles.burst(plat.x + plat.w * 0.5, plat.y - 8, 10, '#34d399', 150, 3.5, 220);
            } else {
              SoundEngine.playCoin();
              this.coinsCollected += 1;
              this.score += 100;
              this.addPopup(plat.x + plat.w * 0.5, plat.y - 16, '+100', '#fde047');
              activeCoins.push({
                id: `${plat.id}_pop`,
                x: plat.x + plat.w * 0.5,
                y: plat.y - 12,
                origY: plat.y - 12,
                collected: false,
                phase: 0,
                vy: -260,
                popTimer: 0.42,
              });
              this.particles.burst(plat.x + plat.w * 0.5, plat.y - 8, 8, '#fbbf24', 150, 3.5, 240);
            }
          } else if (plat.kind === 'mystery' && plat.used && this.vy < -40) {
            plat.bumpOffset = -4;
            SoundEngine.playBlockBump();
          } else if (plat.kind === 'brick' && this.vy < -40) {
            if (this.isSuper) {
              plat.fallen = true;
              plat.y = VIRTUAL_HEIGHT + 200;
              this.score += 50;
              SoundEngine.playBrickBreak();
              this.addPopup(plat.x + plat.w * 0.5, plat.origY - 8, '+50', '#fb923c');
              this.particles.burst(plat.x + plat.w * 0.5, plat.origY + plat.h * 0.5, 12, '#ea580c', 220, 4.5, 540);
            } else {
              plat.bumpOffset = -8;
              SoundEngine.playBlockBump();
            }
          }
          this.vy = Math.max(0, plat.vy);
        }
      }
    }

    // Vertical collision with Warp Pipes + entry/exit checks
    const prevOnEntry = this.onEntryPipe !== null;
    let standingOnEntry: WarpPipe | null = null;
    for (const pipe of activePipes) {
      const res = resolveVerticalPlatformCollision({
        px: this.px,
        py: this.py,
        playerW: PLAYER_W,
        playerH: PLAYER_H,
        vy: this.vy,
        prevPy: this.prevPlayerY,
        gravityDir: this.gravityDir,
        platX: pipe.x,
        platY: pipe.y,
        platW: pipe.w,
        platH: pipe.h,
        platVy: 0,
        prevPlatY: pipe.y,
      });
      if (res === 'top') {
        this.py = pipe.y - PLAYER_H;
        if (!wasGrounded && this.gravityDir === 1 && this.vy > 180) {
          this.scaleX = 1.2;
          this.scaleY = 0.8;
          SoundEngine.playLand();
        }
        this.vy = 0;
        if (this.gravityDir === 1) {
          this.grounded = true;
          if (pipe.kind === 'entry' && !this.inBonusRoom) {
            standingOnEntry = pipe;
          } else if (pipe.kind === 'exit' && this.inBonusRoom) {
            this.beginExitBonusRoom();
            return;
          }
        }
      } else if (res === 'bottom') {
        this.py = pipe.y + pipe.h;
        this.vy = Math.max(0, this.vy);
      }
    }
    this.onEntryPipe = standingOnEntry;
    if (this.onEntryPipe && (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS'))) {
      this.beginEnterBonusPipe(this.onEntryPipe);
      return;
    }
    if (prevOnEntry !== (this.onEntryPipe !== null)) {
      this.emitHud(true);
    }

    // Collect coins
    for (const coin of activeCoins) {
      if (coin.collected || (coin.popTimer !== undefined && coin.popTimer > 0)) continue;
      if (Math.hypot(this.px + PLAYER_W * 0.5 - coin.x, this.py + PLAYER_H * 0.5 - coin.y) < 22) {
        coin.collected = true;
        this.coinsCollected += 1;
        this.score += 100;
        SoundEngine.playCoin();
        this.addPopup(coin.x, coin.y - 10, '+100', '#fde047');
        this.particles.burst(coin.x, coin.y, 7, '#fbbf24', 130, 3, 180);
      }
    }

    // Collect Power-Up Mushrooms
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const item = this.powerUps[i];
      if (!item.active) continue;
      if (this.overlaps(this.px, this.py, PLAYER_W, PLAYER_H, item.x, item.y, item.w, item.h)) {
        item.active = false;
        this.powerUps.splice(i, 1);
        this.isSuper = true;
        this.score += 1000;
        this.scaleX = 1.28;
        this.scaleY = 1.28;
        SoundEngine.playPowerUp();
        this.addPopup(item.x + 12, item.y - 12, 'SUPER!', '#34d399');
        this.particles.burst(item.x + 12, item.y + 12, 16, '#fbbf24', 200, 4, 200);
        this.particles.burst(item.x + 12, item.y + 12, 10, '#ef4444', 180, 3.5, 180);
        this.emitHud(true);
      }
    }

    // Midway checkpoint flag check
    if (!this.inBonusRoom && !this.checkpointReached && this.stage.checkpoint) {
      const cp = this.stage.checkpoint;
      if (
        this.overlaps(
          this.px,
          this.py,
          PLAYER_W,
          PLAYER_H,
          cp.x - 16,
          cp.y - 68,
          36,
          68
        )
      ) {
        this.checkpointReached = true;
        this.score += 500;
        SoundEngine.playCheckpoint();
        this.addPopup(cp.x, cp.y - 54, '+500', '#34d399');
        this.particles.burst(cp.x, cp.y - 36, 14, '#34d399', 200, 3.8, 220);
        this.particles.burst(cp.x, cp.y - 44, 10, '#fbbf24', 180, 3.2, 200);
        this.emitHud(true);
      }
    }

    // Patrol critters & Koopa-style Shells
    for (const c of activeCritters) {
      if (c.squashed) continue;
      const res = resolveCritterInteraction({
        px: this.px,
        py: this.py,
        playerW: PLAYER_W,
        playerH: PLAYER_H,
        prevPy: this.prevPlayerY,
        vy: this.vy,
        gravityDir: this.gravityDir,
        cx: c.x,
        cy: c.y,
        cw: c.w,
        ch: c.h,
      });
      const action = resolveShellHitAction(c.critterKind, c.shellState, res);
      if (action === 'tuck') {
        if (c.critterKind === 'shell') {
          c.shellState = 'tucked';
          c.vx = 0;
          this.vy = -445 * this.gravityDir;
          this.grounded = false;
          this.score += 100;
          SoundEngine.playStomp();
          this.addPopup(c.x + c.w * 0.5, c.y - 8, '+100', '#34d399');
          this.particles.burst(c.x + c.w * 0.5, c.y + 6, 8, '#34d399', 150, 3.2, 280);
        } else {
          c.squashed = true;
          c.squashTimer = 0.45;
          this.vy = -445 * this.gravityDir;
          this.grounded = false;
          this.scaleX = 1.2;
          this.scaleY = 0.8;
          this.coinsCollected += 1;
          this.score += 100;
          SoundEngine.playStomp();
          this.addPopup(c.x + c.w * 0.5, c.y - 8, '+100', '#fde047');
          this.particles.burst(c.x + c.w * 0.5, c.y + 6, 10, '#fbbf24', 170, 3.5, 340);
        }
      } else if (action === 'kick') {
        const kickDir = this.px + PLAYER_W * 0.5 <= c.x + c.w * 0.5 ? 1 : -1;
        c.shellState = 'sliding';
        c.vx = kickDir * 245;
        c.x += kickDir * 12;
        this.shellKickSafeTimer = 0.22;
        if (res === 'stomp') {
          this.vy = -340 * this.gravityDir;
          this.grounded = false;
        }
        this.score += 100;
        SoundEngine.playShellKick();
        this.addPopup(c.x + c.w * 0.5, c.y - 8, '+100', '#38bdf8');
        this.particles.burst(c.x + c.w * 0.5, c.y + c.h * 0.5, 8, '#34d399', 150, 3, 240);
      } else if (action === 'hurt') {
        if (this.shellKickSafeTimer > 0 && c.critterKind === 'shell') {
          continue;
        }
        this.handleNonPitHit();
        return;
      }
    }

    // Quicksand suffocation check if sunk deep inside sand bed
    if (activeQuicksand && this.py + PLAYER_H >= activeQuicksand.y + activeQuicksand.h - 10) {
      this.triggerDeath();
      return;
    }

    if (this.grounded && Math.abs(this.vx) > 25) {
      this.walkDist += Math.abs(this.vx) * dt;
      SoundEngine.playFootstep();
    }

    const damp = 1 - Math.exp(-16 * dt);
    this.scaleX += (1 - this.scaleX) * damp;
    this.scaleY += (1 - this.scaleY) * damp;
    this.updateScarf(dt);

    if (this.py > VIRTUAL_HEIGHT + 55 || this.py < -110) {
      this.triggerDeath();
      return;
    }

    // Hazard collision check (surface only)
    if (!this.inBonusRoom) {
      for (const h of this.stage.hazards) {
        if (!h.active || h.extendProgress < 0.35) continue;
        let hx = h.x + 4;
        let hy = h.y + 4;
        let hw = h.w - 8;
        let hh = h.h - 8;
        if (h.kind === 'geyser') {
          const activeH = h.h * h.extendProgress;
          hy = h.y + h.h - activeH + 6;
          hh = Math.max(4, activeH - 10);
        }
        if (this.overlaps(this.px + 4, this.py + 4, PLAYER_W - 8, PLAYER_H - 8, hx, hy, hw, hh)) {
          this.handleNonPitHit();
          return;
        }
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
      this.particles.burst(g.x + g.w * 0.5, g.y + g.h * 0.5, 20, '#34d399', 260, 4.5, 280);
      this.particles.burst(g.x + g.w * 0.5, g.y + g.h * 0.3, 14, '#fbbf24', 220, 4, 240);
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
    const maxCam = Math.max(0, this.getActiveWorldWidth() - visibleWorldW);
    const targetCam = Math.max(
      0,
      Math.min(maxCam, this.px + PLAYER_W * 0.5 - visibleWorldW * 0.36)
    );
    const smooth = 1 - Math.exp(-9 * dt);
    this.cameraX += (targetCam - this.cameraX) * smooth;
  }

  private handleNonPitHit(): void {
    if (this.dead || this.damageInvulnTimer > 0) return;
    if (this.isSuper) {
      this.isSuper = false;
      this.damageInvulnTimer = 1.6;
      this.vy = -335 * this.gravityDir;
      this.vx = -this.facing * 115;
      this.grounded = false;
      this.trauma = 0.42;
      SoundEngine.playPowerDown();
      this.addPopup(this.px + PLAYER_W * 0.5, this.py - 12, 'SHIELD HIT!', '#fb7185');
      this.particles.burst(
        this.px + PLAYER_W * 0.5,
        this.py + PLAYER_H * 0.5,
        12,
        '#fb7185',
        180,
        3.5,
        280
      );
      this.emitHud(true);
      return;
    }
    this.triggerDeath();
  }

  private triggerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.inQuicksand = false;
    this.panicked = false;
    this.deathTimer = 0.4;
    this.hitstopTimer = 0.045;
    this.trauma = 0.85;
    this.vx = -this.facing * 120;
    this.vy = -420;
    this.stageDeaths += 1;
    this.totalDeaths += 1;
    SoundEngine.updateWindIntensity(0);
    SoundEngine.updateSawbladeProximity(0);
    SoundEngine.duckMusic(0.42);
    SoundEngine.playDeath();
    this.particles.burst(
      this.px + PLAYER_W * 0.5,
      this.py + PLAYER_H * 0.5,
      16,
      '#ef4444',
      260,
      4.5,
      460
    );
    this.particles.burst(
      this.px + PLAYER_W * 0.5,
      this.py + PLAYER_H * 0.5,
      8,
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
      inQuicksand: this.inQuicksand,
      gravityDir: this.gravityDir,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      walkDist: this.walkDist,
      blinkTimer: this.blinkTimer,
      panicked: this.panicked,
      dead: this.dead,
      deathAngle: this.deathAngle,
      scarfNodes: this.scarfNodes,
      isSuper: this.isSuper,
      invulnBlinking: this.damageInvulnTimer > 0,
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
      this.lightning,
      this.qualityScale,
      {
        inBonusRoom: this.inBonusRoom,
        checkpointReached: this.checkpointReached,
        onEntryPipe: this.onEntryPipe !== null,
        powerUps: this.powerUps,
        popups: this.popups,
      }
    );

    this.ctx.restore();
  }

  private emitHud(force: boolean): void {
    this.lastHudEmit = this.timeSec;
    const totalCoins = this.getTotalStageCoins();
    const skipHighlighted = this.stageDeaths >= 3;
    const onEntryPipe = this.onEntryPipe !== null && !this.inBonusRoom;
    const hudKey = `${this.gameState}|${this.stage.stageNumber}|${this.stageDeaths}|${this.totalDeaths}|${this.totalStars}|${this.coinsCollected}|${totalCoins}|${this.score}|${this.isSuper ? 1 : 0}|${this.trapRadarActive ? 1 : 0}|${skipHighlighted ? 1 : 0}|${this.inBonusRoom ? 1 : 0}|${onEntryPipe ? 1 : 0}|${this.checkpointReached ? 1 : 0}`;
    if (!force && hudKey === this.lastHudKey) {
      return;
    }
    this.lastHudKey = hudKey;

    const nextChapter =
      this.stage.chapterNumber < CHAPTERS.length
        ? getChapterConfig(this.stage.chapterNumber + 1)
        : null;

    this.callbacks.onHudUpdate({
      gameState: this.gameState,
      stageNumber: this.stage.stageNumber,
      chapterNumber: this.stage.chapterNumber,
      stageInChapter: this.stage.stageInChapter,
      stageCountInChapter: this.stage.biome.stageCount,
      stageTitle: this.stage.title,
      biomeName: this.stage.biome.name,
      biomeId: this.stage.biome.id,
      stageDeaths: this.stageDeaths,
      totalDeaths: this.totalDeaths,
      totalStars: this.totalStars,
      coinsCollected: this.coinsCollected,
      totalCoins,
      score: this.score,
      isSuper: this.isSuper,
      elapsedMs: Math.round(this.stageElapsedMs),
      trapRadarActive: this.trapRadarActive,
      skipHighlighted,
      inBonusRoom: this.inBonusRoom,
      bonusRoomTitle: this.inBonusRoom && this.stage.bonusRoom ? this.stage.bonusRoom.title : null,
      onEntryPipe,
      checkpointReached: this.checkpointReached,
      nextChapterRequiredStars: nextChapter ? nextChapter.requiredStars : null,
      lastClearStats: null,
    });
  }
}
