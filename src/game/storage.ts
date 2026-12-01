import { SaveData, StageRecord } from './types';

const STORAGE_KEY = 'devils_leap_save_v1';

export function createDefaultSaveData(): SaveData {
  return {
    highestUnlocked: 1,
    currentStage: 1,
    totalDeaths: 0,
    muted: false,
    stageStats: {},
  };
}

export function calculateStarRating(deathsOnStage: number): number {
  if (deathsOnStage <= 0) return 3;
  if (deathsOnStage <= 2) return 2;
  return 1;
}

export function loadSaveData(): SaveData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultSaveData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      highestUnlocked: Math.max(1, Math.min(500, Number(parsed.highestUnlocked) || 1)),
      currentStage: Math.max(1, Math.min(500, Number(parsed.currentStage) || 1)),
      totalDeaths: Math.max(0, Number(parsed.totalDeaths) || 0),
      muted: Boolean(parsed.muted),
      stageStats: parsed.stageStats && typeof parsed.stageStats === 'object' ? parsed.stageStats : {},
    };
  } catch {
    return createDefaultSaveData();
  }
}

export function persistSaveData(data: SaveData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function recordStageDeath(data: SaveData, stageNumber: number): SaveData {
  const existing: StageRecord = data.stageStats[stageNumber] ?? { deaths: 0, stars: 0 };
  const next: SaveData = {
    ...data,
    totalDeaths: data.totalDeaths + 1,
    stageStats: {
      ...data.stageStats,
      [stageNumber]: {
        ...existing,
        deaths: existing.deaths + 1,
      },
    },
  };
  persistSaveData(next);
  return next;
}

export function recordStageClear(
  data: SaveData,
  stageNumber: number,
  deathsThisRun: number,
  timeMs: number
): { save: SaveData; stars: number; isNewBest: boolean } {
  const existing: StageRecord = data.stageStats[stageNumber] ?? { deaths: 0, stars: 0 };
  const earnedStars = calculateStarRating(deathsThisRun);
  const stars = Math.max(existing.stars, earnedStars);
  const isNewBest = existing.bestTimeMs === undefined || timeMs < existing.bestTimeMs;
  const bestTimeMs = isNewBest ? timeMs : existing.bestTimeMs;

  const nextUnlocked = Math.min(500, Math.max(data.highestUnlocked, stageNumber + 1));

  const next: SaveData = {
    ...data,
    highestUnlocked: nextUnlocked,
    currentStage: Math.min(500, stageNumber + 1),
    stageStats: {
      ...data.stageStats,
      [stageNumber]: {
        deaths: existing.deaths,
        stars,
        bestTimeMs,
      },
    },
  };
  persistSaveData(next);
  return { save: next, stars: earnedStars, isNewBest };
}

export function unlockNextViaSkip(data: SaveData, stageNumber: number): SaveData {
  const nextUnlocked = Math.min(500, Math.max(data.highestUnlocked, stageNumber + 1));
  const next: SaveData = {
    ...data,
    highestUnlocked: nextUnlocked,
    currentStage: Math.min(500, stageNumber + 1),
  };
  persistSaveData(next);
  return next;
}
