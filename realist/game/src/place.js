// Звуки місць: листя в парку, гул вулиці, цвіркуни вночі, далекий гавкіт і швидка, вітер на висоті. Усе синтезоване, файлів немає.
// Тихіші за кроки й крила: підказки про ворога не тонуть. Сигнал далекої машини — «ні-но» швидкої, на повітряну тривогу не схожий.
import { Howler } from 'howler';
import { wx } from './weather.js';
const { hypot, max, min, PI, random: rnd, sin, exp } = Math, k01 = (x) => max(0, min(1, x));
let S = null;
function build(c) {
  const buf = (sec, f) => { const b = c.createBuffer(1, c.sampleRate * sec | 0, c.sampleRate), d = b.getChannelData(0); f(d, c.sampleRate); return b; }, out = Howler.masterGain;
  const noise = buf(4, (d) => { for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }), brown = buf(5, (d) => { let e = 0; for (let i = 0; i < d.length; i++) { e = e * 0.992 + (rnd() * 2 - 1) * 0.055; d[i] = e; } const n = 9000; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); } });
  // два цвіркуни різної висоти: трелі по 3–4 удари
  const cricket = buf(6, (d, r) => { for (const [f, per, n, a, o] of [[4350, 0.62, 3, 0.5, 0], [4780, 0.83, 4, 0.34, 0.2], [3900, 1.5, 9, 0.2, 0.5]]) for (let t = o; t < 5.6; t += per) { const v = a * (0.75 + 0.25 * sin(t * 7)); for (let k = 0; k < n; k++) { const s = (t + k * 0.052) * r | 0, l = 0.036 * r | 0; for (let i = 0; i < l && s + i < d.length; i++) d[s + i] += v * sin(PI * i / l) ** 2 * sin(2 * PI * f * i / r); } } });
  const loop = (b, type, f, q) => { const s = c.createBufferSource(), a = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; a.type = type; a.frequency.value = f; a.Q.value = q; g.gain.value = 0; s.connect(a).connect(g).connect(out); s.start(0, rnd() * b.duration); return { g: g.gain, f: a.frequency }; };
  // відлуння міста для далеких звуків
  const rev = c.createConvolver(); rev.buffer = (() => { const b = c.createBuffer(2, c.sampleRate * 1.6 | 0, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * exp(-i / c.sampleRate * 4.2) * 0.35; } return b; })(); rev.connect(out);
  return { c, rev, leaf: loop(noise, 'bandpass', 4200, 0.5), hum: loop(brown, 'lowpass', 170, 0.3), high: loop(noise, 'bandpass', 520, 0.7), cr: loop(cricket, 'highpass', 2500, 0.3) };
}
const far = (vol, hz) => { const { c, rev } = S, g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); f.type = 'lowpass'; f.frequency.value = hz; g.gain.value = vol; p.pan.value = rnd() * 1.6 - 0.8; f.connect(g).connect(p); p.connect(rev); const d = c.createGain(); d.gain.value = 0.35; p.connect(d).connect(Howler.masterGain); return f; };
function bark() { // гавкіт: різкий спад висоти крізь два «голосові» резонанси
  const { c } = S, to = far(0.16, 1500), base = 260 + rnd() * 190; let t = c.currentTime + 0.05; for (let i = 0, n = 2 + rnd() * 4 | 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), a = c.createBiquadFilter(), k = 0.9 + rnd() * 0.2; o.type = 'sawtooth'; o.frequency.setValueAtTime(base * k * 0.8, t); o.frequency.linearRampToValueAtTime(base * k * 1.5, t + 0.03); o.frequency.exponentialRampToValueAtTime(base * k * 0.6, t + 0.15); a.type = 'bandpass'; a.frequency.value = 900 * k; a.Q.value = 1.4; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.015); g.gain.exponentialRampToValueAtTime(0.01, t + 0.17); o.connect(a).connect(g).connect(to); o.start(t); o.stop(t + 0.2); t += 0.28 + rnd() * 0.35; }
}
function ambulance() { const { c } = S, to = far(0.03, 1100), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + 0.05, L = 9; o.type = 'triangle'; for (let i = 0; i * 0.55 < L; i++) o.frequency.setValueAtTime(i % 2 ? 440 : 587, t + i * 0.55); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 3); g.gain.linearRampToValueAtTime(0, t + L); o.connect(g).connect(to); o.start(t); o.stop(t + L); }

export class Place {
  constructor(W) { this.trees = W.objs.filter((o) => /^tree/.test(o.m)); this.lawns = W.boxes.filter((b) => !b.thin && !b.solid && b.color !== 0xcfc6b4); this.half = W.half; this.at = 0; this.leaf = 0; this.green = 0; this.dog = 12 + rnd() * 25; this.car = 40 + rnd() * 60; }
  update(dt, eye, speed) {
    const c = Howler.ctx; if (!c || c.state !== 'running') return; S ??= build(c); if (S.c !== c) S = build(c);
    if ((this.at -= dt) < 0) { this.at = 0.4; let l = 0; for (const o of this.trees) { const d = hypot(o.x - eye.x, o.z - eye.z, eye.y - 6); if (d < 30) l += (1 - d / 30) ** 2; } this.leaf = min(1, l * 0.7); let g = 0; for (const b of this.lawns) g = max(g, 1 - hypot(max(0, Math.abs(eye.x - b.x) - b.w / 2), max(0, Math.abs(eye.z - b.z) - b.d / 2), eye.y * 0.7) / 32); this.green = k01(g); }
    const n = c.currentTime, dry = 1 - k01(wx.rain * 2), set = (k, v) => S[k].g.setTargetAtTime(v, n, 0.5), up = k01((eye.y - 9) / 40);
    set('leaf', this.leaf * (0.006 + 0.05 * wx.gust ** 1.3)); S.leaf.f.setTargetAtTime(3300 + wx.gust * 1900, n, 0.5); set('hum', (0.11 - 0.05 * up) * (1 - 0.55 * wx.night) * (1 - 0.3 * wx.fog)); set('cr', 0.03 * k01(wx.night * 1.6 - 0.5) * dry * (0.15 + 0.85 * this.green) * (1 - up * 0.8)); set('high', up * (0.014 + 0.03 * wx.gust) + k01((speed - 9) / 18) ** 2 * 0.05); S.high.f.setTargetAtTime(380 + speed * 22 + wx.gust * 160, n, 0.3);
    if ((this.dog -= dt) < 0) { this.dog = 22 + rnd() * 45 - 12 * wx.night; bark(); } if ((this.car -= dt) < 0) { this.car = 100 + rnd() * 120; ambulance(); }
  }
}
// вихід у лобі: місця більше немає
export function hush() { if (S) for (const k of ['leaf', 'hum', 'high', 'cr']) S[k].g.setTargetAtTime(0, S.c.currentTime, 0.4); }
