// Реалістичний щур: рухи — з гри, тіло — гладка форма з шерстю, рожеві вуха, лапи й лускатий хвіст.
import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, vec3 } from 'three/tsl';
import { RatsView as Base } from 'base:rats.js';
import { softBlob } from './people.js';
import { build, cap, ell, hex, mix, noise, ss } from './sdf.js';
const { abs, hypot, sin } = Math, GREY = hex(0xd9d2c8), DARK = hex(0x9b9186), BELLY = hex(0xf3e9da), SKIN = hex(0xe0a090);
// тон шерсті: спина темніша, черево світле, дрібні пасма
const fur = (x, y, z, top = 0.36, low = 0.12) => mix(mix(mix(BELLY, GREY, ss(low, low + 0.1, y)), DARK, ss(top - 0.12, top + 0.06, y) * 0.75), DARK, (noise(x * 60, y * 60, z * 16) * 0.5 + 0.5) * 0.3);
let G; function shapes() {
  if (G) return G;
  const shag = (d, x, y, z) => d + noise(x * 46, y * 46, z * 14) * 0.006;
  const body = build([{ p: [ell(0, 0.27, 0.16, 0.17, 0.185, 0.22), ell(0, 0.27, 0, 0.145, 0.155, 0.24), ell(0, 0.25, -0.17, 0.12, 0.125, 0.17), ell(0, 0.28, -0.28, 0.085, 0.09, 0.1), ell(0.11, 0.2, 0.2, 0.075, 0.12, 0.11), ell(-0.11, 0.2, 0.2, 0.075, 0.12, 0.11), ell(0.08, 0.2, -0.2, 0.05, 0.08, 0.065), ell(-0.08, 0.2, -0.2, 0.05, 0.08, 0.065), cap([0, 0.22, 0.34], [0, 0.2, 0.42], 0.06, 0.035)], h: 0.034, k: 34, warp: shag, c: (x, y, z) => fur(x, y, z) }], 0.07);
  const ear = (s) => ell(s * 0.085, 0.115, 0.02, 0.058, 0.068, 0.022), eye = [[0.066, 0.04, -0.125], [-0.066, 0.04, -0.125]];
  const head = build([
    { p: [ell(0, 0.005, 0, 0.095, 0.095, 0.12), ell(0, -0.005, -0.11, 0.066, 0.066, 0.1), cap([0, -0.015, -0.15], [0, -0.03, -0.265], 0.05, 0.026), ell(0.035, -0.035, -0.17, 0.03, 0.028, 0.045), ell(-0.035, -0.035, -0.17, 0.03, 0.028, 0.045), cap([0, -0.055, -0.08], [0, -0.062, -0.2], 0.03, 0.014)], h: 0.02, k: 60, pad: 0.04, warp: (d, x, y, z) => d + noise(x * 80, y * 80, z * 30) * 0.003, c: (x, y, z) => mix(fur(x, y, z, 0.1, -0.07), SKIN, ss(-0.255, -0.28, z)) },
    { p: [ear(1), ear(-1)], h: 0.017, k: 80, pad: 0.04, warp: (d, x, y, z) => d + 0.016 * Math.exp(-(((abs(x) - 0.085) / 0.034) ** 2 + ((y - 0.12) / 0.042) ** 2)) * ss(0.02, 0, z), c: (x, y, z) => mix(hex(0xb48a7c), SKIN, ss(0.025, 0, z)) },
    { p: eye.map(([x, y, z]) => ell(x, y, z, 0.022)), h: 0.013, k: 90, pad: 0.03, c: () => [3, 2, 2] },
    { p: [ell(0, -0.024, -0.285, 0.017, 0.014, 0.014)], h: 0.011, k: 90, pad: 0.03, c: () => hex(0xd98a80) },
    { p: [cap([0.007, -0.062, -0.215], [0.007, -0.085, -0.222], 0.006, 0.005), cap([-0.007, -0.062, -0.215], [-0.007, -0.085, -0.222], 0.006, 0.005)], h: 0.008, k: 200, pad: 0.02, c: () => hex(0xf0dcae) },
  ], 0.03);
  const W = [], WN = [], WC = [], WI = []; for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const o = W.length / 3, y = -0.03 - (i % 3) * 0.011, z = -0.225 + (i > 2 ? 0.025 : 0), l = 0.13 + (i % 3) * 0.02; W.push(s * 0.03, y, z, s * 0.03, y - 0.003, z, s * (0.03 + l), y + 0.05 - (i % 3) * 0.045, z + 0.02 + (i > 2 ? 0.04 : 0)); for (let k = 0; k < 3; k++) { WN.push(0, 1, 0); WC.push(235, 230, 220, 255); } WI.push(o, o + 1, o + 2); }
  const join = (g, P, N, C, I) => { const n = g.attributes.position.count, q = new THREE.BufferGeometry(), cat = (a, b, T) => { const r = new T(a.length + b.length); r.set(a); r.set(b, a.length); return r; }; q.setAttribute('position', new THREE.BufferAttribute(cat(g.attributes.position.array, P, Float32Array), 3)); q.setAttribute('normal', new THREE.BufferAttribute(cat(g.attributes.normal.array, N, Float32Array), 3)); q.setAttribute('color', new THREE.BufferAttribute(cat(g.attributes.color.array, C, Uint8Array), 4, true)); q.setIndex([...g.index.array, ...I.map((i) => i + n)]); return q; };
  const toe = (d) => cap([d * 0.012, -0.172, -0.03], [d * 0.03, -0.18, -0.085], 0.011, 0.007), leg = build([{ p: [ell(0, -0.02, 0, 0.045, 0.075, 0.055)], h: 0.022, k: 60, pad: 0.04, warp: shag, c: (x, y, z) => fur(x, y + 0.25, z) }, { p: [cap([0, -0.07, 0.005], [0, -0.165, 0], 0.024, 0.016), ell(0, -0.17, -0.02, 0.02, 0.012, 0.035), toe(-1), toe(0), toe(1)], h: 0.0135, k: 90, pad: 0.03, c: (x, y) => mix(SKIN, GREY, ss(-0.12, -0.07, y)) }], 0.03);
  const tail = new THREE.CylinderGeometry(0.72, 1, 1, 9, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), n = tail.attributes.position.count; tail.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4).map((_, i) => [...hex(0xc08f80), 255][i % 4]), 4, true)); tail.deleteAttribute('uv');
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, side: THREE.DoubleSide }), p = attribute('position', 'vec3'), a = mx_noise_float(p.mul(vec3(170, 170, 45))), b = mx_noise_float(p.mul(14)), lit = attribute('color', 'vec4').r; mat.colorNode = vec3(a.mul(0.32).add(b.mul(0.16)).add(1)); mat.roughnessNode = lit.lessThan(0.05).select(float(0.08), float(0.82));
  return (G = { body, head: join(head, W, WN, WC, WI), leg, tail, mat });
}
export class RatsView extends Base { constructor(scene, fx, shots) { const [g, m] = softBlob(); super(scene, fx, shots, shapes(), [g, m, [0.3, 0.55]]); this.coat = [0xc2ab94, 0x9f9892, 0x94745a]; } }
export { shapes };
