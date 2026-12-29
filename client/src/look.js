// Локальна проба вигляду: те саме місто й ті самі матеріали, що в грі. У збірку гри не входить.
import * as THREE from 'three/webgpu';
import { pass, vec3, vec4, mix, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import META from '../../shared/models.json';
import { makeWorld } from '../../shared/world.js';
import { initPhysics, Physics } from '../../shared/physics.js';
import { createView, applyLook, LOOK } from './view.js';
import { BirdView } from './birds.js';

const $ = (q) => document.querySelector(q), now = { ...LOOK, eave: 0 };
const PRE = [
  ['Зараз у грі', {}],
  ['Без ефектів', { shade: 0, warm: 0.15, cool: 0, haze: 0.35, sun: 2.2 }],
  ['Легке', { shade: 0.6, shadeH: 0.7, warm: 0.45, cool: 0.35, haze: 0.45 }],
  ['Глибоке', { shade: 1.4, shadeH: 1.8, shadeBlue: 0.6, cool: 0.7, fill: 1.85 }],
  ['Мультяшне, яскраве', { shade: 1.1, shadeBlue: 0.9, warm: 0.5, sun: 2.9, cool: 0.8, fill: 2.2, haze: 0.4 }],
  ['Золотий вечір', { shade: 1.1, shadeH: 1.3, shadeBlue: 0.8, warm: 0.95, sun: 3.4, cool: 0.8, fill: 2.2, height: 32, haze: 0.75, dusk: 0.8 }],
  ['Імлистий ранок', { shade: 0.8, warm: 0.4, sun: 1.9, cool: 0.6, fill: 2.35, height: 36, haze: 0.97, dusk: 0.25 }],
  ['Як у грі + карнизи', { shade: 0.7, eave: 1 }],
].map(([name, o]) => ({ name, L: { ...now, ...o } }));
const S1 = [['shade', 'Сила', 0, 1.8, 0.05], ['shadeH', 'Висота на стінах', 0.2, 3, 0.1], ['shadeBlue', 'Синява затемнення', 0, 1, 0.05]];
const S2 = [['warm', 'Тепло сонця', 0, 1, 0.05], ['sun', 'Яскравість сонця', 1, 3.6, 0.05], ['cool', 'Синява тіней', 0, 1, 0.05], ['fill', 'Світлість тіней', 1.2, 3, 0.05], ['height', 'Висота сонця', 15, 75, 1], ['haze', 'Серпанок', 0, 1, 0.01], ['dusk', 'Теплий відтінок неба', 0, 1, 0.05]];

const [v] = await Promise.all([createView($('#c')), initPhysics()]), W = makeWorld(777, 12, META), P = new Physics(W, META), city = v.setCity(W); v.pr = Math.min(devicePixelRatio, 1.5); v.r.setPixelRatio(v.pr);
// точне затемнення рахується щокадру з глибини картинки
const eaveK = uniform(2), sp = pass(v.scene, v.cam), g = ao(sp.getTextureNode('depth'), null, v.cam); g.radius.value = 1.6; g.thickness.value = 1.5; g.samples.value = 16; const pipe = new THREE.RenderPipeline(v.r), kk = g.getTextureNode().r.oneMinus().mul(eaveK).clamp(0, 1); pipe.outputColorTransform = false; pipe.outputNode = vec4(sp.rgb.mul(mix(vec3(1), vec3(0.3, 0.33, 0.52), kk)), 1);

let L = { ...now }, cur = 0; try { const o = JSON.parse(localStorage.getItem('hs.look')); if (o) { L = { ...now, ...o.L }; cur = o.cur; } } catch {}
const out = {}, show = (k) => (k === 'height' ? L[k] + '°' : L[k].toFixed(2).replace('.', ','));
function paint() { for (const k in out) { out[k].i.value = L[k]; out[k].o.textContent = show(k); } $('#eave').checked = !!L.eave; [...$('#pre').children].forEach((b, i) => (b.ariaPressed = i === cur)); $('#tag').firstChild.textContent = cur < 0 ? 'Свій варіант' : PRE[cur].name; }
function set() { applyLook(v, L); paint(); localStorage.setItem('hs.look', JSON.stringify({ L, cur })); }
$('#tag').append('', document.createElement('small'));
for (const [box, list] of [['#g1', S1], ['#g2', S2]]) for (const [k, name, min, max, step] of list) { const l = document.createElement('label'), t = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input'); l.className = 'row'; t.textContent = name; Object.assign(i, { type: 'range', min, max, step }); i.oninput = () => { L[k] = +i.value; cur = -1; set(); }; l.append(t, o, i); $(box).append(l); out[k] = { i, o }; }
PRE.forEach((p, i) => { const b = document.createElement('button'), n = document.createElement('i'); b.type = 'button'; n.textContent = i + 1; b.append(n, p.name); b.onclick = () => pick(i); $('#pre').append(b); });
const pick = (i) => { L = { ...PRE[i].L }; cur = i; set(); }; $('#eave').onchange = (e) => { L.eave = +e.target.checked; cur = -1; set(); };
let held = null; const hold = (on) => { if (on && !held) { held = [L, cur]; L = { ...now }; cur = 0; applyLook(v, L); paint(); } else if (!on && held) { [L, cur] = held; held = null; applyLook(v, L); paint(); } };
$('#cmp').onpointerdown = () => hold(true); addEventListener('pointerup', () => hold(false)); addEventListener('blur', () => hold(false));
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) hold(true); } else if (+e.key >= 1 && +e.key <= PRE.length && !held) pick(e.key - 1); }); addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); hold(false); } });
$('#copy').onclick = async () => { const t = `Вигляд: ${cur < 0 ? 'свій варіант' : PRE[cur].name} ${JSON.stringify(L)}`; try { await navigator.clipboard.writeText(t); $('#said').textContent = 'Скопійовано. Встав у чат, і я перенесу це в гру.'; } catch { $('#said').textContent = t; $('#said').style.userSelect = 'text'; } };

const oc = new OrbitControls(v.cam, $('#c')); oc.enableDamping = true; oc.maxPolarAngle = 1.62; oc.maxDistance = 160;
const near = (m) => W.objs.filter((o) => o.m === m).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0], d = W.containers.find((c) => c.type === 'dumpster'), f = near('fountain'), s = near('stall') ?? f;
const VIEWS = [['Подвір’я з баками', d.x, 1.2, d.z, 9, 1.6, 9], ['Парк', f.x, 2, f.z, 17, 5, 19], ['Ринок', s.x, 1.5, s.z, 11, 3, 12], ['Місто згори', f.x, 0, f.z, 48, 42, 48], ['Уздовж вулиці', f.x + 40, 3, f.z - 60, 0, 3, 84]];
const birds = []; const look = (i) => { const [, x, y, z, a, b, c] = VIEWS[i]; oc.target.set(x, y, z); v.cam.position.set(x + a, y + b, z + c); [...$('#views').children].forEach((q, j) => (q.ariaPressed = i === j)); const l = Math.hypot(a, c); birds.forEach((q, j) => { const t = Math.min(0.55, 5 / l) + j * 0.06, px = x + a * t + (j - 0.5) * 2.2 * c / l, pz = z + c * t - (j - 0.5) * 2.2 * a / l, py = P.floor(px, 3, pz); Object.assign(q.b, { x: px, y: py, z: pz, yaw: j * 2.4 + 0.6, byaw: j * 2.4 + 0.6 }); q.v.last = null; }); };
for (const [i, h] of [[0, 0], [2, 3]]) birds.push({ v: new BirdView(i, 1, h).add(v.scene), b: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, byaw: 0, flags: 0, weapon: 0, mods: 0 } });
VIEWS.forEach(([n], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => look(i); $('#views').append(b); });

look(0); set(); $('#boot').remove(); let last = performance.now(), acc = 0, n = 0;
v.r.setAnimationLoop(() => { const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); acc += t - last; last = t; if (++n === 40) { $('#tag').lastChild.textContent = Math.round(1000 / (acc / n)) + ' к/с'; acc = n = 0; } oc.update(); v.cam.updateMatrixWorld(); for (const q of birds) q.v.update(q.b, dt, 0, q.b.y, t / 1000); city.update(t / 1000, v.cam.position, null, 0); if (L.eave) pipe.render(); else v.r.render(v.scene, v.cam); });
window.__look = { pick, look, v };
