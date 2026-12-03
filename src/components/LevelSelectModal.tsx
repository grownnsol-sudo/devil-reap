import React, { useMemo, useState } from 'react';
import { Lock, Star, X } from 'lucide-react';
import {
  getChapterNumberForStage,
  getGlobalStageNumber,
  MAX_TOTAL_STARS,
} from '../game/biomes';
import {
  getChapterProgressList,
  getTotalStars,
  isStageUnlocked,
} from '../game/storage';
import { SaveData } from '../game/types';

interface LevelSelectModalProps {
  saveData: SaveData;
  currentStage: number;
  onSelectStage: (stageNumber: number) => void;
  onClose: () => void;
}

export const LevelSelectModal: React.FC<LevelSelectModalProps> = ({
  saveData,
  currentStage,
  onSelectStage,
  onClose,
}) => {
  const [selectedChapterNum, setSelectedChapterNum] = useState<number>(() =>
    getChapterNumberForStage(currentStage)
  );

  const totalStars = useMemo(() => getTotalStars(saveData), [saveData]);
  const chapterProgress = useMemo(() => getChapterProgressList(saveData), [saveData]);
  const activeEntry =
    chapterProgress.find((c) => c.chapter.chapterNumber === selectedChapterNum) ?? chapterProgress[0];
  const { chapter, unlocked, starsEarned, maxStars, stagesCleared } = activeEntry;

  const stages = useMemo(
    () => Array.from({ length: chapter.stageCount }, (_, i) => i + 1),
    [chapter.stageCount]
  );

  const starsNeeded = Math.max(0, chapter.requiredStars - totalStars);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-slate-950/88"
      role="dialog"
      aria-modal="true"
      aria-label="Chapters and Stages"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display font-bold text-xl text-white">Chapters &amp; Stages</h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              {totalStars} / {MAX_TOTAL_STARS} Total Stars · {saveData.totalDeaths} Total Falls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chapters"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 6 Chapter Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 px-4 py-3 bg-slate-950/55 border-b border-slate-800">
          {chapterProgress.map((cp) => {
            const isSelected = cp.chapter.chapterNumber === selectedChapterNum;
            return (
              <button
                key={cp.chapter.id}
                type="button"
                onClick={() => setSelectedChapterNum(cp.chapter.chapterNumber)}
                className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/18 border-amber-400 text-white'
                    : cp.unlocked
                    ? 'bg-slate-800/75 hover:bg-slate-800 border-slate-700 text-slate-200'
                    : 'bg-slate-950/75 hover:bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between w-full gap-1">
                  <span className="text-[11px] font-mono font-bold text-amber-400">
                    Ch {cp.chapter.chapterNumber}
                  </span>
                  {!cp.unlocked ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400">
                      <Lock className="w-3 h-3" />
                      {cp.chapter.requiredStars}★
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-300 tabular-nums">
                      <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                      {cp.starsEarned}/{cp.maxStars}
                    </span>
                  )}
                </div>
                <span className="mt-1 text-xs font-semibold leading-tight truncate w-full">
                  {cp.chapter.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Chapter Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* Chapter Concept Summary */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-lg text-white">
                  Chapter {chapter.chapterNumber}: {chapter.name}
                </h3>
                <span className="text-xs font-mono text-amber-300 tabular-nums">
                  · {stagesCleared}/{chapter.stageCount} Cleared · {starsEarned}/{maxStars} ★
                </span>
              </div>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-300">{chapter.tagline}</p>
              <p className="mt-1 text-xs text-slate-400">
                Hurdles: {chapter.signatureHurdles.join(' · ')}
              </p>
            </div>

            {!unlocked && (
              <div className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs font-semibold tabular-nums">
                Earn {starsNeeded} more ★ ({totalStars}/{chapter.requiredStars} ★) to unlock
              </div>
            )}
          </div>

          {/* 10 Stage Grid for Selected Chapter */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {stages.map((stageInCh) => {
              const globalNum = getGlobalStageNumber(chapter.chapterNumber, stageInCh);
              const stageUnlocked = isStageUnlocked(saveData, globalNum);
              const record = saveData.stageStats[globalNum];
              const stars = record?.stars ?? 0;
              const deaths = record?.deaths ?? 0;
              const isCurrent = globalNum === currentStage;

              return (
                <button
                  key={globalNum}
                  type="button"
                  disabled={!stageUnlocked}
                  onClick={() => onSelectStage(globalNum)}
                  aria-label={`Chapter ${chapter.chapterNumber} Stage ${stageInCh}${stageUnlocked ? '' : ' locked'}`}
                  className={`relative flex flex-col items-center justify-center min-h-[76px] py-3 px-2 rounded-xl border transition-all tabular-nums ${
                    !stageUnlocked
                      ? 'bg-slate-950/60 border-slate-800/80 text-slate-600 cursor-not-allowed'
                      : isCurrent
                      ? 'bg-amber-500/20 border-amber-400 text-white hover:bg-amber-500/30 cursor-pointer'
                      : 'bg-slate-800/75 border-slate-700 text-slate-100 hover:border-amber-400/70 hover:bg-slate-800 cursor-pointer'
                  }`}
                >
                  <span className="text-[11px] text-slate-400 font-medium">Stage</span>
                  <span className="font-mono font-bold text-lg leading-tight">{stageInCh}</span>

                  {!stageUnlocked ? (
                    <Lock className="w-3.5 h-3.5 mt-1 text-slate-600" />
                  ) : (
                    <div className="flex items-center gap-1 mt-1">
                      {[1, 2, 3].map((sIdx) => (
                        <Star
                          key={sIdx}
                          className={`w-3.5 h-3.5 ${
                            sIdx <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {stageUnlocked && deaths > 0 && (
                    <span className="text-[10px] font-mono text-rose-400/90 mt-0.5">
                      {deaths} falls
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
