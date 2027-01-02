import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { F } from '../shared/config.js';
await initPhysics();
test('сили скінчились у повітрі: падати можна, набирати висоту — ні', () => {
  const g = new Game(new GameState(), { maxPlayers: 4, minutes: 15, bots: 0, seed: 11, classes: false, cats: false, shaheds: false }), a = g.join('a'), go = (y) => { g.now += 50; g.onMove(a, [a.epoch, a.s.x, y, a.s.z, 0, 0, 0, F.FLY]); };
  g.place(a, 0, 40, 0); a.safeY = 0; a.str = 50; go(40); a.str = 0; const e = a.epoch; let y = 40; while (y > 20) go((y -= 0.3)); assert.equal(a.epoch, e, 'сервер повернув голуба в повітря'); assert.ok(Math.abs(a.s.y - y) < 0.01);
  const low = a.s.y; for (let i = 0; i < 20 && a.epoch === e; i++) go(a.s.y + 0.4); assert.notEqual(a.epoch, e); assert.ok(a.s.y < low + 3.3); g.dispose();
});
