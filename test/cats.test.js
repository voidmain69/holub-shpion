import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics, rayCat } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { Nav } from '../server/cats.js'; import { F, FEED, CAT, CM, SHAHED, TROPHY, MELEE, BOMB } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => { const log = []; const g = new Game(new GameState(), { maxPlayers: 4, minutes: 15, bots: 0, seed: 11, shaheds: false, classes: false, ...o }, { emit: (t, m) => log.push([t, m]), tell: (id, t, m) => log.push([t, m, id]) }); g.log = log; return g; };
const put = (g, p, x, y, z) => { g.place(p, x, y, z); p.prot = 0; p.air = false; p.speed = 0; p.vx = p.vy = p.vz = 0; };
const calm = (g) => { g.cats.due = [1e12]; }, open = (g) => { const f = g.world.feeds.find((q) => g.cats.nav.line({ x: q.x, z: q.z - 5 }, { x: q.x, z: q.z + 5 })) ?? g.world.feeds[0]; return f; };

test('кішка вполює голуба, що стоїть; один удар — не більше чверті життя', () => {
  const g = mk(), a = g.join('a'); calm(g); const f = open(g); put(g, a, f.x, 0.02, f.z); a.s.yaw = 0; const c = g.cats.spawn(f.x, f.z + 7), modes = new Set(); let last = a.hp, worst = 0, first = 0;
  for (let t = 0; t < 40000 && !a.dead; t += 50) { a.prot = 0; g.tick(50); a.s.x = f.x; a.s.z = f.z; modes.add(c.s.mode); if (a.hp < last) { worst = Math.max(worst, last - a.hp); first ||= t; } last = a.hp; }
  assert.ok(a.dead, 'голуб живий: ' + a.hp); assert.ok(worst <= 25.5, 'удар ' + worst); for (const m of [CM.STALK, CM.READY, CM.JUMP]) assert.ok(modes.has(m), 'режим ' + m); assert.equal(g.log.find((l) => l[0] === 'kill')[1].how, 'cat'); assert.ok(first > 600); g.dispose();
});
test('під поглядом кішка завмирає, злетів — відчепилась', () => {
  const g = mk(), a = g.join('a'); calm(g); const f = open(g); put(g, a, f.x, 0.02, f.z); const c = g.cats.spawn(f.x, f.z + 9); let still = 0; for (let t = 0; t < 1500; t += 50) { a.prot = 0; a.s.yaw = Math.atan2(-(c.s.x - a.s.x), -(c.s.z - a.s.z)); const x = c.s.x, z = c.s.z; g.tick(50); if (c.do === 'stalk' && Math.hypot(c.s.x - x, c.s.z - z) < 0.01) still++; }
  assert.ok(still > 8, 'завмерла на ' + still); a.s.y = 14; a.air = true; a.flags = F.FLY; const hp = a.hp; for (let t = 0; t < 6000; t += 50) { a.s.y = 14; a.str = 100; g.tick(50); } assert.equal(a.hp, hp); assert.notEqual(c.target, 'a'); g.dispose();
});
test('кішку важко, але можна вбити: ухиляється, з неї падають її трофеї', () => {
  const g = mk(), a = g.join('a'); calm(g); const f = open(g); put(g, a, f.x, 0.02, f.z); const c = g.cats.spawn(f.x, f.z + 6), h = rayCat(c.s.x, c.s.y + 1.25, c.s.z + 9, 0, 0, -1, { x: c.s.x, y: c.s.y, z: c.s.z, yaw: Math.PI, mode: CM.WALK }); assert.ok(h.head);
  let n = 0, jumps = 0, was = 0; while (g.cats.list.has(c.id) && n++ < 90) { a.hp = 100; g.cats.hurt(c, 19, a); if (c.s.mode === CM.JUMP && was !== CM.JUMP) jumps++; was = c.s.mode; for (let i = 0; i < 4; i++) g.tick(50); }
  assert.ok(n >= CAT.hp / 19 - 1, 'пострілів ' + n); assert.ok(jumps >= 1); assert.ok(g.log.some((l) => l[0] === 'catdead' && l[1].by === 'a')); const types = [...[...g.state.items.values()].map((i) => i.type), ...g.log.filter((l) => l[0] === 'got').map((l) => l[1].type)]; for (const t of CAT.loot) assert.ok(types.includes(t), t); g.dispose();
});
test('кулі, дзьоб, підкат і бомба влучають у кішку', () => {
  const g = mk(), a = g.join('a'); calm(g); const f = open(g); put(g, a, f.x, 0.02, f.z); const c = g.cats.spawn(f.x, f.z + 4), hit = (fn) => { c.hp = CAT.hp; c.air = null; c.dodge = 1e12; c.s.x = f.x; c.s.z = f.z + 1.9; c.s.y = 0; c.s.mode = CM.WALK; c.hist = []; put(g, a, f.x, 0.02, f.z); a.s.yaw = Math.PI; fn(); return CAT.hp - c.hp; };
  assert.ok(hit(() => g.fire(a, [0, -0.15, 1])) >= 19); assert.equal(hit(() => g.melee(a)), MELEE.damage); a.claw = true; a.melee = 0; assert.ok(Math.abs(hit(() => g.melee(a)) - MELEE.damage * TROPHY.claw) < 0.01);
  assert.ok(hit(() => { g.bombs = [{ id: 1, by: 'a', x: c.s.x, y: 4, z: c.s.z, vx: 0, vy: -5, vz: 0, t: g.now }]; for (let i = 0; i < 20; i++) g.stepBombs(0.05); }) > BOMB.damage * 0.5); g.dispose();
});
test('трофеї: дев’яте життя рятує раз, боєголовка сильніша, мотор швидший', () => {
  const g = mk({ cats: false }), a = g.join('a'), b = g.join('b'), f = open(g), give = (t) => { g.drop(t, a.s.x, a.s.y, a.s.z); for (const [id, it] of g.state.items) if (it.type === t) g.grab(a, id, it); }; put(g, a, f.x, 0.02, f.z); put(g, b, f.x, 0.02, f.z + 6);
  give('life'); g.hurt(a, 500, b, 'pistol'); assert.ok(!a.dead && a.hp === TROPHY.lifeHp); assert.equal(b.s.kills, 0); a.prot = 0; g.hurt(a, 500, b, 'pistol'); assert.ok(a.dead); assert.equal(b.s.kills, 1); g.spawn(a); put(g, a, f.x, 0.02, f.z); a.str = 100;
  give('nuke'); assert.equal(g.view(a).nk, 1); b.hp = 100; b.prot = 0; g.bombs = []; a.s.yaw = Math.PI; a.bombCd = 0; g.bomb(a); assert.ok(g.bombs[0].big); assert.equal(a.nukes, 0); Object.assign(g.bombs[0], { x: b.s.x + 2, y: 2, z: b.s.z, vx: 0, vz: 0, vy: -5 }); for (let i = 0; i < 40; i++) g.stepBombs(0.05); assert.ok(b.dead); assert.equal(g.log.filter((l) => l[0] === 'kill').at(-1)[1].how, 'nuke');
  give('motor'); g.flags(a); assert.ok(a.s.flags & F.MOTOR); g.spawn(a); assert.ok(!a.motor && !a.life); g.dispose();
});
test('збитий шахед лишає свої трофеї й тримає 300 одиниць шкоди', () => {
  const g = mk({ shaheds: true, cats: false }), a = g.join('a'), d = g.sh.launch(); d.s.x = 5; d.s.z = 5; d.s.y = 45; g.sh.hurt(d, 290, a); assert.equal(g.sh.list.size, 1); assert.ok(d.hurt); g.sh.hurt(d, 20, a); assert.equal(g.sh.list.size, 0); const T = [...g.state.items.values()]; for (const t of SHAHED.loot) assert.ok(T.some((i) => i.type === t && i.y < 40), t); g.dispose();
});
test('кішки тримаються годівниці, не лізуть у стіни, їх небагато', () => {
  let near = 0, all = 0, bad = 0, stuck = 0, swipes = 0, ms = 0, n = 0, kills = 0; for (const seed of [3, 11]) {
    const g = mk({ maxPlayers: 8, bots: 8, seed }); g.join('me'); for (let t = 0; t < 230000; t += 50) { const q = performance.now(); g.tick(50); ms += performance.now() - q; n++; const me = g.p.get('me'); me.prot = g.now + 5000; me.str = 100; me.hungry = false; me.hp = 100; assert.ok(g.cats.list.size <= CAT.max);
      if (t % 2000 === 0) for (const c of g.cats.list.values()) { if (c.old && c.old.do === 'roam' && c.do === 'roam' && c.since === c.old.since && Math.hypot(c.s.x - c.old.x, c.s.z - c.old.z) < 0.5) stuck++; c.old = { do: c.do, since: c.since, x: c.s.x, z: c.s.z }; }
      if (t % 500 === 0) for (const c of g.cats.list.values()) { if (!c.air && c.s.y < 0.7 && !g.cats.nav.near(c.s.x, c.s.z, 1)) bad++; if (g.state.feedPhase === 'feed' && g.state.feedAt - g.now < 45000) { all++; if (g.state.feeds.some((f) => Math.hypot(f.x - c.s.x, f.z - c.s.z) < 24)) near++; } } }
    swipes += g.log.filter((l) => l[0] === 'claw').length; kills += g.log.filter((l) => l[0] === 'catdead').length; const k = g.log.filter((l) => l[0] === 'kill'); console.log({ seed, 'вбивств': k.length, 'від кішок': k.filter((l) => l[1].how === 'cat').length, трофеї: g.log.filter((l) => l[0] === 'got' && TROPHY.info[l[1].type]).length }); g.dispose(); }
  console.log({ 'біля годівниці': (near / all * 100).toFixed(0) + '%', ударів: swipes, 'кішок убито': kills, 'мс на такт': (ms / n).toFixed(2), bad, stuck }); assert.ok(stuck <= 1, 'застрягань ' + stuck); assert.ok(near / all > 0.3, `${near}/${all}`); assert.equal(bad, 0); assert.ok(swipes > 3);
});
test('гурт розлючує кішку: швидша, частіше б’є, дістає кількох', () => {
  const g = mk(), P = ['a', 'b', 'c'].map((n) => g.join(n)); calm(g); const f = open(g); const c = g.cats.spawn(f.x, f.z), hit = new Set(); P.forEach((p, i) => put(g, p, f.x + (i - 1) * 3, 0.02, f.z + 5)); g.cats.hurt(c, 10, P[0]); assert.ok(!g.cats.raging(c)); const slow = g.cats.cool(c); g.cats.hurt(c, 10, P[1]); assert.ok(g.cats.raging(c)); assert.ok(g.cats.cool(c) < slow); const h0 = c.hp; g.cats.hurt(c, 30, P[2]); assert.ok(Math.abs(h0 - c.hp - 15) < 0.01, 'утрьох шкода вдвічі менша');
  for (let t = 0; t < 12000; t += 50) { for (const p of P) { const h = p.hp; if (h < 100) { assert.ok(100 - h <= 25.5, 'удар ' + (100 - h)); hit.add(p.id); } p.hp = 100; p.prot = 0; } if (t % 400 === 0) for (const p of P) g.cats.hurt(c, 5, p); g.tick(50); }
  assert.ok(hit.size >= 2, 'дістала ' + hit.size); g.now += 6000; assert.ok(!g.cats.raging(c)); g.dispose();
});
test('шлях обходить будинки', () => { const g = mk({ cats: true }), N = new Nav(g.phys, g.world.half), s = g.world.spawns.filter((q) => q.y < 0); let ok = 0, t0 = performance.now(); for (let i = 1; i < s.length; i++) { const p = N.path(s[0], s[i], 20000); if (p) { ok++; let a = N.near(s[0].x, s[0].z); for (const q of p) { assert.ok(N.line(a, q)); a = q; } } } console.log('шляхів', ok, 'з', s.length - 1, 'мс', ((performance.now() - t0) / s.length).toFixed(1)); assert.ok(ok >= s.length - 2); g.dispose(); });
