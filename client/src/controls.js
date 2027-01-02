// Вікно налаштувань: те саме в лобі й на паузі. Тут же зміна клавіш.
import { Keymap, ACTIONS, codeName, allowed } from './keys.js';
export const keys = new Keymap();
const $ = (s) => document.querySelector(s), box = $('#pause'), note = $('#kNote'); let wait = null, skip = 0;

function draw() {
  $('#kList').replaceChildren(...Object.entries(ACTIONS).map(([a, [label]]) => {
    const row = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button'); s.textContent = label; b.type = 'button'; b.dataset.a = a; b.textContent = wait === a ? 'Натисни…' : keys.name(a); b.ariaLabel = `${label}: ${keys.name(a)}`; b.className = wait === a ? 'wait' : '';
    b.onclick = () => { if (performance.now() < skip) return; wait = a; note.textContent = `Натисни клавішу або кнопку миші для дії «${label}». Esc скасовує.`; draw(); $(`#kList [data-a=${a}]`).focus(); }; row.append(s, b); return row;
  }));
}
function take(code) {
  const a = wait; if (!allowed(code)) { note.textContent = `${codeName(code)} не підходить: ця клавіша керує браузером. Вибери іншу.`; return; }
  wait = null; const other = keys.bind(a, code); note.textContent = other ? `${ACTIONS[a][0]}: ${keys.name(a)}. Ця клавіша була зайнята, тож «${ACTIONS[other][0]}» тепер ${keys.name(other)}.` : `${ACTIONS[a][0]}: ${keys.name(a)}.`; draw(); $(`#kList [data-a=${a}]`).focus();
}
const cancel = () => { wait = null; note.textContent = 'Натисни на клавішу, щоб призначити іншу.'; draw(); };
const tabs = [...document.querySelectorAll('#mNav button')], panes = [...document.querySelectorAll('[data-mp]')], shown = () => tabs.filter((b) => b.offsetParent);
export function section(id) { for (const b of tabs) { b.ariaSelected = b.dataset.m === id; b.tabIndex = b.dataset.m === id ? 0 : -1; } for (const p of panes) { p.hidden = p.dataset.mp !== id; p.scrollTop = 0; } cancel(); tell(id); }
const tell = (id) => box.dispatchEvent(new CustomEvent('section', { detail: id }));
export function openMenu(lobby) { box.classList.toggle('lobby', !!lobby); $('#mHead').textContent = lobby ? 'Налаштування' : 'Пауза'; const was = box.hidden; box.hidden = false; if (was || lobby) section('main'); for (const e of box.querySelectorAll('input[type=range]')) value(e); if (lobby) $('#mDone').focus(); }
export function closeMenu() { wait = null; box.hidden = true; tell(null); }
const value = (e) => { const o = box.querySelector(`output[for=${e.id}]`); if (o) o.textContent = e.id === 'sens' ? (+e.value).toFixed(2).replace('.', ',') : Math.round(e.value * 100) + ' %'; };
box.addEventListener('input', (e) => value(e.target));
for (const b of tabs) b.onclick = () => section(b.dataset.m);
$('#mNav').onkeydown = (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const L = shown(), b = L[(L.indexOf(document.activeElement) + d + L.length) % L.length]; section(b.dataset.m); b.focus(); };

// Перехоплюємо раніше за гру, щоб під час вибору клавіша нічого не робила
addEventListener('keydown', (e) => { if (box.hidden) return; if (e.code === 'Escape') { e.preventDefault(); if (wait) { e.stopImmediatePropagation(); cancel(); } else if (box.classList.contains('lobby')) { e.stopImmediatePropagation(); closeMenu(); $('#oMenu').focus(); } return; } if (wait) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) take(e.code); } }, true);
addEventListener('mousedown', (e) => {
  if (box.hidden || !wait) return; const own = e.target.closest?.(`[data-a=${wait}]`); if (e.button === 0 && !own) { cancel(); return; }
  e.preventDefault(); e.stopImmediatePropagation(); skip = performance.now() + 400; take('Mouse' + e.button);
}, true);
addEventListener('mouseup', (e) => { if (!box.hidden && e.button > 2) e.preventDefault(); }, true); // бічні кнопки не гортають історію браузера
addEventListener('contextmenu', (e) => { if (!box.hidden) e.preventDefault(); }, true);
$('#mDone').onclick = () => { closeMenu(); $('#oMenu').focus(); }; $('#kReset').onclick = () => { keys.reset(); wait = null; note.textContent = 'Повернуто початкові клавіші.'; draw(); };
