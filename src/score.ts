// Score model: raw transcription -> quantized editable notes -> engraved measures.
// Time inside the score is counted in "ticks": one tick = one sixteenth note.

import { beatPosition, trackBeats } from './tempo';

export type Hand = 'R' | 'L';

/** A note as the model heard it, times in seconds. */
export interface RawNote {
  pitch: number;
  start: number;
  end: number;
  velocity: number;
}

/** An editable, quantized note. */
export interface Note {
  id: number;
  pitch: number;
  start: number; // ticks
  dur: number; // ticks
  hand?: Hand; // set only when the user moved it to the other hand
}

export interface Settings {
  title: string;
  bpm: number; // quarter notes per minute
  beats: number;
  beatType: number; // 4 or 8
  grid: number; // 1 = sixteenth, 2 = eighth
  split: number; // MIDI pitch: this pitch and above -> right hand
  key: number; // fifths, -6..6 (major keys)
  shift: number; // ticks added before the first note (pickup alignment)
}

export const DEFAULT_SETTINGS: Settings = {
  title: '',
  bpm: 90,
  beats: 4,
  beatType: 4,
  grid: 1,
  split: 60,
  key: 0,
  shift: 0,
};

export function measureTicks(s: Settings): number {
  return (s.beats * 16) / s.beatType;
}

export function handOf(n: Note, split: number): Hand {
  return n.hand ?? (n.pitch >= split ? 'R' : 'L');
}

/** Round a length in ticks to the nearest note value a person would write. */
function niceDuration(d: number, grid: number): number {
  if (d > 16) return Math.max(16, Math.round(d / 4) * 4);
  const options = DURATIONS.filter((v) => v % grid === 0);
  let best = options[options.length - 1];
  for (const v of options) if (Math.abs(v - d) < Math.abs(best - d) || (Math.abs(v - d) === Math.abs(best - d) && v < best)) best = v;
  return best;
}

/** A known beat grid (from the metronome): quarter-beat times, and where bar 1 starts. */
export interface Grid {
  beats: number[];
  origin: number; // seconds: the downbeat of bar 1
}

/**
 * Snap raw notes to the tick grid. Without a metronome grid, follow the player's
 * beat (which may speed up or slow down) and put the first note on tick 0.
 */
export function quantize(raw: RawNote[], s: Settings, grid?: Grid): Note[] {
  if (raw.length === 0) return [];
  const beats = grid?.beats ?? trackBeats(raw, s.bpm);
  const g = s.grid;
  const snapped = [...raw]
    .sort((a, b) => a.start - b.start)
    .map((r) => {
      const p0 = beatPosition(beats, r.start) * 4;
      const p1 = beatPosition(beats, r.end) * 4;
      const start = Math.round(p0 / g) * g;
      return { pitch: r.pitch, start, dur: niceDuration(p1 - p0, g) };
    });
  const first = Math.min(...snapped.map((n) => n.start));
  let origin = first;
  if (grid) {
    // bar lines follow the metronome; step back whole bars if she started early
    origin = Math.round(beatPosition(beats, grid.origin) * 4);
    while (first < origin) origin -= measureTicks(s);
  }
  const seen = new Set<string>();
  const out: Note[] = [];
  let id = 1;
  for (const n of snapped) {
    const start = n.start - origin;
    const k = `${n.pitch}@${start}`;
    if (seen.has(k)) continue; // same key struck twice on one grid slot
    seen.add(k);
    out.push({ id: id++, pitch: n.pitch, start, dur: n.dur });
  }
  return out;
}

// ---------------------------------------------------------------- spelling

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
const SHARP_NAMES: [Step, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const FLAT_NAMES: [Step, number][] = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
  ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];
const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function spell(pitch: number, key: number): { step: Step; alter: number; octave: number } {
  const [step, alter] = (key < 0 ? FLAT_NAMES : SHARP_NAMES)[pitch % 12];
  return { step, alter, octave: Math.floor(pitch / 12) - 1 };
}

function keySigAlter(step: Step, key: number): number {
  if (key > 0 && SHARP_ORDER.slice(0, key).includes(step)) return 1;
  if (key < 0 && FLAT_ORDER.slice(0, -key).includes(step)) return -1;
  return 0;
}

export const KEY_NAMES: Record<number, string> = {
  [-6]: 'Gb', [-5]: 'Db', [-4]: 'Ab', [-3]: 'Eb', [-2]: 'Bb', [-1]: 'F',
  0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#',
};

const NOTE_LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function pitchName(p: number): string {
  return `${NOTE_LETTERS[p % 12]}${Math.floor(p / 12) - 1}`;
}

// ---------------------------------------------------------------- engraving

export interface KeyInfo {
  id: number;
  pitch: number;
  step: Step;
  alter: number;
  octave: number;
  accidental: '' | '#' | 'b' | 'n'; // what to print
}

export interface Item {
  rest: boolean;
  start: number; // tick inside the measure
  dur: number; // one of DURATIONS
  measureRest: boolean;
  keys: KeyInfo[]; // ascending pitch; empty for rests
  tieStart: boolean; // tied to the next item of this hand
  tieStop: boolean; // tied from the previous item
}

export interface Measure {
  R: Item[];
  L: Item[];
}

/** Durations we can write without tuplets, in ticks, longest first. */
export const DURATIONS = [16, 12, 8, 6, 4, 3, 2, 1];

/** Can a duration of `v` ticks start at tick `p` and still read naturally? */
function fits(v: number, p: number): boolean {
  if (v >= 4) return p % 4 === 0; // quarter or longer starts on a beat
  if (v >= 2) return p % 2 === 0; // eighths on eighth boundaries
  return true;
}

/**
 * Split a span inside one measure into writable durations. Rests use plain
 * values aligned to their own length (so they never straddle a beat), the
 * way printed music writes them; notes may use dotted values.
 */
function decompose(p: number, len: number, mLen: number, rest: boolean): [number, number][] {
  const parts: [number, number][] = [];
  while (len > 0) {
    const v = rest
      ? [16, 8, 4, 2, 1].find((d) => d <= len && d <= mLen && p % d === 0)!
      : DURATIONS.find((d) => d <= len && d <= mLen && fits(d, p)) ?? 1;
    parts.push([p, v]);
    p += v;
    len -= v;
  }
  return parts;
}

interface Event {
  start: number;
  end: number;
  notes: Note[]; // empty = rest
}

/** Turn one hand's notes into a gap-free sequence of chords and rests. */
function handEvents(notes: Note[], total: number): Event[] {
  const groups = new Map<number, Note[]>();
  for (const n of notes) {
    const g = groups.get(n.start);
    if (g) g.push(n);
    else groups.set(n.start, [n]);
  }
  const starts = [...groups.keys()].sort((a, b) => a - b);
  const events: Event[] = [];
  let cursor = 0;
  starts.forEach((st, i) => {
    const g = groups.get(st)!;
    const next = i + 1 < starts.length ? starts[i + 1] : total;
    let end = Math.min(st + Math.max(...g.map((n) => n.dur)), next);
    // a short gap before the next note is just legato looseness, not a written rest
    const gap = next - end;
    if (i + 1 < starts.length && gap > 0 && (gap <= 1 || gap < (end - st) * 0.34)) end = next;
    if (st > cursor) events.push({ start: cursor, end: st, notes: [] });
    events.push({ start: st, end, notes: g.sort((a, b) => a.pitch - b.pitch) });
    cursor = end;
  });
  if (cursor < total) events.push({ start: cursor, end: total, notes: [] });
  return events;
}

/** The notes with the lengths the score shows, so what is written is what plays. */
export function writtenNotes(notes: Note[], split: number): Note[] {
  const out: Note[] = [];
  for (const hand of ['R', 'L'] as Hand[]) {
    const mine = notes.filter((n) => handOf(n, split) === hand);
    const last = mine.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
    for (const ev of handEvents(mine, last)) for (const n of ev.notes) out.push({ ...n, dur: ev.end - ev.start });
  }
  return out;
}

function spellKey(n: Note, key: number, shown: Map<string, number>, tied: boolean): KeyInfo {
  const sp = spell(n.pitch, key);
  const slot = `${sp.step}${sp.octave}`;
  const current = shown.has(slot) ? shown.get(slot)! : keySigAlter(sp.step, key);
  let accidental: KeyInfo['accidental'] = '';
  if (!tied && current !== sp.alter) {
    accidental = sp.alter === 1 ? '#' : sp.alter === -1 ? 'b' : 'n';
    shown.set(slot, sp.alter);
  }
  return { id: n.id, pitch: n.pitch, ...sp, accidental };
}

export function buildMeasures(notes: Note[], s: Settings): Measure[] {
  const mLen = measureTicks(s);
  const shifted = notes.map((n) => ({ ...n, start: n.start + s.shift }));
  const last = shifted.reduce((m, n) => Math.max(m, n.start + n.dur), 0);
  const count = Math.max(1, Math.ceil(last / mLen));
  const total = count * mLen;
  const measures: Measure[] = Array.from({ length: count }, () => ({ R: [], L: [] }));

  for (const hand of ['R', 'L'] as Hand[]) {
    const mine = shifted.filter((n) => handOf(n, s.split) === hand);
    // accidentals already shown, per measure: "C4" -> alter
    const shown = measures.map(() => new Map<string, number>());
    for (const ev of handEvents(mine, total)) {
      // cut the event at bar lines, then into writable durations
      const pieces: [number, number, number][] = []; // measure, pos, dur (-1 = whole-measure rest)
      let t = ev.start;
      while (t < ev.end) {
        const m = Math.floor(t / mLen);
        const segEnd = Math.min(ev.end, (m + 1) * mLen);
        const p = t - m * mLen;
        const len = segEnd - t;
        if (!ev.notes.length && p === 0 && len === mLen) pieces.push([m, 0, -1]);
        else for (const [pp, v] of decompose(p, len, mLen, !ev.notes.length)) pieces.push([m, pp, v]);
        t = segEnd;
      }
      const rest = ev.notes.length === 0;
      pieces.forEach(([m, p, v], i) => {
        const tieStop = !rest && i > 0;
        measures[m][hand].push({
          rest,
          start: p,
          dur: v === -1 ? mLen : v,
          measureRest: v === -1,
          keys: ev.notes.map((n) => spellKey(n, s.key, shown[m], tieStop)),
          tieStart: !rest && i < pieces.length - 1,
          tieStop,
        });
      });
    }
  }
  // a note cut short by the next one can leave empty measures at the end
  const empty = (m: Measure) => m.R.every((i) => i.rest) && m.L.every((i) => i.rest);
  while (measures.length > 1 && empty(measures[measures.length - 1])) measures.pop();
  return measures;
}
