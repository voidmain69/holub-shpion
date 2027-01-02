import test from 'node:test'; import assert from 'node:assert/strict';
import { initPhysics, stepBird, startSlide, rayBird } from '../shared/physics.js'; import { Game } from '../server/game.js'; import { GameState } from '../server/state.js'; import { F, FEED, RULES, SHAHED, SLIDE, BOOST, weaponStats, spreadOf } from '../shared/config.js';
await initPhysics();
const mk = (o = {}) => { const log = []; const g = new Game(new GameState(), { maxPlayers: 4, minutes: 5, bots: 0, seed: 11, shaheds: false, classes: false, cats: false, ...o }, { emit: (t, m) => log.push([t, m]), tell: (id, t, m) => log.push([t, m, id]) }); g.log = log; return g; };
const run = (g, ms) => { for (let t = 0; t < ms; t += 50) g.tick(50); };
const put = (g, p, x, y, z) => { g.place(p, x, y, z); p.prot = 0; p.air = false; p.speed = 0; };
const duel = (g) => { const a = g.join('a', { name: 'A' }), b = g.join('b', { name: 'B' }), s = g.world.spawns.find((q) => q.y < 0); put(g, a, s.x, s.y, s.z); put(g, b, s.x, s.y, s.z); a.s.z -= 3; b.s.z += 3; b.hist = []; a.hist = []; return [a, b]; };
const at = (a, b) => [b.s.x - a.s.x, b.s.y + 0.55 - (a.s.y + 1), b.s.z - a.s.z];

test('вбивство зараховується, голуб перероджується', () => {
  const g = mk(), [a, b] = duel(g); let n = 0; while (!b.dead && n++ < 200) { g.fire(a, at(a, b)); g.now += 210; if (a.reload) { g.now = a.reload; g.vitals(a, 0.001); } }
  assert.ok(b.dead); assert.equal(a.s.kills, 1); assert.equal(b.s.deaths, 1); run(g, RULES.respawnMs + 100); assert.ok(!b.dead && b.hp === 100); g.dispose();
});
test('темп стрільби обмежує сервер, магазин скінченний', () => { const g = mk(), [a] = duel(g); let n = 0; for (let i = 0; i < 50; i++) n += g.fire(a, [1, 1, 0]); assert.equal(n, 1); g.dispose(); });
test('у польоті влучань у рази менше', () => {
  const g = mk(), [a, b] = duel(g), shoot = (air) => { let h = 0; for (let i = 0; i < 400; i++) { b.hp = 1e9; a.guns[0].mag = 9; a.next = 0; a.bloom = 0; a.air = air; const e = g.log.length; g.fire(a, at(a, b)); if (g.log.slice(e).find((l) => l[0] === 'shot')[1].e[0][3] === 2) h++; } return h; };
  a.s.z -= 12; b.s.z += 12; a.s.y = b.s.y = 40; const ground = shoot(false), air = shoot(true); assert.ok(ground > air * 4, `${ground} проти ${air}`); g.dispose();
});
test('броня поглинає, бомба ранить у радіусі', () => {
  const g = mk(), [a, b] = duel(g); b.armor = 100; g.hurt(b, 50, a, 'pistol'); assert.equal(b.hp, 80); assert.equal(b.armor, 70);
  b.s.x = a.s.x; b.s.z = a.s.z + 1; a.s.y += 12; a.air = true; g.bomb(a); b.armor = 0; const h = b.hp; for (let i = 0; i < 60; i++) { g.now += 50; g.stepBombs(0.05); } assert.ok(b.hp < h - 30, 'hp ' + b.hp); g.dispose();
});
test('годування: хто поїв — ситий, хто ні — без сил, без польоту, гине', () => {
  const g = mk({ minutes: 15 }), a = g.join('a'), b = g.join('b'); run(g, FEED.firstMs + 200); assert.equal(g.state.feedPhase, 'feed'); assert.ok(g.state.feeds.length >= 1);
  const f = g.state.feeds[0]; for (let i = 0; i < 110; i++) { put(g, a, f.x + 3, 0.02, f.z); a.flags = F.EAT; g.tick(50); } assert.ok(a.fed && a.str > 95);
  const left = g.state.feedAt - g.now; assert.ok(left > 50000 && left < 60000, 'триває хвилину'); b.fed = b.exempt = false; run(g, left + 100); assert.ok(b.hungry && !a.hungry);
  run(g, 26000); assert.equal(b.str, 0); const d = b.s.deaths; run(g, 37000); assert.ok(b.s.deaths > d, 'помер від голоду'); assert.equal(a.s.deaths, 0); g.dispose();
});
test('лут: контейнер відкривається, порожніє і наповнюється знову', () => {
  const g = mk(), a = g.join('a'), c = g.world.containers.find((q) => q.type === 'dumpster'); put(g, a, c.x, c.y + 3.2, c.z); g.startUse(a, c.id); run(g, 1000); assert.ok(g.state.empty.has('' + c.id)); assert.ok(g.state.items.size + g.log.filter((l) => l[0] === 'got').length >= 2);
  run(g, 1.4 * RULES.refillMs); assert.ok(!g.state.empty.has('' + c.id)); g.dispose();
});
test('тюнінг: ціна, слоти, захист від сміття', () => { const g = mk(), a = g.join('a'); a.parts = 7; assert.ok(g.tune(a, 0, 'silencer')); assert.ok(g.tune(a, 0, 'comp')); assert.ok(!g.tune(a, 0, 'gyro')); assert.ok(!g.tune(a, 0, '__proto__')); assert.ok(!g.tune(a, 9, 'laser')); assert.equal(a.parts, 1); g.dispose(); });
test('чит-рух відхиляється: телепорт, крізь стіну, політ без сил, NaN', () => {
  const g = mk(), a = g.join('a'); run(g, 200); const m = (x, y, z) => g.onMove(a, [a.epoch, x, y, z, 0, 0, 0, 1]), { x, y, z } = a.s;
  m(x + 60, y, z); assert.equal(a.s.x, x); m(NaN, y, z); assert.equal(a.s.x, x); a.str = 0; g.now += 1000; m(x, y + 9, z); assert.ok(a.s.y < y + 1); a.str = 100; g.now += 1000; m(x, y + 2, z); assert.ok(Math.abs(a.s.y - y - 2) < 0.01); g.dispose();
});
test('раунд на час: перемагає той, хто більше вбив, далі новий раунд', () => {
  const g = mk(), a = g.join('a'), b = g.join('b'); b.s.kills = 3; a.s.kills = 1; g.now = g.state.endsAt - 100; run(g, 200); assert.equal(g.state.phase, 'end'); assert.equal(g.log.find((l) => l[0] === 'end')[1].rank[0], 'b'); const seed = g.state.seed; run(g, RULES.endMs + 100); assert.equal(g.state.phase, 'play'); assert.notEqual(g.state.seed, seed); assert.equal(b.s.kills, 0); g.dispose();
});
test('боти: грають, їдять і поступаються місцем людям; зона стежить за кількістю голубів', () => {
  const g = mk({ maxPlayers: 16, bots: 5 }); g.join('h'); assert.equal(g.p.size, 6); let maxStuck = 0; const t = performance.now(); run(g, 180000); const ms = performance.now() - t;
  const bots = [...g.p.values()].filter((p) => p.bot), k = bots.reduce((s, p) => s + p.s.kills, 0), opened = g.log.filter((l) => l[0] === 'open').length, fed = g.log.filter((l) => l[0] === 'fed').length;
  console.log({ kills: k, opened, fed, 'мс на такт': (ms / 3600).toFixed(2), zone: g.state.zone | 0 }); assert.ok(opened > 5 && fed >= 2 && k >= 1); assert.ok(g.state.zone < 110 && g.world.half === 170); assert.ok(ms / 3600 < 25);
  for (let i = 0; i < 13; i++) g.join('h' + i); assert.equal(g.p.size, 16); g.dispose();
});
test('шахед: прилітає, фіксує ціль, вибухає; поруч убиває, далі ранить, здалеку не чіпає', () => {
  const g = mk({ shaheds: true }), [a, b] = duel(g), c = g.join('c'), spot = { ...a.s.toJSON() }, still = () => { put(g, a, spot.x, spot.y, spot.z); put(g, b, spot.x, spot.y, spot.z + 10); put(g, c, spot.x, spot.y, spot.z + 40); for (const p of [a, b, c]) p.hp = Math.min(p.hp, 100); };
  still(); assert.equal(g.state.shaheds.size, 0); g.sh.next = g.now; run(g, 50); assert.equal(g.state.shaheds.size, 1); const d = [...g.sh.list.values()][0]; let dive = 0, ms = 0;
  while (g.sh.list.size && ms < 60000) { still(); d.target = 'a'; g.sh.step(0.05); g.now += 50; ms += 50; if (d.s.dive) { dive += 50; d.s.tx = spot.x; d.s.tz = spot.z; } }
  assert.equal(g.state.shaheds.size, 0); assert.ok(dive > 1200 && dive < 4000, 'час на втечу ' + dive); assert.ok(g.log.some((l) => l[0] === 'blast')); assert.ok(a.dead, 'поруч гине'); assert.ok(!b.dead && b.hp < 95, 'ранений ' + b.hp); assert.equal(c.hp, 100); assert.equal(g.log.find((l) => l[0] === 'kill')[1].how, 'shahed'); g.dispose();
});
test('шахед можна збити: вибух у повітрі, деталі стрільцю', () => {
  const g = mk({ shaheds: true }), a = g.join('a'); a.s.y = 40; a.hist = []; const d = g.sh.launch(); d.s.x = a.s.x; d.s.y = 60; d.s.z = a.s.z - 20; const parts = a.parts; let n = 0;
  while (g.sh.list.size && n++ < 60) { a.guns[0].mag = 9; a.next = 0; a.bloom = 0; a.air = false; g.fire(a, [0, d.s.y - a.s.y - 1, -20]); } assert.ok(n > 3 && n < 40, 'пострілів ' + n); assert.equal(a.parts, parts + SHAHED.parts); assert.ok(g.log.some((l) => l[0] === 'blast')); assert.equal(a.hp, 100); g.dispose();
});
test('шахедів небагато: за 5 хвилин одиниці, одночасно не більше двох', () => {
  const g = mk({ shaheds: true, maxPlayers: 16, minutes: 10 }); for (let i = 0; i < 9; i++) g.join('p' + i); let max = 0; for (let t = 0; t < 300000; t += 50) { g.tick(50); max = Math.max(max, g.state.shaheds.size); }
  const n = g.log.filter((l) => l[0] === 'shahed').length; assert.ok(n >= 6 && n <= 16, 'усього ' + n); assert.ok(max <= 2, 'разом ' + max); assert.ok(g.log.filter((l) => l[0] === 'blast').length >= n - 2); g.dispose();
});
test('шахед б’є на рівні цілі: коло видно тому, хто стоїть на даху', () => {
  const g = mk({ shaheds: true }), a = g.join('a'), roofs = g.world.spawns.filter((s) => s.y > 8); assert.ok(roofs.length > 3);
  for (const r of roofs) { put(g, a, r.x, r.y, r.z); a.dead = false; a.hp = 1e6; g.sh.clear(); const d = g.sh.launch(); d.s.x = r.x + 30; d.s.z = r.z; g.sh.move(d, 0.05); assert.ok(d.s.dive); assert.ok(Math.abs(d.s.ty - g.phys.floor(r.x, r.y + 0.6, r.z)) < 2 || Math.hypot(d.s.tx - r.x, d.s.tz - r.z) < 0.01, 'рівень ' + d.s.ty + ' проти ' + r.y); } g.dispose();
});
test('аптечка: береться на підході, понад запас лікує пораненого, здоровому лишається', () => {
  const g = mk(), a = g.join('a'); run(g, 100); const lay = () => { g.state.items.clear(); g.drop('med', a.s.x, a.s.y, a.s.z); return [...g.state.items.values()][0]; };
  let it = lay(); it.x = a.s.x + 1.9; it.y = a.s.y; it.z = a.s.z; g.autoPick(a); assert.equal(a.meds, 2); assert.equal(g.state.items.size, 0);
  a.meds = RULES.medsMax; a.hp = 100; it = lay(); it.x = a.s.x; it.z = a.s.z; g.autoPick(a); assert.equal(g.state.items.size, 1, 'здоровому нікуди');
  a.hp = 30; g.take(a, [...g.state.items.keys()][0]); assert.equal(a.hp, 30 + RULES.healHp); assert.equal(a.meds, RULES.medsMax); assert.equal(g.state.items.size, 0); g.dispose();
});
test('перезаряджання видно всім: прапорець є, поки міняється магазин', () => {
  const g = mk(), a = g.join('a'); run(g, 100); a.guns[0].mag = 1; g.reload(a); run(g, 50); assert.ok(a.s.flags & F.RELOAD); run(g, 1200); assert.ok(!(a.s.flags & F.RELOAD)); assert.equal(a.guns[0].mag, 12);
  a.guns[0].mag = 1; g.reload(a); g.kill(a, null, 'zone'); assert.equal(a.s.flags, F.DEAD); g.dispose();
});

test('голос: чують усі, крім мовця й тих, хто вимкнув чат; сміття й потік відкидаються', async () => {
  const { VoiceRelay, VOICE } = await import('../server/voice.js'), v = new VoiceRelay(), got = {}, C = ['aa', 'bb', 'cc', 'dd'].map((sessionId) => ({ sessionId, ref: { bufferedAmount: sessionId === 'dd' ? 1e6 : 0 }, sendBytes: (t, b) => (got[sessionId] ??= []).push(b) }));
  v.deaf.add('cc'); assert.equal(v.relay('aa', new Uint8Array([7, 8, 9]), C, 0), 1); assert.deepEqual([...got.bb[0]], [2, 97, 97, 7, 8, 9]); assert.equal(got.aa ?? got.cc ?? got.dd, undefined);
  assert.equal(v.relay('aa', new Uint8Array(VOICE.maxBytes + 1), C, 0), 0); assert.equal(v.relay('aa', 'текст', C, 0), 0);
  let n = 0; for (let i = 0; i < 200; i++) n += v.relay('bb', new Uint8Array(40), C, 100); assert.equal(n, VOICE.perSec); assert.equal(v.relay('bb', new Uint8Array(40), C, 1200), 1); v.leave('cc'); assert.equal(v.deaf.size, 0);
});
test('підкат: забирає сили, має паузу, ранить і підкидає один раз', () => {
  const g = mk(), [a, b] = duel(g); b.s.z = a.s.z + 1; a.vx = 0; a.vz = 15; a.ground = true; const st = a.str; assert.ok(g.slide(a)); assert.equal(a.str, st - SLIDE.cost); assert.ok(!g.slide(a), 'пауза');
  a.flags = F.SLIDE; g.tackle(a); g.tackle(a); assert.equal(b.hp, 100 - SLIDE.damage); const push = g.log.filter((l) => l[0] === 'push'); assert.equal(push.length, 1); assert.equal(push[0][2], 'b'); assert.ok(push[0][1].z > 5 && push[0][1].y > 0);
  g.now += SLIDE.cooldownMs + 100; a.str = SLIDE.cost - 1; assert.ok(!g.slide(a), 'без сил'); a.str = 100; a.air = true; assert.ok(!g.slide(a), 'у повітрі'); g.flags(a); assert.ok(!(a.s.flags & F.SLIDE), 'поза не вічна'); g.dispose();
});
test('підкат по землі: далі за біг, але скінченний, у стіну не заходить', () => {
  const g = mk(), run = (yaw, s, slide) => { const p = { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, ground: false, flying: false }, i = { mx: 0, mz: 0, yaw, pitch: 0 }; for (let k = 0; k < 30; k++) stepBird(p, i, 1 / 60, g.phys); if (slide) startSlide(p, i); let n = 0; const x = p.x, z = p.z; while (slide && p.slide > 0 && n++ < 200) { stepBird(p, i, 1 / 60, g.phys); assert.ok(g.phys.fits(p.x, p.y + 0.05, p.z), 'у стіні'); } return Math.hypot(p.x - x, p.z - z); };
  let best = 0; for (const s of g.world.spawns.slice(0, 40)) for (let a = 0; a < 6; a++) best = Math.max(best, run(a, s, true)); assert.ok(best > 7 && best < 13, 'довжина ' + best); g.dispose();
});
test('сидячи: у голову стоячого вже не влучити, постріли точніші, біг знімає позу', () => {
  const o = { x: 0, y: 0, z: 0 }; assert.ok(rayBird(0, 1.3, 5, 0, 0, -1, o)?.head); assert.equal(rayBird(0, 1.3, 5, 0, 0, -1, o, F.SIT), null); assert.ok(rayBird(0, 0.4, 5, 0, 0, -1, o, F.SIT));
  const s = weaponStats('rifle', 0); assert.ok(spreadOf(s, { sit: true }) < spreadOf(s, {}));
  const g = mk(), a = g.join('a'); run(g, 200); const go = (dx, f) => { g.now += 50; g.onMove(a, [a.epoch, a.s.x + dx, a.s.y, a.s.z, 0, 0, 0, f]); }; go(0, F.SIT); assert.ok(a.flags & F.SIT || a.air); for (let i = 0; i < 6; i++) go(i % 2 ? 0.5 : -0.5, F.SIT); assert.ok(!(a.flags & F.SIT)); g.dispose();
});
test('прискорювач: рідкісний, діє лише в польоті й лише кілька секунд', () => {
  const g = mk(), a = g.join('a'); run(g, 100); for (let i = 0; i < 3; i++) { g.drop('boost', a.s.x, a.s.y, a.s.z); const id = [...g.state.items.keys()].at(-1); if (id) g.take(a, id); } assert.equal(a.boosts, BOOST.max); assert.equal(g.view(a).bs, BOOST.max);
  assert.ok(!g.boost(a), 'на землі'); a.air = true; a.flags = F.FLY; assert.ok(g.boost(a)); assert.equal(a.boosts, BOOST.max - 1); assert.ok(!g.boost(a), 'не двічі'); g.flags(a); assert.ok(a.s.flags & F.BOOST);
  const fly = () => { put(g, a, 0, 55, 0); a.lastT = g.now; let ok = 0; for (let i = 0; i < 40; i++) { g.now += 50; const x = a.s.x; g.onMove(a, [a.epoch, x + (i < 20 ? 2.2 : -2.2), 55, 0, 0, 0, 0, F.FLY]); ok += a.s.x !== x; } return ok; };
  assert.equal(fly(), 40, 'швидкий політ дозволено'); g.now = a.boostT + 700; g.flags(a); assert.ok(!(a.s.flags & F.BOOST)); assert.ok(fly() < 40, 'без прискорювача — ні');
  let n = 0, all = 0; const w = g.drop.bind(g); g.drop = (t) => { all++; n += t === 'boost'; }; const C = g.world.containers; for (let i = 0; i < 6000; i++) g.open(a, C[i % C.length]); assert.ok(n > 0 && n / all < 0.05, 'частка ' + n / all); console.log('прискорювач:', (n / 6000 * 100).toFixed(1) + '% схованок'); g.dispose();
});
test('клавіші: зміна, обмін зайнятих, заборонені, збереження й сміття у сховищі', async () => {
  const { Keymap } = await import('../client/src/keys.js'), mem = (v) => ({ v, getItem() { return this.v ?? null; }, setItem(k, x) { this.v = x; } }), s = mem(), k = new Keymap(s); let n = 0; k.watch(() => n++);
  assert.equal(k.action('KeyG'), 'bomb'); assert.equal(k.bind('slide', 'KeyG'), null); assert.equal(k.action('KeyG'), 'slide'); assert.equal(k.action('KeyX'), undefined);
  assert.equal(k.bind('fire', 'KeyE'), 'use'); assert.equal(k.action('Mouse0'), 'use'); assert.equal(k.bind('jump', 'ControlLeft'), false); assert.equal(k.bind('jump', 'Escape'), false); assert.equal(k.name('jump'), 'Пробіл'); assert.equal(n, 3);
  const q = new Keymap(s); assert.deepEqual(q.map, k.map); q.reset(); assert.equal(q.action('KeyX'), 'slide'); assert.equal(q.action('constructor'), undefined);
  for (const bad of ['{', 'null', '{"fwd":"KeyS"}', '{"fwd":5}', '{"fwd":"Escape"}']) assert.equal(new Keymap(mem(bad)).name('fwd'), 'W');
});

test('герой: сервер приймає вибір, а хибні значення обмежує', () => {
  const g = mk({ maxPlayers: 6 }), hero = (h) => g.join('h' + h, { name: 'Т', hero: h }).s.hero;
  assert.equal(hero(2), 2); assert.equal(hero(undefined), 0); assert.equal(hero(99), 3); assert.equal(hero(-4), 0); assert.equal(hero('x'), 0); g.dispose();
});
