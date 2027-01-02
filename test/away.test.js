import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { AWAY } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => new Game(new GameState(), { maxPlayers: 8, minutes: 15, bots: 0, seed: 11, classes: false, cats: false, rats: false, shaheds: false, ...o }), run = (g, s) => { for (let i = 0; i < s * 20; i++) g.tick(50); };
test('з відкритим меню не вбивають боти, звірі, шахеди, голод і зона', () => {
  const g = mk({ bots: 7, cats: true, rats: true, shaheds: true, people: true, level: 'hard' }), a = g.join('a'); run(g, 0.1); g.setAway(a, true); a.str = 0; a.hungry = true; for (let i = 0; i < 20 * 240; i++) { g.tick(50); assert.ok(!a.dead && a.hp === a.c.hp, 'поранено на ' + i / 20 + ' с'); } assert.equal(g.view(a).aw, 1);
  a.s.x = g.state.zone + 20; a.epoch++; g.setAway(a, false); g.setAway(a, true); run(g, 20); assert.equal(a.hp, a.c.hp); g.setAway(a, false); run(g, 30); assert.ok(a.dead || a.hp < a.c.hp || a.s.deaths, 'після закриття все знову небезпечне'); g.dispose();
});
test('від живого суперника в меню не сховатися одразу', () => {
  const g = mk(), a = g.join('a'), b = g.join('b'); run(g, 3); g.hurt(a, 10, b, 'rifle'); g.setAway(a, true); g.tick(50); g.hurt(a, 10, b, 'rifle'); assert.equal(a.hp, 80); run(g, AWAY.fightMs / 1000 + 0.2); g.hurt(a, 10, b, 'rifle'); assert.equal(a.hp, 80); g.dispose();
});
test('хто в меню рухається, втрачає захист', () => {
  const g = mk(), a = g.join('a'); g.setAway(a, true); run(g, 3); assert.ok(a.safe); a.s.x += AWAY.drift + 1; g.tick(50); assert.ok(!a.safe && !a.away); g.dispose();
});
test('в «Останньому голубі» проти людей захист обмежений', () => {
  const g = mk({ mode: 'last' }), a = g.join('a'); g.join('b'); run(g, 6); assert.ok(g.live); g.setAway(a, true); run(g, AWAY.lastMs / 1000 - 1); assert.ok(a.safe); run(g, 2); assert.ok(!a.safe); g.dispose();
});
