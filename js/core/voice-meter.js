// Repère quand on parle. Tourne avec le son, à part de la page : il ne ralentit pas quand elle passe en arrière-plan.
class Meter extends AudioWorkletProcessor {
  constructor() {
    super();
    Object.assign(this, { sum: 0, n: 0, quiet: 0, on: false });
  }

  process([input]) {
    for (const v of input[0] || []) this.sum += v * v;
    this.n += 128;
    if (this.n < sampleRate / 50) return true;
    const loud = Math.sqrt(this.sum / this.n) > 0.008; // -42 dB : plus fort qu'une pièce calme
    this.quiet = loud ? 0 : this.quiet + 1;
    const now = loud || (this.on && this.quiet < 18); // un tiers de seconde entre deux mots ne compte pas comme un silence
    if (now !== this.on) this.port.postMessage(this.on = now);
    this.sum = this.n = 0;
    return true;
  }
}
registerProcessor('voix', Meter);
