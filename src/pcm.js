// Batch 16 kHz mono samples off the UI thread.
class Recorder extends AudioWorkletProcessor {
  data = new Float32Array(1024)
  n = 0
  constructor() {
    super()
    this.port.onmessage = () => {
      if (this.n) this.port.postMessage(this.data.slice(0, this.n))
      this.port.postMessage(null)
    }
  }
  process(inputs) {
    for (const sample of inputs[0][0] || []) {
      this.data[this.n++] = sample
      if (this.n === this.data.length) {
        this.port.postMessage(this.data)
        this.n = 0
      }
    }
    return true
  }
}
registerProcessor('recorder', Recorder)
