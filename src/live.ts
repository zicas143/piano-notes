// Live mode: record from the mic and transcribe in short overlapping windows
// while she plays. Notes show up a few seconds late; a full pass runs at the end.
import { audio } from './player';
import type { RawNote } from './score';

const STEP = 2.5; // seconds of new audio before the next window is transcribed
const CONTEXT = 1; // seconds of earlier audio given to the model for context
const SETTLE = 0.6; // onsets this close to the end of a window wait for the next one

export class LiveRecorder {
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  private pcm = new Float32Array(48000 * 60);
  private length = 0;
  rate = 48000;
  /** Audio-clock time of the first recorded sample. */
  startTime = -1;
  private running = false;
  private cursor = 0; // seconds: onsets before this are final in the live preview
  readonly notes: RawNote[] = [];

  constructor(
    private stream: MediaStream,
    private onNotes: (notes: RawNote[]) => void,
  ) {}

  async start() {
    const ac = audio();
    this.rate = ac.sampleRate;
    await ac.audioWorklet.addModule('./recorder-worklet.js');
    this.source = ac.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(ac, 'recorder');
    this.sink = ac.createGain();
    this.sink.gain.value = 0; // the node must reach the speakers to run, but silently
    this.source.connect(this.node).connect(this.sink).connect(ac.destination);
    this.node.port.onmessage = (e: MessageEvent<{ time: number; data: Float32Array }>) => {
      if (this.startTime < 0) this.startTime = e.data.time;
      this.append(e.data.data);
    };
    this.running = true;
    void this.loop();
  }

  private append(data: Float32Array) {
    if (this.length + data.length > this.pcm.length) {
      const bigger = new Float32Array(this.pcm.length * 2);
      bigger.set(this.pcm.subarray(0, this.length));
      this.pcm = bigger;
    }
    this.pcm.set(data, this.length);
    this.length += data.length;
  }

  get seconds(): number {
    return this.length / this.rate;
  }

  private async loop() {
    const tr = await import('./transcribe');
    while (this.running) {
      const end = this.seconds;
      if (end - this.cursor < STEP) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      const from = Math.max(0, this.cursor - CONTEXT);
      const slice = this.pcm.slice(Math.floor(from * this.rate), Math.floor(end * this.rate));
      const found = await tr.transcribeWindow(tr.resample(slice, this.rate), from);
      if (!this.running) break;
      const until = end - SETTLE;
      for (const n of found) if (n.start >= this.cursor && n.start < until) this.notes.push(n);
      this.cursor = until;
      this.onNotes(this.notes);
    }
  }

  /** Stop recording; returns all the audio (mono, at `rate`). */
  stop(): Float32Array {
    this.running = false;
    this.node?.port.close();
    this.source?.disconnect();
    this.node?.disconnect();
    this.sink?.disconnect();
    this.stream.getTracks().forEach((t) => t.stop());
    return this.pcm.slice(0, this.length);
  }
}
