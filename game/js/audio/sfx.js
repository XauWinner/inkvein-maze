// Procedural WebAudio: wet steps, stamp thuds, seal chords, paper drone.
// Zero audio files; everything is synthesized after the first interaction.

export class InkwellAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.droneStarted = false;
  }

  unlockAudioOnFirstGesture() {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.startPaperDrone();
    } catch { this.ctx = null; this.master = null; /* sound is optional, play is not */ }
  }

  startPaperDrone() {
    if (!this.ctx || this.droneStarted) return;
    this.droneStarted = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    gain.connect(this.master);
    for (const freq of [55, 82.5]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start();
    }
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.13;
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  wetStepSound() {
    if (!this.ctx) return;
    const dur = 0.07;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700 + Math.random() * 500;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.12;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
  }

  stampPickupArpeggio() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.22, null, i * 0.07)); }
  inkWellRefillSound() { this.tone(300, 0.35, 'sine', 0.25, 720); }
  goldenBrushSound() { [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, null, i * 0.06)); }
  inkPulsePing() { this.tone(1240, 0.5, 'sine', 0.14, 620); }
  bookmarkPlacedSound() { this.tone(440, 0.15, 'square', 0.08); this.tone(660, 0.2, 'square', 0.08, null, 0.08); }
  sealStampThud() { this.tone(90, 0.4, 'sine', 0.5, 45); this.tone(180, 0.25, 'triangle', 0.25, 90, 0.02); }
  victoryChord() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.2, null, i * 0.11)); }
  driedOutSound() { this.tone(320, 0.9, 'sawtooth', 0.12, 70); }
  uiClickSound() { this.tone(700, 0.08, 'triangle', 0.12); }
}
