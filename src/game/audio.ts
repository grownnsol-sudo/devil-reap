class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private musicEnabled = true;
  private soundEnabled = true;
  private lastFootstepTime = 0;

  // Shared procedural pink-ish noise buffer for rain, thunder & blade hiss
  private noiseBuffer: AudioBuffer | null = null;
  private userInteracted = false;

  // Continuous chapter ambience nodes (rain / wind / caldera rumble)
  private rainDesired = false;
  private ambienceKind: 'rain' | 'wind_leaves' | 'sandstorm' | 'snow' | 'embers' | 'stars' = 'rain';
  private windBoost01 = 0;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilterLp: BiquadFilterNode | null = null;
  private rainFilterHp: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  // Continuous proximity-modulated circular sawblade loop
  private bladeStarted = false;
  private bladeMasterGain: GainNode | null = null;
  private bladeOsc: OscillatorNode | null = null;
  private bladeFilter: BiquadFilterNode | null = null;

  // Copyright-safe Mario-inspired retro platformer background chiptune sequencer
  private musicDesired = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;
  private musicNextNoteTime = 0;
  private musicChapter = 1;
  private inBonusRoom = false;
  private musicMasterGain: GainNode | null = null;

  private masterComp: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const anyOn = this.musicEnabled || this.soundEnabled;
    this.masterGain.gain.setTargetAtTime(anyOn ? 1.0 : 0.0001, this.ctx.currentTime, 0.03);
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.syncMasterGain();
    if (!enabled) {
      this.stopMusicLoop();
      return;
    }
    if (this.musicDesired && this.userInteracted) {
      this.startMusicLoop();
    }
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    this.syncMasterGain();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (!enabled) {
        if (this.rainGain) {
          this.rainGain.gain.setTargetAtTime(0, now, 0.03);
        }
        if (this.bladeMasterGain) {
          this.bladeMasterGain.gain.setTargetAtTime(0, now, 0.03);
        }
      } else if (this.userInteracted && this.rainDesired) {
        this.startOrUpdateAmbience(true);
      }
    }
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  public setMuted(muted: boolean): void {
    this.setMusicEnabled(!muted);
    this.setSoundEnabled(!muted);
  }

  public isMuted(): boolean {
    return !this.musicEnabled && !this.soundEnabled;
  }

  public unlock(): void {
    this.userInteracted = true;
    const ctx = this.ensureContext(true);
    if (!ctx) return;

    // Hardware audio wake-up with 1-sample silent buffer inside synchronous user gesture
    try {
      const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore if already unlocked
    }

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.rainDesired && this.soundEnabled) {
          this.startOrUpdateAmbience(true);
        }
        if (this.musicDesired && this.musicEnabled) {
          this.startMusicLoop();
        }
      }).catch(() => undefined);
    } else {
      if (this.rainDesired && this.soundEnabled) {
        this.startOrUpdateAmbience(true);
      }
      if (this.musicDesired && this.musicEnabled) {
        this.startMusicLoop();
      }
    }
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    if (!this.masterComp || !this.masterGain) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(14, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.15, ctx.currentTime);

      const out = ctx.createGain();
      const anyOn = this.musicEnabled || this.soundEnabled;
      out.gain.setValueAtTime(anyOn ? 1.0 : 0.0001, ctx.currentTime);
      comp.connect(out);
      out.connect(ctx.destination);

      this.masterComp = comp;
      this.masterGain = out;
    }
    return this.masterComp;
  }

  private ensureContext(allowWhenDisabled = false): AudioContext | null {
    const anyOn = this.musicEnabled || this.soundEnabled;
    if ((!anyOn && !allowWhenDisabled) || typeof window === 'undefined') {
      return null;
    }
    if (!this.userInteracted && !allowWhenDisabled) {
      return null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended' && this.userInteracted) {
      this.ctx.resume().catch(() => undefined);
    }
    this.getOutputNode(this.ctx);
    return this.ctx;
  }

  private withRunningContext(fn: (ctx: AudioContext, dest: AudioNode) => void): void {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const dest = this.getOutputNode(ctx);
    if (ctx.state === 'running') {
      fn(ctx, dest);
    } else if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.soundEnabled && ctx.state === 'running') {
          fn(ctx, dest);
        }
      }).catch(() => undefined);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 3);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private startOrUpdateAmbience(active: boolean): void {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    const now = ctx.currentTime;

    let hpFreq = 260;
    let lpFreq = 1250;
    let baseVol = 0;

    if (this.ambienceKind === 'wind_leaves' || this.ambienceKind === 'sandstorm') {
      hpFreq = 180 + this.windBoost01 * 120;
      lpFreq = 580 + this.windBoost01 * 620;
      baseVol = this.windBoost01 > 0.05 ? 0.015 + this.windBoost01 * 0.04 : 0;
    } else if (this.ambienceKind === 'embers') {
      hpFreq = 45;
      lpFreq = 290;
      baseVol = 0.022;
    } else {
      // Rain, snow, stars: zero continuous hiss so chiptune music & SFX sound crystal clear
      baseVol = 0;
    }

    const shouldPlay = active && this.soundEnabled && ctx.state === 'running' && baseVol > 0;
    if (!shouldPlay) {
      if (this.rainGain) {
        this.rainGain.gain.setTargetAtTime(0, now, 0.04);
      }
      return;
    }

    if (!this.rainSource || !this.rainGain || !this.rainFilterHp || !this.rainFilterLp) {
      const source = ctx.createBufferSource();
      source.buffer = this.getNoiseBuffer(ctx);
      source.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(hpFreq, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(lpFreq, now);
      lp.Q.setValueAtTime(0.45, now);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0, now);

      source.connect(hp);
      hp.connect(lp);
      lp.connect(master);
      master.connect(this.getOutputNode(ctx));
      source.start(now);

      this.rainSource = source;
      this.rainFilterHp = hp;
      this.rainFilterLp = lp;
      this.rainGain = master;
    }

    this.rainFilterHp.frequency.setTargetAtTime(hpFreq, now, 0.15);
    this.rainFilterLp.frequency.setTargetAtTime(lpFreq, now, 0.15);
    this.rainGain.gain.setTargetAtTime(baseVol, now, 0.2);
  }

  public setRainActive(active: boolean): void {
    this.rainDesired = active;
    if (!this.ctx && !active) return;
    this.startOrUpdateAmbience(active);
  }

  public setChapterAmbience(
    kind: 'rain' | 'wind_leaves' | 'sandstorm' | 'snow' | 'embers' | 'stars',
    active: boolean,
    chapterNumber = this.musicChapter
  ): void {
    this.ambienceKind = kind;
    this.rainDesired = active;
    this.musicChapter = chapterNumber;
    this.setMusicActive(active, chapterNumber);
    if (!this.ctx && !active) return;
    this.startOrUpdateAmbience(active);
  }

  public setBonusRoomMode(inBonus: boolean): void {
    this.inBonusRoom = inBonus;
  }

  public setMusicActive(active: boolean, chapterNumber = this.musicChapter): void {
    this.musicChapter = chapterNumber;
    this.musicDesired = active;
    if (!active) {
      this.stopMusicLoop();
      return;
    }
    if (this.musicEnabled && this.userInteracted) {
      this.startMusicLoop();
    }
  }

  public duckMusic(durationSec = 0.45): void {
    if (!this.ctx || !this.musicMasterGain) return;
    const now = this.ctx.currentTime;
    this.musicMasterGain.gain.cancelScheduledValues(now);
    this.musicMasterGain.gain.setTargetAtTime(0.08, now, 0.02);
    this.musicMasterGain.gain.setTargetAtTime(this.musicEnabled ? 1.0 : 0, now + durationSec, 0.12);
  }

  private startMusicLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicEnabled || !this.musicDesired) return;
    const dest = this.getOutputNode(ctx);
    if (!this.musicMasterGain) {
      this.musicMasterGain = ctx.createGain();
      this.musicMasterGain.gain.setValueAtTime(1.0, ctx.currentTime);
      this.musicMasterGain.connect(dest);
    } else {
      this.musicMasterGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.04);
    }
    if (this.musicTimerId !== null) return;

    this.musicNextNoteTime = ctx.currentTime + 0.02;
    if (ctx.state === 'running') {
      this.scheduleMusicSteps();
    }
    this.musicTimerId = window.setInterval(() => {
      this.scheduleMusicSteps();
    }, 35);
  }

  private stopMusicLoop(): void {
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (this.ctx && this.musicMasterGain) {
      this.musicMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  private scheduleMusicSteps(): void {
    if (!this.ctx || !this.musicMasterGain || !this.musicDesired || !this.musicEnabled) return;
    if (this.ctx.state !== 'running') return;

    // 64-step original Mario-spirited bouncy arcade chiptune loop (16th-note grid at ~134 BPM -> 0.112s/step)
    // Frequencies in G major / mixolydian adventure feel — 100% original composition (copyright-safe)
    const leadPattern: ReadonlyArray<number> = [
      // Bar 1 (G)
      392.00, 0, 493.88, 587.33,  0, 523.25, 493.88, 0,
      440.00, 0, 493.88, 392.00,  0, 329.63, 293.66, 0,
      // Bar 2 (C -> D)
      329.63, 0, 392.00, 523.25,  0, 493.88, 440.00, 0,
      493.88, 440.00, 392.00, 0,  440.00, 0, 587.33, 0,
      // Bar 3 (G -> Em)
      392.00, 0, 587.33, 659.25,  0, 587.33, 523.25, 493.88,
      440.00, 0, 493.88, 523.25,  493.88, 0, 392.00, 0,
      // Bar 4 (C -> D -> G)
      523.25, 0, 659.25, 587.33,  523.25, 0, 493.88, 440.00,
      392.00, 440.00, 493.88, 0,  587.33, 0, 392.00, 0,
    ];

    const bassPattern: ReadonlyArray<number> = [
      // Bar 1 (G walk)
      196.00, 0, 246.94, 0,  293.66, 0, 246.94, 0,
      196.00, 0, 220.00, 0,  246.94, 0, 146.83, 0,
      // Bar 2 (C -> D walk)
      130.81, 0, 164.81, 0,  196.00, 0, 164.81, 0,
      146.83, 0, 185.00, 0,  220.00, 0, 146.83, 0,
      // Bar 3 (G -> Em walk)
      196.00, 0, 246.94, 0,  293.66, 0, 246.94, 0,
      164.81, 0, 196.00, 0,  246.94, 0, 164.81, 0,
      // Bar 4 (C -> D -> G turnaround)
      130.81, 0, 196.00, 0,  146.83, 0, 220.00, 0,
      196.00, 0, 146.83, 0,  196.00, 0, 0, 0,
    ];

    // Subtle key transposition per chapter so each world sounds fresh (Ch5 minor-ish energy, Ch6 bright cosmic lift)
    const transposeMap: Record<number, number> = {
      1: 1.0,      // G major
      2: 1.05946,  // Ab major (sunny lift)
      3: 0.94387,  // F# / warm desert feel
      4: 1.12246,  // A major (crisp ice sparkle)
      5: 0.89090,  // F major (urgent volcano drive)
      6: 1.18921,  // Bb major (cosmic space lift)
    };
    const pitchScale = transposeMap[this.musicChapter] ?? 1.0;
    const stepDur = this.inBonusRoom ? 0.108 : this.musicChapter === 5 ? 0.105 : 0.114;

    if (this.musicNextNoteTime < this.ctx.currentTime - 0.05) {
      this.musicNextNoteTime = this.ctx.currentTime + 0.02;
    }

    if (this.inBonusRoom) {
      // Original secret underground cavern bass + sparkle arpeggio (copyright-safe)
      const bonusBass: ReadonlyArray<number> = [
        130.81, 0, 155.56, 0, 174.61, 0, 196.0, 0,
        130.81, 0, 196.0, 0, 174.61, 0, 155.56, 0,
        116.54, 0, 146.83, 0, 174.61, 0, 196.0, 0,
        146.83, 0, 174.61, 0, 196.0, 0, 155.56, 0,
      ];
      const bonusLead: ReadonlyArray<number> = [
        523.25, 0, 622.25, 0, 783.99, 0, 622.25, 0,
        0, 523.25, 587.33, 0, 783.99, 0, 0, 0,
        466.16, 0, 587.33, 0, 698.46, 0, 587.33, 0,
        0, 466.16, 523.25, 0, 783.99, 0, 622.25, 0,
      ];
      while (this.musicNextNoteTime < this.ctx.currentTime + 0.16) {
        const idx = this.musicStep % bonusBass.length;
        const t = this.musicNextNoteTime;
        const bFreq = bonusBass[idx];
        const lFreq = bonusLead[idx];
        if (bFreq > 0) {
          this.playMusicTone(t, bFreq, stepDur * 1.4, 'triangle', 0.13, 620);
        }
        if (lFreq > 0) {
          this.playMusicTone(t, lFreq, stepDur * 0.8, 'square', 0.065, 1900);
        }
        if (idx % 4 === 2) {
          this.playMusicHat(t);
        }
        this.musicNextNoteTime += stepDur;
        this.musicStep = (this.musicStep + 1) % 64;
      }
      return;
    }

    while (this.musicNextNoteTime < this.ctx.currentTime + 0.16) {
      const idx = this.musicStep % leadPattern.length;
      const t = this.musicNextNoteTime;
      const leadFreq = leadPattern[idx];
      const bassFreq = bassPattern[idx];

      if (leadFreq > 0) {
        this.playMusicTone(t, leadFreq * pitchScale, stepDur * 0.88, 'square', 0.08, 2400);
      }
      if (bassFreq > 0) {
        this.playMusicTone(t, bassFreq * pitchScale, stepDur * 1.35, 'triangle', 0.11, 780);
      }
      // Crisp upbeat off-beat rhythm pulse on steps 2, 6, 10, 14...
      if (idx % 4 === 2) {
        this.playMusicHat(t);
      }

      this.musicNextNoteTime += stepDur;
      this.musicStep = (this.musicStep + 1) % leadPattern.length;
    }
  }

  private playMusicTone(
    when: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    cutoffHz: number
  ): void {
    if (!this.ctx || !this.musicMasterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, when);

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0005, when + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicMasterGain);

    osc.start(when);
    osc.stop(when + dur + 0.015);
  }

  private playMusicHat(when: number): void {
    if (!this.ctx || !this.musicMasterGain) return;
    const osc = this.ctx.createOscillator();
    const hp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2400, when);
    osc.frequency.exponentialRampToValueAtTime(850, when + 0.022);
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1400, when);
    gain.gain.setValueAtTime(0.032, when);
    gain.gain.exponentialRampToValueAtTime(0.0005, when + 0.024);

    osc.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicMasterGain);
    osc.start(when);
    osc.stop(when + 0.03);
  }

  public updateWindIntensity(intensity01: number): void {
    const clamped = Math.max(0, Math.min(1, intensity01));
    if (Math.abs(clamped - this.windBoost01) < 0.03) return;
    this.windBoost01 = clamped;
    if (this.rainDesired && this.ctx && this.soundEnabled) {
      this.startOrUpdateAmbience(true);
    }
  }

  public updateSawbladeProximity(proximity01: number): void {
    const clamped = Math.max(0, Math.min(1, proximity01));
    if (!this.soundEnabled || clamped <= 0.02) {
      if (this.bladeMasterGain && this.ctx) {
        this.bladeMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (!this.bladeStarted) {
      this.bladeStarted = true;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0, now);
      master.connect(this.getOutputNode(ctx));

      // 1. Metallic circular saw tooth whine + rotational chatter AM
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, now);

      const toothFilter = ctx.createBiquadFilter();
      toothFilter.type = 'bandpass';
      toothFilter.frequency.setValueAtTime(680, now);
      toothFilter.Q.setValueAtTime(2.2, now);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.55, now);

      // 22 Hz tooth-chatter LFO modulating saw resonance
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(22, now);
      lfoGain.gain.setValueAtTime(180, now);
      lfo.connect(lfoGain);
      lfoGain.connect(toothFilter.frequency);
      lfo.start(now);

      osc.connect(toothFilter);
      toothFilter.connect(oscGain);
      oscGain.connect(master);
      osc.start(now);

      // 2. High metallic air-shear hiss layer
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.getNoiseBuffer(ctx);
      hiss.loop = true;

      const hissFilter = ctx.createBiquadFilter();
      hissFilter.type = 'bandpass';
      hissFilter.frequency.setValueAtTime(2400, now);
      hissFilter.Q.setValueAtTime(2.8, now);

      const hissGain = ctx.createGain();
      hissGain.gain.setValueAtTime(0.85, now);

      hiss.connect(hissFilter);
      hissFilter.connect(hissGain);
      hissGain.connect(master);
      hiss.start(now);

      this.bladeMasterGain = master;
      this.bladeOsc = osc;
      this.bladeFilter = toothFilter;
    }

    if (this.bladeMasterGain && this.bladeOsc && this.bladeFilter) {
      const targetVol = clamped * clamped * 0.085;
      this.bladeMasterGain.gain.setTargetAtTime(targetVol, now, 0.05);
      this.bladeOsc.frequency.setTargetAtTime(158 + clamped * 52, now, 0.06);
      this.bladeFilter.frequency.setTargetAtTime(560 + clamped * 520, now, 0.06);
    }
  }

  public playThunder(strength = 1): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const buffer = this.getNoiseBuffer(ctx);
      const amp = Math.max(0.4, Math.min(1.2, strength));

      // 1. Sharp initial cloud-bolt electrical snap
      const crack = ctx.createBufferSource();
      crack.buffer = buffer;
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(1150, now);
      crackFilter.frequency.exponentialRampToValueAtTime(240, now + 0.16);
      crackFilter.Q.setValueAtTime(1.1, now);

      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.18 * amp, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      crack.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(dest);
      crack.start(now, Math.random() * 1.2, 0.22);

      // 2. Deep rolling thunder rumble (main + secondary echo)
      [0.05, 0.38].forEach((offset, idx) => {
        const t = now + offset;
        const dur = idx === 0 ? 1.85 : 1.45;
        const rumble = ctx.createBufferSource();
        rumble.buffer = buffer;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(idx === 0 ? 360 : 240, t);
        lp.frequency.exponentialRampToValueAtTime(58, t + dur);
        lp.Q.setValueAtTime(1.3, t);

        const rGain = ctx.createGain();
        const peak = (idx === 0 ? 0.34 : 0.2) * amp;
        rGain.gain.setValueAtTime(0.001, t);
        rGain.gain.linearRampToValueAtTime(peak, t + 0.09);
        rGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        rumble.connect(lp);
        lp.connect(rGain);
        rGain.connect(dest);
        rumble.start(t, Math.random() * 0.9, dur + 0.05);
      });

      // 3. Sub-bass chest thump
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(58, now + 0.04);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.9);
      subGain.gain.setValueAtTime(0.12 * amp, now + 0.04);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      sub.connect(subGain);
      subGain.connect(dest);
      sub.start(now + 0.04);
      sub.stop(now + 0.98);
    });
  }

  private pitchVar(base: number, spread = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  public playFootstep(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      if (now - this.lastFootstepTime < 0.17) return;
      this.lastFootstepTime = now;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.pitchVar(135), now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.045);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.055);
    });
  }

  public playJump(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const startFreq = this.pitchVar(310, 0.05);

      // Punchy filtered-square retro hop voice (clear on laptop & phone speakers)
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 2.45, now + 0.14);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.17);

      // Warm triangle octave lift for springy arcade bounce
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(startFreq * 1.5, now);
      body.frequency.exponentialRampToValueAtTime(startFreq * 3.1, now + 0.11);
      bGain.gain.setValueAtTime(0.16, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      body.connect(bGain);
      bGain.connect(dest);
      body.start(now);
      body.stop(now + 0.13);
    });
  }

  public playBounce(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.25);

      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.27);
    });
  }

  public playLand(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.pitchVar(120), now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.07);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  public playTrapdoor(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;

      [220, 311].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(this.pitchVar(freq, 0.05), now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.14);

        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + 0.16);
      });
    });
  }

  public playSpikeSlam(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.13);
    });
  }

  public playGravityFlip(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.16);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.19);
    });
  }

  public playDoorRun(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      [523, 659, 784, 659].forEach((freq, i) => {
        const t = now + i * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.13, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.055);
      });
    });
  }

  public playDeath(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;

      const whistle = ctx.createOscillator();
      const wGain = ctx.createGain();
      whistle.type = 'sine';
      whistle.frequency.setValueAtTime(780, now);
      whistle.frequency.exponentialRampToValueAtTime(160, now + 0.28);
      wGain.gain.setValueAtTime(0.18, now);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      whistle.connect(wGain);
      wGain.connect(dest);
      whistle.start(now);
      whistle.stop(now + 0.31);

      const bonk = ctx.createOscillator();
      const bGain = ctx.createGain();
      bonk.type = 'triangle';
      bonk.frequency.setValueAtTime(175, now);
      bonk.frequency.exponentialRampToValueAtTime(55, now + 0.14);
      bGain.gain.setValueAtTime(0.24, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      bonk.connect(bGain);
      bGain.connect(dest);
      bonk.start(now);
      bonk.stop(now + 0.16);
    });
  }

  public playVictory(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      // Original bright D-major arcade fanfare (copyright-safe)
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((freq, i) => {
        const t = now + i * 0.085;
        const dur = i === notes.length - 1 ? 0.38 : 0.22;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + dur + 0.02);

        const body = ctx.createOscillator();
        const bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(freq, t);
        bGain.gain.setValueAtTime(0.18, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        body.connect(bGain);
        bGain.connect(dest);
        body.start(t);
        body.stop(t + dur + 0.02);
      });
    });
  }

  public playIcicleSnap(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.11);
    });
  }

  public playGeyserErupt(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(280, now);
      bp.frequency.exponentialRampToValueAtTime(720, now + 0.25);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
      src.start(now, Math.random() * 0.5, 0.36);
    });
  }

  public playCoin(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      // Loud, unmistakable retro coin collect chime (A5 -> D6 -> A6 crystal sparkle, copyright-safe)
      const notes = [880.0, 1174.66, 1760.0];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.045;
        const dur = idx === notes.length - 1 ? 0.28 : 0.085;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(4200, t);
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + dur + 0.02);

        const sparkle = ctx.createOscillator();
        const sGain = ctx.createGain();
        sparkle.type = 'triangle';
        sparkle.frequency.setValueAtTime(freq * 1.5, t);
        sGain.gain.setValueAtTime(0.14, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.9);
        sparkle.connect(sGain);
        sGain.connect(dest);
        sparkle.start(t);
        sparkle.stop(t + dur + 0.015);
      });
    });
  }

  public playBlockBump(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.085);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.105);
    });
  }

  public playStomp(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;

      const pop = ctx.createOscillator();
      const pGain = ctx.createGain();
      pop.type = 'triangle';
      pop.frequency.setValueAtTime(280, now);
      pop.frequency.exponentialRampToValueAtTime(590, now + 0.09);
      pGain.gain.setValueAtTime(0.2, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      pop.connect(pGain);
      pGain.connect(dest);
      pop.start(now);
      pop.stop(now + 0.13);

      const thud = ctx.createOscillator();
      const tGain = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(140, now);
      thud.frequency.exponentialRampToValueAtTime(65, now + 0.065);
      tGain.gain.setValueAtTime(0.18, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      thud.connect(tGain);
      tGain.connect(dest);
      thud.start(now);
      thud.stop(now + 0.085);
    });
  }

  public playPipeWarp(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const notes = [440, 330, 247, 185];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 0.05);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.065);
      });
    });
  }

  public playCheckpoint(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (idx === 2 ? 0.28 : 0.12));
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    });
  }

  public playPowerUp(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const notes = [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.048;
        const dur = idx === notes.length - 1 ? 0.24 : 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + dur + 0.02);

        const body = ctx.createOscillator();
        const bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(freq * 0.5, t);
        bGain.gain.setValueAtTime(0.14, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        body.connect(bGain);
        bGain.connect(dest);
        body.start(t);
        body.stop(t + dur + 0.02);
      });
    });
  }

  public playPowerDown(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const notes = [659.25, 523.25, 392.0, 293.66];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.052;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.1);
      });
    });
  }

  public playBrickBreak(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.11);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.13);

      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(bp);
      bp.connect(nGain);
      nGain.connect(dest);
      src.start(now, Math.random() * 0.5, 0.1);
    });
  }

  public playShellKick(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.11);
    });
  }

  public playClick(): void {
    this.withRunningContext((ctx, dest) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.05);
    });
  }
}

export const SoundEngine = new SoundEngineImpl();
