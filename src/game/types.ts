export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type ChapterId =
  | 'city_rain'
  | 'alpine_wind'
  | 'desert_sands'
  | 'glacier_ice'
  | 'volcano_lava'
  | 'orbital_space';

export type BiomeId = ChapterId;

export type WeatherKind = 'rain' | 'wind_leaves' | 'sandstorm' | 'snow' | 'embers' | 'stars';

export interface ChapterConfig {
  chapterNumber: number; // 1..6
  id: ChapterId;
  name: string;
  tagline: string;
  stageCount: number; // 10 stages per chapter
  requiredStars: number; // total stars required to unlock this chapter
  signatureHurdles: string[];
  weatherKind: WeatherKind;
  hasLightning: boolean;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  parallaxFar: string;
  parallaxNear: string;
  platformTop: string;
  platformFront: string;
  platformSide: string;
  platformAccent: string;
  accentColor: string;
  particleColor: string;
  hazardGlow: string;
  cloudColor: string;
  cloudHighlight: string;
  weatherColor: string;
  weatherCount: number;
  buildingLitColor: string;
}

export type BiomeConfig = ChapterConfig;

export type PlatformKind =
  | 'solid'
  | 'trapdoor'
  | 'fake_floor'
  | 'ice'
  | 'bounce'
  | 'moving'
  | 'crumble'
  | 'quicksand'
  | 'mystery'
  | 'brick';

export interface Platform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatformKind;
  mysteryReward?: 'coin' | 'mushroom';
  // Trigger / runtime behavior params
  triggerDist?: number;
  triggerOnStep?: boolean;
  fallDelay?: number;
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  bounceForce?: number;
  // Runtime mutable state (reset on respawn)
  origX: number;
  origY: number;
  triggered: boolean;
  triggerTimer: number;
  vy: number;
  vx: number;
  fallen: boolean;
  phase: number;
  used?: boolean;
  bumpOffset?: number;
}

export interface Coin {
  id: string;
  x: number;
  y: number;
  origY: number;
  collected: boolean;
  phase: number;
  vy?: number;
  popTimer?: number;
}

export interface PowerUpItem {
  id: string;
  kind: 'mushroom';
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  active: boolean;
  emergeTargetY?: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface PatrolCritter {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minX: number;
  maxX: number;
  vx: number;
  squashed: boolean;
  squashTimer: number;
  critterKind?: 'walker' | 'shell';
  shellState?: 'walk' | 'tucked' | 'sliding';
}

export type HazardKind =
  | 'spike'
  | 'ceiling_spike'
  | 'pop_spike'
  | 'sawblade'
  | 'icicle'
  | 'geyser'
  | 'pit_lava';

export interface Hazard {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: HazardKind;
  dir?: 'up' | 'down' | 'left' | 'right';
  triggerDist?: number;
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  cycleDuration?: number; // for timed geysers
  // Runtime mutable state
  origX: number;
  origY: number;
  triggered: boolean;
  triggerTimer: number;
  active: boolean;
  extendProgress: number; // 0 = hidden, 1 = extended
  angle: number;
  phase: number;
  landed?: boolean;
}

export interface GravityZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  gravityScale: number; // e.g., -1 for reverse gravity
}

export interface WindZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  forceX: number; // horizontal acceleration (px/s^2)
  forceY: number; // optional subtle updraft (px/s^2)
  pulsing?: boolean;
}

export interface GoalDoor {
  x: number;
  y: number;
  w: number;
  h: number;
  origX: number;
  origY: number;
  isRunaway: boolean;
  runawayTargetX?: number;
  runawayTargetY?: number;
  runawayTriggerDist?: number;
  runawayTriggered: boolean;
  runawayProgress: number;
  legPhase: number;
  isFake?: boolean;
}

export interface WarpPipe {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'entry' | 'exit' | 'decor';
  colorScheme?: 'emerald' | 'gold' | 'violet';
  destX?: number;
  destY?: number;
}

export type BonusTheme = 'crystal_cavern' | 'gold_vault' | 'starlight_bunker';

export interface BonusRoomData {
  theme: BonusTheme;
  title: string;
  worldWidth: number;
  spawn: { x: number; y: number };
  platforms: Platform[];
  coins: Coin[];
  critters: PatrolCritter[];
  pipes: WarpPipe[];
}

export interface StageData {
  stageNumber: number; // Global 1..60
  chapterNumber: number; // 1..6
  stageInChapter: number; // 1..10
  title: string;
  subtitle: string;
  biome: ChapterConfig;
  worldWidth: number;
  worldHeight: number;
  spawn: { x: number; y: number };
  checkpoint?: { x: number; y: number };
  platforms: Platform[];
  pipes: WarpPipe[];
  hazards: Hazard[];
  coins: Coin[];
  critters: PatrolCritter[];
  gravityZones: GravityZone[];
  windZones: WindZone[];
  goal: GoalDoor;
  fakeGoals: GoalDoor[];
  bonusRoom?: BonusRoomData;
  hasTrapPrank: boolean;
}

export interface StageRecord {
  deaths: number;
  stars: number; // 0 = not cleared, 1..3 = cleared rating
  bestTimeMs?: number;
}

export interface SaveData {
  currentStage: number;
  totalDeaths: number;
  muted: boolean;
  musicEnabled: boolean;
  soundEnabled: boolean;
  stageStats: Record<number, StageRecord>;
}

export interface ChapterProgress {
  chapter: ChapterConfig;
  unlocked: boolean;
  starsEarned: number;
  maxStars: number;
  stagesCleared: number;
  highestPlayableStage: number;
}

export interface HudSnapshot {
  gameState: GameState;
  stageNumber: number;
  chapterNumber: number;
  stageInChapter: number;
  stageCountInChapter: number;
  stageTitle: string;
  biomeName: string;
  biomeId: ChapterId;
  stageDeaths: number;
  totalDeaths: number;
  totalStars: number;
  coinsCollected: number;
  totalCoins: number;
  score: number;
  isSuper: boolean;
  elapsedMs: number;
  trapRadarActive: boolean;
  skipHighlighted: boolean;
  inBonusRoom: boolean;
  bonusRoomTitle: string | null;
  onEntryPipe: boolean;
  checkpointReached: boolean;
  nextChapterRequiredStars: number | null;
  lastClearStats: {
    stageNumber: number;
    timeMs: number;
    deathsOnStage: number;
    stars: number;
    isNewBest: boolean;
    interstitialPending: boolean;
  } | null;
}
