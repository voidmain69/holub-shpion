// Синтезує звуки, яких немає у вільних паках (воркування, постріли, ляп). node tools/make-sounds.mjs
import fs from 'node:fs';
const SR = 22050, out = new URL('../client/public/sounds/', import.meta.url);
function save(name, sec, f, looped = false) {
  const n = Math.floor(sec * SR), a = new Float32Array(n); let pk = 0; const st = {}; for (let i = 0; i < n; i++) { a[i] = f(i / SR, st) * (looped ? 1 : Math.min(1, (n - i) / 200)); pk = Math.max(pk, Math.abs(a[i])); }
  const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(a[i] / pk * 29000), 44 + i * 2); fs.writeFileSync(new URL(name + '.wav', out), b);
}
let seed = 7; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const lp = (s, k, x, c) => (s[k] = (s[k] ?? 0) + ((x - (s[k] ?? 0)) * c)), S = (x) => Math.sin(x * 6.2832), E = Math.exp;
const gun = (c, d, f0, len, tail = 0.15) => [len, (t, s) => lp(s, 'a', noise(), c) * E(-t * d) + S(f0 * t * E(-t * 9)) * E(-t * 16) * 0.9 + lp(s, 'b', noise(), 0.12) * E(-t * 7) * tail];
save('pistol', ...gun(0.5, 32, 170, 0.32)); save('smg', ...gun(0.62, 42, 210, 0.22)); save('rifle', ...gun(0.55, 24, 140, 0.4, 0.3)); save('shotgun', ...gun(0.38, 13, 85, 0.6, 0.6)); save('sniper', ...gun(0.5, 10, 95, 0.9, 0.8));
save('silenced', 0.16, (t, s) => lp(s, 'a', noise(), 0.28) * E(-t * 45) + S(300 * t) * E(-t * 80) * 0.3);
save('coo', 1.15, (t) => { const n = t < 0.3 ? [t / 0.3, 330] : t < 0.85 ? [(t - 0.3) / 0.55, 430] : [(t - 0.85) / 0.3, 350], e = Math.sin(Math.PI * n[0]) ** 0.7, w = 1 + 0.35 * S(t * 26); return S((n[1] + 25 * Math.sin(n[0] * 3)) * t) * e * w + 0.2 * S(n[1] * 2 * t) * e; });
save('splat', 0.5, (t, s) => lp(s, 'a', noise(), 0.35 * E(-t * 9) + 0.02) * E(-t * 9) + S(160 * t * E(-t * 6)) * E(-t * 12) * 0.8);
save('hit', 0.09, (t) => S(1900 * t) * E(-t * 55) + S(2700 * t) * E(-t * 70) * 0.5); save('kill', 0.45, (t) => S((t < 0.12 ? 660 : t < 0.24 ? 880 : 1320) * t) * E(-(t % 0.12) * 9) * (t > 0.24 ? E(-(t - 0.24) * 9) : 1));
save('hurt', 0.2, (t, s) => lp(s, 'a', noise(), 0.2) * E(-t * 20) + S((520 - 900 * t) * t) * E(-t * 14) * 0.7); save('peck', 0.07, (t, s) => lp(s, 'a', noise(), 0.7) * E(-t * 90)); save('swing', 0.2, (t, s) => lp(s, 'a', noise(), 0.3) * Math.sin(Math.PI * t / 0.2) ** 3);
save('pickup', 0.18, (t) => S((t < 0.07 ? 720 : 1080) * t) * E(-(t % 0.07) * 14)); save('reload', 0.34, (t, s) => lp(s, 'a', noise(), 0.6) * (E(-t * 70) + (t > 0.2 ? E(-(t - 0.2) * 80) : 0))); save('bell', 1.1, (t) => (S(740 * t) + 0.6 * S(1110 * t) + 0.3 * S(2230 * t)) * E(-t * 4)); save('open', 0.4, (t, s) => lp(s, 'a', noise(), 0.25) * (0.5 + 0.5 * S(t * 19)) * E(-t * 5)); save('empty', 0.05, (t, s) => lp(s, 'a', noise(), 0.8) * E(-t * 130));
// мотор шахеда: ціле число періодів за секунду, щоб петля не клацала на стику; вибух — низький удар і довгий гуркіт
save('shahed', 1, (t) => { const p = (t * 62) % 1; return (E(-p * 5) * S(t * 248) + 0.5 * E(-p * 3) * S(t * 124) + 0.22 * S(t * 496 + 0.3 * S(t * 31))) * (0.85 + 0.15 * S(t * 7)); }, true);
save('blast', 2.4, (t, s) => lp(s, 'a', noise(), 0.5 * E(-t * 7) + 0.03) * E(-t * 2.4) * 1.6 + S(58 * t * E(-t * 1.2)) * E(-t * 4) * 1.3 + lp(s, 'b', noise(), 0.04) * E(-t * 1.6) * 1.5);
// писк щура: два короткі злети високого тону з хрипом
save('squeak', 0.24, (t, s) => { const k = t < 0.1 ? t / 0.1 : (t - 0.12) / 0.12; if (k < 0 || k > 1) return 0; const e = Math.sin(Math.PI * k) ** 0.8; s.p = (s.p ?? 0) + (2300 + 1500 * Math.sin(Math.PI * k * 0.8) + 160 * S(t * 90)) / SR; return (S(s.p) + 0.35 * S(s.p * 2) + 0.12 * noise()) * e * (t < 0.1 ? 0.8 : 1); });
