import { ChapterConfig } from './types';

export const STAGES_PER_CHAPTER = 10;

export const CHAPTERS: readonly ChapterConfig[] = [
  {
    chapterNumber: 1,
    id: 'city_rain',
    name: 'Storm City',
    tagline: 'Rain-slick skyscrapers, lightning & collapsing trapdoors',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 0,
    signatureHurdles: ['Trapdoor Floors', 'Crane Lifts', 'Street Spikes', 'Runaway Exits'],
    weatherKind: 'rain',
    hasLightning: true,
    skyTop: '#16172c',
    skyMid: '#5c3148',
    skyBottom: '#d87e48',
    horizonGlow: '#ffb45c',
    parallaxFar: '#2c223b',
    parallaxNear: '#1a1527',
    platformTop: '#f59e0b',
    platformFront: '#475569',
    platformSide: '#1e293b',
    platformAccent: '#fbbf24',
    accentColor: '#f59e0b',
    particleColor: 'rgba(255, 214, 153, 0.52)',
    hazardGlow: '#ef4444',
    cloudColor: 'rgba(54, 34, 62, 0.62)',
    cloudHighlight: 'rgba(253, 186, 116, 0.42)',
    weatherColor: 'rgba(219, 234, 254, 0.5)',
    weatherCount: 82,
    buildingLitColor: 'rgba(253, 224, 145, 0.78)',
  },
  {
    chapterNumber: 2,
    id: 'alpine_wind',
    name: 'Sunlit Peaks',
    tagline: 'Bright mountain sunlight, fierce alpine crosswinds & timber bridges',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 12,
    signatureHurdles: ['Wind Gust Tunnels', 'Spring Leaf Pads', 'Timber Trap Bridges', 'Alpine Saws'],
    weatherKind: 'wind_leaves',
    hasLightning: false,
    skyTop: '#0e66b8',
    skyMid: '#4ca6e6',
    skyBottom: '#cbe9fb',
    horizonGlow: '#fde68a',
    parallaxFar: '#517da6',
    parallaxNear: '#274c6b',
    platformTop: '#22c55e',
    platformFront: '#6b4f3b',
    platformSide: '#422e22',
    platformAccent: '#86efac',
    accentColor: '#16a34a',
    particleColor: 'rgba(254, 249, 195, 0.72)',
    hazardGlow: '#f97316',
    cloudColor: 'rgba(255, 255, 255, 0.86)',
    cloudHighlight: 'rgba(254, 240, 138, 0.65)',
    weatherColor: 'rgba(255, 255, 255, 0.42)',
    weatherCount: 44,
    buildingLitColor: 'rgba(254, 240, 138, 0.6)',
  },
  {
    chapterNumber: 3,
    id: 'desert_sands',
    name: 'Sunbaked Dunes',
    tagline: 'Blazing desert sun, pyramids, sinking quicksand & sandstone traps',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 26,
    signatureHurdles: ['Sinking Quicksand', 'Crumble Sandstone', 'Desert Spear Traps', 'Mirage Floors'],
    weatherKind: 'sandstorm',
    hasLightning: false,
    skyTop: '#b45309',
    skyMid: '#ea8c2c',
    skyBottom: '#fde68a',
    horizonGlow: '#fef08a',
    parallaxFar: '#b76c2a',
    parallaxNear: '#854516',
    platformTop: '#facc15',
    platformFront: '#b4692e',
    platformSide: '#783f15',
    platformAccent: '#fef08a',
    accentColor: '#eab308',
    particleColor: 'rgba(254, 240, 138, 0.68)',
    hazardGlow: '#dc2626',
    cloudColor: 'rgba(254, 215, 170, 0.52)',
    cloudHighlight: 'rgba(255, 251, 235, 0.65)',
    weatherColor: 'rgba(253, 224, 171, 0.48)',
    weatherCount: 54,
    buildingLitColor: 'rgba(254, 240, 138, 0.5)',
  },
  {
    chapterNumber: 4,
    id: 'glacier_ice',
    name: 'Frozen Glacier',
    tagline: 'Northern aurora skies, brittle ice floes & frictionless ice ledges',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 42,
    signatureHurdles: ['Slippery Ice Slabs', 'Brittle Ice Floes', 'Ice-Spring Vaults', 'Frost Critters'],
    weatherKind: 'snow',
    hasLightning: false,
    skyTop: '#051526',
    skyMid: '#0d314f',
    skyBottom: '#215f87',
    horizonGlow: '#38bdf8',
    parallaxFar: '#12395a',
    parallaxNear: '#0b253c',
    platformTop: '#e0f2fe',
    platformFront: '#1d5674',
    platformSide: '#0e3247',
    platformAccent: '#38bdf8',
    accentColor: '#38bdf8',
    particleColor: 'rgba(224, 242, 254, 0.85)',
    hazardGlow: '#f43f5e',
    cloudColor: 'rgba(24, 67, 102, 0.56)',
    cloudHighlight: 'rgba(125, 211, 252, 0.36)',
    weatherColor: 'rgba(240, 249, 255, 0.8)',
    weatherCount: 68,
    buildingLitColor: 'rgba(56, 189, 248, 0.72)',
  },
  {
    chapterNumber: 5,
    id: 'volcano_lava',
    name: 'Molten Caldera',
    tagline: 'Volcanic eruptions, timed lava geysers & collapsing basalt rock',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 60,
    signatureHurdles: ['Timed Flame Geysers', 'Basalt Crumble Steps', 'Magma Saws', 'Decoy Doors'],
    weatherKind: 'embers',
    hasLightning: true,
    skyTop: '#160708',
    skyMid: '#43120c',
    skyBottom: '#8c2610',
    horizonGlow: '#fb923c',
    parallaxFar: '#2e0d0a',
    parallaxNear: '#1b0706',
    platformTop: '#a8a29e',
    platformFront: '#332927',
    platformSide: '#1a1413',
    platformAccent: '#f97316',
    accentColor: '#f97316',
    particleColor: 'rgba(251, 146, 60, 0.86)',
    hazardGlow: '#fb7185',
    cloudColor: 'rgba(54, 20, 18, 0.74)',
    cloudHighlight: 'rgba(251, 146, 60, 0.34)',
    weatherColor: 'rgba(251, 146, 60, 0.78)',
    weatherCount: 52,
    buildingLitColor: 'rgba(251, 146, 60, 0.78)',
  },
  {
    chapterNumber: 6,
    id: 'orbital_space',
    name: 'Orbital Station',
    tagline: 'Deep-space hull, reverse-gravity tunnels & moving sky lifts',
    stageCount: STAGES_PER_CHAPTER,
    requiredStars: 80,
    signatureHurdles: ['Reverse Gravity', 'Vertical Elevators', 'Plasma Rings', 'Space Finale'],
    weatherKind: 'stars',
    hasLightning: false,
    skyTop: '#030612',
    skyMid: '#0d1533',
    skyBottom: '#1c2652',
    horizonGlow: '#818cf8',
    parallaxFar: '#111c3a',
    parallaxNear: '#090f24',
    platformTop: '#cbd5e1',
    platformFront: '#334155',
    platformSide: '#1e293b',
    platformAccent: '#818cf8',
    accentColor: '#818cf8',
    particleColor: 'rgba(199, 210, 254, 0.78)',
    hazardGlow: '#fb7185',
    cloudColor: 'rgba(42, 54, 108, 0.44)',
    cloudHighlight: 'rgba(165, 180, 252, 0.3)',
    weatherColor: 'rgba(224, 231, 255, 0.72)',
    weatherCount: 55,
    buildingLitColor: 'rgba(129, 140, 248, 0.8)',
  },
] as const;

export const TOTAL_STAGES = CHAPTERS.length * STAGES_PER_CHAPTER;
export const MAX_TOTAL_STARS = TOTAL_STAGES * 3;
export const BIOMES = CHAPTERS;

export function getChapterNumberForStage(stageNumber: number): number {
  const clamped = Math.max(1, Math.min(TOTAL_STAGES, Math.floor(stageNumber)));
  return Math.floor((clamped - 1) / STAGES_PER_CHAPTER) + 1;
}

export function getStageInChapter(stageNumber: number): number {
  const clamped = Math.max(1, Math.min(TOTAL_STAGES, Math.floor(stageNumber)));
  return ((clamped - 1) % STAGES_PER_CHAPTER) + 1;
}

export function getGlobalStageNumber(chapterNumber: number, stageInChapter: number): number {
  const ch = Math.max(1, Math.min(CHAPTERS.length, Math.floor(chapterNumber)));
  const st = Math.max(1, Math.min(STAGES_PER_CHAPTER, Math.floor(stageInChapter)));
  return (ch - 1) * STAGES_PER_CHAPTER + st;
}

export function getChapterConfig(chapterNumber: number): ChapterConfig {
  const idx = Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor(chapterNumber) - 1));
  return CHAPTERS[idx];
}

export function getBiomeForStage(stageNumber: number): ChapterConfig {
  return getChapterConfig(getChapterNumberForStage(stageNumber));
}
