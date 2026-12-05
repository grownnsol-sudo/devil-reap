import { GROUND_Y, PLAYER_H, PLAYER_W, VIEW_WIDTH, VIRTUAL_HEIGHT } from './levelGenerator';
import { createRng } from './prng';
import {
  BonusRoomData,
  ChapterConfig,
  ChapterId,
  Coin,
  FloatingPopup,
  GoalDoor,
  GravityZone,
  Hazard,
  PatrolCritter,
  Platform,
  PowerUpItem,
  StageData,
  WarpPipe,
  WindZone,
} from './types';

export interface RenderOptions {
  inBonusRoom?: boolean;
  checkpointReached?: boolean;
  onEntryPipe?: boolean;
  powerUps?: PowerUpItem[];
  popups?: FloatingPopup[];
}

export interface PlayerRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  inQuicksand: boolean;
  gravityDir: 1 | -1;
  scaleX: number;
  scaleY: number;
  walkDist: number;
  blinkTimer: number;
  panicked: boolean;
  dead: boolean;
  deathAngle: number;
  scarfNodes: Array<{ x: number; y: number }>;
  isSuper?: boolean;
  invulnBlinking?: boolean;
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

  constructor(capacity = 140) {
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
  size: number;
  alpha: number;
}

interface CloudDef {
  x: number;
  y: number;
  scale: number;
  speed: number;
  spriteIdx: number;
}

interface WeatherParticle {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: 0 | 1;
}

interface DynamicRoofProp {
  x: number;
  topY: number;
  w: number;
  phase: number;
  hasBeacon: boolean;
  hasSmoke: boolean;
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
  private lastChapterId: ChapterId | null = null;
  private skyBgCanvas: HTMLCanvasElement | null = null;
  private skyCacheKey = '';
  private farTileCanvas: HTMLCanvasElement | null = null;
  private midTileCanvas: HTMLCanvasElement | null = null;
  private cloudSprites: HTMLCanvasElement[] = [];
  private groundPattern: CanvasPattern | null = null;
  private normalDoorSprite: HTMLCanvasElement | null = null;
  private fakeDoorSprite: HTMLCanvasElement | null = null;
  private warmGlowSprite: HTMLCanvasElement | null = null;

  private motes: AmbientMote[] = [];
  private clouds: CloudDef[] = [];
  private weatherDrops: WeatherParticle[] = [];
  private roofProps: DynamicRoofProp[] = [];

  private initChapterAssets(chapter: ChapterConfig): void {
    this.lastChapterId = chapter.id;
    this.skyCacheKey = '';
    this.skyBgCanvas = null;
    this.groundPattern = this.bakeGroundPattern(chapter);
    this.cloudSprites = this.bakeCloudSprites(chapter);
    if (!this.normalDoorSprite) {
      this.normalDoorSprite = this.bakeDoorSprite(false);
      this.fakeDoorSprite = this.bakeDoorSprite(true);
      this.warmGlowSprite = this.bakeGlowSprite();
    }

    const seedMap: Record<ChapterId, number> = {
      city_rain: 101,
      alpine_wind: 202,
      desert_sands: 303,
      glacier_ice: 404,
      volcano_lava: 505,
      orbital_space: 606,
    };
    const rng = createRng(seedMap[chapter.id]);

    this.motes = Array.from({ length: 28 }, () => ({
      x: rng.range(0, VIEW_WIDTH),
      y: rng.range(0, VIRTUAL_HEIGHT),
      vx:
        chapter.id === 'alpine_wind' || chapter.id === 'desert_sands'
          ? rng.range(45, 110)
          : rng.range(-12, 12),
      vy:
        chapter.id === 'glacier_ice'
          ? rng.range(24, 52)
          : chapter.id === 'volcano_lava'
          ? -rng.range(28, 60)
          : rng.range(-6, 6),
      size: chapter.id === 'orbital_space' ? rng.range(1.5, 2.8) : rng.range(2, 4),
      alpha: rng.range(0.35, 0.85),
    }));

    this.clouds = Array.from({ length: 7 }, (_, idx) => ({
      x: (idx / 7) * SKYLINE_TILE_W + rng.range(-25, 25),
      y: rng.range(40, 145),
      scale: rng.range(0.8, 1.25),
      speed: chapter.id === 'alpine_wind' ? rng.range(26, 46) : rng.range(8, 18),
      spriteIdx: idx % 3,
    }));

    this.weatherDrops = Array.from({ length: 90 }, (_, i) => ({
      x: rng.range(0, VIEW_WIDTH + 180),
      y: rng.range(0, VIRTUAL_HEIGHT),
      len: i % 3 === 0 ? rng.range(16, 24) : rng.range(10, 16),
      speed:
        chapter.weatherKind === 'rain'
          ? i % 3 === 0
            ? rng.range(600, 740)
            : rng.range(450, 560)
          : chapter.weatherKind === 'wind_leaves' || chapter.weatherKind === 'sandstorm'
          ? rng.range(240, 420)
          : chapter.weatherKind === 'embers'
          ? rng.range(70, 145)
          : rng.range(45, 95),
      depth: i % 3 === 0 ? 1 : 0,
    }));

    this.roofProps = [];
    const { far, mid } = this.bakeChapterSceneryTiles(chapter, rng);
    this.farTileCanvas = far;
    this.midTileCanvas = mid;
  }

  private ensureSkyBackdrop(chapter: ChapterConfig, renderW: number, renderH: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const w = Math.max(1, Math.ceil(renderW));
    const h = Math.max(1, Math.ceil(renderH));
    const key = `${chapter.id}_${w}x${h}`;
    if (this.skyBgCanvas && this.skyCacheKey === key) {
      return this.skyBgCanvas;
    }

    const canvas = this.skyBgCanvas ?? document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const sctx = canvas.getContext('2d');
    if (!sctx) return null;

    // Sky vertical gradient (cached once per resize/chapter)
    const skyGrad = sctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, chapter.skyTop);
    skyGrad.addColorStop(0.55, chapter.skyMid);
    skyGrad.addColorStop(1, chapter.skyBottom);
    sctx.fillStyle = skyGrad;
    sctx.fillRect(0, 0, w, h);

    if (chapter.id === 'city_rain') {
      const sunGrad = sctx.createRadialGradient(w * 0.72, h * 0.34, 10, w * 0.72, h * 0.34, 175);
      sunGrad.addColorStop(0, 'rgba(255, 237, 179, 0.88)');
      sunGrad.addColorStop(0.35, 'rgba(251, 146, 60, 0.36)');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      sctx.fillStyle = sunGrad;
      sctx.beginPath();
      sctx.arc(w * 0.72, h * 0.34, 175, 0, Math.PI * 2);
      sctx.fill();
    } else if (chapter.id === 'alpine_wind') {
      // Bright radiant alpine sun + golden diagonal sunbeams
      const sunX = w * 0.78;
      const sunY = h * 0.2;
      const sunGrad = sctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 210);
      sunGrad.addColorStop(0, 'rgba(255, 253, 224, 0.98)');
      sunGrad.addColorStop(0.22, 'rgba(254, 240, 138, 0.75)');
      sunGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      sctx.fillStyle = sunGrad;
      sctx.beginPath();
      sctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
      sctx.fill();

      sctx.fillStyle = 'rgba(255, 251, 224, 0.14)';
      for (let i = 0; i < 4; i++) {
        sctx.beginPath();
        sctx.moveTo(sunX, sunY);
        sctx.lineTo(w * (0.1 + i * 0.22), h);
        sctx.lineTo(w * (0.2 + i * 0.22), h);
        sctx.closePath();
        sctx.fill();
      }
    } else if (chapter.id === 'desert_sands') {
      // Blazing midday desert sun & warm horizon shimmer
      const sunX = w * 0.66;
      const sunY = h * 0.23;
      const sunGrad = sctx.createRadialGradient(sunX, sunY, 26, sunX, sunY, 195);
      sunGrad.addColorStop(0, '#fffbeb');
      sunGrad.addColorStop(0.25, '#fef08a');
      sunGrad.addColorStop(0.55, 'rgba(251, 146, 60, 0.35)');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      sctx.fillStyle = sunGrad;
      sctx.beginPath();
      sctx.arc(sunX, sunY, 195, 0, Math.PI * 2);
      sctx.fill();
    } else if (chapter.id === 'glacier_ice') {
      // Crisp polar stars + northern aurora arc
      const aurGrad = sctx.createLinearGradient(0, 30, w, 250);
      aurGrad.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
      aurGrad.addColorStop(0.5, 'rgba(52, 211, 153, 0.22)');
      aurGrad.addColorStop(1, 'rgba(129, 140, 248, 0.08)');
      sctx.fillStyle = aurGrad;
      sctx.beginPath();
      sctx.moveTo(0, 170);
      sctx.quadraticCurveTo(w * 0.5, 60, w, 175);
      sctx.lineTo(w, 270);
      sctx.quadraticCurveTo(w * 0.5, 165, 0, 260);
      sctx.closePath();
      sctx.fill();
    } else if (chapter.id === 'volcano_lava') {
      const lavaGlow = sctx.createLinearGradient(0, h - 250, 0, h);
      lavaGlow.addColorStop(0, 'rgba(239, 68, 68, 0)');
      lavaGlow.addColorStop(1, 'rgba(249, 115, 22, 0.42)');
      sctx.fillStyle = lavaGlow;
      sctx.fillRect(0, h - 250, w, 250);
    } else if (chapter.id === 'orbital_space') {
      const rng = createRng(999);
      sctx.fillStyle = 'rgba(224, 231, 255, 0.72)';
      for (let i = 0; i < 65; i++) {
        sctx.fillRect(rng.range(0, w), rng.range(0, h * 0.78), 2, 2);
      }
      const pX = w * 0.76;
      const pY = h * 0.42;
      const planetGrad = sctx.createRadialGradient(pX - 30, pY - 30, 18, pX, pY, 130);
      planetGrad.addColorStop(0, '#4f46e5');
      planetGrad.addColorStop(0.65, '#1e1b4b');
      planetGrad.addColorStop(1, '#090d22');
      sctx.fillStyle = planetGrad;
      sctx.beginPath();
      sctx.arc(pX, pY, 115, 0, Math.PI * 2);
      sctx.fill();

      sctx.strokeStyle = 'rgba(165, 180, 252, 0.35)';
      sctx.lineWidth = 5;
      sctx.beginPath();
      sctx.ellipse(pX, pY, 175, 28, -0.22, 0, Math.PI * 2);
      sctx.stroke();
    }

    this.skyBgCanvas = canvas;
    this.skyCacheKey = key;
    return canvas;
  }

  private bakeGroundPattern(chapter: ChapterConfig): CanvasPattern | null {
    if (typeof document === 'undefined') return null;
    const tile = document.createElement('canvas');
    tile.width = 96;
    tile.height = 96;
    const pctx = tile.getContext('2d');
    if (!pctx) return null;

    if (chapter.id === 'city_rain' || chapter.id === 'orbital_space') {
      // Sleek modern glass & steel curtain-wall building facade pattern
      const isCity = chapter.id === 'city_rain';
      pctx.fillStyle = isCity ? 'rgba(15, 23, 42, 0.34)' : 'rgba(15, 23, 42, 0.28)';
      pctx.fillRect(0, 0, 96, 96);

      // Horizontal structural floor slabs
      pctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      pctx.fillRect(0, 0, 96, 3);
      pctx.fillRect(0, 48, 96, 3);

      // Glass curtain-wall window bays
      for (let row = 0; row < 2; row++) {
        const wy = row * 48 + 7;
        for (let col = 0; col < 3; col++) {
          const wx = col * 30 + 6;
          pctx.fillStyle = isCity ? 'rgba(56, 189, 248, 0.18)' : 'rgba(129, 140, 248, 0.2)';
          pctx.fillRect(wx, wy, 22, 34);
          // Specular glass diagonal glint
          pctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          pctx.beginPath();
          pctx.moveTo(wx, wy + 20);
          pctx.lineTo(wx + 12, wy);
          pctx.lineTo(wx + 18, wy);
          pctx.lineTo(wx, wy + 28);
          pctx.closePath();
          pctx.fill();
          // Warm interior office light accents in select panes
          if ((row + col) % 2 === 0) {
            pctx.fillStyle = isCity ? 'rgba(253, 224, 145, 0.34)' : 'rgba(199, 210, 254, 0.3)';
            pctx.fillRect(wx + 4, wy + 18, 14, 12);
          }
        }
      }
      // Vertical steel mullions
      pctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
      pctx.fillRect(0, 0, 3, 96);
      pctx.fillRect(32, 0, 3, 96);
      pctx.fillRect(64, 0, 3, 96);
    } else if (chapter.id === 'alpine_wind') {
      // Natural stratified mountain stone & soil pattern
      pctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      pctx.fillRect(8, 14, 34, 12);
      pctx.fillRect(54, 42, 30, 14);
      pctx.fillRect(16, 68, 42, 12);
      pctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      pctx.fillRect(0, 34, 96, 2);
      pctx.fillRect(0, 74, 96, 2);
    } else if (chapter.id === 'desert_sands') {
      // Sandstone pyramid masonry blocks
      pctx.strokeStyle = 'rgba(92, 45, 12, 0.28)';
      pctx.lineWidth = 1.2;
      pctx.strokeRect(0.5, 0.5, 47, 31);
      pctx.strokeRect(48.5, 0.5, 47, 31);
      pctx.strokeRect(24.5, 32.5, 47, 31);
      pctx.strokeRect(0.5, 64.5, 47, 31);
      pctx.strokeRect(48.5, 64.5, 47, 31);
    } else if (chapter.id === 'glacier_ice') {
      // Crystalline glacier facets
      pctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
      pctx.lineWidth = 1.3;
      pctx.beginPath();
      pctx.moveTo(0, 32);
      pctx.lineTo(48, 0);
      pctx.lineTo(96, 40);
      pctx.moveTo(16, 96);
      pctx.lineTo(64, 48);
      pctx.lineTo(96, 86);
      pctx.stroke();
    } else if (chapter.id === 'volcano_lava') {
      // Cracked obsidian basalt with faint glowing magma veins
      pctx.strokeStyle = 'rgba(249, 115, 22, 0.28)';
      pctx.lineWidth = 1.4;
      pctx.beginPath();
      pctx.moveTo(12, 0);
      pctx.lineTo(36, 38);
      pctx.lineTo(22, 96);
      pctx.moveTo(36, 38);
      pctx.lineTo(84, 62);
      pctx.stroke();
    }

    return pctx.createPattern(tile, 'repeat');
  }

  private bakeCloudSprites(chapter: ChapterConfig): HTMLCanvasElement[] {
    if (typeof document === 'undefined') return [];
    const shapes = [
      [
        { ox: 46, oy: 40, rx: 30, ry: 16 },
        { ox: 74, oy: 30, rx: 36, ry: 21 },
        { ox: 108, oy: 36, rx: 30, ry: 16 },
      ],
      [
        { ox: 40, oy: 42, rx: 26, ry: 14 },
        { ox: 68, oy: 30, rx: 32, ry: 19 },
        { ox: 98, oy: 34, rx: 28, ry: 16 },
        { ox: 124, oy: 42, rx: 22, ry: 13 },
      ],
      [
        { ox: 52, oy: 38, rx: 34, ry: 17 },
        { ox: 88, oy: 30, rx: 38, ry: 20 },
        { ox: 122, oy: 40, rx: 26, ry: 14 },
      ],
    ];

    return shapes.map((puffs) => {
      const c = document.createElement('canvas');
      c.width = 164;
      c.height = 72;
      const g = c.getContext('2d');
      if (!g) return c;

      g.fillStyle = chapter.cloudHighlight;
      g.beginPath();
      for (const p of puffs) {
        g.moveTo(p.ox + p.rx, p.oy - 3);
        g.ellipse(p.ox, p.oy - 3, p.rx, p.ry, 0, 0, Math.PI * 2);
      }
      g.fill();

      g.fillStyle = chapter.cloudColor;
      g.beginPath();
      for (const p of puffs) {
        g.moveTo(p.ox + p.rx, p.oy);
        g.ellipse(p.ox, p.oy, p.rx, p.ry, 0, 0, Math.PI * 2);
      }
      g.fill();
      return c;
    });
  }

  private bakeDoorSprite(isFake: boolean): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 56;
    c.height = 68;
    const g = c.getContext('2d');
    if (!g) return null;
    const ox = 7;
    const oy = 7;
    const w = 42;
    const h = 56;

    g.fillStyle = '#0f172a';
    g.beginPath();
    g.roundRect(ox - 3, oy - 3, w + 6, h + 3, [12, 12, 2, 2]);
    g.fill();

    const grad = g.createLinearGradient(0, oy, 0, oy + h);
    if (isFake) {
      grad.addColorStop(0, '#fb7185');
      grad.addColorStop(1, '#9f1239');
    } else {
      grad.addColorStop(0, '#34d399');
      grad.addColorStop(1, '#059669');
    }
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(ox, oy, w, h, [10, 10, 0, 0]);
    g.fill();

    g.fillStyle = 'rgba(15, 23, 42, 0.35)';
    g.beginPath();
    g.roundRect(ox + 7, oy + 8, w - 14, h - 14, [7, 7, 0, 0]);
    g.fill();
    return c;
  }

  private bakeGlowSprite(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const g = c.getContext('2d');
    if (!g) return null;
    const grad = g.createRadialGradient(48, 48, 2, 48, 48, 46);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
    grad.addColorStop(0.45, 'rgba(251, 191, 36, 0.18)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    return c;
  }

  private bakeChapterSceneryTiles(
    chapter: ChapterConfig,
    rng: ReturnType<typeof createRng>
  ): { far: HTMLCanvasElement | null; mid: HTMLCanvasElement | null } {
    if (typeof document === 'undefined') return { far: null, mid: null };

    const makeCanvas = () => {
      const c = document.createElement('canvas');
      c.width = SKYLINE_TILE_W;
      c.height = VIRTUAL_HEIGHT;
      return c;
    };

    const far = makeCanvas();
    const mid = makeCanvas();
    const fctx = far.getContext('2d');
    const mctx = mid.getContext('2d');
    if (!fctx || !mctx) return { far: null, mid: null };

    const baseLine = VIRTUAL_HEIGHT;

    if (chapter.id === 'city_rain') {
      this.bakeCityBuildings(fctx, rng, chapter.parallaxFar, chapter.buildingLitColor, 0.55, false);
      this.bakeCityBuildings(mctx, rng, chapter.parallaxNear, chapter.buildingLitColor, 0.9, true);
    } else if (chapter.id === 'alpine_wind') {
      // Far snow-capped mountain range
      let x = -40;
      while (x < SKYLINE_TILE_W + 120) {
        const span = rng.int(220, 340);
        const peakH = rng.int(210, 355);
        const peakX = x + span * rng.range(0.42, 0.58);
        fctx.fillStyle = chapter.parallaxFar;
        fctx.beginPath();
        fctx.moveTo(x, baseLine);
        fctx.lineTo(peakX, baseLine - peakH);
        fctx.lineTo(x + span, baseLine);
        fctx.closePath();
        fctx.fill();

        // Sunlit snow cap
        fctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
        fctx.beginPath();
        fctx.moveTo(peakX, baseLine - peakH);
        fctx.lineTo(peakX - span * 0.16, baseLine - peakH * 0.72);
        fctx.lineTo(peakX - span * 0.03, baseLine - peakH * 0.77);
        fctx.lineTo(peakX + span * 0.14, baseLine - peakH * 0.71);
        fctx.closePath();
        fctx.fill();
        x += span * 0.68;
      }

      // Mid green/slate ridges + evergreen pine tree silhouettes
      let mx = -20;
      while (mx < SKYLINE_TILE_W + 80) {
        const span = rng.int(170, 260);
        const peakH = rng.int(130, 230);
        const peakX = mx + span * 0.5;
        mctx.fillStyle = chapter.parallaxNear;
        mctx.beginPath();
        mctx.moveTo(mx, baseLine);
        mctx.lineTo(peakX, baseLine - peakH);
        mctx.lineTo(mx + span, baseLine);
        mctx.closePath();
        mctx.fill();
        mx += span * 0.72;
      }
      // Pine silhouettes along lower ridge
      mctx.fillStyle = '#173852';
      for (let tx = 20; tx < SKYLINE_TILE_W; tx += 36) {
        const th = rng.int(34, 62);
        const ty = baseLine - rng.int(55, 92);
        mctx.beginPath();
        mctx.moveTo(tx, ty - th);
        mctx.lineTo(tx - 13, ty);
        mctx.lineTo(tx + 13, ty);
        mctx.closePath();
        mctx.fill();
      }
    } else if (chapter.id === 'desert_sands') {
      // Far sweeping desert dunes & sandstone mesas
      fctx.fillStyle = chapter.parallaxFar;
      fctx.beginPath();
      fctx.moveTo(0, baseLine);
      for (let x = 0; x <= SKYLINE_TILE_W; x += 160) {
        const dy = baseLine - 165 - Math.sin(x * 0.008) * 55;
        fctx.quadraticCurveTo(x + 80, dy - 45, x + 160, dy);
      }
      fctx.lineTo(SKYLINE_TILE_W, baseLine);
      fctx.closePath();
      fctx.fill();

      // Ancient pyramids & cacti in mid ground
      for (let px = 65; px < SKYLINE_TILE_W - 140; px += 380) {
        const pw = rng.int(170, 240);
        const ph = rng.int(150, 215);
        // Sunlit left pyramid face
        mctx.fillStyle = '#b7621d';
        mctx.beginPath();
        mctx.moveTo(px, baseLine);
        mctx.lineTo(px + pw * 0.48, baseLine - ph);
        mctx.lineTo(px + pw * 0.52, baseLine);
        mctx.closePath();
        mctx.fill();
        // Shaded right pyramid face
        mctx.fillStyle = chapter.parallaxNear;
        mctx.beginPath();
        mctx.moveTo(px + pw * 0.48, baseLine - ph);
        mctx.lineTo(px + pw, baseLine);
        mctx.lineTo(px + pw * 0.52, baseLine);
        mctx.closePath();
        mctx.fill();
      }

      // Rolling foreground dunes
      mctx.fillStyle = '#9b5019';
      mctx.beginPath();
      mctx.moveTo(0, baseLine);
      for (let x = 0; x <= SKYLINE_TILE_W; x += 200) {
        mctx.quadraticCurveTo(x + 100, baseLine - 135, x + 200, baseLine - 82);
      }
      mctx.lineTo(SKYLINE_TILE_W, baseLine);
      mctx.closePath();
      mctx.fill();

      // Desert cactus silhouettes
      mctx.fillStyle = '#582e0d';
      for (let cx = 42; cx < SKYLINE_TILE_W; cx += 195) {
        const cy = baseLine - 110;
        mctx.fillRect(cx, cy - 36, 7, 46);
        mctx.fillRect(cx - 10, cy - 22, 10, 5);
        mctx.fillRect(cx - 10, cy - 30, 5, 12);
        mctx.fillRect(cx + 7, cy - 18, 9, 5);
        mctx.fillRect(cx + 11, cy - 28, 5, 15);
      }
    } else if (chapter.id === 'glacier_ice') {
      // Far jagged blue glacial peaks
      let x = -30;
      while (x < SKYLINE_TILE_W + 90) {
        const w = rng.int(160, 260);
        const h = rng.int(190, 340);
        fctx.fillStyle = chapter.parallaxFar;
        fctx.beginPath();
        fctx.moveTo(x, baseLine);
        fctx.lineTo(x + w * 0.44, baseLine - h);
        fctx.lineTo(x + w, baseLine);
        fctx.closePath();
        fctx.fill();
        fctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
        fctx.beginPath();
        fctx.moveTo(x + w * 0.44, baseLine - h);
        fctx.lineTo(x + w * 0.65, baseLine);
        fctx.lineTo(x + w * 0.4, baseLine);
        fctx.closePath();
        fctx.fill();
        x += w * 0.66;
      }

      // Mid crystalline icebergs & frost spires
      let mx = 0;
      while (mx < SKYLINE_TILE_W + 60) {
        const w = rng.int(120, 210);
        const h = rng.int(120, 225);
        mctx.fillStyle = chapter.parallaxNear;
        mctx.beginPath();
        mctx.moveTo(mx, baseLine);
        mctx.lineTo(mx + w * 0.35, baseLine - h);
        mctx.lineTo(mx + w * 0.68, baseLine - h * 0.72);
        mctx.lineTo(mx + w, baseLine);
        mctx.closePath();
        mctx.fill();
        mx += w * 0.74;
      }
    } else if (chapter.id === 'volcano_lava') {
      // Far volcanic cones with glowing crater mouths & lava rivers
      for (let vx = 40; vx < SKYLINE_TILE_W; vx += 360) {
        const vw = rng.int(260, 340);
        const vh = rng.int(230, 320);
        fctx.fillStyle = chapter.parallaxFar;
        fctx.beginPath();
        fctx.moveTo(vx, baseLine);
        fctx.lineTo(vx + vw * 0.42, baseLine - vh);
        fctx.lineTo(vx + vw * 0.58, baseLine - vh);
        fctx.lineTo(vx + vw, baseLine);
        fctx.closePath();
        fctx.fill();

        // Crater magma rim & lava vein
        fctx.fillStyle = 'rgba(249, 115, 22, 0.72)';
        fctx.fillRect(vx + vw * 0.42, baseLine - vh - 4, vw * 0.16, 7);
        fctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
        fctx.lineWidth = 4;
        fctx.beginPath();
        fctx.moveTo(vx + vw * 0.5, baseLine - vh + 2);
        fctx.lineTo(vx + vw * 0.46, baseLine - vh * 0.5);
        fctx.lineTo(vx + vw * 0.56, baseLine - 40);
        fctx.stroke();
      }

      // Mid jagged obsidian basalt spires
      let mx = 0;
      while (mx < SKYLINE_TILE_W) {
        const w = rng.int(75, 130);
        const h = rng.int(110, 210);
        mctx.fillStyle = chapter.parallaxNear;
        mctx.beginPath();
        mctx.moveTo(mx, baseLine);
        mctx.lineTo(mx + w * 0.35, baseLine - h);
        mctx.lineTo(mx + w * 0.7, baseLine - h * 0.8);
        mctx.lineTo(mx + w, baseLine);
        mctx.closePath();
        mctx.fill();
        mx += w + rng.int(12, 42);
      }
    } else if (chapter.id === 'orbital_space') {
      // Far orbital station trusses & solar wings
      fctx.fillStyle = chapter.parallaxFar;
      for (let ox = 30; ox < SKYLINE_TILE_W; ox += 260) {
        const oh = rng.int(160, 280);
        fctx.fillRect(ox, baseLine - oh, 64, oh);
        fctx.fillRect(ox - 28, baseLine - oh + 36, 120, 14);
        fctx.fillStyle = 'rgba(129, 140, 248, 0.25)';
        fctx.fillRect(ox - 24, baseLine - oh + 39, 44, 8);
        fctx.fillRect(ox + 44, baseLine - oh + 39, 44, 8);
        fctx.fillStyle = chapter.parallaxFar;
      }

      // Mid metallic hull towers & beacon antennas
      mctx.fillStyle = chapter.parallaxNear;
      for (let mx = 0; mx < SKYLINE_TILE_W; mx += 200) {
        const mh = rng.int(115, 220);
        mctx.fillRect(mx, baseLine - mh, 95, mh);
        mctx.fillRect(mx + 44, baseLine - mh - 28, 4, 28);
        mctx.fillStyle = 'rgba(129, 140, 248, 0.65)';
        mctx.fillRect(mx + 14, baseLine - mh + 18, 66, 6);
        mctx.fillStyle = chapter.parallaxNear;
      }
    }

    return { far, mid };
  }

  private bakeCityBuildings(
    tctx: CanvasRenderingContext2D,
    rng: ReturnType<typeof createRng>,
    baseColor: string,
    litColor: string,
    windowAlpha: number,
    collectProps: boolean
  ): void {
    let x = 0;
    while (x < SKYLINE_TILE_W) {
      const w = rng.int(72, 134);
      const h = collectProps ? rng.int(135, 270) : rng.int(185, 355);
      const topY = VIRTUAL_HEIGHT - h;
      const sideW = Math.round(w * 0.22);
      const skewY = Math.round(sideW * 0.52);
      const hasSetback = rng.chance(0.58);
      const hasSpire = rng.chance(0.38);
      const hasEcoRoof = collectProps && rng.chance(0.55);
      const hasBeacon = rng.chance(0.45);

      // Main 3D tower front facade
      tctx.fillStyle = baseColor;
      tctx.fillRect(x, topY, w, h);

      // 3D Isometric/Oblique Side Wall (receding up-right)
      tctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
      tctx.beginPath();
      tctx.moveTo(x + w, topY);
      tctx.lineTo(x + w + sideW, topY - skewY);
      tctx.lineTo(x + w + sideW, VIRTUAL_HEIGHT);
      tctx.lineTo(x + w, VIRTUAL_HEIGHT);
      tctx.closePath();
      tctx.fill();

      // 3D Angled Rooftop Plane
      tctx.fillStyle = hasEcoRoof ? 'rgba(22, 163, 74, 0.72)' : 'rgba(255, 255, 255, 0.14)';
      tctx.beginPath();
      tctx.moveTo(x, topY);
      tctx.lineTo(x + sideW, topY - skewY);
      tctx.lineTo(x + w + sideW, topY - skewY);
      tctx.lineTo(x + w, topY);
      tctx.closePath();
      tctx.fill();

      // Roof cornice & parapet trim
      tctx.fillStyle = hasEcoRoof ? 'rgba(74, 222, 128, 0.7)' : 'rgba(148, 163, 184, 0.28)';
      tctx.fillRect(x, topY, w, 4);

      // Stepped modern penthouse tier
      if (hasSetback && w >= 82) {
        const phW = Math.round(w * 0.62);
        const phH = rng.int(24, 46);
        const phX = x + Math.round((w - phW) * 0.4);
        const phY = topY - phH;
        const phSide = Math.round(sideW * 0.7);
        const phSkew = Math.round(phSide * 0.52);

        tctx.fillStyle = baseColor;
        tctx.fillRect(phX, phY, phW, phH);
        tctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
        tctx.beginPath();
        tctx.moveTo(phX + phW, phY);
        tctx.lineTo(phX + phW + phSide, phY - phSkew);
        tctx.lineTo(phX + phW + phSide, topY - phSkew);
        tctx.lineTo(phX + phW, topY);
        tctx.closePath();
        tctx.fill();

        tctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        tctx.fillRect(phX + 6, phY + 7, phW - 12, Math.max(6, phH - 14));
      }

      if (hasSpire) {
        tctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
        tctx.fillRect(x + w * 0.5 - 1.5, topY - 34, 3, 34);
      }

      if (collectProps && hasSpire && hasBeacon) {
        this.roofProps.push({
          x: x + w * 0.5,
          topY: topY - 34,
          w,
          phase: rng.range(0, Math.PI * 2),
          hasBeacon: true,
          hasSmoke: false,
        });
      }

      // Modern curtain-wall glass bands & glowing sky-penthouse strips
      const cols = Math.max(2, Math.floor((w - 14) / 16));
      const rows = Math.max(4, Math.floor((h - 24) / 18));
      for (let r = 0; r < rows; r++) {
        const wy = topY + 12 + r * 18;
        // Subtle horizontal glass curtain strip
        tctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        tctx.fillRect(x + 5, wy, w - 10, 10);

        tctx.fillStyle = litColor;
        tctx.globalAlpha = windowAlpha;
        for (let c = 0; c < cols; c++) {
          if (rng.chance(0.42)) {
            tctx.fillRect(x + 7 + c * 16, wy + 1, 10, 8);
          }
        }
        tctx.globalAlpha = 1;
      }

      // Diagonal glass facade reflection stripe
      tctx.fillStyle = 'rgba(186, 230, 253, 0.06)';
      tctx.beginPath();
      tctx.moveTo(x + 6, topY + 14);
      tctx.lineTo(x + w * 0.45, topY + 14);
      tctx.lineTo(x + w * 0.18, topY + Math.min(h - 10, 140));
      tctx.lineTo(x + 6, topY + Math.min(h - 10, 140));
      tctx.closePath();
      tctx.fill();

      x += w + rng.int(10, 24);
    }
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
    lightning: LightningState = { flash: 0, xFrac: 0.5, seed: 1, age: 0 },
    qualityScale = 1,
    options: RenderOptions = {}
  ): void {
    if (this.lastChapterId !== stage.biome.id) {
      this.initChapterAssets(stage.biome);
    }

    const { scale, renderW, renderH, visibleWorldW, offsetX, offsetY } = computeViewportLayout(canvasW, canvasH);
    const groundSkirtBottom = renderH - offsetY + 40;
    const camLeft = cameraX - 80;
    const camRight = cameraX + visibleWorldW + 80;
    const inBonusRoom = Boolean(options.inBonusRoom && stage.bonusRoom);

    ctx.save();
    ctx.scale(scale, scale);

    if (inBonusRoom && stage.bonusRoom) {
      // Underground Secret Bonus Place — completely different atmosphere from the surface stage
      this.drawBonusBackdrop(ctx, renderW, renderH, stage.bonusRoom, cameraX, timeSec);

      ctx.save();
      ctx.translate(offsetX - cameraX + shakeX, offsetY + shakeY);

      for (let i = 0; i < stage.bonusRoom.platforms.length; i++) {
        const plat = stage.bonusRoom.platforms[i];
        if (plat.x + plat.w + 20 < camLeft || plat.x - 20 > camRight) continue;
        this.drawBonusPlatform(ctx, plat, stage.bonusRoom, timeSec, groundSkirtBottom);
      }

      for (let i = 0; i < stage.bonusRoom.pipes.length; i++) {
        const pipe = stage.bonusRoom.pipes[i];
        if (pipe.x + pipe.w + 30 < camLeft || pipe.x - 30 > camRight) continue;
        this.drawWarpPipe(ctx, pipe, timeSec, false);
      }

      for (let i = 0; i < stage.bonusRoom.coins.length; i++) {
        const coin = stage.bonusRoom.coins[i];
        if (coin.collected || coin.x < camLeft || coin.x > camRight) continue;
        this.drawCoin(ctx, coin, timeSec);
      }

      for (let i = 0; i < stage.bonusRoom.critters.length; i++) {
        const c = stage.bonusRoom.critters[i];
        if (c.squashed && c.squashTimer <= 0) continue;
        if (c.x + c.w < camLeft || c.x > camRight) continue;
        this.drawCritter(ctx, c, stage, timeSec);
      }

      if (options.powerUps) {
        for (let i = 0; i < options.powerUps.length; i++) {
          const item = options.powerUps[i];
          if (!item.active || item.x + item.w < camLeft || item.x > camRight) continue;
          this.drawPowerUp(ctx, item, timeSec);
        }
      }

      this.drawPlayer(ctx, player, '#fbbf24', timeSec);
      this.drawParticles(ctx, particles);
      if (options.popups) {
        this.drawPopups(ctx, options.popups);
      }

      ctx.restore();
      ctx.restore();
      return;
    }

    // 1. Single-blit cached sky & celestial backdrop (zero per-frame gradients!)
    const skyBg = this.ensureSkyBackdrop(stage.biome, renderW, renderH);
    if (skyBg) {
      ctx.drawImage(skyBg, 0, 0, renderW, renderH);
    } else {
      ctx.fillStyle = stage.biome.skyMid;
      ctx.fillRect(0, 0, renderW, renderH);
    }

    // 2. Parallax clouds, lightning (if rainy/volcanic), and baked chapter scenery
    this.drawChapterBackdrop(ctx, renderW, renderH, offsetY, stage, cameraX, timeSec, dt, lightning, qualityScale);

    // 3. World Space
    ctx.save();
    ctx.translate(offsetX - cameraX + shakeX, offsetY + shakeY);

    // Wind Zones & Gravity Zones (behind platforms)
    for (let i = 0; i < stage.windZones.length; i++) {
      const wz = stage.windZones[i];
      if (wz.x + wz.w < camLeft || wz.x > camRight) continue;
      this.drawWindZone(ctx, wz, timeSec);
    }
    for (let i = 0; i < stage.gravityZones.length; i++) {
      const gz = stage.gravityZones[i];
      if (gz.x + gz.w < camLeft || gz.x > camRight) continue;
      this.drawGravityZone(ctx, gz, timeSec);
    }

    // 3D Modern Buildings / Platforms + collect grass spans for batched waving blades
    const grassSpans: Array<{ x: number; y: number; w: number }> = [];
    for (let i = 0; i < stage.platforms.length; i++) {
      const plat = stage.platforms[i];
      if (plat.fallen && plat.y > VIRTUAL_HEIGHT + 160) continue;
      if (plat.x + plat.w + 26 < camLeft || plat.x - 20 > camRight) continue;
      this.drawPlatform25D(ctx, plat, stage, timeSec, trapRadarActive, groundSkirtBottom);
      if (
        !plat.fallen &&
        (plat.kind === 'solid' || plat.kind === 'trapdoor' || plat.kind === 'crumble' || plat.kind === 'moving')
      ) {
        grassSpans.push({
          x: plat.x,
          y: plat.y + (plat.bumpOffset ?? 0),
          w: plat.w,
        });
      }
    }

    // Lush animated waving rooftop grass blades across visible buildings (batched 2-pass draw!)
    if (grassSpans.length > 0) {
      this.drawWavingGrassField(ctx, grassSpans, stage, timeSec, qualityScale);
    }

    // Mario-style Warp Pipes
    for (let i = 0; i < stage.pipes.length; i++) {
      const pipe = stage.pipes[i];
      if (pipe.x + pipe.w + 30 < camLeft || pipe.x - 30 > camRight) continue;
      this.drawWarpPipe(ctx, pipe, timeSec, Boolean(options.onEntryPipe));
    }

    // Midway Checkpoint Flag
    if (stage.checkpoint && stage.checkpoint.x >= camLeft - 40 && stage.checkpoint.x <= camRight + 40) {
      this.drawCheckpoint(ctx, stage.checkpoint.x, stage.checkpoint.y, Boolean(options.checkpointReached), timeSec);
    }

    // Hazards
    for (let i = 0; i < stage.hazards.length; i++) {
      const haz = stage.hazards[i];
      if (haz.x + haz.w + 30 < camLeft || haz.x - 30 > camRight) continue;
      this.drawHazard(ctx, haz, stage, timeSec);
    }

    // Collectible Coins
    for (let i = 0; i < stage.coins.length; i++) {
      const coin = stage.coins[i];
      if (coin.collected || coin.x < camLeft || coin.x > camRight) continue;
      this.drawCoin(ctx, coin, timeSec);
    }

    // Power-Up Mushrooms
    if (options.powerUps) {
      for (let i = 0; i < options.powerUps.length; i++) {
        const item = options.powerUps[i];
        if (!item.active || item.x + item.w < camLeft || item.x > camRight) continue;
        this.drawPowerUp(ctx, item, timeSec);
      }
    }

    // Mario-style Patrol Critters & Shell Troopers
    for (let i = 0; i < stage.critters.length; i++) {
      const c = stage.critters[i];
      if (c.squashed && c.squashTimer <= 0) continue;
      if (c.x + c.w < camLeft || c.x > camRight) continue;
      this.drawCritter(ctx, c, stage, timeSec);
    }

    // Doors + Flagpole
    for (let i = 0; i < stage.fakeGoals.length; i++) {
      const fake = stage.fakeGoals[i];
      if (fake.x + fake.w + 40 < camLeft || fake.x - 40 > camRight) continue;
      this.drawGoalDoor(ctx, fake, stage, timeSec);
    }
    this.drawGoalDoor(ctx, stage.goal, stage, timeSec);

    // Player & particles & floating score popups
    this.drawPlayer(ctx, player, stage.biome.accentColor, timeSec);
    this.drawParticles(ctx, particles);
    if (options.popups) {
      this.drawPopups(ctx, options.popups);
    }

    // Molten magma pool glow along bottom of open chasms in Chapter 5
    if (stage.biome.id === 'volcano_lava') {
      const shimmer = 0.72 + Math.sin(timeSec * 4.5) * 0.14;
      ctx.fillStyle = `rgba(249, 115, 22, ${shimmer.toFixed(2)})`;
      ctx.fillRect(cameraX - 20, VIRTUAL_HEIGHT - 12, visibleWorldW + 40, 14);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.75)';
      ctx.fillRect(cameraX - 20, VIRTUAL_HEIGHT - 12, visibleWorldW + 40, 3);
    }

    // Trap Radar overlays
    if (trapRadarActive) {
      for (const plat of stage.platforms) {
        if (plat.x + plat.w < camLeft || plat.x > camRight) continue;
        if (plat.kind === 'trapdoor' || plat.kind === 'fake_floor' || plat.kind === 'crumble' || plat.kind === 'quicksand') {
          this.drawRadarBox(
            ctx,
            plat.x,
            plat.y,
            plat.w,
            plat.h,
            timeSec,
            plat.kind === 'fake_floor' ? 'FAKE' : plat.kind === 'quicksand' ? 'SINK' : 'TRAP'
          );
        }
      }
      for (const haz of stage.hazards) {
        if (haz.x + haz.w < camLeft || haz.x > camRight) continue;
        if (haz.kind === 'pop_spike' || haz.kind === 'ceiling_spike' || haz.kind === 'icicle') {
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

    // 4. Foreground Chapter Weather (passing rain showers / wind streaks / sand / snow / embers / stars)
    this.drawWeather(ctx, renderW, stage, cameraX, timeSec, dt, qualityScale);

    ctx.restore();
  }

  private drawBonusBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    bonus: BonusRoomData,
    cameraX: number,
    timeSec: number
  ): void {
    const palette =
      bonus.theme === 'crystal_cavern'
        ? { bgTop: '#071426', bgBot: '#0f2942', wall: '#133b5c', pillar: '#0b2239', gem: '#22d3ee' }
        : bonus.theme === 'gold_vault'
        ? { bgTop: '#1f1024', bgBot: '#36182c', wall: '#4c1d3d', pillar: '#2b1024', gem: '#fbbf24' }
        : { bgTop: '#0b0d26', bgBot: '#1b1846', wall: '#28235f', pillar: '#141134', gem: '#c084fc' };

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, palette.bgTop);
    grad.addColorStop(1, palette.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Underground vaulted masonry ribs scrolling slowly
    const span = 180;
    const shift = -(cameraX * 0.25) % span;
    for (let x = shift - span; x < w + span; x += span) {
      ctx.fillStyle = palette.pillar;
      ctx.fillRect(x, 0, 34, h);
      ctx.fillStyle = palette.wall;
      ctx.fillRect(x + 34, 0, 10, h);

      // Hanging glowing crystal lantern / chandelier
      const lanternX = x + span * 0.5;
      const pulse = 0.65 + Math.sin(timeSec * 3.5 + x * 0.04) * 0.25;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(lanternX - 1.5, 40, 3, 28);
      if (this.warmGlowSprite) {
        ctx.save();
        ctx.globalAlpha = pulse * 0.7;
        ctx.drawImage(this.warmGlowSprite, lanternX - 38, 34, 76, 76);
        ctx.restore();
      }
      ctx.fillStyle = palette.gem;
      ctx.beginPath();
      ctx.moveTo(lanternX, 64);
      ctx.lineTo(lanternX + 9, 76);
      ctx.lineTo(lanternX, 90);
      ctx.lineTo(lanternX - 9, 76);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawBonusPlatform(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    bonus: BonusRoomData,
    timeSec: number,
    groundSkirtBottom: number
  ): void {
    if (p.kind === 'mystery' || p.kind === 'bounce' || p.kind === 'brick') {
      this.drawPlatform25D(
        ctx,
        p,
        {
          chapterNumber: 1,
          biome: {
            id: 'city_rain',
            platformTop: '#fbbf24',
            platformFront: '#312e81',
            platformSide: '#1e1b4b',
            accentColor: '#fbbf24',
          },
        } as StageData,
        timeSec,
        false,
        groundSkirtBottom
      );
      return;
    }

    const colors =
      bonus.theme === 'crystal_cavern'
        ? { main: '#164e63', top: '#22d3ee', brick: '#0e7490' }
        : bonus.theme === 'gold_vault'
        ? { main: '#78350f', top: '#fbbf24', brick: '#92400e' }
        : { main: '#312e81', top: '#a78bfa', brick: '#4338ca' };

    const isGround = p.y >= 420 && p.h >= 60;
    const drawH = isGround ? Math.max(p.h, groundSkirtBottom - p.y) : p.h;
    ctx.save();
    ctx.fillStyle = colors.main;
    ctx.fillRect(p.x, p.y, p.w, drawH);

    // Crisp underground brick grid
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.35)';
    ctx.lineWidth = 1.5;
    const bw = 32;
    const bh = 22;
    for (let row = 0; row * bh < Math.min(drawH, 160); row++) {
      const ry = p.y + row * bh;
      ctx.beginPath();
      ctx.moveTo(p.x, ry);
      ctx.lineTo(p.x + p.w, ry);
      ctx.stroke();
      const offset = (row % 2) * (bw * 0.5);
      for (let bx = p.x + offset; bx < p.x + p.w; bx += bw) {
        if (bx <= p.x) continue;
        ctx.beginPath();
        ctx.moveTo(bx, ry);
        ctx.lineTo(bx, Math.min(p.y + drawH, ry + bh));
        ctx.stroke();
      }
    }

    ctx.fillStyle = colors.top;
    ctx.fillRect(p.x, p.y, p.w, 6);
    ctx.restore();
  }

  private drawWarpPipe(
    ctx: CanvasRenderingContext2D,
    pipe: WarpPipe,
    timeSec: number,
    playerStandingOnEntry: boolean
  ): void {
    const scheme =
      pipe.colorScheme === 'gold'
        ? { dark: '#92400e', mid: '#f59e0b', light: '#fde68a', rim: '#78350f' }
        : pipe.colorScheme === 'violet'
        ? { dark: '#5b21b6', mid: '#8b5cf6', light: '#ddd6fe', rim: '#4c1d95' }
        : { dark: '#15803d', mid: '#22c55e', light: '#bbf7d0', rim: '#14532d' };

    const rimH = 16;
    const rimPad = 5;
    const bodyX = pipe.x + 3;
    const bodyW = pipe.w - 6;

    ctx.save();

    // Cylindrical pipe body
    ctx.fillStyle = scheme.mid;
    ctx.fillRect(bodyX, pipe.y + rimH, bodyW, Math.max(8, pipe.h - rimH));
    ctx.fillStyle = scheme.light;
    ctx.fillRect(bodyX + 5, pipe.y + rimH, Math.max(6, bodyW * 0.22), Math.max(8, pipe.h - rimH));
    ctx.fillStyle = scheme.dark;
    ctx.fillRect(bodyX + bodyW - Math.max(8, bodyW * 0.26), pipe.y + rimH, Math.max(8, bodyW * 0.26), Math.max(8, pipe.h - rimH));
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(bodyX, pipe.y + rimH, bodyW, Math.max(8, pipe.h - rimH));

    // Flared Mario pipe lip
    const rx = pipe.x - rimPad;
    const rw = pipe.w + rimPad * 2;
    ctx.fillStyle = scheme.mid;
    ctx.beginPath();
    ctx.roundRect(rx, pipe.y, rw, rimH, 3);
    ctx.fill();
    ctx.fillStyle = scheme.light;
    ctx.fillRect(rx + 6, pipe.y + 2, Math.max(8, rw * 0.22), rimH - 4);
    ctx.fillStyle = scheme.dark;
    ctx.fillRect(rx + rw - Math.max(10, rw * 0.25), pipe.y + 2, Math.max(10, rw * 0.25), rimH - 4);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(rx, pipe.y, rw, rimH, 3);
    ctx.stroke();

    // Inner dark portal throat
    ctx.fillStyle = '#020617';
    ctx.fillRect(rx + 8, pipe.y + 2, rw - 16, 4);

    // Floating indicator badge on Entry / Exit pipes
    if (pipe.kind === 'entry' || pipe.kind === 'exit') {
      const bob = Math.sin(timeSec * 4.5) * 4;
      const cx = pipe.x + pipe.w * 0.5;
      const by = pipe.y - 24 + bob;
      const label = pipe.kind === 'entry' ? (playerStandingOnEntry ? 'PRESS ↓' : '↓ BONUS') : 'EXIT ▲';

      ctx.fillStyle = pipe.kind === 'entry' ? '#064e3b' : '#78350f';
      ctx.beginPath();
      ctx.roundRect(cx - 28, by - 10, 56, 18, 6);
      ctx.fill();
      ctx.strokeStyle = pipe.kind === 'entry' ? '#34d399' : '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, by - 0.5);
    }

    ctx.restore();
  }

  private drawCheckpoint(
    ctx: CanvasRenderingContext2D,
    x: number,
    floorY: number,
    reached: boolean,
    timeSec: number
  ): void {
    const poleH = 66;
    const topY = floorY - poleH;
    ctx.save();

    // Stone base pedestal
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - 9, floorY - 8, 18, 8);

    // Pole
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(x - 1.5, topY, 3, poleH - 6);

    // Finial orb
    ctx.fillStyle = reached ? '#fbbf24' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(x, topY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Waving flag
    const wave = reached ? Math.sin(timeSec * 7) * 3 : Math.sin(timeSec * 2.5) * 1.2;
    ctx.fillStyle = reached ? '#10b981' : '#e11d48';
    ctx.beginPath();
    ctx.moveTo(x + 2, topY + 6);
    ctx.lineTo(x + 28, topY + 13 + wave);
    ctx.lineTo(x + 2, topY + 23);
    ctx.closePath();
    ctx.fill();

    if (reached) {
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SAVED', x + 2, topY - 8);
    }

    ctx.restore();
  }

  private drawChapterBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    offsetY: number,
    stage: StageData,
    cameraX: number,
    timeSec: number,
    dt: number,
    lightning: LightningState,
    qualityScale: number
  ): void {
    const chapter = stage.biome;
    const baseSkylineY = offsetY + GROUND_Y + 55;
    const flashPower =
      chapter.hasLightning && lightning.flash > 0.01
        ? lightning.age < 0.07
          ? 1
          : lightning.age < 0.13
          ? 0.42
          : lightning.age < 0.21
          ? 0.9
          : lightning.flash
        : 0;

    if (flashPower > 0.02) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(0.16 * flashPower).toFixed(2)})`;
      ctx.fillRect(0, 0, w, baseSkylineY);
    }

    // Baked cloud sprites
    if (this.cloudSprites.length > 0) {
      for (let i = 0; i < this.clouds.length; i++) {
        const c = this.clouds[i];
        const worldOffset = (c.x + timeSec * c.speed - cameraX * 0.06) % SKYLINE_TILE_W;
        const cx = worldOffset < -180 ? worldOffset + SKYLINE_TILE_W : worldOffset;
        if (cx > w + 180) continue;
        const sprite = this.cloudSprites[c.spriteIdx];
        const cy = c.y + offsetY * 0.35;
        ctx.drawImage(sprite, cx, cy, sprite.width * c.scale, sprite.height * c.scale);
      }
    }

    // Far parallax tile
    this.drawTileLayer(ctx, this.farTileCanvas, w, h, baseSkylineY, cameraX * 0.12, chapter.parallaxFar);

    // Cloud lightning bolt (Chapters 1 & 5)
    if (flashPower > 0.06) {
      this.drawLightningBolt(ctx, w, offsetY, baseSkylineY, lightning, flashPower);
    }

    // Mid parallax tile
    this.drawTileLayer(ctx, this.midTileCanvas, w, h, baseSkylineY + 12, cameraX * 0.24, chapter.parallaxNear);

    // Chapter 1 construction crane props & rooftop beacons
    if (chapter.id === 'city_rain') {
      const pNear = -((cameraX * 0.36) % 480);
      ctx.fillStyle = '#181424';
      ctx.strokeStyle = '#181424';
      for (let x = pNear - 480; x < w + 480; x += 480) {
        ctx.fillRect(x + 70, baseSkylineY - 295, 11, 340);
        ctx.fillRect(x + 26, baseSkylineY - 282, 200, 8);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 76, baseSkylineY - 310);
        ctx.lineTo(x + 210, baseSkylineY - 278);
        ctx.moveTo(x + 185, baseSkylineY - 274);
        ctx.lineTo(x + 185, baseSkylineY - 228);
        ctx.stroke();
      }
      const scrollX = cameraX * 0.24;
      const startTile = Math.floor(scrollX / SKYLINE_TILE_W) * SKYLINE_TILE_W;
      const drawTop = baseSkylineY + 12 - VIRTUAL_HEIGHT;
      for (const tx of [startTile - scrollX, startTile + SKYLINE_TILE_W - scrollX]) {
        for (let i = 0; i < this.roofProps.length; i++) {
          const rp = this.roofProps[i];
          const rx = rp.x + tx;
          if (rx < -10 || rx > w + 10) continue;
          const pulse = 0.45 + 0.55 * Math.sin(timeSec * 3.2 + rp.phase);
          ctx.fillStyle = `rgba(248, 113, 113, ${pulse.toFixed(2)})`;
          ctx.fillRect(rx - 2, drawTop + rp.topY - 2, 4, 4);
        }
      }
    }

    // Lightweight rectangular ambient motes (no arc tessellation overhead)
    const moteLimit = Math.max(8, Math.round(this.motes.length * qualityScale));
    ctx.fillStyle = chapter.particleColor;
    for (let i = 0; i < moteLimit; i++) {
      const m = this.motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 0) m.x += w;
      if (m.x > w) m.x -= w;
      if (m.y < 0) m.y += h;
      if (m.y > h) m.y -= h;
      ctx.globalAlpha = m.alpha;
      ctx.fillRect(m.x, m.y, m.size, m.size);
    }
    ctx.globalAlpha = 1;
  }

  private drawTileLayer(
    ctx: CanvasRenderingContext2D,
    tileCanvas: HTMLCanvasElement | null,
    viewW: number,
    viewH: number,
    baseY: number,
    scrollX: number,
    skirtColor: string
  ): void {
    if (!tileCanvas) return;
    const startTile = Math.floor(scrollX / SKYLINE_TILE_W) * SKYLINE_TILE_W;
    const drawTop = baseY - VIRTUAL_HEIGHT;

    for (const tileX of [startTile - SKYLINE_TILE_W, startTile, startTile + SKYLINE_TILE_W]) {
      const tx = tileX - scrollX;
      if (tx + SKYLINE_TILE_W < -20 || tx > viewW + 20) continue;
      ctx.drawImage(tileCanvas, tx, drawTop);
      if (drawTop + VIRTUAL_HEIGHT < viewH) {
        ctx.fillStyle = skirtColor;
        ctx.fillRect(tx, drawTop + VIRTUAL_HEIGHT, SKYLINE_TILE_W, viewH - (drawTop + VIRTUAL_HEIGHT) + 12);
      }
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
    const startY = Math.max(46, 68 + offsetY * 0.35);
    const endY = Math.max(startY + 135, baseSkylineY - 28);
    const segs = 8;
    const stepY = (endY - startY) / segs;

    const pts: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let curX = startX;
    for (let i = 1; i <= segs; i++) {
      curX += rng.range(-24, 24);
      pts.push({ x: curX, y: startY + i * stepY });
    }
    const f1 = pts[Math.min(3, pts.length - 1)];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.moveTo(f1.x, f1.y);
      ctx.lineTo(f1.x - 22, f1.y + stepY * 1.1);
      ctx.lineTo(f1.x - 34, f1.y + stepY * 2.2);
    };

    ctx.strokeStyle = `rgba(125, 211, 252, ${(0.45 * flashPower).toFixed(2)})`;
    ctx.lineWidth = 6;
    trace();
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.95 * flashPower).toFixed(2)})`;
    ctx.lineWidth = 2;
    trace();
    ctx.stroke();
    ctx.restore();
  }

  private drawWeather(
    ctx: CanvasRenderingContext2D,
    w: number,
    stage: StageData,
    cameraX: number,
    timeSec: number,
    dt: number,
    qualityScale: number
  ): void {
    const chapter = stage.biome;
    const isNarrow = w < 680;
    const baseCount = isNarrow ? Math.round(chapter.weatherCount * 0.68) : chapter.weatherCount;
    const count = Math.min(this.weatherDrops.length, Math.max(12, Math.round(baseCount * qualityScale)));

    if (chapter.weatherKind === 'rain') {
      const slant = -0.22;
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        d.x += d.speed * slant * dt;
        d.y += d.speed * dt;
        if (d.y > VIRTUAL_HEIGHT + 40 || d.x < -30) {
          d.x = Math.random() * (w + 160);
          d.y = -20 - Math.random() * 40;
        }
      }
      // Localized passing rain showers: some city stretches are clear, some sections pour rain
      ctx.save();
      ctx.strokeStyle = chapter.weatherColor;
      ctx.lineWidth = 1.35;
      ctx.globalAlpha = 0.66;
      ctx.beginPath();
      let visibleDrops = 0;
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        const worldDropX = d.x + cameraX * 0.85;
        // Two overlapping slow-drifting storm cells so rain starts and stops naturally across the stage
        const stormBand =
          0.5 * Math.sin(worldDropX * 0.0052 - timeSec * 0.42) +
          0.5 * Math.sin(worldDropX * 0.0024 + timeSec * 0.28);
        if (stormBand < 0.08) continue;
        visibleDrops++;
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.len * slant, d.y + d.len);
      }
      if (visibleDrops > 0) {
        ctx.stroke();
      }
      ctx.restore();
    } else if (chapter.weatherKind === 'wind_leaves' || chapter.weatherKind === 'sandstorm') {
      // Horizontal wind & desert sand streaks
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        d.x += d.speed * dt;
        d.y += (chapter.weatherKind === 'sandstorm' ? 28 : 16) * dt;
        if (d.x > w + 40) {
          d.x = -30 - Math.random() * 60;
          d.y = Math.random() * VIRTUAL_HEIGHT;
        }
        if (d.y > VIRTUAL_HEIGHT + 20) d.y = -10;
      }
      ctx.save();
      ctx.strokeStyle = chapter.weatherColor;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.len * 1.4, d.y + 2);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      // Snow, volcanic embers, or space stardust using ultra-fast fillRect
      const upward = chapter.weatherKind === 'embers';
      ctx.save();
      ctx.fillStyle = chapter.weatherColor;
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        d.y += (upward ? -d.speed : d.speed) * dt;
        d.x += Math.sin(d.y * 0.03 + i) * 18 * dt;
        if (upward && d.y < -15) {
          d.y = VIRTUAL_HEIGHT + 20;
          d.x = Math.random() * w;
        } else if (!upward && d.y > VIRTUAL_HEIGHT + 25) {
          d.y = -15;
          d.x = Math.random() * w;
        }
        const sz = d.depth === 1 ? 3 : 2;
        ctx.fillRect(d.x, d.y, sz, sz);
      }
      ctx.restore();
    }
  }

  private drawWindZone(ctx: CanvasRenderingContext2D, wz: WindZone, timeSec: number): void {
    ctx.save();
    ctx.fillStyle = wz.forceX >= 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(254, 240, 138, 0.14)';
    ctx.fillRect(wz.x, wz.y, wz.w, wz.h);

    const dir = wz.forceX >= 0 ? 1 : -1;
    const speed = 220;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const rows = Math.max(3, Math.floor(wz.h / 48));
    for (let r = 0; r < rows; r++) {
      const y = wz.y + ((r + 0.5) / rows) * wz.h;
      const offset = ((timeSec * speed + r * 55) % Math.max(40, wz.w - 36));
      const sx = dir === 1 ? wz.x + offset : wz.x + wz.w - offset;
      const ex = sx + dir * 28;
      ctx.moveTo(sx, y);
      ctx.lineTo(ex, y + (wz.forceY < -40 ? -6 : 0));
      ctx.lineTo(ex - dir * 6, y - 5);
      ctx.moveTo(ex, y + (wz.forceY < -40 ? -6 : 0));
      ctx.lineTo(ex - dir * 6, y + 4);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawGravityZone(ctx: CanvasRenderingContext2D, gz: GravityZone, timeSec: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fillRect(gz.x, gz.y, gz.w, gz.h);
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gz.x, gz.y, gz.w, gz.h);

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.6)';
    ctx.lineWidth = 2;
    const cols = Math.max(2, Math.floor(gz.w / 85));
    ctx.beginPath();
    for (let c = 0; c < cols; c++) {
      const cx = gz.x + ((c + 0.5) / cols) * gz.w;
      for (let r = 0; r < 3; r++) {
        const yOff = (timeSec * 55 + r * 95) % (gz.h - 30);
        const cy = gz.y + gz.h - 15 - yOff;
        ctx.moveTo(cx - 8, cy + 5);
        ctx.lineTo(cx, cy - 4);
        ctx.lineTo(cx + 8, cy + 5);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private getGrassPalette(chapterId: ChapterId): {
    roofDeck: string;
    roofLip: string;
    bladeDark: string;
    bladeBright: string;
  } {
    switch (chapterId) {
      case 'desert_sands':
        return {
          roofDeck: '#a16207',
          roofLip: '#ca8a04',
          bladeDark: '#854d0e',
          bladeBright: '#facc15',
        };
      case 'glacier_ice':
        return {
          roofDeck: '#0f766e',
          roofLip: '#14b8a6',
          bladeDark: '#115e59',
          bladeBright: '#5eead4',
        };
      case 'volcano_lava':
        return {
          roofDeck: '#3f3f46',
          roofLip: '#52525b',
          bladeDark: '#27272a',
          bladeBright: '#fb923c',
        };
      case 'orbital_space':
        return {
          roofDeck: '#047857',
          roofLip: '#10b981',
          bladeDark: '#065f46',
          bladeBright: '#6ee7b7',
        };
      case 'alpine_wind':
        return {
          roofDeck: '#15803d',
          roofLip: '#22c55e',
          bladeDark: '#166534',
          bladeBright: '#86efac',
        };
      case 'city_rain':
      default:
        return {
          roofDeck: '#15803d',
          roofLip: '#22c55e',
          bladeDark: '#166534',
          bladeBright: '#4ade80',
        };
    }
  }

  private drawWavingGrassField(
    ctx: CanvasRenderingContext2D,
    spans: ReadonlyArray<{ x: number; y: number; w: number }>,
    stage: StageData,
    timeSec: number,
    qualityScale: number
  ): void {
    const pal = this.getGrassPalette(stage.biome.id);
    const pitch = qualityScale < 0.8 ? 9 : 6.5;
    const isWindy = stage.biome.id === 'alpine_wind' || stage.biome.id === 'desert_sands';
    const windSpeed = isWindy ? 5.2 : 3.4;
    const swayAmp = isWindy ? 5.2 : 3.4;

    ctx.save();
    ctx.lineCap = 'round';

    // Back darker grass layer across the 3D rooftop terrace depth
    ctx.strokeStyle = pal.bladeDark;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    for (let s = 0; s < spans.length; s++) {
      const sp = spans[s];
      const baseY = sp.y - 3;
      for (let gx = sp.x + 8; gx < sp.x + sp.w + 6; gx += pitch * 1.35) {
        const wave = Math.sin(timeSec * windSpeed + gx * 0.085) * swayAmp;
        const h = 7 + ((Math.floor(gx * 0.37) % 3) * 1.6);
        ctx.moveTo(gx, baseY);
        ctx.lineTo(gx + wave, baseY - h);
      }
    }
    ctx.stroke();

    // Front bright sunlit grass blades along the front parapet lip
    ctx.strokeStyle = pal.bladeBright;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let s = 0; s < spans.length; s++) {
      const sp = spans[s];
      const baseY = sp.y + 1;
      for (let gx = sp.x + 3; gx < sp.x + sp.w - 3; gx += pitch) {
        const wave =
          Math.sin(timeSec * windSpeed + gx * 0.092) * swayAmp +
          Math.sin(timeSec * 2.1 + gx * 0.03) * 1.2;
        const h = 6.5 + ((Math.floor(gx * 0.53) % 4) * 1.45);
        ctx.moveTo(gx, baseY);
        ctx.lineTo(gx + wave, baseY - h);
      }
    }
    ctx.stroke();

    ctx.restore();
  }

  private drawPlatform25D(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    stage: StageData,
    timeSec: number,
    trapRadar: boolean,
    groundSkirtBottom: number
  ): void {
    const chapter = stage.biome;
    const jitterX = p.triggered && !p.fallen ? (Math.random() - 0.5) * 6 : 0;
    const x = p.x + jitterX;
    const y = p.y + (p.bumpOffset ?? 0);
    const isGroundSkirt =
      p.kind !== 'fake_floor' &&
      p.kind !== 'quicksand' &&
      p.kind !== 'mystery' &&
      p.kind !== 'brick' &&
      p.origY + p.h >= VIRTUAL_HEIGHT - 2;
    const drawH = isGroundSkirt ? Math.max(p.h, groundSkirtBottom - p.origY) : p.h;

    ctx.save();

    // Mario-style 3D ? Mystery Block
    if (p.kind === 'mystery') {
      const d3 = 6;
      if (!p.used && this.warmGlowSprite) {
        ctx.drawImage(this.warmGlowSprite, x + p.w * 0.5 - 32, y + p.h * 0.5 - 32, 64, 64);
      }
      // 3D top deck
      ctx.fillStyle = p.used ? '#64748b' : '#fde047';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + d3, y - d3);
      ctx.lineTo(x + p.w + d3, y - d3);
      ctx.lineTo(x + p.w, y);
      ctx.closePath();
      ctx.fill();
      // 3D shaded right wall
      ctx.fillStyle = p.used ? '#334155' : '#b45309';
      ctx.beginPath();
      ctx.moveTo(x + p.w, y);
      ctx.lineTo(x + p.w + d3, y - d3);
      ctx.lineTo(x + p.w + d3, y + p.h - d3);
      ctx.lineTo(x + p.w, y + p.h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = p.used ? '#475569' : '#d97706';
      ctx.fillRect(x, y, p.w, p.h);
      ctx.fillStyle = p.used ? '#64748b' : '#fbbf24';
      ctx.fillRect(x + 2, y + 2, p.w - 4, p.h - 6);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.75;
      ctx.strokeRect(x, y, p.w, p.h);
      // Corner rivets
      ctx.fillStyle = p.used ? '#334155' : '#92400e';
      ctx.fillRect(x + 4, y + 4, 3, 3);
      ctx.fillRect(x + p.w - 7, y + 4, 3, 3);
      ctx.fillRect(x + 4, y + p.h - 7, 3, 3);
      ctx.fillRect(x + p.w - 7, y + p.h - 7, 3, 3);
      if (!p.used) {
        ctx.fillStyle = p.mysteryReward === 'mushroom' ? '#ecfdf5' : '#fffbeb';
        ctx.font = '800 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x + p.w * 0.5, y + p.h * 0.5 + 1);
      }
      ctx.restore();
      return;
    }

    // Mario-style 3D Destructible Brick Block
    if (p.kind === 'brick') {
      const d3 = 6;
      // 3D top face
      ctx.fillStyle = '#fdba74';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + d3, y - d3);
      ctx.lineTo(x + p.w + d3, y - d3);
      ctx.lineTo(x + p.w, y);
      ctx.closePath();
      ctx.fill();
      // 3D right wall
      ctx.fillStyle = '#7c2d12';
      ctx.beginPath();
      ctx.moveTo(x + p.w, y);
      ctx.lineTo(x + p.w + d3, y - d3);
      ctx.lineTo(x + p.w + d3, y + p.h - d3);
      ctx.lineTo(x + p.w, y + p.h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#c2410c';
      ctx.fillRect(x, y, p.w, p.h);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(x + 2, y + 2, p.w - 4, p.h - 4);
      // Classic brick mortar seams
      ctx.fillStyle = '#431407';
      const midY = y + Math.round(p.h * 0.5);
      ctx.fillRect(x, midY - 1, p.w, 2);
      ctx.fillRect(x + Math.round(p.w * 0.5) - 1, y, 2, Math.round(p.h * 0.5));
      ctx.fillRect(x + Math.round(p.w * 0.25) - 1, midY, 2, Math.round(p.h * 0.5));
      ctx.fillRect(x + Math.round(p.w * 0.75) - 1, midY, 2, Math.round(p.h * 0.5));
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x, y, p.w, p.h);
      ctx.restore();
      return;
    }

    // Quicksand pit rendering
    if (p.kind === 'quicksand') {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(x, y, p.w, p.h);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(x, y, p.w, Math.min(28, p.h * 0.45));

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const waveShift = (timeSec * 22) % 24;
      for (let wx = x + 6; wx < x + p.w - 14; wx += 24) {
        const wy = y + 8 + Math.sin((wx + waveShift) * 0.14) * 2.5;
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + 12, wy + 1);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'fake_floor') {
      ctx.globalAlpha = trapRadar ? 0.65 : 0.94;
    }

    const dx3D = isGroundSkirt ? 14 : 10;
    const dy3D = isGroundSkirt ? 10 : 7;
    const hasGrassRoof =
      p.kind === 'solid' || p.kind === 'trapdoor' || p.kind === 'crumble' || p.kind === 'moving';
    const grassPal = this.getGrassPalette(chapter.id);

    // 3D Shaded Right Architectural Wall (receding back & up-right in true 3D oblique perspective)
    ctx.fillStyle = chapter.platformSide;
    ctx.beginPath();
    ctx.moveTo(x + p.w, y);
    ctx.lineTo(x + p.w + dx3D, y - dy3D);
    ctx.lineTo(x + p.w + dx3D, y + drawH - dy3D);
    ctx.lineTo(x + p.w, y + drawH);
    ctx.closePath();
    ctx.fill();

    // Subtle glass strip on 3D side wall for tall modern buildings
    if (drawH > 72 && p.kind !== 'ice' && p.kind !== 'bounce') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      for (let sy = y + 20; sy < Math.min(y + drawH - 20, VIRTUAL_HEIGHT); sy += 42) {
        ctx.beginPath();
        ctx.moveTo(x + p.w + 3, sy);
        ctx.lineTo(x + p.w + dx3D - 3, sy - dy3D * 0.72);
        ctx.lineTo(x + p.w + dx3D - 3, sy + 18 - dy3D * 0.72);
        ctx.lineTo(x + p.w + 3, sy + 18);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Front Building Facade
    if (p.kind === 'ice') {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(x, y, p.w, drawH);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(x, y, p.w, Math.min(drawH * 0.5, 40));
    } else if (p.kind === 'bounce') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, y, p.w, drawH);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x, y, p.w, Math.min(drawH * 0.55, 36));
    } else {
      // Sleek modern steel & architectural facade base
      ctx.fillStyle = chapter.id === 'city_rain' ? '#334155' : chapter.platformFront;
      ctx.fillRect(x, y, p.w, drawH);

      if (drawH > 60) {
        ctx.fillStyle = chapter.platformSide;
        ctx.globalAlpha = 0.34;
        ctx.fillRect(x, y + Math.min(95, drawH * 0.48), p.w, drawH - Math.min(95, drawH * 0.48));
        ctx.globalAlpha = p.kind === 'fake_floor' ? (trapRadar ? 0.65 : 0.94) : 1;
      }

      if (this.groundPattern && drawH >= 52 && p.kind !== 'fake_floor') {
        ctx.fillStyle = this.groundPattern;
        ctx.fillRect(x, y + 10, p.w, drawH - 10);
      }

      // Architectural concrete/steel corner pilasters + top cornice beam
      if (p.w >= 48) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.fillRect(x, y + 8, 5, drawH - 8);
        ctx.fillRect(x + p.w - 5, y + 8, 5, drawH - 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fillRect(x, y + 9, p.w, 4);
      }

      // Sleek cantilevered glass balcony / beam trim on floating sky-decks
      if (!isGroundSkirt && p.kind === 'solid') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.fillRect(x + 8, y + 11, Math.max(8, p.w - 16), Math.max(4, drawH - 16));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.fillRect(x + 4, y + drawH - 4, Math.max(6, p.w - 8), 3);
      }
    }

    // 3D Perspective Top Roof Plane (Grass Field on modern buildings, Ice/Spring cap on special pads)
    const roofColor =
      p.kind === 'ice'
        ? '#bae6fd'
        : p.kind === 'bounce'
        ? '#059669'
        : hasGrassRoof
        ? grassPal.roofDeck
        : chapter.platformTop;

    ctx.fillStyle = roofColor;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx3D, y - dy3D);
    ctx.lineTo(x + p.w + dx3D, y - dy3D);
    ctx.lineTo(x + p.w, y);
    ctx.closePath();
    ctx.fill();

    // Subtle 3D roof grass texture stripes for depth
    if (hasGrassRoof) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.moveTo(x + 4, y - 2);
      ctx.lineTo(x + dx3D, y - dy3D + 2);
      ctx.lineTo(x + p.w + dx3D - 4, y - dy3D + 2);
      ctx.lineTo(x + p.w - 4, y - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Front Roof Parapet / Lush Green Grass Overhang Lip
    const lipColor =
      p.kind === 'ice'
        ? '#e0f2fe'
        : p.kind === 'bounce'
        ? '#10b981'
        : hasGrassRoof
        ? grassPal.roofLip
        : chapter.platformTop;
    ctx.fillStyle = lipColor;
    ctx.fillRect(x, y, p.w, 8);
    ctx.fillStyle = hasGrassRoof ? 'rgba(187, 247, 208, 0.48)' : 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(x, y, p.w, 2);

    if (hasGrassRoof && p.w >= 24) {
      ctx.fillStyle = grassPal.roofDeck;
      for (let gx = x + 6; gx < x + p.w - 10; gx += 18) {
        ctx.fillRect(gx, y + 7, 8, 4);
      }
    }

    if (!isGroundSkirt) {
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x, y, p.w, drawH);
    }

    if (p.kind === 'ice') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      for (let sx = x + 14; sx < x + p.w - 20; sx += 46) {
        ctx.fillRect(sx, y + 10, 12, Math.min(18, drawH - 14));
      }
    } else if (chapter.id === 'orbital_space' && p.kind === 'solid' && !isGroundSkirt) {
      // Sleek glowing energy rail under floating space decks
      ctx.fillStyle = 'rgba(129, 140, 248, 0.72)';
      ctx.fillRect(x + 8, y + drawH - 5, Math.max(8, p.w - 16), 3);
    } else if (p.kind === 'bounce') {
      const coilW = Math.min(p.w - 16, 68);
      const coilX = x + (p.w - coilW) * 0.5;
      const bounceLift = p.triggered ? Math.sin(timeSec * 30) * 3 : 0;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(coilX, y - 6 + bounceLift, coilW, 7);
    } else if (p.kind === 'trapdoor') {
      // Subtle architectural trapdoor warning seams
      ctx.fillStyle = p.triggered ? 'rgba(248, 113, 113, 0.75)' : 'rgba(251, 191, 36, 0.35)';
      ctx.fillRect(x + 2, y + 10, 4, 4);
      ctx.fillRect(x + p.w - 6, y + 10, 4, 4);
      if (p.triggered) {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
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

    ctx.restore();
  }

  private drawHazard(ctx: CanvasRenderingContext2D, h: Hazard, stage: StageData, timeSec: number): void {
    if (h.kind === 'sawblade') {
      const cx = h.x + h.w * 0.5;
      const cy = h.y + h.h * 0.5;
      const r = h.w * 0.5;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeSec * 5.8 + h.angle);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const rad = i % 2 === 0 ? r : r * 0.68;
        const a = (i / 20) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = stage.biome.hazardGlow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (h.kind === 'geyser') {
      const ventY = h.y + h.h;
      // Basalt magma vent mouth
      ctx.fillStyle = '#292524';
      ctx.fillRect(h.x - 4, ventY - 8, h.w + 8, 10);
      ctx.fillStyle = h.extendProgress > 0.02 ? '#fb923c' : '#7c2d12';
      ctx.fillRect(h.x + 2, ventY - 6, h.w - 4, 5);

      if (h.extendProgress > 0.02) {
        const flameH = h.h * h.extendProgress;
        const topY = ventY - flameH;
        const flicker = Math.sin(timeSec * 28 + h.x) * 3;
        ctx.fillStyle = h.active ? 'rgba(249, 115, 22, 0.88)' : 'rgba(251, 146, 60, 0.45)';
        ctx.fillRect(h.x + flicker * 0.3, topY, h.w, flameH);
        if (h.active) {
          ctx.fillStyle = 'rgba(254, 240, 138, 0.86)';
          ctx.fillRect(h.x + 7 + flicker * 0.5, topY + 6, Math.max(6, h.w - 14), Math.max(8, flameH - 10));
        }
      }
      return;
    }

    if (h.kind === 'icicle') {
      const count = 2;
      const sw = h.w / count;
      ctx.save();
      for (let i = 0; i < count; i++) {
        const sx = h.x + i * sw;
        const tipX = sx + sw * 0.5;
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(sx, h.y);
        ctx.lineTo(tipX, h.y + h.h);
        ctx.lineTo(sx + sw, h.y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#f0f9ff';
        ctx.beginPath();
        ctx.moveTo(sx + 1, h.y);
        ctx.lineTo(tipX, h.y + h.h);
        ctx.lineTo(tipX, h.y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Standard spikes, pop_spike, ceiling_spike
    const progress = h.extendProgress;
    if (progress <= 0.02) {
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

      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(sx, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX, baseY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(tipX, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(sx + sw, baseY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = stage.biome.hazardGlow;
      ctx.beginPath();
      const midY = h.dir === 'down' ? h.y + spikeH * 0.65 : baseY - spikeH * 0.65;
      ctx.moveTo(sx + sw * 0.34, midY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(sx + sw * 0.66, midY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCoin(ctx: CanvasRenderingContext2D, coin: Coin, timeSec: number): void {
    const bob = coin.popTimer ? 0 : Math.sin(timeSec * 4.5 + coin.phase) * 3;
    const cy = coin.y + bob;
    const spin = Math.max(0.24, Math.abs(Math.cos(timeSec * 5 + coin.phase)));
    const rx = 8 * spin;
    const ry = 9.5;

    if (this.warmGlowSprite) {
      ctx.drawImage(this.warmGlowSprite, coin.x - 18, cy - 18, 36, 36);
    }

    ctx.save();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(coin.x, cy, rx + 1.5, ry + 1, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.ellipse(coin.x, cy, rx, ry - 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (spin > 0.45) {
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(coin.x - 1, cy - 5, 2, 10);
    }
    ctx.restore();
  }

  private drawPowerUp(ctx: CanvasRenderingContext2D, item: PowerUpItem, timeSec: number): void {
    const cx = item.x + item.w * 0.5;
    const cy = item.y + item.h * 0.5;
    if (this.warmGlowSprite) {
      ctx.save();
      ctx.globalAlpha = 0.65 + Math.sin(timeSec * 6) * 0.15;
      ctx.drawImage(this.warmGlowSprite, cx - 22, cy - 22, 44, 44);
      ctx.restore();
    }

    ctx.save();
    // Cream stem
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.roundRect(item.x + 5, item.y + 11, item.w - 10, item.h - 11, 4);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Eyes on stem
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 3.5, item.y + 14, 2, 4);
    ctx.fillRect(cx + 1.5, item.y + 14, 2, 4);

    // Classic crimson mushroom cap with white spots
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(item.x, item.y, item.w, 14, [11, 11, 4, 4]);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, item.y + 6, 3.2, 0, Math.PI * 2);
    ctx.arc(item.x + 5, item.y + 9, 2.2, 0, Math.PI * 2);
    ctx.arc(item.x + item.w - 5, item.y + 9, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawPopups(ctx: CanvasRenderingContext2D, popups: readonly FloatingPopup[]): void {
    ctx.save();
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#020617';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  private drawCritter(
    ctx: CanvasRenderingContext2D,
    c: PatrolCritter,
    stage: StageData,
    timeSec: number
  ): void {
    ctx.save();
    if (c.squashed) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(c.x - 3, c.y + c.h - 7, c.w + 6, 7);
      ctx.restore();
      return;
    }

    if (c.critterKind === 'shell') {
      const isTucked = c.shellState === 'tucked' || c.shellState === 'sliding';
      const spinShift = c.shellState === 'sliding' ? Math.sin(timeSec * 36) * 3 : 0;

      if (isTucked) {
        // Classic Koopa Shell resting or spinning rapidly!
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.roundRect(c.x + 1, c.y + 5, c.w - 2, c.h - 5, [11, 11, 4, 4]);
        ctx.fill();
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.roundRect(c.x + 3, c.y + 7, c.w - 6, c.h - 10, [9, 9, 3, 3]);
        ctx.fill();
        // Shell ridge stripe
        ctx.fillStyle = '#dcfce7';
        ctx.fillRect(c.x + 1, c.y + c.h - 6, c.w - 2, 4);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(c.x + c.w * 0.5 - 3 + spinShift, c.y + 9, 6, 8);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(c.x + 1, c.y + 5, c.w - 2, c.h - 5, [11, 11, 4, 4]);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Upright Shell Trooper
      const wobble = Math.sin(timeSec * 12 + c.x * 0.1) * 2;
      const dir = c.vx >= 0 ? 1 : -1;
      // Shoes
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(c.x + 3 + wobble, c.y + c.h - 5, 7, 5);
      ctx.fillRect(c.x + c.w - 10 - wobble, c.y + c.h - 5, 7, 5);
      // Cream torso
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.roundRect(c.x + 4, c.y + 8, c.w - 8, c.h - 11, 4);
      ctx.fill();
      // Emerald shell back
      ctx.fillStyle = '#16a34a';
      ctx.beginPath();
      ctx.roundRect(dir === 1 ? c.x + 1 : c.x + 7, c.y + 4, c.w - 8, c.h - 9, 7);
      ctx.fill();
      ctx.strokeStyle = '#dcfce7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(dir === 1 ? c.x + 3 : c.x + 9, c.y + 7, c.w - 12, c.h - 15);
      // Head & eyes
      const headX = dir === 1 ? c.x + c.w - 12 : c.x + 2;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.roundRect(headX, c.y, 11, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(dir === 1 ? headX + 6 : headX + 2, c.y + 3, 2.5, 3.5);
      ctx.restore();
      return;
    }

    const wobble = Math.sin(timeSec * 12 + c.x * 0.1) * 2;
    const bodyColor =
      stage.chapterNumber === 4
        ? '#0284c7'
        : stage.chapterNumber === 5
        ? '#dc2626'
        : stage.chapterNumber === 6
        ? '#6366f1'
        : '#92400e';
    const capColor =
      stage.chapterNumber === 4
        ? '#38bdf8'
        : stage.chapterNumber === 5
        ? '#fb923c'
        : stage.chapterNumber === 6
        ? '#a5b4fc'
        : '#d97706';

    // Feet
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(c.x + 3 + wobble, c.y + c.h - 5, 7, 5);
    ctx.fillRect(c.x + c.w - 10 - wobble, c.y + c.h - 5, 7, 5);

    // Classic mushroom/beetle dome cap
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(c.x + 2, c.y + 8, c.w - 4, c.h - 11, 5);
    ctx.fill();

    ctx.fillStyle = capColor;
    ctx.beginPath();
    ctx.roundRect(c.x, c.y, c.w, 12, [9, 9, 4, 4]);
    ctx.fill();

    // Angry eyes
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(c.x + 5, c.y + 10, 5, 5);
    ctx.fillRect(c.x + c.w - 10, c.y + 10, 5, 5);
    ctx.fillStyle = '#0f172a';
    const look = c.vx >= 0 ? 2 : 0;
    ctx.fillRect(c.x + 6 + look, c.y + 12, 2.5, 2.5);
    ctx.fillRect(c.x + c.w - 9 + look, c.y + 12, 2.5, 2.5);

    ctx.restore();
  }

  private drawGoalDoor(ctx: CanvasRenderingContext2D, door: GoalDoor, stage: StageData, timeSec: number): void {
    const { x, y, w, h } = door;

    // Classic Mario-style flagpole beside the real exit door
    if (!door.isFake) {
      const poleX = x + w + 12;
      const poleTop = y - 28;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(poleX, poleTop, 3, h + 28);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(poleX + 1.5, poleTop, 4.5, 0, Math.PI * 2);
      ctx.fill();
      const wave = Math.sin(timeSec * 6) * 2;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(poleX + 3, poleTop + 5);
      ctx.lineTo(poleX + 23, poleTop + 11 + wave);
      ctx.lineTo(poleX + 3, poleTop + 19);
      ctx.closePath();
      ctx.fill();
      if (this.warmGlowSprite) {
        ctx.drawImage(this.warmGlowSprite, x + w * 0.5 - 48, y + h * 0.5 - 48, 96, 96);
      }
    }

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

    const sprite = door.isFake ? this.fakeDoorSprite : this.normalDoorSprite;
    if (sprite) {
      ctx.drawImage(sprite, x - 7, y - 7);
    } else {
      ctx.fillStyle = door.isFake ? '#e11d48' : '#10b981';
      ctx.fillRect(x, y, w, h);
    }

    if (door.runawayTriggered && door.runawayProgress < 1) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 11, y + 18, 6, 6);
      ctx.fillRect(x + w - 17, y + 18, 6, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 12, y + 20, 3, 3);
      ctx.fillRect(x + w - 16, y + 20, 3, 3);
    } else {
      const pulse = 0.75 + Math.sin(timeSec * 5) * 0.25;
      ctx.fillStyle = `rgba(254, 240, 138, ${pulse.toFixed(2)})`;
      ctx.fillRect(x + w - 13, y + h * 0.52, 6, 6);

      if (stage.stageInChapter === 1 && !door.isFake) {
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
    const blinkHide = Boolean(p.invulnBlinking) && Math.floor(timeSec * 18) % 2 === 1;
    const superScale = p.isSuper ? 1.15 : 1;

    if (p.scarfNodes.length >= 2) {
      ctx.save();
      if (blinkHide) ctx.globalAlpha = 0.35;
      ctx.strokeStyle = p.isSuper ? '#fbbf24' : '#ef4444';
      ctx.lineWidth = p.isSuper ? 7 : 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.scarfNodes[0].x, p.scarfNodes[0].y);
      for (let i = 1; i < p.scarfNodes.length; i++) {
        ctx.lineTo(p.scarfNodes[i].x, p.scarfNodes[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    const cx = p.x + PLAYER_W * 0.5;
    const anchorY = p.gravityDir === 1 ? p.y + PLAYER_H : p.y;

    ctx.save();
    if (blinkHide) ctx.globalAlpha = 0.38;
    ctx.translate(cx, anchorY);
    if (p.dead) {
      ctx.translate(0, -PLAYER_H * 0.5);
      ctx.rotate(p.deathAngle);
      ctx.translate(0, PLAYER_H * 0.5);
    }
    ctx.scale(p.scaleX * superScale, p.scaleY * p.gravityDir * superScale);

    if (p.isSuper && !p.dead) {
      const auraPulse = 0.22 + Math.sin(timeSec * 8) * 0.08;
      ctx.fillStyle = `rgba(251, 191, 36, ${auraPulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, -PLAYER_H * 0.5, 21, 0, Math.PI * 2);
      ctx.fill();
    }

    const w = PLAYER_W;
    const h = PLAYER_H;
    const stride = p.grounded && Math.abs(p.vx) > 15 ? Math.sin(p.walkDist * 0.14) * 5 : 0;

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.lineTo(-4 - stride, -1);
    ctx.moveTo(4, -9);
    ctx.lineTo(4 + stride, -1);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-w * 0.44, -h + 11, w * 0.88, h - 18, 5);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.42, -13, w * 0.84, 5);
    ctx.fillStyle = accentColor;
    ctx.fillRect(-3, -13, 6, 5);

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.roundRect(-w * 0.46, -h, w * 0.92, 16, 6);
    ctx.fill();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h - 2, w, 7, 4);
    ctx.fill();
    ctx.fillRect(p.facing === 1 ? 0 : -w * 0.62, -h + 2, w * 0.62, 3);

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
      const eyeR = p.panicked || p.inQuicksand ? 3.2 : 2.3;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -h + 10, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-4 + lookX * 1.3, -h + 10, 1.3, 0, Math.PI * 2);
      ctx.arc(4 + lookX * 1.3, -h + 10, 1.3, 0, Math.PI * 2);
      ctx.fill();

      if (p.panicked || p.inQuicksand) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(lookX - 1.5, -h + 13, 3, 3);
        const sweatDrop = (timeSec * 20) % 6;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-p.facing * 11, -h + 4 + sweatDrop, 3, 4);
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
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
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
    ctx.strokeStyle = `rgba(248, 113, 113, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText(label, x, Math.max(14, y - 7));
    ctx.restore();
  }
}
