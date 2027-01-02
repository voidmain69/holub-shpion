// Обгортка над Rapier: статичне місто + рух голуба. Однаковий код на сервері (боти, перевірки) і клієнті.
import RAPIER from '@dimforge/rapier3d-compat';
import { PLAIN, BIRD, SLIDE, SIT, BOOST, TROPHY, CM, F, isLow } from './config.js';

export const initPhysics = () => RAPIER.init();
const Q = RAPIER.QueryFilterFlags;
const STATIC = 0x00010002, ACTOR = 0x00020001; // (членство << 16) | з ким взаємодіє
const STEP = 0.62; // висота, яку голуб переступає на ходу; у людей своя
const yawQ = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });

// Прості форми для дрібних об'єктів: [x,y,z, півширина, піввисота, півглибина]
const SHAPES = {
  base: [], road_straight: [], road_straight_crossing: [], road_junction: [], road_tsplit: [], road_corner: [], trash_A: [], trash_B: [],
  streetlight: [[0, 4.6, 0, 0.18, 4.6, 0.18]], trafficlight_A: [[0, 3.6, 0, 0.2, 3.6, 0.2]],
  tree1: [[0, 2.6, 0, 0.55, 2.6, 0.55]], tree3: [[0, 2.8, 0, 0.45, 2.8, 0.45]], tree4: [[0, 3, 0, 0.55, 3, 0.55]],
  fountain: [[0, 0.55, 0, 5.6, 0.55, 3.2], [0, 0.55, 0, 3.2, 0.55, 5.6], [0, 0.55, 0, 4.7, 0.55, 4.7], [0, 2.6, 0, 0.9, 2.6, 0.9]],
  stall: [[0, 5.2, 0, 2.6, 0.5, 3.2], [0, 1, 0, 1.4, 1, 2.8]],
  car: [[0, 1.3, 0, 2.05, 1, 4.6], [0, 2.8, 0.4, 1.7, 0.8, 2.4]],
};

export class Physics {
  constructor(world, models) {
    this.half = world.half;
    this.w = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const add = (d, x, y, z, ry = 0) => this.w.createCollider(d.setTranslation(x, y, z).setRotation(yawQ(ry)).setCollisionGroups(STATIC));
    const H = world.half + 60;
    add(RAPIER.ColliderDesc.cuboid(H, 2, H), 0, -2.3, 0);
    for (const s of world.slabs) add(RAPIER.ColliderDesc.cuboid(30.7, 1, 30.7), s.x, -1, s.z);
    for (const b of world.boxes) if (b.solid) add(RAPIER.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2), b.x, b.y + b.h / 2, b.z);
    const cache = {};
    for (const o of world.objs) {
      const m = models[o.m];
      if (m.mesh) {
        const c = (cache[o.m] ??= { p: new Float32Array(m.mesh.p), i: new Uint32Array(m.mesh.i) });
        add(RAPIER.ColliderDesc.trimesh(c.p, c.i, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES), o.x, o.y, o.z, o.ry); continue;
      }
      const list = SHAPES[o.m.startsWith('car_') ? 'car' : o.m] ?? [[(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2, (m.max[0] - m.min[0]) / 2, (m.max[1] - m.min[1]) / 2, (m.max[2] - m.min[2]) / 2]];
      const cs = Math.cos(o.ry), sn = Math.sin(o.ry), s = o.s;
      for (const [x, y, z, a, b, c] of list) add(RAPIER.ColliderDesc.cuboid(a * s, b * s, c * s), o.x + (x * cs + z * sn) * s, o.y + y * s, o.z + (-x * sn + z * cs) * s, o.ry);
    }
    this.sizes = new Map(); this.use(BIRD);
    this.kcc = this.w.createCharacterController(0.02);
    this.kcc.setSlideEnabled(true);
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.n = { x: 0, y: 1, z: 0 };
    this.w.step(); // будує дерево запитів
  }
  dispose() { this.w.free(); }
  // Чиє тіло рухаємо далі: голуб (так завжди, якщо не сказано інакше) чи людина
  use(b) {
    const k = b.r + '|' + b.h; let s = this.sizes.get(k);
    if (!s) this.sizes.set(k, (s = { bh: b.h, br: b.r, bs: b.step ?? STEP, drop: b.step ? 0.9 : 0.45, slim: new RAPIER.Capsule(b.h / 2 - b.r, b.r - 0.07), foot: new RAPIER.Capsule(b.h / 2 - b.r, b.r - 0.03), body: this.w.createCollider(RAPIER.ColliderDesc.capsule(b.h / 2 - b.r, b.r).setTranslation(0, 500, 0).setCollisionGroups(ACTOR)) }));
    Object.assign(this, s);
  }

  // Відстань до перешкоди (або max). Нормаль лишається в this.n.
  ray(ox, oy, oz, dx, dy, dz, max) {
    const r = this._ray; r.origin = { x: ox, y: oy, z: oz }; r.dir = { x: dx, y: dy, z: dz };
    const h = this.w.castRayAndGetNormal(r, max, true, undefined, ACTOR);
    if (!h) return max;
    this.n = h.normal; return h.timeOfImpact;
  }
  // Скільки проїде кулька радіуса r, не зачепивши стін: для камери, якій мало не перетнути стіну, треба ще й не торкатись її краєм кадру
  ball(x, y, z, dx, dy, dz, max, r = 0.27) {
    const b = this.balls ??= new Map(); let s = b.get(r); if (!s) b.set(r, (s = new RAPIER.Ball(r)));
    const h = this.w.castShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: dy, z: dz }, s, 0, max, true, undefined, ACTOR); return h ? Math.max(0, h.time_of_impact - 0.01) : max;
  }
  clear(a, b) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z); return d < 1e-3 || this.ray(a.x, a.y, a.z, x / d, y / d, z / d, d) >= d - 1e-3; }
  floor(x, y, z) { return y - this.ray(x, y, z, 0, -1, 0, 200); }
  grounded(p, r = 0.35) { // п'ять променів: край даху під однією лапою теж рахується
    for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.ray(p.x + a, p.y + 0.4, p.z + b, 0, -1, 0, 0.62) < 0.62) return true;
    return false;
  }
  fits(x, y, z) { return !this.w.intersectionWithShape({ x, y: y + this.bh / 2 + 0.05, z }, { x: 0, y: 0, z: 0, w: 1 }, this.slim, undefined, ACTOR); }

  // Вільне місце поруч, не вище за теперішнє, до якого є прямий шлях
  unjam(p) {
    for (const r of [0.3, 0.6, 0.9, 1.3, 1.8]) for (let i = 0; i < 12; i++) {
      const dx = Math.sin(i * 0.5236), dz = Math.cos(i * 0.5236), x = p.x + dx * r, z = p.z + dz * r, y = p.y - 0.15; if (!this.fits(x, y, z) || !this.fits(x, y - 0.5, z) || this.ray(p.x, p.y + 0.7, p.z, dx, 0, dz, r) < r) continue;
      p.x = x; p.y = y; p.z = z; p.vx = dx * 2; p.vz = dz * 2; return true;
    }
    return false;
  }
  // Зсув капсули з ковзанням уздовж стін
  slide(x, y, z, dx, dy, dz) {
    this.body.setTranslation({ x, y: y + this.bh / 2, z });
    this.kcc.computeColliderMovement(this.body, { x: dx, y: dy, z: dz }, Q.EXCLUDE_SENSORS, ACTOR);
    return this.kcc.computedMovement();
  }
  // Висота опори під капсулою в межах [y - drop, y + lift] або null
  support(x, y, z, lift, drop) {
    const h = this.w.castShape({ x, y: y + lift + this.bh / 2, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: -1, z: 0 }, this.foot, 0, lift + drop, true, undefined, ACTOR);
    return h ? y + lift - h.time_of_impact : null;
  }
  // Хода: ковзаємо суто горизонтально, низькі перешкоди (бортик даху, бордюр) переступаємо, потім стаємо на опору.
  // Контролер Rapier для цього не годиться: притиснутий до великого меша, він «з'їдає» горизонтальний рух.
  walk(p, dt) {
    const dx = p.vx * dt, dz = p.vz * dt, d = Math.hypot(dx, dz); let mx = 0, mz = 0, lift = 0.05;
    if (d > 1e-5) {
      const gain = (m) => (m.x * dx + m.z * dz) / d;
      const a = this.slide(p.x, p.y + 0.05, p.z, dx, 0, dz); mx = a.x; mz = a.z;
      if (gain(a) < d * 0.9 && this.fits(p.x, p.y + this.bs, p.z)) {
        const g = gain(a), b = this.slide(p.x, p.y + this.bs, p.z, dx, 0, dz);
        if (gain(b) > g + d * 0.05) { mx = b.x; mz = b.z; lift = this.bs; }
      }
    }
    let y = this.support(p.x + mx, p.y, p.z + mz, lift, this.drop);
    if (!this.fits(p.x + mx, (y ?? p.y) + 0.04, p.z + mz) && this.fits(p.x, p.y + 0.02, p.z)) { mx = mz = 0; y = p.y - 0.02; } // крок завів би в стіну — лишаємось
    p.x += mx; p.z += mz; p.ground = y !== null;
    if (p.ground) { p.rise = (p.rise || 0) + y + 0.02 - p.y; p.y = y + 0.02; p.vy = 0; } else p.y += p.vy * dt;
    if (dt > 0) { p.vx = clampTo(p.vx, mx / dt); p.vz = clampTo(p.vz, mz / dt); }
    const lim = this.half + 25; p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
  }

  move(p, dt) {
    if (p.ground && p.vy <= 0.5) return this.walk(p, dt);
    const up = p.vy > 0.5, m = this.slide(p.x, p.y, p.z, p.vx * dt, p.vy * dt, p.vz * dt);
    p.ground = !up && this.kcc.computedGrounded();
    const lim = this.half + 25;
    p.x = Math.max(-lim, Math.min(lim, p.x + m.x)); p.z = Math.max(-lim, Math.min(lim, p.z + m.z)); p.y += m.y;
    if (dt > 0) { // гасимо швидкість там, де вперлися
      p.vx = clampTo(p.vx, m.x / dt); p.vz = clampTo(p.vz, m.z / dt); if (!p.ground) p.vy = clampTo(p.vy, m.y / dt);
    }
    if (p.y > BIRD.ceiling) { p.y = BIRD.ceiling; p.vy = Math.min(0, p.vy); }
    if (p.y < -5) { p.y = 0.2; p.vy = 0; }
  }
}
const clampTo = (v, real) => (Math.abs(real) < Math.abs(v) * 0.5 ? real : v);

// Підкат: напрям — куди голуб біжить, а якщо стоїть, то куди дивиться
export function startSlide(p, i) {
  const sy = Math.sin(i.yaw), cy = Math.cos(i.yaw), mz = i.mx || i.mz ? i.mz : 1, x = -sy * mz + cy * i.mx, z = -cy * mz - sy * i.mx, l = Math.hypot(x, z);
  p.slide = SLIDE.ms / 1000; p.sx = x / l; p.sz = z / l; p.cover = null;
}
// i: {mx,mz,yaw,pitch,jump,down,run,canFly,slow,sit,boost}
export function stepBird(p, i, dt, phys) { // i.cls — клас героя
  const K = i.cls ?? PLAIN;
  const sy = Math.sin(i.yaw), cy = Math.cos(i.yaw), len = Math.max(1, Math.hypot(i.mx, i.mz)), mx = i.mx / len, mz = i.mz / len;
  if (!p.ground || i.jump) p.slide = 0;
  if (p.slide > 0) {
    p.slide = Math.max(0, p.slide - dt); const sp = SLIDE.end + (SLIDE.speed - SLIDE.end) * Math.min(1, p.slide * 1600 / SLIDE.ms);
    p.vx = p.sx * sp; p.vz = p.sz * sp; p.vy = -2; p.airT = 0; const x = p.x, z = p.z; phys.move(p, dt);
    if (dt > 0 && Math.hypot(p.x - x, p.z - z) < sp * dt * 0.3) p.slide = 0; // вперся
    p.rise = Math.max(-0.7, Math.min(0.7, (p.rise || 0) * Math.exp(-16 * dt))); return;
  }
  if (p.ground && !p.flying) {
    const sp = i.sit ? SIT.speed : (i.run && !i.slow ? BIRD.run : BIRD.walk) * K.walk * (i.slow ? 0.55 : 1), k = 1 - Math.exp(-14 * dt);
    p.vx += ((-sy * mz + cy * mx) * sp - p.vx) * k; p.vz += ((-cy * mz - sy * mx) * sp - p.vz) * k;
    p.vy = -2; p.airT = 0;
    if (i.jump) { p.vy = BIRD.jump; p.ground = false; }
  } else if (p.flying && i.canFly) {
    const up = i.boost ? BOOST.mul : i.motor ? TROPHY.motor : 1, sp = (i.run ? BIRD.boost : BIRD.fly) * up * K.fly, cp = Math.cos(i.pitch), k = 1 - Math.exp(-4.5 * dt);
    const tx = (-sy * cp * mz + cy * mx * 0.75) * sp, tz = (-cy * cp * mz - sy * mx * 0.75) * sp;
    let ty = Math.sin(i.pitch) * mz * sp - 0.9; if (i.jump) ty += BIRD.climb * up * K.climb; if (i.down) ty -= BIRD.climb * K.climb;
    p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k; p.vy += (ty - p.vy) * (1 - Math.exp(-6 * dt));
  } else { // стрибок, падіння або планерування без сил
    p.flying = false; p.airT = (p.airT || 0) + dt;
    const k = 1 - Math.exp(-3 * dt), sp = BIRD.walk;
    p.vx += ((-sy * mz + cy * mx) * sp - p.vx) * k; p.vz += ((-cy * mz - sy * mx) * sp - p.vz) * k;
    p.vy = Math.max(p.vy - BIRD.gravity * dt, i.canFly || i.limp ? -26 : -6); // приспаний падає каменем, знесилений планерує
    if (i.jump && i.canFly && p.airT > 0.2) { p.flying = true; p.vy = Math.max(p.vy, 3); }
  }
  p.rise = Math.max(-0.7, Math.min(0.7, (p.rise || 0) * Math.exp(-16 * dt))); // залишок сходинки, який картинка наздоганяє плавно
  const x = p.x, y = p.y, z = p.z; phys.move(p, dt);
  if (p.ground) p.flying = false;
  // заклинило в повітрі, скажімо між карнизом і кроною: зісковзуємо на найближче вільне місце, а як його нема — відштовхуємось, мов від землі
  p.jam = !p.ground && !p.flying && Math.hypot(p.x - x, p.y - y, p.z - z) < 0.6 * dt ? (p.jam || 0) + dt : 0;
  if (p.jam > 0.3) { p.jam = 0; if (!phys.unjam(p)) p.ground = true; }
}

// --- Притискання до стіни на двох лапках ---
const wallAt = (P, x, y, z, dx, dz, reach) => P.ray(x, y + 0.35, z, dx, 0, dz, reach) < reach && P.ray(x, y + 1.05, z, dx, 0, dz, reach) < reach;
export function findWall(P, p) {
  let best = null, bd = BIRD.r + 0.9;
  for (let a = 0; a < 16; a++) {
    const dx = Math.cos(a * Math.PI / 8), dz = Math.sin(a * Math.PI / 8), t = P.ray(p.x, p.y + 1.05, p.z, dx, 0, dz, bd);
    if (t >= bd || Math.abs(P.n.y) > 0.3) continue;
    const l = Math.hypot(P.n.x, P.n.z), nx = -P.n.x / l, nz = -P.n.z / l;
    if (nx * dx + nz * dz < 0.4 || !wallAt(P, p.x, p.y, p.z, nx, nz, BIRD.r + 1)) continue;
    bd = t; best = { dx: nx, dz: nz };
  }
  if (!best) return null;
  return { ...best, tx: -best.dz, tz: best.dx, peek: 0, edge: 0, wall: P.ray(p.x, p.y + 1.05, p.z, best.dx, 0, best.dz, 2) };
}
function edgeDist(P, p, c, s) { // відстань до кута вздовж стіни; 0 — кута поруч немає
  for (let e = 0.12; e <= 1.35; e += 0.12) if (!wallAt(P, p.x + c.tx * s * e, p.y, p.z + c.tz * s * e, c.dx, c.dz, BIRD.r + 0.6)) return e;
  return 0;
}
// Рух у прикритті. false — прикриття втрачено. Затиснутий приціл біля кута = визирнути й стріляти.
export function stepCover(p, i, dt, P) {
  const c = p.cover; if (i.jump) return false;
  const b = { x: p.x - c.tx * c.peek, z: p.z - c.tz * c.peek }, pull = Math.min(c.wall - BIRD.r - 0.06, 8 * dt);
  if (pull > 0 && P.fits(b.x + c.dx * pull, p.y, b.z + c.dz * pull)) { b.x += c.dx * pull; b.z += c.dz * pull; c.wall -= pull; }
  const sy = Math.sin(i.yaw), cy = Math.cos(i.yaw), wx = -sy * i.mz + cy * i.mx, wz = -cy * i.mz - sy * i.mx;
  if (!i.aim && wx * c.dx + wz * c.dz < -0.8) return false; // відійшов від стіни
  const lat = i.aim ? 0 : wx * c.tx + wz * c.tz;
  if (Math.abs(lat) > 0.15) {
    const m = Math.sign(lat) * BIRD.coverSpeed * dt, x = b.x + c.tx * m, z = b.z + c.tz * m;
    if (wallAt(P, x, p.y, z, c.dx, c.dz, BIRD.r + 0.9) && P.fits(x, p.y, z)) { b.x = x; b.z = z; }
  }
  const q = { x: b.x, y: p.y, z: b.z }, l = edgeDist(P, q, c, -1), r = edgeDist(P, q, c, 1), look = -sy * c.tx - cy * c.tz;
  c.edge = l && r ? (look > 0 ? 1 : -1) : l ? -1 : r ? 1 : 0;
  const want = i.aim && c.edge ? c.edge * ((c.edge > 0 ? r : l) + 0.45) : 0;
  let pk = c.peek + (want - c.peek) * (1 - Math.exp(-14 * dt));
  if (!P.fits(b.x + c.tx * pk, p.y, b.z + c.tz * pk)) pk = 0;
  c.peek = pk; p.x = b.x + c.tx * pk; p.z = b.z + c.tz * pk; p.vx = p.vy = p.vz = 0; p.ground = true; p.flying = false;
  return P.grounded(q);
}

// Влучання променем у голуба: {t, head} або null
// Відстань уздовж променя до кулі радіуса r або null
export function rayBall(ox, oy, oz, dx, dy, dz, c, r) {
  const x = c.x - ox, y = c.y - oy, z = c.z - oz, b = x * dx + y * dy + z * dz, q = r * r - (x * x + y * y + z * z - b * b);
  if (q < 0 || b + Math.sqrt(q) < 0) return null; return Math.max(0, b - Math.sqrt(q));
}
// Кішка: дві кулі тулуба й голова; c — {x,y,z,yaw,mode}
export function rayCat(ox, oy, oz, dx, dy, dz, c) {
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), low = c.mode === CM.STALK || c.mode === CM.READY, sit = c.mode === CM.SIT, S = (f, h, r) => sphere(ox, oy, oz, dx, dy, dz, c.x + fx * f, c.y + h, c.z + fz * f, r);
  const h = sit ? S(0.55, 1.45, 0.36) : S(1.05, low ? 0.72 : 1.25, 0.36), b = [S(0.4, low ? 0.5 : 0.85, 0.46), S(-0.4, low || sit ? 0.5 : 0.85, 0.46)].filter((t) => t >= 0), t = b.length ? Math.min(...b) : -1;
  if (h < 0 && t < 0) return null; return h >= 0 && (t < 0 || h < t + 0.15) ? { t: h, head: true } : { t, head: false };
}
// Щур: дві кулі, трохи більші за тіло, щоб у дрібну ціль було реально влучити
export function rayRat(ox, oy, oz, dx, dy, dz, r) { const x = -Math.sin(r.yaw) * 0.2, z = -Math.cos(r.yaw) * 0.2, t = [1, -1].map((k) => sphere(ox, oy, oz, dx, dy, dz, r.x + x * k, r.y + 0.24, r.z + z * k, 0.33)).filter((v) => v >= 0); return t.length ? Math.min(...t) : -1; }
// Де намальована голова голуба: [висота, наскільки попереду]. Числа зняті з моделі; змінюєш пози в birds.js — переміряй.
// sp — швидкість по землі, hero — клас: у них різний зріст і будова
const LOWY = [0, 0.09, -0.04, 0.07], FLYY = [0, 0.05, -0.05, 0.11], HEADR = [0.25, 0.25, 0.23, 0.3];
export function headOf(flags, sp = 0, pitch = 0, hero = 0) {
  if (flags & F.EAT) return [0.38, 0.52]; if (flags & F.SLIDE) return [0.99 + LOWY[hero], 0.04]; if (flags & F.SIT) return [0.98 + LOWY[hero], 0.22]; if (flags & F.COVER) return [1.28, 0.18];
  if (flags & (F.FLY | F.HELD)) { const k = Math.min(1, sp / 9); return [1.3 - 0.36 * k + FLYY[hero] + 0.4 * Math.sin(pitch * 0.5), 0.39 + 0.24 * k]; }
  return sp > 7 ? [1.04, 0.53] : flags & F.AIM ? [1.07, 0.45] : [1.11, 0.38];
}
export function rayBird(ox, oy, oz, dx, dy, dz, b, flags = 0, hero = 0) { // b: {x,y,z,byaw,pitch,sp}; сидячи й у підкаті голуб нижчий
  const low = isLow(flags), body = sphere(ox, oy, oz, dx, dy, dz, b.x, b.y + (low ? 0.4 : 0.55), b.z, flags & F.COVER ? 0.44 : low ? 0.46 : 0.56), [hy, hf] = headOf(flags, b.sp, b.pitch, hero), yaw = b.byaw ?? 0, head = sphere(ox, oy, oz, dx, dy, dz, b.x - Math.sin(yaw) * hf, b.y + hy, b.z - Math.cos(yaw) * hf, HEADR[hero] ?? 0.25);
  if (body < 0 && head < 0) return null;
  return head >= 0 && (body < 0 || head < body + 0.15) ? { t: head, head: true } : { t: body, head: false };
}
function sphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const x = cx - ox, y = cy - oy, z = cz - oz, t = x * dx + y * dy + z * dz; if (t < 0) return -1;
  const d2 = x * x + y * y + z * z - t * t; return d2 > r * r ? -1 : t - Math.sqrt(r * r - d2);
}
