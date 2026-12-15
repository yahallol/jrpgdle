/**
 * JRPGdle - Web Audio API 16-Bit Retro Sound Engine
 * Purely synthesized chiptune menu & battle SFX with zero external audio files.
 */

(function (root) {
  'use strict';

  const STORAGE_KEY = 'jrpgdle_audio_muted';

  class RetroAudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = this._loadMutePreference();
      this._lastCursorAt = 0;
    }

    _loadMutePreference() {
      try {
        return localStorage.getItem(STORAGE_KEY) === 'true';
      } catch (_) {
        return false;
      }
    }

    _saveMutePreference() {
      try {
        localStorage.setItem(STORAGE_KEY, String(this.muted));
      } catch (_) {
        // Ignore storage restrictions
      }
    }

    _ensureContext() {
      if (this.muted) return null;
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    isMuted() {
      return this.muted;
    }

    toggleMute() {
      this.muted = !this.muted;
      this._saveMutePreference();
      if (!this.muted) {
        this.playSelect();
      }
      return this.muted;
    }

    _tone({
      type = 'square',
      freqStart = 440,
      freqEnd = null,
      startOffset = 0,
      duration = 0.08,
      gain = 0.07
    }) {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== null && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(gain, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(env);
      env.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    /** Crisp 16-bit menu cursor blip on typing or arrow navigation */
    playCursor() {
      const nowMs = Date.now();
      if (nowMs - this._lastCursorAt < 38) return;
      this._lastCursorAt = nowMs;

      this._tone({
        type: 'square',
        freqStart: 880,
        freqEnd: 1174.66,
        duration: 0.042,
        gain: 0.032
      });
    }

    /** Classic two-note RPG menu confirm chime */
    playSelect() {
      this._tone({
        type: 'square',
        freqStart: 659.25, // E5
        duration: 0.055,
        startOffset: 0,
        gain: 0.045
      });
      this._tone({
        type: 'triangle',
        freqStart: 987.77, // B5
        duration: 0.095,
        startOffset: 0.048,
        gain: 0.065
      });
    }

    /** Soft error buzz (e.g., invalid input or duplicate attempt) */
    playInvalid() {
      this._tone({
        type: 'sawtooth',
        freqStart: 195,
        freqEnd: 145,
        duration: 0.11,
        gain: 0.045
      });
    }

    /** Staggered clue tile reveal tone */
    playTileReveal(status, index) {
      const offset = index * 0.075;
      if (status === 'exact') {
        this._tone({
          type: 'triangle',
          freqStart: 587.33 + index * 55,
          duration: 0.09,
          startOffset: offset,
          gain: 0.055
        });
      } else if (status === 'partial') {
        this._tone({
          type: 'triangle',
          freqStart: 440 + index * 20,
          duration: 0.08,
          startOffset: offset,
          gain: 0.04
        });
      } else {
        this._tone({
          type: 'square',
          freqStart: 220,
          freqEnd: 180,
          duration: 0.06,
          startOffset: offset,
          gain: 0.022
        });
      }
    }

    /** Retro 16-bit miss / damage thud on wrong guess */
    playWrongGuess() {
      this._tone({
        type: 'sawtooth',
        freqStart: 185,
        freqEnd: 62,
        startOffset: 0.05,
        duration: 0.19,
        gain: 0.07
      });
      this._tone({
        type: 'square',
        freqStart: 110,
        freqEnd: 52,
        startOffset: 0.07,
        duration: 0.17,
        gain: 0.055
      });
    }

    /** Classic 16-bit JRPG victory fanfare arpeggio */
    playVictory() {
      // Triplet pickup + bright tonic fanfare in C major
      const notes = [
        { f: 523.25, t: 0.00, d: 0.09 }, // C5
        { f: 523.25, t: 0.10, d: 0.09 }, // C5
        { f: 523.25, t: 0.20, d: 0.09 }, // C5
        { f: 659.25, t: 0.31, d: 0.22 }, // E5
        { f: 587.33, t: 0.55, d: 0.14 }, // D5
        { f: 659.25, t: 0.71, d: 0.14 }, // E5
        { f: 783.99, t: 0.87, d: 0.16 }, // G5
        { f: 1046.50, t: 1.05, d: 0.48 } // C6
      ];

      notes.forEach((n) => {
        this._tone({
          type: 'square',
          freqStart: n.f,
          startOffset: n.t,
          duration: n.d,
          gain: 0.05
        });
        // Warm octave-down triangle harmony
        this._tone({
          type: 'triangle',
          freqStart: n.f / 2,
          startOffset: n.t,
          duration: n.d + 0.04,
          gain: 0.06
        });
      });
    }

    /** Melancholic 16-bit defeat / flee descending cadence */
    playDefeat() {
      const notes = [
        { f: 392.00, t: 0.00, d: 0.18 }, // G4
        { f: 369.99, t: 0.20, d: 0.18 }, // F#4
        { f: 349.23, t: 0.40, d: 0.18 }, // F4
        { f: 311.13, t: 0.60, d: 0.42 }  // Eb4
      ];

      notes.forEach((n) => {
        this._tone({
          type: 'triangle',
          freqStart: n.f,
          startOffset: n.t,
          duration: n.d,
          gain: 0.065
        });
        this._tone({
          type: 'square',
          freqStart: n.f / 2,
          startOffset: n.t,
          duration: n.d,
          gain: 0.025
        });
      });
    }
  }

  root.RetroAudio = new RetroAudioEngine();
})(typeof window !== 'undefined' ? window : globalThis);
