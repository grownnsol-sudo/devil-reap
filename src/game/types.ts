export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type BiomeId = 'construction' | 'factory' | 'cryo' | 'foundry' | 'orbital';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  stageRange: [number, number];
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
  particleType: 'dust' | 'steam' | 'snow' | 'ember' | 'star';
  hazardGlow: string;
  cloudColor: string;
  cloudHighlight: string;
  rainColor: string;
  rainCount: number;
  buildingLitColor: string;
}

export type PlatformKind =
  | 'solid'
  | 'trapdoor'
  | 'fake_floor'
  | 'ice'
  | 'bounce'
  | 'moving'
  | 'crumble';

export interface Platform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: PlatformKind;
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
}

export type HazardKind =
  | 'spike'
  | 'ceiling_spike'
  | 'pop_spike'
  | 'sawblade'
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
  // Runtime mutable state
  origX: number;
  origY: number;
  triggered: boolean;
  triggerTimer: number;
  active: boolean;
  extendProgress: number; // 0 = hidden, 1 = extended
  angle: number;
  phase: number;
}

export interface GravityZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  gravityScale: number; // e.g., -1 for reverse gravity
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

export interface StageData {
  stageNumber: number;
  title: string;
  subtitle: string;
  biome: BiomeConfig;
  worldWidth: number;
  worldHeight: number;
  spawn: { x: number; y: number };
  platforms: Platform[];
  hazards: Hazard[];
  gravityZones: GravityZone[];
  goal: GoalDoor;
  fakeGoals: GoalDoor[];
  hasTrapPrank: boolean;
}

export interface StageRecord {
  deaths: number;
  stars: number; // 0 = not cleared, 1..3 = cleared rating
  bestTimeMs?: number;
}

export interface SaveData {
  highestUnlocked: number;
  currentStage: number;
  totalDeaths: number;
  muted: boolean;
  stageStats: Record<number, StageRecord>;
}

export interface HudSnapshot {
  gameState: GameState;
  stageNumber: number;
  stageTitle: string;
  biomeName: string;
  biomeId: BiomeId;
  stageDeaths: number;
  totalDeaths: number;
  elapsedMs: number;
  trapRadarActive: boolean;
  skipHighlighted: boolean;
  highestUnlocked: number;
  lastClearStats: {
    stageNumber: number;
    timeMs: number;
    deathsOnStage: number;
    stars: number;
    isNewBest: boolean;
    interstitialPending: boolean;
  } | null;
}
