// Щури: набридають, але слабкі; живуть і на дахах; кішки їх ловлять
import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { F, RAT, RM, CAT, WEAPONS, CLASSES } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => { const log = [], g = new Game(new GameState(), { maxPlayers: 4, minutes: 15, bots: 0, seed: 11, shaheds: false, classes: false, ...o }, { emit: (t, m) => log.push([t, m]), tell: (id, t, m) => log.push([t, m, id]) }); g.log = log; return g; };
const put = (g, p, s) => { g.place(p, s.x, s.y, s.z); Object.assign(p, { prot: 0, air: false, speed: 0, vx: 0, vy: 0, vz: 0, flags: 0, str: 100 }); };
const calm = (g) => { g.rats.due = [1e12]; g.cats.due = [1e12]; g.rats.want = () => g.rats.list.size + 1; }, ground = (g) => { const f = g.world.feeds[0]; return { x: f.x, y: 0.02, z: f.z }; }, roof = (g) => g.world.spawns.find((s) => s.y > 5 && g.rats.inZone(s));
const near = (g, s, d = 5) => { for (let i = 0; i < 40; i++) { const a = i * 0.7, r = g.rats.open(s.x + Math.sin(a) * d, s.y, s.z + Math.cos(a) * d) != null && g.phys.clear({ x: s.x, y: s.y + 0.6, z: s.z }, { x: s.x + Math.sin(a) * d, y: s.y + 0.5, z: s.z + Math.cos(a) * d }) && g.rats.spawn(s.x + Math.sin(a) * d, s.y, s.z + Math.cos(a) * d); if (r) return r; } throw Error('немає місця'); };

for (const [name, where] of [['на землі', ground], ['на даху', roof]]) test(`щур ${name}: підбігає, кусає потроху, тікає`, () => {
  const g = mk(), a = g.join('a'), s = where(g); calm(g); put(g, a, s); const r = near(g, s), modes = new Set(); let worst = 0, last = 100; for (let t = 0; t < 60000; t += 50) { put(g, a, s); g.tick(50); modes.add(r.s.mode); worst = Math.max(worst, last - a.hp); last = a.hp; }
  const n = g.log.filter((l) => l[0] === 'bite').length; assert.ok(n >= 3 && n <= 60000 / RAT.calmMs + 1, 'укусів ' + n); assert.ok(worst <= RAT.damage + 0.01 && !a.dead); assert.ok(modes.has(RM.RUN) && modes.has(RM.BITE)); assert.ok(Math.abs(r.s.y - s.y) < 2, 'не впав: ' + r.s.y); g.dispose();
});
test('щура вбиває одна куля будь-якого пістолета, дзьоб, підкат і бомба', () => {
  assert.ok(Math.min(...CLASSES.map((c) => c.dmg)) * WEAPONS.pistol.dmg * 0.75 >= RAT.hp);
  for (const how of ['fire', 'melee', 'slide', 'bomb']) { const g = mk(), a = g.join('a'), s = ground(g); calm(g); put(g, a, s); const r = near(g, s, 3); r.s.x = s.x; r.s.z = s.z + 1.2; r.s.y = 0; r.hist = []; a.s.yaw = Math.PI;
    if (how === 'fire') g.fire(a, [0, 0.24 - 1.02, 1.2]); if (how === 'melee') g.melee(a); if (how === 'slide') { g.slide(a); a.flags |= F.SLIDE; a.vz = 10; g.tackle(a); } if (how === 'bomb') { g.bombs = [{ id: 1, by: 'a', x: r.s.x, y: 4, z: r.s.z + 1, vx: 0, vy: -5, vz: 0, t: g.now }]; for (let i = 0; i < 30; i++) g.stepBombs(0.05); }
    assert.equal(g.rats.list.size, 0, how); assert.ok(g.log.some((l) => l[0] === 'ratdead' && l[1].by === 'a')); assert.equal(a.s.kills, 0, 'рахунок лише за голубів'); g.dispose(); }
});
test('хто злетів, того щур не дістає; укус не перериває обшуку', () => {
  const g = mk(), a = g.join('a'), s = ground(g); calm(g); near(g, s); for (let t = 0; t < 15000; t += 50) { put(g, a, { ...s, y: 6 }); a.air = true; g.tick(50); } assert.equal(a.hp, 100); a.use = { id: 0, t: 1e9 }; g.hurt(a, 3, null, 'rat'); assert.ok(a.use); g.dispose();
});
test('кішка ловить щура, щур від неї тікає', () => {
  let got = 0, fled = 0; for (let k = 0; k < 16; k++) { const g = mk(), a = g.join('a'), s = ground(g); calm(g); put(g, a, { x: s.x, y: 40, z: s.z }); const c = g.cats.spawn(s.x, s.z), r = near(g, { x: c.s.x, y: c.s.y, z: c.s.z }, 7); for (let t = 0; t < 15000 && g.rats.list.size; t += 50) { put(g, a, { x: s.x, y: 40, z: s.z }); a.air = true; g.tick(50); if (r.do === 'flee') fled++; } if (g.log.some((l) => l[0] === 'ratdead' && l[1].cat === c.id)) got++; g.dispose(); }
  assert.ok(got >= 1, 'спіймала ' + got + ' з 16'); assert.ok(fled > 0);
});
test('щурів небагато, половина на дахах, у стінах і в повітрі їх немає', () => {
  const g = mk({ maxPlayers: 8, bots: 7, seed: 5, cats: true }); g.join('me'); let n = 0, high = 0, float = 0; for (let t = 0; t < 120000; t += 50) { const me = g.p.get('me'); me.hp = 100; g.tick(50); assert.ok(g.rats.list.size <= RAT.max); if (t % 1000 === 0) for (const r of g.rats.list.values()) { n++; if (r.s.y > 2) high++; if (r.s.y - g.phys.floor(r.s.x, r.s.y + 0.3, r.s.z) > 0.5) float++; } }
  assert.ok(high / n > 0.25 && high / n < 0.85, `на дахах ${high}/${n}`); assert.ok(float / n < 0.02, `у повітрі ${float}/${n}`); assert.equal(g.state.rats.size, g.rats.list.size); g.dispose();
});
