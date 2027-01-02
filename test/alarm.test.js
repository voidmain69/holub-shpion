// Боти під вогнем: помічають стрільця здалеку, кидають їжу, маневрують і відповідають
import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { F } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => { const shots = [], g = new Game(new GameState(), { maxPlayers: 4, minutes: 15, bots: 0, seed: 11, shaheds: false, cats: false, classes: false, ...o }, { emit: (t, m) => t === 'shot' && shots.push(m) }); g.shots = shots; return g; };
const put = (g, p, x, y, z) => { g.place(p, x, y, z); p.prot = 0; p.air = false; p.speed = 0; p.hist = []; };
// стрілець і бот на відкритій прямій за 60+ метрів, бот далі, ніж бачить сам
const far = (g) => { const a = g.join('a', {}), b = g.join('b', {}, true), S = g.world.spawns; for (const s of S) for (const q of S) { const d = Math.hypot(s.x - q.x, s.z - q.z); if (d > 55 && d < 80 && Math.max(Math.abs(q.x), Math.abs(q.z)) < g.state.zone - 12 && g.phys.clear({ x: s.x, y: s.y + 1, z: s.z }, { x: q.x, y: q.y + 0.8, z: q.z })) { put(g, a, s.x, s.y, s.z); put(g, b, q.x, q.y, q.z); return [a, b]; } } throw Error('немає прямої'); };
const run = (g, a, ms) => { const { x, y, z } = a.s; for (let t = 0; t < ms; t += 50) { a.hp = 100; a.prot = 0; g.tick(50); Object.assign(a.s, { x, y, z }); } };

test('влучили здалеку: бот тікає з лінії вогню, потім відстрілюється', () => {
  const g = mk(), [a, b] = far(g); b.guns[1] = { id: 'rifle', mods: 0, mag: 24 }; b.slot = 1; b.ammo = 200; b.hp = 1e4; b.c = { ...b.c, hp: 100 };
  run(g, a, 600); assert.notEqual(b.ai.foe, 'a', 'без пострілів за 55+ м не бачить'); const { x, z } = b.s;
  g.hurt(b, 10, a, 'rifle'); assert.equal(b.ai.by, 'a'); let moved = 0; for (let i = 0; i < 10; i++) { run(g, a, 200); if (!i) assert.equal(g.shots.length, 0, 'не стріляє тієї ж миті'); moved = Math.max(moved, Math.hypot(b.s.x - x, b.s.z - z)); }
  assert.ok(moved > 2, 'зсунувся на ' + moved); for (let i = 0; i < 80 && !g.shots.length; i++) { g.hurt(b, 1, a, 'rifle'); run(g, a, 500); } assert.ok(g.shots.some((s) => s.id === b.id), 'відповів'); g.dispose();
});
test('куля поруч і влучання в сусіда теж лякають, свій стрілець — ні', () => {
  const g = mk(), [a, b] = far(g), c = g.join('c', {}, true); put(g, c, b.s.x + 1.5, b.s.y, b.s.z); const d = [b.s.x - a.s.x, b.s.y + 0.6 - a.s.y - 1, b.s.z - a.s.z]; a.guns[1] = { id: 'rifle', mods: 0, mag: 24 }; a.slot = 1; for (let i = 0; i < 8; i++) { a.next = 0; a.bloom = 0; b.hp = c.hp = 100; assert.ok(g.fire(a, d)); } assert.equal(b.ai.by, 'a'); assert.equal(c.ai.by, 'a'); g.dispose();
  const t = mk({ mode: 'team' }), p = t.join('p', {}), q = t.join('q', {}, true); q.s.team = p.s.team; t.hurt(q, 5, p, 'rifle'); assert.equal(q.ai.by, undefined); t.dispose();
});
test('кинув їсти під вогнем, але наприкінці годування однаково їсть', () => {
  const g = mk(), [a, b] = far(g); g.state.feedAt = g.now; g.stepFeed(); g.state.feedAt = g.now; g.stepFeed(); const f = g.state.feeds[0]; b.ai.seat = 0; put(g, b, f.x, f.y, f.z + 3.6); b.fed = false; run(g, a, 300); assert.ok(b.flags & F.EAT, 'їсть');
  b.hp = 1e4; g.hurt(b, 5, a, 'rifle'); g.tick(50); assert.ok(!(b.flags & F.EAT), 'кинув'); g.state.feedAt = g.now + 25000; for (let i = 0; i < 24 && !b.fed; i++) { b.hp = 1e4; g.hurt(b, 1, a, 'rifle'); for (let k = 0; k < 40; k++) { a.prot = 0; g.tick(50); } } assert.ok(b.fed, 'поїв'); g.dispose();
});
