// Прості боти: їдять під час годування, шукають лут, сідають і стріляють, у повітрі б'ють дзьобом і бомбами.
import { BIRD, F, isLow, isTrophy, FEED, SHAHED, WEAPONS, MODS, hasMod, weaponStats } from '../shared/config.js';
import { stepBird } from '../shared/physics.js';

export const BOT_NAMES = ['Буркун', 'Сизар', 'Агент Крихта', 'Пан Туркіт', 'Дядько Гуль', 'Перчик', 'Тітка Галка', 'Шифрований', 'Насінник', 'Капітан Дах', 'Подвійне Крило', 'Тихоліт'];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function think(G, p, dt) {
  const s = p.s, a = p.ai, now = G.now, eye = { x: s.x, y: s.y + BIRD.eye, z: s.z };
  const inp = { cls: p.c, mx: 0, mz: 0, yaw: s.yaw, pitch: 0, jump: false, down: false, run: false, canFly: p.str > 0, slow: false };
  p.flags = 0;

  if (now > (a.look ?? 0)) { // шукаємо найближчого видимого ворога
    a.look = now + 250 + Math.random() * 200; let best = null, bd = G.mode === 'last' ? 36 : 48; // перемир'я — час на лут
    for (const q of G.p.values()) { if (G.peace || q === p || q.dead || q.prot > now || G.ally(p, q)) continue; const d = Math.hypot(q.s.x - s.x, q.s.y - s.y, q.s.z - s.z); if (d < bd && G.phys.clear(eye, { x: q.s.x, y: q.s.y + (isLow(q.flags) ? 0.5 : 0.8), z: q.s.z })) { bd = d; best = q; } }
    for (const c of G.cats.list.values()) { const d = Math.hypot(c.s.x - s.x, c.s.y - s.y, c.s.z - s.z); if (d < Math.min(bd, 26) && G.phys.clear(eye, { x: c.s.x, y: c.s.y + 0.7, z: c.s.z })) { bd = d; best = c; } }
    if (best && p.guns[p.slot].id === 'beak' && bd > 7) best = null; // без зброї спершу шукає лут
    if (best && a.foe !== best.id) a.react = now + 650 + Math.random() * 700; a.foe = best?.id ?? null;
  }
  const feed = G.state.feedPhase !== 'idle' && !p.fed && !p.exempt ? nearest(G.state.feeds, s) : null;
  const foe = a.foe && (G.p.get(a.foe) ?? G.cats.list.get(a.foe)); let goal = null, reach = 1.5;
  if (feed && !(foe && p.str > 60 && G.state.feedAt - now > 30000 && G.state.feedPhase === 'feed')) { a.seat ??= Math.random() * 6.28; goal = { x: feed.x + Math.sin(a.seat) * 3.6, y: feed.y, z: feed.z + Math.cos(a.seat) * 3.6 }; reach = 1.6; if (G.state.feedPhase === 'feed' && !p.air && G.nearFeed(p)) { p.flags |= F.EAT; goal = null; } }
  else if (!foe || foe.dead) {
    if (!a.goal || now > a.until || G.state.empty.has('' + a.goal.id)) { const z = G.state.zone - 6, L = G.world.containers.filter((c) => Math.abs(c.x) < z && Math.abs(c.z) < z && !G.state.empty.has('' + c.id) && !(G.live && crowded(G, p, c))).sort((q, w) => dist(q, s) - dist(w, s)); a.goal = L[Math.floor(Math.random() * Math.min(5, L.length))] ?? null; a.until = now + 25000; }
    goal = a.goal; reach = 3.6;
    if (goal && G.canOpen(p, goal)) { if (!p.use) G.startUse(p, goal.id); goal = null; }
  }
  for (const [id, it] of G.state.items) if (it.type === 'weapon' && (!p.guns[2] || p.guns[0].id === 'beak' && it.sub === 0) && Math.hypot(it.x - s.x, it.y - s.y, it.z - s.z) < 4) { G.take(p, id); break; }
  if (p.hp < p.c.hp * 0.45 && p.meds) G.heal(p);
  if (p.parts >= 3 && now > (a.tune ?? 0)) { a.tune = now + 3000; const k = Object.keys(MODS), m = k[Math.floor(Math.random() * k.length)]; if (!Object.keys(MODS).some((o) => MODS[o].slot === MODS[m].slot && hasMod(p.guns[p.slot].mods, o))) G.tune(p, p.slot, m); }

  if (!goal && !(p.flags & F.EAT) || goal === a.goal) for (const it of G.state.items.values()) if (isTrophy(it.type) && Math.hypot(it.x - s.x, it.z - s.z) < 40 && !p[it.type]) { goal = it; reach = 1; break; } // трофей лежить — беремо
  for (const c of G.cats.list.values()) if (Math.hypot(c.s.x - s.x, c.s.y - s.y, c.s.z - s.z) < 6 && !p.air && p.str > 5 && (p.hp < 70 || !(p.flags & F.EAT))) { inp.jump = true; p.flags &= ~F.EAT; goal = { x: s.x + (s.x - c.s.x) * 2, y: s.y + 7, z: s.z + (s.z - c.s.z) * 2 }; reach = 1; break; } // кішка поруч — вгору
  for (const { s: d } of G.sh.list.values()) if (d.dive && Math.hypot(d.tx - s.x, d.ty - s.y, d.tz - s.z) < SHAHED.radius) { // тікаємо з місця удару
    const x = s.x - d.tx, z = s.z - d.tz, l = Math.hypot(x, z) || 1; goal = { x: s.x + x / l * 20, y: s.y, z: s.z + z / l * 20 }; reach = 1; inp.run = true; p.flags &= ~F.EAT; break;
  }
  if (goal) steer(G, p, goal, reach, inp);
  if (Math.max(Math.abs(s.x), Math.abs(s.z)) > G.state.zone - (G.live ? 5 : 2)) { steer(G, p, { x: s.x * 0.5, y: s.y, z: s.z * 0.5 }, 1, inp); }

  if (foe && !foe.dead && !(p.flags & F.EAT)) {
    const dx = foe.s.x - s.x, dy = foe.s.y + (isLow(foe.flags) ? 0.4 : 0.6) - eye.y, dz = foe.s.z - s.z, d = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dx, -dz); s.yaw += wrap(yaw - s.yaw) * Math.min(1, dt * 8); s.pitch = Math.atan2(dy, flat);
    if (!goal) { inp.yaw = s.yaw; inp.pitch = s.pitch; const near = weaponRange(p); if (p.air) { inp.mz = d > 6 ? 1 : 0; if (d > 6 && flat < 40 && d > near) inp.run = false; if (d < near) inp.down = true; } else { if (now > (a.strafe ?? 0)) { a.strafe = now + 700 + Math.random() * 900; a.dir = Math.random() < 0.5 ? -1 : 1; } inp.mx = a.dir ?? 1; inp.mz = d > near ? 1 : d < 4 ? -0.6 : 0; if (d > near * 1.3 && p.str > 25) inp.jump = true; } }
    if (d < 2.9) G.melee(p);
    if (p.air && flat < 2.5 && dy < -3 && p.bombs) G.bomb(p);
    const best = p.guns.findIndex((g, i) => i && g && (g.mag > 0 || p.ammo >= WEAPONS[g.id].cost)); if (best > 0 && p.slot === 0) G.select(p, best); else if (p.slot && !p.guns[p.slot].mag && p.ammo < WEAPONS[p.guns[p.slot].id].cost) G.select(p, 0);
    const w = weaponStats(p.guns[p.slot].id, p.guns[p.slot].mods, p.c);
    if (now > a.react && d < (p.air ? 14 / p.c.air : Math.min(48, w.range)) && Math.abs(wrap(yaw - s.yaw)) < 0.3 && now > (a.shot ?? 0)) { const e = 0.13; if (!p.air) p.flags |= F.AIM; if (G.fire(p, [dx / d + (Math.random() - 0.5) * e, dy / d + (Math.random() - 0.5) * e, dz / d + (Math.random() - 0.5) * e])) a.shot = now + (w.auto ? 190 : 420) + Math.random() * 260; }
  }
  const o = { x: s.x, y: s.y, z: s.z, vx: p.vx, vy: p.vy, vz: p.vz, ground: p.ground, flying: p.flying, airT: p.airT };
  stepBird(o, inp, dt, G.phys);
  p.stuck = goal && Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) < 0.04 ? (p.stuck || 0) + dt : 0; if (p.stuck > 0.6) { a.hop = now + 900; a.side = Math.random() < 0.5 ? 1 : -1; p.stuck = 0; } 
  Object.assign(p, { vx: o.vx, vy: o.vy, vz: o.vz, ground: o.ground, flying: o.flying, airT: o.airT, air: !o.ground, speed: Math.hypot(o.vx, o.vy, o.vz) });
  s.x = o.x; s.y = o.y; s.z = o.z; if (!foe || goal) s.yaw += wrap(inp.yaw - s.yaw) * Math.min(1, dt * 7); s.byaw = s.yaw; if (o.flying) p.flags |= F.FLY; if (inp.run) p.flags |= F.RUN;
}
function steer(G, p, goal, reach, inp) {
  const s = p.s, dx = goal.x - s.x, dz = goal.z - s.z, dy = goal.y - s.y, flat = Math.hypot(dx, dz); if (flat < reach && Math.abs(dy) < 2) return;
  inp.yaw = Math.atan2(-dx, -dz); inp.mz = 1;
  if (G.now < (p.ai.hop ?? 0)) { inp.jump = true; inp.mx = p.ai.side; if (!p.flying) p.ground && (inp.jump = true); return; }
  const open = G.phys.clear({ x: s.x, y: s.y + 0.8, z: s.z }, { x: goal.x, y: goal.y + 1.6, z: goal.z });
  if (inp.canFly && (flat > 12 || dy > 1.5 || !open || p.flying)) {
    if (open) { inp.pitch = Math.atan2(dy + (flat > 8 ? 1.5 : 0), flat); inp.jump = !p.flying && (flat > 12 || dy > 1.5); if (flat < reach * 0.8) { inp.mz = 0; inp.down = dy < 0; inp.jump = dy > 0.5; } } else { // над дахами і вниз
      const top = Math.max(34, goal.y + 6); if (s.y < top - 1 && flat > 3) { inp.jump = true; inp.mz = s.y > goal.y + 12 ? 1 : 0.15; } else inp.pitch = flat < 6 ? -1.2 : 0;
      if (flat < 4) { inp.mz = 0; inp.jump = dy > 0; inp.down = dy < 0; }
    }
  } else if (!open && inp.canFly) inp.jump = true;
}
const weaponRange = (p) => p.c.near * ({ shotgun: 9, smg: 16, sniper: 40, rifle: 30, pistol: 18, beak: 1.5 })[p.guns[p.slot].id];
// в «Останньому голубі» кожен шукає лут там, де нікого немає і куди ніхто не летить
const crowded = (G, p, c) => { for (const q of G.p.values()) if (q !== p && !q.dead && (Math.hypot(q.s.x - c.x, q.s.z - c.z) < 16 || q.bot && q.ai.goal && Math.hypot(q.ai.goal.x - c.x, q.ai.goal.z - c.z) < 16)) return true; return false; };
const dist = (a, s) => Math.hypot(a.x - s.x, a.z - s.z) + Math.abs(a.y - s.y) * 0.4;
const nearest = (L, s) => { let b = null, d = 1e9; for (const f of L) { const e = Math.hypot(f.x - s.x, f.z - s.z); if (e < d) { d = e; b = f; } } return b; };
