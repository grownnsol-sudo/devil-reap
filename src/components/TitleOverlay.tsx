import React from 'react';
import { Grid3X3, Play, Volume2, VolumeX } from 'lucide-react';

interface TitleOverlayProps {
  currentStage: number;
  highestUnlocked: number;
  totalDeaths: number;
  muted: boolean;
  onStart: () => void;
  onOpenStages: () => void;
  onToggleMute: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  currentStage,
  highestUnlocked,
  totalDeaths,
  muted,
  onStart,
  onOpenStages,
  onToggleMute,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 md:p-10 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
      {/* Top-right mute control */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-lg bg-slate-950/80 border border-amber-400/30 text-amber-100 hover:bg-slate-900 hover:border-amber-400 transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Center / Upper-third Title Lockup over negative sky space */}
      <div className="flex flex-col items-center text-center my-auto sm:-mt-8 max-w-xl mx-auto px-2">
        <svg
          viewBox="0 0 420 124"
          className="w-full max-w-[270px] sm:max-w-[380px] md:max-w-[440px] h-auto"
          role="img"
          aria-label="Devil's Leap"
        >
          {/* Left & Right Horns */}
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
          {/* Steel girder plaque */}
          <rect
            x="38"
            y="28"
            width="344"
            height="76"
            rx="12"
            fill="#0f172a"
            stroke="#f59e0b"
            strokeWidth="3.5"
          />
          <circle cx="54" cy="44" r="3" fill="#64748b" />
          <circle cx="366" cy="44" r="3" fill="#64748b" />
          <circle cx="54" cy="88" r="3" fill="#64748b" />
          <circle cx="366" cy="88" r="3" fill="#64748b" />

          <text
            x="210"
            y="78"
            textAnchor="middle"
            fill="#f8fafc"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="44"
            letterSpacing="2"
          >
            DEVIL&apos;S LEAP
          </text>
          <text
            x="210"
            y="96"
            textAnchor="middle"
            fill="#fbbf24"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            fontSize="11"
            letterSpacing="2.5"
          >
            500 STAGES · TRUST NOTHING
          </text>
        </svg>

        <p className="mt-2 sm:mt-3 text-xs sm:text-base text-amber-50/90 font-medium hud-text-shadow">
          Unlocked Stage {highestUnlocked} of 500 · {totalDeaths.toLocaleString()} Total Falls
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
            <span>{currentStage > 1 ? `Continue Stage ${currentStage}` : 'Play Stage 1'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenStages();
            }}
            className="flex items-center gap-2 px-5 py-3 sm:py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-600/80 text-slate-100 font-semibold text-sm sm:text-base transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <Grid3X3 className="w-4 h-4 text-amber-400" />
            <span>Stages 1–500</span>
          </button>
        </div>
      </div>

      {/* Flat, borderless bottom control hint */}
      <div className="text-center text-[11px] sm:text-sm text-slate-200/85 hud-text-shadow font-medium">
        <span className="hidden md:inline">WASD / Arrows Move · Space Jump · R Restart · Esc Pause</span>
        <span className="md:hidden">Tap Left / Right &amp; Jump Buttons · Trust Nothing</span>
      </div>
    </div>
  );
};
