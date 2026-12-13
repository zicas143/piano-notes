// Captures microphone audio as mono PCM, with the audio-clock time of each batch,
// so the recording can be lined up exactly with the metronome clicks.
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(4096);
    this.fill = 0;
    this.startTime = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (channels && channels.length) {
      const n = channels[0].length;
      if (this.fill === 0) this.startTime = currentTime;
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (let c = 0; c < channels.length; c++) v += channels[c][i];
        this.buf[this.fill++] = v / channels.length;
        if (this.fill === this.buf.length) this.flush(i + 1);
      }
    }
    return true;
  }

  /** Send the full batch; the next batch starts at sample `done` of the current block. */
  flush(done) {
    const data = this.buf;
    this.port.postMessage({ time: this.startTime, data }, [data.buffer]);
    this.buf = new Float32Array(4096);
    this.fill = 0;
    this.startTime = currentTime + done / sampleRate;
  }
}

registerProcessor('recorder', RecorderProcessor);
