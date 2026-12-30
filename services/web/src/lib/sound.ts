const SOUND_PREFERENCE_KEY = 'taskflow.sound';

export function loadSoundPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_PREFERENCE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREFERENCE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage may be unavailable; the preference stays in memory.
  }
}

/** Short two-note chime for completed-task notifications (Web Audio, no asset). */
export function playCompletionChime(): void {
  try {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    const context = new Ctor();
    const now = context.currentTime;
    const notes = [
      { frequency: 740, start: 0, duration: 0.16 },
      { frequency: 988, start: 0.14, duration: 0.22 },
    ];

    for (const note of notes) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + note.start);
      oscillator.stop(now + note.start + note.duration + 0.02);
    }

    window.setTimeout(() => {
      void context.close().catch(() => undefined);
    }, 800);
  } catch {
    // Audio may be blocked until a user gesture; the toast still shows.
  }
}
