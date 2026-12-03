import React from 'react';
import { Layers, Music, Play, Star, Volume2, VolumeX } from 'lucide-react';
import {
  getChapterConfig,
  getChapterNumberForStage,
  getStageInChapter,
  MAX_TOTAL_STARS,
} from '../game/biomes';

interface TitleOverlayProps {
  currentStage: number;
  totalStars: number;
  totalDeaths: number;
  musicEnabled: boolean;
  soundEnabled: boolean;
  onStart: () => void;
  onOpenChapters: () => void;
  onToggleMusic: () => void;
  onToggleSound: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  currentStage,
  totalStars,
  totalDeaths,
  musicEnabled,
  soundEnabled,
  onStart,
  onOpenChapters,
  onToggleMusic,
  onToggleSound,
}) => {
  const chapterNum = getChapterNumberForStage(currentStage);
  const stageInCh = getStageInChapter(currentStage);
  const chapter = getChapterConfig(chapterNum);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 md:p-10 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
      {/* Top-right Music & Sound On/Off controls */}
      <div className="flex justify-end gap-2 pointer-events-auto">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMusic();
          }}
          aria-label={musicEnabled ? 'Turn music off' : 'Turn music on'}
          aria-pressed={musicEnabled}
          className={`flex items-center gap-1.5 px-3 h-10 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            musicEnabled
              ? 'bg-slate-950/85 border-amber-400/45 text-amber-100 hover:bg-slate-900 hover:border-amber-400'
              : 'bg-slate-950/75 border-slate-700 text-slate-400 hover:bg-slate-900 hover:text-slate-200'
          }`}
        >
          <Music className={`w-4 h-4 ${musicEnabled ? 'text-amber-400' : 'text-slate-500'}`} />
          <span>Music: {musicEnabled ? 'ON' : 'OFF'}</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleSound();
          }}
          aria-label={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
          aria-pressed={soundEnabled}
          className={`flex items-center gap-1.5 px-3 h-10 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            soundEnabled
              ? 'bg-slate-950/85 border-emerald-400/45 text-emerald-100 hover:bg-slate-900 hover:border-emerald-400'
              : 'bg-slate-950/75 border-slate-700 text-slate-400 hover:bg-slate-900 hover:text-slate-200'
          }`}
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-emerald-400" />
          ) : (
            <VolumeX className="w-4 h-4 text-rose-400" />
          )}
          <span>Sound: {soundEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Center Title Lockup */}
      <div className="flex flex-col items-center text-center my-auto sm:-mt-6 max-w-xl mx-auto px-2">
        <svg
          viewBox="0 0 420 124"
          className="w-full max-w-[280px] sm:max-w-[390px] md:max-w-[440px] h-auto"
          role="img"
          aria-label="Devil's Leap"
        >
          <path
            d="M72 44 C56 26, 52 12, 68 8 C72 22, 82 32, 92 38 Z"
            fill="#ef4444"
            stroke="#0f172a"
            strokeWidth="3"
          />
          <path
            d="M348 44 C364 26, 368 12, 352 8 C348 22, 338 32, 328 38 Z"
            fill="#ef4444"
            stroke="#0f172a"
            strokeWidth="3"
          />
          <rect
            x="30"
            y="28"
            width="360"
            height="76"
            rx="12"
            fill="#0f172a"
            stroke="#f59e0b"
            strokeWidth="3.5"
          />
          <circle cx="44" cy="42" r="3" fill="#64748b" />
          <circle cx="376" cy="42" r="3" fill="#64748b" />
          <circle cx="44" cy="90" r="3" fill="#64748b" />
          <circle cx="376" cy="90" r="3" fill="#64748b" />

          <text
            x="210"
            y="76"
            textAnchor="middle"
            fill="#f8fafc"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="43"
            letterSpacing="2"
          >
            DEVIL&apos;S LEAP
          </text>
          <text
            x="210"
            y="95"
            textAnchor="middle"
            fill="#fbbf24"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            fontSize="10"
            letterSpacing="1.5"
          >
            6 CHAPTERS · EARN STARS TO UNLOCK
          </text>
        </svg>

        <p className="mt-2.5 sm:mt-3 flex items-center justify-center gap-2 text-xs sm:text-base text-amber-50/95 font-medium hud-text-shadow tabular-nums">
          <span>
            Ch {chapterNum}: {chapter.name} ({stageInCh}/10)
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {totalStars}/{MAX_TOTAL_STARS}
          </span>
          <span aria-hidden="true">·</span>
          <span>{totalDeaths.toLocaleString()} Falls</span>
        </p>

        <div className="mt-4 sm:mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="flex items-center gap-2 px-6 py-3 sm:px-7 sm:py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:translate-y-0.5 text-slate-950 font-display font-bold text-base sm:text-lg shadow-[0_4px_0_#92400e] transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>
              {currentStage > 1 ? `Continue Ch ${chapterNum} · ${stageInCh}` : 'Play Chapter 1'}
            </span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenChapters();
            }}
            className="flex items-center gap-2 px-5 py-3 sm:py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-600/80 text-slate-100 font-semibold text-sm sm:text-base transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <Layers className="w-4 h-4 text-amber-400" />
            <span>Chapters</span>
          </button>
        </div>
      </div>

      {/* Borderless bottom control hint */}
      <div className="text-center text-[11px] sm:text-sm text-slate-200/85 hud-text-shadow font-medium">
        <span className="hidden md:inline">WASD / Arrows Move · Space Jump · R Restart · Esc Pause</span>
        <span className="md:hidden">Tap Left / Right &amp; Jump · Earn Stars to Unlock Chapters</span>
      </div>
    </div>
  );
};
