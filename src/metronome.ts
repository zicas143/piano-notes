// Metronome on the audio clock. Clicks are scheduled well ahead, so they stay
// steady even while the transcription model keeps the page busy.
import { audio, click } from './player';

export interface MetronomeOptions {
  bpm: number; // quarter notes per minute
  beats: number;
  beatType: number;
  volume: number; // 0..1
  /** Called (roughly on time) for each click; `beat` counts from 0 at the first click. */
  onBeat?: (beat: number, beatInBar: number) => void;
}

const LOOKAHEAD = 1.5; // seconds of clicks scheduled in advance

export class Metronome {
  readonly period: number; // seconds between clicks
  firstClick = 0; // audio-clock time of click 0
  private next = 0;
  private timer = 0;
  private stops: (() => void)[] = [];
  private timeouts: number[] = [];
  private running = false;

  constructor(private opts: MetronomeOptions) {
    // one click per beat of the time signature (quarters in x/4, eighths in x/8)
    this.period = (60 / opts.bpm) * (4 / opts.beatType);
  }

  get perBar(): number {
    return this.opts.beats;
  }

  /** Start; returns the audio-clock time of the first click. */
  start(at = audio().currentTime + 0.15): number {
    this.firstClick = at;
    this.next = 0;
    this.running = true;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 200);
    return at;
  }

  clickTime(k: number): number {
    return this.firstClick + k * this.period;
  }

  private schedule() {
    const ac = audio();
    const horizon = ac.currentTime + LOOKAHEAD;
    while (this.running && this.clickTime(this.next) < horizon) {
      const k = this.next++;
      const when = this.clickTime(k);
      const inBar = k % this.opts.beats;
      this.stops.push(click(when, inBar === 0, this.opts.volume));
      const delay = Math.max(0, (when - ac.currentTime) * 1000);
      this.timeouts.push(window.setTimeout(() => this.opts.onBeat?.(k, inBar), delay));
    }
    // forget clicks that have already sounded
    if (this.stops.length > 64) this.stops.splice(0, this.stops.length - 32);
    if (this.timeouts.length > 64) this.timeouts.splice(0, this.timeouts.length - 32);
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.stops.forEach((s) => s());
    this.timeouts.forEach((t) => clearTimeout(t));
    this.stops = [];
    this.timeouts = [];
  }
}
