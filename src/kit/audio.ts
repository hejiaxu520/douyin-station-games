import { ZZFX, zzfx } from 'zzfx';
import { safeGetItem, safeSetItem } from './storage';

const MUTE_KEY = 'station_kit_muted';
let muted = safeGetItem(MUTE_KEY) === '1';

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  safeSetItem(MUTE_KEY, next ? '1' : '0');
  if (!next) {
    unlockAudio();
  }
}

export function unlockAudio(): void {
  try {
    const ctx = ZZFX?.audioContext;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore audio context restrictions on older WebViews
  }
}

function playRaw(...params: (number | undefined)[]): void {
  if (muted) return;
  try {
    unlockAudio();
    ZZFX.volume = 0.32;
    zzfx(...params);
  } catch {
    // Graceful silent fallback if Web Audio node unsupported
  }
}

export function haptic(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore haptic unavailability
  }
}

export const sfx = {
  /** Tactile bubble-wrap pop with pitch scaling for combo */
  pop(combo = 0): void {
    const step = Math.min(combo, 14);
    const freq = 340 + step * 26 + Math.random() * 45;
    playRaw(1.15, 0.08, freq, 0.002, 0.028, 0.055, 0, 1.4, -18, 0, 0, 0, 0, 0.12, 0, 0.08, 0, 0.72, 0.02);
  },

  /** Bright sparkle chord for rare golden bubble */
  gold(): void {
    playRaw(0.95, 0.02, 740, 0.004, 0.06, 0.18, 1, 1.8, 0, 0, 320, 0.05, 0.04, 0, 0, 0, 0, 0.85, 0.03);
    window.setTimeout(() => {
      playRaw(0.85, 0.02, 1110, 0.004, 0.08, 0.22, 0, 1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.75, 0.05);
    }, 65);
  },

  /** Crisp UI click */
  click(): void {
    playRaw(0.7, 0.02, 520, 0.001, 0.015, 0.04, 0, 1.2, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0.65, 0.01);
  },

  /** Clean chef-knife slice sound */
  slice(): void {
    playRaw(0.9, 0.04, 980, 0.005, 0.04, 0.11, 3, 2.2, -32, 0, 0, 0, 0, 0.45, 0, 0.15, 0, 0.68, 0.03);
    window.setTimeout(() => {
      playRaw(0.65, 0.03, 210, 0.005, 0.03, 0.08, 0, 0.9, -10, 0, 0, 0, 0, 0, 0, 0, 0, 0.55, 0.02);
    }, 35);
  },

  /** Perfect cut chime */
  perfect(): void {
    const notes = [587.33, 880, 1174.66];
    notes.forEach((n, i) => {
      window.setTimeout(() => {
        playRaw(0.75, 0.01, n, 0.005, 0.07, 0.24, 0, 1.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.78, 0.05);
      }, i * 55);
    });
  },

  /** Stamp slam thud for diagnosis / certificate */
  stamp(): void {
    playRaw(1.3, 0.03, 145, 0.002, 0.045, 0.14, 0, 0.7, -28, 0, 0, 0, 0, 0.55, 0, 0.05, 0, 0.85, 0.02);
  },

  /** Gentle nudge / invalid action */
  nope(): void {
    playRaw(0.65, 0.02, 190, 0.002, 0.04, 0.09, 2, 1.4, -8, 0, 0, 0, 0, 0, 0, 0, 0, 0.55, 0.01);
  },

  /** Cheerful round complete fanfare */
  finish(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => {
        playRaw(0.72, 0.01, n, 0.004, 0.06, 0.2, 1, 1.2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.76, 0.04);
      }, i * 65);
    });
  },

  /** Crisp ceramic billiard ball-on-ball clack */
  clack(intensity = 0.7): void {
    const vol = Math.max(0.22, Math.min(1.05, intensity * 1.1));
    const pitch = 920 + intensity * 260 + Math.random() * 80;
    playRaw(vol, 0.04, pitch, 0.001, 0.008, 0.032, 0, 1.1, -6, 0, 0, 0, 0, 0.25, 0, 0.02, 0, 0.65, 0.005);
  },

  /** Muted velvet cushion thump */
  cushion(intensity = 0.5): void {
    const vol = Math.max(0.16, Math.min(0.75, intensity * 0.8));
    playRaw(vol, 0.05, 190 + intensity * 40, 0.002, 0.015, 0.055, 0, 0.85, -10, 0, 0, 0, 0, 0.15, 0, 0.02, 0, 0.55, 0.01);
  },

  /** Satisfying wooden pocket drop + chime */
  pocket(combo = 1): void {
    playRaw(0.95, 0.02, 175, 0.002, 0.03, 0.09, 0, 0.75, -18, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.78, 0.02);
    const freq = 580 + Math.min(combo, 5) * 110;
    window.setTimeout(() => {
      playRaw(0.7, 0.01, freq, 0.003, 0.05, 0.16, 1, 1.25, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.78, 0.03);
    }, 55);
  },

  /** Soft cue stick tip strike */
  cueStrike(power = 0.6): void {
    const vol = 0.45 + power * 0.65;
    playRaw(vol, 0.03, 360 + power * 180, 0.001, 0.018, 0.05, 0, 1.15, -14, 0, 0, 0, 0, 0.28, 0, 0.04, 0, 0.72, 0.01);
  },
};
