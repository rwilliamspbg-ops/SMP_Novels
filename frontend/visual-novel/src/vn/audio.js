/**
 * Tiny Web Audio director. No audio element, no autoplay: the AudioContext is
 * created only after an explicit enable gesture and is muted on disable.
 */

export class AudioDirector {
  constructor() {
    this.context = null;
    this.master = null;
    this.enabled = false;
    this.volume = 0.6;
  }

  ensureContext() {
    if (this.context) return this.context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    this.context = new AudioContextClass();
    this.master = this.context.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.master.connect(this.context.destination);
    return this.context;
  }

  enable(volume = 0.6) {
    this.volume = Math.min(1, Math.max(0, Number(volume) || 0));
    this.enabled = true;
    const context = this.ensureContext();
    if (!context) return false;
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (this.master) this.master.gain.setTargetAtTime(this.volume, context.currentTime, 0.05);
    return true;
  }

  disable() {
    this.enabled = false;
    const context = this.context;
    if (this.master && context) {
      this.master.gain.setTargetAtTime(0, context.currentTime, 0.03);
    }
  }

  setVolume(volume) {
    this.volume = Math.min(1, Math.max(0, Number(volume) || 0));
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.context.currentTime, 0.03);
    }
  }

  stop() {
    this.disable();
    if (this.context) this.context.close().catch(() => {});
    this.context = null;
    this.master = null;
  }
}