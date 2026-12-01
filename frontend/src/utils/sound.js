// Tiny Web-Audio sound effects (no audio files needed).
let ctx = null;
let muted = (() => { try { return localStorage.getItem('ipl_muted') === '1'; } catch { return false; } })();
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('ipl_muted', v ? '1' : '0'); } catch { /* ignore */ } }

function tone(freq, dur = 0.12, type = 'sine', gain = 0.06, delay = 0) {
  if (muted) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    const t = ctx.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch { /* audio unavailable */ }
}
export const sounds = {
  bid: () => tone(880, 0.08, 'triangle', 0.05),
  myBid: () => { tone(660, 0.08, 'triangle'); tone(990, 0.1, 'triangle', 0.06, 0.07); },
  tick: () => tone(1200, 0.04, 'square', 0.02),
  sold: () => { tone(523, 0.15, 'sine', 0.08); tone(659, 0.15, 'sine', 0.08, 0.12); tone(784, 0.3, 'sine', 0.08, 0.24); },
  unsold: () => { tone(330, 0.2, 'sawtooth', 0.03); tone(247, 0.3, 'sawtooth', 0.03, 0.18); },
  lot: () => tone(440, 0.1, 'sine', 0.04),
};
