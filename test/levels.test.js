import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { LEVELS, RAT, EXTRAS, hasPeople, canBeHuman } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => new Game(new GameState(), { maxPlayers: 8, minutes: 15, bots: 0, seed: 11, classes: false, cats: false, rats: false, shaheds: false, ...o });
const run = (g, s) => { for (let i = 0; i < s * 20; i++) g.tick(50); }, hunters = (g) => [...g.p.values()].filter((p) => p.folk);

test('кішок, щурів і шахедів вмикають окремо', () => {
  for (const k of ['cats', 'rats', 'shaheds']) { const g = mk({ [k]: true }), seen = { cats: 0, rats: 0, shaheds: 0 }; g.join('a'); for (let i = 0; i < 20 * 60; i++) { g.tick(50); for (const q in seen) seen[q] += g.state[q].size; } for (const q in seen) assert.equal(seen[q] > 0, q === k, `${k}: ${q}`); g.dispose(); }
});
test('люди в «Кожен за себе»: мисливець з’являється понад боти й полює', () => {
  const g = mk({ people: true, bots: 5 }); g.join('a'); assert.equal(hunters(g).length, 1); assert.equal([...g.p.values()].filter((p) => p.bot && !p.folk).length, 5); assert.ok(g.state.folk && hunters(g)[0].human && g.world.ladders.length);
  let hits = 0; const hurt = g.hurt.bind(g); g.hurt = (q, d, by, ...r) => { if (by?.folk && !q.human) hits++; return hurt(q, d, by, ...r); }; run(g, 90); assert.ok(hits > 0, 'мисливець нікого не зачепив за 90 с'); assert.ok(Number.isFinite(hunters(g)[0].s.x)); g.dispose();
});
test('живий гравець бере місце мисливця, зайвий стає голубом', () => {
  const g = mk({ people: true }); g.join('a'); g.join('b'); assert.equal(hunters(g).length, 1); const c = g.join('c', { side: 1 }); assert.ok(c.human); assert.deepEqual(hunters(g).map((p) => p.id), ['c']); assert.equal(g.join('d', { side: 1 }).human, null); g.leave('c'); assert.ok(hunters(g)[0].bot); g.dispose();
  const q = mk(); assert.equal(q.join('a', { side: 1, folk: true }).human, null); q.dispose(); // без дозволу кімнати людиною не стати
});
test('люди у «Зграя на зграю» нічиї, в «Останньому голубі» їх немає', () => {
  const g = mk({ people: true, mode: 'team', bots: 4 }); g.join('a'); const h = hunters(g)[0]; assert.equal(h.s.team, 0); assert.equal(g.switchTeam(h), false); const a = g.p.get('a'); h.prot = 0; g.kill(h, a, 'rifle'); assert.equal(a.s.team === 1 ? g.state.scoreA : g.state.scoreB, 3); run(g, 20); assert.equal(g.count(1) + g.count(2), 5); g.startRound(7); assert.equal(hunters(g).length, 1); g.dispose();
  const l = mk({ people: true, mode: 'last', bots: 3 }); l.join('a', { side: 1 }); assert.equal(hunters(l).length, 0); assert.equal(l.state.folk, false); l.dispose(); assert.ok(hasPeople('people', false) && !canBeHuman('team', true));
});
test('складність міняє шкоду від ботів і звірів, але не від живих гравців', () => {
  const D = {}; for (const level in LEVELS) { const g = mk({ level, maxPlayers: 4 }), a = g.join('a'), b = g.join('b'), z = g.join('z', {}, true), hit = (q, by, how) => { q.hp = 100; q.prot = 0; q.armor = 0; g.hurt(q, 20, by, how); return 100 - q.hp; }; D[level] = [hit(a, z, 'rifle'), hit(a, null, 'cat'), hit(a, null, 'shahed'), hit(a, b, 'rifle'), hit(z, a, 'rifle')]; assert.equal(a.meds, LEVELS[level].meds); g.dispose(); }
  assert.deepEqual(D.easy, [10, 10, 10, 20, 20]); assert.deepEqual(D.normal, [20, 20, 20, 20, 20]); assert.deepEqual(D.hard.map(Math.round), [27, 27, 27, 20, 20]);
});
test('складність міняє кількість щурів, голод і загоєння', () => {
  const n = {}, st = {}; for (const level in LEVELS) { const g = mk({ level, rats: true }), a = g.join('a'); n[level] = g.rats.want(); g.ratOn = false; a.hp = 50; a.hungry = true; run(g, 10); st[level] = a.str; if (level === 'easy') assert.ok(a.hp > 65); else assert.equal(a.hp, 50); g.dispose(); }
  assert.ok(n.easy < n.normal && n.normal < n.hard && n.hard <= RAT.max * 1.5); assert.ok(st.easy > st.normal && st.normal > st.hard); assert.deepEqual(Object.keys(EXTRAS), ['cats', 'rats', 'shaheds', 'people']);
});
