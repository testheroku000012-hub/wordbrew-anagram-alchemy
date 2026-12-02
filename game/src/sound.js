// Optional sound, synthesised with WebAudio only — no audio files, no network.
// Everything is guarded: if the browser has no AudioContext (or it is suspended),
// the game stays silent instead of throwing.
export function createSound() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
    } catch {
      return null;
    }
    return context;
  }

  function tone(freq, start, duration, type, gain) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      amp.gain.setValueAtTime(gain, ctx.currentTime + start);
      amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + duration);
      osc.connect(amp).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + duration);
    } catch {
      // A tone that cannot play is never worth breaking the game over.
    }
  }

  return {
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    /** Called from a user gesture so the context is allowed to start. */
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    pick() {
      tone(660, 0, 0.07, 'sine', 0.08);
    },
    brew(golden) {
      tone(523, 0, 0.12, 'triangle', 0.12);
      tone(659, 0.08, 0.12, 'triangle', 0.12);
      tone(784, 0.16, 0.2, 'triangle', 0.12);
      if (golden) tone(1047, 0.26, 0.25, 'sine', 0.1);
    },
    invalid() {
      tone(160, 0, 0.18, 'sawtooth', 0.06);
      tone(120, 0.1, 0.2, 'sawtooth', 0.06);
    },
    flask() {
      tone(392, 0, 0.12, 'triangle', 0.12);
      tone(523, 0.1, 0.12, 'triangle', 0.12);
      tone(659, 0.2, 0.12, 'triangle', 0.12);
      tone(784, 0.3, 0.25, 'triangle', 0.12);
    },
    over() {
      tone(392, 0, 0.2, 'triangle', 0.1);
      tone(330, 0.2, 0.2, 'triangle', 0.1);
      tone(262, 0.4, 0.35, 'triangle', 0.1);
    },
  };
}
