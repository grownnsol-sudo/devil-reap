import React, { useEffect, useState } from 'react';
import { ArrowRight, Layers, Lock, Music, Play, RotateCcw, Star, Tv, Volume2, VolumeX } from 'lucide-react';
import { ActiveAdSession } from '../game/adManager';
import { getChapterNumberForStage, getStageInChapter, TOTAL_STAGES } from '../game/biomes';

interface PauseModalProps {
  chapterNumber: number;
  stageInChapter: number;
  stageCountInChapter: number;
  biomeName: string;
  musicEnabled: boolean;
  soundEnabled: boolean;
  onToggleMusic: () => void;
  onToggleSound: () => void;
  onResume: () => void;
  onRestart: () => void;
  onOpenChapters: () => void;
  onQuitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  chapterNumber,
  stageInChapter,
  stageCountInChapter,
  biomeName,
  musicEnabled,
  soundEnabled,
  onToggleMusic,
  onToggleSound,
  onResume,
  onRestart,
  onOpenChapters,
  onQuitToTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Paused"
    >
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-5 sm:p-6 shadow-2xl text-center">
        <div className="text-xs font-mono uppercase tracking-widest text-amber-400">
          Ch {chapterNumber} · Stage {stageInChapter}/{stageCountInChapter} · {biomeName}
        </div>
        <h2 className="mt-1 font-display font-extrabold text-2xl text-white">Paused</h2>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleMusic}
            aria-pressed={musicEnabled}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px] ${
              musicEnabled
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
                : 'bg-slate-950/60 border-slate-700 text-slate-400 hover:bg-slate-800'
            }`}
          >
            <Music className={`w-4 h-4 ${musicEnabled ? 'text-amber-400' : 'text-slate-500'}`} />
            <span>Music: {musicEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px] ${
              soundEnabled
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25'
                : 'bg-slate-950/60 border-slate-700 text-slate-400 hover:bg-slate-800'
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

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base cursor-pointer min-h-[44px]"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer min-h-[44px]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart Stage</span>
          </button>

          <button
            type="button"
            onClick={onOpenChapters}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer min-h-[44px]"
          >
            <Layers className="w-4 h-4 text-amber-400" />
            <span>Chapters</span>
          </button>

          <button
            type="button"
            onClick={onQuitToTitle}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold text-sm cursor-pointer min-h-[44px]"
          >
            <span>Title Screen</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface StageClearModalProps {
  stageNumber: number;
  timeMs: number;
  deathsOnStage: number;
  stars: number;
  isNewBest: boolean;
  nextChapterLock: {
    locked: boolean;
    requiredStars: number;
    currentStars: number;
    nextChapterName: string;
  } | null;
  onNextStage: () => void;
  onReplay: () => void;
  onOpenChapters: () => void;
}

export const StageClearModal: React.FC<StageClearModalProps> = ({
  stageNumber,
  timeMs,
  deathsOnStage,
  stars,
  isNewBest,
  nextChapterLock,
  onNextStage,
  onReplay,
  onOpenChapters,
}) => {
  const isFinalStage = stageNumber >= TOTAL_STAGES;
  const chapterNum = getChapterNumberForStage(stageNumber);
  const stageInCh = getStageInChapter(stageNumber);
  const blockedByStars = Boolean(nextChapterLock?.locked);
  const starsShort = nextChapterLock ? Math.max(0, nextChapterLock.requiredStars - nextChapterLock.currentStars) : 0;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/80"
      role="dialog"
      aria-modal="true"
      aria-label="Stage Cleared"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-emerald-500/40 p-5 sm:p-6 shadow-2xl text-center">
        <div className="text-xs font-mono uppercase tracking-widest text-emerald-400">
          Ch {chapterNum} · Stage {stageInCh}/10 Cleared
        </div>
        <h2 className="mt-1 font-display font-extrabold text-3xl text-white">
          {isFinalStage
            ? 'All 6 Chapters Conquered!'
            : stageInCh === 10 && !blockedByStars
            ? `Chapter ${chapterNum + 1} Unlocked!`
            : 'Stage Cleared!'}
        </h2>

        {/* Stars */}
        <div className="mt-4 flex items-center justify-center gap-2">
          {[1, 2, 3].map((idx) => (
            <Star
              key={idx}
              className={`w-9 h-9 ${idx <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'}`}
            />
          ))}
        </div>

        {/* Mastery Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-3 text-left">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Clear Time</div>
            <div className="mt-0.5 font-mono font-bold text-xl text-white tabular-nums">
              {(timeMs / 1000).toFixed(1)}s
            </div>
            {isNewBest && <div className="text-[11px] font-semibold text-emerald-400">New Best</div>}
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-[11px] font-semibold uppercase text-slate-400">Stage Falls</div>
            <div className="mt-0.5 font-mono font-bold text-xl text-rose-400 tabular-nums">
              {deathsOnStage}
            </div>
            <div className="text-[11px] text-slate-400">
              {deathsOnStage === 0 ? '3★ Flawless' : deathsOnStage <= 2 ? '2★ Run' : '1★ (0 falls = 3★)'}
            </div>
          </div>
        </div>

        {/* Star-Gate Notice if Chapter N+1 requires more stars */}
        {blockedByStars && nextChapterLock && (
          <div className="mt-4 p-3 rounded-xl bg-amber-950/45 border border-amber-500/40 text-amber-200 text-xs flex items-center justify-center gap-2 tabular-nums">
            <Lock className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              Need <strong>{starsShort} more ★</strong> ({nextChapterLock.currentStars}/
              {nextChapterLock.requiredStars} ★) to unlock Ch {chapterNum + 1}:{' '}
              {nextChapterLock.nextChapterName}
            </span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {!isFinalStage && !blockedByStars && (
            <button
              type="button"
              data-start="true"
              onClick={onNextStage}
              className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-lg shadow-[0_4px_0_#065f46] cursor-pointer"
            >
              <span>
                {stageInCh === 10
                  ? `Start Chapter ${chapterNum + 1}`
                  : `Next Stage (${stageInCh + 1}/10)`}
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}

          {blockedByStars && (
            <button
              type="button"
              onClick={onOpenChapters}
              className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base shadow-[0_4px_0_#92400e] cursor-pointer"
            >
              <Layers className="w-5 h-5" />
              <span>Replay Stages for ★</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onReplay}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={onOpenChapters}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer"
            >
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Chapters</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AdOverlayProps {
  session: ActiveAdSession;
  onFinish: (completed: boolean) => void;
}

export const AdOverlay: React.FC<AdOverlayProps> = ({ session, onFinish }) => {
  const [remaining, setRemaining] = useState(session.durationSec);

  useEffect(() => {
    if (remaining <= 0) {
      onFinish(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [remaining, onFinish]);

  const progressPct = Math.min(
    100,
    Math.round(((session.durationSec - remaining) / session.durationSec) * 100)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/92"
      role="dialog"
      aria-modal="true"
      aria-label="Sponsor Ad Break"
    >
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-amber-500/40 p-6 shadow-2xl">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-mono">
            <Tv className="w-4 h-4 text-amber-400" />
            <span>{session.providerLabel}</span>
          </span>
          <span className="font-mono font-bold text-amber-400 tabular-nums">{remaining}s</span>
        </div>

        <div className="mt-4 p-5 rounded-xl bg-slate-950 border border-slate-800 text-center">
          <h3 className="font-display font-bold text-xl text-white">{session.title}</h3>
          <p className="mt-1.5 text-sm text-slate-300">{session.subtitle}</p>
          <div className="mt-4 w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-700"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>Reward grants automatically</span>
          {session.kind !== 'interstitial' && (
            <button
              type="button"
              onClick={() => onFinish(false)}
              className="text-slate-300 hover:text-white underline cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
