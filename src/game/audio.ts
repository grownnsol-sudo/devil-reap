class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastFootstepTime = 0;

  // Shared procedural pink-ish noise buffer for rain, thunder & blade hiss
  private noiseBuffer: AudioBuffer | null = null;
  private userInteracted = false;

  // Continuous soft rain ambience nodes
  private rainDesired = false;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  // Continuous proximity-modulated circular sawblade loop
  private bladeStarted = false;
  private bladeMasterGain: GainNode | null = null;
  private bladeOsc: OscillatorNode | null = null;
  private bladeFilter: BiquadFilterNode | null = null;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (muted) {
        if (this.rainGain) {
          this.rainGain.gain.setTargetAtTime(0.0001, now, 0.05);
        }
        if (this.bladeMasterGain) {
          this.bladeMasterGain.gain.setTargetAtTime(0.0001, now, 0.04);
        }
      } else if (this.rainDesired && this.userInteracted) {
        this.startOrUpdateRain(true);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    this.userInteracted = true;
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.rainDesired && !this.muted) {
          this.startOrUpdateRain(true);
        }
      }).catch(() => undefined);
    } else if (this.rainDesired && !this.muted) {
      this.startOrUpdateRain(true);
    }
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if (!this.userInteracted || (this.muted && !allowWhenMuted) || typeof window === 'undefined') {
      return null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    // 3-second seamless pink-tinted noise buffer (soft, natural rain & rumble texture)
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
    // Crossfade start & end 1024 samples so loop has zero click
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private startOrUpdateRain(active: boolean): void {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    const now = ctx.currentTime;

    if (!this.rainSource || !this.rainGain) {
      const source = ctx.createBufferSource();
      source.buffer = this.getNoiseBuffer(ctx);
      source.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(260, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1250, now);
      lp.Q.setValueAtTime(0.45, now);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);

      // Gentle slow LFO swell so rainfall sounds natural
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.17, now);
      lfoGain.gain.setValueAtTime(0.006, now);
      lfo.connect(lfoGain);
      lfoGain.connect(master.gain);
      lfo.start(now);

      source.connect(hp);
      hp.connect(lp);
      lp.connect(master);
      master.connect(ctx.destination);
      source.start(now);

      this.rainSource = source;
      this.rainGain = master;
    }

    const target = active && !this.muted && ctx.state === 'running' ? 0.038 : 0.0001;
    this.rainGain.gain.setTargetAtTime(target, now, 0.22);
  }

  public setRainActive(active: boolean): void {
    this.rainDesired = active;
    if (!this.ctx && !active) return;
    this.startOrUpdateRain(active);
  }

  public updateSawbladeProximity(proximity01: number): void {
    const clamped = Math.max(0, Math.min(1, proximity01));
    if (this.muted || clamped <= 0.02) {
      if (this.bladeMasterGain && this.ctx) {
        this.bladeMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (!this.bladeStarted) {
      this.bladeStarted = true;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.connect(ctx.destination);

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
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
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
    crackGain.connect(ctx.destination);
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
      rGain.connect(ctx.destination);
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
    subGain.connect(ctx.destination);
    sub.start(now + 0.04);
    sub.stop(now + 0.98);
  }

  private pitchVar(base: number, spread = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  public playFootstep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastFootstepTime < 0.17) return;
    this.lastFootstepTime = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.pitchVar(130), now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.045);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = this.pitchVar(230);
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 2.1, now + 0.13);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playBounce(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.25);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public playLand(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.pitchVar(115), now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.07);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playTrapdoor(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [220, 311].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(this.pitchVar(freq, 0.05), now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.14);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    });
  }

  public playSpikeSlam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playGravityFlip(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.16);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playDoorRun(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784, 659].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }

  public playDeath(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const whistle = ctx.createOscillator();
    const wGain = ctx.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(780, now);
    whistle.frequency.exponentialRampToValueAtTime(160, now + 0.28);
    wGain.gain.setValueAtTime(0.16, now);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    whistle.connect(wGain);
    wGain.connect(ctx.destination);
    whistle.start(now);
    whistle.stop(now + 0.31);

    const bonk = ctx.createOscillator();
    const bGain = ctx.createGain();
    bonk.type = 'triangle';
    bonk.frequency.setValueAtTime(175, now);
    bonk.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    bGain.gain.setValueAtTime(0.22, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    bonk.connect(bGain);
    bGain.connect(ctx.destination);
    bonk.start(now);
    bonk.stop(now + 0.16);
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.04);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }
}

export const SoundEngine = new SoundEngineImpl();
