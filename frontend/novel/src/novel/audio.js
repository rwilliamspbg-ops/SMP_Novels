/**
 * Optional ambient audio. Default off; starts only from an explicit user
 * gesture. No autoplay, no network assets, no music streaming.
 */

const OSCALOG = [55, 82.41, 110, 164.81];

export class AudioDirector {
  constructor() {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    this.supported = Boolean(AudioContextClass);
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.enabled = false;
    this.volume = 0.35;
  }

  build() {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    this.ctx = new AudioContextClass();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.7;
    filter.connect(this.master);

    for (const [index, frequency] of OSCALOG.entries()) {
      const osc = this.ctx.createOscillator();
      osc.type = index % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = frequency;
      const gain = this.ctx.createGain();
      gain.gain.value = index === 0 ? 0.055 : 0.028;
      osc.connect(gain).connect(filter);
      osc.start();
    }

    // A short filtered noise bed reads as room tone/steam, not a tune.
    const length = Math.floor(this.ctx.sampleRate * 2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    this.noise = this.ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.035;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    noiseFilter.Q.value = 0.6;
    this.noise.connect(noiseFilter).connect(noiseGain).connect(filter);
    this.noise.start();
  }

  async enable(volume = this.volume) {
    if (!this.supported) return false;
    this.volume = Math.min(1, Math.max(0, volume));
    try {
      if (!this.ctx) this.build();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.master.gain.setTargetAtTime(this.volume * 0.5, this.ctx.currentTime, 0.15);
      this.enabled = true;
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  disable() {
    this.enabled = false;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  async toggle(volume = this.volume) {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable(volume);
  }

  setVolume(volume) {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.enabled && this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume * 0.5, this.ctx.currentTime, 0.1);
    }
  }
}