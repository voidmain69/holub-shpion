import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics, stepBird } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { CLASSES, HEROES, PLAIN, RULES, CAT, F, weaponStats, spreadOf } from '../shared/config.js';
await initPhysics();
const mk = () => { const log = [], g = new Game(new GameState(), { maxPlayers: 8, minutes: 5, bots: 0, seed: 11, shaheds: false, cats: false }, { emit: (t, m) => log.push([t, m]), tell: (id, t, m) => log.push([t, m, id]) }); g.log = log; return g; };
const [SN, BO, AC, SA] = CLASSES;

test('у кожного героя є клас, і кожен клас у чомусь найкращий та в чомусь слабший', () => {
  assert.equal(CLASSES.length, HEROES.length); const good = { hp: 1, walk: 1, fly: 1, climb: 1, far: 1, dmg: 1, melee: 1, bombs: 1, spread: -1, air: -1, reload: -1, tire: -1, open: -1, bombMs: -1 };
  for (const c of CLASSES) { const d = Object.entries(good).map(([k, s]) => ({ v: (c[k] - PLAIN[k]) * s, top: CLASSES.every((o) => o === c || (c[k] - o[k]) * s > 0) })); assert.ok(d.some((q) => q.v > 0 && q.top), c.name + ' ні в чому не найкращий'); assert.ok(d.some((q) => q.v < 0), c.name + ' без слабкостей'); assert.ok(c.info && c.name); }
});
test('здоров’я, ліки й бомби — за класом', () => {
  const g = mk(); CLASSES.forEach((c, i) => { const p = g.join('p' + i, { hero: i }); assert.equal(p.hp, c.hp); assert.equal(g.view(p).mx, c.hp); p.hp = c.hp - 5; g.heal(p); g.now = p.heal; g.vitals(p, 0.001); assert.equal(p.hp, c.hp); g.heal(p); assert.ok(!p.heal, 'здоровий не лікується'); for (let k = 0; k < 60; k++) g.vitals(p, 1); assert.equal(p.bombs, c.bombs); }); g.dispose();
});
test('удар кішки не забирає більше чверті життя в жодного класу', () => { const g = mk(); CLASSES.forEach((c, i) => { const p = g.join('p' + i, { hero: i }); p.prot = 0; g.cats.claw({ id: 'x', s: { x: 0, z: 0 }, foes: new Map() }, p, CAT.damage); assert.ok(c.hp - p.hp <= c.hp / 4 + 0.01, c.name + ' ' + (c.hp - p.hp)); assert.ok(p.hp < c.hp); }); g.dispose(); });
test('швидкість: льотчик найшвидший у небі, диверсант на землі; сервер приймає рух кожного', () => {
  const g = mk(), sky = [], land = []; CLASSES.forEach((cls, i) => {
    const p = g.join('p' + i, { hero: i }), q = { x: -150, y: 55, z: 0, vx: 0, vy: 0, vz: 0, ground: false, flying: true }; let bad = 0; g.place(p, q.x, q.y, q.z); const h = g.phys; g.log.length = 0;
    for (let k = 0; k < 60; k++) { stepBird(q, { cls, mx: 0, mz: 1, yaw: -Math.PI / 2, pitch: 0.1, run: true, canFly: true, jump: true }, 0.05, h); g.now += 50; if (Math.abs(q.x) < g.world.half) g.onMove(p, [p.epoch, q.x, q.y, q.z, 0, 0, 0, F.FLY | F.RUN]); } bad = g.log.filter((l) => l[0] === 'fix' && Math.abs(l[1].x) < g.world.half).length; assert.equal(bad, 0, cls.name); sky.push(Math.hypot(q.vx, q.vz));
    const s = g.world.spawns.find((w) => w.y < 0), w = { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, ground: true, flying: false }; let top = 0; for (let a = 0; a < 8; a++) { Object.assign(w, { x: s.x, y: s.y, z: s.z, vx: 0, vz: 0, ground: true }); for (let k = 0; k < 8; k++) { stepBird(w, { cls, mx: 0, mz: 1, yaw: a * 0.785, pitch: 0, run: true }, 0.05, h); top = Math.max(top, Math.hypot(w.vx, w.vz)); } } land.push(top);
  }); assert.equal(sky.indexOf(Math.max(...sky)), 2); assert.equal(sky.indexOf(Math.min(...sky)), 0); assert.equal(land.indexOf(Math.max(...land)), 3); g.dispose();
});
test('влучність: снайпер найкращий із землі, льотчик у польоті; здалеку снайпер б’є на повну', () => {
  const sp = (c, o) => spreadOf(weaponStats('rifle', 0, c), o); for (const c of [BO, AC, SA]) assert.ok(sp(SN, { aim: true }) < sp(c, { aim: true })); for (const c of [SN, BO, SA]) assert.ok(sp(AC, { air: true }) < sp(c, { air: true })); assert.equal(weaponStats('rifle', 0, SN).far, 1); assert.ok(sp(AC, { air: true }) > sp(BO, { aim: true }) * 2, 'з польоту все одно гірше, ніж із землі');
});
test('диверсант швидше перезаряджає й обшукує', () => { const g = mk(), a = g.join('a', { hero: 3 }), b = g.join('b', { hero: 0 }), c = g.world.containers.find((q) => q.y < 1); for (const p of [a, b]) { p.s.x = c.x + 1; p.s.y = c.y; p.s.z = c.z; g.startUse(p, c.id); p.gun.mag = 1; g.reload(p); } assert.ok(a.use.t < b.use.t); assert.equal(a.use.t - g.now, RULES.openMs * SA.open); assert.ok(a.reload < b.reload); g.dispose(); });
