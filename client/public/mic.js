// Збирає звук мікрофона у шматки по 20 мс (960 відліків при 48 кГц)
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(960); this.n = 0; }
  process([i]) { const c = i[0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 960) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(960); this.n = 0; } } return true; }
});
