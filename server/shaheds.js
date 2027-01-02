// Шахеди: зрідка прилітають з-за міста, летять над дахами до випадкового голуба, пікірують і вибухають. Їх можна збити.
import { SHAHED } from '../shared/config.js';
import { rayBall } from '../shared/physics.js';
import { Shahed } from './state.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Shaheds {
  constructor(game) { this.g = game; this.list = new Map(); }
  clear() { this.list.clear(); this.g.state.shaheds.clear(); this.next = this.g.now + SHAHED.firstMs * this.g.lv.drone; }

  step(dt) {
    const g = this.g;
    if (g.now >= this.next) { this.next = g.now + rnd(...SHAHED.everyMs) * g.lv.drone; for (let i = g.p.size >= SHAHED.pairFrom ? 2 : 1; i > 0; i--) this.launch(); }
    for (const d of [...this.list.values()]) this.move(d, dt);
  }
  launch() {
    const g = this.g, busy = new Set([...this.list.values()].map((d) => d.target)), all = [...g.p.values()].filter((p) => !p.dead), free = all.filter((p) => !busy.has(p.id)), pool = free.length ? free : all;
    if (!pool.length) return null;
    const p = pool[Math.floor(Math.random() * pool.length)], a = Math.random() * 6.283, R = g.world.half * 1.42 + 30, s = new Shahed(), id = '' + ++g.uid;
    s.x = Math.sin(a) * R; s.z = Math.cos(a) * R; s.y = rnd(...SHAHED.height); s.dive = false; s.tx = s.ty = s.tz = 0; s.hp = 100;
    const l = Math.hypot(p.s.x - s.x, p.s.z - s.z), d = { id, s, target: p.id, aim: { x: p.s.x, y: p.s.y, z: p.s.z }, alt: s.y, hp: SHAHED.hp, v: SHAHED.speed, dir: { x: (p.s.x - s.x) / l, y: 0, z: (p.s.z - s.z) / l }, t: g.now, ph: Math.random() * 6.28, hist: [] };
    this.face(d); this.list.set(id, d); g.state.shaheds.set(id, s); g.emit('shahed', { id }); return d;
  }
  face(d) { d.s.yaw = Math.atan2(-d.dir.x, -d.dir.z); d.s.pitch = Math.asin(Math.max(-1, Math.min(1, d.dir.y))); }

  move(d, dt) {
    const g = this.g, s = d.s, p = g.p.get(d.target);
    if (!s.dive) {
      if (p && !p.dead) d.aim = { x: p.s.x, y: p.s.y, z: p.s.z };
      if (Math.hypot(d.aim.x - s.x, d.aim.z - s.z) < SHAHED.diveDist) { // ціль зафіксовано: від цього місця ще можна втекти
        const base = g.phys.floor(d.aim.x, d.aim.y + 0.6, d.aim.z);
        for (let i = 0; i < 10; i++) { // б'ємо на тому ж рівні, де голуб: інакше з даху не видно кола внизу
          const a = Math.random() * 6.283, r = i < 9 ? Math.random() * SHAHED.miss : 0; s.tx = d.aim.x + Math.sin(a) * r; s.tz = d.aim.z + Math.cos(a) * r; s.ty = g.phys.floor(s.tx, 60, s.tz); if (Math.abs(s.ty - base) < 2) break;
        }
        s.dive = true;
      }
    }
    let x, y, z, l;
    if (s.dive) { x = s.tx - s.x; y = s.ty - s.y; z = s.tz - s.z; l = Math.hypot(x, y, z) || 1; } else { x = d.aim.x - s.x; z = d.aim.z - s.z; const f = Math.hypot(x, z) || 1; const e = d.hurt && f < 160, a = Math.sin((g.now - d.t) * (e ? 0.0021 : 0.0011) + d.ph) * (e ? SHAHED.evade : SHAHED.weave), ca = Math.cos(a), sa = Math.sin(a), x0 = x; x = x * ca - z * sa; z = x0 * sa + z * ca; // петляє, а підбитий кидається з боку в бік
      y = Math.max(-0.3, Math.min(0.3, (d.alt + (e ? Math.sin((g.now - d.t) * 0.0016 + d.ph) * 6 : 0) - s.y) * 0.05)) * f; l = Math.hypot(x, y, z); }
    const k = 1 - Math.exp(-(s.dive ? 3.5 : 1.5) * dt), v = d.dir; v.x += (x / l - v.x) * k; v.y += (y / l - v.y) * k; v.z += (z / l - v.z) * k; const n = Math.hypot(v.x, v.y, v.z) || 1; v.x /= n; v.y /= n; v.z /= n;
    d.v += ((s.dive ? SHAHED.diveSpeed : SHAHED.speed * (d.hurt ? SHAHED.panic : 1)) - d.v) * Math.min(1, 1.6 * dt); this.face(d);
    let left = d.v * dt, boom = g.now - d.t > SHAHED.lifeMs;
    while (left > 0 && !boom) {
      const h = Math.min(left, 0.8), t = g.phys.ray(s.x, s.y, s.z, v.x, v.y, v.z, h + SHAHED.nose); left -= h;
      if (t < h + SHAHED.nose) { s.x += v.x * t; s.y += v.y * t; s.z += v.z * t; boom = true; break; }
      s.x += v.x * h; s.y += v.y * h; s.z += v.z * h;
      for (const q of g.p.values()) if (!q.dead && Math.hypot(q.s.x - s.x, q.s.y + 0.6 - s.y, q.s.z - s.z) < SHAHED.touch) boom = true;
      if (s.y < -4) boom = true;
    }
    if (boom) return this.boom(d);
    d.hist.push({ t: g.now, x: s.x, y: s.y, z: s.z }); if (d.hist.length > 14) d.hist.shift();
  }
  // найближчий шахед на промені пострілу, з урахуванням затримки стрільця
  ray(o, x, y, z, when, max) { let best = null; for (const d of this.list.values()) { const t = rayBall(o.x, o.y, o.z, x, y, z, this.g.past(d, when), SHAHED.hitR); if (t != null && t < max) { max = t; best = d; } } return best && { d: best, t: max }; }
  hurt(d, dmg, by) {
    if (!this.list.has(d.id)) return;
    d.hp -= dmg; d.hurt = true; d.s.hp = Math.max(0, Math.ceil(d.hp / SHAHED.hp * 100)); const kill = d.hp <= 0; this.g.tell(by.id, 'hit', { d: Math.round(dmg), head: false, kill, x: d.s.x, y: d.s.y, z: d.s.z, shahed: true });
    if (kill) { by.parts += SHAHED.parts; this.g.tell(by.id, 'downed', { n: SHAHED.parts }); const { x, y, z } = d.s, lim = this.g.state.zone - 4, c = (v) => Math.max(-lim, Math.min(lim, v)); this.boom(d, by); for (const t of SHAHED.loot) this.g.drop(t, c(x), y, c(z)); } // уламки падають під місцем вибуху
  }
  boom(d, by = null) {
    const g = this.g, { x, y, z } = d.s; this.list.delete(d.id); g.state.shaheds.delete(d.id); g.emit('blast', { x, y, z });
    const o = { x: x - d.dir.x * 0.6, y: y - d.dir.y * 0.6 + 0.4, z: z - d.dir.z * 0.6 };
    g.rats.splash(o.x, o.y, o.z, SHAHED.radius, SHAHED.damage, by);
    for (const c of [...g.cats.list.values()]) { const r = Math.hypot(c.s.x - x, c.s.y + 0.6 - y, c.s.z - z); if (r < SHAHED.radius) g.cats.hurt(c, SHAHED.damage * (1 - r / SHAHED.radius * 0.8), by); }
    for (const q of [...g.p.values()]) {
      const r = Math.hypot(q.s.x - x, q.s.y + 0.6 - y, q.s.z - z); if (q.dead || r > SHAHED.radius) continue;
      const far = Math.max(0, (r - SHAHED.core) / (SHAHED.radius - SHAHED.core)), wall = r > 1.5 && !g.phys.clear(o, { x: q.s.x, y: q.s.y + 0.9, z: q.s.z });
      g.hurt(q, SHAHED.damage * (1 - far * 0.88) * (wall ? SHAHED.wallMul : 1), by, 'shahed', false, 1, { x, z });
    }
  }
}
