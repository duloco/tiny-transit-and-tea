export class AudioSystem {
  private ctx: AudioContext | null = null;
  private muted = false;
  private rainEnabled = false;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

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
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(
        !this.muted && this.rainEnabled ? 0.045 : 0,
        this.ctx.currentTime,
        0.15,
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleRain(): boolean {
    this.unlock();
    this.rainEnabled = !this.rainEnabled;
    if (this.rainEnabled && !this.rainSource) {
      this.startRainLoop();
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(
        !this.muted && this.rainEnabled ? 0.045 : 0,
        this.ctx.currentTime,
        0.25,
      );
    }
    return this.rainEnabled;
  }

  public playPlaceTrack(): void {
    this.playTone(320 * this.jitter(), 180, 0.06, 'triangle', 0.09);
  }

  public playPlaceProp(): void {
    this.playTone(240 * this.jitter(), 420, 0.08, 'sine', 0.1);
  }

  public playRemove(): void {
    this.playTone(200 * this.jitter(), 95, 0.07, 'sine', 0.08);
  }

  public playSwitch(): void {
    this.playTone(520 * this.jitter(), 680, 0.05, 'triangle', 0.08);
  }

  public playWhistle(): void {
    if (this.muted) return;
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
    if (this.muted) return;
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
    if (this.muted) return;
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
    if (this.muted) return;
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
