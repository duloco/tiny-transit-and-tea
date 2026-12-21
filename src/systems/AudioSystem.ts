export interface AudioChannelState {
  train: boolean;
  whistle: boolean;
  sfx: boolean;
  rain: boolean;
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private muted = false;
  private channels: AudioChannelState = {
    train: true,
    whistle: true,
    sfx: true,
    rain: true,
  };
  private rainEnabled = false;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private chugTimer = 0;
  private chugStep = 0;
  private trainNoiseBuffer: AudioBuffer | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private airGain: GainNode | null = null;
  private airFilter: BiquadFilterNode | null = null;

  public unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncRainGain(0.15);
    if (this.muted && this.ctx) {
      if (this.humGain) this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      if (this.airGain) this.airGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getChannels(): AudioChannelState {
    return { ...this.channels };
  }

  public setChannel(channel: keyof AudioChannelState, enabled: boolean): void {
    this.channels[channel] = enabled;
    if (channel === 'rain') {
      this.syncRainGain(0.15);
    }
    if (channel === 'train' && !enabled && this.ctx) {
      if (this.humGain) this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      if (this.airGain) this.airGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    }
  }

  public setChannels(state: Partial<AudioChannelState>): void {
    for (const key of ['train', 'whistle', 'sfx', 'rain'] as const) {
      if (typeof state[key] === 'boolean') {
        this.setChannel(key, state[key]);
      }
    }
  }

  private syncRainGain(timeConstant: number): void {
    if (this.rainGain && this.ctx) {
      const on = !this.muted && this.channels.rain && this.rainEnabled;
      this.rainGain.gain.setTargetAtTime(on ? 0.045 : 0, this.ctx.currentTime, timeConstant);
    }
  }

  public toggleRain(): boolean {
    return this.setRainEnabled(!this.rainEnabled);
  }

  public setRainEnabled(enabled: boolean): boolean {
    this.unlock();
    this.rainEnabled = enabled;
    if (this.rainEnabled && !this.rainSource) {
      this.startRainLoop();
    }
    this.syncRainGain(0.25);
    return this.rainEnabled;
  }

  public playPlaceTrack(): void {
    if (!this.channels.sfx) return;
    this.playTone(320 * this.jitter(), 180, 0.06, 'triangle', 0.09);
  }

  public playPlaceProp(): void {
    if (!this.channels.sfx) return;
    this.playTone(240 * this.jitter(), 420, 0.08, 'sine', 0.1);
  }

  public playRemove(): void {
    if (!this.channels.sfx) return;
    this.playTone(200 * this.jitter(), 95, 0.07, 'sine', 0.08);
  }

  public playSwitch(): void {
    if (!this.channels.sfx) return;
    this.playTone(520 * this.jitter(), 680, 0.05, 'triangle', 0.08);
  }

  public playWhistle(): void {
    if (this.muted || !this.channels.whistle) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(523.25, now); // C5
    osc2.frequency.setValueAtTime(659.25, now); // E5

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.44);
    osc2.stop(now + 0.44);
  }

  public playChooChoo(): void {
    if (this.muted || !this.channels.whistle) return;
    this.unlock();
    if (!this.ctx) return;

    const triggerBlast = (startOffset: number, duration: number, peakGain: number): void => {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + startOffset;
      const freqs: [number, OscillatorType, number][] = [
        [392.0, 'sine', 1.0], // G4 (richer lower whistle body)
        [493.88, 'triangle', 0.78], // B4
        [587.33, 'sine', 0.45], // D5
      ];
      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.001, t0);
      master.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.11);
      master.gain.setValueAtTime(peakGain * 0.92, t0 + duration * 0.62);
      master.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      master.connect(this.ctx.destination);

      for (const [freq, type, weight] of freqs) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.97, t0 + duration);
        g.gain.setValueAtTime(weight, t0);
        osc.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + duration + 0.04);
      }
    };

    // Slower, warmer cozy double steam whistle: tchoooo... tchoooooo!
    triggerBlast(0, 0.52, 0.062);
    triggerBlast(0.7, 0.88, 0.072);
  }

  public playShinkansenChime(): void {
    if (this.muted || !this.channels.whistle) return;
    this.unlock();
    if (!this.ctx) return;

    // Gentle cozy Shinkansen departure chime (E5 - G#5 - B5 - E6)
    const notes: [number, number][] = [
      [659.25, 0.0],
      [830.61, 0.14],
      [987.77, 0.28],
      [1318.51, 0.44],
    ];
    for (const [freq, offset] of notes) {
      const t0 = this.ctx.currentTime + offset;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.58);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    }
  }

  public playSmokePoof(): void {
    if (this.muted || !this.channels.whistle) return;
    this.unlock();
    if (!this.ctx) return;

    const duration = 0.42;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(220, this.ctx.currentTime + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.24, this.ctx.currentTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    src.stop(this.ctx.currentTime + duration);
  }

  /**
   * Very gentle continuous train ambience synchronized with speed.
   * Keeps volume intentionally low so it stays relaxing even during long sessions.
   */
  public updateTrainAmbience(
    dt: number,
    speedRatio: number,
    style: 'steam' | 'shinkansen',
    inTunnel: boolean,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.6, speedRatio));

    if (this.muted || !this.channels.train || clamped < 0.03) {
      if (this.humGain) this.humGain.gain.setTargetAtTime(0, now, 0.12);
      if (this.airGain) this.airGain.gain.setTargetAtTime(0, now, 0.12);
      this.chugTimer = 0;
      return;
    }

    if (style === 'shinkansen') {
      this.ensureShinkansenNodes();
      if (this.humOsc && this.humGain && this.airGain && this.airFilter) {
        const pitch = 108 + clamped * 58;
        this.humOsc.frequency.setTargetAtTime(pitch, now, 0.055);
        this.humGain.gain.setTargetAtTime(0.0018 + clamped * 0.0018, now, 0.045);
        this.airFilter.frequency.setTargetAtTime(inTunnel ? 310 : 520 + clamped * 160, now, 0.055);
        this.airGain.gain.setTargetAtTime(0.0028 + clamped * 0.0032, now, 0.045);
      }
      this.chugTimer = 0;
      return;
    }

    // Fade Shinkansen continuous nodes off when running the steam locomotive
    if (this.humGain) this.humGain.gain.setTargetAtTime(0, now, 0.08);
    if (this.airGain) this.airGain.gain.setTargetAtTime(0, now, 0.08);

    // Subtle rhythmic steam chug ("tch-tch...") scaled gently by speed
    const interval = Math.max(0.14, Math.min(0.42, 0.27 / Math.max(0.32, clamped)));
    this.chugTimer += dt;
    if (this.chugTimer >= interval) {
      this.chugTimer -= interval;
      this.chugStep = (this.chugStep + 1) % 4;
      const accent = this.chugStep === 0 ? 1.15 : this.chugStep === 2 ? 0.92 : 0.75;
      this.playSoftChug(accent * Math.min(1.05, 0.78 + clamped * 0.28), inTunnel);
    }
  }

  private ensureTrainNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.trainNoiseBuffer) return this.trainNoiseBuffer;
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.trainNoiseBuffer = buf;
    return buf;
  }

  private ensureShinkansenNodes(): void {
    if (!this.ctx || this.humOsc) return;
    const buf = this.ensureTrainNoiseBuffer();
    if (!buf) return;

    const osc = this.ctx.createOscillator();
    const hGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 120;
    hGain.gain.value = 0;
    osc.connect(hGain);
    hGain.connect(this.ctx.destination);
    osc.start();
    this.humOsc = osc;
    this.humGain = hGain;

    const airSrc = this.ctx.createBufferSource();
    airSrc.buffer = buf;
    airSrc.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.85;
    const aGain = this.ctx.createGain();
    aGain.gain.value = 0;
    airSrc.connect(filter);
    filter.connect(aGain);
    aGain.connect(this.ctx.destination);
    airSrc.start();
    this.airFilter = filter;
    this.airGain = aGain;
  }

  private playSoftChug(volumeScale: number, inTunnel: boolean): void {
    if (!this.ctx) return;
    const buf = this.ensureTrainNoiseBuffer();
    if (!buf) return;
    const now = this.ctx.currentTime;
    const dur = 0.095;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = inTunnel ? 300 : 460;
    const g = this.ctx.createGain();
    const peak = 0.0085 * volumeScale;
    g.gain.setValueAtTime(0.0005, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    const offset = Math.random() * 1.1;
    src.start(now, offset, dur + 0.01);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private startRainLoop(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brownish noise for gentle rain
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.5;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.rainSource = src;
    this.rainGain = gain;
  }

  private jitter(): number {
    return 0.92 + Math.random() * 0.16;
  }
}
