import { apiUrl } from "../api/config";

let ctx: AudioContext | null = null;
function audioCtx(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Two-note soundbox chime, synthesised with WebAudio (no asset). */
export function playChime(): void {
  const c = audioCtx();
  if (!c) return;
  const now = c.currentTime;
  const notes: [number, number][] = [
    [880, 0],
    [1318.5, 0.16],
    [1760, 0.32],
  ];
  for (const [freq, at] of notes) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.6);
    osc.connect(gain).connect(c.destination);
    osc.start(now + at);
    osc.stop(now + at + 0.65);
  }
}

let current: HTMLAudioElement | null = null;

/** Play a reply clip (server-relative URL). Stops whatever is playing. Never throws. */
export function playReply(url: string | null | undefined, onState?: (playing: boolean) => void): void {
  stopReply();
  if (!url) return;
  try {
    const a = new Audio(apiUrl(url));
    current = a;
    a.onplay = () => onState?.(true);
    a.onended = a.onerror = a.onpause = () => onState?.(false);
    a.play().catch(() => onState?.(false));
  } catch {
    onState?.(false);
  }
}

export function stopReply(): void {
  if (current) {
    try {
      current.pause();
    } catch {
      /* ignore */
    }
    current = null;
  }
}

/** Call from a user gesture so later chimes are allowed by autoplay policy. */
export function unlockAudio(): void {
  audioCtx();
}
