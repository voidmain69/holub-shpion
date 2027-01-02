// Гладкі форми з простих заготовок: еліпсоїди й конуси зливаються в одну поверхню, сітка — surface nets.
// Ваги злиття водночас стають вагами кісток, тож модель гнеться без швів.
import * as THREE from 'three/webgpu';
const { min, max, abs, sqrt, exp, log, hypot, floor, ceil } = Math;
export const ell = (x, y, z, rx, ry = rx, rz = rx, o = {}) => ({ x, y, z, rx, ry, rz, ...o });
export const cap = (a, b, ra, rb = ra, o = {}) => ({ a, b, ra, rb, ...o });
// заготовка в системі кістки → у світ (матриця без масштабу)
export function toWorld(p, M) { const v = new THREE.Vector3(), t = (q) => v.set(...q).applyMatrix4(M).toArray(); if (p.a) return { ...p, a: t(p.a), b: t(p.b) }; const [x, y, z] = t([p.x, p.y, p.z]); return { ...p, x, y, z, q: new THREE.Matrix3().setFromMatrix4(M).elements.slice() }; }
function dist(p, x, y, z) {
  if (p.a) { const [ax, ay, az] = p.a, ux = p.b[0] - ax, uy = p.b[1] - ay, uz = p.b[2] - az, px = x - ax, py = y - ay, pz = z - az, h = max(0, min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz))); return hypot(px - ux * h, py - uy * h, pz - uz * h) - (p.ra + (p.rb - p.ra) * h); }
  let a = x - p.x, b = y - p.y, c = z - p.z; const q = p.q; if (q) { const A = a * q[0] + b * q[1] + c * q[2], B = a * q[3] + b * q[4] + c * q[5]; c = a * q[6] + b * q[7] + c * q[8]; a = A; b = B; }
  const k = sqrt((a / p.rx) ** 2 + (b / p.ry) ** 2 + (c / p.rz) ** 2), l = sqrt((a / p.rx ** 2) ** 2 + (b / p.ry ** 2) ** 2 + (c / p.rz ** 2) ** 2); return l > 1e-6 ? k * (k - 1) / l : -min(p.rx, p.ry, p.rz);
}
export function field(prims, k = 30, warp) { return (x, y, z) => { let m = 1e9; const D = field.d; for (let i = 0; i < prims.length; i++) { D[i] = dist(prims[i], x, y, z); if (D[i] < m) m = D[i]; } let s = 0; for (let i = 0; i < prims.length; i++) s += exp(-k * (D[i] - m)); m -= log(s) / k; return warp ? warp(m, x, y, z) : m; }; }
field.d = new Float64Array(256);
export const weights = (prims, k, x, y, z) => { const d = prims.map((p) => dist(p, x, y, z)), m = min(...d); return d.map((v) => exp(-k * (v - m))); };
export function bounds(prims, pad) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], add = (c, r) => { for (let i = 0; i < 3; i++) { lo[i] = min(lo[i], c[i] - r - pad); hi[i] = max(hi[i], c[i] + r + pad); } }; for (const p of prims) if (p.a) { add(p.a, p.ra); add(p.b, p.rb); } else add([p.x, p.y, p.z], max(p.rx, p.ry, p.rz)); return [lo, hi]; }
export function net(f, [lo, hi], h) {
  const S = 6, [nx, ny, nz] = [0, 1, 2].map((i) => ceil((hi[i] - lo[i]) / h / S) * S + 1), D = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), far = h * S * 0.87 * 1.7;
  D.fill(NaN); for (let c = 0; c + 1 < nz; c += S) for (let b = 0; b + 1 < ny; b += S) for (let a = 0; a + 1 < nx; a += S) { const m = f(lo[0] + (a + S / 2) * h, lo[1] + (b + S / 2) * h, lo[2] + (c + S / 2) * h), skip = abs(m) > far; for (let k = c; k <= c + S; k++) for (let j = b; j <= b + S; j++) for (let i = a; i <= a + S; i++) { const o = id(i, j, k); if (skip) { if (D[o] !== D[o]) D[o] = m; } else if (D[o] !== D[o] || abs(D[o]) > far) D[o] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); } }
  const P = [], I = [], cell = new Int32Array(D.length).fill(-1), g = [0, 0, 0], e = h * 0.35, grad = (x, y, z) => { g[0] = f(x + e, y, z) - f(x - e, y, z); g[1] = f(x, y + e, z) - f(x, y - e, z); g[2] = f(x, y, z + e) - f(x, y, z - e); return hypot(...g) || 1; };
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0; const s0 = D[id(i, j, k)] < 0; let mix = false; for (let q = 1; q < 8; q++) if (D[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))] < 0 !== s0) { mix = true; break; } if (!mix) continue;
    for (let q = 0; q < 8; q++) for (let b = 1; b < 8; b <<= 1) if (!(q & b)) { const r = q | b, u = D[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))], v = D[id(i + (r & 1), j + (r >> 1 & 1), k + (r >> 2))]; if (u < 0 === v < 0) continue; const t = u / (u - v); sx += (q & 1) + (b === 1 ? t : 0); sy += (q >> 1 & 1) + (b === 2 ? t : 0); sz += (q >> 2) + (b === 4 ? t : 0); n++; }
    let x = lo[0] + (i + sx / n) * h, y = lo[1] + (j + sy / n) * h, z = lo[2] + (k + sz / n) * h; { const l = grad(x, y, z), d = max(-h * 0.6, min(h * 0.6, f(x, y, z) / (l / (2 * e)))); x -= g[0] / l * d; y -= g[1] / l * d; z -= g[2] / l * d; } cell[id(i, j, k)] = P.length / 3; P.push(x, y, z);
  }
  const N = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const l = grad(P[i], P[i + 1], P[i + 2]); N[i] = g[0] / l; N[i + 1] = g[1] / l; N[i + 2] = g[2] / l; }
  const face = (a, b, c, flip) => (flip ? I.push(a, c, b) : I.push(a, b, c)), quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; face(a, b, c, flip); face(a, c, d, flip); };
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) { const s = D[id(i, j, k)] < 0;
    if (s !== D[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !s);
    if (s !== D[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !s);
    if (s !== D[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !s); }
  return { P: new Float32Array(P), N, I };
}
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - floor(s); };
export function noise(x, y, z) { const a = floor(x), b = floor(y), c = floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - a), v = s(y - b), w = s(z - c); let r = 0; for (let q = 0; q < 8; q++) r += h3(a + (q & 1), b + (q >> 1 & 1), c + (q >> 2)) * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? w : 1 - w); return r * 2 - 1; }
export const hex = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255], mix = (a, b, k) => { k = max(0, min(1, k)); return a.map((v, i) => v + (b[i] - v) * k); }, ss = (a, b, v) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// кілька груп (одяг, шкіра, волосся) → одна геометрія; затемнення в складках рахуємо за полем усіх груп
export function build(groups, ao = 0.14, others = []) {
  const F = groups.map((g) => (g.f = field(g.p, g.k ?? 30, g.warp))), all = [...F, ...others], P = [], N = [], C = [], I = [];
  for (const g of groups) { const m = net(g.f, bounds(g.p, g.pad ?? 0.12), g.h ?? 0.05), o = P.length / 3; for (let i = 0; i < m.P.length; i += 3) { const p = [m.P[i], m.P[i + 1], m.P[i + 2]], n = [m.N[i], m.N[i + 1], m.N[i + 2]]; let d = 1; for (const f of all) d = min(d, f(p[0] + n[0] * ao, p[1] + n[1] * ao, p[2] + n[2] * ao)); const k = 0.42 + 0.58 * max(0, min(1, d / ao * 1.1)), c = g.c(p[0], p[1], p[2], n); P.push(...p); N.push(...n); C.push(...c.map((v) => max(0, min(255, v * k))), 255); } for (const i of m.I) I.push(i + o); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(C), 4, true)); G.setIndex(I); G.computeBoundingSphere(); return G;
}
