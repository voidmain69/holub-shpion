// Люди для режиму «Люди проти голубів»: числа балансу, рух і влучання. Сервер і клієнт читають той самий файл.
import { BIRD, PLAIN, F } from './config.js';

const body = (r, h, step) => ({ r, h, step });
// wind — замах до удару, cool — пауза між ударами, reach і up — як далеко й високо дістає, cone — косинус півкута.
const base = { ...PLAIN, walk: 8.6, run: 14.6, jump: 14.5, climb: 9, tire: 8, rest: 24, size: 1, body: body(0.72, 3.45, 0.95) };
export const HUMANS = [
  { ...base, id: 'janitor', name: 'Степан', job: 'двірник', hp: 1000, run: 15.2, attack: { kind: 'swing', name: 'Мітла', how: 'broom', wind: 110, cool: 380, reach: 7.6, up: 8, cone: 0.1, dmg: 62, push: 15 },
    skill: { name: 'Замести', cool: 5000, reach: 10, up: 10, dmg: 40, push: 24 }, info: 'Мітла б’є всіх перед собою й відкидає. «Замести» змітає зграю й послід у повітрі. Високо не дістає.' },
  { ...base, id: 'zina', name: 'Тітка Зіна', job: 'господиня', hp: 820, walk: 7.6, run: 13, size: 0.93, body: body(0.72, 3.2, 0.95), attack: { kind: 'slipper', name: 'Капець', how: 'slipper', wind: 110, cool: 120, dmg: 46, speed: 62, range: 46 },
    skill: { name: 'Сковорода', hold: true, tire: 17, back: 0.5, cone: 0.25 }, info: 'Капець летить і повертається, може влучити двічі. Сковорода відбиває кулі назад, поки тримаєш. Найповільніша, спина відкрита.' },
  { ...base, id: 'keeper', name: 'Дядько Микола', job: 'голуб’ятник', hp: 960, walk: 8.8, run: 15.6, size: 1.07, body: body(0.72, 3.65, 0.95), attack: { kind: 'net', name: 'Сачок', how: 'net', wind: 120, cool: 750, reach: 7.8, up: 8, cone: 0.55, dmg: 16, hold: 2700, dps: 25, free: 50 },
    skill: { name: 'Зерно', cool: 18000, r: 4.5, ms: 25000 }, info: 'Ловить голуба в сачок і тримає три секунди. Сипле зерно, щоб приманити голодних. Після промаху довго оговтується.' },
  { ...base, id: 'hazmat', name: 'Інспектор Газ', job: 'дератизатор', hp: 780, walk: 8.2, run: 14, size: 1.02, body: body(0.72, 3.5, 0.95), attack: { kind: 'spray', name: 'Розпилювач', how: 'gas', reach: 17, cone: 0.85, dps: 74, tire: 12 },
    skill: { name: 'Хмара', cool: 13000, range: 26, r: 6, ms: 9000, dps: 16 }, tank: { hp: 170 }, info: 'Струмінь газу шкодить усім перед ним, а кинута хмара перекриває вулицю чи дах. Балони на спині вибухають від куль.' },
  { ...base, id: 'kid', name: 'Санько', job: 'шибеник', hp: 760, walk: 10, run: 17, jump: 18, climb: 13, tire: 6, size: 0.76, body: body(0.5, 2.7, 0.95), attack: { kind: 'sling', name: 'Рогатка', how: 'stone', cool: 180, full: 500, dmg: [15, 52], speed: [58, 120] },
    skill: { name: 'Вилізти', hold: true, tire: 26, speed: 9 }, info: 'Що довше тягнеш рогатку, то сильніший постріл. Найшвидший, сам дереться на стіни. Здоров’я найменше серед людей.' },
  { ...base, id: 'vira', name: 'Агентка Віра', job: 'спецслужба', hp: 700, size: 1.05, body: body(0.65, 3.6, 0.95), attack: { kind: 'dart', name: 'Дротики', how: 'dart', cool: 1150, dmg: 30, sleep: 1300, range: 140 },
    skill: { name: 'Бінокль', hold: true, zoom: 3.2, markMs: 6000, cone: 0.985, range: 120 }, info: 'Дротик присипляє: голуб падає з неба. Бінокль позначає голубів для всієї команди. Після пострілу перезаряджає, зблизька слабка.' },
];
export const DASH = { speed: 25, s: 0.2, tire: 16, cool: 900, lunge: 0.12 }; // ривок; lunge — короткий випад під час удару
export const PEOPLE = { worth: 3, respawnMs: 6000, calmMs: 5000, regen: 0.05, per: 4 }; // worth — очок за людину, regen — частка здоров'я за секунду спокою
// що менше голубів на одну людину, то менше в неї здоров'я: один на один теж має бути чесно
export const toughness = (birds, people) => Math.max(0.36, Math.min(1.1, birds / Math.max(1, people) / 4.8));
export const peopleFor = (n) => (n < 2 ? 0 : Math.max(1, Math.floor((n + 1) / PEOPLE.per))); // людей на n гравців
export const humanOf = (s) => (s?.human ? HUMANS[s.human - 1] : null);
export const heightOf = (K) => K.body.h;

// ---------- влучання ----------
const ball = (o, d, x, y, z, r) => { const a = x - o.x, b = y - o.y, c = z - o.z, t = a * d.x + b * d.y + c * d.z; if (t < 0) return 1e9; const q = a * a + b * b + c * c - t * t; return q > r * r ? 1e9 : t - Math.sqrt(r * r - q); };
// {t, head, tank} або null; at — де людина була в мить пострілу, at.fw — швидкість уперед
export function rayHuman(ox, oy, oz, dx, dy, dz, at, yaw, K) {
  const o = { x: ox, y: oy, z: oz }, d = { x: dx, y: dy, z: dz }, h = K.size, fx = -Math.sin(yaw), fz = -Math.cos(yaw), S = (y, r, f = 0) => ball(o, d, at.x + fx * f * h, at.y + y * h, at.z + fz * f * h, r * h);
  const k = Math.max(-0.7, Math.min(1.1, (at.fw ?? 0) / 15)), kid = K.id === 'kid'; // на бігу людина нахиляється: голова й груди попереду ніг
  const b = Math.min(S(0.55, 0.45), S(1.25, 0.52), S(1.95, 0.6, k * 0.15), S(2.55, 0.58, k * 0.4)), e = S((kid ? 3.5 : 3.3) - Math.abs(k) * 0.12, kid ? 0.62 : 0.5, 0.07 + k * 0.62), t = K.tank ? S(2.15, 0.42, -0.6) : 1e9, m = Math.min(b, e, t);
  return m > 1e8 ? null : { t: m, head: e === m || e < b + 0.1 && t > e, tank: t === m };
}
// найближча до точки висота на осі тіла: людина висока, тож відстань «до ніг» нічого не каже
export const bodyY = (K, y0, y) => Math.max(y0 + 0.5, Math.min(y0 + K.body.h - 0.4, y));

// ---------- рух ----------
const GRAV = 32; // люди важчі за птахів: стрибок високий, але швидкий
export const hopOf = (K) => K.jump ** 2 / (2 * GRAV) + 3.2; // найбільша висота над опорою з запасом на ривок у повітрі
export function startDash(p, i, s = DASH.s) { const a = i.mx || i.mz ? Math.atan2(-i.mx, i.mz) : 0, y = i.yaw + a; p.dash = s; p.dx = -Math.sin(y); p.dz = -Math.cos(y); if (!p.ground && s === DASH.s) p.vy = Math.max(p.vy, 6); }
// i: {mx,mz,yaw,pitch,jump,down,run,slow,skill}; L — драбини міста; K — людина
export function stepHuman(p, i, dt, P, K, L) { P.use(K.body); try { step(p, i, dt, P, K, L); } finally { P.use(BIRD); } }
function step(p, i, dt, P, K, L) {
  const sy = Math.sin(i.yaw), cy = Math.cos(i.yaw), len = Math.max(1, Math.hypot(i.mx, i.mz)), mx = i.mx / len, mz = i.mz / len, wx = -sy * mz + cy * mx, wz = -cy * mz - sy * mx; p.flying = false;
  if (p.over) { // переліз через край даху
    const l = p.over, dx = l.ex - p.x, dz = l.ez - p.z, d = Math.hypot(dx, dz), s = 11 * dt; p.y = Math.max(p.y, l.top + 0.05); p.vx = p.vy = p.vz = 0; if (d <= s) { p.x = l.ex; p.z = l.ez; p.over = null; p.ladder = null; p.ground = false; p.hopT = 0.35; } else { p.x += dx / d * s; p.z += dz / d * s; } return;
  }
  p.hopT = Math.max(0, (p.hopT ?? 0) - dt);
  if (!p.ladder && p.hopT <= 0 && (mx || mz)) for (const l of L) {
    const foot = Math.hypot(p.x - l.x, p.z - l.z) < 1.35 && p.y > l.y - 0.6 && p.y < l.top - 0.5, head = Math.hypot(p.x - l.ex, p.z - l.ez) < 1.4 && Math.abs(p.y - l.ey) < 1.2;
    if (foot && wx * l.nx + wz * l.nz < -0.45) { p.ladder = l; p.lflip = false; break; }
    if (head && p.ground && wx * l.nx + wz * l.nz > 0.6) { p.ladder = l; p.lflip = true; p.y = l.top; break; }
  }
  if (p.ladder) {
    const l = p.ladder, k = 1 - Math.exp(-14 * dt); if (!i.mz) p.lflip = false; if (i.jump) { p.ladder = null; p.hopT = 0.5; p.ground = false; p.vx = l.nx * 6; p.vz = l.nz * 6; p.vy = 5; return; }
    p.x += (l.x - p.x) * k; p.z += (l.z - p.z) * k; const v = Math.sign(i.mz) * (p.lflip ? -1 : 1) - (i.down ? 1 : 0); p.y += v * K.climb * dt; p.vx = p.vz = 0; p.vy = v * K.climb; p.ground = false; p.airT = 0;
    if (p.y >= l.top && v > 0) p.over = l; else if (p.y <= l.y + 0.03 && v < 0) { p.y = l.y + 0.05; p.ladder = null; p.hopT = 0.4; } return;
  }
  // шибеник дереться просто по стіні, поки вистачає сил
  if (i.skill && K.skill.speed && i.canRun) {
    const fx = -sy, fz = -cy, r = K.body.r + 0.45, far = p.scram > 0 ? r + 2.2 : r; let d = far; for (const h of [0.25, 1.4, 2.5]) d = Math.min(d, P.ray(p.x, p.y + h, p.z, fx, 0, fz, far));
    if (d < far) { // над головою карниз — відхиляється назад і лізе далі зовні
      let roof = false; for (const e of [-0.4, 0, 0.5]) if (P.ray(p.x + fx * e, p.y + 1.4, p.z + fz * e, 0, 1, 0, 2) < 2) roof = true; const v = roof ? -5 : d > r ? 5 : 1.5;
      p.ground = false; p.scram = 0.3; p.vx = fx * v; p.vz = fz * v; p.vy = roof ? 1.2 : K.skill.speed; P.move(p, dt); return;
    }
    if (p.scram > 0) { p.scram = 0; p.ground = false; p.vx = fx * 6; p.vz = fz * 6; p.vy = 6; }
  } p.scram = 0;
  if (p.dash > 0) { p.dash -= dt; p.vx = p.dx * DASH.speed; p.vz = p.dz * DASH.speed; if (p.ground && i.jump) { p.vy = K.jump; p.ground = false; } else p.vy = p.ground ? -2 : Math.max(p.vy - GRAV * dt, -26); p.airT = p.ground ? 0 : (p.airT || 0) + dt; P.move(p, dt); return; }
  const sp = (i.run && i.canRun ? K.run : K.walk) * (i.slow ? 0.5 : 1);
  if (p.ground) { const k = 1 - Math.exp(-17 * dt); p.vx += (wx * sp - p.vx) * k; p.vz += (wz * sp - p.vz) * k; p.vy = -2; p.airT = 0; if (i.jump) { p.vy = K.jump; p.ground = false; } } else { const k = 1 - Math.exp(-6 * dt); p.airT = (p.airT || 0) + dt; p.vx += (wx * sp - p.vx) * k; p.vz += (wz * sp - p.vz) * k; p.vy = Math.max(p.vy - GRAV * dt, -26); }
  p.rise = Math.max(-1, Math.min(1, (p.rise || 0) * Math.exp(-14 * dt))); P.move(p, dt);
}
export const humanFlags = (f) => f & (F.AIM | F.RUN | F.LADDER | F.GUARD | F.SPRAY);
