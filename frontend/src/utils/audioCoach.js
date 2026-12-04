/**
 * Web Audio tone generator + Web Speech API voice cues for eyes-up court training.
 */
class AudioCoach {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.voiceEnabled = true;
  }

  setConfig({ enabled, voiceEnabled }) {
    if (typeof enabled === 'boolean') this.enabled = enabled;
    if (typeof voiceEnabled === 'boolean') this.voiceEnabled = voiceEnabled;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq = 660, durationSec = 0.14, type = 'sine', gainLevel = 0.16) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch {
      // Ignore audio autoplay blocks
    }
  }

  playCue() {
    this.playTone(740, 0.12, 'triangle', 0.16);
  }

  playSuccess() {
    this.playTone(880, 0.1, 'sine', 0.16);
    setTimeout(() => this.playTone(1175, 0.16, 'sine', 0.15), 95);
  }

  playMiss() {
    this.playTone(260, 0.18, 'sawtooth', 0.12);
    setTimeout(() => this.playTone(195, 0.22, 'sawtooth', 0.11), 120);
  }

  speak(text) {
    if (!this.enabled || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.15;
      utter.pitch = 1.02;
      utter.volume = 0.9;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech errors
    }
  }
}

export const audioCoach = new AudioCoach();
