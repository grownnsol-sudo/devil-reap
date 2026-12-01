export type AdKind = 'rewarded_radar' | 'rewarded_skip' | 'interstitial';

export interface ActiveAdSession {
  kind: AdKind;
  title: string;
  subtitle: string;
  durationSec: number;
  providerLabel: string;
  onComplete: () => void;
  onCancel?: () => void;
}

declare global {
  interface Window {
    adBreak?: (config: {
      type: 'start' | 'pause' | 'next' | 'browse' | 'reward';
      name: string;
      beforeAd?: () => void;
      afterAd?: () => void;
      beforeReward?: (showAdFn: () => void) => void;
      adDismissed?: () => void;
      adViewed?: () => void;
      adBreakDone?: (placementInfo: { breakStatus: string }) => void;
    }) => void;
    PokiSDK?: {
      commercialBreak: () => Promise<void>;
      rewardedBreak: () => Promise<boolean>;
      gameplayStart?: () => void;
      gameplayStop?: () => void;
    };
    CrazyGames?: {
      SDK?: {
        ad?: {
          requestAd: (
            type: 'midgame' | 'rewarded',
            callbacks: {
              adStarted?: () => void;
              adFinished?: () => void;
              adError?: (error: unknown) => void;
            }
          ) => void;
        };
      };
    };
  }
}

export type AdListener = (session: ActiveAdSession | null) => void;

class AdManagerImpl {
  private completedStagesSinceInterstitial = 0;
  private listener: AdListener | null = null;
  private currentSession: ActiveAdSession | null = null;

  public subscribe(listener: AdListener): () => void {
    this.listener = listener;
    return () => {
      if (this.listener === listener) {
        this.listener = null;
      }
    };
  }

  public shouldTriggerInterstitial(): boolean {
    return this.completedStagesSinceInterstitial >= 5;
  }

  public markStageCompleted(): boolean {
    this.completedStagesSinceInterstitial += 1;
    return this.completedStagesSinceInterstitial >= 5;
  }

  public resetInterstitialCounter(): void {
    this.completedStagesSinceInterstitial = 0;
  }

  public notifyGameplayStart(): void {
    try {
      window.PokiSDK?.gameplayStart?.();
    } catch {
      // ignore portal SDK absence
    }
  }

  public notifyGameplayStop(): void {
    try {
      window.PokiSDK?.gameplayStop?.();
    } catch {
      // ignore portal SDK absence
    }
  }

  public showRewardedTrapRadar(onRewardGranted: () => void): void {
    this.runRewardedAd(
      'rewarded_radar',
      'Trap Radar Unlocked',
      'Scanning hidden triggers, fake floors, and disguised trapdoors for this stage.',
      onRewardGranted
    );
  }

  public showRewardedSkipStage(onRewardGranted: () => void): void {
    this.runRewardedAd(
      'rewarded_skip',
      'Skip Stage Boost',
      'Unlocking the next stage immediately after this short sponsor break.',
      onRewardGranted
    );
  }

  public showInterstitialIfDue(onDone: () => void): boolean {
    if (!this.shouldTriggerInterstitial()) {
      onDone();
      return false;
    }
    this.resetInterstitialCounter();

    if (typeof window !== 'undefined') {
      if (window.PokiSDK?.commercialBreak) {
        window.PokiSDK.commercialBreak().then(onDone).catch(onDone);
        return true;
      }
      if (window.CrazyGames?.SDK?.ad?.requestAd) {
        window.CrazyGames.SDK.ad.requestAd('midgame', {
          adFinished: onDone,
          adError: onDone,
        });
        return true;
      }
      if (window.adBreak) {
        let doneCalled = false;
        const finish = () => {
          if (!doneCalled) {
            doneCalled = true;
            onDone();
          }
        };
        window.adBreak({
          type: 'next',
          name: 'every_5_stages',
          afterAd: finish,
          adBreakDone: finish,
        });
        return true;
      }
    }

    // Realistic 3-second simulated ad overlay fallback
    this.openSimulatedAd({
      kind: 'interstitial',
      title: 'Intermission Break',
      subtitle: 'H5 Games Interstitial · Every 5 Completed Stages',
      durationSec: 3,
      providerLabel: 'AdSense H5 / Portal SDK Hook',
      onComplete: onDone,
    });
    return true;
  }

  public finishCurrentSimulatedAd(completed: boolean): void {
    const session = this.currentSession;
    this.currentSession = null;
    this.listener?.(null);
    if (!session) return;
    if (completed) {
      session.onComplete();
    } else {
      session.onCancel?.();
    }
  }

  private runRewardedAd(
    kind: 'rewarded_radar' | 'rewarded_skip',
    title: string,
    subtitle: string,
    onReward: () => void
  ): void {
    if (typeof window !== 'undefined') {
      if (window.PokiSDK?.rewardedBreak) {
        window.PokiSDK.rewardedBreak()
          .then((granted) => {
            if (granted) onReward();
          })
          .catch(() => undefined);
        return;
      }
      if (window.CrazyGames?.SDK?.ad?.requestAd) {
        window.CrazyGames.SDK.ad.requestAd('rewarded', {
          adFinished: onReward,
        });
        return;
      }
      if (window.adBreak) {
        window.adBreak({
          type: 'reward',
          name: kind,
          beforeReward: (showAdFn) => showAdFn(),
          adViewed: onReward,
        });
        return;
      }
    }

    this.openSimulatedAd({
      kind,
      title,
      subtitle,
      durationSec: 3,
      providerLabel: 'Rewarded Video Preview (3s)',
      onComplete: onReward,
    });
  }

  private openSimulatedAd(session: ActiveAdSession): void {
    this.currentSession = session;
    this.listener?.(session);
  }
}

export const AdManager = new AdManagerImpl();
