// Щури: дрібна надокучлива погань. Живуть зграйками на землі й на дахах, підбігають зигзагом, кусають і тікають.
// Гинуть від одного влучання, бояться кішок. Ходять без сітки: промінь уперед і промінь униз, тож не лізуть у стіни й не падають з дахів.
import { RAT, RM, LAST } from '../shared/config.js';
import { rayRat } from '../shared/physics.js';
import { Rat } from './state.js';

const rnd = (a, b) => a + Math.random() * (b - a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TRY = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4];

export class Rats {
  constructor(game) { this.g = game; this.list = new Map(); this.due = []; }
  clear() { this.list.clear(); this.g.state.rats.clear(); this.due = [this.g.now + RAT.firstMs]; }
  want() { const g = this.g; if (g.live && (g.state.zone < 45 || g.now - g.t0 < LAST.catsMs)) return 0; return g.p.size ? Math.round(clamp(g.p.size + 3, RAT.min, RAT.max) * g.lv.wild) : 0; }
  inZone(q) { const z = this.g.state.zone - 3; return Math.abs(q.x) < z && Math.abs(q.z) < z; }
  // просто неба, а не всередині будинку чи під машиною
  open(x, y, z) { const f = this.g.phys.floor(x, y + 1, z); return Math.abs(f - y) < 0.7 && Math.abs(this.g.phys.floor(x, 70, z) - f) < 0.1 ? f : null; }

  step(dt) {
    const g = this.g, n = this.want(); while (this.list.size + this.due.length < n) this.due.push(g.now + rnd(1000, 6000));
    this.due = this.due.filter((t) => { if (g.now < t) return true; if (this.list.size < n) this.nest(n); return false; });
    for (const r of [...this.list.values()]) {
      const s = r.s, ox = s.x, oy = s.y, oz = s.z; if (!this.inZone(s) || this.list.size > n) { this.drop(r); continue; }
      if (g.now > r.lone) { r.lone = g.now + 5000; let d = 1e9; for (const q of g.p.values()) if (!q.dead) d = Math.min(d, Math.hypot(q.s.x - s.x, q.s.z - s.z)); if (d > RAT.far) { this.drop(r); continue; } } // далеко від усіх — з'явиться ближче до голубів
      this.think(r, dt); r.vx = (s.x - ox) / dt; r.vy = (s.y - oy) / dt; r.vz = (s.z - oz) / dt; r.hist.push({ t: g.now, x: s.x, y: s.y, z: s.z }); if (r.hist.length > 14) r.hist.shift();
    }
  }
  drop(r) { r.dead = true; this.list.delete(r.id); this.g.state.rats.delete(r.id); }
  // поруч із голубом, що стоїть, на його рівні й за спиною: спершу з тим, біля кого щурів найменше
  stalk() {
    const g = this.g, near = (p) => { let k = 0; for (const r of this.list.values()) if (Math.abs(r.s.y - p.s.y) < 1.5 && Math.hypot(r.s.x - p.s.x, r.s.z - p.s.z) < 25) k++; return k; };
    const L = [...g.p.values()].filter((p) => !p.dead && !p.human && !p.air && this.inZone(p.s)).map((p) => ({ p, k: near(p) + (p.bot ? 1 : 0) + Math.random() })).filter((q) => q.k < 4).sort((a, b) => a.k - b.k).slice(0, 3);
    for (const { p } of L) { let b = null, bs = -1e9; for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.283, d = rnd(7, 18), x = p.s.x + Math.sin(a) * d, z = p.s.z + Math.cos(a) * d, y = this.inZone({ x, z }) ? this.open(x, p.s.y, z) : null; if (y == null) continue;
      const seen = Math.abs(wrap(Math.atan2(-Math.sin(a), -Math.cos(a)) - p.s.yaw)) < 1 && g.phys.clear({ x: p.s.x, y: p.s.y + 1, z: p.s.z }, { x, y: y + 0.4, z }), v = (seen ? 0 : 20) - Math.abs(d - 12) + Math.random() * 3; if (v > bs) { bs = v; b = { x, y, z }; } } if (b) return b; }
    return null;
  }
  nest(n) { // зграйка з одного-трьох; половина — на дахах
    const g = this.g, by = Math.random() < 0.7 && this.stalk(); if (by) { for (let k = 1 + Math.floor(Math.random() * 2); k > 0 && this.list.size < n; k--) this.spawn(by.x, by.y, by.z); return; }
    const B = [...g.p.values()].filter((p) => !p.dead), high = [...this.list.values()].filter((r) => r.home.y > 2).length * 2 < this.list.size + 1, L = [...g.world.spawns, ...g.world.containers].filter((q) => q.y > 2 === high && this.inZone(q)), F0 = g.state.feedPhase !== 'idle' ? [...g.state.feeds] : []; let best = null, bs = -1e9;
    for (let i = 0; i < 40 && L.length; i++) { const q = L[Math.floor(Math.random() * L.length)], D = (b) => Math.hypot(b.x - q.x, b.z - q.z), d = Math.min(200, ...B.map((b) => D(b.s))), prey = B.some((b) => !b.air && Math.abs(b.s.y - q.y) < 1.6 && D(b.s) < 18), v = (d < 7 ? -100 : -Math.abs(d - 13)) + (prey ? 14 : 0) + (F0.some((f) => D(f) < 26) && q.y < 2 ? 12 : 0) + Math.random() * 12; if (v > bs) { bs = v; best = q; } }
    if (best) for (let k = 1 + Math.floor(Math.random() * 3); k > 0 && this.list.size < n; k--) this.spawn(best.x, best.y, best.z);
  }
  spawn(x, y, z) {
    const g = this.g; for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.283, d = rnd(0.3, 3.5), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, f = this.open(px, y, pz); if (f == null) continue;
      const s = new Rat(), id = 'rat' + ++g.uid, r = { id, rat: true, s, hp: RAT.hp, flags: 0, air: false, prot: 0, dead: false, vx: 0, vy: 0, vz: 0, hist: [], home: { x: px, y: f, z: pz }, do: 'rest', until: g.now + rnd(300, 2500), next: 0, look: 0, side: 1, target: null, lone: g.now + 5000 };
      s.x = px; s.y = f; s.z = pz; s.yaw = Math.random() * 6.28; s.mode = RM.SIT; s.skin = Math.floor(Math.random() * RAT.skins); this.list.set(id, r); g.state.rats.set(id, s); return r;
    } return null;
  }
  set(r, what, ms) { r.do = what; r.until = this.g.now + ms; }

  think(r, dt) {
    const g = this.g, s = r.s, now = g.now;
    if (now > r.look) {
      r.look = now + 200 + Math.random() * 120; let cat = null, cd = RAT.fear; for (const c of g.cats.list.values()) { const d = Math.hypot(c.s.x - s.x, c.s.z - s.z); if (d < cd && Math.abs(c.s.y - s.y) < 2.5) { cd = d; cat = c; } }
      if (cat) { r.target = null; r.dir = Math.atan2(cat.s.x - s.x, cat.s.z - s.z) + rnd(-0.5, 0.5); this.set(r, 'flee', 900); } else if (r.do === 'rest' || r.do === 'roam') { const q = this.sense(r); if (q) { r.target = q.id; this.set(r, 'chase', RAT.chaseMs); g.emit('squeak', { id: r.id }); } }
    }
    const f = g.phys.floor(s.x, s.y + 0.9, s.z); if (f < s.y - 0.05) s.y = Math.max(f, s.y - 9 * dt); // під лапами порожньо — сповзає вниз
    this[r.do](r, dt);
  }
  sense(r) {
    const g = this.g, s = r.s; if (g.peace || g.now < r.next) return null; let b = null, bd = RAT.sight;
    for (const q of g.p.values()) {
      if (q.human) continue;
      if (q.dead || q.prot > g.now || q.air || g.now < (q.ratT ?? 0) || !this.inZone(q.s) || Math.abs(q.s.y - s.y) > 1.3) continue; const d = Math.hypot(q.s.x - s.x, q.s.z - s.z); if (d >= bd) continue;
      let n = 0; for (const o of this.list.values()) if (o !== r && o.target === q.id) n++; if (n < RAT.gang && g.phys.clear({ x: s.x, y: s.y + 0.5, z: s.z }, { x: q.s.x, y: q.s.y + 0.6, z: q.s.z })) { bd = d; b = q; }
    } return b;
  }

  rest(r) { r.s.mode = RM.SIT; if (this.g.now < r.until) return; const F = this.g.state.feedPhase === 'feed' && r.s.y < 1 && [...this.g.state.feeds].find((f) => Math.hypot(f.x - r.s.x, f.z - r.s.z) < 45); if (F) r.home = { x: F.x, y: F.y, z: F.z }; // сходяться на зерно
    const a = Math.random() * 6.283, d = rnd(2, RAT.roam); r.goal = { x: r.home.x + Math.sin(a) * d, z: r.home.z + Math.cos(a) * d }; this.set(r, 'roam', 4000); }
  roam(r, dt) { const s = r.s, x = r.goal.x - s.x, z = r.goal.z - s.z; if (Math.hypot(x, z) < 0.6 || this.g.now > r.until) return this.set(r, 'rest', rnd(700, 3200)); if (this.go(r, Math.atan2(-x, -z), RAT.walk, dt)) r.jam = 0; else if ((r.jam = (r.jam ?? 0) + 1) > 4) this.drop(r); else this.set(r, 'rest', rnd(400, 1200)); } // заліз у глухий кут — прибираємо
  flee(r, dt) { if (!this.go(r, r.dir, RAT.run * 1.1, dt) || this.g.now > r.until) this.set(r, 'rest', rnd(400, 1200)); }
  chase(r, dt) {
    const g = this.g, s = r.s, q = g.p.get(r.target); if (!q || q.dead || q.human || q.prot > g.now || g.now > r.until || q.s.y - s.y > 1.4 || q.s.y - s.y < -1.4) return this.quit(r);
    const x = q.s.x - s.x, z = q.s.z - s.z, d = Math.hypot(x, z); if (d > RAT.sight + 6) return this.quit(r);
    if (d < RAT.reach) { s.yaw = Math.atan2(-x, -z); s.mode = RM.BITE; this.set(r, 'bite', 320); q.ratT = g.now + RAT.calmMs; g.emit('bite', { id: r.id, x: q.s.x, y: q.s.y, z: q.s.z }); g.hurt(q, RAT.damage, null, 'rat', false, 1, { x: s.x, z: s.z }); return; }
    if (!this.go(r, Math.atan2(-x, -z) + (d > 2.5 ? Math.sin(g.now * 0.008 + r.home.x) * 0.6 : 0), RAT.run, dt)) this.quit(r);
  }
  bite(r) { r.s.mode = RM.BITE; if (this.g.now < r.until) return; r.dir = r.s.yaw + Math.PI + rnd(-0.9, 0.9); r.target = null; r.next = this.g.now + rnd(...RAT.cooldownMs); this.set(r, 'flee', rnd(700, 1200)); } // вкусив — і навтьоки
  quit(r) { r.target = null; r.next = this.g.now + 2500; this.set(r, 'rest', rnd(400, 1200)); }

  go(r, dir, sp, dt) { // перешкоду обходить тим самим боком, край даху — теж перешкода
    const s = r.s, P = this.g.phys, l = sp * dt; for (const t of TRY) {
      const a = dir + t * r.side, x = -Math.sin(a), z = -Math.cos(a), nx = s.x + x * (l + 0.3), nz = s.z + z * (l + 0.3); if (P.ray(s.x, s.y + 0.32, s.z, x, 0, z, l + 0.42) < l + 0.42) continue;
      const f = P.floor(nx, s.y + 0.9, nz); if (Math.abs(f - s.y) > 0.55 || !this.inZone({ x: nx, z: nz })) continue;
      const y = P.floor(s.x + x * l, s.y + 0.9, s.z + z * l); if (Math.abs(y - s.y) > 0.6) continue;
      if (t < 0) r.side = -r.side; s.x += x * l; s.z += z * l; s.y += clamp(y - s.y, -6 * dt, 6 * dt); s.yaw = wrap(s.yaw + clamp(wrap(a - s.yaw), -14 * dt, 14 * dt)); s.mode = sp > 5 ? RM.RUN : RM.WALK; return true;
    } s.mode = RM.SIT; return false;
  }

  ray(o, x, y, z, when, max) { let b = null; for (const r of this.list.values()) { const p = this.g.past(r, when), t = rayRat(o.x, o.y, o.z, x, y, z, { x: p.x, y: p.y, z: p.z, yaw: r.s.yaw }); if (t >= 0 && t < max) { max = t; b = { r, t }; } } return b; }
  hurt(r, dmg, by, cat = null) {
    if (!this.list.has(r.id)) return; const g = this.g, s = r.s; r.hp -= dmg; const kill = r.hp <= 0; if (by) g.tell(by.id, 'hit', { d: Math.round(dmg), kill, x: s.x, y: s.y, z: s.z, rat: true });
    if (!kill) { r.target = null; r.dir = by ? Math.atan2(by.s.x - s.x, by.s.z - s.z) : Math.random() * 6.28; this.set(r, 'flee', 1500); return; }
    this.drop(r); this.due.push(g.now + rnd(...RAT.respawnMs)); if (by && Math.random() < RAT.lootChance) g.drop(RAT.loot[Math.floor(Math.random() * RAT.loot.length)], s.x, s.y, s.z); g.emit('ratdead', { id: r.id, by: by?.id ?? '', cat: cat?.id ?? '' });
  }
  splash(x, y, z, R, D, by) { for (const r of [...this.list.values()]) { const d = Math.hypot(r.s.x - x, r.s.y + 0.2 - y, r.s.z - z); if (d < R && this.g.phys.clear({ x, y: y + 0.3, z }, { x: r.s.x, y: r.s.y + 0.4, z: r.s.z })) this.hurt(r, D * (1 - d / R * 0.7), by); } }
}
