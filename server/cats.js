// Кішки: природний ворог. Чатують біля годівниці, крадуться зі спини, завмирають під поглядом, стрибають і дряпають.
// Весь розум — тут, клієнт лише малює режим s.mode. Ходять по сітці 1 м, яку рахуємо ліниво, клітинка за клітинкою.
import { LAST, CAT, CM, F, isLow } from '../shared/config.js';
import { rayCat } from '../shared/physics.js';
import { Cat } from './state.js';

const rnd = (a, b) => a + Math.random() * (b - a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = 24;

export class Nav {
  constructor(phys, half) { this.phys = phys; this.h = half; const n = (this.n = Math.ceil(half * 2)); this.c = new Int8Array(n * n); this.g = new Float32Array(n * n); this.from = new Int32Array(n * n); this.st = new Int32Array(n * n); this.run = 0; }
  id(x, z) { const i = Math.floor(x + this.h), j = Math.floor(z + this.h); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  at(k) { return { x: (k % this.n) + 0.5 - this.h, z: Math.floor(k / this.n) + 0.5 - this.h }; }
  free(k) { if (k < 0) return false; if (!this.c[k]) { const { x, z } = this.at(k), y = this.phys.floor(x, 60, z); this.c[k] = y < 0.7 && y > -1.5 && this.phys.fits(x, y + 0.03, z) ? 1 : -1; } return this.c[k] > 0; }
  ok(x, z) { return this.free(this.id(x, z)); }
  near(x, z, R = 7) { let b = null, bd = 1e9; for (let r = 0; r <= R && !b; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const k = this.id(x + i, z + j), d = i * i + j * j; if (d < bd && this.free(k)) { bd = d; b = this.at(k); } } return b; }
  line(a, b) { const x = b.x - a.x, z = b.z - a.z, n = Math.ceil(Math.hypot(x, z) / 0.12); for (let i = 1; i <= n; i++) if (!this.ok(a.x + x * i / n, a.z + z * i / n)) return false; return true; }
  path(a, b, budget = 5000) { // A* по сітці, потім зрізаємо зайві кути
    const p = this.near(a.x, a.z), q = this.near(b.x, b.z); if (!p || !q) return null; const n = this.n, s = this.id(p.x, p.z), e = this.id(q.x, q.z), ex = e % n, ez = Math.floor(e / n), H = (k) => { const x = Math.abs(k % n - ex), z = Math.abs(Math.floor(k / n) - ez); return Math.max(x, z) + 0.414 * Math.min(x, z); };
    const heap = [], up = (f, k) => { let i = heap.length; heap.push([f, k]); while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= f) break; heap[i] = heap[j]; i = j; } heap[i] = [f, k]; }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[j][0] >= l[0]) break; heap[i] = heap[j]; i = j; } heap[i] = l; } return t; };
    const R = (this.run += 2); this.st[s] = R; this.g[s] = 0; this.from[s] = -1; up(H(s), s); let found = false;
    while (heap.length && budget-- > 0) {
      const k = pop()[1]; if (k === e) { found = true; break; } if (this.st[k] === R + 1) continue; this.st[k] = R + 1; const x = k % n, z = Math.floor(k / n);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j || x + i < 0 || z + j < 0 || x + i >= n || z + j >= n) continue; const m = k + i + j * n; if (this.st[m] === R + 1 || !this.free(m) || (i && j && !(this.free(k + i) && this.free(k + j * n)))) continue; const g = this.g[k] + (i && j ? 1.414 : 1); if (this.st[m] === R && this.g[m] <= g) continue; this.st[m] = R; this.g[m] = g; this.from[m] = k; up(g + H(m), m); }
    }
    if (!found) return null; const L = []; for (let k = e; k >= 0; k = this.from[k]) L.push(this.at(k)); L.reverse(); const out = []; let i = 0; while (i < L.length - 1) { let j = Math.min(L.length - 1, i + 24); while (j > i + 1 && !this.line(L[i], L[j])) j--; out.push(L[j]); i = j; } return out.length ? out : [L[0]];
  }
}

export class Cats {
  constructor(game) { this.g = game; this.list = new Map(); this.due = []; }
  clear() { this.list.clear(); this.g.state.cats.clear(); this.nav = this.g.phys && new Nav(this.g.phys, this.g.world.half); this.due = [this.g.now + CAT.firstMs]; }
  want() { if (this.g.live && (this.g.state.zone < 45 || this.g.now - this.g.t0 < LAST.catsMs)) return 0; return this.g.p.size ? clamp(Math.round(Math.ceil(this.g.p.size / CAT.perBirds) * this.g.lv.wild), 1, Math.round(CAT.max * Math.min(1.2, this.g.lv.wild))) : 0; }

  step(dt) {
    const g = this.g, n = this.want(); while (this.list.size + this.due.length < n) this.due.push(g.now + rnd(3000, 9000));
    this.due = this.due.filter((t) => { if (g.now < t) return true; if (this.list.size < n) this.spawn(); return false; });
    for (const c of [...this.list.values()]) { this.think(c, dt); const s = c.s; c.hist.push({ t: g.now, x: s.x, y: s.y, z: s.z }); if (c.hist.length > 14) c.hist.shift(); }
  }
  inZone(q) { const z = this.g.state.zone - 4; return Math.abs(q.x) < z && Math.abs(q.z) < z; }
  spot(x, z, r0, r1, score, n = 12) { let b = null, bs = -1e9; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = rnd(r0, r1), p = this.nav.near(x + Math.sin(a) * r, z + Math.cos(a) * r, 2); if (!p || !this.inZone(p)) continue; const v = score(p); if (v > bs) { bs = v; b = p; } } return b; }
  spawn(x, z) { // з'являється подалі від голубів
    const g = this.g, z0 = g.state.zone - 6, L = g.state.feedPhase !== 'idle' ? [...g.state.feeds] : [], n = (f) => [...this.list.values()].filter((c) => Math.hypot(c.s.x - f.x, c.s.z - f.z) < 40).length, f = L.sort((a, b) => n(a) - n(b))[0]; // під час годування — ближче до зерна
    const p = x != null ? this.nav.near(x, z) : this.spot(f?.x ?? 0, f?.z ?? 0, f ? 28 : 0, f ? 50 : z0, (q) => Math.min(45, ...[...g.p.values()].filter((b) => !b.dead).map((b) => Math.hypot(b.s.x - q.x, b.s.z - q.z))) + Math.random() * 6, 24); if (!p) return null;
    const s = new Cat(), id = 'cat' + ++g.uid, c = { id, cat: true, s, hp: CAT.hp, hist: [], v: 0, do: 'rest', until: g.now + 500, target: null, skip: new Map(), look: 0, next: 0, dodge: 0, foes: new Map(), hurtT: -1e9, froze: 0, brave: 0 };
    s.x = p.x; s.z = p.z; s.y = g.phys.floor(p.x, 3, p.z); s.yaw = Math.random() * 6.28; s.mode = CM.SIT; s.skin = Math.floor(Math.random() * CAT.skins); s.hp = 100; this.list.set(id, c); g.state.cats.set(id, s); return c;
  }
  raging(c) { let n = 0; for (const [id, t] of c.foes) if (this.g.now - t > CAT.rage.ms) c.foes.delete(id); else n++; return n >= CAT.rage.foes; }
  cool(c) { return CAT.cooldownMs * (this.raging(c) ? CAT.rage.cooldown : 1); }
  set(c, what, ms = 0) { c.do = what; c.since = this.g.now; c.until = ms ? this.g.now + ms : Infinity; c.path = null; c.goal = null; c.froze = 0; }
  bird(c) { const q = this.g.p.get(c.target) ?? this.g.rats.list.get(c.target); return q && !q.dead && !q.human ? q : null; }

  // кого видно, кого легше зловити: хто клює, сидить або поранений — смачніший
  sense(c) {
    const g = this.g, s = c.s, eye = { x: s.x, y: s.y + 0.95, z: s.z }; let b = null, bs = 1e9;
    for (const q of g.p.values()) {
      if (q.dead || q.human || q.held || q.prot > g.now || (c.skip.get(q.id) ?? 0) > g.now) continue; const d = Math.hypot(q.s.x - s.x, q.s.z - s.z), dy = q.s.y - s.y;
      if (d > (q.air ? 12 : CAT.sight) || dy > (q.air ? 4 : CAT.climb) || dy < -4 || !this.inZone(q.s)) continue;
      const eats = q.flags & F.EAT, v = d - (eats ? 10 : 0) - (isLow(q.flags) ? 4 : 0) - (q.hp < 50 ? 4 : 0) - (q.id === c.target ? 5 : 0); if (v < bs && (eats && d < 24 || g.phys.clear(eye, { x: q.s.x, y: q.s.y + 0.7, z: q.s.z }))) { bs = v; b = q; } // як клюють — чує й за рогом
    }
    for (const r of g.rats.list.values()) { const d = Math.hypot(r.s.x - s.x, r.s.z - s.z), v = d + 3 - (r.id === c.target ? 5 : 0); if (d < CAT.rats && v < bs && Math.abs(r.s.y - s.y) < 1.5 && this.inZone(r.s) && (c.skip.get(r.id) ?? 0) < g.now && g.phys.clear(eye, { x: r.s.x, y: r.s.y + 0.5, z: r.s.z })) { bs = v; b = r; } } // щур — теж здобич
    return b;
  }
  sees(c, q) { return this.g.phys.clear({ x: c.s.x, y: c.s.y + 0.95, z: c.s.z }, { x: q.s.x, y: q.s.y + 0.7, z: q.s.z }); }

  think(c, dt) {
    const g = this.g, s = c.s, now = g.now; if (now - c.hurtT > CAT.regenMs && c.hp < CAT.hp) { c.hp = Math.min(CAT.hp, c.hp + CAT.regen * dt); s.hp = Math.ceil(c.hp / CAT.hp * 100); }
    if (c.air) return this.fly(c, dt); if (c.swipeT > now) { s.mode = CM.SWIPE; return; }
    if (!this.nav.ok(s.x, s.z)) { const p = this.nav.near(s.x, s.z, 9) ?? c.safe; if (p) this.leap(c, p.x, g.phys.floor(p.x, 3, p.z), p.z, 0.45); return; } c.safe = { x: s.x, z: s.z }; // зістрибуємо з машини чи бака
    if (now > c.look) { c.look = now + 220 + Math.random() * 80; if (c.do !== 'flee' && c.do !== 'ready') { const q = this.sense(c); if (q) { c.seen = now; if (c.do !== 'chase' && (c.target !== q.id || !['stalk'].includes(c.do))) { c.target = q.id; this.set(c, q.rat || Math.hypot(q.s.x - s.x, q.s.z - s.z) < 6 ? 'chase' : 'stalk'); } } } }
    this[c.do](c, dt);
  }
  quit(c, ms = 3500) { if (c.target) c.skip.set(c.target, this.g.now + ms); c.target = null; this.set(c, 'rest', rnd(900, 1800)); }

  // ---------- наміри ----------
  rest(c) { c.v = 0; c.s.mode = CM.SIT; if (this.g.now > c.until) this.wander(c); }
  wander(c) {
    const g = this.g, s = c.s, F0 = g.state.feedPhase !== 'idle' ? [...g.state.feeds] : []; let p = null, lurk = null;
    if (F0.length && Math.random() < 0.85) { const f = F0.sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]; lurk = { x: f.x, z: f.z }; p = this.spot(f.x, f.z, 11, 17, (q) => (g.phys.clear({ x: f.x, y: 1, z: f.z }, { x: q.x, y: 1, z: q.z }) ? 0 : 9) - Math.hypot(q.x - s.x, q.z - s.z) * 0.2, 14); }
    else { const L = [...g.p.values()].filter((q) => !q.dead && !q.air && q.s.y < 3 && Math.hypot(q.s.x - s.x, q.s.z - s.z) < 75), q = Math.random() < 0.8 && L[Math.floor(Math.random() * L.length)]; if (q) p = this.spot(q.s.x, q.s.z, 12, 20, () => Math.random()); else { const C = g.world.containers.filter((k) => k.y < 1 && this.inZone(k)), k = C[Math.floor(Math.random() * C.length)]; p = k ? this.spot(k.x, k.z, 4, 9, () => Math.random()) : this.spot(s.x, s.z, 10, 30, () => Math.random()); } }
    if (!p) return this.set(c, 'rest', 1000); this.set(c, 'roam', 30000); c.goal = p; c.lurk = lurk; c.phase = g.state.feedPhase === 'idle';
  }
  roam(c, dt) {
    const g = this.g; if (c.phase && g.state.feedPhase !== 'idle') return this.wander(c); const far = Math.hypot(c.goal.x - c.s.x, c.goal.z - c.s.z); // почули, що сиплють зерно
    const r = this.go(c, c.goal, c.lurk && far > 5 ? CAT.run * 0.8 : far > 25 ? CAT.trot * 1.8 : CAT.trot, dt); if (r === 'way' && g.now < c.until) { c.s.mode = c.v > 6 ? CM.RUN : CM.WALK; return; }
    if (r === 'there' && c.lurk) { const l = c.lurk; this.set(c, 'ambush', rnd(9000, 16000)); c.lurk = l; } else this.set(c, 'rest', rnd(1500, 4500));
  }
  ambush(c, dt) { c.v = 0; c.s.mode = CM.STALK; this.turn(c, c.lurk.x, c.lurk.z, dt, 3); if (this.g.now > c.until || this.g.state.feedPhase === 'idle') this.wander(c); }

  stalk(c, dt) { // «море хвилюється»: під поглядом завмирає, відвернувся — повзе
    const g = this.g, s = c.s, q = this.bird(c), now = g.now; if (!q || now - c.seen > 3500 || this.high(c, q)) return this.quit(c, 1500);
    const x = s.x - q.s.x, z = s.z - q.s.z, d = Math.hypot(x, z), seen = this.sees(c, q), off = Math.abs(wrap(Math.atan2(-x, -z) - q.s.yaw)), watched = seen && off < 0.6 && d < 24 && !(q.flags & F.EAT); s.mode = CM.STALK;
    if (d < CAT.pounce && seen && now > c.next) return this.set(c, 'ready', 520);
    if (now - c.since > 13000 || (seen && d < 15 && (off > 1.9 || q.flags & F.EAT) && now - c.since > 900 && Math.random() < dt * 1.6)) return this.charge(c);
    if (watched && now > c.brave) { c.v = 0; this.turn(c, q.s.x, q.s.z, dt, 4); if ((c.froze += dt) > 2.4) { c.froze = 0; if (d < 13) return this.charge(c); c.brave = now + 1800; } return; }
    if (this.go(c, q.s, d > 17 ? CAT.trot * 1.2 : CAT.creep, dt) === 'none') this.quit(c);
  }
  charge(c) { this.set(c, 'chase', CAT.chaseMs); this.g.emit('growl', { id: c.id }); }
  ready(c, dt) { const q = this.bird(c); c.v = 0; c.s.mode = CM.READY; if (!q) return this.quit(c); this.turn(c, q.s.x, q.s.z, dt, 9); if (this.g.now < c.until) return; const d = Math.hypot(q.s.x - c.s.x, q.s.z - c.s.z); this.charge(c); if (d < CAT.pounce + 2 && !this.high(c, q) && this.sees(c, q)) this.pounce(c, q); }
  chase(c, dt) {
    const g = this.g, s = c.s, q = this.bird(c), now = g.now; if (!q || now > c.until || now - c.seen > 2500 || this.high(c, q)) return this.quit(c);
    const d = Math.hypot(q.s.x - s.x, q.s.z - s.z), dy = q.s.y - s.y, err = Math.abs(wrap(Math.atan2(s.x - q.s.x, s.z - q.s.z) - s.yaw)); s.mode = CM.RUN;
    if (now > c.next && d < CAT.reach && Math.abs(dy) < 1.7) { if (err > 0.5) this.turn(c, q.s.x, q.s.z, dt, 14); if (err < 1 && this.sees(c, q)) return this.swipe(c, q); }
    else if (now > c.next && d > 3 && d < CAT.pounce && err < 0.6 && this.sees(c, q)) return this.pounce(c, q);
    if (d < 1.6) { c.v = 0; s.mode = CM.STALK; return this.turn(c, q.s.x, q.s.z, dt, 9); }
    if (this.go(c, q.s, CAT.run * (this.raging(c) ? CAT.rage.speed : 1), dt, now - c.hurtT < 2500 && d > 6 ? Math.sin(now * 0.009) * 0.6 : 0) === 'none') this.quit(c);
  }
  high(c, q) { return q.s.y - c.s.y > (q.air ? 5 : CAT.climb) || !!q.rat && !this.nav.ok(q.s.x, q.s.z); } // злетів або щур шмигнув у щілину — не дістати
  flee(c, dt) { c.s.mode = CM.RUN; const r = this.go(c, c.goal, CAT.run * 1.08, dt, Math.sin(this.g.now * 0.008) * 0.45); if (r !== 'way' || this.g.now > c.until) this.set(c, 'rest', rnd(900, 2200)); }

  // ---------- рух ----------
  turn(c, x, z, dt, w) { const e = wrap(Math.atan2(c.s.x - x, c.s.z - z) - c.s.yaw); c.s.yaw = wrap(c.s.yaw + clamp(e, -w * dt, w * dt)); return e; }
  go(c, to, sp, dt, weave = 0) { // 'way' — іде, 'there' — на місці, 'none' — шляху немає
    const s = c.s, now = this.g.now, N = this.nav; if (Math.hypot(to.x - s.x, to.z - s.z) < 1) { c.v = 0; return 'there'; }
    if (!(now - c.goL < 300)) { c.goT = now; c.gx = s.x; c.gz = s.z; } c.goL = now; // іде понад секунду, а стоїть на місці — обходить іншим боком
    if (now - c.goT > 1200) { const still = Math.hypot(s.x - c.gx, s.z - c.gz) < 0.4; c.goT = now; c.gx = s.x; c.gz = s.z; if (still) { let p = null; for (let i = 0; i < 24 && !p; i++) { const h = Math.random() * 6.283, r = 1.5 + Math.random() * 3.5, q = { x: s.x + Math.sin(h) * r, z: s.z + Math.cos(h) * r }; if (N.ok(q.x, q.z) && N.line(s, q)) p = q; } if (p) { this.unstuck = (this.unstuck ?? 0) + 1; c.path = [p]; c.pathT = now + 1100; c.px = to.x; c.pz = to.z; } else c.path = null; } }
    if (!c.path || now > c.pathT || Math.hypot(to.x - c.px, to.z - c.pz) > 3) { const e = N.ok(to.x, to.z) ? to : N.near(to.x, to.z, 5); if (!e) return 'none'; c.path = N.line(s, e) ? [{ x: e.x, z: e.z }] : N.path(s, e); c.pathT = now + 700 + Math.random() * 300; c.px = to.x; c.pz = to.z; if (!c.path) return 'none'; }
    while (c.path.length && Math.hypot(c.path[0].x - s.x, c.path[0].z - s.z) < 0.7) c.path.shift(); const p = c.path[0]; if (!p) { c.path = null; c.v = 0; return 'there'; }
    const e = this.turn(c, p.x, p.z, dt, sp > 6 ? 10 : 6), want = sp * Math.max(0.12, Math.cos(clamp(e, -1.5, 1.5))); c.v += clamp(want - c.v, -40 * dt, 26 * dt); const l = Math.min(c.v * dt, Math.hypot(p.x - s.x, p.z - s.z)), a = s.yaw + weave;
    for (const h of [a, s.yaw, Math.atan2(s.x - p.x, s.z - p.z)]) { const x = s.x - Math.sin(h) * l, z = s.z - Math.cos(h) * l; if (!N.ok(x, z)) continue; s.x = x; s.z = z; const y = this.g.phys.floor(x, s.y + 1.1, z); s.y += clamp(y - s.y, -9 * dt, 9 * dt); return 'way'; }
    const m = N.at(N.id(s.x, s.z)), mx = m.x - s.x, mz = m.z - s.z, q = Math.hypot(mx, mz), k = Math.min(1, Math.max(l, 1.5 * dt) / (q || 1)); s.x += mx * k; s.z += mz * k; if (q < 0.05) c.path = null; return 'way'; // зачепила ріг: відступає на середину клітинки, звідки шлях точно вільний
  }
  leap(c, x, y, z, T, q = null) { const s = c.s; c.air = { vx: (x - s.x) / T, vy: (y - s.y) / T + G * T / 2, vz: (z - s.z) / T, q, t: 0 }; if (Math.hypot(x - s.x, z - s.z) > 0.3) s.yaw = Math.atan2(s.x - x, s.z - z); s.mode = CM.JUMP; }
  pounce(c, q) { const s = c.s, d = Math.hypot(q.s.x - s.x, q.s.y - s.y, q.s.z - s.z), T = 0.28 + d / 24, k = T * 0.7; c.next = this.g.now + this.cool(c) + 350; this.leap(c, q.s.x + clamp(q.vx, -9, 9) * k, q.s.y + (q.air ? 0.2 : 0.1), q.s.z + clamp(q.vz, -9, 9) * k, T, q); }
  swipe(c, q) { const g = this.g; c.next = g.now + this.cool(c); c.swipeT = g.now + 330; c.v = 0; c.s.mode = CM.SWIPE; this.claw(c, q, CAT.swipe); }
  other(c, q) { // у люті перекидається з одного кривдника на іншого
    if (!this.raging(c)) return; let b = null, bd = 16; for (const id of c.foes.keys()) { const p = this.g.p.get(id); if (!p || p === q || p.dead || p.human || p.prot > this.g.now || this.high(c, p)) continue; const d = Math.hypot(p.s.x - c.s.x, p.s.z - c.s.z); if (d < bd && this.sees(c, p)) { bd = d; b = p; } }
    if (b) { c.target = b.id; c.seen = this.g.now; this.set(c, 'chase', CAT.chaseMs); }
  }
  claw(c, q, dmg) { if (q.rat) { this.g.rats.hurt(q, 99, null, c); c.target = null; if (!c.air) this.set(c, 'rest', rnd(900, 1800)); return; } this.g.emit('claw', { id: c.id, x: q.s.x, y: q.s.y, z: q.s.z }); this.g.hurt(q, dmg * Math.min(1, q.c.hp / 100), null, 'cat', false, 1, { x: c.s.x, z: c.s.z }); this.other(c, q); }
  fly(c, dt) {
    const s = c.s, a = c.air, P = this.g.phys, lim = this.g.world.half - 1; s.mode = CM.JUMP; a.t += dt;
    for (let i = 0; i < 2; i++) {
      const h = dt / 2, l = Math.hypot(a.vx, a.vz); a.vy -= G * h; if (l > 0.1 && P.ray(s.x, s.y + 0.6, s.z, a.vx / l, 0, a.vz / l, l * h + 0.7) < l * h + 0.7) a.vx = a.vz = 0;
      const top = s.y; s.x = clamp(s.x + a.vx * h, -lim, lim); s.z = clamp(s.z + a.vz * h, -lim, lim); s.y += a.vy * h; const f = P.floor(s.x, top + 0.5, s.z);
      if (a.q && !a.q.dead && Math.hypot(a.q.s.x - s.x, a.q.s.y - s.y, a.q.s.z - s.z) < CAT.grab && (a.q.rat || this.g.p.has(a.q.id))) { this.claw(c, a.q, CAT.damage); a.q = null; a.vx *= 0.3; a.vz *= 0.3; }
      if ((a.vy <= 0 && s.y <= f) || a.t > 3) { s.y = f < -3 ? 0 : f; c.air = null; c.v = Math.min(l, 6); c.path = null; return; }
    }
  }

  // ---------- полювання на кішку ----------
  ray(o, x, y, z, when, max) { let b = null; for (const c of this.list.values()) { const p = this.g.past(c, when), h = rayCat(o.x, o.y, o.z, x, y, z, { x: p.x, y: p.y, z: p.z, yaw: c.s.yaw, mode: c.s.mode }); if (h && h.t < max) { max = h.t; b = { c, t: h.t, head: h.head }; } } return b; }
  hurt(c, dmg, by, head = false) {
    if (!this.list.has(c.id)) return; const g = this.g, s = c.s; if (by) c.foes.set(by.id, g.now); if (this.raging(c)) dmg /= 1 + CAT.rage.hide * (c.foes.size - 1); c.hp -= dmg; c.hurtT = g.now; s.hp = Math.max(0, Math.ceil(c.hp / CAT.hp * 100)); const kill = c.hp <= 0; if (by) g.tell(by.id, 'hit', { d: Math.round(dmg), head, kill, x: s.x, y: s.y, z: s.z, cat: true });
    if (kill) { this.list.delete(c.id); g.state.cats.delete(c.id); this.due.push(g.now + rnd(...CAT.respawnMs)); for (const t of CAT.loot) g.drop(t, s.x, s.y, s.z); if (by) by.parts += CAT.parts; g.emit('catdead', { id: c.id, by: by?.id ?? '' }); return; }
    if (c.air || !by) return; const rage = this.raging(c), d = Math.hypot(by.s.x - s.x, by.s.z - s.z), now = g.now;
    if (now > c.dodge) { // відстрибує вбік, а далі або кидається на кривдника, або ховається за ріг
      c.dodge = now + CAT.dodgeMs * (rage ? CAT.rage.dodge : 1); const bold = d < CAT.bold && c.hp > CAT.hp * CAT.brave && !this.high(c, by), w = bold && d > 5 ? 0.95 : 1.57, a = Math.atan2(by.s.x - s.x, by.s.z - s.z) + (Math.random() < 0.5 ? w : -w), x = s.x + Math.sin(a) * 3.8, z = s.z + Math.cos(a) * 3.8; // сміливо — стрибає навскоси вперед
      if (bold) { if (!c.target || c.do !== 'chase' || d < 8) c.target = by.id; c.seen = now; if (c.do !== 'chase') this.charge(c); } else if (c.do !== 'flee') this.hide(c, by);
      if (this.nav.ok(x, z)) { const y = s.yaw; this.leap(c, x, g.phys.floor(x, s.y + 1, z), z, 0.3); s.yaw = y; }
    }
  }
  hide(c, by) { const s = c.s, e = { x: by.s.x, y: by.s.y + 1, z: by.s.z }, p = this.spot(s.x, s.z, 12, 28, (q) => (this.g.phys.clear(e, { x: q.x, y: 0.8, z: q.z }) ? 0 : 30) + Math.hypot(q.x - e.x, q.z - e.z) * 0.4 - Math.hypot(q.x - s.x, q.z - s.z) * 0.3, 14); c.target = null; c.skip.set(by.id, this.g.now + 5000); if (!p) return this.set(c, 'rest', 500); this.set(c, 'flee', 4500); c.goal = p; }
}
