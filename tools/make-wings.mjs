// Нарізає змахи крил зі справжнього запису голубів (потрібен ffmpeg). node tools/make-wings.mjs запис.mp3
// Запис: https://freesound.org/people/5ro4/sounds/701283 (CC0)
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const src = process.argv[2], out = fileURLToPath(new URL('../client/public/sounds/', import.meta.url)), SR = 22050;
const CUT = { flap1: [2.575, 0.15], flap2: [2.695, 0.14], flap3: [2.795, 0.13], flap4: [2.885, 0.17], flap5: [0.085, 0.16], flap6: [0.345, 0.17], takeoff: [2.575, 0.85] };
for (const [name, [at, len]] of Object.entries(CUT)) { // гул і різкий верх прибираємо, краї згладжуємо
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', at, '-t', len, '-i', src, '-ac', '1', '-af', 'highpass=f=170,highpass=f=170,lowpass=f=3800', '-ar', SR, '-f', 's16le', '-']), n = raw.length >> 1, a = new Float32Array(n); let pk = 0;
  const up = 0.018 * SR, dn = (name === 'takeoff' ? 0.35 : 0.075) * SR; for (let i = 0; i < n; i++) { a[i] = raw.readInt16LE(i * 2) * Math.sin(Math.min(1, i / up) * 1.5708) ** 2 * Math.sin(Math.min(1, (n - i) / dn) * 1.5708) ** 2; pk = Math.max(pk, Math.abs(a[i])); }
  const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(a[i] / pk * 27000), 44 + i * 2); fs.writeFileSync(out + name + '.wav', b);
}
