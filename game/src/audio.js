// Every sound in CORONA is synthesised with the Web Audio API: no audio files, nothing to load.
// Short oscillators and filtered noise, one method per event the world reports. The context is
// created lazily on the first user gesture (browsers refuse it sooner) and M mutes the master.

export class SoundSynth {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
  }

  /** Create or resume the context; call from any user gesture. Safe to call every frame. */
  unlock() {
    if (this.context === null) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      this.context = new AudioContextCtor();
      this.master = this.context.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') this.context.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.32;
    return this.muted;
  }

  /** One oscillator blip: frequency glides from `from` to `to` over `seconds`. */
  blip(from, to, seconds, type = 'square', volume = 0.5) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  /** A burst of filtered noise, for explosions and impacts. */
  noise(seconds, volume = 0.6, cutoff = 1200) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const length = Math.max(1, Math.floor(this.context.sampleRate * seconds));
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + seconds);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t);
  }

  shoot() { this.blip(880, 320, 0.09, 'square', 0.16); }
  explosion(big = false) { this.noise(big ? 0.42 : 0.2, big ? 0.8 : 0.45, big ? 900 : 1500); }
  brink() { this.blip(1320, 1760, 0.12, 'sine', 0.3); }
  heartHit() { this.noise(0.5, 0.9, 500); this.blip(160, 40, 0.5, 'sawtooth', 0.5); }
  shipDown() { this.blip(520, 60, 0.45, 'sawtooth', 0.4); this.noise(0.3, 0.5, 800); }
  shieldBlock() { this.blip(300, 900, 0.2, 'triangle', 0.5); }
  pickup() { this.blip(660, 660, 0.07, 'sine', 0.3); setTimeout(() => this.blip(990, 990, 0.1, 'sine', 0.3), 60); }
  dash() { this.noise(0.12, 0.2, 3000); }
  bossWarn() { this.blip(110, 110, 0.3, 'sawtooth', 0.4); setTimeout(() => this.blip(110, 110, 0.3, 'sawtooth', 0.4), 350); }
  bossDown() { this.noise(0.9, 1, 700); this.blip(90, 30, 0.9, 'sawtooth', 0.6); }
  nightClear() { this.blip(523, 523, 0.12, 'sine', 0.3); setTimeout(() => this.blip(784, 784, 0.2, 'sine', 0.3), 110); }
  gameOver() { this.blip(392, 392, 0.3, 'triangle', 0.4); setTimeout(() => this.blip(262, 196, 0.7, 'triangle', 0.4), 280); }
}
