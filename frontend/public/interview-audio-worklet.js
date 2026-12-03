class InterviewAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new ArrayBuffer(3200);
    this.pcm = new DataView(this.packet);
    this.packetSamples = 0;
    this.remaining = sampleRate / 16000;
    this.sum = 0;
    this.muted = true;
    this.stopped = false;
    this.port.onmessage = ({ data }) => {
      if (data.type === "control") {
        this.flush();
        this.muted = data.event.type !== "answer";
        this.port.postMessage(data.event);
      }
      if (data.type === "finish") {
        this.stopped = true;
        this.flush();
        this.port.postMessage("finished");
      }
    };
  }

  flush() {
    if (!this.packetSamples) return;
    const packet = this.packetSamples === 1600 ? this.packet : this.packet.slice(0, this.packetSamples * 2);
    this.port.postMessage(packet, [packet]);
    this.packet = new ArrayBuffer(3200);
    this.pcm = new DataView(this.packet);
    this.packetSamples = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0]?.[0];
    if (!input) return true;
    const ratio = sampleRate / 16000;
    for (const value of input) {
      const sample = this.muted ? 0 : value;
      let width = 1;
      while (width >= this.remaining) {
        this.sum += sample * this.remaining;
        width -= this.remaining;
        const normalized = Math.max(-1, Math.min(1, this.sum / ratio));
        this.pcm.setInt16(this.packetSamples * 2, Math.round(normalized * 32767), true);
        this.packetSamples += 1;
        this.sum = 0;
        this.remaining = ratio;
        if (this.packetSamples === 1600) this.flush();
      }
      this.sum += sample * width;
      this.remaining -= width;
    }
    return true;
  }
}

registerProcessor("interview-audio", InterviewAudioProcessor);
