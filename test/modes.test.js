import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { VoiceRelay as Voice } from '../server/voice.js';
import { F, RULES, LAST, lastZone, WEAPON_IDS } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => { const log = []; const g = new Game(new GameState(), { maxPlayers: 8, minutes: 5, bots: 0, seed: 11, shaheds: false, classes: false, cats: false, ...o }, { emit: (t, m) => log.push([t, m]), tell: (id, t, m) => log.push([t, m, id]) }); g.log = log; return g; };
const run = (g, ms) => { for (let t = 0; t < ms; t += 50) g.tick(50); };
const put = (g, p, x, y, z) => { g.place(p, x, y, z); p.prot = 0; p.air = false; p.speed = 0; p.hist = []; };
const face = (g, a, b) => { const s = g.world.spawns.find((q) => q.y < 0); put(g, a, s.x, s.y, s.z - 1.5); put(g, b, s.x, s.y, s.z + 1.5); };
const at = (a, b) => [b.s.x - a.s.x, b.s.y + 0.55 - (a.s.y + 1), b.s.z - a.s.z];
const shootAt = (g, a, b, n = 12) => { for (let i = 0; i < n; i++) { a.next = 0; a.bloom = 0; a.reload = 0; a.guns[a.slot].mag = 9; g.fire(a, at(a, b)); } };

test('команди: люди порівну, боти заповнюють меншу', () => {
  const g = mk({ mode: 'team', bots: 5 }), P = ['a', 'b', 'c', 'd'].map((n) => g.join(n)); assert.equal(g.count(1, true), 2); assert.equal(g.count(2, true), 2); assert.ok(Math.abs(g.count(1) - g.count(2)) <= 1);
  for (const p of P.filter((p) => p.s.team === 1)) g.leave(p.id); assert.ok(Math.abs(g.count(1) - g.count(2)) <= 1, `${g.count(1)}:${g.count(2)}`); g.dispose();
});
test('команди: своїх не раниш, чужих раниш, рахунок спільний', () => {
  const g = mk({ mode: 'team' }), a = g.join('a'), b = g.join('b'), c = g.join('c'); a.s.team = 1; b.s.team = 1; c.s.team = 2; put(g, c, 40, 40, 40); face(g, a, b);
  shootAt(g, a, b); g.hurt(b, 60, a, 'melee'); assert.equal(b.hp, 100); put(g, b, -40, 40, -40); face(g, a, c); shootAt(g, a, c, 30); assert.ok(c.dead); assert.equal(g.state.scoreA, 1); assert.equal(g.state.scoreB, 0);
  g.endRound(); assert.equal(g.state.win, '1'); run(g, RULES.endMs + 200); assert.equal(g.state.scoreA, 0); g.dispose();
});
test('команди: куля летить крізь свого у ворога', () => {
  const g = mk({ mode: 'team' }), a = g.join('a'), b = g.join('b'), c = g.join('c'); a.s.team = b.s.team = 1; c.s.team = 2; face(g, a, c); put(g, b, a.s.x, a.s.y, (a.s.z + c.s.z) / 2); shootAt(g, a, c, 5); assert.ok(c.hp < 100 && b.hp === 100); g.dispose();
});
test('команди: перейти можна, лише коли не ламає рівновагу', () => {
  const g = mk({ mode: 'team' }), a = g.join('a'), b = g.join('b'); assert.notEqual(a.s.team, b.s.team); assert.equal(g.switchTeam(a), false); g.join('c'); g.syncBots(); const big = [...g.p.values()].find((p) => g.count(p.s.team) === 2); assert.equal(g.switchTeam(big), true); g.dispose();
});
test('голос у командному режимі чують лише свої', () => {
  const got = [], C = ['a', 'b', 'c'].map((id) => ({ sessionId: id, sendBytes: () => got.push(id), send: () => got.push(id) })), v = new Voice(); assert.equal(typeof v.relay, 'function'); v.relay('a', new Uint8Array(60), C, 1000, (id) => id === 'b'); assert.ok(!got.includes('c') && !got.includes('a')); 
});
test('останній голуб: сам — розминка, удвох — відлік і раунд без зброї', () => {
  const g = mk({ mode: 'last' }), a = g.join('a'); run(g, 3000); assert.equal(g.live, false); assert.equal(g.state.startAt, 0); a.prot = 0; g.hurt(a, 999, null, 'zone'); run(g, RULES.respawnMs + 200); assert.ok(!a.dead, 'на розминці перероджуєшся');
  g.join('b'); run(g, 200); assert.ok(g.state.startAt > 0); run(g, LAST.soonMs + 200); assert.ok(g.live); g.hurt(a, 50, g.p.get('b'), 'melee'); assert.ok(a.hp >= 100, 'перемир’я'); assert.deepEqual(a.guns.map((q) => q?.id ?? null), ['beak', null, null]); g.dispose();
});
test('останній голуб: загинув — вибув, вижив — переміг, далі новий раунд', () => {
  const g = mk({ mode: 'last' }), [a, b, c] = ['a', 'b', 'c'].map((n) => g.join(n)); run(g, LAST.soonMs + 300 + LAST.peaceMs); for (const p of [a, b, c]) p.prot = 0; g.hurt(b, 999, a, 'pistol'); run(g, RULES.respawnMs + 1000); assert.ok(b.dead); assert.equal(b.s.place, 3); assert.equal(g.state.phase, 'play');
  c.prot = 0; g.hurt(c, 999, a, 'pistol'); g.tick(50); assert.equal(g.state.phase, 'end'); assert.equal(g.state.win, 'a'); assert.equal(a.s.wins, 1); assert.equal(c.s.place, 2); assert.deepEqual(g.ranking().map((p) => p.id), ['a', 'c', 'b']);
  run(g, LAST.endMs + 200); assert.equal(g.state.phase, 'play'); assert.ok(g.live && !b.dead && !b.out && a.s.wins === 1 && a.s.place === 0); g.dispose();
});
test('останній голуб: запізнився — дивиться, наступного раунду грає', () => {
  const g = mk({ mode: 'last' }); g.join('a'); g.join('b'); run(g, LAST.soonMs + 300); const e = g.join('e'); assert.ok(!e.dead); run(g, LAST.lateMs + 200); const d = g.join('d'); assert.ok(d.dead && d.s.flags & F.GONE); for (const id of ['b', 'e']) { const p = g.p.get(id); p.prot = 0; g.hurt(p, 999, null, 'cat'); } run(g, 100); assert.equal(g.state.win, 'a'); run(g, LAST.endMs + 200); assert.ok(!d.dead && !(d.s.flags & F.GONE)); g.dispose();
});
test('останній голуб: перша схованка дає зброю, пістолет займає місце дзьоба', () => {
  const g = mk({ mode: 'last' }), a = g.join('a'); g.join('b'); run(g, LAST.soonMs + 300 + LAST.peaceMs);
  for (const c of g.world.containers.slice(0, 12)) { for (const id of [...g.state.items.keys()]) g.state.items.delete(id); a.guns = [{ id: 'beak', mods: 0, mag: 1 }, null, null]; a.slot = 0; g.open(a, c); const L = [...g.state.items.values()].filter((i) => i.type === 'weapon'); assert.ok(L.length >= 1); assert.ok(L.every((i) => WEAPON_IDS[i.sub] !== 'beak')); }
  const id = g.drop('weapon', a.s.x, a.s.y, a.s.z, { id: 'pistol', mods: 0, mag: 8 }), it = id ?? [...g.state.items.keys()].at(-1); a.next = 0; g.take(a, it); assert.equal(a.guns[0].id, 'pistol'); assert.ok(![...g.state.items.values()].some((i) => i.type === 'weapon' && WEAPON_IDS[i.sub] === 'beak')); g.dispose();
});
test('зона: стоїть, звужується, зникає, і раунд завжди має кінець', () => {
  assert.equal(lastZone(80, 0), 80); assert.equal(lastZone(80, LAST.holdMs), 80); assert.equal(Math.round(lastZone(80, LAST.shrinkMs)), LAST.small); assert.equal(lastZone(80, LAST.goneMs), 0); let was = 99; for (let t = 0; t < LAST.roundMs; t += 1000) { const z = lastZone(80, t); assert.ok(z <= was); was = z; }
  const g = mk({ mode: 'last' }), a = g.join('a'), b = g.join('b'); run(g, LAST.soonMs + 300 + LAST.peaceMs); for (let t = 0; t < LAST.roundMs + 1000 && g.state.phase === 'play'; t += 50) { a.hungry = b.hungry = false; g.tick(50); } assert.equal(g.state.phase, 'end'); assert.ok(g.state.win); g.dispose();
});
test('останній голуб: не годують, від голоду не гинеш, боти на кінець перемир’я не збиваються в купу', () => {
  const g = mk({ mode: 'last', bots: 8 }), me = g.join('a'); run(g, LAST.soonMs + 300); assert.ok(g.live); run(g, LAST.peaceMs - 300); assert.equal(g.state.feeds.length, 0); assert.equal(g.state.feedPhase, 'idle');
  const L = [...g.p.values()].filter((p) => !p.out); assert.ok(L.length >= 7); for (const p of L) assert.ok(L.filter((q) => Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y, q.s.z - p.s.z) < 12).length <= 2);
  assert.ok(!me.hungry && me.str - 0.75 * LAST.tire * (LAST.roundMs - LAST.peaceMs) / 1000 > 0, 'сил вистачає на раунд'); assert.ok(!g.log.some((l) => l[0] === 'feed')); g.dispose();
});
