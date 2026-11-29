// Synthesised sound, no audio files: a wooden clack for placing a part, a
// low thud for a hard landing, a bright pop for a star, a boom for the bomb
// and a fanfare arpeggio for a win. Everything is created lazily on the first
// user gesture, so the page never needs an autoplay permission, and M toggles
// it off.
export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      return true;
    } catch {
      return false;
    }
  }

  function tone(frequency, seconds, type, volume, when = 0, slideTo = null) {
    if (context === null || muted) return;
    const start = context.currentTime + when;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    /** Call from any user gesture; starts the audio context. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    click() {
      tone(660, 0.08, 'sine', 0.08);
    },
    place() {
      tone(220, 0.12, 'triangle', 0.16);
      tone(180, 0.1, 'square', 0.06, 0.01);
    },
    thud() {
      tone(90, 0.25, 'square', 0.14);
      tone(55, 0.3, 'sine', 0.18, 0.02);
    },
    star() {
      tone(880, 0.3, 'sine', 0.15);
      tone(1318, 0.4, 'sine', 0.11, 0.07);
    },
    bomb() {
      tone(160, 0.5, 'sawtooth', 0.2, 0, 40);
      tone(70, 0.6, 'sine', 0.22, 0.02);
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((frequency, index) => tone(frequency, 0.5, 'triangle', 0.13, index * 0.11));
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
  };
}
