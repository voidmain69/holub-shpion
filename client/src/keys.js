// Керування: дія → клавіша. Гравець може перевизначити будь-яку, вибір лежить у localStorage.
export const ACTIONS = {
  fwd: ['Уперед', 'KeyW'], back: ['Назад', 'KeyS'], left: ['Ліворуч', 'KeyA'], right: ['Праворуч', 'KeyD'],
  jump: ['Стрибок, злетіти', 'Space'], run: ['Біг, прискорення в польоті', 'ShiftLeft'], cover: ['До стіни; у польоті вниз', 'KeyC'],
  slide: ['Підкат', 'KeyX'], sit: ['Сісти або встати', 'KeyZ'], boost: ['Випити прискорювач', 'KeyF'],
  fire: ['Постріл', 'Mouse0'], aim: ['Приціл', 'Mouse2'], reload: ['Перезарядити', 'KeyR'], bomb: ['Бомба', 'KeyQ'], melee: ['Удар дзьобом', 'KeyV'],
  use: ['Взяти, обшукати, клювати', 'KeyE'], heal: ['Лікуватися', 'KeyH'], gun1: ['Зброя 1', 'Digit1'], gun2: ['Зброя 2', 'Digit2'], gun3: ['Зброя 3', 'Digit3'],
  tune: ['Тюнінг', 'KeyT'], score: ['Рахунок', 'Tab'], talk: ['Говорити в мікрофон', 'KeyB'],
};
const SPARE = { KeyG: 'bomb', ShiftRight: 'run' }; // запасні клавіші, діють, доки їх не зайнято
const NAMES = { Space: 'Пробіл', ShiftLeft: 'Shift', ShiftRight: 'Правий Shift', Mouse0: 'Ліва кнопка', Mouse1: 'Коліщатко', Mouse2: 'Права кнопка', Mouse3: 'Бічна кнопка 1', Mouse4: 'Бічна кнопка 2', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', CapsLock: 'Caps Lock', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt' };
export const codeName = (c) => NAMES[c] ?? c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
// Ctrl+W чи Alt+F4 посеред бою закрили б гру, а Esc і F-клавіші потрібні браузеру
export const allowed = (c) => !!c && c !== 'Unidentified' && !/^(Escape|Control|Alt|Meta|OS|ContextMenu|F\d)/.test(c);

export class Keymap {
  constructor(store = globalThis.localStorage) {
    this.store = store; this.subs = new Set(); this.map = this.defaults(); let saved = {}; try { saved = JSON.parse(store?.getItem('hs.keys') ?? '{}') ?? {}; } catch {}
    const next = { ...this.map }; for (const a in ACTIONS) if (typeof saved[a] === 'string' && allowed(saved[a])) next[a] = saved[a];
    if (new Set(Object.values(next)).size === Object.keys(next).length) this.map = next; this.index();
  }
  defaults() { return Object.fromEntries(Object.entries(ACTIONS).map(([a, [, c]]) => [a, c])); }
  index() { this.by = { ...SPARE }; for (const a in this.map) this.by[this.map[a]] = a; }
  action(code) { return Object.hasOwn(this.by, code) ? this.by[code] : undefined; }
  name(a) { return codeName(this.map[a]); }
  // Якщо клавіша зайнята, дії міняються клавішами: жодна не лишається без кнопки. Повертає дію, з якою помінялися
  bind(a, code) {
    if (!ACTIONS[a] || !allowed(code)) return false; const other = Object.keys(this.map).find((k) => k !== a && this.map[k] === code) ?? null;
    if (other) this.map[other] = this.map[a]; this.map[a] = code; this.commit(); return other;
  }
  reset() { this.map = this.defaults(); this.commit(); }
  commit() { this.index(); try { const d = this.defaults(); this.store?.setItem('hs.keys', JSON.stringify(Object.fromEntries(Object.entries(this.map).filter(([a, c]) => d[a] !== c)))); } catch {} for (const f of this.subs) f(); }
  watch(f) { this.subs.add(f); f(); return () => this.subs.delete(f); }
}
