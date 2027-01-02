// Прості боти: їдять під час годування, шукають лут, сідають і стріляють, у повітрі б'ють дзьобом і бомбами.
import { BIRD, F, isLow, isTrophy, FEED, SHAHED, WEAPONS, MODS, hasMod, weaponStats } from '../shared/config.js';
import { stepBird } from '../shared/physics.js';
const chest = (q) => (q.human ? 2.1 * q.human.size : isLow(q.flags) ? 0.5 : 0.8);

export const BOT_NAMES = ['Буркун', 'Сизар', 'Агент Крихта', 'Пан Туркіт', 'Дядько Гуль', 'Перчик', 'Тітка Галка', 'Шифрований', 'Насінник', 'Капітан Дах', 'Подвійне Крило', 'Тихоліт'];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Під вогнем. Бот одразу відчуває, звідки б'ють, але самого стрільця помічає за мить; глушник ховає довше.
const ALARM = { ms: 7000, dodgeMs: 900, near: 12, whizz: 2.5, urgentMs: 30000 };
export function alarm(G, p, by, silent = false) {
  const a = p.ai, now = G.now; if (!p.bot || p.dead || G.peace || by === p || !by?.s || G.ally(p, by)) return;
  if (a.by !== by.id || now > a.byAt + ALARM.ms) { a.by = by.id; a.know = now + (500 + Math.random() * 600 + (silent ? 900 : 0)) * G.lv.react; a.brave = Math.random() < 0.6; a.hide = null; a.hideT = 0; }
  a.byAt = now; a.from = { x: by.s.x, y: by.s.y, z: by.s.z };
}
// Постріл чують і ті, кого не зачепило: куля просвистіла поруч або влучила в сусіда.
export function heard(G, by, o, ends, victims, silent) {
  for (const p of G.p.values()) {
    if (!p.bot || p.dead || p === by || victims.has(p)) continue;
    let hot = false; for (const q of victims.keys()) if (Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y, q.s.z - p.s.z) < (silent ? ALARM.near / 2 : ALARM.near)) hot = true;
    for (const e of ends) { if (hot) break; const x = e[0] - o.x, y = e[1] - o.y, z = e[2] - o.z, k = Math.max(0, Math.min(1, ((p.s.x - o.x) * x + (p.s.y + 0.7 - o.y) * y + (p.s.z - o.z) * z) / (x * x + y * y + z * z || 1))); hot = Math.hypot(o.x + x * k - p.s.x, o.y + y * k - p.s.y - 0.7, o.z + z * k - p.s.z) < ALARM.whizz; }
    if (hot) alarm(G, p, by, silent);
  }
}
// найближче місце, куди можна добігти і де стрілець не бачить
function shelter(G, s, from) {
  const eye = { x: from.x, y: from.y + BIRD.eye, z: from.z }, me = { x: s.x, y: s.y + 0.8, z: s.z }, t = Math.random() * 6.28;
  for (const r of [4, 8, 13]) for (let i = 0; i < 8; i++) { const q = { x: s.x + Math.sin(t + i * 0.785) * r, y: s.y, z: s.z + Math.cos(t + i * 0.785) * r }, top = { ...q, y: q.y + 0.8 }; if (Math.max(Math.abs(q.x), Math.abs(q.z)) < G.state.zone - 6 && !G.phys.clear(eye, top) && G.phys.clear(me, top)) return q; }
  return null;
}

export function think(G, p, dt) {
  const s = p.s, a = p.ai, now = G.now, eye = { x: s.x, y: s.y + BIRD.eye, z: s.z };
  const inp = { cls: p.c, mx: 0, mz: 0, yaw: s.yaw, pitch: 0, jump: false, down: false, run: false, canFly: p.str > 0, slow: false };
  p.flags = 0;

  const by = a.by && now < a.byAt + ALARM.ms ? G.p.get(a.by) : null, threat = by && !by.dead && !G.ally(p, by) ? by : null, known = threat && now > a.know;
  if (known && !a.spotted) a.look = 0; a.spotted = !!known; // щойно зрозумів, хто стріляє, — дивиться туди
  if (now > (a.look ?? 0)) { // шукаємо найближчого видимого ворога
    a.look = now + 250 + Math.random() * 200; let best = null, bd = G.mode === 'last' ? 36 : 48; // перемир'я — час на лут
    for (const q of G.p.values()) { if (G.peace || q === p || q.dead || q.prot > now || G.ally(p, q)) continue; const d = Math.hypot(q.s.x - s.x, q.s.y - s.y, q.s.z - s.z); if (d < bd && G.phys.clear(eye, { x: q.s.x, y: q.s.y + chest(q), z: q.s.z })) { bd = d; best = q; } }
    for (const c of G.cats.list.values()) { const d = Math.hypot(c.s.x - s.x, c.s.y - s.y, c.s.z - s.z); if (d < Math.min(bd, 26) && G.phys.clear(eye, { x: c.s.x, y: c.s.y + 0.7, z: c.s.z })) { bd = d; best = c; } }
    a.sees = !!known && threat.prot <= now && G.phys.clear(eye, { x: threat.s.x, y: threat.s.y + chest(threat), z: threat.s.z });
    if (a.sees) { a.from = { x: threat.s.x, y: threat.s.y, z: threat.s.z }; if (!best || bd > 12) { best = threat; bd = Math.hypot(threat.s.x - s.x, threat.s.y - s.y, threat.s.z - s.z); } }
    for (const r of G.rats.list.values()) { const d = Math.hypot(r.s.x - s.x, r.s.y - s.y, r.s.z - s.z); if (d < Math.min(bd, 9) && G.phys.clear(eye, { x: r.s.x, y: r.s.y + 0.4, z: r.s.z })) { bd = d; best = r; } }
    if (best && p.guns[p.slot].id === 'beak' && bd > 7) best = null; // без зброї спершу шукає лут
    if (best && a.foe !== best.id) a.react = now + ((best === threat ? 150 : 650) + Math.random() * (best === threat ? 250 : 700)) * G.lv.react; a.foe = best?.id ?? null;
  }
  const feed = G.state.feedPhase !== 'idle' && !p.fed && !p.exempt ? nearest(G.state.feeds, s) : null;
  const foe = a.foe && (G.p.get(a.foe) ?? G.cats.list.get(a.foe) ?? G.rats.list.get(a.foe)); let goal = null, reach = 1.5;
  if (feed && !(foe && p.str > 60 && G.state.feedAt - now > 30000 && G.state.feedPhase === 'feed')) { a.seat ??= Math.random() * 6.28; goal = { x: feed.x + Math.sin(a.seat) * 3.6, y: feed.y, z: feed.z + Math.cos(a.seat) * 3.6 }; reach = 1.6; if (G.state.feedPhase === 'feed' && !p.air && G.nearFeed(p)) { p.flags |= F.EAT; goal = null; } if (foe?.rat && p.hp < p.c.hp * 0.8 && G.state.feedPhase === 'feed' && Math.hypot(foe.s.x - s.x, foe.s.z - s.z) < 4) { p.flags &= ~F.EAT; goal = null; } }
  else if (!foe || foe.dead || foe.rat && Math.hypot(foe.s.x - s.x, foe.s.z - s.z) > 5) {
    if (!a.goal || now > a.until || G.state.empty.has('' + a.goal.id)) { const z = G.state.zone - 6, L = G.world.containers.filter((c) => Math.abs(c.x) < z && Math.abs(c.z) < z && !G.state.empty.has('' + c.id) && !(G.live && crowded(G, p, c))).sort((q, w) => dist(q, s) - dist(w, s)); a.goal = L[Math.floor(Math.random() * Math.min(5, L.length))] ?? null; a.until = now + 25000; }
    goal = a.goal; reach = 3.6;
    if (goal && G.canOpen(p, goal)) { if (!p.use) G.startUse(p, goal.id); goal = null; }
  }
  for (const [id, it] of G.state.items) if (it.type === 'weapon' && (!p.guns[2] || p.guns[0].id === 'beak' && it.sub === 0) && Math.hypot(it.x - s.x, it.y - s.y, it.z - s.z) < 4) { G.take(p, id); break; }
  if (p.hp < p.c.hp * 0.45 && p.meds) G.heal(p);
  if (p.parts >= 3 && now > (a.tune ?? 0)) { a.tune = now + 3000; const k = Object.keys(MODS), m = k[Math.floor(Math.random() * k.length)]; if (!Object.keys(MODS).some((o) => MODS[o].slot === MODS[m].slot && hasMod(p.guns[p.slot].mods, o))) G.tune(p, p.slot, m); }

  if (!goal && !(p.flags & F.EAT) || goal === a.goal) for (const it of G.state.items.values()) if (isTrophy(it.type) && Math.hypot(it.x - s.x, it.z - s.z) < 40 && !p[it.type]) { goal = it; reach = 1; break; } // трофей лежить — беремо
  // зерна лишилося мало — їсть і під кулями, лише відскакує після влучання
  if (G.folk && !goal && !foe && (p.str < 60 || p.hungry)) { const z = G.people.zones.find((q) => q.kind === 1 && Math.hypot(q.s.x - s.x, q.s.z - s.z) < 45); if (z) { if (!p.air && G.people.bait(p)) p.flags |= F.EAT; else { goal = z.s; reach = z.s.r * 0.6; } } } // приманка
  const urgent = p.str < 20 || feed && G.state.feedPhase === 'feed' && G.state.feedAt - now < ALARM.urgentMs; let dodge = false, land = false;
  if (threat && (!urgent || now < a.byAt + ALARM.dodgeMs)) {
    p.flags &= ~F.EAT; goal = null; p.use = null; const f = a.from, d = Math.hypot(f.x - s.x, f.y - s.y, f.z - s.z), g = p.guns[p.slot], reach1 = g.id === 'beak' ? 0 : Math.min(85, weaponStats(g.id, g.mods, p.c).range * 0.8);
    const fit = p.hp > p.c.hp * 0.5 && p.str > 35, near1 = Math.max(6, p.air ? Math.min(14, weaponRange(p)) : weaponRange(p) * 1.15); // у повітрі зближується до кінця: сісти на півдорозі — загубити його за будинком
    if (known && !urgent && d > near1 && fit && a.brave) { goal = f; reach = near1 * 0.8; inp.run = p.str > 50; dodge = true; } // летить на стрільця
    else if (!urgent && (!known || !a.sees || !fit || d > reach1)) { // ховається
      if (now > a.hideT) { a.hideT = now + 1500; if (known && !a.sees && Math.random() < 0.3) a.brave = true; if (!a.hide || G.phys.clear({ x: f.x, y: f.y + BIRD.eye, z: f.z }, { ...a.hide, y: a.hide.y + 0.8 })) a.hide = shelter(G, s, f); }
      if (a.hide) { goal = a.hide; reach = 1.2; inp.run = true; if (p.hp < p.c.hp * 0.75 && p.meds && Math.hypot(goal.x - s.x, goal.z - s.z) < 2) G.heal(p); } else dodge = true;
    } else { dodge = true; land = p.air && known && a.sees && d <= reach1; } // бачить і дістає — сідає й відстрілюється з лап
  }
  for (const c of G.cats.list.values()) if (Math.hypot(c.s.x - s.x, c.s.y - s.y, c.s.z - s.z) < 6 && !p.air && p.str > 5 && (p.hp < 70 || !(p.flags & F.EAT))) { inp.jump = true; p.flags &= ~F.EAT; goal = { x: s.x + (s.x - c.s.x) * 2, y: s.y + 7, z: s.z + (s.z - c.s.z) * 2 }; reach = 1; break; } // кішка поруч — вгору
  if (G.folk) for (const h of G.p.values()) if (h.human && !h.dead && Math.hypot(h.s.x - s.x, h.s.z - s.z) < Math.min(11, h.human.attack.reach ?? 4) + 2.5 + Math.min(4, (h.speed || 0) * 0.3) && Math.abs(h.s.y - s.y) < 8 && !G.ally(p, h) && p.str > 5) { if (G.now - (a.sawT ?? -9e9) > 700) a.alertT = G.now + 250 + Math.random() * 450; a.sawT = G.now; if (G.now < a.alertT) break; /* помічає не миттєво */ inp.jump = true; inp.run = p.str > 25; p.flags &= ~F.EAT; goal = { x: s.x + (s.x - h.s.x) * 3, y: h.s.y + 15, z: s.z + (s.z - h.s.z) * 3 }; reach = 1; break; } // людина поруч — угору й подалі
  for (const { s: d } of G.sh.list.values()) if (d.dive && Math.hypot(d.tx - s.x, d.ty - s.y, d.tz - s.z) < SHAHED.radius) { // тікаємо з місця удару
    const x = s.x - d.tx, z = s.z - d.tz, l = Math.hypot(x, z) || 1; goal = { x: s.x + x / l * 20, y: s.y, z: s.z + z / l * 20 }; reach = 1; inp.run = true; p.flags &= ~F.EAT; break;
  }
  if (goal) steer(G, p, goal, reach, inp);
  if (dodge) { // ламаний рух упоперек лінії вогню
    if (now > (a.zig ?? 0)) { a.zig = now + 350 + Math.random() * 550; a.zag = Math.random() < 0.7 ? -(a.zag ?? 1) : a.zag ?? 1; a.leap = Math.random() < 0.3; }
    if (!goal) { inp.yaw = Math.atan2(s.x - a.from.x, s.z - a.from.z); inp.mz = 0; inp.run = true; if (a.leap && p.ground) inp.jump = true; }
    if (now >= (a.hop ?? 0)) inp.mx = a.zag * (goal ? 0.8 : 1);
  }
  if (Math.max(Math.abs(s.x), Math.abs(s.z)) > G.state.zone - (G.live ? 5 : 2)) { steer(G, p, { x: s.x * 0.5, y: s.y, z: s.z * 0.5 }, 1, inp); }

  if (foe && !foe.dead && !(p.flags & F.EAT)) {
    const dx = foe.s.x - s.x, dy = foe.s.y + (foe.human ? chest(foe) : foe.rat ? 0.25 : isLow(foe.flags) ? 0.4 : 0.6) - eye.y, dz = foe.s.z - s.z, d = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dx, -dz); s.yaw += wrap(yaw - s.yaw) * Math.min(1, dt * 8); s.pitch = Math.atan2(dy, flat);
    if (!goal && !(dodge && !p.air)) { inp.yaw = s.yaw; inp.pitch = s.pitch; const near = weaponRange(p); if (p.air) { inp.mz = d > 6 ? 1 : 0; if (d > 6 && flat < 40 && d > near) inp.run = false; if (d < near) inp.down = true; } else { if (now > (a.strafe ?? 0)) { a.strafe = now + 700 + Math.random() * 900; a.dir = Math.random() < 0.5 ? -1 : 1; } inp.mx = a.dir ?? 1; inp.mz = d > near ? 1 : d < 4 ? -0.6 : 0; if (d > near * 1.3 && p.str > 25) inp.jump = true; } }
    if (d < 2.9) G.melee(p);
    if (p.air && flat < 2.5 && dy < -3 && p.bombs) G.bomb(p);
    const best = p.guns.findIndex((g, i) => i && g && (g.mag > 0 || p.ammo >= WEAPONS[g.id].cost)); if (best > 0 && p.slot === 0) G.select(p, best); else if (p.slot && !p.guns[p.slot].mag && p.ammo < WEAPONS[p.guns[p.slot].id].cost) G.select(p, 0);
    const w = weaponStats(p.guns[p.slot].id, p.guns[p.slot].mods, p.c);
    if (now > a.react && d < (p.air ? (foe === threat ? 30 : 14) / p.c.air : foe === threat ? w.range * 0.8 : Math.min(48, w.range)) && Math.abs(wrap(yaw - s.yaw)) < 0.3 && now > (a.shot ?? 0)) { const e = (foe === threat && !p.air ? Math.max(0.045, 0.11 - (now - a.know) / 1000 * 0.015) : 0.13) * G.lv.aim; if (!p.air) p.flags |= F.AIM; if (G.fire(p, [dx / d + (Math.random() - 0.5) * e, dy / d + (Math.random() - 0.5) * e, dz / d + (Math.random() - 0.5) * e])) a.shot = now + (w.auto ? 190 : 420) * G.lv.pace + Math.random() * 260; }
  }
  if (land && !goal) { inp.down = true; inp.jump = false; inp.mz = 0; inp.pitch = 0; }
  const o = { x: s.x, y: s.y, z: s.z, vx: p.vx, vy: p.vy, vz: p.vz, ground: p.ground, flying: p.flying, airT: p.airT };
  stepBird(o, inp, dt, G.phys);
  p.stuck = goal && Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) < 0.04 ? (p.stuck || 0) + dt : 0; if (p.stuck > 0.6) { a.hop = now + 900; a.side = Math.random() < 0.5 ? 1 : -1; p.stuck = 0; } 
  Object.assign(p, { vx: o.vx, vy: o.vy, vz: o.vz, ground: o.ground, flying: o.flying, airT: o.airT, air: !o.ground, speed: Math.hypot(o.vx, o.vy, o.vz) });
  s.x = o.x; s.y = o.y; s.z = o.z; if (!foe || foe.dead || goal) s.yaw += wrap(inp.yaw - s.yaw) * Math.min(1, dt * 7); s.byaw = s.yaw; if (o.flying) p.flags |= F.FLY; if (inp.run) p.flags |= F.RUN;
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
