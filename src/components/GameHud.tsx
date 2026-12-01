import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FastForward,
  Grid3X3,
  Pause,
  Radar,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onRestart: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onOpenStages: () => void;
  onWatchRadarAd: () => void;
  onWatchSkipAd: () => void;
  onTouchControl: (control: 'left' | 'right' | 'jump', pressed: boolean) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onRestart,
  onPause,
  onToggleMute,
  onOpenStages,
  onWatchRadarAd,
  onWatchSkipAd,
  onTouchControl,
}) => {
  const showSkip = hud.stageNumber < 500;

  return (
    <div className="fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5 pointer-events-none">
      {/* Top Perimeter Bar */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left: Stage + Biome + Deaths */}
        <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-slate-700/70">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display font-extrabold text-xl sm:text-2xl text-white tabular-nums leading-none">
                Stage {hud.stageNumber}
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">/ 500</span>
            </div>
            <div className="mt-0.5 text-xs text-amber-300/95 font-medium truncate max-w-[180px] sm:max-w-none">
              {hud.biomeName} · {hud.stageTitle}
            </div>
          </div>

          <div className="h-8 w-px bg-slate-700/70" aria-hidden="true" />

          <div className="text-right">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Deaths
            </div>
            <div
              className="font-mono font-bold text-lg text-rose-400 tabular-nums leading-tight"
              data-testid="hud-deaths"
            >
              {hud.stageDeaths}
            </div>
          </div>
        </div>

        {/* Top-right: Ad Boosts & Compact Utility Controls */}
        <div className="flex flex-wrap items-center justify-end gap-2 pointer-events-auto">
          <button
            type="button"
            disabled={hud.trapRadarActive}
            onClick={(e) => {
              e.currentTarget.blur();
              onWatchRadarAd();
            }}
            aria-label="Trap Radar"
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.trapRadarActive
                ? 'bg-rose-950/85 border border-rose-500/70 text-rose-200 cursor-default'
                : 'bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100'
            }`}
          >
            <Radar className={`w-4 h-4 ${hud.trapRadarActive ? 'text-rose-400' : 'text-amber-400'}`} />
            <span>{hud.trapRadarActive ? 'Radar Active' : 'Trap Radar'}</span>
          </button>

          {showSkip && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onWatchSkipAd();
              }}
              aria-label="Skip Stage"
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                hud.skipHighlighted
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.5)] animate-pulse'
                  : 'bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-200'
              }`}
            >
              <FastForward className="w-4 h-4" />
              <span>{hud.skipHighlighted ? 'Skip Stage (Free)' : 'Skip'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenStages();
            }}
            aria-label="Stages 1 to 500"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Grid3X3 className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Stages</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Restart stage"
            title="Restart (R)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute (M)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause (Esc / P)"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700 text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom: Mobile Responsive Touch Controls (shown on mobile / touch widths) */}
      <div className="flex md:hidden items-end justify-between gap-4 pb-1 pointer-events-auto">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Move Left"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchControl('left', true);
            }}
            onPointerUp={() => onTouchControl('left', false)}
            onPointerCancel={() => onTouchControl('left', false)}
            onPointerLeave={() => onTouchControl('left', false)}
            className="flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-950/80 active:bg-amber-500 active:text-slate-950 border border-slate-600/80 text-white"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            aria-label="Move Right"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchControl('right', true);
            }}
            onPointerUp={() => onTouchControl('right', false)}
            onPointerCancel={() => onTouchControl('right', false)}
            onPointerLeave={() => onTouchControl('right', false)}
            className="flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-950/80 active:bg-amber-500 active:text-slate-950 border border-slate-600/80 text-white"
          >
            <ArrowRight className="w-6 h-6" />
          </button>
        </div>

        <button
          type="button"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            onTouchControl('jump', true);
          }}
          onPointerUp={() => onTouchControl('jump', false)}
          onPointerCancel={() => onTouchControl('jump', false)}
          onPointerLeave={() => onTouchControl('jump', false)}
          className="flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/90 active:bg-amber-400 border border-amber-300 text-slate-950 font-bold"
        >
          <ArrowUp className="w-7 h-7 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
};
