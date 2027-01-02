// Правила матчу. Не знає про мережу: кімната передає дії й слухає emit/tell. Час рухає лише tick(), тому все легко тестувати.
import fs from 'node:fs';
import { AWAY, itemFull, BIRD, RULES, FEED, STRENGTH, BOMB, SLIDE, BOOST, TROPHY, isTrophy, eyeOf, MELEE, WEAPONS, WEAPON_IDS, MODS, SKINS, HATS, HEROES, CLASSES, PLAIN, LAST, lastZone, F, weaponStats, spreadOf, bloomAfter, setMod, hasMod, zoneFor, isTeams, LEVELS, hasPeople, canBeHuman } from '../shared/config.js';
import { PEOPLE, peopleFor, rayHuman, bodyY, humanFlags, hopOf } from '../shared/humans.js';
import { makeWorld, blockAt } from '../shared/world.js';
import { Physics, rayBird, stepBird } from '../shared/physics.js';
import { Bird, Item, Feed } from './state.js';
import { think, alarm, heard, BOT_NAMES } from './bots.js';
import { Shaheds } from './shaheds.js';
import { Cats } from './cats.js';
import { Rats } from './rats.js';
import { People } from './people.js';

const MODELS = JSON.parse(fs.readFileSync(new URL('../shared/models.json', import.meta.url)));
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LOOT = { // [предмет, вага]
  bin: [['bread', 5], ['ammo', 4], ['med', 2], ['parts', 3]],
  dumpster: [['armor', 5], ['weapon', 4], ['ammo', 3], ['parts', 2], ['med', 2], ['boost', 0.3]],
  nest: [['weapon', 6], ['armor', 3], ['parts', 4], ['med', 1], ['boost', 0.6]],
  pile: [['parts', 5], ['ammo', 4], ['bread', 3], ['armor', 1]],
  crate: [['ammo', 4], ['weapon', 4], ['med', 4], ['armor', 3], ['boost', 0.6]],
};
const GUNS = ['smg', 'smg', 'shotgun', 'shotgun', 'rifle', 'rifle', 'sniper'];

export class Game {
  constructor(state, { maxPlayers, minutes, bots, seed, shaheds = true, cats = true, rats = cats, classes = true, mode = 'dm', people = false, level = 'normal' }, { emit = () => {}, tell = () => {} } = {}) {
    Object.assign(this, { state, maxPlayers, minutes, bots, emit, tell });
    this.lv = LEVELS[level] ?? LEVELS.normal; state.level = level; this.folk = state.folk = hasPeople(mode, people); this.now = 0; this.p = new Map(); this.uid = 0; this.bombs = []; this.sh = new Shaheds(this); this.shOn = shaheds; this.cats = new Cats(this); this.catOn = cats; this.rats = new Rats(this); this.ratOn = rats; this.people = new People(this); this.classes = classes; this.mode = state.mode = mode; this.live = false; this.goAt = 0;
    state.maxPlayers = maxPlayers; this.startRound(seed ?? (Math.random() * 2 ** 32) >>> 0);
  }
  dispose() { this.phys?.dispose(); this.phys = null; }

  // ---------- раунд ----------
  startRound(seed) {
    const s = this.state; this.phys?.dispose();
    this.world = makeWorld(seed, this.maxPlayers, MODELS, this.folk); this.phys = new Physics(this.world, MODELS);
    s.seed = seed; s.scoreA = s.scoreB = 0; s.win = ''; s.startAt = this.goAt = 0; this.t0 = this.now; this.live = this.mode === 'last' && this.p.size > 1; this.botsT = 0; this.shrunk = false; // live — раунд на вибування йде; один гравець просто розминається
    s.phase = 'play'; s.endsAt = this.now + (this.mode === 'last' ? LAST.roundMs : this.minutes * 60000);
    s.items.clear(); s.empty.clear(); s.feeds.clear(); this.life = new Map(); this.refill = new Map(); this.bombs = []; this.sh.clear(); this.cats.clear(); this.rats.clear(); this.people.clear();
    s.feedPhase = 'idle'; s.feedAt = this.now + FEED.firstMs - FEED.warnMs; this.lastFeeds = [];
    s.zone = this.full = zoneFor(Math.max(1, this.p.size), this.world.half);
    if (this.mode === 'last') for (const p of this.p.values()) p.dead = true; // старі місця не заважають розсадити всіх якнайдалі
    for (const p of this.p.values()) { p.s.kills = p.s.deaths = p.s.place = 0; p.out = false; p.awayUsed = 0; p.ai = {}; p.gun = null; p.explored = new Set(); this.spawn(p, true); }
    this.syncBots();
  }
  endRound() {
    const s = this.state; if (this.mode === 'last') { const w = this.ranking()[0]; if (this.live && w) { s.win = w.id; w.s.place = 1; w.s.wins++; } this.live = false; } else if (isTeams(this.mode)) s.win = s.scoreA === s.scoreB ? '' : s.scoreA > s.scoreB ? '1' : '2';
    s.phase = 'end'; s.endsAt = this.now + (this.mode === 'last' ? LAST.endMs : RULES.endMs); this.state.feedPhase = 'idle'; this.state.feeds.clear(); this.sh.clear(); this.cats.clear(); this.rats.clear(); for (const p of this.p.values()) this.people.free(p); this.people.clear();
    this.emit('end', { rank: this.ranking().map((p) => p.id) });
  }
  ranking() { if (this.mode === 'last') return [...this.p.values()].sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (b.outAt ?? 0) * (b.out ? 1 : 0) - (a.outAt ?? 0) * (a.out ? 1 : 0) || b.s.kills - a.s.kills || b.hp - a.hp); return [...this.p.values()].sort((a, b) => b.s.kills - a.s.kills || a.s.deaths - b.s.deaths); }

  // ---------- команди ----------
  get peace() { return this.live && this.now - this.t0 < LAST.peaceMs; }
  ally(a, b) { return a !== b && !!a.s.team && a.s.team === b?.s?.team; }
  count(team, humans) { let n = 0; for (const p of this.p.values()) if (p.s.team === team && !(humans && p.bot)) n++; return n; }
  pickTeam(bot) { const d = (bot ? 0 : this.count(1, true) - this.count(2, true)) || this.count(1) - this.count(2); return d > 0 ? 2 : d < 0 ? 1 : 1 + Math.floor(Math.random() * 2); }
  setTeam(p, team) { p.s.team = team; this.people.free(p); this.people.drop(p); this.people.outfit(p); if (this.state.phase === 'play') this.spawn(p); }
  evenBots() { if (this.mode === 'people') return this.people.even(); for (let i = 0; i < 8; i++) { const d = this.count(1) - this.count(2); if (Math.abs(d) < 2) return; const big = d > 0 ? 1 : 2, b = [...this.p.values()].find((p) => p.bot && p.s.team === big); if (!b) return; this.setTeam(b, 3 - big); } }
  switchTeam(p) { // перейти можна, якщо бот звільнить місце або команди лишаться майже рівними
    if (!isTeams(this.mode) || !p.s.team || this.now < (p.teamT ?? 0)) return false; if (this.mode === 'people') { if (!this.people.canSwitch(p)) { this.tell(p.id, 'noteam', {}); return false; } p.teamT = this.now + 8000; this.setTeam(p, 3 - p.s.team); this.evenBots(); return true; } const to = 3 - p.s.team, d = this.count(to) + 1 - (this.count(p.s.team) - 1); if (d > 1 && ![...this.p.values()].some((q) => q.bot && q.s.team === to)) { this.tell(p.id, 'noteam', {}); return false; }
    p.teamT = this.now + 8000; this.setTeam(p, to); this.evenBots(); return true;
  }

  // ---------- меню ----------
  // Меню відкрите — гравця не ранять, він не голодніє й не діє. Від живого суперника посеред бою так не втекти.
  setAway(p, on) { if (!on) p.away = false; else if (!p.away) { p.away = true; p.awayT = Math.max(this.now, (p.fightT ?? -1e9) + AWAY.fightMs); p.anchor = null; } }
  guard(p, dtMs) {
    p.safe = false; if (!p.away || p.dead || this.now < p.awayT) return;
    if (this.now > p.awayT + AWAY.settleMs) { p.anchor ??= { x: p.s.x, z: p.s.z, e: p.epoch }; if (p.anchor.e !== p.epoch) p.anchor = null; else if (Math.hypot(p.s.x - p.anchor.x, p.s.z - p.anchor.z) > AWAY.drift) { p.away = false; return; } } // хто рухається, той грає
    if (this.live && [...this.p.values()].some((q) => q !== p && !q.bot && !q.out) && (p.awayUsed = (p.awayUsed ?? 0) + dtMs) > AWAY.lastMs) return;
    p.safe = true; p.prot = Math.max(p.prot, this.now + AWAY.tailMs); p.starve = p.outT = 0; if (this.state.feedPhase === 'feed') p.exempt = true;
  }

  // ---------- гравці ----------
  join(id, { name, skin, hat, hero, human, side, folk } = {}, bot = false) {
    const s = new Bird();
    s.name = String(name ?? '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 16) || 'Агент ' + (100 + Math.floor(Math.random() * 900));
    s.skin = clamp(num(skin) | 0, 0, SKINS.length - 1); s.hat = clamp(num(hat) | 0, 0, HATS.length - 1); s.hero = clamp(num(hero) | 0, 0, HEROES.length - 1); s.bot = bot;
    s.kills = s.deaths = s.flags = s.weapon = s.mods = 0; s.x = s.y = s.z = s.yaw = s.pitch = s.byaw = 0;
    const p = { id, s, bot, c: this.classes ? CLASSES[s.hero] : PLAIN, explored: new Set(), hist: [], epoch: 0, use: null, ai: {} };
    p.birdC = p.c; p.nick = s.name; p.wish = clamp(num(human) | 0, 0, 5); p.human = null; s.human = 0;
    p.folk = this.folk && this.mode !== 'people' && (bot ? !!folk : side === 1 && canBeHuman(this.mode, true) && this.people.room()); s.team = p.folk ? 0 : this.mode === 'team' ? this.pickTeam(bot) : this.mode === 'people' ? this.people.pick(bot, side) : 0; this.people.outfit(p); s.place = s.wins = 0; this.p.set(id, p); this.state.birds.set(id, s); this.spawn(p, true);
    if (this.live && this.now - this.t0 > LAST.lateMs) { p.dead = p.out = p.gone = true; p.outAt = 0; p.respawn = Infinity; this.flags(p); } // запізнився — дивиться до кінця раунду
    if (!bot) this.syncBots(); return p;
  }
  leave(id) { const p = this.p.get(id); if (!p) return; this.people.free(p); this.people.drop(p); this.p.delete(id); this.state.birds.delete(id); if (!p.bot) this.syncBots(); }
  humans() { let n = 0; for (const p of this.p.values()) if (!p.bot) n++; return n; }
  syncBots() { // боти лише заповнюють вільні місця й поступаються людям
    const want = Math.max(0, Math.min(this.bots, this.maxPlayers - this.humans())), have = [...this.p.values()].filter((p) => p.bot && !p.folk);
    for (let i = have.length; i > want; i--) { const L = [...this.p.values()].filter((p) => p.bot && !p.folk), big = this.count(1) >= this.count(2) ? 1 : 2; this.leave((L.find((b) => b.s.team === (this.mode === 'people' ? 2 : big)) ?? L.at(-1)).id); }
    for (let i = have.length; i < want; i++) { const names = BOT_NAMES.filter((n) => ![...this.p.values()].some((p) => p.s.name === n)); this.join('bot' + ++this.uid, { name: names[Math.floor(Math.random() * names.length)] ?? 'Бот', skin: Math.random() * SKINS.length, hat: Math.random() < 0.6 ? 1 : Math.random() * HATS.length, hero: Math.random() * HEROES.length }, true); }
    if (isTeams(this.mode)) this.evenBots(); if (this.folk && this.mode !== 'people') this.people.hunters();
  }
  spawn(p, fresh = false) {
    const z = this.state.zone, list = this.world.spawns.filter((s) => Math.abs(s.x) < z - 6 && Math.abs(s.z) < z - 6 && !(p.human && s.y > 1)), foes = [...this.p.values()].filter((q) => q !== p && !q.dead && !this.ally(p, q)), last = this.mode === 'last';
    let best = null, bs = -1;
    for (let i = 0; i < (last ? 60 : 10); i++) { const s = (list.length ? list : this.world.spawns)[Math.floor(Math.random() * (list.length || this.world.spawns.length))], d = Math.min(last ? 200 : 60, ...foes.map((q) => Math.hypot(q.s.x - s.x, q.s.z - s.z))) + Math.random() * 5; if (d > bs) { bs = d; best = s; } }
    p.gone = false; this.people.reset(p); const keep = last || p.human ? { id: 'beak', mods: 0, mag: 1 } : p.gun; // тюнінг пістолета зберігається до кінця матчу
    Object.assign(p, {
      hp: p.c.hp, armor: 0, str: 100, hungry: false, starve: 0, dose: 0, fed: false, dead: false, ammo: 40, meds: this.lv.meds, parts: fresh ? RULES.startParts : Math.min(p.parts, 6), bombs: 3, bombT: 0, bombCd: 0,
      guns: [keep ?? { id: 'pistol', mods: 0, mag: WEAPONS.pistol.mag }, null, null], slot: 0, next: 0, reload: 0, heal: 0, bloom: 0, ai: {}, bloomT: this.now, melee: 0, use: null, boosts: 0, boostT: 0, life: false, claw: false, motor: false, nukes: 0, slideT: 0, slideCd: 0,
      prot: this.now + RULES.protectMs * this.lv.safe, outT: 0, hitBy: null, hitT: -1e9, flags: 0, budget: 4, safeY: best.y, speed: 0, air: false, vx: 0, vy: 0, vz: 0, ground: false, flying: false, cover: null, airT: 0, hist: [], ladder: null, over: null,
    });
    if (!p.human) { p.gun = p.guns[0]; p.gun.mag = weaponStats(p.gun.id, p.gun.mods, p.c).mag; }
    p.exempt = this.state.feedPhase === 'feed' && this.state.feedAt - this.now < FEED.exemptMs;
    this.place(p, best.x, best.y + 0.05, best.z); p.s.yaw = p.s.byaw = Math.atan2(best.x, best.z); this.flags(p);
    this.tell(p.id, 'spawn', { epoch: p.epoch, x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.s.yaw });
  }
  place(p, x, y, z) { p.epoch++; p.s.x = x; p.s.y = y; p.s.z = z; p.lowY = y; p.lastT = this.now; p.budget = 4; }
  flags(p) {
    let f = p.flags & (F.FLY | F.COVER | F.AIM | F.EAT | F.RUN | F.SIT | F.SLIDE); if (this.now > p.slideT) f &= ~F.SLIDE; if (this.now < p.boostT) f |= F.BOOST; if (p.motor) f |= F.MOTOR; if (p.human) f = humanFlags(p.flags); else if (p.held) f = F.FLY | F.HELD; if (this.now < p.stunT) f |= F.STUN; if (this.now < p.markT) f |= F.MARK;
    if (p.dead) f = F.DEAD | (p.gone ? F.GONE : 0); else { if (p.prot > this.now) f |= F.PROT; if (p.armor > 0) f |= F.ARMOR; if (p.armor > 50) f |= F.HELM; if (p.hungry) f |= F.HUNGRY; if (p.reload) f |= F.RELOAD; }
    p.s.flags = f; const g = p.guns[p.slot]; p.s.weapon = WEAPON_IDS.indexOf(g.id); p.s.mods = g.mods;
  }

  // Рух рахує клієнт (без затримки керування), сервер перевіряє швидкість, стіни й сили.
  onMove(p, m) {
    if (p.dead || p.held || this.state.phase !== 'play' || !Array.isArray(m) || m.length < 8 || !m.every(Number.isFinite) || m[0] !== p.epoch) return;
    const [, x, y, z, yaw, pitch, byaw, flags] = m, s = p.s, dt = Math.max(0, this.now - p.lastT) / 1000, vmax = BIRD.maxSpeed * Math.max(1, p.c.fly) * (this.now < p.boostT + 600 ? BOOST.mul : p.motor ? TROPHY.motor : 1), d = Math.hypot(x - s.x, y - s.y, z - s.z), lim = this.world.half + 26, up = p.human ? 1.5 : 0.65;
    p.budget = Math.min(18, p.budget + dt * vmax * 1.15); p.lastT = this.now;
    let bad = d > p.budget + 1.5 || Math.abs(x) > lim || Math.abs(z) > lim || y > BIRD.ceiling + 1 || y < -6;
    if (!bad && d > 0.05 && !this.phys.clear({ x: s.x, y: s.y + up, z: s.z }, { x, y: y + up, z })) { p.wallHits = (p.wallHits || 0) + 1; bad = p.wallHits > 2; } else if (p.wallHits > 0) p.wallHits -= 0.1;
    const ground = this.phys.grounded({ x, y, z }, p.human?.body.r); if (ground) p.safeY = y;
    if (p.human) { const K = p.human, wall = (p.ladder = this.world.ladders.some((l) => Math.min(Math.hypot(l.x - x, l.z - z), Math.hypot(l.ex - x, l.ez - z)) < 2.4)) || K.id === 'kid' && p.str > 0 && [0.3, 2.4].some((h) => this.nearWall({ x, y: y + h - 0.8, z }, 3.4)); if (wall) p.safeY = y; if (y > p.safeY + hopOf(K)) bad = true; } // люди не літають
    else if (!bad) { const low = p.str > 0 ? y : Math.min(p.lowY ?? y, y); if (p.str <= 0 && y > Math.max(p.safeY, low) + 3.2) bad = true; else p.lowY = low; } // без сил падати можна звідки завгодно, не можна лише набирати висоту
    if (bad) { p.wallHits = 0; this.place(p, s.x, s.y, s.z); this.tell(p.id, 'fix', { epoch: p.epoch, x: s.x, y: s.y, z: s.z }); return; }
    p.budget -= d; p.speed = p.speed * 0.6 + (dt > 0.01 ? Math.min(vmax, d / dt) : p.speed) * 0.4;
    if (dt > 0.01) { p.vx = clamp((x - s.x) / dt, -vmax, vmax); p.vy = clamp((y - s.y) / dt, -vmax, vmax); p.vz = clamp((z - s.z) / dt, -vmax, vmax); }
    s.x = x; s.y = y; s.z = z; s.yaw = yaw; s.pitch = clamp(pitch, -1.55, 1.55); s.byaw = byaw; p.air = !ground;
    if (p.human) { p.flags = humanFlags(flags); if (!p.ladder) p.flags &= ~F.LADDER; return; }
    p.flags = flags & (F.FLY | F.COVER | F.AIM | F.EAT | F.RUN | F.SIT | F.SLIDE); if (this.now > p.slideT) p.flags &= ~F.SLIDE; if (p.speed > 6) p.flags &= ~F.SIT;
    if (p.flags & F.COVER && !this.nearWall(s)) p.flags &= ~F.COVER;
    if (p.air) p.flags &= ~(F.EAT | F.COVER | F.SIT | F.SLIDE);
  }
  nearWall(s, r = 1.9) { for (let a = 0; a < 8; a++) if (this.phys.ray(s.x, s.y + 0.8, s.z, Math.cos(a * 0.785), 0, Math.sin(a * 0.785), r) < r) return true; return false; }

  // ---------- бій ----------
  fire(p, dir, rt, k) {
    if (p.human) return this.people.attack(p, dir, rt, k); if (this.people.busy(p)) return false;
    if (p.guns[p.slot].id === 'beak') { this.melee(p); return false; }
    const g = p.guns[p.slot], st = weaponStats(g.id, g.mods, p.c);
    if (p.dead || this.state.phase !== 'play' || this.now < p.next - 25 || p.reload || p.heal || p.flags & F.EAT) return false;
    const l = Array.isArray(dir) && dir.length === 3 && dir.every(Number.isFinite) ? Math.hypot(...dir) : 0; if (l < 0.5) return false;
    if (g.mag <= 0) { this.reload(p); return false; }
    g.mag--; p.next = Math.max(p.next, this.now - 50) + 1000 / st.rate; p.prot = 0;
    p.bloom = bloomAfter(p.bloom, this.now - p.bloomT); p.bloomT = this.now;
    const cover = !!(p.flags & F.COVER), spread = spreadOf(st, { air: p.air, cover, aim: !!(p.flags & F.AIM), sit: !!(p.flags & F.SIT), speed: p.speed, bloom: p.bloom });
    p.bloom = Math.min(0.06, p.bloom + st.bloom);
    const [dx, dy, dz] = dir.map((v) => v / l), o = { x: p.s.x, y: p.s.y + eyeOf(p.flags), z: p.s.z }, when = clamp(num(rt, this.now), this.now - 400, this.now), ends = [], dmg = new Map(), dmgS = new Map(), dmgC = new Map(), dmgR = new Map();
    let ux = -dz, uz = dx, ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul; const wx = -uz * dy, wy = uz * dx - ux * dz, wz = ux * dy;
    let back = null, bounced = 0, clang = null; for (let i = 0; i < st.pellets; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * Math.tan(spread), ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      let x = dx + ux * ca + wx * sa, y = dy + wy * sa, z = dz + uz * ca + wz * sa; const n = Math.hypot(x, y, z); x /= n; y /= n; z /= n;
      let t = this.phys.ray(o.x, o.y, o.z, x, y, z, st.range), who = null, head = false, tank = false;
      for (const q of this.p.values()) { if (q === p || q.dead || this.ally(p, q)) continue; const h = q.human ? rayHuman(o.x, o.y, o.z, x, y, z, this.past(q, when), q.s.yaw, q.human) : rayBird(o.x, o.y, o.z, x, y, z, this.past(q, when), q.flags, q.s.hero); if (h && h.t < t) { t = h.t; who = q; head = h.head; tank = h.tank; } }
      if (who?.guard && x * -Math.sin(who.s.yaw) + z * -Math.cos(who.s.yaw) < -who.human.skill.cone) { back = who; bounced += st.dmg * who.human.skill.back; who = null; clang = [o.x + x * t, o.y + y * t, o.z + z * t]; } // сковорода
      const rt = this.rats.ray(o, x, y, z, when, t); if (rt) { t = rt.t; who = null; }
      const sh = this.sh.ray(o, x, y, z, when, t); if (sh) { t = sh.t; who = null; dmgS.set(sh.d, (dmgS.get(sh.d) ?? 0) + st.dmg * (t > st.range * 0.5 ? st.far : 1)); }
      const ct = this.cats.ray(o, x, y, z, when, t); if (ct) { t = ct.t; who = null; if (sh) dmgS.set(sh.d, dmgS.get(sh.d) - st.dmg); const e = dmgC.get(ct.c) ?? { d: 0, head: false }; e.d += st.dmg * (ct.head ? 1.5 : 1) * (t > st.range * 0.5 ? st.far : 1); e.head ||= ct.head; dmgC.set(ct.c, e); }
      ends.push([+(o.x + x * t).toFixed(2), +(o.y + y * t).toFixed(2), +(o.z + z * t).toFixed(2), ct ? 4 : sh ? 3 : rt ? 5 : who ? 2 : t < st.range ? 1 : 0]);
      if (rt && !sh && !ct) dmgR.set(rt.r, (dmgR.get(rt.r) ?? 0) + st.dmg * (t > st.range * 0.5 ? st.far : 1));
      if (who) { const e = dmg.get(who) ?? { d: 0, head: false }; e.d += st.dmg * (head ? 1.6 : 1) * (t > st.range * 0.5 ? st.far : 1); e.head ||= head; if (tank) e.tank = (e.tank ?? 0) + st.dmg; dmg.set(who, e); }
    }
    this.emit('shot', { id: p.id, w: p.s.weapon, silent: st.silent, e: ends });
    if (!this.peace) heard(this, p, o, ends, dmg, st.silent); for (const [q, e] of dmg) this.hurt(q, e.d, p, g.id, e.head, st.armorMul, p.s, st.silent); for (const [q, e] of dmg) if (e.tank) this.people.tank(q, e.tank, p);
    if (back) { this.emit('clang', { id: back.id, x: +clang[0].toFixed(2), y: +clang[1].toFixed(2), z: +clang[2].toFixed(2) }); this.hurt(p, bounced, back, 'pan'); }
    for (const [d, v] of dmgS) if (v > 0) this.sh.hurt(d, v, p); for (const [c, e] of dmgC) this.cats.hurt(c, e.d, p, e.head); for (const [r, v] of dmgR) this.rats.hurt(r, v, p);
    if (g.mag <= 0) this.reload(p); return true;
  }
  past(q, when) { // де був голуб у момент, який бачив стрілець
    const h = q.hist; for (let i = h.length - 1; i > 0; i--) if (h[i - 1].t <= when && h[i].t >= when) { const a = h[i - 1], b = h[i], k = (when - a.t) / (b.t - a.t || 1); if (Math.hypot(b.x - a.x, b.z - a.z) > 6) return b; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, byaw: b.byaw, pitch: b.pitch, sp: b.sp, fw: b.fw }; }
    return q.s;
  }
  reload(p) {
    const g = p.guns[p.slot], w = weaponStats(g.id, g.mods, p.c); if (p.dead || p.reload || g.mag >= w.mag || (w.cost && p.ammo < w.cost)) return;
    p.reload = this.now + w.reload; p.reloadLen = w.reload;
  }
  hurt(q, dmg, by, how, head = false, armorMul = 1, from = by?.s, silent = false) {
    if (q.dead || q.prot > this.now || this.peace || this.state.phase !== 'play' || (by && by.s && this.ally(by, q))) return;
    if (!q.bot && (by ? by.bot : how === 'cat' || how === 'rat' || how === 'shahed')) dmg *= this.lv.dmg; // складність — лише проти ботів, звірів і шахедів
    const a = Math.min(q.armor, dmg * 0.6 * armorMul); q.armor -= a; q.hp -= dmg - a; if (q.grab) q.grab.hurt += dmg; if (how !== 'rat') q.use = null; // укус щура обшуку не перериває
   
    if (by?.s && by !== q && !by.bot && !q.bot) by.fightT = q.fightT = this.now;
    if (by && by !== q) { alarm(this, q, by, silent); q.hitBy = by.id; q.hitT = this.now; this.tell(by.id, 'hit', { d: Math.round(dmg), head, kill: q.hp <= 0 && !q.life, x: q.s.x, y: q.s.y, z: q.s.z }); }
    q.sore = this.now; this.tell(q.id, 'hurt', { d: Math.round(dmg), x: from?.x, z: from?.z, how });
    if (q.hp <= 0) this.kill(q, by, how, head);
  }
  kill(q, by, how, head) {
    if (q.life) { q.life = false; q.hp = TROPHY.lifeHp; q.prot = this.now + 1500; q.starve = q.outT = 0; q.str = Math.max(q.str, 40); this.emit('saved', { id: q.id, x: q.s.x, y: q.s.y, z: q.s.z }); return; }
    if (!by && this.now - q.hitT < 8000) by = this.p.get(q.hitBy);
    q.dead = true; q.hp = 0; q.respawn = this.now + RULES.respawnMs; q.s.deaths++; q.reload = q.heal = 0; this.people.free(q); this.people.drop(q); q.act = null; q.stunT = 0; if (q.human) q.respawn = this.now + PEOPLE.respawnMs;
    if (this.live) { q.out = true; q.outAt = this.now; q.respawn = Infinity; q.s.place = Math.min(255, 1 + [...this.p.values()].filter((p) => !p.out).length); }
    if (by && by !== q) { by.s.kills++; if (by.s.team === 1) this.state.scoreA += q.human ? PEOPLE.worth : 1; else if (by.s.team === 2) this.state.scoreB += q.human ? PEOPLE.worth : 1; by.parts += RULES.killParts; }
    for (const g of this.mode === 'last' ? q.guns : [q.guns[1], q.guns[2]]) if (g && g.id !== 'beak') this.drop('weapon', q.s.x, q.s.y, q.s.z, g);
    if (q.human) for (const t of ['med', 'armor', 'bread']) this.drop(t, q.s.x, q.s.y, q.s.z); else this.drop('ammo', q.s.x, q.s.y, q.s.z); if (!q.human && q.parts > 3) this.drop('parts', q.s.x, q.s.y, q.s.z); if (q.boosts) this.drop('boost', q.s.x, q.s.y, q.s.z);
    this.flags(q); this.emit('kill', { id: q.id, by: by && by !== q ? by.id : '', how, head: !!head, x: q.s.x, y: q.s.y, z: q.s.z });
  }
  bomb(p) {
    if (this.people.busy(p) || p.dead || this.state.phase !== 'play' || p.bombs < 1 || this.now < p.bombCd) return;
    p.bombs--; p.bombCd = this.now + BOMB.cooldownMs; p.prot = 0; const s = p.s;
    const f = p.air ? 0 : 9, b = { id: ++this.uid, by: p.id, x: s.x, y: s.y + (p.air ? -0.2 : 0.9), z: s.z, vx: p.vx * 0.9 - Math.sin(s.yaw) * f, vy: p.air ? Math.min(0, p.vy) - 2 : 6 + s.pitch * 6, vz: p.vz * 0.9 - Math.cos(s.yaw) * f, t: this.now, big: p.nukes > 0 }; if (b.big) p.nukes--;
    this.bombs.push(b); this.emit('bomb', { id: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, big: b.big });
  }
  stepBombs(dt) {
    this.bombs = this.bombs.filter((b) => {
      const by = this.p.get(b.by); let left = dt, boom = this.now - b.t > 8000;
      while (left > 0 && !boom) {
        const h = Math.min(left, 0.025); left -= h; b.vy -= BOMB.gravity * h; const v = Math.hypot(b.vx, b.vy, b.vz), l = v * h;
        const t = this.phys.ray(b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, l + 0.15); if (t < l + 0.15) boom = true;
        const k = Math.min(t, l) / v; b.x += b.vx * k; b.y += b.vy * k; b.z += b.vz * k;
        for (const q of this.p.values()) if (q !== by && !q.dead && !(by && this.ally(by, q)) && this.gap(q, b.x, b.y, b.z) < 0.85) boom = true;
        for (const c of this.cats.list.values()) if (Math.hypot(c.s.x - b.x, c.s.y + 0.7 - b.y, c.s.z - b.z) < 1) boom = true;
        if (b.y < -4) boom = true;
      }
      if (!boom) return true;
      this.emit('boom', { id: b.id, x: b.x, y: b.y, z: b.z, big: b.big }); const { radius: R, damage: D } = b.big ? TROPHY.nuke : BOMB;
      this.rats.splash(b.x - b.vx * 0.01, b.y, b.z - b.vz * 0.01, R, D, by);
      for (const c of [...this.cats.list.values()]) { const d = Math.hypot(c.s.x - b.x, c.s.y + 0.6 - b.y, c.s.z - b.z); if (d < R && (d < 1.2 || this.phys.clear({ x: b.x - b.vx * 0.01, y: b.y + 0.4, z: b.z - b.vz * 0.01 }, { x: c.s.x, y: c.s.y + 0.9, z: c.s.z }))) this.cats.hurt(c, D * (1 - d / R * 0.7), by); }
      for (const q of this.p.values()) {
        const d = this.gap(q, b.x, b.y, b.z); if (q.dead || d > R) continue;
        if (d > 1 && !this.phys.clear({ x: b.x - b.vx * 0.01, y: b.y + 0.4, z: b.z - b.vz * 0.01 }, { x: q.s.x, y: q.s.y + (q.human ? 2.4 : 0.9), z: q.s.z })) continue;
        if (!b.big) this.tell(q.id, 'splat', { k: 1 - d / R }); this.hurt(q, D * (1 - d / R * 0.7) * (q === by ? BOMB.selfMul : 1), by, b.big ? 'nuke' : 'bomb');
      }
      return false;
    });
  }
  gap(q, x, y, z) { return q.human ? Math.max(0, Math.hypot(q.s.x - x, bodyY(q.human, q.s.y, y) - y, q.s.z - z) - 0.5) : Math.hypot(q.s.x - x, q.s.y + 0.6 - y, q.s.z - z); } // відстань до тіла
  melee(p) {
    if (this.people.busy(p) || p.dead || this.state.phase !== 'play' || this.now < p.melee || p.flags & F.EAT) return;
    p.melee = this.now + MELEE.cooldownMs; p.prot = 0; this.emit('melee', { id: p.id });
    const fx = -Math.sin(p.s.yaw), fz = -Math.cos(p.s.yaw); let best = null, bd = MELEE.range + Math.min(1.2, p.speed * 0.05);
    for (const q of [...this.p.values(), ...this.cats.list.values(), ...this.rats.list.values()]) { if (q === p || q.dead || this.ally(p, q)) continue; const x = q.s.x - p.s.x, y = (q.human ? bodyY(q.human, q.s.y, p.s.y + 0.6) - 0.6 : q.s.y) - p.s.y, z = q.s.z - p.s.z, d = Math.max(0.1, Math.hypot(x, y, z) + (q.rat ? 0.6 : q.human ? -0.5 : 0)); if (d < bd && (d < 1 || (x * fx + z * fz) / d > 0.2 || Math.abs(y) > d * 0.7) && this.phys.clear({ x: p.s.x, y: p.s.y + 0.8, z: p.s.z }, { x: q.s.x, y: p.s.y + 0.8 + y, z: q.s.z })) { bd = d; best = q; } }
    const D = (MELEE.damage + (p.air ? Math.min(44, p.speed * MELEE.speedBonus) : 0)) * p.c.melee * (p.claw ? TROPHY.claw : 1); if (best?.cat) this.cats.hurt(best, D, p); else if (best?.rat) this.rats.hurt(best, D, p); else if (best) this.hurt(best, D, p, 'melee'); // пікірування б'є сильніше
  }

  // Підкат: сили знімає сервер, збитого підкидає
  slide(p) {
    if (p.human) return this.people.dash(p);
    if (this.people.busy(p) || p.dead || this.state.phase !== 'play' || p.air || p.str < SLIDE.cost || this.now < p.slideCd) return false;
    p.str -= SLIDE.cost; p.slideT = this.now + SLIDE.ms + 150; p.slideCd = this.now + SLIDE.cooldownMs - 100; p.slid = new Set(); p.prot = 0; return true;
  }
  tackle(p) {
    const v = Math.hypot(p.vx, p.vz); if (this.now > p.slideT || !(p.flags & F.SLIDE) || v < 3) return;
    for (const r of [...this.rats.list.values()]) if (Math.hypot(r.s.x - p.s.x, r.s.z - p.s.z) < SLIDE.range && Math.abs(r.s.y - p.s.y) < 1) this.rats.hurt(r, SLIDE.damage * 2, p);
    for (const c of [...this.cats.list.values()]) if (!p.slid.has(c.id) && Math.hypot(c.s.x - p.s.x, c.s.z - p.s.z) < SLIDE.range + 0.4 && Math.abs(c.s.y - p.s.y) < 1) { p.slid.add(c.id); this.cats.hurt(c, SLIDE.damage * p.c.melee * (p.claw ? TROPHY.claw : 1), p); }
    for (const q of this.p.values()) {
      const x = q.s.x - p.s.x, z = q.s.z - p.s.z; if (q === p || q.dead || this.ally(p, q) || q.prot > this.now || p.slid.has(q.id) || Math.hypot(x, z) > SLIDE.range || Math.abs(q.s.y - p.s.y) > 1) continue;
      if (!this.phys.clear({ x: p.s.x, y: p.s.y + 0.5, z: p.s.z }, { x: q.s.x, y: q.s.y + 0.5, z: q.s.z })) continue;
      p.slid.add(q.id); this.hurt(q, SLIDE.damage * p.c.melee * (p.claw ? TROPHY.claw : 1), p, 'slide'); this.emit('tackle', { id: q.id, by: p.id, x: q.s.x, y: q.s.y, z: q.s.z }); if (q.dead || q.human) continue;
      const u = { x: p.vx / v * SLIDE.push * p.c.push, y: 7, z: p.vz / v * SLIDE.push * p.c.push }; if (q.bot) Object.assign(q, { vx: u.x, vy: u.y, vz: u.z, ground: false, flying: false, airT: 0 }); else this.tell(q.id, 'push', u);
    }
  }
  boost(p) { if (this.people.busy(p) || p.dead || this.state.phase !== 'play' || !p.boosts || !p.air || !(p.flags & F.FLY) || p.str <= 0 || this.now < p.boostT) return false; p.boosts--; p.boostT = this.now + BOOST.ms; return true; }

  // ---------- спорядження ----------
  select(p, i) { if (p.human || p.dead || !p.guns[i] || i === p.slot) return; p.slot = i; p.reload = 0; p.bloom = 0; p.next = this.now + 250; }
  heal(p) { if (this.people.busy(p) || p.dead || p.heal || p.meds < 1 || p.hp >= p.c.hp) return; p.heal = this.now + RULES.healMs; }
  tune(p, slot, mod) {
    const g = p.guns[slot | 0], m = Object.hasOwn(MODS, mod) && MODS[mod]; if (p.human || p.dead || !g || g.id === 'beak' || !m || hasMod(g.mods, mod) || p.parts < m.cost) return false;
    p.parts -= m.cost; g.mods = setMod(g.mods, mod); g.mag = Math.min(g.mag, weaponStats(g.id, g.mods).mag); return true;
  }
  startUse(p, id) {
    p.use = null; const c = this.world.containers[id]; if (this.people.busy(p) || p.dead || !c || !this.canOpen(p, c)) return;
    p.use = { id: c.id, t: this.now + RULES.openMs * p.c.open };
  }
  canOpen(p, c) { return !this.state.empty.has('' + c.id) && Math.hypot(p.s.x - c.x, p.s.z - c.z) < 4.4 && Math.abs(p.s.y - c.y) < 5; }
  open(p, c) {
    this.state.empty.set('' + c.id, true); this.refill.set('' + c.id, this.now + RULES.refillMs * this.lv.refill * (0.8 + Math.random() * 0.5));
    const table = LOOT[c.type], n = 2 + (Math.random() < 0.4), total = table.reduce((a, e) => a + e[1], 0);
    for (let i = 0; i < n; i++) { let r = Math.random() * total; for (const [type, w] of table) if ((r -= w) < 0) { this.drop(type, c.x, c.y + 1.2, c.z, null, p.s); break; } }
    if (this.mode === 'last' && p.guns.every((g) => !g || g.id === 'beak')) this.drop('weapon', c.x, c.y + 1.2, c.z, null, p.s); // беззбройному схованка завжди дає зброю
    this.emit('open', { id: c.id, by: p.id });
  }
  drop(type, x, y, z, gun = null, toward = null) {
    let bx = x, bz = z, by = this.phys.floor(x, y + 0.6, z);
    for (let i = 0; i < 12; i++) { // шукаємо вільне місце поруч, ближче до того, хто відкрив
      const base = toward ? Math.atan2(toward.x - x, toward.z - z) : Math.random() * 6.28, a = base + (Math.random() - 0.5) * (toward ? 2 : 6.28), d = toward ? 1.6 + Math.random() * 1.8 : 0.4 + Math.random() * 1.4, nx = x + Math.sin(a) * d, nz = z + Math.cos(a) * d;
      const fy = this.phys.floor(nx, (toward ? Math.max(y, toward.y + 1.2) : y) + 0.8, nz);
      if (Math.abs(fy - (toward ? toward.y : y)) < 2.5 && this.phys.fits(nx, fy + 0.05, nz)) { bx = nx; bz = nz; by = fy; break; }
    }
    const it = new Item(), id = '' + ++this.uid; it.type = type; it.x = bx; it.y = by; it.z = bz; it.sub = 0;
    if (type === 'weapon') { const g = gun ?? this.randomGun(); it.sub = WEAPON_IDS.indexOf(g.id); this.life.set(id, { t: this.now + RULES.itemLifeMs, gun: g }); } else this.life.set(id, { t: this.now + (isTrophy(type) ? TROPHY.lifeMs : RULES.itemLifeMs) });
    this.state.items.set(id, it);
  }
  randomGun() { const L = this.mode === 'last' ? [...GUNS, 'pistol', 'pistol', 'pistol'] : GUNS, id = L[Math.floor(Math.random() * L.length)]; let mods = 0; if (Math.random() < 0.35) { const k = Object.keys(MODS); mods = setMod(0, k[Math.floor(Math.random() * k.length)]); } return { id, mods, mag: weaponStats(id, mods).mag }; }
  take(p, id) { // зброю беруть лише кнопкою, решту можна і кнопкою, і просто підійшовши
    const it = this.state.items.get(String(id)); if (this.people.busy(p) || p.dead || !it || Math.hypot(it.x - p.s.x, it.y - p.s.y, it.z - p.s.z) > 4) return;
    if (it.type !== 'weapon') { this.grab(p, String(id), it); return; }
    const g = this.life.get(String(id)).gun; this.state.items.delete(String(id)); this.life.delete(String(id));
    const own = p.guns.find((q) => q && q.id === g.id);
    if (own) { if (!own.mods) own.mods = g.mods; p.ammo = Math.min(RULES.ammoMax, p.ammo + 30); p.parts++; } else {
      let i = g.id === 'pistol' && p.guns[0].id === 'beak' ? 0 : p.guns[1] ? (p.guns[2] ? Math.max(1, p.slot) : 2) : 1; const old = p.guns[i]; p.guns[i] = g; p.slot = i; p.reload = 0; p.next = this.now + 250; if (old && old.id !== 'beak') this.drop('weapon', p.s.x, p.s.y, p.s.z, old);
    }
    this.tell(p.id, 'got', { type: 'weapon', sub: WEAPON_IDS.indexOf(g.id) });
  }
  // Підібрати не зброю. false — запас повний, річ лишається лежати
  grab(p, id, it) {
    if (itemFull(it.type, { am: p.ammo, md: p.meds, ar: p.armor, st: p.str, hp: p.hp, mx: p.c.hp, bs: p.boosts, lf: p.life, cl: p.claw, mt: p.motor, nk: p.nukes })) return false;
    if (it.type === 'ammo') p.ammo = Math.min(RULES.ammoMax, p.ammo + 40);
    else if (it.type === 'med') { if (p.meds < RULES.medsMax) p.meds++; else p.hp = Math.min(p.c.hp, p.hp + RULES.healHp); } // запас повний, а голуб поранений — лікуємо одразу
    else if (it.type === 'armor') p.armor = Math.min(RULES.armorMax, p.armor + 50);
    else if (it.type === 'bread') { p.str = Math.min(100, p.str + STRENGTH.bread); p.starve = 0; } else if (it.type === 'boost') p.boosts++; else if (it.type === 'nuke') { p.nukes++; p.bombs = Math.max(1, p.bombs); } else if (isTrophy(it.type)) p[it.type] = true; else p.parts += 2;
    this.state.items.delete(id); this.life.delete(id); this.tell(p.id, 'got', { type: it.type }); return true;
  }
  autoPick(p) {
    if (this.people.busy(p)) return;
    for (const [id, it] of this.state.items) if (it.type !== 'weapon' && Math.hypot(it.x - p.s.x, it.z - p.s.z) < RULES.pickR && Math.abs(it.y - p.s.y) < 1.8) this.grab(p, id, it);
  }

  // ---------- такт ----------
  tick(dtMs) {
    const dt = dtMs / 1000, s = this.state; this.now += dtMs; s.now = this.now;
    if (s.phase === 'end') { if (this.now >= s.endsAt) this.startRound((Math.random() * 2 ** 32) >>> 0); return; }
    if (this.mode === 'last' && this.lastStep()) return;
    if (this.now >= s.endsAt) return this.endRound();
    const want = zoneFor(this.p.size, this.world.half); if (this.live) s.zone = lastZone(this.full, this.now - this.t0); else s.zone = s.zone < want ? Math.min(want, s.zone + 20 * dt) : Math.max(want, s.zone - 2 * dt);
    this.stepFeed();
    for (const p of [...this.p.values()]) {
      if (p.dead) { if (this.now >= p.respawn) this.spawn(p); continue; }
      if (p.bot && !p.held) { if (p.human) this.people.think(p, dt); else if (this.now < p.stunT) this.limp(p, dt); else think(this, p, dt); }
      this.guard(p, dtMs); if (p.human) this.people.vitals(p, dt); else this.vitals(p, dt); if (!p.dead) { this.autoPick(p); this.tackle(p); } this.flags(p);
      { const yaw = p.human ? p.s.yaw : p.s.byaw; p.hist.push({ t: this.now, x: p.s.x, y: p.s.y, z: p.s.z, byaw: yaw, pitch: p.s.pitch, sp: Math.hypot(p.vx, p.vz), fw: -p.vx * Math.sin(yaw) - p.vz * Math.cos(yaw) }); } if (p.hist.length > 14) p.hist.shift();
    }
    this.people.stepShots(dt); this.people.stepZones(dt); this.stepBombs(dt); if (this.shOn) this.sh.step(dt); if (this.catOn) this.cats.step(dt); if (this.ratOn) this.rats.step(dt);
    for (const [id, l] of this.life) if (this.now > l.t) { this.life.delete(id); s.items.delete(id); }
    for (const [id, t] of this.refill) if (this.now > t) { this.refill.delete(id); s.empty.delete(id); }
  }
  lastStep() { // true — раунд щойно змінився
    const s = this.state; if (!this.live) { s.endsAt = this.now + LAST.roundMs; if (this.p.size < 2) { this.goAt = s.startAt = 0; return false; } if (!this.goAt) this.goAt = s.startAt = this.now + LAST.soonMs; if (this.now < this.goAt) return false; this.startRound((Math.random() * 2 ** 32) >>> 0); return true; }
    const t = this.now - this.t0; if (!this.shrunk && t > LAST.holdMs) { this.shrunk = true; this.emit('shrink', {}); }
    const L = [...this.p.values()], alive = L.filter((p) => !p.out); if (alive.length < 2) { this.endRound(); return true; }
    if (this.humans() && !alive.some((p) => !p.bot)) { this.botsT ||= this.now + LAST.botsOnlyMs; if (this.now > this.botsT) { this.endRound(); return true; } } else this.botsT = 0; // лишилися самі боти — не тримаємо людей
    return false;
  }
  limp(p, dt) { const s = p.s, o = { x: s.x, y: s.y, z: s.z, vx: p.vx, vy: p.vy, vz: p.vz, ground: p.ground, flying: false, airT: p.airT }; p.flags = 0; stepBird(o, { mx: 0, mz: 0, yaw: s.yaw, pitch: 0, canFly: false, limp: true }, dt, this.phys); Object.assign(p, { vx: o.vx, vy: o.vy, vz: o.vz, ground: o.ground, flying: false, airT: o.airT, air: !o.ground, speed: 0 }); s.x = o.x; s.y = o.y; s.z = o.z; }
  vitals(p, dt) {
    const flying = p.air && p.flags & F.FLY;
    const drain = p.hungry ? STRENGTH.hungry : STRENGTH.idle + (flying ? (p.flags & F.RUN ? STRENGTH.boost : STRENGTH.fly) * p.c.tire : 0); if (this.lv.regen && !p.bot && p.str > 0 && p.hp < p.c.hp && this.now - (p.sore ?? -1e9) > 5000 && p.outT <= 0) p.hp = Math.min(p.c.hp, p.hp + this.lv.regen * dt); p.str = Math.max(0, p.str - drain * (p.safe ? 0 : p.bot ? 1 : this.lv.hunger) * dt * (this.mode !== 'last' ? 1 : this.live ? LAST.tire : 0)); // без зерна сил має вистачити на весь раунд
    if (p.str <= 0) { p.starve += dt * 1000; if (p.starve > STRENGTH.starveGraceMs) this.hurtRaw(p, STRENGTH.starveDps * dt, 'hunger'); } else p.starve = 0;
    if (p.dead) return;
    if (this.state.feedPhase === 'feed' && !p.fed && p.flags & F.EAT && !p.air && this.nearFeed(p)) {
      p.dose = Math.min(1, p.dose + dt * 1000 / FEED.eatMs); p.str = Math.min(100, p.str + 100 * dt * 1000 / FEED.eatMs);
      if (p.dose >= 1 && !p.fed) { p.fed = true; p.hungry = false; p.str = 100; p.starve = 0; p.bombs = p.c.bombs; this.tell(p.id, 'fed', {}); }
    }
    if (p.flags & F.EAT && !p.air && p.str < 100 && this.people.bait(p)) { p.str = Math.min(100, p.str + 22 * dt); p.starve = 0; } // приманка голуб’ятника справді годує
    if (Math.max(Math.abs(p.s.x), Math.abs(p.s.z)) > this.state.zone) { p.outT += dt * 1000; if (p.outT > RULES.zoneGraceMs) this.hurtRaw(p, RULES.zoneDps * dt, 'zone'); } else p.outT = 0;
    if (p.dead) return;
    if (p.bombs < p.c.bombs) { p.bombT += dt * 1000; if (p.bombT > RULES.bombRegenMs * p.c.bombMs) { p.bombT = 0; p.bombs++; } }
    if (p.reload && this.now >= p.reload) { const g = p.guns[p.slot], w = weaponStats(g.id, g.mods, p.c), n = w.cost ? Math.min(w.mag - g.mag, Math.floor(p.ammo / w.cost)) : w.mag - g.mag; g.mag += n; p.ammo -= n * w.cost; p.reload = 0; }
    if (p.heal && this.now >= p.heal) { p.heal = 0; p.meds--; p.hp = Math.min(p.c.hp, p.hp + RULES.healHp); }
    if (p.use) { const c = this.world.containers[p.use.id]; if (!this.canOpen(p, c)) p.use = null; else if (this.now >= p.use.t) { p.use = null; this.open(p, c); } }
    const b = blockAt(this.world, p.s.x, p.s.z);
    if (b >= 0 && !p.explored.has(b)) { p.explored.add(b); p.parts++; this.tell(p.id, 'place', { b, n: p.explored.size, all: this.world.blocks.length }); }
  }
  hurtRaw(p, d, how) { if (p.safe) return; p.hp -= d; if (p.hp <= 0) this.kill(p, null, how); }
  nearFeed(p) { return this.state.feeds.some((f) => Math.hypot(f.x - p.s.x, f.z - p.s.z) < FEED.radius && Math.abs(f.y - p.s.y) < 2); }
  stepFeed() {
    const s = this.state; if (this.mode === 'last' || this.now < s.feedAt) return; // в «Останньому голубі» не годують: годівниця збирала б усіх під постріл в одну точку
    if (s.feedPhase === 'idle') { // люди виходять із зерном; щоразу інші місця, не менше двох, коли гравців четверо і більше
      const n = 1 + Math.floor(this.p.size / 4), Z = s.zone - 4, ok = this.world.feeds.filter((f) => Math.abs(f.x) < Z && Math.abs(f.z) < Z), fresh = ok.filter((f) => !this.lastFeeds.includes(f)), pool = fresh.length >= n ? fresh : ok.length ? ok : this.world.feeds;
      this.lastFeeds = pool.slice().sort(() => Math.random() - 0.5).slice(0, n); s.feeds.clear();
      for (const f of this.lastFeeds) { const q = new Feed(); q.x = f.x; q.y = f.y; q.z = f.z; q.who = Math.random() * 2 | 0; s.feeds.push(q); }
      s.feedPhase = 'warn'; s.feedAt = this.now + FEED.warnMs; this.emit('feed', { phase: 'warn' });
    } else if (s.feedPhase === 'warn') {
      s.feedPhase = 'feed'; s.feedAt = this.now + FEED.durationMs; for (const p of this.p.values()) { p.fed = false; p.dose = 0; p.exempt = false; } this.emit('feed', { phase: 'feed' });
    } else {
      s.feedPhase = 'idle'; s.feedAt = this.now + FEED.pauseMs - FEED.warnMs; s.feeds.clear();
      for (const p of this.p.values()) if (!p.dead && !p.human && !p.fed && !p.exempt && !p.safe) { p.hungry = true; this.tell(p.id, 'hungry', {}); }
      this.emit('feed', { phase: 'idle' });
    }
  }
  // приватний стан, який бачить лише сам гравець
  view(p) {
    return { hp: Math.ceil(p.hp), mx: p.c.hp, ar: Math.ceil(p.armor), st: Math.ceil(p.str), hu: p.hungry, do: +p.dose.toFixed(2), fed: p.fed || p.exempt, am: p.ammo, md: p.meds, pt: p.parts, bo: p.bombs, bs: p.boosts, lf: +p.life, cl: +p.claw, mt: +p.motor, nk: p.nukes, bt: p.boostT > this.now ? Math.round(p.boostT) : 0, sl: p.slot, g: p.guns.map((g) => g && [WEAPON_IDS.indexOf(g.id), g.mods, g.mag]), rl: p.reload ? Math.round(p.reload) : 0, rn: Math.round(p.reloadLen || 0), he: p.heal ? Math.round(p.heal) : 0, us: p.use ? [p.use.id, Math.round(p.use.t)] : 0, dead: p.dead ? (p.out ? 1 : Math.round(p.respawn)) : 0, out0: p.out ? 1 : 0, out: p.outT > 0, aw: +!!p.safe, ex: p.human ? this.world.blocks.map((_, i) => i) : [...p.explored], zz: p.stunT > this.now ? Math.round(p.stunT) : 0, hd: p.held ? 1 : 0, ...(p.human ? this.people.view(p) : {}) };
  }
}
