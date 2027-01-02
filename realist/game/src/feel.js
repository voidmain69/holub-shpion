// Інерція камери. Погляд слухається миші миттєво: відстає лише місце камери, а кадр трохи нахиляється в поворотах.
// Приціл рахується вже від зсунутої камери, тож точка влучання завжди в перехресті.
const ex = Math.exp, cl = (v, m) => Math.max(-m, Math.min(m, v)), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const feelPower = () => { const v = localStorage.getItem('hs.feel'); return v == null ? (still ? 0 : 1) : +v || 0; };
export class Feel {
  constructor() { this.v = [0, 0, 0]; this.o = [0, 0, 0]; this.roll = 0; this.turn = 0; this.k = 1; this.yaw = null; }
  // p — тіло гравця, c — камера вже на своєму місці; повертає нахил
  step(dt, p, c, yaw, { aim, off, phys }) {
    const P = feelPower(), want = off ? 0 : aim ? 0.25 : 1, V = [p.vx, p.vy, p.vz], o = this.o; this.k += (want - this.k) * (1 - ex(-10 * dt)); if (off) this.k = 0;
    // усталена швидкість не зсуває нічого, зсуває лише розгін, гальмування й приземлення
    for (let i = 0; i < 3; i++) { this.v[i] += (V[i] - this.v[i]) * (1 - ex(-5 * dt)); o[i] += (cl((this.v[i] - V[i]) * 0.055, i === 1 ? 0.3 : 0.45) - o[i]) * (1 - ex(-11 * dt)); }
    const g = this.k * P, x = o[0] * g, y = o[1] * g, z = o[2] * g, l = Math.hypot(x, y, z); if (l > 0.002) { const q = c.position, s = phys.ball(q.x, q.y, q.z, x / l, y / l, z / l, l) / l; q.set(q.x + x * s, q.y + y * s, q.z + z * s); }
    let d = this.yaw == null ? 0 : yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw = yaw; this.turn += (cl(d / Math.max(dt, 0.004), 4) - this.turn) * (1 - ex(-6 * dt));
    const side = p.vx * Math.cos(yaw) - p.vz * Math.sin(yaw), sp = Math.min(1, Math.hypot(p.vx, p.vz) / 16), r = p.flying ? cl(this.turn * sp * 0.022 - side * 0.0022, 0.06) : cl(-side * 0.0011, 0.012); this.roll += (r - this.roll) * (1 - ex(-5 * dt)); return this.roll * g;
  }
}
