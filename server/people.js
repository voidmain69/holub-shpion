// Люди проти голубів: зброя й уміння шести героїв, хто за кого грає, боти-люди. Числа — у shared/humans.js.
import { F, SHAHED } from '../shared/config.js';
import { DASH, HUMANS, PEOPLE, startDash, peopleFor, stepHuman, toughness } from '../shared/humans.js';
import { rayBird, rayCat, rayRat } from '../shared/physics.js';
import { Zone } from './state.js';
import { Nav } from './cats.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), dirOf = (s) => { const c = Math.cos(s.pitch); return { x: -Math.sin(s.yaw) * c, y: Math.sin(s.pitch), z: -Math.cos(s.yaw) * c }; };
const GRAIN = 1, GAS = 2;

export class People {
  constructor(g) { this.g = g; this.shots = []; this.zones = []; }
  clear() { const g = this.g; this.shots = []; this.zones = []; g.state.zones.clear(); this.nav = null; if (g.folk) { this.nav = new Nav(g.phys, g.world.half); const path = this.nav.path; this.nav.path = (a, b) => { g.phys.use(HUMANS[2].body); try { return path.call(this.nav, a, b, 9000); } finally { g.phys.use({ r: 0.42, h: 1.28 }); } }; } }

  // ---------- хто за кого ----------
  get want() { return Math.max(1, peopleFor(this.g.p.size)); }
  pick(bot, side) {
    const g = this.g, n = g.p.size + 1, want = Math.max(1, peopleFor(n)), all = g.count(1), real = g.count(1, true), bots = [...g.p.values()].some((p) => p.bot); if (bot) return all < want ? 1 : 2;
    if (side === 1) return real < want ? 1 : 2; if (side === 2) return !all && !bots && n > 1 ? 1 : 2; return all < want ? 1 : 2;
  }
  // поза режимом «Люди проти голубів»: мисливці самі по собі, понад місця в кімнаті; живий гравець займає місце мисливця-бота
  quota() { let birds = 0; for (const p of this.g.p.values()) if (!p.folk) birds++; return birds ? Math.max(1, peopleFor(birds)) : 0; }
  room() { let real = 0, birds = 1; for (const p of this.g.p.values()) if (!p.folk) birds++; else if (!p.bot) real++; return real < Math.max(1, peopleFor(birds)); }
  hunters() {
    const g = this.g, L = [...g.p.values()].filter((p) => p.folk), bots = L.filter((p) => p.bot), want = Math.max(0, this.quota() - (L.length - bots.length));
    for (const p of bots.slice(want)) g.leave(p.id); for (let i = bots.length; i < want; i++) g.join('man' + ++g.uid, { folk: true }, true);
  }
  outfit(p) { // голуб стає людиною або навпаки
    const g = this.g, on = g.mode === 'people' ? p.s.team === 1 : p.folk; if (!on) { p.human = null; p.s.human = 0; p.c = p.birdC; p.s.name = p.nick; return; }
    let i = p.wish; if (p.bot) { const used = new Set([...g.p.values()].filter((q) => q !== p && q.human).map((q) => q.s.human - 1)), L = HUMANS.map((_, k) => k).filter((k) => !used.has(k)); i = L[Math.floor(Math.random() * L.length)] ?? 0; }
    p.human = HUMANS[i]; p.s.human = i + 1; p.c = p.human; if (p.bot) p.s.name = p.human.name;
  }
  even() { const g = this.g; for (let i = 0; i < 6; i++) { const d = g.count(1) - (g.p.size < 2 ? g.count(1) : this.want); if (!d) return; const b = [...g.p.values()].find((p) => p.bot && p.s.team === (d > 0 ? 1 : 2)); if (!b) return; g.setTeam(b, d > 0 ? 2 : 1); } }
  canSwitch(p) { const g = this.g; if (p.s.team === 2) return g.count(1, true) < this.want; return g.p.size < 2 || [...g.p.values()].some((q) => q.bot) || g.count(1) > this.want; }

  // ---------- стан ----------
  reset(p) { this.free(p); this.drop(p); if (p.human) p.c = { ...p.human, hp: this.hpFor(p.human) }; Object.assign(p, { stunT: 0, act: null, skillT: 0, guard: false, grab: null, markT: 0, tankHp: p.human?.tank?.hp ?? 0, calmT: this.g.now, sprayT: 0, zoomed: false }); }
  sides() { let b = 0, h = 0; for (const p of this.g.p.values()) p.human ? h++ : b++; return [b, h]; }
  hpFor(K) { return Math.round(K.hp * toughness(...this.sides()) / 10) * 10; }
  busy(p) { return !!p.human || !!p.held || this.g.now < (p.stunT ?? 0); }
  drop(p) { // випустити голуба із сачка
    const q = p.grab?.q; p.grab = null; if (!q || q.held?.by !== p) return; q.held = null; if (q.dead) return; const g = this.g, s = q.s; if (!g.phys.fits(s.x, s.y, s.z)) { s.x = p.s.x; s.y = p.s.y + 0.5; s.z = p.s.z; } g.place(q, s.x, s.y, s.z); q.vx = q.vy = q.vz = 0; q.ground = q.flying = false; q.safeY = s.y; q.prot = Math.max(q.prot, g.now + 700); g.tell(q.id, 'fix', { epoch: q.epoch, x: s.x, y: s.y, z: s.z }); p.next = Math.max(p.next, g.now + 1200);
  }
  free(q) { if (q.held) this.drop(q.held.by); q.held = null; }
  wriggle(q) { if (q.held && this.g.now > (q.wrigT ?? 0)) { q.wrigT = this.g.now + 90; q.held.by.grab.until -= 130; } }
  foes(p) { return [...this.g.p.values()].filter((q) => q !== p && !q.dead && !q.human && !this.g.ally(p, q) && q.prot <= this.g.now); }
  shove(q, x, y, z, t = '') { if (q.dead || q.held || q.human) return; if (q.bot) Object.assign(q, { vx: x, vy: y, vz: z, ground: false, flying: false, airT: 0 }); else this.g.tell(q.id, 'push', { x, y, z, t }); }
  stun(q, ms) { const g = this.g; if (q.dead) return; q.stunT = Math.max(q.stunT ?? 0, g.now + ms); q.use = null; q.reload = q.heal = 0; if (q.bot) Object.assign(q, { flying: false, vy: Math.min(q.vy, 0) }); }
  beasts(x, y, z, r, dmg, p) { const g = this.g; for (const c of [...g.cats.list.values()]) if (Math.hypot(c.s.x - x, c.s.y + 0.7 - y, c.s.z - z) < r + 0.5) g.cats.hurt(c, dmg, p); for (const c of [...g.rats.list.values()]) if (Math.hypot(c.s.x - x, c.s.y + 0.3 - y, c.s.z - z) < r + 0.3) g.rats.hurt(c, dmg, p); }

  dash(p) { const g = this.g; if (p.dead || g.state.phase !== 'play' || p.str < DASH.tire || g.now < (p.dashT ?? 0) || p.flags & F.LADDER) return false; p.dashT = g.now + DASH.cool - 100; p.str -= DASH.tire; p.restT = g.now + 400; return true; }
  // живому гравцеві снаряд сам бере упередження, якщо приціл поруч із голубом
  near(p, d, rt) {
    const o = { x: p.s.x, y: p.s.y + p.human.size * 3, z: p.s.z }; let best = null, bc = 0.995; for (const q of this.foes(p)) { const a = this.past(q, rt), x = a.x - o.x, y = a.y + 0.6 - o.y, z = a.z - o.z, l = Math.hypot(x, y, z) || 1, c = (x * d.x + y * d.y + z * d.z) / l; if (c > bc && l < 70 && this.g.phys.clear(o, { x: a.x, y: a.y + 0.7, z: a.z })) { bc = c; best = q; } }
    return best;
  }
  lead(p, d, best, v, drop) {
    if (!best || best.dead) return d; const o = { x: p.s.x, y: p.s.y + p.human.size * 3, z: p.s.z }, s = best.s; let x, y, z, T = 0; for (let i = 0; i < 3; i++) { x = s.x + (best.vx ?? 0) * T - o.x; y = s.y + 0.6 + (best.vy ?? 0) * T * 0.8 - o.y + drop * T * T / 2; z = s.z + (best.vz ?? 0) * T - o.z; T = Math.min(1, Math.hypot(x, y, z) / v); } const l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l };
  }

  // ---------- напад ----------
  attack(p, dir, rt, k = 1) {
    const g = this.g, A = p.human.attack; if (p.dead || g.state.phase !== 'play' || g.now < p.next - 25 || p.act || p.grab || p.guard || p.flags & F.LADDER || A.kind === 'spray') return false;
    const l = Array.isArray(dir) && dir.length === 3 && dir.every(Number.isFinite) ? Math.hypot(...dir) : 0; if (l < 0.5) return false; const d = { x: dir[0] / l, y: dir[1] / l, z: dir[2] / l }, was = p.next; p.prot = 0; p.next = g.now + A.cool + (A.wind ?? 0); 
    if (A.kind === 'dart') { this.dart(p, d, rt); return true; } if (A.kind === 'sling') { const q = clamp(Number.isFinite(k) ? k : 0, 0, Math.min(1, (g.now - was + 110) / A.full)); p.act = null; g.emit('act', { id: p.id, k: 'shot' }); const v = A.speed[0] + (A.speed[1] - A.speed[0]) * q; this.toss(p, p.bot ? d : this.lead(p, d, this.near(p, d, rt), v, 14), v, A.dmg[0] + (A.dmg[1] - A.dmg[0]) * q); return true; }
    p.act = { at: g.now + A.wind, d, q: A.kind === 'slipper' && !p.bot ? this.near(p, d, rt) : null }; g.emit('act', { id: p.id, k: A.kind }); return true;
  }
  strike(p) { // мить удару після замаху
    const g = this.g, A = p.human.attack, d = p.act.q ? this.lead(p, p.act.d, p.act.q, A.speed, 5) : p.act.d; p.act = null; if (A.kind === 'slipper') { p.next = Infinity; this.toss(p, d, A.speed, A.dmg, A.range); return; }
    if (A.kind === 'swing') { this.sweep(p, A, A.dmg, A.push, A.cone, 'broom'); return; }
    let best = null, bs = 1e9; for (const q of this.foes(p)) { const h = this.inReach(p, q, A); if (h == null || q.held) continue; const c = h - (q.air ? 0 : 1); if (c < bs) { bs = c; best = q; } }
    this.beasts(p.s.x - Math.sin(p.s.yaw) * 3.5, p.s.y + 1, p.s.z - Math.cos(p.s.yaw) * 3.5, 2, 40, p); if (!best) return;
    g.hurt(best, A.dmg, p, 'net'); if (best.dead) return; p.grab = { q: best, until: g.now + A.hold, hurt: 0 }; best.held = { by: p }; best.use = null; best.reload = best.heal = 0; best.flags = 0; p.next = g.now + 700; g.emit('net', { id: best.id, by: p.id, x: best.s.x, y: best.s.y, z: best.s.z });
  }
  inReach(p, q, A, cone = A.cone) { // відстань, якщо голуб у секторі удару
    const x = q.s.x - p.s.x, z = q.s.z - p.s.z, y = q.s.y + 0.5 - p.s.y, d = Math.hypot(x, z); if (d > A.reach || y < -1.5 || y > A.up) return null; if (d > 1.3 && (x * -Math.sin(p.s.yaw) + z * -Math.cos(p.s.yaw)) / d < cone) return null;
    return this.g.phys.clear({ x: p.s.x, y: p.s.y + 2.4, z: p.s.z }, { x: q.s.x, y: q.s.y + 0.7, z: q.s.z }) ? d : null;
  }
  sweep(p, A, dmg, push, cone, how) { const s = p.s; for (const q of this.foes(p)) { if (this.inReach(p, q, A, cone) == null) continue; const x = q.s.x - s.x, z = q.s.z - s.z, l = Math.hypot(x, z) || 1; this.g.hurt(q, dmg, p, how); this.shove(q, x / l * push, 8, z / l * push, 'Тебе відкинуло мітлою!'); } this.beasts(s.x - Math.sin(s.yaw) * A.reach * 0.55, s.y + 0.8, s.z - Math.cos(s.yaw) * A.reach * 0.55, A.reach * 0.55, dmg, p); }
  past(q, rt) { return this.g.past(q, clamp(Number.isFinite(rt) ? rt : this.g.now, this.g.now - 400, this.g.now)); }
  dart(p, d, rt) {
    const g = this.g, A = p.human.attack, o = { x: p.s.x, y: p.s.y + p.human.size * 3.1, z: p.s.z }; let t = g.phys.ray(o.x, o.y, o.z, d.x, d.y, d.z, A.range), who = null, beast = null, head = false;
    for (const q of this.foes(p)) { const h = rayBird(o.x, o.y, o.z, d.x, d.y, d.z, this.past(q, rt), q.flags, q.s.hero); if (h && h.t < t) { t = h.t; who = q; head = h.head; } }
    for (const c of g.cats.list.values()) { const h = rayCat(o.x, o.y, o.z, d.x, d.y, d.z, c.s); if (h && h.t < t) { t = h.t; who = null; beast = c; } } for (const c of g.rats.list.values()) { const h = rayRat(o.x, o.y, o.z, d.x, d.y, d.z, c.s); if (h >= 0 && h < t) { t = h; who = null; beast = c; } }
    for (const s of g.sh.list.values()) { const x = s.s.x - o.x, y = s.s.y - o.y, z = s.s.z - o.z, b = x * d.x + y * d.y + z * d.z; if (b > 0 && b < t && x * x + y * y + z * z - b * b < SHAHED.hitR ** 2) { t = b; who = beast = null; g.sh.hurt(s, A.dmg, p); break; } }
    g.emit('dart', { id: p.id, e: [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t].map((v) => +v.toFixed(2)), k: who || beast ? 2 : t < A.range ? 1 : 0 });
    if (beast) (beast.cat ? g.cats : g.rats).hurt(beast, A.dmg, p, false); if (who) { g.hurt(who, A.dmg * (head ? 1.5 : 1), p, 'dart', head); this.stun(who, A.sleep); }
  }
  toss(p, d, v, dmg, back = 0) { const s = p.s, id = ++this.g.uid, o = { id, p, x: s.x + d.x * 0.9, y: s.y + p.human.size * 3, z: s.z + d.z * 0.9, vx: d.x * v, vy: d.y * v + (p.bot ? (back ? 1.5 : 0.8) : 0), vz: d.z * v, v, dmg, back, gone: 0, t: this.g.now, hit: new Set() }; this.shots.push(o); this.g.emit('toss', { n: id, id: p.id, x: o.x, y: o.y, z: o.z, vx: o.vx, vy: o.vy, vz: o.vz, back }); }
  stepShots(dt) {
    const g = this.g; this.shots = this.shots.filter((o) => {
      const own = () => { if (o.back && g.p.get(o.p.id) === o.p && o.p.next === Infinity) o.p.next = g.now + o.p.human?.attack.cool; }, end = (k) => { g.emit('tossend', { n: o.id, x: o.x, y: o.y, z: o.z, k }); own(); return false; };
      if (g.p.get(o.p.id) !== o.p || o.p.dead || !o.p.human || g.now - o.t > 5000) return end(0); let left = dt;
      while (left > 0) {
        const h = Math.min(left, 0.016); left -= h; if (o.home) { const s = o.p.s, x = s.x - o.x, y = s.y + 2.4 - o.y, z = s.z - o.z, l = Math.hypot(x, y, z); if (l < 1.4) return end(3); const v = o.v * 1.1; o.vx = x / l * v; o.vy = y / l * v; o.vz = z / l * v; } else o.vy -= (o.back ? 5 : 14) * h;
        const v = Math.hypot(o.vx, o.vy, o.vz), l = v * h; if (!o.home) { if (g.phys.ray(o.x, o.y, o.z, o.vx / v, o.vy / v, o.vz / v, l + 0.12) < l + 0.12) { if (!o.back) return end(1); this.turn(o); continue; } o.gone += l; if (o.back && o.gone > o.back) this.turn(o); }
        o.x += o.vx * h; o.y += o.vy * h; o.z += o.vz * h; const R = o.back ? 1.4 : 1.05;
        for (const q of this.foes(o.p)) if (!o.hit.has(q.id) && Math.hypot(q.s.x - o.x, q.s.y + 0.6 - o.y, q.s.z - o.z) < R) { o.hit.add(q.id); g.hurt(q, o.dmg, o.p, o.back ? 'slipper' : 'stone'); this.shove(q, o.vx * 0.12, 4, o.vz * 0.12, ''); if (!o.back) return end(2); }
        for (const c of [...g.cats.list.values(), ...g.rats.list.values()]) if (!o.hit.has(c.id) && Math.hypot(c.s.x - o.x, c.s.y + 0.5 - o.y, c.s.z - o.z) < R + 0.2) { o.hit.add(c.id); (c.cat ? g.cats : g.rats).hurt(c, o.dmg, o.p, false); if (!o.back) return end(2); }
        for (const s of [...g.sh.list.values()]) if (!o.hit.has(s) && Math.hypot(s.s.x - o.x, s.s.y - o.y, s.s.z - o.z) < SHAHED.hitR) { o.hit.add(s); g.sh.hurt(s, o.dmg, o.p); if (!o.back) return end(2); }
      } return true;
    });
  }
  turn(o) { o.home = true; o.hit.clear(); this.g.emit('back', { n: o.id }); }

  // ---------- уміння ----------
  skill(p, d) { // миттєві вміння; ті, що тримають (сковорода, лазіння, бінокль), приходять прапорцями руху
    const g = this.g, K = p.human, S = K?.skill; if (!S || S.hold || p.dead || g.state.phase !== 'play' || g.now < p.skillT || p.act || p.flags & F.LADDER) return false; p.skillT = g.now + S.cool; p.prot = 0;
    if (K.id === 'janitor') { g.emit('act', { id: p.id, k: 'sweep' }); this.sweep(p, S, S.dmg, S.push, -1, 'broom'); g.bombs = g.bombs.filter((b) => { if (Math.hypot(b.x - p.s.x, b.y - p.s.y - 2, b.z - p.s.z) > S.reach) return true; g.emit('nobomb', { id: b.id }); return false; }); }
    if (K.id === 'keeper') { const f = { x: p.s.x - Math.sin(p.s.yaw) * 3, z: p.s.z - Math.cos(p.s.yaw) * 3 }, y = g.phys.floor(f.x, p.s.y + 1.5, f.z); this.zone(GRAIN, f.x, y, f.z, S.r, S.ms, p); }
    if (K.id === 'hazmat') { const l = Array.isArray(d) && d.length === 3 && d.every(Number.isFinite) && Math.hypot(...d) > 0.5 ? d : Object.values(dirOf(p.s)), n = Math.hypot(...l), o = { x: p.s.x, y: p.s.y + 3, z: p.s.z }, t = Math.max(1, g.phys.ray(o.x, o.y, o.z, l[0] / n, l[1] / n, l[2] / n, S.range) - 0.4), x = o.x + l[0] / n * t, y = o.y + l[1] / n * t, z = o.z + l[2] / n * t; g.emit('act', { id: p.id, k: 'can' }); this.zone(GAS, x, g.phys.floor(x, y, z), z, S.r, S.ms, p); }
    return true;
  }
  zone(kind, x, y, z, r, ms, p) { const s = new Zone(), id = '' + ++this.g.uid; Object.assign(s, { kind, x, y, z, r }); this.g.state.zones.set(id, s); this.zones.push({ id, kind, s, p, until: this.g.now + ms, t: 0 }); }
  bait(p) { return this.zones.find((q) => q.kind === GRAIN && Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z) < q.s.r && Math.abs(q.s.y - p.s.y) < 2); }
  stepZones(dt) {
    const g = this.g; this.zones = this.zones.filter((q) => {
      if (g.now > q.until) { g.state.zones.delete(q.id); return false; } if (q.kind !== GAS || (q.t -= dt) > 0) return true; q.t = 0.25; const D = HUMANS[3].skill.dps * 0.25;
      if (g.p.get(q.p.id) === q.p && q.p.human) { for (const b of this.foes(q.p)) if (Math.hypot(b.s.x - q.s.x, (b.s.y - q.s.y - 1) * 0.9, b.s.z - q.s.z) < q.s.r) g.hurt(b, D, q.p, 'gas', false, 0.3, q.s); this.beasts(q.s.x, q.s.y + 0.5, q.s.z, q.s.r, D, q.p); } return true;
    });
  }
  tank(q, dmg, by) { if (!q.tankHp || q.dead || !(dmg > 0)) return; q.tankHp -= dmg; if (q.tankHp > 0) return; q.tankHp = 0; const g = this.g, s = q.s; g.emit('blast', { x: s.x, y: s.y + 2, z: s.z, r: 6 }); g.tell(q.id, 'tank', {}); g.hurt(q, q.c.hp * 0.3, by, 'tank'); }

  // ---------- такт ----------
  vitals(p, dt) {
    const g = this.g, K = p.human, now = g.now, f = p.flags; if (p.act && now >= p.act.at) this.strike(p);
    let use = f & F.RUN && p.speed > K.walk ? K.tire : 0; p.guard = K.id === 'zina' && !!(f & F.GUARD) && p.str > 0 && !p.act; if (p.guard) use += K.skill.tire; if (K.id === 'kid' && p.air && f & F.GUARD) use += K.skill.tire; const spray = K.id === 'hazmat' && f & F.SPRAY && p.str > 0; if (spray) use += K.attack.tire;
    if (use) { p.str = Math.max(0, p.str - use * dt); p.restT = now + 500; } else if (now > (p.restT ?? 0)) p.str = Math.min(100, p.str + K.rest * dt);
    if (spray && now >= p.sprayT) { p.sprayT = now + 100; p.prot = 0; const A = K.attack, d = dirOf(p.s), o = { x: p.s.x, y: p.s.y + 2.1, z: p.s.z }; for (const q of this.foes(p)) { const x = q.s.x - o.x, y = q.s.y + 0.6 - o.y, z = q.s.z - o.z, l = Math.hypot(x, y, z); if (l < A.reach && (l < 1.6 || (x * d.x + y * d.y + z * d.z) / l > A.cone) && g.phys.clear(o, { x: q.s.x, y: q.s.y + 0.6, z: q.s.z })) g.hurt(q, A.dps * 0.1 * (1 - l / A.reach * 0.4), p, 'gas', false, 0.5); } this.beasts(o.x + d.x * 4, o.y + d.y * 4 - 0.8, o.z + d.z * 4, 2.5, A.dps * 0.1, p); }
    if (K.id === 'vira' && f & F.GUARD && now > (p.lookT ?? 0)) { p.lookT = now + 200; const S = K.skill, d = dirOf(p.s), o = { x: p.s.x, y: p.s.y + 3.2, z: p.s.z }; for (const q of this.foes(p)) { const x = q.s.x - o.x, y = q.s.y + 0.6 - o.y, z = q.s.z - o.z, l = Math.hypot(x, y, z); if (l < S.range && (x * d.x + y * d.y + z * d.z) / l > S.cone && g.phys.clear(o, { x: q.s.x, y: q.s.y + 0.7, z: q.s.z })) q.markT = now + S.markMs; } }
    if (p.grab) { const q = p.grab.q, s = p.s; if (q.dead || now > p.grab.until || p.grab.hurt > K.attack.free) this.drop(p); else { q.s.x = s.x - Math.sin(s.yaw) * 2.1; q.s.z = s.z - Math.cos(s.yaw) * 2.1; q.s.y = s.y + 1.5; q.lastT = now; q.hist.length = 0; g.hurt(q, K.attack.dps * dt, p, 'net', false, 0.5); if (q.dead) p.grab = null; } }
    if (now > (p.hpT ?? 0)) { p.hpT = now + 1000; const hp = this.hpFor(K); if (hp !== p.c.hp) { p.hp *= hp / p.c.hp; p.c.hp = hp; } } // голубів стало більше чи менше
    if (now - Math.max(p.hitT, p.calmT ?? 0) > PEOPLE.calmMs && p.hp < p.c.hp) p.hp = Math.min(p.c.hp, p.hp + p.c.hp * PEOPLE.regen * dt);
    if (Math.max(Math.abs(p.s.x), Math.abs(p.s.z)) > g.state.zone) { p.outT += dt * 1000; if (p.outT > 3000) g.hurtRaw(p, p.c.hp * 0.08 * dt, 'zone'); } else p.outT = 0;
  }
  view(p) { const a = p.act, K = p.human; return { hm: p.s.human, nx: p.next === Infinity ? -1 : p.next > this.g.now ? Math.round(p.next) : 0, sk: p.skillT > this.g.now ? Math.round(p.skillT) : 0, gr: p.grab ? Math.round(p.grab.until) : 0, tk: K.tank ? Math.ceil(p.tankHp / K.tank.hp * 100) : 0, ac: a ? 1 : 0 }; }

  // ---------- бот-людина ----------
  think(p, dt) {
    const G = this.g, s = p.s, a = p.ai, K = p.human, A = K.attack, now = G.now, L = G.world.ladders, inp = { mx: 0, mz: 0, yaw: s.yaw, pitch: 0, jump: false, down: false, run: false, canRun: p.str > 0, slow: !!p.grab || p.guard, skill: false }; p.flags = 0;
    const eye = { x: s.x, y: s.y + 3, z: s.z }, far = { swing: 0, net: 0, spray: 0, slipper: 26, sling: 42, dart: 75 }[A.kind], reach = A.reach ?? far;
    if (now > (a.look ?? 0)) { // кого видно і кого реально дістати
      a.look = now + 260; let best = null, bs = 1e9; for (const q of this.foes(p)) { const dx = Math.hypot(q.s.x - s.x, q.s.z - s.z), dy = q.s.y - s.y; if (dx > Math.max(38, far)) continue; const can = far ? dy < 40 : dy < (A.up ?? 4); if (!can && dy > 9) continue; if (!G.phys.clear(eye, { x: q.s.x, y: q.s.y + 0.7, z: q.s.z })) continue; const v = dx + (can ? 0 : 25) - (q.flags & F.EAT ? 8 : 0) - (q.stunT > now ? 14 : 0) + (q.air && !far ? 8 : 0) - (q.id === a.foe ? 4 : 0) - (q.id === p.hitBy ? 6 : 0); if (v < bs) { bs = v; best = q; } }
      if (best && best.id !== a.foe) a.react = now + (550 + Math.random() * 550) * G.lv.react; if (best) a.seen = now; a.foe = best?.id ?? null;
    }
    const q = a.foe && G.p.get(a.foe), foe = q && !q.dead && !q.held ? q : null; let goal = null, near = 1.5;
    if (foe) { const d = Math.hypot(foe.s.x - s.x, foe.s.z - s.z); goal = foe.s; near = far ? far * 0.55 : reach * 0.6; inp.run = d > near + 2 && p.str > 25; if (d < near) goal = null; }
    else if (!a.goal || now > a.until || Math.hypot(a.goal.x - s.x, a.goal.z - s.z) < 5 && Math.abs(a.goal.y - s.y) < 3) { // чатує біля годівниці, зерна або там, де лут
      const F0 = G.state.feedPhase !== 'idle' ? [...G.state.feeds] : [], Z = G.state.zone - 8, roost = this.foes(p).filter((b) => !b.air && b.s.y > 8), up = roost.length && Math.random() < 0.35 && L.length ? roost[Math.floor(Math.random() * roost.length)] : null; let t;
      if (up) t = up.s; else if (F0.length && Math.random() < 0.75) { const f = F0[Math.floor(Math.random() * F0.length)], w = Math.random() * 6.28; t = { x: f.x + Math.sin(w) * 9, y: 0, z: f.z + Math.cos(w) * 9 }; } else { const C = G.world.containers.filter((c) => c.y < 1 && Math.abs(c.x) < Z && Math.abs(c.z) < Z); t = C[Math.floor(Math.random() * C.length)] ?? { x: 0, y: 0, z: 0 }; }
      a.goal = { x: t.x, y: t.y, z: t.z }; a.until = now + 22000; a.path = null;
    } if (!foe) { goal = a.goal; near = 4; inp.run = p.str > 60; }
    if (Math.max(Math.abs(s.x), Math.abs(s.z)) > G.state.zone - 3) { goal = { x: s.x * 0.4, y: 0, z: s.z * 0.4 }; near = 1; }
    if (p.ladder || p.over) { inp.mz = 1; const l = p.ladder ?? p.over; inp.yaw = Math.atan2(l.nx, l.nz) + (a.dn ? Math.PI : 0); } else if (goal) this.walk(p, goal, near, inp, L);
    if (foe) {
      const dx = foe.s.x - s.x, dz = foe.s.z - s.z, dy = foe.s.y + 0.6 - (s.y + K.size * 3), flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy), yaw = Math.atan2(-dx, -dz), v = { swing: 1e9, net: 1e9, spray: 1e9, slipper: A.speed, sling: 100, dart: 1e9 }[A.kind], T = d / v, ax = dx + (foe.vx ?? 0) * T * 0.8, ay = dy + (foe.vy ?? 0) * T * 0.6 + (A.kind === 'sling' ? 7 * T * T : A.kind === 'slipper' ? 2.2 * T * T : 0), az = dz + (foe.vz ?? 0) * T * 0.8, m = Math.hypot(ax, ay, az) || 1, e = (A.kind === 'dart' ? 0.035 : 0.07) * G.lv.aim;
      s.yaw += wrap(yaw - s.yaw) * Math.min(1, dt * 12); s.pitch = clamp(Math.atan2(dy, flat), -1.4, 1.4); if (!goal && far) { if (now > (a.strafe ?? 0)) { a.strafe = now + 800 + Math.random() * 900; a.dir = Math.random() < 0.5 ? -1 : 1; } inp.yaw = s.yaw; inp.mx = a.dir ?? 1; inp.slow = true; }
      const on = now > (a.react ?? 0) && Math.abs(wrap(yaw - s.yaw)) < 0.4, dir = [ax / m + (Math.random() - 0.5) * e * 2, ay / m + (Math.random() - 0.5) * e * 2, az / m + (Math.random() - 0.5) * e * 2]; const hot = now - p.hitT < 900;
      if (on && !p.air) { if (A.kind === 'spray') { if (d < A.reach * 0.8 && p.str > 4 && now % 2400 < 1300) p.flags |= F.SPRAY; if (d > 9 && d < 26) this.skill(p, dir); } else if (d < (A.reach ? A.reach * 0.95 : far) && (!A.up || foe.s.y - s.y < A.up - 0.6) && now > (a.shot ?? 0)) { const k = 0.55 + Math.random() * 0.45; if (this.attack(p, dir, now - 60, k)) a.shot = now + (A.kind === 'sling' ? 900 + k * 700 : A.kind === 'dart' ? 1700 : A.kind === 'net' ? 2000 : A.kind === 'swing' ? 1300 : 1500) * G.lv.pace + Math.random() * 600; }
        if (K.id === 'janitor' && (this.foes(p).filter((b) => Math.hypot(b.s.x - s.x, b.s.z - s.z) < 8 && b.s.y - s.y < 9).length > 1 || flat < 9 && dy < 6 && (p.air || foe.air))) this.skill(p); if (K.id === 'zina' && (p.next === Infinity || hot) && hot && p.str > 15) p.flags |= F.GUARD; if (K.id === 'vira' && d > 20 && p.next > now + 300) p.flags |= F.GUARD; }
      if (K.id === 'kid' && hot && Math.random() < 0.03) inp.jump = true;
    } if (K.id === 'keeper' && G.state.feedPhase === 'idle' && !p.air && now > (a.seed ?? 0)) { a.seed = now + 4000; if (this.foes(p).some((b) => Math.hypot(b.s.x - s.x, b.s.z - s.z) < 45)) this.skill(p); }
    const o = { x: s.x, y: s.y, z: s.z, vx: p.vx, vy: p.vy, vz: p.vz, ground: p.ground, airT: p.airT, ladder: p.ladder, over: p.over, lflip: p.lflip, hopT: p.hopT, scram: 0, dash: p.dash, dx: p.dx, dz: p.dz }; if (foe && !far && !p.ladder && !p.over && p.ground && inp.run) { const d = Math.hypot(foe.s.x - s.x, foe.s.z - s.z); if (d > 7 && d < 18 && p.str > 45 && Math.random() < 0.06 && this.dash(p)) { startDash(o, inp); } } stepHuman(o, inp, dt, G.phys, K, L); const moved = Math.hypot(o.x - s.x, o.z - s.z);
    p.stuck = goal && !p.ladder && !o.over && moved < 0.05 ? (p.stuck || 0) + dt : 0; if (p.stuck > 0.5) { p.stuck = 0; a.path = null; a.pathT = 0; a.side = now + 700; a.sway = Math.random() < 0.5 ? 1 : -1; a.stuckN = (a.stuckN ?? 0) + 1; if (a.stuckN > 4) { a.goal = null; a.stuckN = 0; } }
    Object.assign(p, { vx: o.vx, vy: o.vy, vz: o.vz, ground: o.ground, flying: false, airT: o.airT, air: !o.ground, ladder: o.ladder, over: o.over, lflip: o.lflip, hopT: o.hopT, dash: o.dash, dx: o.dx, dz: o.dz, speed: Math.hypot(o.vx, o.vz) }); s.x = o.x; s.y = Math.max(-0.4, o.y); s.z = o.z; if (o.ladder || o.over) { p.flags |= F.LADDER; s.yaw = Math.atan2((o.ladder ?? o.over).nx, (o.ladder ?? o.over).nz); } else if (!foe) { s.yaw += wrap(inp.yaw - s.yaw) * Math.min(1, dt * 7); s.pitch = 0; } s.byaw = s.yaw; if (inp.run && moved > 0.1) p.flags |= F.RUN;
  }
  walk(p, goal, near, inp, L) { // землею — сіткою шляхів, на дах і з даху — драбиною
    const G = this.g, s = p.s, a = p.ai, now = G.now, same = Math.abs(goal.y - s.y) < 3.5, low = s.y < 3; let t = goal, r = near;
    const roof = (y, x, z) => { let b = null, bd = 1e9; for (const l of L) { const d = Math.hypot(l.ex - x, l.ez - z); if (Math.abs(l.ey - y) < 3 && d < bd) { bd = d; b = l; } } return bd < 16 ? b : null; };
    a.dn = false; if (!same && goal.y > 6 && low) { const l = roof(goal.y, goal.x, goal.z); if (l) { t = { x: l.x, y: 0, z: l.z }; r = 0.5; if (Math.hypot(l.x - s.x, l.z - s.z) < 1.3) { inp.yaw = Math.atan2(l.nx, l.nz); inp.mz = 1; return; } } }
    else if (!low && s.y > 6 && !(same && Math.hypot(goal.x - s.x, goal.z - s.z) < 16)) { const l = roof(s.y, s.x, s.z); if (l) { a.dn = true; const d = Math.hypot(l.ex - s.x, l.ez - s.z); if (d < 1.3) { inp.yaw = Math.atan2(l.nx, l.nz) + Math.PI; inp.mz = 1; return; } t = { x: l.ex, y: l.ey, z: l.ez }; r = 0.4; } }
    if (Math.hypot(t.x - s.x, t.z - s.z) < r) return; let n = t;
    if (low && this.nav && Math.hypot(t.x - s.x, t.z - s.z) > 3) { if (!a.path || now > a.pathT || Math.hypot(t.x - a.pt.x, t.z - a.pt.z) > 5) { a.path = this.nav.path(s, t); a.pathT = now + 1600 + Math.random() * 600; a.pt = { x: t.x, z: t.z }; a.pi = 0; } while (a.path && a.pi < a.path.length - 1 && Math.hypot(a.path[a.pi].x - s.x, a.path[a.pi].z - s.z) < 1) a.pi++; if (a.path && (a.pi < a.path.length - 1 || Math.hypot(a.path[a.pi].x - s.x, a.path[a.pi].z - s.z) > 1)) n = a.path[a.pi]; }
    inp.yaw = Math.atan2(s.x - n.x, s.z - n.z); inp.mz = 1; if (now < (a.side ?? 0)) { inp.mx = a.sway; inp.jump = p.ground; }
  }
}
