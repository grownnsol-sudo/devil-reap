import { GROUND_Y, PLAYER_H, PLAYER_W, VIEW_WIDTH, VIRTUAL_HEIGHT } from './levelGenerator';
import { createRng } from './prng';
import { BiomeId, GoalDoor, GravityZone, Hazard, Platform, StageData } from './types';

export interface PlayerRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  gravityDir: 1 | -1;
  scaleX: number;
  scaleY: number;
  walkDist: number;
  blinkTimer: number;
  panicked: boolean;
  dead: boolean;
  deathAngle: number;
  scarfNodes: Array<{ x: number; y: number }>;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

export class ParticlePool {
  public readonly items: Particle[];
  private cursor = 0;

  constructor(capacity = 180) {
    this.items = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
      gravity: 0,
    }));
  }

  public spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravity = 380
  ): void {
    const p = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.gravity = gravity;
  }

  public burst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed = 220,
    size = 4,
    gravity = 500
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const mag = speed * (0.4 + Math.random() * 0.7);
      this.spawn(
        x,
        y,
        Math.cos(angle) * mag,
        Math.sin(angle) * mag - 60,
        size * (0.7 + Math.random() * 0.6),
        0.35 + Math.random() * 0.35,
        color,
        gravity
      );
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

interface BuildingWindowGrid {
  cols: number;
  rows: number;
  litMask: boolean[];
}

interface BuildingDef {
  x: number;
  w: number;
  h: number;
  layer: 'far' | 'mid';
  style: 'skyscraper' | 'stepped' | 'slanted' | 'warehouse' | 'dome';
  hasSpire: boolean;
  hasBeacon: boolean;
  hasWaterTank: boolean;
  hasSmokestack: boolean;
  beaconPhase: number;
  shadeDelta: number;
  windows: BuildingWindowGrid;
}

interface CloudDef {
  x: number;
  y: number;
  scale: number;
  speed: number;
  puffs: Array<{ ox: number; oy: number; rx: number; ry: number }>;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: 0 | 1;
}

interface RainSplash {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

const SKYLINE_TILE_W = 1600;

export interface LightningState {
  flash: number;
  xFrac: number;
  seed: number;
  age: number;
}

export interface ViewportLayout {
  scale: number;
  renderW: number;
  renderH: number;
  visibleWorldW: number;
  offsetX: number;
  offsetY: number;
}

export function computeViewportLayout(canvasW: number, canvasH: number): ViewportLayout {
  const safeW = Math.max(1, canvasW);
  const safeH = Math.max(1, canvasH);
  const aspect = safeW / safeH;

  if (aspect < 1.25) {
    // Portrait / narrow mobile & tablet: keep character large while framing sky + ground cleanly above touch controls
    const targetWorldW = Math.min(VIEW_WIDTH, Math.max(520, safeW * 0.88));
    const scale = Math.min(safeW / targetWorldW, safeH / VIRTUAL_HEIGHT);
    const renderW = safeW / scale;
    const renderH = safeH / scale;
    const offsetY = Math.max(0, (renderH - VIRTUAL_HEIGHT) * 0.44);
    return {
      scale,
      renderW,
      renderH,
      visibleWorldW: Math.min(VIEW_WIDTH, renderW),
      offsetX: 0,
      offsetY,
    };
  }

  const scale = Math.min(safeW / VIEW_WIDTH, safeH / VIRTUAL_HEIGHT);
  const renderW = safeW / scale;
  const renderH = safeH / scale;
  return {
    scale,
    renderW,
    renderH,
    visibleWorldW: VIEW_WIDTH,
    offsetX: Math.max(0, (renderW - VIEW_WIDTH) * 0.5),
    offsetY: Math.max(0, (renderH - VIRTUAL_HEIGHT) * 0.5),
  };
}

export class GameRenderer {
  private motes: AmbientMote[] = [];
  private farBuildings: BuildingDef[] = [];
  private midBuildings: BuildingDef[] = [];
  private farTileCanvas: HTMLCanvasElement | null = null;
  private midTileCanvas: HTMLCanvasElement | null = null;
  private groundPattern: CanvasPattern | null = null;
  private clouds: CloudDef[] = [];
  private rainDrops: RainDrop[] = [];
  private rainSplashes: RainSplash[] = Array.from({ length: 28 }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.25,
  }));
  private splashCursor = 0;
  private lastBiome: BiomeId | null = null;

  private initAtmosphere(
    biomeId: BiomeId,
    baseColorFar: string,
    baseColorNear: string,
    litColor: string,
    accentColor: string
  ): void {
    this.lastBiome = biomeId;
    this.farTileCanvas = null;
    this.midTileCanvas = null;
    this.groundPattern = this.bakeGroundPattern(accentColor);
    const seedMap: Record<BiomeId, number> = {
      construction: 101,
      factory: 202,
      cryo: 303,
      foundry: 404,
      orbital: 505,
    };
    const rng = createRng(seedMap[biomeId]);

    this.motes = Array.from({ length: 42 }, () => ({
      x: rng.range(0, VIEW_WIDTH),
      y: rng.range(0, VIRTUAL_HEIGHT),
      vx:
        biomeId === 'cryo'
          ? rng.range(-18, 18)
          : biomeId === 'foundry'
          ? rng.range(-14, 14)
          : rng.range(-10, 10),
      vy:
        biomeId === 'cryo'
          ? rng.range(26, 62)
          : biomeId === 'foundry' || biomeId === 'factory'
          ? -rng.range(20, 52)
          : rng.range(-6, 6),
      r: biomeId === 'orbital' ? rng.range(0.9, 2.4) : rng.range(1.4, 3.6),
      alpha: rng.range(0.25, 0.85),
    }));

    // Generate Far & Mid realistic architectural skylines across repeating tile
    this.farBuildings = [];
    this.midBuildings = [];

    let fx = 0;
    while (fx < SKYLINE_TILE_W) {
      const w = rng.int(58, 118);
      const h = rng.int(165, 340);
      const cols = Math.max(2, Math.floor((w - 14) / 14));
      const rows = Math.max(4, Math.floor((h - 28) / 16));
      const litMask: boolean[] = [];
      for (let i = 0; i < cols * rows; i++) {
        litMask.push(rng.chance(0.32));
      }
      const styles: BuildingDef['style'][] =
        biomeId === 'factory'
          ? ['warehouse', 'stepped', 'skyscraper']
          : biomeId === 'cryo'
          ? ['dome', 'slanted', 'stepped']
          : ['skyscraper', 'stepped', 'slanted'];
      this.farBuildings.push({
        x: fx,
        w,
        h,
        layer: 'far',
        style: rng.pick(styles),
        hasSpire: rng.chance(0.38),
        hasBeacon: rng.chance(0.45),
        hasWaterTank: false,
        hasSmokestack: biomeId === 'factory' || biomeId === 'foundry' ? rng.chance(0.4) : false,
        beaconPhase: rng.range(0, Math.PI * 2),
        shadeDelta: rng.range(0, 1),
        windows: { cols, rows, litMask },
      });
      fx += w + rng.int(4, 18);
    }

    let mx = 0;
    while (mx < SKYLINE_TILE_W) {
      const w = rng.int(72, 140);
      const h = rng.int(115, 255);
      const cols = Math.max(3, Math.floor((w - 16) / 16));
      const rows = Math.max(3, Math.floor((h - 24) / 18));
      const litMask: boolean[] = [];
      for (let i = 0; i < cols * rows; i++) {
        litMask.push(rng.chance(0.42));
      }
      const styles: BuildingDef['style'][] =
        biomeId === 'factory' || biomeId === 'foundry'
          ? ['warehouse', 'stepped', 'skyscraper']
          : biomeId === 'cryo'
          ? ['dome', 'stepped', 'slanted']
          : ['skyscraper', 'stepped', 'slanted'];
      this.midBuildings.push({
        x: mx,
        w,
        h,
        layer: 'mid',
        style: rng.pick(styles),
        hasSpire: rng.chance(0.22),
        hasBeacon: rng.chance(0.35),
        hasWaterTank: biomeId === 'construction' && rng.chance(0.32),
        hasSmokestack: (biomeId === 'factory' || biomeId === 'foundry') && rng.chance(0.5),
        beaconPhase: rng.range(0, Math.PI * 2),
        shadeDelta: rng.range(0, 1),
        windows: { cols, rows, litMask },
      });
      mx += w + rng.int(10, 32);
    }

    // Generate drifting layered sky clouds
    this.clouds = Array.from({ length: 10 }, (_, idx) => ({
      x: (idx / 10) * SKYLINE_TILE_W + rng.range(-30, 30),
      y: rng.range(42, 165),
      scale: rng.range(0.75, 1.35),
      speed: rng.range(9, 22),
      puffs: [
        { ox: -34, oy: 6, rx: 28, ry: 15 },
        { ox: -10, oy: -4, rx: 34, ry: 20 },
        { ox: 20, oy: 0, rx: 30, ry: 17 },
        { ox: 44, oy: 7, rx: 22, ry: 13 },
      ],
    }));

    // Initialize pooled raindrops
    this.rainDrops = Array.from({ length: 135 }, (_, i) => ({
      x: rng.range(0, VIEW_WIDTH + 180),
      y: rng.range(0, VIRTUAL_HEIGHT),
      len: i % 3 === 0 ? rng.range(16, 24) : rng.range(10, 15),
      speed: i % 3 === 0 ? rng.range(620, 760) : rng.range(460, 580),
      depth: i % 3 === 0 ? 1 : 0,
    }));

    // Bake static architectural skylines onto offscreen tile canvases
    this.farTileCanvas = this.bakeSkylineTile(this.farBuildings, baseColorFar, litColor, 0.55, 8);
    this.midTileCanvas = this.bakeSkylineTile(this.midBuildings, baseColorNear, litColor, 0.92, 12);
  }

  private bakeGroundPattern(accentColor: string): CanvasPattern | null {
    if (typeof document === 'undefined') return null;
    const tile = document.createElement('canvas');
    tile.width = 96;
    tile.height = 96;
    const pctx = tile.getContext('2d');
    if (!pctx) return null;

    // Steel structural panel grid + subtle diagonal cross-bracing
    pctx.strokeStyle = 'rgba(2, 6, 23, 0.22)';
    pctx.lineWidth = 1.25;
    pctx.strokeRect(0.5, 0.5, 95, 95);
    pctx.beginPath();
    pctx.moveTo(0, 48);
    pctx.lineTo(96, 48);
    pctx.moveTo(48, 0);
    pctx.lineTo(48, 96);
    pctx.stroke();

    // Subtle girder cross-truss
    pctx.strokeStyle = 'rgba(2, 6, 23, 0.14)';
    pctx.lineWidth = 2;
    pctx.beginPath();
    pctx.moveTo(6, 6);
    pctx.lineTo(42, 42);
    pctx.moveTo(54, 42);
    pctx.lineTo(90, 6);
    pctx.moveTo(6, 90);
    pctx.lineTo(42, 54);
    pctx.moveTo(54, 54);
    pctx.lineTo(90, 90);
    pctx.stroke();

    // Corner rivets & top panel specular
    pctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    pctx.fillRect(1, 1, 94, 1.5);
    pctx.fillRect(1, 49, 94, 1);
    const rivets = [8, 40, 56, 88];
    for (const rx of rivets) {
      pctx.fillRect(rx, 8, 2, 2);
      pctx.fillRect(rx, 56, 2, 2);
    }

    // Subtle biome-tinted status slot
    pctx.fillStyle = accentColor;
    pctx.globalAlpha = 0.18;
    pctx.fillRect(18, 21, 12, 4);
    pctx.fillRect(66, 69, 12, 4);
    pctx.globalAlpha = 1;

    return pctx.createPattern(tile, 'repeat');
  }

  private bakeSkylineTile(
    buildings: BuildingDef[],
    baseColor: string,
    litColor: string,
    windowAlpha: number,
    sideDepth: number
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = SKYLINE_TILE_W;
    canvas.height = VIRTUAL_HEIGHT;
    const tctx = canvas.getContext('2d');
    if (!tctx) return null;

    const tileBaseY = 475;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const bx = b.x;
      const topY = tileBaseY - b.h;
      const fullH = VIRTUAL_HEIGHT - topY;

      tctx.fillStyle = baseColor;
      if (b.style === 'stepped') {
        const tierW = b.w * 0.64;
        const tierX = bx + (b.w - tierW) * 0.5;
        const tierH = 26;
        tctx.fillRect(bx, topY + tierH, b.w, fullH - tierH);
        tctx.fillRect(tierX, topY, tierW, tierH + 4);
      } else if (b.style === 'slanted') {
        tctx.beginPath();
        tctx.moveTo(bx, topY + 22);
        tctx.lineTo(bx + b.w, topY);
        tctx.lineTo(bx + b.w, VIRTUAL_HEIGHT);
        tctx.lineTo(bx, VIRTUAL_HEIGHT);
        tctx.closePath();
        tctx.fill();
      } else if (b.style === 'dome') {
        tctx.fillRect(bx, topY + 24, b.w, fullH - 24);
        tctx.beginPath();
        tctx.ellipse(bx + b.w * 0.5, topY + 26, b.w * 0.44, 24, 0, Math.PI, 0);
        tctx.fill();
      } else if (b.style === 'warehouse') {
        tctx.fillRect(bx, topY + 18, b.w, fullH - 18);
        const teeth = 3;
        const tw = b.w / teeth;
        tctx.beginPath();
        for (let t = 0; t < teeth; t++) {
          const tx = bx + t * tw;
          tctx.moveTo(tx, topY + 18);
          tctx.lineTo(tx + tw * 0.72, topY);
          tctx.lineTo(tx + tw, topY + 18);
        }
        tctx.fill();
      } else {
        tctx.fillRect(bx, topY, b.w, fullH);
      }

      tctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
      tctx.fillRect(bx + b.w - sideDepth, topY + (b.style === 'skyscraper' ? 0 : 22), sideDepth, fullH);

      tctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      if (b.style === 'skyscraper') {
        tctx.fillRect(bx, topY, b.w - sideDepth, 2);
      }

      if (b.hasSpire) {
        const sx = bx + b.w * 0.5 - 1.5;
        tctx.fillStyle = baseColor;
        tctx.fillRect(sx, topY - 28, 3, 28);
      }

      if (b.hasWaterTank) {
        const tx = bx + 14;
        tctx.fillStyle = baseColor;
        tctx.fillRect(tx + 3, topY - 8, 2, 8);
        tctx.fillRect(tx + 15, topY - 8, 2, 8);
        tctx.fillRect(tx, topY - 22, 20, 14);
      }

      if (b.hasSmokestack) {
        const px = bx + 16;
        tctx.fillStyle = baseColor;
        tctx.fillRect(px, topY - 34, 10, 36);
      }

      const winStartY = topY + (b.style === 'skyscraper' ? 12 : 30);
      const usableW = b.w - sideDepth - 14;
      if (usableW > 12) {
        const colStep = usableW / b.windows.cols;
        const rowStep = 15;
        const winW = Math.max(4, colStep * 0.56);
        const winH = 7;

        tctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
        for (let r = 0; r < b.windows.rows; r++) {
          const wy = winStartY + r * rowStep;
          if (wy + winH > VIRTUAL_HEIGHT) break;
          for (let c = 0; c < b.windows.cols; c++) {
            if (!b.windows.litMask[r * b.windows.cols + c]) {
              const wx = bx + 7 + c * colStep;
              tctx.fillRect(wx, wy, winW, winH);
            }
          }
        }

        tctx.save();
        tctx.globalAlpha = windowAlpha;
        tctx.fillStyle = litColor;
        for (let r = 0; r < b.windows.rows; r++) {
          const wy = winStartY + r * rowStep;
          if (wy + winH > VIRTUAL_HEIGHT) break;
          for (let c = 0; c < b.windows.cols; c++) {
            if (b.windows.litMask[r * b.windows.cols + c]) {
              const wx = bx + 7 + c * colStep;
              tctx.fillRect(wx, wy, winW, winH);
            }
          }
        }
        tctx.restore();
      }
    }
    return canvas;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    stage: StageData,
    player: PlayerRenderState,
    particles: ParticlePool,
    cameraX: number,
    shakeX: number,
    shakeY: number,
    timeSec: number,
    trapRadarActive: boolean,
    dt: number,
    lightning: LightningState = { flash: 0, xFrac: 0.5, seed: 1, age: 0 }
  ): void {
    if (this.lastBiome !== stage.biome.id) {
      this.initAtmosphere(
        stage.biome.id,
        stage.biome.parallaxFar,
        stage.biome.parallaxNear,
        stage.biome.buildingLitColor,
        stage.biome.accentColor
      );
    }

    const { scale, renderW, renderH, visibleWorldW, offsetX, offsetY } = computeViewportLayout(canvasW, canvasH);
    const groundSkirtBottom = renderH - offsetY + 40;
    const camLeft = cameraX - 80;
    const camRight = cameraX + visibleWorldW + 80;

    ctx.save();
    ctx.scale(scale, scale);

    // Fill outer overscan with modern biome sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, renderH);
    skyGrad.addColorStop(0, stage.biome.skyTop);
    skyGrad.addColorStop(0.52, stage.biome.skyMid);
    skyGrad.addColorStop(1, stage.biome.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, renderW, renderH);

    // Draw clouds, cloud lightning, modern real buildings backside, and parallax features
    this.drawBiomeBackdrop(ctx, renderW, renderH, offsetY, stage, cameraX, timeSec, dt, lightning);

    // World space transform
    ctx.save();
    ctx.translate(offsetX - cameraX + shakeX, offsetY + shakeY);

    // Gravity zones (underneath platforms)
    for (const gz of stage.gravityZones) {
      if (gz.x + gz.w < camLeft || gz.x > camRight) continue;
      this.drawGravityZone(ctx, gz, timeSec);
    }

    // Platforms (2.5D extruded with steel substructure & zero-GC fill)
    for (const plat of stage.platforms) {
      if (plat.fallen && plat.y > VIRTUAL_HEIGHT + 160) continue;
      if (plat.x + plat.w + 20 < camLeft || plat.x - 20 > camRight) continue;
      this.drawPlatform25D(ctx, plat, stage, timeSec, trapRadarActive, groundSkirtBottom);
    }

    // Hazards
    for (const haz of stage.hazards) {
      if (haz.x + haz.w + 30 < camLeft || haz.x - 30 > camRight) continue;
      this.drawHazard(ctx, haz, stage, timeSec, trapRadarActive);
    }

    // Fake doors & Real exit door
    for (const fake of stage.fakeGoals) {
      if (fake.x + fake.w + 40 < camLeft || fake.x - 40 > camRight) continue;
      this.drawGoalDoor(ctx, fake, stage, timeSec, trapRadarActive);
    }
    this.drawGoalDoor(ctx, stage.goal, stage, timeSec, trapRadarActive);

    // Player character
    this.drawPlayer(ctx, player, stage.biome.accentColor, timeSec);

    // Pooled particles
    this.drawParticles(ctx, particles);

    // Trap radar overlay hint banner inside world
    if (trapRadarActive) {
      for (const plat of stage.platforms) {
        if (plat.x + plat.w < camLeft || plat.x > camRight) continue;
        if (plat.kind === 'trapdoor' || plat.kind === 'fake_floor' || plat.kind === 'crumble') {
          this.drawRadarBox(ctx, plat.x, plat.y, plat.w, plat.h, timeSec, plat.kind === 'fake_floor' ? 'FAKE' : 'TRAP');
        }
      }
      for (const haz of stage.hazards) {
        if (haz.x + haz.w < camLeft || haz.x > camRight) continue;
        if (haz.kind === 'pop_spike' || haz.kind === 'ceiling_spike') {
          this.drawRadarBox(ctx, haz.x, haz.y, haz.w, haz.h, timeSec, 'AMBUSH');
        }
      }
      if (stage.goal.isRunaway) {
        this.drawRadarBox(ctx, stage.goal.x, stage.goal.y, stage.goal.w, stage.goal.h, timeSec, 'RUNAWAY');
      }
      for (const fake of stage.fakeGoals) {
        this.drawRadarBox(ctx, fake.x, fake.y, fake.w, fake.h, timeSec, 'DECOY');
      }
    }

    ctx.restore();

    // Foreground diagonal rain & splashes across the scene
    this.drawRainWeather(ctx, renderW, renderH, offsetY, stage, dt);

    // Subtle biome-bottom hazard glow for pits
    const pitGlow = ctx.createLinearGradient(0, renderH - 55, 0, renderH);
    pitGlow.addColorStop(0, 'rgba(0,0,0,0)');
    pitGlow.addColorStop(
      1,
      stage.biome.id === 'foundry'
        ? 'rgba(249, 115, 22, 0.35)'
        : 'rgba(15, 23, 42, 0.45)'
    );
    ctx.fillStyle = pitGlow;
    ctx.fillRect(0, renderH - 55, renderW, 55);

    ctx.restore();
  }

  private drawBiomeBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    offsetY: number,
    stage: StageData,
    cameraX: number,
    timeSec: number,
    dt: number,
    lightning: LightningState
  ): void {
    const biome = stage.biome;
    const baseSkylineY = offsetY + GROUND_Y + 55;
    const flashPower =
      lightning.flash > 0.01
        ? lightning.age < 0.07
          ? 1
          : lightning.age < 0.13
          ? 0.42
          : lightning.age < 0.21
          ? 0.9
          : lightning.flash
        : 0;

    // 1. Celestial bodies / horizon lighting behind clouds & buildings
    if (biome.id === 'construction') {
      const sunGrad = ctx.createRadialGradient(w * 0.72, h * 0.32, 12, w * 0.72, h * 0.32, 175);
      sunGrad.addColorStop(0, 'rgba(255, 237, 179, 0.94)');
      sunGrad.addColorStop(0.32, 'rgba(251, 146, 60, 0.42)');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.32, 175, 0, Math.PI * 2);
      ctx.fill();
    } else if (biome.id === 'cryo') {
      const aurGrad = ctx.createLinearGradient(0, 30, w, 240);
      aurGrad.addColorStop(0, 'rgba(56, 189, 248, 0.03)');
      aurGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.2)');
      aurGrad.addColorStop(1, 'rgba(129, 140, 248, 0.06)');
      ctx.fillStyle = aurGrad;
      ctx.beginPath();
      ctx.moveTo(0, 180);
      for (let x = 0; x <= w; x += 80) {
        ctx.lineTo(x, 105 + Math.sin(x * 0.008 + timeSec * 0.8) * 30);
      }
      ctx.lineTo(w, 260);
      ctx.lineTo(0, 260);
      ctx.closePath();
      ctx.fill();
    } else if (biome.id === 'foundry') {
      const lavaGlow = ctx.createLinearGradient(0, h - 240, 0, h);
      lavaGlow.addColorStop(0, 'rgba(239, 68, 68, 0)');
      lavaGlow.addColorStop(1, 'rgba(249, 115, 22, 0.38)');
      ctx.fillStyle = lavaGlow;
      ctx.fillRect(0, h - 240, w, 240);
    } else if (biome.id === 'orbital') {
      const planetGrad = ctx.createRadialGradient(w * 0.78, h * 0.76, 40, w * 0.78, h * 0.76, 250);
      planetGrad.addColorStop(0, '#312e81');
      planetGrad.addColorStop(0.7, '#1e1b4b');
      planetGrad.addColorStop(0.95, 'rgba(129, 140, 248, 0.38)');
      planetGrad.addColorStop(1, 'rgba(129, 140, 248, 0)');
      ctx.fillStyle = planetGrad;
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.76, 250, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Drifting volumetric sky clouds + storm lightning flash
    if (flashPower > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(0.18 * flashPower).toFixed(3)})`;
      ctx.fillRect(0, 0, w, baseSkylineY);
    }

    this.drawClouds(ctx, w, offsetY, stage, cameraX, timeSec, lightning, flashPower);

    // 3. Far skyline layer (tall modern skyscrapers / glacial ridges)
    if (biome.id === 'cryo') {
      const pRidge = -((cameraX * 0.08) % 420);
      ctx.fillStyle = 'rgba(14, 48, 82, 0.68)';
      for (let x = pRidge - 420; x < w + 420; x += 210) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 105, baseSkylineY - 255);
        ctx.lineTo(x + 220, h);
        ctx.closePath();
        ctx.fill();
      }
    }

    this.drawBuildingLayer(
      ctx,
      this.farBuildings,
      w,
      h,
      baseSkylineY,
      cameraX * 0.12,
      timeSec,
      biome.parallaxFar,
      biome.buildingLitColor,
      0.55
    );

    // Cloud-to-skyline forked lightning bolt (behind mid buildings)
    if (flashPower > 0.05) {
      this.drawLightningBolt(ctx, w, offsetY, baseSkylineY, lightning, flashPower);
    }

    // Atmospheric depth mist between far and mid real buildings
    const mistGrad = ctx.createLinearGradient(0, baseSkylineY - 260, 0, h);
    mistGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    mistGrad.addColorStop(0.6, 'rgba(15, 23, 42, 0.16)');
    mistGrad.addColorStop(1, 'rgba(15, 23, 42, 0.34)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, baseSkylineY - 260, w, h - (baseSkylineY - 260));

    // 4. Mid architectural layer (real buildings with 2.5D side walls, window grids, spires & stacks)
    this.drawBuildingLayer(
      ctx,
      this.midBuildings,
      w,
      h,
      baseSkylineY + 12,
      cameraX * 0.24,
      timeSec,
      biome.parallaxNear,
      biome.buildingLitColor,
      0.92
    );

    // 5. Biome-specific foreground structural props (cranes / factory gears / girders)
    const pNear = -((cameraX * 0.36) % 440);
    if (biome.id === 'construction') {
      ctx.fillStyle = '#181424';
      ctx.strokeStyle = '#181424';
      for (let x = pNear - 440; x < w + 440; x += 440) {
        // Lattice crane mast
        ctx.fillRect(x + 70, baseSkylineY - 310, 12, 360);
        ctx.fillRect(x + 24, baseSkylineY - 296, 215, 9);
        ctx.fillRect(x + 20, baseSkylineY - 296, 26, 16); // counterweight
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 76, baseSkylineY - 328);
        ctx.lineTo(x + 225, baseSkylineY - 292);
        ctx.moveTo(x + 76, baseSkylineY - 328);
        ctx.lineTo(x + 26, baseSkylineY - 292);
        ctx.moveTo(x + 195, baseSkylineY - 287);
        ctx.lineTo(x + 195, baseSkylineY - 235);
        ctx.stroke();
      }
    } else if (biome.id === 'factory') {
      ctx.fillStyle = 'rgba(22, 29, 38, 0.85)';
      for (let i = 0; i < 4; i++) {
        const gx = ((pNear + i * 290 + 160) % (w + 300)) - 100;
        const gy = 170 + (i % 2) * 110;
        const r = 68 + (i % 2) * 24;
        this.drawGear(ctx, gx, gy, r, 10, timeSec * (i % 2 === 0 ? 0.35 : -0.28));
      }
    } else if (biome.id === 'orbital') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      for (let x = pNear - 440; x < w + 440; x += 360) {
        ctx.fillRect(x, 0, 14, h);
      }
    }

    // 6. Ambient drifting motes (dust/steam/snow/ember/stars)
    ctx.fillStyle = biome.particleColor;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += w;
      if (m.x > w) m.x -= w;
      if (m.y < 0) m.y += h;
      if (m.y > h) m.y -= h;

      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawClouds(
    ctx: CanvasRenderingContext2D,
    w: number,
    offsetY: number,
    stage: StageData,
    cameraX: number,
    timeSec: number,
    lightning: LightningState,
    flashPower: number
  ): void {
    const biome = stage.biome;
    const boltX = w * lightning.xFrac;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const worldOffset = (c.x + timeSec * c.speed - cameraX * 0.06) % SKYLINE_TILE_W;
      const cx = worldOffset < -160 ? worldOffset + SKYLINE_TILE_W : worldOffset;
      if (cx > w + 180) continue;
      const cy = c.y + offsetY * 0.35;

      const distToBolt = Math.abs(cx - boltX);
      const cloudGlow = flashPower > 0.05 && distToBolt < 210 ? flashPower * (1 - distToBolt / 210) : 0;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(c.scale, c.scale);

      // Soft lit top rim
      ctx.fillStyle = biome.cloudHighlight;
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p++) {
        const pf = c.puffs[p];
        ctx.moveTo(pf.ox + pf.rx, pf.oy - 3);
        ctx.ellipse(pf.ox, pf.oy - 3, pf.rx, pf.ry, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      // Main volumetric cloud body
      ctx.fillStyle = biome.cloudColor;
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p++) {
        const pf = c.puffs[p];
        ctx.moveTo(pf.ox + pf.rx, pf.oy);
        ctx.ellipse(pf.ox, pf.oy, pf.rx, pf.ry, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      // Storm cloud under-belly shadow + lightning internal flash
      if (cloudGlow > 0.04) {
        ctx.fillStyle = `rgba(224, 242, 254, ${(0.55 * cloudGlow).toFixed(3)})`;
        ctx.beginPath();
        for (let p = 0; p < c.puffs.length; p++) {
          const pf = c.puffs[p];
          ctx.moveTo(pf.ox + pf.rx * 0.85, pf.oy + 2);
          ctx.ellipse(pf.ox, pf.oy + 2, pf.rx * 0.85, pf.ry * 0.72, 0, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawLightningBolt(
    ctx: CanvasRenderingContext2D,
    w: number,
    offsetY: number,
    baseSkylineY: number,
    lightning: LightningState,
    flashPower: number
  ): void {
    const rng = createRng(lightning.seed);
    const startX = w * lightning.xFrac;
    const startY = Math.max(48, 72 + offsetY * 0.35);
    const endY = Math.max(startY + 140, baseSkylineY - 28);
    const segs = 9;
    const stepY = (endY - startY) / segs;

    const pts: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let curX = startX;
    for (let i = 1; i <= segs; i++) {
      curX += rng.range(-26, 26);
      pts.push({ x: curX, y: startY + i * stepY });
    }

    // Fork branch 1 & 2
    const f1Start = pts[Math.min(3, pts.length - 1)];
    const f2Start = pts[Math.min(5, pts.length - 1)];

    ctx.save();
    // Cloud source corona glow
    const glow = ctx.createRadialGradient(startX, startY, 6, startX, startY, 110);
    glow.addColorStop(0, `rgba(224, 242, 254, ${(0.62 * flashPower).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(startX, startY, 110, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const traceMain = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      // Fork 1
      ctx.moveTo(f1Start.x, f1Start.y);
      ctx.lineTo(f1Start.x - 22, f1Start.y + stepY * 1.1);
      ctx.lineTo(f1Start.x - 36, f1Start.y + stepY * 2.3);
      // Fork 2
      ctx.moveTo(f2Start.x, f2Start.y);
      ctx.lineTo(f2Start.x + 24, f2Start.y + stepY * 1.2);
      ctx.lineTo(f2Start.x + 34, f2Start.y + stepY * 2.2);
    };

    // Outer electric aura
    ctx.strokeStyle = `rgba(125, 211, 252, ${(0.48 * flashPower).toFixed(3)})`;
    ctx.lineWidth = 6.5;
    traceMain();
    ctx.stroke();

    // Inner bright core
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.95 * flashPower).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    traceMain();
    ctx.stroke();

    ctx.restore();
  }

  private drawBuildingLayer(
    ctx: CanvasRenderingContext2D,
    buildings: BuildingDef[],
    viewW: number,
    viewH: number,
    baseY: number,
    scrollX: number,
    timeSec: number,
    baseColor: string,
    _litColor: string,
    _windowAlpha: number
  ): void {
    const startTile = Math.floor(scrollX / SKYLINE_TILE_W) * SKYLINE_TILE_W;
    const tiles = [startTile - SKYLINE_TILE_W, startTile, startTile + SKYLINE_TILE_W];
    const cached = buildings === this.farBuildings ? this.farTileCanvas : this.midTileCanvas;
    const drawTop = baseY - 475;

    for (const tileX of tiles) {
      const tx = tileX - scrollX;
      if (tx + SKYLINE_TILE_W < -20 || tx > viewW + 20) continue;
      if (cached) {
        ctx.drawImage(cached, tx, drawTop);
        if (drawTop + VIRTUAL_HEIGHT < viewH) {
          ctx.fillStyle = baseColor;
          ctx.fillRect(tx, drawTop + VIRTUAL_HEIGHT, SKYLINE_TILE_W, viewH - (drawTop + VIRTUAL_HEIGHT) + 10);
        }
      }

      // Draw only dynamic rooftop beacons and rising steam puffs
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const bx = b.x + tx;
        if (bx + b.w < -20 || bx > viewW + 20) continue;
        const topY = baseY - b.h;
        if (b.hasSpire && b.hasBeacon) {
          const sx = bx + b.w * 0.5;
          const pulse = 0.45 + 0.55 * Math.sin(timeSec * 3.2 + b.beaconPhase);
          ctx.fillStyle = `rgba(248, 113, 113, ${pulse.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, topY - 30, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (b.hasSmokestack) {
          const px = bx + 16;
          const puffT = (timeSec * 0.45 + b.beaconPhase) % 1;
          ctx.fillStyle = `rgba(203, 213, 225, ${(0.24 * (1 - puffT)).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(px + 5 + puffT * 18, topY - 40 - puffT * 34, 6 + puffT * 9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawRainWeather(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    offsetY: number,
    stage: StageData,
    dt: number
  ): void {
    const biome = stage.biome;
    const isNarrow = w < 680;
    const targetCount = isNarrow ? Math.round(biome.rainCount * 0.72) : biome.rainCount;
    const count = Math.min(this.rainDrops.length, targetCount);
    const groundHitY = offsetY + GROUND_Y;
    const slant = -0.22;

    // Update raindrops & spawn tiny splashes on ground level
    for (let i = 0; i < count; i++) {
      const d = this.rainDrops[i];
      d.x += d.speed * slant * dt;
      d.y += d.speed * dt;
      if (d.y > h + 15 || d.x < -30) {
        if (d.depth === 1 && d.y >= groundHitY && d.y <= groundHitY + 26 && Math.random() < 0.35) {
          const sp = this.rainSplashes[this.splashCursor];
          this.splashCursor = (this.splashCursor + 1) % this.rainSplashes.length;
          sp.active = true;
          sp.x = d.x;
          sp.y = groundHitY;
          sp.life = 0.22;
          sp.maxLife = 0.22;
        }
        d.x = Math.random() * (w + 180);
        d.y = -20 - Math.random() * 40;
      }
    }

    // Batched stroke pass 1 (distant subtle rain)
    ctx.save();
    ctx.strokeStyle = biome.rainColor;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const d = this.rainDrops[i];
      if (d.depth !== 0) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.len * slant, d.y + d.len);
    }
    ctx.stroke();

    // Batched stroke pass 2 (foreground crisp rain)
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const d = this.rainDrops[i];
      if (d.depth !== 1) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.len * slant, d.y + d.len);
    }
    ctx.stroke();

    // Subtle rain splash crowns
    ctx.lineWidth = 1.1;
    for (let i = 0; i < this.rainSplashes.length; i++) {
      const sp = this.rainSplashes[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        continue;
      }
      const p = 1 - sp.life / sp.maxLife;
      ctx.globalAlpha = (1 - p) * 0.65;
      const spread = 2 + p * 6;
      const rise = Math.sin(p * Math.PI) * 4;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x - spread, sp.y - rise);
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x + spread, sp.y - rise);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGear(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    teeth: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(-r * 0.14, -r, r * 0.28, r * 0.25);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawGravityZone(
    ctx: CanvasRenderingContext2D,
    gz: GravityZone,
    timeSec: number
  ): void {
    const grad = ctx.createLinearGradient(gz.x, gz.y, gz.x, gz.y + gz.h);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(0.5, 'rgba(129, 140, 248, 0.12)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(gz.x, gz.y, gz.w, gz.h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(gz.x, gz.y, gz.w, gz.h);
    ctx.setLineDash([]);

    // Rising upward chevrons
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 2;
    const cols = Math.max(2, Math.floor(gz.w / 85));
    for (let c = 0; c < cols; c++) {
      const cx = gz.x + ((c + 0.5) / cols) * gz.w;
      for (let r = 0; r < 3; r++) {
        const yOff = ((timeSec * 55 + r * 95) % (gz.h - 30));
        const cy = gz.y + gz.h - 15 - yOff;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy + 5);
        ctx.lineTo(cx, cy - 4);
        ctx.lineTo(cx + 8, cy + 5);
        ctx.stroke();
      }
    }
  }

  private drawPlatform25D(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    stage: StageData,
    timeSec: number,
    trapRadar: boolean,
    groundSkirtBottom: number
  ): void {
    const biome = stage.biome;
    const depth = 7;
    const jitterX = p.triggered && !p.fallen ? (Math.random() - 0.5) * 6 : 0;
    const x = p.x + jitterX;
    const y = p.y;
    const isGroundSkirt = p.kind !== 'fake_floor' && p.origY + p.h >= VIRTUAL_HEIGHT - 2;
    const drawH = isGroundSkirt
      ? Math.max(p.h, groundSkirtBottom - p.origY)
      : p.h;

    ctx.save();
    if (p.kind === 'fake_floor') {
      ctx.globalAlpha = trapRadar ? 0.65 : 0.94;
    }

    // 2.5D Right/Bottom extrusion shadow
    ctx.fillStyle = biome.platformSide;
    ctx.beginPath();
    ctx.moveTo(x + p.w, y);
    ctx.lineTo(x + p.w + depth, y + depth);
    ctx.lineTo(x + p.w + depth, y + drawH + depth);
    ctx.lineTo(x + depth, y + drawH + depth);
    ctx.lineTo(x, y + drawH);
    ctx.closePath();
    ctx.fill();

    // Front face (zero-GC layered fill + cached steel panel pattern)
    if (p.kind === 'ice') {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(x, y, p.w, drawH);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(x, y, p.w, Math.min(drawH * 0.55, 42));
    } else if (p.kind === 'bounce') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, p.w, drawH);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x, y, p.w, Math.min(drawH * 0.55, 36));
    } else {
      ctx.fillStyle = biome.platformFront;
      ctx.fillRect(x, y, p.w, drawH);
      if (drawH > 60) {
        ctx.fillStyle = biome.platformSide;
        ctx.globalAlpha = 0.42;
        ctx.fillRect(x, y + Math.min(90, drawH * 0.45), p.w, drawH - Math.min(90, drawH * 0.45));
        ctx.globalAlpha = p.kind === 'fake_floor' ? (trapRadar ? 0.65 : 0.94) : 1;
      }
      if (this.groundPattern && drawH >= 64 && p.kind !== 'fake_floor') {
        ctx.fillStyle = this.groundPattern;
        ctx.fillRect(x, y + 8, p.w, drawH - 8);
      }
    }

    // Top 2.5D lip
    const topColor =
      p.kind === 'ice'
        ? '#e0f2fe'
        : p.kind === 'bounce'
        ? '#10b981'
        : p.kind === 'crumble'
        ? '#94a3b8'
        : biome.platformTop;
    ctx.fillStyle = topColor;
    ctx.fillRect(x, y, p.w, 8);

    // Subtle top specular highlight + crisp foreground rim against city backdrop
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fillRect(x, y, p.w, 2);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(x, y, p.w, drawH);

    // Biome & kind surface details
    if (p.kind === 'ice') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      for (let sx = x + 14; sx < x + p.w - 20; sx += 46) {
        ctx.beginPath();
        ctx.moveTo(sx, y + 8);
        ctx.lineTo(sx + 16, y + 8);
        ctx.lineTo(sx + 6, y + Math.min(p.h, 38));
        ctx.lineTo(sx - 10, y + Math.min(p.h, 38));
        ctx.closePath();
        ctx.fill();
      }
    } else if (p.kind === 'bounce') {
      // Coiled spring pad on top
      const coilW = Math.min(p.w - 16, 68);
      const coilX = x + (p.w - coilW) * 0.5;
      const bounceLift = p.triggered ? Math.sin(timeSec * 30) * 3 : 0;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(coilX, y - 6 + bounceLift, coilW, 7);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(coilX + 8, y);
      ctx.lineTo(coilX + coilW - 8, y - 4 + bounceLift);
      ctx.stroke();
    } else {
      // Rivets / panel lines
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      for (let rx = x + 14; rx < x + p.w - 10; rx += 36) {
        ctx.beginPath();
        ctx.arc(rx, y + 16, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (p.kind === 'trapdoor') {
        // Disguised hairline joint seam (only cracks visibly once triggered)
        if (p.triggered) {
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + 1, y);
          ctx.lineTo(x + 1, y + Math.min(drawH, 48));
          ctx.moveTo(x + p.w - 1, y);
          ctx.lineTo(x + p.w - 1, y + Math.min(drawH, 48));
          ctx.stroke();
        }
      } else if (p.kind === 'crumble') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + p.w * 0.35, y + 4);
        ctx.lineTo(x + p.w * 0.45, y + p.h * 0.6);
        ctx.lineTo(x + p.w * 0.62, y + p.h);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawHazard(
    ctx: CanvasRenderingContext2D,
    h: Hazard,
    stage: StageData,
    timeSec: number,
    _trapRadar: boolean
  ): void {
    if (h.kind === 'sawblade') {
      const cx = h.x + h.w * 0.5;
      const cy = h.y + h.h * 0.5;
      const r = h.w * 0.5;

      // Subtle red hazard aura
      ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeSec * 10 + h.angle);
      ctx.fillStyle = '#e2e8f0';
      const teeth = 10;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const rad = i % 2 === 0 ? r : r * 0.68;
        const a = (i / (teeth * 2)) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Spikes (static, pop_spike, ceiling_spike)
    const progress = h.extendProgress;
    if (progress <= 0.02) {
      // Draw tiny flush slot indicator
      ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
      const slotY = h.dir === 'down' ? h.y : h.y + h.h - 3;
      ctx.fillRect(h.x + 2, slotY, h.w - 4, 3);
      return;
    }

    const spikeCount = Math.max(2, Math.round(h.w / 14));
    const sw = h.w / spikeCount;
    const spikeH = h.h * progress;

    ctx.save();
    for (let i = 0; i < spikeCount; i++) {
      const sx = h.x + i * sw;
      const tipX = sx + sw * 0.5;
      const baseY = h.dir === 'down' ? h.y : h.y + h.h;
      const tipY = h.dir === 'down' ? h.y + spikeH : baseY - spikeH;

      // Left sunlit bevel
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(sx, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX, baseY);
      ctx.closePath();
      ctx.fill();

      // Right shaded bevel
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(tipX, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(sx + sw, baseY);
      ctx.closePath();
      ctx.fill();

      // Blood-orange warning tip
      ctx.fillStyle = stage.biome.hazardGlow;
      ctx.beginPath();
      if (h.dir === 'down') {
        ctx.moveTo(sx + sw * 0.34, h.y + spikeH * 0.65);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(sx + sw * 0.66, h.y + spikeH * 0.65);
      } else {
        ctx.moveTo(sx + sw * 0.34, baseY - spikeH * 0.65);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(sx + sw * 0.66, baseY - spikeH * 0.65);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGoalDoor(
    ctx: CanvasRenderingContext2D,
    door: GoalDoor,
    stage: StageData,
    timeSec: number,
    _trapRadar: boolean
  ): void {
    const x = door.x;
    const y = door.y;
    const w = door.w;
    const h = door.h;

    // Subtle doorway glow
    const glowColor = door.isFake ? 'rgba(244, 63, 94, 0.25)' : 'rgba(52, 211, 153, 0.26)';
    const aura = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, 4, x + w * 0.5, y + h * 0.5, 46);
    aura.addColorStop(0, glowColor);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.5, 46, 0, Math.PI * 2);
    ctx.fill();

    // If runaway triggered, draw animated scurrying legs!
    if (door.runawayTriggered && door.runawayProgress < 1) {
      const stride = Math.sin(door.legPhase * 18) * 7;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 12, y + h - 2);
      ctx.lineTo(x + 10 + stride, y + h + 10);
      ctx.moveTo(x + w - 12, y + h - 2);
      ctx.lineTo(x + w - 10 - stride, y + h + 10);
      ctx.stroke();
    }

    // 2.5D Door frame
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(x - 3, y - 3, w + 6, h + 3, [12, 12, 2, 2]);
    ctx.fill();

    // Door body
    const doorGrad = ctx.createLinearGradient(x, y, x, y + h);
    if (door.isFake) {
      doorGrad.addColorStop(0, '#fb7185');
      doorGrad.addColorStop(1, '#9f1239');
    } else {
      doorGrad.addColorStop(0, '#34d399');
      doorGrad.addColorStop(1, '#059669');
    }
    ctx.fillStyle = doorGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, [10, 10, 0, 0]);
    ctx.fill();

    // Inner recessed arch
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.roundRect(x + 7, y + 8, w - 14, h - 14, [7, 7, 0, 0]);
    ctx.fill();

    // Door handle or comical eyes when running away
    if (door.runawayTriggered && door.runawayProgress < 1) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + 14, y + 22, 4, 0, Math.PI * 2);
      ctx.arc(x + w - 14, y + 22, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(x + 13, y + 22, 2, 0, Math.PI * 2);
      ctx.arc(x + w - 15, y + 22, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Shimmering doorknob / beacon
      const pulse = 0.75 + Math.sin(timeSec * 5) * 0.25;
      ctx.fillStyle = `rgba(254, 240, 138, ${pulse})`;
      ctx.beginPath();
      ctx.arc(x + w - 10, y + h * 0.56, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle arrow sign above real exit on stage 1
      if (stage.stageNumber === 1 && !door.isFake) {
        const bob = Math.sin(timeSec * 4) * 3;
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5 - 7, y - 16 + bob);
        ctx.lineTo(x + w * 0.5 + 7, y - 16 + bob);
        ctx.lineTo(x + w * 0.5, y - 8 + bob);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerRenderState,
    accentColor: string,
    timeSec: number
  ): void {
    // Trailing scarf (drawn behind character)
    if (p.scarfNodes.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.scarfNodes[0].x, p.scarfNodes[0].y);
      for (let i = 1; i < p.scarfNodes.length; i++) {
        ctx.lineTo(p.scarfNodes[i].x, p.scarfNodes[i].y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.scarfNodes[0].x, p.scarfNodes[0].y - 1);
      for (let i = 1; i < Math.min(3, p.scarfNodes.length); i++) {
        ctx.lineTo(p.scarfNodes[i].x, p.scarfNodes[i].y - 1);
      }
      ctx.stroke();
      ctx.restore();
    }

    const cx = p.x + PLAYER_W * 0.5;
    const anchorY = p.gravityDir === 1 ? p.y + PLAYER_H : p.y;

    ctx.save();
    ctx.translate(cx, anchorY);
    if (p.dead) {
      ctx.translate(0, -PLAYER_H * 0.5);
      ctx.rotate(p.deathAngle);
      ctx.translate(0, PLAYER_H * 0.5);
    }
    ctx.scale(p.scaleX, p.scaleY * p.gravityDir);

    const w = PLAYER_W;
    const h = PLAYER_H;
    const stride = p.grounded && Math.abs(p.vx) > 15 ? Math.sin(p.walkDist * 0.14) * 5 : 0;

    // Legs
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.lineTo(-4 - stride, -1);
    ctx.moveTo(4, -9);
    ctx.lineTo(4 + stride, -1);
    ctx.stroke();

    // Torso / adventurer tunic
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-w * 0.44, -h + 11, w * 0.88, h - 18, 5);
    ctx.fill();

    // Vest / belt accent
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.42, -13, w * 0.84, 5);
    ctx.fillStyle = accentColor;
    ctx.fillRect(-3, -13, 6, 5);

    // Head
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.roundRect(-w * 0.46, -h, w * 0.92, 16, 6);
    ctx.fill();

    // Adventurer cap / helmet visor
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h - 2, w, 7, 4);
    ctx.fill();
    ctx.fillRect(p.facing === 1 ? 0 : -w * 0.62, -h + 2, w * 0.62, 3);

    // Expressive eyes
    const blinking = p.blinkTimer > 0 && p.blinkTimer < 0.11;
    const lookX = p.facing * 1.8;
    if (blinking && !p.dead && !p.panicked) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6 + lookX, -h + 10);
      ctx.lineTo(-2 + lookX, -h + 10);
      ctx.moveTo(2 + lookX, -h + 10);
      ctx.lineTo(6 + lookX, -h + 10);
      ctx.stroke();
    } else if (p.dead) {
      // Comical X eyes
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6, -h + 8);
      ctx.lineTo(-2, -h + 12);
      ctx.moveTo(-2, -h + 8);
      ctx.lineTo(-6, -h + 12);
      ctx.moveTo(2, -h + 8);
      ctx.lineTo(6, -h + 12);
      ctx.moveTo(6, -h + 8);
      ctx.lineTo(2, -h + 12);
      ctx.stroke();
    } else {
      const eyeR = p.panicked ? 3.2 : 2.3;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      const pupilR = p.panicked ? 1.2 : 1.4;
      ctx.beginPath();
      ctx.arc(-4 + lookX * 1.3, -h + 10, pupilR, 0, Math.PI * 2);
      ctx.arc(4 + lookX * 1.3, -h + 10, pupilR, 0, Math.PI * 2);
      ctx.fill();

      // Panicked open mouth + sweat drop
      if (p.panicked) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(lookX, -h + 14.5, 2, 0, Math.PI * 2);
        ctx.fill();

        const sweatDrop = (timeSec * 20) % 6;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(-p.facing * 11, -h + 5 + sweatDrop, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, pool: ParticlePool): void {
    for (let i = 0; i < pool.items.length; i++) {
      const p = pool.items[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawRadarBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    timeSec: number,
    label: string
  ): void {
    const pulse = 0.55 + Math.sin(timeSec * 7) * 0.35;
    ctx.save();
    ctx.strokeStyle = `rgba(248, 113, 113, ${pulse})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    ctx.setLineDash([]);

    ctx.fillStyle = `rgba(239, 68, 68, ${0.85})`;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText(label, x, Math.max(14, y - 7));
    ctx.restore();
  }
}
