// Runs Magenta's Onsets and Frames piano model in the browser (TensorFlow.js).
// Loaded lazily by main.ts so the first page load stays small.
import { OnsetsAndFrames } from '@magenta/music/esm/transcription';
import type { RawNote } from './score';

const CHECKPOINT =
  'https://storage.googleapis.com/magentadata/js/checkpoints/transcription/onsets_frames_uni';

/** Audio is cut into chunks so long recordings show progress and fit in phone memory. */
const CHUNK_SECONDS = 20;

let model: OnsetsAndFrames | null = null;

export async function loadModel(): Promise<void> {
  if (model?.isInitialized()) return;
  model = new OnsetsAndFrames(CHECKPOINT);
  await model.initialize();
}

export async function decodeAudio(file: Blob): Promise<AudioBuffer> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ctx.close();
  }
}

export const MODEL_RATE = 16000;

/** Mix to mono. */
function toMono(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c);
    for (let i = 0; i < src.length; i++) out[i] += src[i] / buf.numberOfChannels;
  }
  return out;
}

const PHASES = 256; // sub-sample positions the filter is precomputed for

/**
 * Resample to 16 kHz with a windowed-sinc low-pass filter. Done here rather than
 * by Magenta, whose Safari fallback path is broken when bundled. A long filter keeps
 * a sharp cut at 8 kHz, so the metronome's high click never reaches the model.
 */
export function resample(src: Float32Array, fromRate: number): Float32Array {
  if (fromRate === MODEL_RATE) return src;
  const ratio = fromRate / MODEL_RATE;
  const out = new Float32Array(Math.floor(src.length / ratio));
  const cutoff = Math.min(1, 1 / ratio) * 0.95;
  const radius = Math.ceil(24 * Math.max(1, ratio));
  const taps = 2 * radius + 1;
  // weights for each sub-sample phase, normalized to keep the level unchanged
  const table = new Float32Array(PHASES * taps);
  for (let ph = 0; ph < PHASES; ph++) {
    let sum = 0;
    for (let k = 0; k < taps; k++) {
      const x = k - radius - ph / PHASES;
      const sinc = x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x);
      const w = Math.abs(x) >= radius ? 0 : sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / radius)); // Hann window
      table[ph * taps + k] = w;
      sum += w;
    }
    for (let k = 0; k < taps; k++) table[ph * taps + k] /= sum;
  }
  for (let i = 0; i < out.length; i++) {
    const center = i * ratio;
    const base = Math.floor(center);
    const ph = Math.min(PHASES - 1, Math.round((center - base) * PHASES));
    const row = ph * taps;
    let acc = 0;
    const lo = base - radius;
    for (let k = 0; k < taps; k++) {
      const j = lo + k;
      if (j >= 0 && j < src.length) acc += src[j] * table[row + k];
    }
    out[i] = acc;
  }
  return out;
}

/** The model only reads these fields, so a plain object stands in for an AudioBuffer. */
function asAudioBuffer(data: Float32Array): AudioBuffer {
  return {
    sampleRate: MODEL_RATE,
    length: data.length,
    duration: data.length / MODEL_RATE,
    numberOfChannels: 1,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
}

async function runModel(pcm16k: Float32Array, offset: number, out: RawNote[]) {
  const ns = await model!.transcribeFromAudioBuffer(asAudioBuffer(pcm16k));
  for (const n of ns.notes ?? []) {
    out.push({
      pitch: n.pitch!,
      start: (n.startTime ?? 0) + offset,
      end: (n.endTime ?? 0) + offset,
      velocity: n.velocity ?? 80,
    });
  }
}

/** Transcribe 16 kHz mono audio in chunks, reporting progress. */
export async function transcribePcm(pcm: Float32Array, onProgress: (fraction: number) => void): Promise<RawNote[]> {
  await loadModel();
  const chunk = CHUNK_SECONDS * MODEL_RATE;
  const notes: RawNote[] = [];
  for (let from = 0; from < pcm.length; from += chunk) {
    onProgress(from / pcm.length);
    await new Promise((r) => setTimeout(r, 30)); // let the progress bar paint
    const to = Math.min(pcm.length, from + chunk);
    if (to - from < MODEL_RATE * 0.5) break; // ignore a tiny tail
    await runModel(pcm.subarray(from, to), from / MODEL_RATE, notes);
  }
  onProgress(1);
  return notes;
}

/** Transcribe one short window of 16 kHz audio that starts `offset` seconds into the recording. */
export async function transcribeWindow(pcm: Float32Array, offset: number): Promise<RawNote[]> {
  await loadModel();
  const notes: RawNote[] = [];
  await runModel(pcm, offset, notes);
  return notes;
}

export async function transcribe(audio: AudioBuffer, onProgress: (fraction: number) => void): Promise<RawNote[]> {
  onProgress(0);
  await new Promise((r) => setTimeout(r, 30));
  return transcribePcm(resample(toMono(audio), audio.sampleRate), onProgress);
}
