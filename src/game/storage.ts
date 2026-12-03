import {
  CHAPTERS,
  getChapterConfig,
  getChapterNumberForStage,
  getGlobalStageNumber,
  getStageInChapter,
  STAGES_PER_CHAPTER,
  TOTAL_STAGES,
} from './biomes';
import { ChapterProgress, SaveData, StageRecord } from './types';

const STORAGE_KEY = 'devils_leap_chapters_v2';

export function createDefaultSaveData(): SaveData {
  return {
    currentStage: 1,
    totalDeaths: 0,
    muted: false,
    musicEnabled: true,
    soundEnabled: true,
    stageStats: {},
  };
}

export function calculateStarRating(deathsOnStage: number): number {
  if (deathsOnStage <= 0) return 3;
  if (deathsOnStage <= 2) return 2;
  return 1;
}

export function getTotalStars(data: SaveData): number {
  let sum = 0;
  for (const key of Object.keys(data.stageStats)) {
    const rec = data.stageStats[Number(key)];
    if (rec && rec.stars > 0) {
      sum += Math.min(3, rec.stars);
    }
  }
  return sum;
}

export function isChapterUnlocked(data: SaveData, chapterNumber: number): boolean {
  const chapter = getChapterConfig(chapterNumber);
  return getTotalStars(data) >= chapter.requiredStars;
}

export function isStageUnlocked(data: SaveData, stageNumber: number): boolean {
  const clamped = Math.max(1, Math.min(TOTAL_STAGES, Math.floor(stageNumber)));
  const chapterNum = getChapterNumberForStage(clamped);
  if (!isChapterUnlocked(data, chapterNum)) return false;
  const stageInCh = getStageInChapter(clamped);
  if (stageInCh === 1) return true;
  const prevGlobal = getGlobalStageNumber(chapterNum, stageInCh - 1);
  return (data.stageStats[prevGlobal]?.stars ?? 0) >= 1;
}

export function getHighestUnlockedGlobalStage(data: SaveData): number {
  let highest = 1;
  for (let s = 1; s <= TOTAL_STAGES; s++) {
    if (isStageUnlocked(data, s)) {
      highest = s;
    }
  }
  return highest;
}

export function getChapterProgressList(data: SaveData): ChapterProgress[] {
  const totalStars = getTotalStars(data);
  return CHAPTERS.map((chapter) => {
    const unlocked = totalStars >= chapter.requiredStars;
    let starsEarned = 0;
    let stagesCleared = 0;
    let highestPlayableStage = getGlobalStageNumber(chapter.chapterNumber, 1);

    for (let st = 1; st <= chapter.stageCount; st++) {
      const globalNum = getGlobalStageNumber(chapter.chapterNumber, st);
      const rec = data.stageStats[globalNum];
      const stars = rec?.stars ?? 0;
      starsEarned += stars;
      if (stars >= 1) stagesCleared += 1;
      if (unlocked && isStageUnlocked(data, globalNum)) {
        highestPlayableStage = globalNum;
      }
    }

    return {
      chapter,
      unlocked,
      starsEarned,
      maxStars: chapter.stageCount * 3,
      stagesCleared,
      highestPlayableStage,
    };
  });
}

export function loadSaveData(): SaveData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultSaveData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const stageStats: Record<number, StageRecord> = {};
    if (parsed.stageStats && typeof parsed.stageStats === 'object') {
      for (const [k, v] of Object.entries(parsed.stageStats)) {
        const num = Number(k);
        if (num >= 1 && num <= TOTAL_STAGES && v && typeof v === 'object') {
          stageStats[num] = {
            deaths: Math.max(0, Number((v as StageRecord).deaths) || 0),
            stars: Math.max(0, Math.min(3, Number((v as StageRecord).stars) || 0)),
            bestTimeMs: (v as StageRecord).bestTimeMs,
          };
        }
      }
    }
    const legacyMuted = Boolean(parsed.muted);
    const musicEnabled =
      typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : !legacyMuted;
    const soundEnabled =
      typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : !legacyMuted;
    const base: SaveData = {
      currentStage: Math.max(1, Math.min(TOTAL_STAGES, Number(parsed.currentStage) || 1)),
      totalDeaths: Math.max(0, Number(parsed.totalDeaths) || 0),
      muted: !musicEnabled && !soundEnabled,
      musicEnabled,
      soundEnabled,
      stageStats,
    };
    if (!isStageUnlocked(base, base.currentStage)) {
      base.currentStage = getHighestUnlockedGlobalStage(base);
    }
    return base;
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

  const tempSave: SaveData = {
    ...data,
    stageStats: {
      ...data.stageStats,
      [stageNumber]: {
        deaths: existing.deaths,
        stars,
        bestTimeMs,
      },
    },
  };

  const candidateNext = Math.min(TOTAL_STAGES, stageNumber + 1);
  const nextCurrentStage = isStageUnlocked(tempSave, candidateNext) ? candidateNext : stageNumber;

  const next: SaveData = {
    ...tempSave,
    currentStage: nextCurrentStage,
  };
  persistSaveData(next);
  return { save: next, stars: earnedStars, isNewBest };
}

export function unlockNextViaSkip(data: SaveData, stageNumber: number): SaveData {
  const existing: StageRecord = data.stageStats[stageNumber] ?? { deaths: 0, stars: 0 };
  const stars = Math.max(1, existing.stars);
  const tempSave: SaveData = {
    ...data,
    stageStats: {
      ...data.stageStats,
      [stageNumber]: {
        ...existing,
        stars,
      },
    },
  };
  const candidateNext = Math.min(TOTAL_STAGES, stageNumber + 1);
  const nextCurrentStage = isStageUnlocked(tempSave, candidateNext) ? candidateNext : stageNumber;

  const next: SaveData = {
    ...tempSave,
    currentStage: nextCurrentStage,
  };
  persistSaveData(next);
  return next;
}

export function getNextChapterLockInfo(
  data: SaveData,
  stageNumber: number
): { locked: boolean; requiredStars: number; currentStars: number; nextChapterName: string } | null {
  const stageInCh = getStageInChapter(stageNumber);
  const chNum = getChapterNumberForStage(stageNumber);
  if (stageInCh < STAGES_PER_CHAPTER || chNum >= CHAPTERS.length) return null;
  const nextChapter = getChapterConfig(chNum + 1);
  const currentStars = getTotalStars(data);
  return {
    locked: currentStars < nextChapter.requiredStars,
    requiredStars: nextChapter.requiredStars,
    currentStars,
    nextChapterName: nextChapter.name,
  };
}
