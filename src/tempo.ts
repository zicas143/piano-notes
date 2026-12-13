import type { RawNote } from './score';

const HOP = 0.01; // 10 ms analysis frames

/** Onset-strength curve: one bump per note onset, weighted by loudness. */
function onsetEnvelope(notes: RawNote[]): { env: Float32Array; t0: number } {
  let t0 = Infinity;
  let tEnd = 0;
  for (const n of notes) {
    t0 = Math.min(t0, n.start);
    tEnd = Math.max(tEnd, n.start);
  }
  const len = Math.ceil((tEnd - t0) / HOP) + 300;
  const env = new Float32Array(len);
  for (const n of notes) {
    const i = Math.round((n.start - t0) / HOP);
    // spread each onset over a few frames so slightly uneven playing still lines up
    for (let d = -2; d <= 2; d++) {
      if (i + d >= 0 && i + d < len) env[i + d] += (0.3 + n.velocity / 127) * (1 - Math.abs(d) / 3);
    }
  }
  return { env, t0 };
}

/**
 * Guess the tempo (quarter notes per minute): autocorrelate the onset curve
 * and weight the result toward moderate tempos.
 */
export function estimateBpm(notes: RawNote[]): number | null {
  if (notes.length < 8) return null;
  const { env } = onsetEnvelope(notes);
  const len = env.length;
  let best = 0;
  let bestBpm = 0;
  for (let bpm = 40; bpm <= 200; bpm += 0.5) {
    const lag = 60 / bpm / HOP;
    let sum = 0;
    // score the beat lag plus its half and double, so the grid is consistent
    for (const mult of [0.5, 1, 2]) {
      const l = Math.round(lag * mult);
      let s = 0;
      for (let i = 0; i + l < len; i++) s += env[i] * env[i + l];
      sum += s * (mult === 1 ? 1 : 0.5);
    }
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 100) / 0.9, 2));
    if (sum * prior > best) {
      best = sum * prior;
      bestBpm = bpm;
    }
  }
  return bestBpm ? Math.round(bestBpm) : null;
}

/**
 * Find the beat times (seconds) with dynamic programming (Ellis 2007): beats
 * like to sit on onsets, and the gap between beats likes to stay near the
 * given tempo but may drift. This follows a player who speeds up or slows down.
 */
export function trackBeats(notes: RawNote[], bpm: number): number[] {
  const period = 60 / bpm;
  if (notes.length < 2) return [notes[0]?.start ?? 0, (notes[0]?.start ?? 0) + period];
  const { env, t0 } = onsetEnvelope(notes);
  const len = env.length;
  const P = period / HOP;
  const ALPHA = 30; // how strongly the beat spacing resists change
  const score = new Float32Array(len);
  const back = new Int32Array(len).fill(-1);
  const lo = Math.round(P / 2);
  const hi = Math.round(P * 2);
  for (let t = 0; t < len; t++) {
    let best = 0;
    let arg = -1;
    for (let tau = t - hi; tau <= t - lo; tau++) {
      if (tau < 0) continue;
      const v = score[tau] - ALPHA * Math.log((t - tau) / P) ** 2;
      if (v > best) {
        best = v;
        arg = tau;
      }
    }
    score[t] = env[t] + best;
    back[t] = arg;
  }
  // the last beat: best score near the end of the playing
  let t = len - 1;
  for (let i = Math.max(0, len - 300 - Math.round(P)); i < len; i++) if (score[i] > score[t]) t = i;
  const frames: number[] = [];
  for (; t >= 0; t = back[t]) frames.push(t);
  frames.reverse();

  const beats = frames.map((f) => t0 + f * HOP);
  if (beats.length < 2) return [t0, t0 + period];
  // extend evenly before the first and after the last tracked beat
  const lastEnd = notes.reduce((m, n) => Math.max(m, n.end), 0);
  const first = beats[1] - beats[0];
  while (beats[0] > t0 + 0.05) beats.unshift(beats[0] - first);
  const last = beats[beats.length - 1] - beats[beats.length - 2];
  while (beats[beats.length - 1] < lastEnd + period) beats.push(beats[beats.length - 1] + last);
  return beats;
}

/** Position of time `t` in beats (fractional), interpolating between tracked beats. */
export function beatPosition(beats: number[], t: number): number {
  let lo = 0;
  let hi = beats.length - 1;
  if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]);
  if (t >= beats[hi]) return hi + (t - beats[hi]) / (beats[hi] - beats[hi - 1]);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo]);
}

/**
 * Beat grid for a recording made with the metronome. The tempo is known exactly;
 * only the delay between a click and when her playing of it shows up in the
 * recording (speaker + mic + reaction) is unknown, and devices differ a lot
 * (Bluetooth speakers add a few hundred ms). Search a wide range of delays and
 * score each by how well the notes sit on the beat hierarchy: landing on
 * sixteenths, more so on eighths, more so on beats. A grid shifted by a sixteenth
 * fits the sixteenths just as well but puts the beat notes off the beat, so it loses.
 * `firstBeat` is the first click in recording time; returns quarter-note beat times.
 */
export function metronomeGrid(
  notes: RawNote[],
  firstBeat: number,
  quarter: number,
  guess: number,
  duration: number,
): { beats: number[]; latency: number } {
  const sixteenth = quarter / 4;
  const onsets = notes.filter((n) => n.start > firstBeat - quarter);
  let latency = guess;
  if (onsets.length >= 3) {
    const dist = (x: number) => Math.abs(x - Math.round(x));
    let best = Infinity;
    const lo = -0.12;
    const hi = Math.min(0.45, quarter * 0.7);
    for (let L = lo; L <= hi; L += 0.004) {
      let cost = 0;
      for (const n of onsets) {
        const x = (n.start - firstBeat - L) / sixteenth;
        const w = 0.3 + n.velocity / 127;
        cost += w * (dist(x) ** 2 + 0.5 * dist(x / 2) ** 2 + 0.25 * dist(x / 4) ** 2);
      }
      cost += 0.01 * onsets.length * ((L - guess) / quarter) ** 2; // mild pull toward the guess
      if (cost < best) {
        best = cost;
        latency = L;
      }
    }
  }
  const beats: number[] = [];
  const t0 = firstBeat + latency;
  for (let k = -8; t0 + k * quarter < duration + 2 * quarter; k++) beats.push(t0 + k * quarter);
  return { beats, latency };
}

/** Drop "notes" that are really metronome clicks: very high and right on a click. */
export function withoutClicks(notes: RawNote[], clickTimes: number[]): RawNote[] {
  return notes.filter((n) => n.pitch < 96 || !clickTimes.some((c) => Math.abs(n.start - c) < 0.05));
}
