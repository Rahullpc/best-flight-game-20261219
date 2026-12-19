// audio.js — procedural WebAudio for DEAD ENGINE POST: wind over the wings,
// a variometer that beeps faster in lift (the glider pilot's ears), stall
// horn, ring chime, touchdown thump. No audio files, no network.

export class PostAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beepTimer = 0;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    // Looping filtered noise = slipstream; gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 620; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(ctx.destination);
    src.start();
  }

  tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  // Called every frame while flying.
  update(dt, flight) {
    if (!this.ctx) return;
    const target = this.muted ? 0 : Math.min(0.16, flight.speed * 0.0032);
    this.windGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    this.windFilter.frequency.setTargetAtTime(380 + flight.speed * 16, this.ctx.currentTime, 0.12);
    if (this.muted) return;
    this.beepTimer -= dt;
    if (flight.stalled && this.beepTimer <= 0) {
      this.tone(196, 0.16, 'square', 0.05);
      this.beepTimer = 0.34;
    } else if (flight.vario > 0.35 && this.beepTimer <= 0) {
      // Variometer: pitch and rate climb with the lift.
      this.tone(660 + flight.vario * 130, 0.09, 'sine', 0.045);
      this.beepTimer = Math.max(0.16, 0.62 - flight.vario * 0.1);
    } else if (flight.vario < -2.6 && this.beepTimer <= 0) {
      this.tone(330, 0.22, 'sine', 0.03, 262);
      this.beepTimer = 0.8;
    }
  }

  ring() { this.tone(880, 0.14, 'triangle', 0.09); this.tone(1318, 0.22, 'triangle', 0.07); }
  stamp() { this.tone(523, 0.1, 'triangle', 0.08); this.tone(784, 0.16, 'triangle', 0.08); }
  thump(hard) { this.tone(hard ? 70 : 96, 0.28, 'sine', 0.16, 44); }
  click() { this.tone(740, 0.05, 'triangle', 0.05); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.24, 'triangle', 0.09), i * 110)); }
}
