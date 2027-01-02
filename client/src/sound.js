import { Howl, Howler } from 'howler';
const wav = ['pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'silenced', 'flap1', 'flap2', 'flap3', 'flap4', 'flap5', 'flap6', 'takeoff', 'coo', 'splat', 'hit', 'kill', 'hurt', 'peck', 'swing', 'pickup', 'reload', 'bell', 'open', 'empty', 'shahed', 'blast', 'meow1', 'meow2', 'growl', 'hiss', 'yowl', 'squeak'], ogg = ['land', 'jump_a', 'weapon_change', 'enemy_destroy'];
const bank = {}; for (const n of wav) bank[n] = new Howl({ src: [`/sounds/${n}.wav`] }); for (const n of ogg) bank[n] = new Howl({ src: [`/sounds/${n}.ogg`] });
export const ear = { x: 0, y: 0, z: 0, yaw: 0 };
export const setVolume = (v) => Howler.volume(v);
// гучність і панорама для точки у світі; ref — відстань, на якій звук удвічі тихіший
const hear = (at, ref) => { const x = at.x - ear.x, z = at.z - ear.z, d = Math.hypot(x, at.y - ear.y, z); return [1 / (1 + (d / ref) ** 1.5), d > 1 ? (x * Math.cos(ear.yaw) - z * Math.sin(ear.yaw)) / d * 0.7 : 0]; };
export function loop(name, ref = 32) { // безперервний звук, що рухається
  const h = bank[name], id = h.play(); h.loop(true, id); h.volume(0, id);
  return { at(p, vol, rate) { const [k, pan] = hear(p, ref); h.volume(vol * k, id); h.stereo(pan, id); h.rate(rate, id); }, stop() { h.stop(id); } };
}
export function play(name, { vol = 0.5, rate = 1, at = null, jitter = 0.06, ref = 14 } = {}) {
  let pan = 0; if (at) { const [k, p] = hear(at, ref); vol *= k; if (vol < 0.012) return; pan = p; }
  const h = bank[name], id = h.play(); h.volume(vol, id); h.rate(rate * (1 + (Math.random() - 0.5) * 2 * jitter), id); if (pan) h.stereo(pan, id);
}
// Один змах крил: щоразу інший запис, трохи інша сила й висота, щоб не звучало петлею
let lastFlap = 0;
export function flap(o) { lastFlap = (lastFlap + 1 + (Math.random() * 5 | 0)) % 6; play('flap' + (lastFlap + 1), { jitter: 0.1, ref: 9, ...o, vol: o.vol * (0.7 + Math.random() * 0.45) }); }
