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

const MODEL_RATE = 16000;

/** Mix to mono. */
function toMono(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c);
    for (let i = 0; i < src.length; i++) out[i] += src[i] / buf.numberOfChannels;
  }
  return out;
}

/**
 * Resample to 16 kHz with a windowed-sinc low-pass filter. Done here rather than
 * by Magenta, whose Safari fallback path is broken when bundled.
 */
function resample(src: Float32Array, fromRate: number): Float32Array {
  if (fromRate === MODEL_RATE) return src;
  const ratio = fromRate / MODEL_RATE;
  const out = new Float32Array(Math.floor(src.length / ratio));
  const cutoff = Math.min(1, 1 / ratio) * 0.95;
  const radius = Math.ceil(12 * Math.max(1, ratio));
  for (let i = 0; i < out.length; i++) {
    const center = i * ratio;
    const lo = Math.max(0, Math.ceil(center - radius));
    const hi = Math.min(src.length - 1, Math.floor(center + radius));
    let sum = 0;
    let wsum = 0;
    for (let j = lo; j <= hi; j++) {
      const x = j - center;
      const sinc = x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x);
      const w = sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / radius)); // Hann window
      sum += src[j] * w;
      wsum += w;
    }
    out[i] = wsum ? sum / wsum : 0;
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

export async function transcribe(
  audio: AudioBuffer,
  onProgress: (fraction: number) => void,
): Promise<RawNote[]> {
  await loadModel();
  onProgress(0);
  await new Promise((r) => setTimeout(r, 30));
  const pcm = resample(toMono(audio), audio.sampleRate);
  const chunk = CHUNK_SECONDS * MODEL_RATE;
  const notes: RawNote[] = [];
  for (let from = 0; from < pcm.length; from += chunk) {
    onProgress(from / pcm.length);
    await new Promise((r) => setTimeout(r, 30)); // let the progress bar paint
    const to = Math.min(pcm.length, from + chunk);
    if (to - from < MODEL_RATE * 0.5) break; // ignore a tiny tail
    const offset = from / MODEL_RATE;
    const ns = await model!.transcribeFromAudioBuffer(asAudioBuffer(pcm.subarray(from, to)));
    for (const n of ns.notes ?? []) {
      notes.push({
        pitch: n.pitch!,
        start: (n.startTime ?? 0) + offset,
        end: (n.endTime ?? 0) + offset,
        velocity: n.velocity ?? 80,
      });
    }
  }
  onProgress(1);
  return notes;
}
