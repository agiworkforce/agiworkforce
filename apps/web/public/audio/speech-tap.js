/* global AudioWorkletProcessor, registerProcessor */
const FRAMES_PER_MESSAGE = 1600;

class SpeechTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(FRAMES_PER_MESSAGE);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      const bounded = Math.max(-1, Math.min(1, sample));
      this.samples[this.filled] = bounded < 0 ? bounded * 0x8000 : bounded * 0x7fff;
      this.filled += 1;
      if (this.filled === FRAMES_PER_MESSAGE) {
        this.port.postMessage(this.samples.buffer, [this.samples.buffer]);
        this.samples = new Int16Array(FRAMES_PER_MESSAGE);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('speech-tap', SpeechTap);
