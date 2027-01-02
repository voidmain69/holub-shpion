import { Client } from '@colyseus/sdk';
import META from '../../shared/models.json';
import { SKINS, HATS, HEROES, CLASSES, LIMITS, MODES, LEVELS, EXTRAS, hasPeople, canBeHuman } from '../../shared/config.js';
import { HUMANS } from '../../shared/humans.js';
import { HumanView } from './humans.js';
import { initPhysics } from '../../shared/physics.js';
import { makeWorld } from '../../shared/world.js';
import { createView, QUALITY, qualityId } from './view.js';
import { BirdView, SKIN } from './birds.js';
import { GameClient } from './game.js';
import { $, help } from './hud.js';
import { keys, openMenu } from './controls.js';
import { blurPane } from './blur.js';
import { setVolume } from './sound.js';

const store = (k, d) => localStorage.getItem('hs.' + k) ?? d, save = (k, v) => localStorage.setItem('hs.' + k, v), css = (h) => '#' + h.toString(16).padStart(6, '0');
const me = { name: store('name', ''), skin: +store('skin', 0), hat: +store('hat', 1), hero: +store('hero', 0), human: +store('human', 0), side: +store('side', 2) }; const opt = { minutes: 10, secret: false, mode: 'dm', level: Object.hasOwn(LEVELS, store('level', '')) ? store('level', '') : 'normal' }; for (const k in EXTRAS) opt[k] = { 0: false, 1: true }[store('x.' + k, '')] ?? EXTRAS[k].on;
const net = new Client(location.origin.replace(/^http/, 'ws')); let view, game = null, lobby = null, model = null, stage, busy = false;

try {
  [view] = await Promise.all([createView($('#c')), initPhysics()]);
} catch (e) { console.error(e); $('#boot').textContent = 'Браузер не зміг запустити 3D-графіку. Онови його або ввімкни апаратне прискорення.'; throw e; }

// ---------- лобі ----------
function chips(el, list, cur, pick, dress) { el.replaceChildren(...list.map((t, i) => { const b = document.createElement('button'); b.type = 'button'; if (dress) dress(b, i); else b.textContent = t; b.title = t; b.ariaLabel = t; b.ariaPressed = i === cur; b.onclick = () => { [...el.children].forEach((q) => (q.ariaPressed = q === b)); pick(i); }; return b; })); }
const redo = () => { model?.remove(); model = (me.side === 1 ? new HumanView(me.human) : new BirdView(me.skin, me.hat, me.hero)).add(view.scene); };
chips($('#heroes'), HEROES, me.hero, (i) => { save('hero', (me.hero = i)); redo(); traits(); });
// риси класу: смужка від середини — праворуч краще, ніж звичайно, ліворуч гірше
function traits() { const c = CLASSES[me.hero] ?? CLASSES[0]; card('#cls', c, [['Здоров’я', c.hp / 100], ['Політ', c.fly], ['Біг', c.walk], ['Влучність із землі', 1 / c.spread], ['Влучність на льоту', 1 / c.air], ['Дзьоб і підкат', c.melee]]); const h = HUMANS[me.human]; card('#man', { name: h.name + ', ' + h.job, info: h.info }, [['Здоров’я', h.hp / 840], ['Біг', h.run / 14.8], ['Драбина', h.climb / 9 > 1 ? 1.25 : 1]]); }
function card(at, c, R) {
  const p = document.createElement('p'), b = document.createElement('b'), g = document.createElement('div'); b.textContent = c.name + '. '; p.append(b, c.info); g.className = 'traits';
  for (const [n, v] of R) { const e = document.createElement('div'), s = document.createElement('span'), i = document.createElement('i'), k = Math.sign(Math.round((v - 1) * 100)) * Math.min(1, Math.abs(Math.log(v) / 0.26) ** 0.7), bar = document.createElement('em'); s.textContent = n; bar.className = k < 0 ? 'low' : ''; bar.style.cssText = `left:${k < 0 ? 50 + k * 50 : 50}%;width:${Math.abs(k) * 50}%`; i.append(bar); e.title = `${n}: ${v === 1 ? 'як у всіх' : (v > 1 ? '+' : '−') + Math.round(Math.abs(v - 1) * 100) + '%'}`; e.append(s, i); g.append(e); }
  $(at).replaceChildren(p, g);
}
traits();
const sides = () => { const m = me.side === 1; for (const e of document.querySelectorAll('.birdy')) e.hidden = m; for (const e of document.querySelectorAll('.manly')) e.hidden = !m; $('#sideI').textContent = m ? 'Діє в кімнатах «Люди проти голубів» і «Кожен за себе» з увімкненими людьми. В інших будеш голубом.' : ''; };
let modeInfo = () => {}; chips($('#side'), ['Голуба', 'Людину'], me.side === 1 ? 1 : 0, (i) => { save('side', (me.side = i ? 1 : 2)); sides(); redo(); if (!i) modeInfo(); if (i) $('#mMode').children[Object.keys(MODES).indexOf('people')].click(); }); sides();
chips($('#people'), HUMANS.map((h) => h.name), me.human, (i) => { save('human', (me.human = i)); redo(); traits(); });
chips($('#skins'), SKINS, me.skin, (i) => { save('skin', (me.skin = i)); redo(); }, (b, i) => (b.style.background = `linear-gradient(135deg,${css(SKIN[i][0])} 55%,${css(SKIN[i][2])} 55%)`));
chips($('#hats'), HATS, me.hat, (i) => { save('hat', (me.hat = i)); redo(); });
chips($('#mMin'), LIMITS.minutes.map((m) => m + ' хв'), 1, (i) => (opt.minutes = LIMITS.minutes[i])); { if (me.side === 1) opt.mode = 'people'; const M = Object.keys(MODES), show = modeInfo = () => {
  const no = me.side === 1 && !canBeHuman(opt.mode, opt.people); $('#mModeI').textContent = no ? (opt.mode === 'dm' ? 'Людей вимкнено: гратимеш голубом. Щоб бути людиною, увімкни «Люди» нижче.' : 'У цьому режимі гратимеш голубом. Щоб бути людиною, вибери «Люди проти голубів».') : MODES[opt.mode].info; $('#mModeI').classList.toggle('warn', no); $('#mMinF').hidden = opt.mode === 'last';
  // хто в місті: кожну кнопку вмикають окремо; людей частина режимів задає сама
  const fixed = opt.mode === 'people' || opt.mode === 'last'; $('#mExtra').replaceChildren(...Object.keys(EXTRAS).map((k) => { const b = document.createElement('button'), lock = k === 'people' && fixed, on = k === 'people' ? hasPeople(opt.mode, opt.people) : opt[k]; b.type = 'button'; b.textContent = EXTRAS[k].name; b.ariaPressed = on; b.disabled = lock; b.onclick = () => { save('x.' + k, +(opt[k] = !opt[k])); show(); $('#mExtra').children[Object.keys(EXTRAS).indexOf(k)].focus(); }; return b; }));
  $('#mExtraI').textContent = opt.mode === 'people' ? 'У цьому режимі люди є завжди.' : opt.mode === 'last' ? 'В «Останньому голубі» людей не буває.' : opt.people ? 'Люди полюють на голубів: приблизно одна людина на чотирьох.' : !opt.cats || !opt.shaheds ? 'Без кішок і шахедів не буде їхніх трофеїв.' : '';
}; chips($('#mMode'), M.map((m) => MODES[m].name), M.indexOf(opt.mode), (i) => { opt.mode = M[i]; show(); }); show(); }
const level = () => ($('#mLevelI').textContent = LEVELS[opt.level].info); chips($('#mLevel'), Object.values(LEVELS).map((l) => l.name), Object.keys(LEVELS).indexOf(opt.level), (i) => { save('level', (opt.level = Object.keys(LEVELS)[i])); level(); }); level();
chips($('#mSecret'), ['Публічна', 'Приватна, лише за кодом'], 0, (i) => (opt.secret = !!i));
$('#name').value = me.name; $('#name').oninput = (e) => save('name', (me.name = e.target.value)); for (const h of document.querySelectorAll('.help')) keys.watch(() => (h.innerHTML = help()));
keys.watch(() => { for (const e of document.querySelectorAll("kbd[data-key]")) e.textContent = keys.name(e.dataset.key); }); $('#oMenu').onclick = () => openMenu(true);
const range = () => { $('#mMaxV').textContent = $('#mMax').value; $('#mBots').max = Math.min(LIMITS.bots, $('#mMax').value - 1); $('#mBotsV').textContent = $('#mBots').value; }; $('#mMax').oninput = $('#mBots').oninput = range; range();
const tab = (t) => { for (const b of document.querySelectorAll('.tabs button')) b.ariaSelected = b.dataset.tab === t; for (const p of document.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== t; $('#err').textContent = ''; }; for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => tab(b.dataset.tab);
$('#sens').value = localStorage.getItem('hs.sens') || 1; $('#sens').addEventListener('input', (e) => localStorage.setItem('hs.sens', e.target.value)); // у лобі гри ще немає, тож зберігаємо тут
const Qs = Object.keys(QUALITY); chips($('#quality'), Qs.map((k) => QUALITY[k].name), Qs.indexOf(qualityId), (i) => { save('quality', Qs[i]); if (Qs[i] === qualityId) $('#qNote').textContent = ''; else if (game) $('#qNote').textContent = 'Нова графіка ввімкнеться, коли вийдеш із кімнати.'; else location.reload(); }); // посеред гри сторінку не перезавантажуємо
$('#gpu').textContent = view.gpu ? 'WebGPU' : 'WebGL 2'; $('#gpu').title = view.gpu ? '' : 'WebGPU доступний лише через https або localhost у сучасному браузері'; $('#sens').value = +store('sens', 1) || 1; $('#sens').addEventListener('input', (e) => save('sens', e.target.value)); if (view.feel) { $('#feelRow').hidden = false; $('#feel').value = view.feelPower(); $('#feel').oninput = (e) => save('feel', e.target.value); } if (view.blur) blurPane(view.blur); $('#vol').value = store('vol', 0.7); setVolume(+$('#vol').value); $('#vol').oninput = (e) => { setVolume(+e.target.value); save('vol', e.target.value); };

const rooms = new Map();
// у списку кімнат — лише те, що відрізняється від звичайного
const about = (m = {}) => { const no = ['cats', 'rats', 'shaheds'].filter((k) => m[k] === false).map((k) => ({ cats: 'кішок', rats: 'щурів', shaheds: 'шахедів' })[k]); return (m.level && m.level !== 'normal' ? `, ${LEVELS[m.level]?.name.toLowerCase()}` : '') + (m.people && m.mode !== 'people' ? ', є люди' : '') + (no.length ? ', без ' + no.join(' і ').replace(' і ', no.length > 2 ? ', ' : ' і ') : ''); };
function drawRooms() {
  const L = [...rooms.values()].filter((r) => r.name === 'pigeons' && !r.unlisted && !r.private), ul = $('#rooms'); if (!L.length) { const li = document.createElement('li'), b = document.createElement('button'); li.className = 'none'; li.textContent = 'Відкритих кімнат зараз немає.'; b.textContent = 'Створити свою'; b.onclick = () => tab('make'); li.append(b); ul.replaceChildren(li); return; }
  ul.replaceChildren(...L.map((r) => { const li = document.createElement('li'), d = document.createElement('div'), s = document.createElement('small'), n = document.createElement('span'), b = document.createElement('button'), full = r.clients >= r.maxClients; d.textContent = r.metadata?.title ?? r.roomId; const md = r.metadata?.mode ?? 'dm'; s.textContent = `${MODES[md]?.name}, ` + (md === 'last' ? 'до 4 хв' : `${r.metadata?.minutes} хв`) + (r.metadata?.bots ? ', є боти' : '') + about(r.metadata); d.append(s); n.textContent = `${r.clients} / ${r.maxClients}`; b.textContent = full ? 'Повна' : 'Увійти'; b.disabled = full; b.onclick = () => enter(() => net.joinById(r.roomId, me)); li.append(d, n, b); return li; }));
}
async function openLobby() { if (lobby) return; try { lobby = await net.joinOrCreate('lobby', { filter: { name: 'pigeons' } }); lobby.onMessage('rooms', (l) => { rooms.clear(); for (const r of l) rooms.set(r.roomId, r); drawRooms(); }); lobby.onMessage('+', ([id, r]) => { rooms.set(id, r); drawRooms(); }); lobby.onMessage('-', (id) => { rooms.delete(id); drawRooms(); }); lobby.onLeave(() => { lobby = null; if (!game) setTimeout(openLobby, 2500); }); } catch { $('#err').textContent = 'Сервер не відповідає. Пробую ще раз…'; lobby = null; setTimeout(openLobby, 3000); } }
async function enter(join) {
  if (busy || game) return; busy = true; $('#err').textContent = ''; const btns = document.querySelectorAll('#lobby .go, #rooms button'); btns.forEach((b) => (b.disabled = true));
  try { const room = await join(); await new Promise((ok) => (room.state?.seed ? ok() : room.onStateChange.once(ok))); const l = lobby; lobby = null; game = new GameClient(view, room, leave); l?.leave().catch(() => {}); $('#lobby').hidden = true; model?.remove(); model = null; history.replaceState(null, '', '#' + room.roomId); if (new URLSearchParams(location.search).has('debug')) window.__g = game; } catch (e) { console.warn(e); $('#err').textContent = /full|locked|seat/i.test(e.message) ? 'У кімнаті вже немає місць.' : /not found|invalid/i.test(e.message) ? 'Такої кімнати немає. Перевір код.' : 'Не вдалося увійти: ' + e.message; }
  busy = false; btns.forEach((b) => (b.disabled = false));
}
function leave(msg) { game = null; if (store('quality', qualityId) !== qualityId) { location.replace(location.pathname + location.search); return; } history.replaceState(null, '', location.pathname + location.search); $('#lobby').hidden = false; $('#err').textContent = msg || ''; showStage(); openLobby(); }
$('#make').onsubmit = (e) => { e.preventDefault(); enter(() => net.create('pigeons', { ...me, title: $('#mTitle').value, maxPlayers: +$('#mMax').value, minutes: opt.minutes, mode: opt.mode, level: opt.level, cats: opt.cats, rats: opt.rats, shaheds: opt.shaheds, people: opt.people, bots: +$('#mBots').value, secret: opt.secret })); };
$('#byCode').onsubmit = (e) => { e.preventDefault(); const c = $('#code').value.trim().toUpperCase(); if (c.length === 5) enter(() => net.joinById(c, me)); else $('#err').textContent = 'Код складається з 5 символів.'; };

// ---------- сцена за меню: дах нічого не підозрюючого міста ----------
function showStage() { const W = makeWorld(20, 4, META); view.setCity(W); const s = W.spawns.filter((q) => q.y > 20).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] ?? W.spawns[0]; stage = { ...s, yaw: Math.atan2(s.x, s.z) }; redo(); }
let last = performance.now(), T = 0;
view.r.setAnimationLoop(() => {
  const now = performance.now(), ms = now - last; last = now; const dt = Math.min(0.05, ms / 1000); T += dt; view.adapt(ms);
  if (game) game.frame(dt); else if (stage && model) {
    const c = view.cam, a = stage.yaw + Math.sin(T * 0.12) * 0.35, wide = innerWidth > 900, man = me.side === 1, d = (wide ? 4.2 : 5) * (man ? 2.3 : 1); if (c.fov !== 45) { c.fov = 45; c.updateProjectionMatrix(); } c.position.set(stage.x + Math.sin(a + Math.PI) * -d, stage.y + (man ? 2.6 : 1.5), stage.z + Math.cos(a + Math.PI) * -d); c.lookAt(stage.x, stage.y + (man ? 1.9 : 0.85), stage.z); if (wide) c.translateX(-0.17 * d * c.aspect * 0.55);
    model.update({ x: stage.x, y: stage.y, z: stage.z, yaw: a + Math.PI + 0.5, byaw: a + Math.PI + 0.5, pitch: 0.05, flags: 0, weapon: 0, mods: 1 }, dt, 0, stage.y - 0.1, T); view.city.update(T, c.position, null, 0);
  }
  if (game || stage) view.draw ? view.draw() : view.r.render(view.scene, view.cam);
  if (game && now - (view.ft ?? 0) > 500) { view.ft = now; $('#fps').textContent = view.fps + ' к/с'; }
});
showStage(); drawRooms(); $('#boot').remove(); $('#lobby').hidden = false; openLobby();
const invite = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{5}$/.test(invite)) { tab('code'); $('#code').value = invite; }
if (new URLSearchParams(location.search).has('debug')) window.__v = view;
