// Procedural Web Audio API sound engine for Kinetic Catoptric
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;
    this.windGain = null;
    this.windFilter = null;
    this.humGain = null;
    this.humOsc = null;
    this.lullGain = null;
    this.lullOsc = null;
    this.lastCrankTick = 0;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.initialized = true;
      this._setupAmbience();
    } catch (e) {
      // Silently ignore if browser blocks audio context
    }
  }

  resume() {
    if (!this.initialized) this.init();
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (muted) {
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.humGain) this.humGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.lullGain) this.lullGain.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  _setupAmbience() {
    // Looping filtered noise buffer for howling observatory wind
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
      data[i] *= 3.2;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 1.8;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;

    noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ctx.destination);
    noise.start();

    // Solar receiver resonance hum
    this.humOsc = this.ctx.createOscillator();
    this.humOsc.type = "triangle";
    this.humOsc.frequency.value = 165;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0.0;
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 500;
    this.humOsc.connect(humFilter);
    humFilter.connect(this.humGain);
    this.humGain.connect(this.ctx.destination);
    this.humOsc.start();

    // Low eerie gust lull warning drone
    this.lullOsc = this.ctx.createOscillator();
    this.lullOsc.type = "sawtooth";
    this.lullOsc.frequency.value = 58;
    const lullFilter = this.ctx.createBiquadFilter();
    lullFilter.type = "lowpass";
    lullFilter.frequency.value = 140;
    this.lullGain = this.ctx.createGain();
    this.lullGain.gain.value = 0.0;
    this.lullOsc.connect(lullFilter);
    lullFilter.connect(this.lullGain);
    this.lullGain.connect(this.ctx.destination);
    this.lullOsc.start();
  }

  updateAmbience(windStrength, lullWarning, isLull, maxCharge) {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;

    const targetWindGain = 0.02 + windStrength * 0.14;
    const targetFreq = 180 + windStrength * 440;
    this.windGain.gain.setTargetAtTime(targetWindGain, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.15);

    const targetHum = maxCharge > 0.02 ? 0.015 + maxCharge * 0.065 : 0;
    this.humGain.gain.setTargetAtTime(targetHum, now, 0.12);
    this.humOsc.frequency.setTargetAtTime(140 + maxCharge * 220, now, 0.15);

    const targetLull = lullWarning ? 0.055 : isLull ? 0.04 : 0;
    this.lullGain.gain.setTargetAtTime(targetLull, now, 0.18);
    this.lullOsc.frequency.setTargetAtTime(isLull ? 46 : 62, now, 0.25);
  }

  playSwitch() {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playMirrorRotate() {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.linearRampToValueAtTime(128, now + 0.14);
    osc.frequency.linearRampToValueAtTime(64, now + 0.24);
    filter.type = "bandpass";
    filter.frequency.value = 380;
    filter.Q.value = 3.0;
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playCrankTick(speed) {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const nowMs = performance.now();
    const interval = Math.max(55, 190 - Math.abs(speed) * 160);
    if (nowMs - this.lastCrankTick < interval) return;
    this.lastCrankTick = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.045);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playReceiverLocked() {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    [330, 440, 554.37].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.08, now + i * 0.08 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.65);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.7);
    });
  }

  playWin() {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    [220, 277.18, 329.63, 440, 659.25].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.linearRampToValueAtTime(0.09, now + i * 0.09 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 1.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 1.25);
    });
  }

  playLose() {
    if (!this.ctx || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    [150, 118, 82].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;
      osc.frequency.setValueAtTime(freq, now + i * 0.22);
      gain.gain.setValueAtTime(0.08, now + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.55);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.22);
      osc.stop(now + i * 0.22 + 0.6);
    });
  }
}
