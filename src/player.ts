// Plays the score with recorded grand-piano samples (Salamander Grand Piano, CC BY 3.0).
// One sample every three semitones; notes in between are pitch-shifted from the nearest one.

const SAMPLE_NAMES: [string, number][] = (() => {
  const list: [string, number][] = [['A0', 21]];
  for (let o = 1; o <= 7; o++) {
    const c = 12 * (o + 1);
    list.push([`C${o}`, c], [`Ds${o}`, c + 3], [`Fs${o}`, c + 6], [`A${o}`, c + 9]);
  }
  list.push(['C8', 108]);
  return list;
})();

let ctx: AudioContext | null = null;
let master: GainNode;
const buffers = new Map<number, AudioBuffer>(); // midi -> sample
let loading: Promise<void> | null = null;

function audio(): AudioContext {
  if (!ctx) {
    // iPhone: play even when the ring/silent switch is on silent (Safari 17+)
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** Must be called from a tap/click: browsers only allow sound after a user gesture. */
export function unlock() {
  void audio().resume();
}

export function samplesReady(): boolean {
  return buffers.size === SAMPLE_NAMES.length;
}

/** Download and decode all samples once; later calls share the same promise. */
export function loadSamples(onProgress?: (fraction: number) => void): Promise<void> {
  if (!loading) {
    let done = 0;
    const ac = audio();
    loading = Promise.all(
      SAMPLE_NAMES.map(async ([name, midi]) => {
        const res = await fetch(`./samples/${name}.mp3`);
        if (!res.ok) throw new Error(`sample ${name}: ${res.status}`);
        buffers.set(midi, await ac.decodeAudioData(await res.arrayBuffer()));
        onProgress?.(++done / SAMPLE_NAMES.length);
      }),
    ).then(
      () => undefined,
      (err) => {
        loading = null; // allow a retry
        throw err;
      },
    );
  }
  return loading;
}

const RELEASE = 0.35; // seconds for the sound to fade after the key is let go

/** Schedule one note. Returns a function that silences it early. */
function playAt(pitch: number, when: number, dur: number, velocity = 0.7): () => void {
  const ac = audio();
  let nearest = 21;
  for (const m of buffers.keys()) if (Math.abs(m - pitch) < Math.abs(nearest - pitch)) nearest = m;
  const buf = buffers.get(nearest);
  if (!buf) return () => {};
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 2 ** ((pitch - nearest) / 12);
  const gain = ac.createGain();
  const end = when + Math.max(0.08, dur);
  gain.gain.setValueAtTime(velocity, when);
  gain.gain.setValueAtTime(velocity, end);
  gain.gain.exponentialRampToValueAtTime(0.001, end + RELEASE);
  src.connect(gain).connect(master);
  src.start(when);
  src.stop(end + RELEASE + 0.05);
  return () => {
    const now = ac.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    try {
      src.stop(now + 0.1);
    } catch {
      /* already stopped */
    }
  };
}

/** Sound one note right now (used while editing). */
export function preview(pitch: number) {
  if (!samplesReady()) return;
  playAt(pitch, audio().currentTime + 0.01, 0.5);
}

export interface PlayNote {
  id: number;
  pitch: number;
  start: number; // ticks
  dur: number; // ticks
}

export interface PlayOptions {
  secondsPerTick: number;
  fromTick: number;
  /** Called on every animation frame with the notes sounding now and the current tick. */
  onFrame: (playing: Set<number>, tick: number) => void;
  onEnd: () => void;
}

/**
 * Playback with a look-ahead scheduler: notes are handed to the audio clock a
 * little before they are due, so timing stays exact even if the page is busy.
 */
export class Playback {
  private notes: PlayNote[];
  private startTime = 0;
  private next = 0;
  private timer = 0;
  private frame = 0;
  private stops: (() => void)[] = [];
  private endTick: number;
  stopped = false;

  constructor(notes: PlayNote[], private opts: PlayOptions) {
    this.notes = notes.filter((n) => n.start >= opts.fromTick).sort((a, b) => a.start - b.start);
    this.endTick = this.notes.reduce((m, n) => Math.max(m, n.start + n.dur), opts.fromTick);
  }

  start() {
    const ac = audio();
    this.startTime = ac.currentTime + 0.12;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 50);
    const tickLoop = () => {
      if (this.stopped) return;
      const tick = this.currentTick();
      const playing = new Set<number>();
      for (const n of this.notes) {
        if (n.start > tick) break;
        if (tick < n.start + n.dur) playing.add(n.id);
      }
      this.opts.onFrame(playing, tick);
      if (tick > this.endTick + 0.5 / this.opts.secondsPerTick) {
        this.stop();
        this.opts.onEnd();
        return;
      }
      this.frame = requestAnimationFrame(tickLoop);
    };
    this.frame = requestAnimationFrame(tickLoop);
  }

  currentTick(): number {
    return this.opts.fromTick + (audio().currentTime - this.startTime) / this.opts.secondsPerTick;
  }

  private schedule() {
    const horizon = audio().currentTime + 0.3;
    const spt = this.opts.secondsPerTick;
    while (this.next < this.notes.length) {
      const n = this.notes[this.next];
      const when = this.startTime + (n.start - this.opts.fromTick) * spt;
      if (when > horizon) break;
      this.stops.push(playAt(n.pitch, when, n.dur * spt));
      this.next++;
    }
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    this.stops.forEach((s) => s());
  }
}
