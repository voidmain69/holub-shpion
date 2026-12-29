import * as THREE from 'three/webgpu';
import META from '../../shared/models.json';
import { BIRD, RULES, FEED, WEAPONS, WEAPON_IDS, ITEMS, CONTAINERS, SHAHED, SLIDE, BOOST, TROPHY, isTrophy, itemFull, eyeOf, F, weaponStats, spreadOf, bloomAfter, CLASSES, MODES, TEAMS, LAST } from '../../shared/config.js';
import { makeWorld } from '../../shared/world.js';
import { Physics, stepBird, startSlide, stepCover, findWall, rayBird, rayBall, rayCat } from '../../shared/physics.js';
import { BirdView, SKIN } from './birds.js';
import { Fx } from './fx.js';
import { Voice } from './voice.js';
import { Shots } from './shots.js';
import { ShahedsView } from './shaheds.js';
import { CatsView } from './cats.js';
import { Hud, $ } from './hud.js';
import { play, flap, ear } from './sound.js';
import { keys, openMenu, closeMenu } from './controls.js';

const lerp = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NOVEL = { x: 0, y: 0, z: 0 }, NOPUSH = { x: 0, y: 4, z: 0 };
const DEBUG = new URLSearchParams(location.search).has('debug');

export class GameClient {
  constructor(view, room, onExit) {
    Object.assign(this, { view, room, onExit, cam: view.cam, id: room.sessionId, S: room.state });
    this.hud = new Hud(); this.fx = new Fx(view.scene); this.shots = new Shots(view.scene, this.fx, view.cam); this.sh = new ShahedsView(view.scene, this.fx, this.shots); this.cats = new CatsView(view.scene, this.fx, this.shots); this.shake = 0; this.birds = new Map(); this.keys = new Set(); this.mouse = { l: false, r: false };
    this.pos = { x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 0, ground: false, flying: false, airT: 0, cover: null }; this.yaw = 0; this.pitch = 0; this.byaw = 0; this.epoch = -1;
    this.nextFire = 0; this.bloom = 0; this.bloomT = 0; this.sendT = 0; this.off = null; this.side = 1; this.dist = 4.5; this.zoom = 1; this.eyeY = 1.35; this.recoil = 0; this.sens = +(localStorage.getItem('hs.sens') || 1); this.stats = weaponStats('pistol', 0); this.spread = 0.02; this.t = 0; this.hold = 0; this.cooT = 5;
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.v3 = new THREE.Vector3(); this.v4 = new THREE.Vector3(); this.v5 = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.aimAt = new THREE.Vector3(); this.abort = new AbortController(); this.bind(); this.net();
    $('#hud').hidden = false; $('#sens').value = this.sens; $('#pRoom').innerHTML = '<span></span><b></b>'; $('#pRoom').firstChild.textContent = (this.S.title ?? '').includes(room.roomId) ? 'Код кімнати' : this.S.title ?? ''; $('#pRoom').lastChild.textContent = room.roomId; $('#pRoom').lastChild.title = 'Код кімнати'; this.setPause(!DEBUG); this.voice = new Voice(room, () => this.S.birds); room.send('ready');
  }
  get serverNow() { return performance.now() + (this.off ?? 0); }
  get low() { return (this.pos.slide > 0 ? F.SLIDE : 0) | (this.sit ? F.SIT : 0); }
  get playing() { return DEBUG || !!document.pointerLockElement; }
  get last() { return this.S.mode === 'last'; } get live() { return this.last && this.S.birds.size > 1 && !this.S.startAt; } get team() { return this.S.birds?.get(this.id)?.team ?? 0; }
  ally(id) { return id !== this.id && !!this.team && this.S.birds.get(id)?.team === this.team; }
  ranking() { return [...this.S.birds.entries()].map(([id, s]) => ({ id, s })).sort((a, b) => (this.last && (a.s.place || (a.s.flags & F.GONE ? 99 : 0)) - (b.s.place || (b.s.flags & F.GONE ? 99 : 0))) || b.s.kills - a.s.kills || a.s.deaths - b.s.deaths); }

  // ---------- мережа ----------
  net() {
    const r = this.room, on = (t, f) => r.onMessage(t, f);
    r.onStateChange((s) => this.patch(s)); if (this.S?.seed) this.patch(this.S);
    on('me', (m) => { const was = this.me; this.me = m; const g = m.g[m.sl]; this.cls = CLASSES[this.S?.birds?.get(this.id)?.hero] ?? CLASSES[0]; this.stats = weaponStats(WEAPON_IDS[g[0]], g[1], this.cls); if (was && was.sl !== m.sl) play('weapon_change', { vol: 0.35 }); if (was && !was.rl && m.rl) play('reload', { vol: 0.4 }); if (m.dead && !was?.dead) { this.pos.cover = null; this.sit = false; this.pos.slide = 0; } if (!was?.bt && m.bt) { play('swing', { vol: 0.7, rate: 0.45 }); play('takeoff', { vol: 0.35, rate: 1.15 }); } });
    on('spawn', (m) => { this.teleport(m); this.yaw = m.yaw; this.pitch = 0; this.hud.deadBy = null; this.hold = this.t + 0.12; }); on('fix', (m) => this.teleport(m));
    on('shot', (m) => this.onShot(m)); on('bomb', (b) => { this.fx.bomb(b); play('swing', { vol: 0.4, rate: 0.7, at: b }); }); on('boom', (b) => { if (b.big) { this.fx.boom(b, this.phys); this.bang({ ...b, r: TROPHY.nuke.radius }); return; } this.fx.boom(b, this.phys); play('splat', { vol: 1, at: b }); });
    on('melee', (m) => { const b = this.birds.get(m.id); if (b) { b.view.swing = 1; play('swing', { vol: 0.5, at: b.cur }); } });
    on('push', (m) => { Object.assign(this.pos, { vx: m.x, vy: m.y, vz: m.z, ground: false, flying: false, airT: 0, cover: null, slide: 0 }); this.sit = false; this.hud.toast('Тебе збили підкатом!'); });
    on('tackle', (m) => { play('land', { vol: 0.8, rate: 0.7, at: m }); this.fx.burst(m.x, m.y + 0.2, m.z, 10, { color: [0xb8b0a0, 0x8f887a], speed: 4, size: 0.16, up: 3 }); });
    on('hit', (m) => { this.hud.hit(m); this.hud.number(m, this.t); play(m.kill ? 'kill' : 'hit', { vol: m.kill ? 0.55 : 0.4, rate: m.head ? 1.3 : 1 }); if (!m.shahed && !m.cat) this.fx.feathers(m.x, m.y + 0.8, m.z, 5, 0xdfe5ea); });
    on('hurt', (m) => { this.hud.hurt(m, this); play('hurt', { vol: 0.5 }); this.pos.cover && (this.pos.cover.peek *= 0.6); }); on('splat', (m) => { this.hud.spl = Math.max(this.hud.spl, m.k); });
    on('kill', (m) => { const n = (id) => this.S.birds.get(id)?.name, c = SKIN[this.S.birds.get(m.id)?.skin ?? 0]; this.fx.feathers(m.x, m.y + 0.7, m.z, 26, c, this.phys.floor(m.x, m.y + 0.5, m.z)); const vic = this.birds.get(m.id), kb = this.birds.get(m.by); if (vic) { const dx = kb ? m.x - kb.cur.x : 0, dz = kb ? m.z - kb.cur.z : 0, l = Math.hypot(dx, dz) || 1, pow = { shahed: 7, bomb: 5, hunger: 0, zone: 2 }[m.how] ?? 3.2; vic.push = { x: dx / l * pow, y: m.how === 'hunger' ? 1.5 : 4 + pow * 0.5, z: dz / l * pow }; } play('enemy_destroy', { vol: 0.5, at: m, rate: 1.3 }); this.hud.kill(m.by && n(m.by), n(m.id) ?? 'Голуб', m.how, m.head, m.by === this.id || m.id === this.id); if (m.id === this.id) this.hud.deadBy = m.by ? `Тебе збив ${n(m.by)}` : m.how === 'hunger' ? 'Ти помер від голоду' : m.how === 'zone' ? 'Тебе роздерли яструби' : m.how === 'cat' ? 'Тебе вполювала кішка' : m.how === 'shahed' ? 'Тебе накрило шахедом' : 'Ти підірвав сам себе'; });
    on('shahed', () => { play('bell', { vol: 0.45, rate: 0.6 }); this.hud.toast('Шахед у небі! Збий його або тікай із червоного кола'); }); on('downed', (m) => this.hud.toast(`Шахед збито! +${m.n} деталі. Трофеї впали під ним`));
    on('blast', (b) => this.bang(b));
    on('growl', (m) => this.cats.growl(m)); on('claw', (m) => { this.cats.claw(m); this.fx.feathers(m.x, m.y + 0.8, m.z, 7, SKIN[0]); });
    on('catdead', (m) => { this.cats.dead(m, this.phys); const n = this.S.birds.get(m.by)?.name; this.hud.log(n ? `${n} → Кішка` : 'Кішка загинула', m.by === this.id); if (m.by === this.id) this.hud.toast('Кішку вполювано! Забери трофеї'); });
    on('saved', (m) => { play('meow1', { vol: 0.7, at: m, rate: 1.2 }); this.fx.burst(m.x, m.y + 0.8, m.z, 26, { color: [0xff5d7e, 0xffa6b8, 0xffffff], speed: 6, size: 0.16, up: 7, g: 9, life: 1.1 }); if (m.id === this.id) this.hud.toast('Дев’яте життя врятувало тебе!'); });
    on('open', (m) => { const c = this.W?.containers[m.id]; if (c) { play('open', { vol: 0.6, at: c }); this.fx.burst(c.x, c.y + 1.5, c.z, 12, { color: [0xf4c542, 0x8a7a5a, 0xc9cdd2], speed: 4, size: 0.13, up: 5 }); } });
    on('got', (m) => { play('pickup', { vol: 0.45 }); this.hud.toast('+ ' + (m.type === 'weapon' ? WEAPONS[WEAPON_IDS[m.sub]].name : ITEMS[m.type] + (isTrophy(m.type) ? ': ' + TROPHY.info[m.type] : ''))); });
    on('shrink', () => { play('bell', { vol: 0.5, rate: 0.8 }); this.hud.toast('Зона звужується! Тримайся ближче до центру'); }); on('noteam', () => this.hud.toast('У тій зграї вже більше голубів. Спробуй пізніше'));
    on('fed', () => { play('coo', { vol: 0.6 }); this.hud.toast('Наївся! Сили й бомби відновлено'); }); on('hungry', () => { play('coo', { vol: 0.5, rate: 0.7 }); this.hud.toast('Ти пропустив годування. Шукай сухарі й чекай наступного'); });
    on('feed', (m) => { if (m.phase !== 'idle') play('bell', { vol: 0.5, rate: m.phase === 'feed' ? 1.2 : 0.9 }); }); on('place', (m) => { if (m.n > 1) { this.hud.toast(`${this.W.blocks[m.b].name} розвідано (${m.n} з ${m.all}), +1 деталь`); play('pickup', { vol: 0.3, rate: 0.7 }); } }); on('end', () => { play('kill', { vol: 0.6, rate: 0.7 }); this.setTune(false); });
    Object.assign(r.reconnection, { minUptime: 0, minDelay: 300, maxDelay: 2000, maxRetries: 14, maxEnqueuedMessages: 0 });
    r.onDrop(() => { this.lost = true; }); r.onReconnect(() => { this.lost = false; r.send('ready'); this.hud.toast('Зв’язок відновлено'); });
    r.onLeave((code) => { if (!this.gone) this.exit(code === 1000 ? '' : 'Зв’язок із кімнатою втрачено.'); });
  }
  bang(b) { this.sh.blast(b, this.phys); const p = this.pos; this.shake = Math.max(this.shake, 1 - Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) / (SHAHED.radius * 3.5)); }
  patch(s) {
    this.S = s; if (!s.birds || !s.maxPlayers) return; const t = performance.now(), off = s.now - t; this.off = this.off == null || Math.abs(off - this.off) > 1000 ? off : off > this.off ? off : lerp(this.off, off, 0.01);
    if (s.seed !== this.seed) { this.seed = s.seed; this.W = makeWorld(s.seed, s.maxPlayers, META); this.phys?.dispose(); this.phys = new Physics(this.W, META); this.fx.clear(); this.shots.clear(); this.sh.clear(); this.cats.clear(); this.city = this.view.setCity(this.W); this.hud.setWorld(this.W, META); this.pos.cover = null; this.fk = ''; this.hold = this.t + 0.2; this.spec = null; this.intro = true; }
    if (this.intro && s.birds.has(this.id)) { this.intro = false; const t = s.birds.get(this.id).team; this.hud.toast(s.mode === 'team' ? `Ти у зграї «${TEAMS[t].name}». Своїх не раниш` : s.mode === 'last' ? 'Одне життя. Шукай зброю в схованках!' : MODES.dm.info); }
    $('#swap').hidden = s.mode !== 'team'; if (this.team) $('#swap').textContent = `Перейти до зграї «${TEAMS[3 - this.team].name}»`;
    for (const [id, b] of this.birds) if (!s.birds.has(id)) { b.view.remove(); this.birds.delete(id); }
    for (const [id, b] of s.birds) { let q = this.birds.get(id); if (!q) { q = { view: new BirdView(b.skin, b.hat, b.hero).add(this.view.scene), buf: [], cur: { x: b.x, y: b.y, z: b.z, yaw: 0, pitch: 0, byaw: 0, flags: 0, weapon: 0, mods: 0 }, sp: 0, flap: 0, step: 0 }; this.birds.set(id, q); } q.view.setTeam(b.team); q.buf.push({ t: s.now, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch, byaw: b.byaw, flags: b.flags, weapon: b.weapon, mods: b.mods }); if (q.buf.length > 24) q.buf.shift(); }
    this.sh.sync(s.shaheds, s.now); this.cats.sync(s.cats, s.now); this.fx.setItems(s.items); const fk = s.feedPhase + [...s.feeds].map((f) => f.x + ',' + f.z).join(); if (fk !== this.fk) { this.fk = fk; this.fx.setFeeds([...s.feeds], s.feedPhase); }
  }
  teleport(m) { Object.assign(this.pos, { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, cover: null, slide: 0, ground: false, flying: this.pos.flying && m.yaw == null }); this.epoch = m.epoch; }
  onShot(m) {
    const b = this.birds.get(m.id); if (!b) return; const id = WEAPON_IDS[m.w], own = m.id === this.id; if (!own) { play(m.silent ? 'silenced' : id, { vol: m.silent ? 0.35 : 0.75, at: b.cur }); if (!m.silent) this.hud.shots.push({ x: b.cur.x, z: b.cur.z, t: this.serverNow }); }
    const from = own && this.scoped ? this.v1.set(this.pos.x, this.pos.y + 0.8, this.pos.z) : b.view.muzzle(this.v1), many = m.e.length > 1; if (!own) this.shotFx(b, m.w, m.silent);
    for (const [x, y, z, k] of m.e) {
      const to = this.v2.set(x, y, z); this.fx.tracer(from, to, own ? 0xffeeb0 : 0xffb27a); if (k === 1) this.shots.hit(to, from, this.city, this.phys, many); else if (k === 3) this.shots.metal(to, from); else if (k === 4) this.cats.wound(to); else if (k === 2) {
        let who = null, best = 6; for (const [id, q] of this.birds) { const d = id === m.id || q.cur.flags & F.DEAD ? 99 : Math.hypot(q.cur.x - x, q.cur.y + 0.6 - y, q.cur.z - z); if (d < best) { best = d; who = [id, q]; } }
        if (who) who[1].view.hurt = 1; this.shots.flesh(to, from, SKIN[who ? this.S.birds.get(who[0])?.skin ?? 0 : 0]);
      }
    }
  }
  // спалах, дим і гільза; свій постріл малюємо одразу, не чекаючи сервера
  shotFx(b, w, silent) {
    const own = b.view === this.birds.get(this.id)?.view; b.view.fire(w, silent); if (own && this.scoped) return; const c = b.cur, cp = Math.cos(c.pitch);
    this.shots.fire(b.view.muzzle(this.v3), this.v4.set(-Math.sin(c.yaw) * cp, Math.sin(c.pitch), -Math.cos(c.yaw) * cp), this.v5.set(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), w, { silent, own, floor: b.floor });
  }

  // ---------- керування ----------
  bind() {
    const o = { signal: this.abort.signal }, c = $('#c'), on = (t, f, el = window) => el.addEventListener(t, f, o); const lock = () => { if (!DEBUG) c.requestPointerLock({ unadjustedMovement: true })?.catch?.(() => c.requestPointerLock()); this.setPause(false); };
    on('click', lock, $('#resume')); on('click', () => { if (!this.playing && !this.tuning) lock(); }, c); on('click', () => this.exit(), $('#leave')); on('click', () => this.room.send('team'), $('#swap'));
    on('click', async () => { const u = `${location.origin}/#${this.room.roomId}`; try { await navigator.clipboard.writeText(u); $('#copy').textContent = 'Посилання скопійовано'; setTimeout(() => ($('#copy').textContent = 'Запросити друзів'), 2500); } catch { $('#copy').textContent = u; } }, $('#copy')); on('input', (e) => { this.sens = +e.target.value; localStorage.setItem('hs.sens', this.sens); }, $('#sens'));
    on('pointerlockchange', () => { if (!document.pointerLockElement) { this.release(); if (!this.tuning) this.setPause(true); } else this.setPause(false); }, document);
    on('mousemove', (e) => { if (!this.playing || this.tuning) return; const k = 0.0021 * this.sens / this.zoom; this.yaw = wrap(this.yaw - e.movementX * k); this.pitch = clamp(this.pitch - e.movementY * k, -1.5, 1.5); });
    on('mousedown', (e) => { if (!this.playing || this.tuning) return; if (e.button) e.preventDefault(); this.down('Mouse' + e.button); }); on('mouseup', (e) => { if (e.button > 2) e.preventDefault(); this.up('Mouse' + e.button); }); on('contextmenu', (e) => e.preventDefault());
    on('wheel', (e) => { if (!this.playing || !this.me || this.tuning) return; for (let i = 1; i <= 3; i++) { const n = (this.me.sl + (e.deltaY > 0 ? i : 3 * i - i)) % 3; if (this.me.g[n] && n !== this.me.sl) { this.room.send('slot', n); break; } } });
    on('keydown', (e) => {
      const a = keys.action(e.code), typing = !$('#pause').hidden || (!this.playing && /^(INPUT|SELECT)$/.test(e.target?.tagName)); if (a && !typing && (this.playing || a === 'score')) e.preventDefault(); if (e.repeat || typing) return;
      if (this.tuning && (a === 'tune' || e.code === 'Escape')) { this.setTune(false); lock(); return; } if (!this.playing || this.tuning) { if (a === 'score') this.keys.add(a); return; } this.down(e.code);
    });
    on('keyup', (e) => this.up(e.code)); on('blur', () => this.release());
  }
  // this.keys — затиснуті ДІЇ, а не клавіші: яка кнопка їх викликала, вирішує keys
  down(code) { const a = keys.action(code); if (!a) return; this.keys.add(a); if (a === 'fire') this.mouse.l = this.click = true; else if (a === 'aim') this.mouse.r = true; else if (a === 'talk') this.voice.talk(true); this.press(a); }
  up(code) { const a = keys.action(code); if (!a) return; this.keys.delete(a); if (a === 'fire') this.mouse.l = false; else if (a === 'aim') this.mouse.r = false; else if (a === 'talk') this.voice.talk(false); }
  release() { this.voice.talk(false); this.keys.clear(); this.mouse.l = this.mouse.r = false; }
  press(a) {
    const m = this.me, r = this.room, p = this.pos; if (m?.out0 && a === 'fire') this.nextSpec(1); if (!m || m.dead) return; const n = { gun1: 0, gun2: 1, gun3: 2 }[a];
    if (n != null) { if (m.g[n]) r.send('slot', n); } else if (a === 'reload') r.send('reload'); else if (a === 'heal') r.send('heal'); else if (a === 'tune') this.setTune(true);
    else if (a === 'bomb') { this.send(true); r.send('bomb'); if (!m.bo) play('empty'); } else if (a === 'melee') { this.send(true); r.send('melee'); const me = this.birds.get(this.id); if (me) me.view.swing = 1; }
    else if (a === 'cover') { if (p.cover) p.cover = null; else if (p.ground) { p.cover = findWall(this.phys, p); if (p.cover) { this.sit = false; p.slide = 0; play('land', { vol: 0.4 }); } else this.hud.toast('Підійди ближче до стіни'); } }
    else if (a === 'sit') { if (p.ground && !(p.slide > 0)) { this.sit = !this.sit; p.cover = null; play('land', { vol: 0.25, rate: 1.3 }); } }
    else if (a === 'slide') this.trySlide(); else if (a === 'boost') { if (!m.bs) this.hud.toast('Прискорювача немає. Шукай у гніздах, на дахах і в баках'); else if (m.bt > this.serverNow) this.hud.toast('Прискорення ще діє'); else if (!p.flying || m.st <= 0) this.hud.toast('Прискорювач діє лише в польоті: спершу злети'); else { this.send(true); r.send('boost'); } }
    else if (a === 'use' && this.near?.item) r.send('take', this.near.item);
  }
  // вибув — дивиться за тими, хто ще живий; клік перемикає
  alive() { return [...this.birds].filter(([id, b]) => id !== this.id && !(b.cur.flags & F.DEAD)).map(([id]) => id); }
  nextSpec(step) { const L = this.alive(); this.spec = L.length ? L[(Math.max(0, L.indexOf(this.spec)) + step) % L.length] : null; }
  trySlide() {
    const p = this.pos, K = this.keys; if (!p.ground || p.slide > 0 || this.eating || this.S.phase !== 'play' || this.t < this.hold || this.t < (this.slideCd ?? 0)) return; if (this.me.st < SLIDE.cost) { this.hud.toast('Замало сил для підкату'); return; }
    this.slideCd = this.t + SLIDE.cooldownMs / 1000; this.sit = false; this.send(true); this.room.send('slide'); startSlide(p, { yaw: this.yaw, mx: (K.has('right') ? 1 : 0) - (K.has('left') ? 1 : 0), mz: (K.has('fwd') ? 1 : 0) - (K.has('back') ? 1 : 0) }); this.send(true); play('swing', { vol: 0.5, rate: 0.6 }); play('land', { vol: 0.35, rate: 0.8 });
  }
  setPause(on) { if (on) openMenu(); else closeMenu(); } setTune(on) { this.tuning = on; $('#tune').hidden = !on; this.hud.tk = ''; this.hud.ts = null; if (on) { this.release(); document.exitPointerLock?.(); } }
  exit(msg = '') { if (this.gone) return; this.gone = true; closeMenu(); this.voice.dispose(); this.abort.abort(); document.exitPointerLock?.(); this.room.leave().catch(() => {}); for (const b of this.birds.values()) b.view.remove(); this.fx.clear(); this.sh.dispose(); this.cats.clear(); for (const m of [this.fx.pm, this.fx.tm, this.fx.dm, this.fx.gm, this.shots.m]) { m.removeFromParent(); m.dispose(); } this.phys?.dispose(); this.phys = null; $('#hud').hidden = true; for (const q of ['#pause', '#tune', '#score', '#dead']) $(q).hidden = true; this.onExit(msg); }

  send(force) {
    if (this.lost || this.epoch < 0 || !this.me || this.me.dead || (!force && this.t < this.sendT)) return; this.sendT = this.t + 0.045; const p = this.pos, f = (p.flying ? F.FLY : 0) | (p.cover ? F.COVER : 0) | (this.aim ? F.AIM : 0) | (this.eating ? F.EAT : 0) | (this.running ? F.RUN : 0) | this.low, q = (v) => Math.round(v * 1000) / 1000;
    this.room.send('m', [this.epoch, q(p.x), q(p.y), q(p.z), q(this.yaw), q(this.pitch), q(this.byaw), f]);
  }

  // ---------- кадр ----------
  frame(dt) {
    this.t += dt; if (!this.phys || !this.me || !this.S?.phase) return; const me = this.me, K = this.keys, p = this.pos, live = !me.dead && this.S.phase === 'play', act = live && this.playing && !this.tuning && this.t > this.hold; if (!act) this.click = false;
    this.look(act); const eatNow = act && this.near?.feed && K.has('use') && p.ground && !(p.slide > 0); if (eatNow && !this.eating) { p.cover = null; this.sit = false; } this.eating = !!eatNow; this.aim = act && this.mouse.r && !this.eating; const sc = this.stats.zoom >= 3;
    const i = { cls: this.cls, mx: 0, mz: 0, yaw: this.yaw, pitch: this.pitch, jump: false, down: false, run: false, canFly: me.st > 0, slow: this.aim, aim: this.aim, sit: false, boost: me.bt > this.serverNow, motor: !!me.mt }; if (act && !this.eating) { i.mx = (K.has('right') ? 1 : 0) - (K.has('left') ? 1 : 0); i.mz = (K.has('fwd') ? 1 : 0) - (K.has('back') ? 1 : 0); i.jump = K.has('jump'); i.down = K.has('cover') && !p.ground; i.run = K.has('run'); }
    if (!p.ground || i.jump || (i.run && (i.mx || i.mz))) this.sit = false; i.sit = !!this.sit; // стрибок і біг піднімають на лапи
    if (live && this.t > this.hold) { const wasG = p.ground, wasF = p.flying; if (p.cover) { if (!stepCover(p, i, dt, this.phys)) { p.cover = null; } } else stepBird(p, i, dt, this.phys); if (wasG && !p.ground && p.vy > 4) play('jump_a', { vol: 0.25 }); if (!wasG && p.ground && !p.cover) play('land', { vol: 0.25 }); if (!wasF && p.flying) { play('takeoff', { vol: 0.3 }); this.effort = 0; } this.effort = (this.effort ?? 0) + ((i.jump ? 1 : i.boost ? 0.8 : p.vy < -3 ? 0 : 0.3) - (this.effort ?? 0)) * (1 - Math.exp(-2.5 * dt)); }
    // effort: набір висоти чутно, рівний політ тихий, униз голуб планерує мовчки
    this.running = i.run && (i.mx || i.mz); this.air = !p.ground && !p.cover; const sp = Math.hypot(p.vx, p.vz); if (p.cover && !this.aim) this.byaw = Math.atan2(p.cover.dx, p.cover.dz); else this.byaw = this.yaw;
    this.bloom = bloomAfter(this.bloom, dt * 1000); this.spread = spreadOf(this.stats, { air: this.air, cover: !!p.cover, aim: this.aim, sit: !!this.sit, speed: Math.hypot(p.vx, p.vy, p.vz), bloom: this.bloom }); this.camera(dt, sc, live); if (act) this.shoot(); this.click = false; this.send();
    if (this.near?.box != null && act && K.has('use')) { if (this.using !== this.near.box) { this.using = this.near.box; this.send(true); this.room.send('use', this.near.box); } } else if (this.using != null) { this.using = null; this.room.send('use', -1); }
    this.others(dt, sp); this.sh.update(dt, this.serverNow - 100); this.cats.update(dt, this.serverNow - 100, this.phys, this.cam.position); this.fx.update(dt, this.cam.position, this.phys); this.shots.update(dt); this.city.leaves(dt, this.cam.position, this.fx, this.phys); this.city.update(this.t, this.cam.position, this.S.empty, this.S.zone); this.hud.update(this, dt); this.voice.update(); this.hud.score(this, this.S.phase === 'end' || K.has('score')); if (this.tuning) this.hud.tune(this);
    if (this.eating && (this.peckT = (this.peckT ?? 0) - dt) < 0) { this.peckT = 0.24; play('peck', { vol: 0.35 }); }
  }
  look() { // що поруч: зброя, схованка, зерно
    const p = this.pos, me = this.me; this.near = null; this.prompt = null; if (me.dead || this.S.phase !== 'play') return; let bd = 3, full = null;
    for (const [id, it] of this.S.items) { const d = Math.hypot(it.x - p.x, it.y - p.y, it.z - p.z); if (d >= bd) continue; if (it.type === 'weapon') { bd = d; this.near = { item: id }; this.prompt = { text: 'Взяти: ' + WEAPONS[WEAPON_IDS[it.sub]].name }; } else if (!itemFull(it.type, me)) { bd = d; this.near = { item: id }; this.prompt = { text: 'Взяти: ' + ITEMS[it.type] }; } else full ??= it.type; } if (this.near) return;
    if (this.S.feedPhase === 'feed' && !me.fed) for (const f of this.S.feeds) if (Math.hypot(f.x - p.x, f.z - p.z) < FEED.radius) { this.near = { feed: true }; this.prompt = { text: p.ground ? 'Тримай, щоб клювати' : 'Приземлись', k: me.do }; return; }
    bd = 4.2; for (const c of this.W.containers) { if (this.S.empty.has('' + c.id)) continue; const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd && Math.abs(c.y - p.y) < 4.8) { bd = d; this.near = { box: c.id }; this.prompt = { text: 'Обшукати: ' + CONTAINERS[c.type].toLowerCase(), k: me.us && me.us[0] === c.id ? 1 - (me.us[1] - this.serverNow) / (RULES.openMs * this.cls.open) : 0 }; } }
    if (!this.near && full) this.prompt = { text: { med: `Ліків уже максимум (${RULES.medsMax}), і ти здоровий`, ammo: 'Набоїв уже максимум', armor: 'Броня ціла', bread: 'Ти ситий', boost: `Прискорювачів уже максимум (${BOOST.max})`, nuke: 'Боєголовок уже максимум' }[full] ?? 'Такий трофей у тебе вже є', info: true };
  }
  camera(dt, sc, live) {
    if (!this.me.out0) { this.outT = null; this.spec = null; } else { this.outT ??= this.t + (this.S.birds.get(this.id)?.flags & F.GONE ? 0 : 2.6); if (this.t > this.outT && (!this.spec || !this.birds.has(this.spec) || this.birds.get(this.spec).cur.flags & F.DEAD)) this.nextSpec(0); } const spec = this.spec && this.birds.get(this.spec);
    const p = this.pos, c = this.cam, k = 1 - Math.exp(-14 * dt), cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); this.recoil *= Math.exp(-9 * dt);
    this.scoped = this.aim && sc; this.zoom = lerp(this.zoom, this.aim ? this.stats.zoom : 1, k); const fov = Math.atan(Math.tan((p.flying && this.me.bt > this.serverNow ? 90 : p.slide > 0 ? 80 : p.flying && this.running ? 78 : 70) * Math.PI / 360) / this.zoom) * 360 / Math.PI; if (Math.abs(fov - c.fov) > 0.05) { c.fov = lerp(c.fov, fov, 0.5); c.updateProjectionMatrix(); }
    if (p.cover?.edge) this.want = Math.sign(p.cover.edge * (p.cover.tx * rx + p.cover.tz * rz)) || 1; else this.want = 1; this.side = lerp(this.side, this.want, 1 - Math.exp(-8 * dt)); this.dist = lerp(this.dist, this.aim ? 2.4 : p.flying ? 5.6 : 4.3, k); this.eyeY = lerp(this.eyeY, (this.aim ? 1.25 : 1.45) - (this.low ? 0.4 : 0), k);
    const body = spec ? spec.cur : !live && this.birds.get(this.id)?.view.fell, at = body || p, px = at.x, py = at.y - (body || p.cover ? 0 : p.rise || 0) + this.eyeY, pz = at.z; if (this.scoped) { c.position.set(px + fx * 0.2, p.y + eyeOf(this.low) + 0.12, pz + fz * 0.2); } else {
      const s = this.side * (this.aim ? 0.75 : 0.95), sl = Math.abs(s), sd = Math.sign(s), h = Math.max(0.1, this.phys.ray(px, py, pz, rx * sd, 0, rz * sd, sl + 0.25) - 0.25) * sd, ax = px + rx * Math.min(sl, Math.abs(h)) * sd, az = pz + rz * Math.min(sl, Math.abs(h)) * sd, d = Math.max(0.3, this.phys.ray(ax, py, az, -fx, -fy, -fz, this.dist + 0.25) - 0.25); this.cd = Math.min(d, lerp(this.cd ?? d, d, 1 - Math.exp(-7 * dt))); c.position.set(ax - fx * this.cd, py - fy * this.cd, az - fz * this.cd); }
    this.shake = Math.max(0, this.shake - dt * 1.3); const q = this.shake ** 2 * 0.07; c.rotation.set(this.pitch + this.recoil + Math.sin(this.t * 71) * q, this.yaw + Math.sin(this.t * 57) * q, Math.sin(this.t * 43) * q, 'YXZ'); c.updateMatrixWorld(); Object.assign(ear, { x: c.position.x, y: c.position.y, z: c.position.z, yaw: this.yaw });
    // точка прицілювання: промінь із камери у світ і голубів
    const o = c.position, near = this.scoped ? 0 : this.cd ?? 0; let t = near + this.phys.ray(o.x + fx * near, o.y + fy * near, o.z + fz * near, fx, fy, fz, 200); this.lookAt = null; for (const [id, b] of this.birds) { if (id === this.id || b.cur.flags & F.DEAD) continue; const h = rayBird(o.x, o.y, o.z, fx, fy, fz, b.cur, b.cur.flags); if (h && h.t > near && h.t < t) { const q = this.S.birds.get(id), own = this.ally(id); if (!own) t = h.t; this.lookAt = q && `${own ? 'Свій: ' : ''}${q.name} · ${CLASSES[q.hero].name}`; } } for (const d of this.sh.m.values()) { const h = rayBall(o.x, o.y, o.z, fx, fy, fz, d.cur, SHAHED.hitR); if (h != null && h > near && h < t) { t = h; this.lookAt = `Шахед · ${d.hp}%`; } } for (const q of this.cats.m.values()) { const h = rayCat(o.x, o.y, o.z, fx, fy, fz, q.cur); if (h && h.t > near && h.t < t) { t = h.t; this.lookAt = `Кішка · ${q.hp}%`; } } this.aimAt.set(o.x + fx * t, o.y + fy * t, o.z + fz * t);
  }
  shoot() {
    const me = this.me, s = this.stats, now = performance.now(); if (this.eating || !(s.auto ? this.mouse.l : this.click) || now < this.nextFire || me.rl || me.he) return; if (WEAPON_IDS[me.g[me.sl][0]] === 'beak') { this.nextFire = now + 1000 / s.rate; this.press('melee'); return; } if (me.g[me.sl][2] <= 0) { if (this.click) { play('empty', { vol: 0.5 }); this.room.send('reload'); } return; }
    this.nextFire = now + 1000 / s.rate; const p = this.pos, d = this.dir.set(this.aimAt.x - p.x, this.aimAt.y - p.y - eyeOf(this.low), this.aimAt.z - p.z); if (d.length() < 1.6) d.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); d.normalize();
    this.send(true); this.room.send('fire', { d: [d.x, d.y, d.z], t: this.serverNow - 100 }); this.bloom = Math.min(0.06, this.bloom + s.bloom); this.recoil += Math.min(0.05, s.bloom * 1.6 + 0.006); const b = this.birds.get(this.id); if (b) this.shotFx(b, me.g[me.sl][0], s.silent); play(s.silent ? 'silenced' : WEAPON_IDS[me.g[me.sl][0]], { vol: s.silent ? 0.4 : 0.55 });
  }
  others(dt, mySpeed) {
    const rt = this.serverNow - 100, now = this.t; for (const [id, b] of this.birds) {
      const c = b.cur; let sp;
      if (id === this.id) { const p = this.pos, s = b.buf.at(-1), g = this.me.g[this.me.sl]; Object.assign(c, { x: p.x, y: p.y - (p.cover ? 0 : p.rise || 0), z: p.z, yaw: this.yaw, pitch: this.pitch, byaw: this.byaw, weapon: g[0], mods: g[1], flags: (s.flags & (F.PROT | F.ARMOR | F.HELM | F.GONE)) | (this.me.dead ? F.DEAD : 0) | (this.me.rl && !this.me.dead ? F.RELOAD : 0) | (p.flying ? F.FLY : 0) | (p.cover ? F.COVER : 0) | (this.aim ? F.AIM : 0) | (this.eating ? F.EAT : 0) | (this.running ? F.RUN : 0) | this.low | (this.me.bt > this.serverNow ? F.BOOST : 0) | (this.me.mt ? F.MOTOR : 0) }); sp = mySpeed; b.vel = { x: p.vx, y: p.vy, z: p.vz }; } else {
        const B = b.buf; let i = B.length - 1; while (i > 0 && B[i - 1].t > rt) i--; const q = B[i], a = B[Math.max(0, i - 1)], k = q.t > a.t ? clamp((rt - a.t) / (q.t - a.t), 0, 1.6) : 1, jump = Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z) > 6, ox = c.x, oy = c.y, oz = c.z; if (jump) Object.assign(c, q); else { c.x = lerp(a.x, q.x, k); c.y = lerp(a.y, q.y, k); c.z = lerp(a.z, q.z, k); const w = 1 - Math.exp(-18 * dt); c.yaw = wrap(c.yaw + wrap(q.yaw - c.yaw) * w); c.byaw = wrap(c.byaw + wrap(q.byaw - c.byaw) * w); c.pitch = lerp(c.pitch, q.pitch, w); c.flags = q.flags; c.weapon = q.weapon; c.mods = q.mods; } b.sp = lerp(b.sp, Math.min(27, Math.hypot(c.x - ox, c.z - oz) / Math.max(dt, 0.001)), 0.2); sp = b.sp; if (!jump && !(c.flags & F.DEAD)) { const v = (b.vel ??= { x: 0, y: 0, z: 0 }), t = Math.max(dt, 0.001); v.x = lerp(v.x, (c.x - ox) / t, 0.2); v.y = lerp(v.y, (c.y - oy) / t, 0.2); v.z = lerp(v.z, (c.z - oz) / t, 0.2); } }
      if ((b.floorT = (b.floorT ?? 0) - dt) < 0) { b.floorT = id === this.id ? 0 : 0.12; b.floor = this.phys.floor(c.x, c.y + 0.4, c.z); } if (c.flags & F.GONE) { b.view.g.visible = b.view.sh.visible = false; continue; } if (c.flags & F.DEAD) { b.view.fall(c, dt, b.vel ?? NOVEL, b.push ?? NOPUSH, this.phys, this.fx, SKIN[this.S.birds.get(id)?.skin ?? 0]); if (id === this.id && this.cd < 0.8) b.view.g.visible = false; continue; }
      { // торкнувся землі — присів і збив пил, злетів — витягнувся
        const vy = b.vel?.y ?? 0, on = !(c.flags & F.FLY) && c.y - b.floor < 0.12; if (b.on === false && on) { const k = clamp(-(b.fallV ?? 0) / 14, 0, 1); if (k > 0.12) { b.view.bounce(-2 - k * 4.5); this.shots.dust(c.x, b.floor, c.z, k, this.city.colorAt(c.x, b.floor, c.z)); } b.fallV = 0; }
        else if (b.on && !on && vy > 1.5) { b.view.bounce(2.6); this.shots.dust(c.x, b.floor, c.z, 0.25, this.city.colorAt(c.x, b.floor, c.z)); } if (!on) b.fallV = Math.min((b.fallV ?? 0) * Math.exp(-4 * dt), vy); b.on = on;
      }
      b.push = null; const was = b.view.rl; const ox = c.x - this.cam.position.x, oy = c.y + 0.7 - this.cam.position.y, oz = c.z - this.cam.position.z, far = Math.hypot(ox, oy, oz) / this.zoom, seen = this.cam.getWorldDirection(this.v1).dot(this.v2.set(ox, oy, oz)) > -3; b.view.update(c, dt, sp, b.floor, now, id === this.id ? 1 : !seen || far > 60 ? 4 : far > 28 ? 2 : 1); if (b.view.ejected && b.view.g.visible) { b.view.clip.getWorldPosition(this.v1); this.fx.burst(this.v1.x, this.v1.y, this.v1.z, 1, { color: 0x2b2e33, speed: 0.6, size: 0.17, life: 0.9, up: 0.5, g: 16 }); } if (id !== this.id && was < 0 && b.view.rl >= 0) play('reload', { vol: 0.35, at: c }); if (id === this.id && (this.scoped || this.cd < 0.8)) b.view.g.visible = false;
      if (c.flags & (F.SLIDE | F.BOOST) && !(c.flags & F.DEAD) && (b.puff = (b.puff ?? 0) - dt) < 0) { b.puff = c.flags & F.SLIDE ? 0.05 : 0.035; if (c.flags & F.SLIDE) this.shots.puff(c.x, c.y + 0.15, c.z, Math.random() - 0.5, 0.7, Math.random() - 0.5, 0.25, 0.9, 0.55, 0xc9c1b0, 0.5); else if (c.flags & F.FLY) this.shots.puff(c.x + Math.sin(c.byaw) * 0.7, c.y + 0.4, c.z + Math.cos(c.byaw) * 0.7, 0, 0.3, 0, 0.4, 0.08, 0.5, Math.random() < 0.3 ? 0xffe14d : 0x3fe0ff, 0.75, true); }
      if (c.flags & F.MOTOR && c.flags & F.FLY && !(c.flags & F.BOOST) && (b.mo = (b.mo ?? 0) - dt) < 0) { b.mo = 0.09; this.shots.puff(c.x + Math.sin(c.byaw) * 0.6, c.y + 0.35, c.z + Math.cos(c.byaw) * 0.6, 0, 0.2, 0, 0.26, 0.06, 0.28, 0xff9a35, 0.75, true); }
      b.flap -= dt; if (b.view.beat && b.flap < 0 && !(id !== this.id && (b.vel?.y ?? 0) < -4)) { b.flap = 0.16; if (id === this.id) flap({ vol: 0.22 * this.effort }); else flap({ vol: 0.32, at: c }); }
    }
    if ((this.cooT -= dt) < 0) { this.cooT = 5 + Math.random() * 8; const l = [...this.birds.values()].filter((b) => !(b.cur.flags & F.DEAD)); if (l.length) play('coo', { vol: 0.35, at: l[Math.random() * l.length | 0].cur, jitter: 0.15 }); }
  }
}
