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
