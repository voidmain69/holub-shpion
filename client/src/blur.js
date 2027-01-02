// Вкладка «Розмиття» (лише там, де його вміє малювати view.blur). Поки вона відкрита, меню відсувається й кадр показує те, що крутять.
import { $ } from './hud.js';
const box = $('#pause');
export function blurPane(B) {
  $('#blurTab').hidden = false; const note = $('#bNote'), list = $('#bList'), sets = $('#bSets'), R = {};
  if (!B.on) { note.textContent = 'На графіці «Низька» розмиття вимкнене, щоб гра йшла плавно. Обери «Середню» або «Високу» у вкладці «Гра».'; sets.parentElement.hidden = true; return; }
  const hint = 'Торкни повзунок, і тло покаже, як це виглядатиме у грі.', out = (i) => { i.nextElementSibling.textContent = Math.round(i.value * 100) + ' %'; };
  const mark = () => [...sets.children].forEach((b, i) => { b.ariaPressed = Object.entries(B.sets[i][1]).every(([k, v]) => Math.abs(B.get(k) - v) < 0.011); });
  const show = (k) => { B.peek(k); note.textContent = B.list.find((q) => q[0] === k)?.[2] ?? hint; };
  for (const [k, name] of B.list) {
    const l = document.createElement('label'), t = document.createElement('span'), i = document.createElement('input'), o = document.createElement('output'); l.className = 'set'; t.textContent = name; i.id = 'b_' + k; o.htmlFor = i.id; Object.assign(i, { type: 'range', min: 0, max: 1, step: 0.05 }); i.value = B.get(k);
    i.oninput = () => { B.set(k, +i.value); out(i); mark(); show(k); }; i.onfocus = i.onpointerdown = () => show(k); l.append(t, i, o); list.append(l); out(i); R[k] = i;
  }
  sets.replaceChildren(...B.sets.map(([name, v]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => { for (const k in v) { B.set(k, v[k]); R[k].value = v[k]; out(R[k]); } mark(); show(v.move ? 'move' : 'none'); }; return b; })); mark();
  box.addEventListener('section', (e) => { const on = e.detail === 'blur'; box.classList.toggle('peek', on); if (on) show('none'); else B.peek(null); });
}
