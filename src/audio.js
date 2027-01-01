// Procedural Web Audio SFX + Optional Web Speech Radio
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.voiceEnabled = false;
    this.lastBeepTime = 0;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = "sawtooth";
        this.engineOsc.frequency.value = 62;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 180;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.0;
        this.engineOsc.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineOsc.start();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    } catch (_) {}
  }

  setEngine(throttle, active) {
    if (!this.ctx || !this.engineGain || !this.engineOsc) return;
    const now = this.ctx.currentTime;
    const targetGain = active ? 0.028 + throttle * 0.032 : 0.0;
    const targetFreq = 54 + throttle * 58;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
  }

  tone(freq, dur = 0.12, type = "sine", vol = 0.06) {
    if (!this.ctx || this.ctx.state !== "running") return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  }

  radarPing(detectionRatio, samLocked) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const now = performance.now();
    const interval = samLocked ? 210 : Math.max(260, 900 - detectionRatio * 650);
    if (now - this.lastBeepTime < interval) return;
    this.lastBeepTime = now;
    this.tone(samLocked ? 1120 : 720 + detectionRatio * 300, samLocked ? 0.1 : 0.07, samLocked ? "square" : "sine", samLocked ? 0.065 : 0.04);
  }

  flarePop() {
    this.tone(420, 0.08, "triangle", 0.08);
    setTimeout(() => this.tone(240, 0.12, "sawtooth", 0.05), 40);
  }

  decoyChime() {
    this.tone(523, 0.12, "sine", 0.07);
    setTimeout(() => this.tone(659, 0.12, "sine", 0.07), 90);
    setTimeout(() => this.tone(784, 0.18, "sine", 0.07), 180);
  }

  checkpointChime() {
    this.tone(587, 0.1, "triangle", 0.06);
    setTimeout(() => this.tone(880, 0.16, "triangle", 0.06), 100);
  }

  successFanfare() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.22, "triangle", 0.07), i * 110);
    });
  }

  speak(text) {
    if (!this.voiceEnabled) return;
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.06;
        u.pitch = 0.96;
        u.volume = 0.85;
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  }

  crashBoom() {
    this.tone(95, 0.42, "sawtooth", 0.14);
    setTimeout(() => this.tone(58, 0.5, "triangle", 0.12), 70);
    setTimeout(() => this.tone(520, 0.12, "sine", 0.06), 220); // canopy pop
  }

  touchdownChime() {
    this.tone(523.25, 0.11, "sine", 0.07);
    setTimeout(() => this.tone(659.25, 0.14, "sine", 0.07), 100);
    setTimeout(() => this.tone(783.99, 0.2, "sine", 0.08), 210);
  }
}
