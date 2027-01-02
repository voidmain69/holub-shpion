// Вечірнє світло. Світло ліхтарів один раз запікається в карту згори (скільки світла, звідки й здалеку),
// тож сто ліхтарів коштують одного читання текстури, а будинки, машини й ящики дають від них справжні тіні.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, exp, float, Fn, If, length, Loop, mix, normalize, normalWorld, positionGeometry, positionWorld, reflect, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
const { ceil, floor, hypot, max, min } = Math, HEAD = 8.5, REACH = 27, NEAR = 8;
// night — наскільки темно, lamp — чи горять ліхтарі й вікна, mist — туман довкола них
export const N = { night: uniform(0), lamp: uniform(0), mist: uniform(0), moon: uniform(new THREE.Vector3(0, 1, 0)), clock: uniform(0) };
// у вікнах то гасять, то вмикають світло: h — своє число кожного вікна, вмикається за секунду, темно чверть часу
export const awake = (h) => smoothstep(-0.74, -0.68, N.clock.mul(h.mul(0.05).add(0.035)).add(h.mul(40)).sin());
export const WARM = vec3(1, 0.62, 0.3);
const blank = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType), map = texture(blank), span = uniform(100), near = uniformArray(Array.from({ length: NEAR }, () => new THREE.Vector4()), 'vec4');

// світло для всіх матеріалів одразу: персонажі, лут і стіни отримують його так само, як сонце
export function lampLight() {
  const P = positionWorld, n = normalWorld, s = map.sample(P.xz.add(n.xz.mul(0.9)).div(span.mul(2)).add(0.5)), A = s.b.max(1e-5), D = s.a.div(A), L = vec3(s.r.div(A).mul(D), float(HEAD).sub(P.y), s.g.div(A).mul(D)), d2 = dot(L, L).add(14);
  const l = new THREE.AmbientLight(0xffffff, 1); l.colorNode = WARM.mul(s.b.mul(D.mul(D).add(HEAD * HEAD)).div(d2)).mul(dot(n, L.div(d2.sqrt())).clamp(0, 1).mul(0.88).add(0.12)).mul(N.lamp); return l;
}
// відблиски ліхтарів на бруку: ледь помітні насухо, довгі доріжки на мокрому
export const shine = (nz, up, wet, pud) => Fn(() => {
  const out = float(0).toVar(); If(N.lamp.greaterThan(0.01).and(up.greaterThan(0.2)), () => {
    const V = normalize(positionWorld.sub(cameraPosition)), r = reflect(V, normalize(vec3(nz.sub(0.5).mul(0.16), 1, nz.sub(0.45).mul(-0.13)))), f = V.y.abs().oneMinus().pow(3).mul(0.9).add(0.1);
    Loop(NEAR, ({ i }) => { const q = near.element(i), to = q.xyz.sub(positionWorld), t = dot(to, r).max(0), e = to.sub(r.mul(t)).mul(vec3(1, 0.2, 1)), d = dot(e, e); out.addAssign(exp(d.mul(-2.6)).add(exp(d.mul(-0.22)).mul(0.1)).mul(q.w)); });
    out.mulAssign(f.mul(wet.mul(0.5).add(pud.mul(1.6)).add(0.025)).mul(N.lamp).mul(2.6));
  }); return WARM.mul(out);
})();

// src: [x, y, z, сила, радіус]; ao — мапа висот міста
export function bakeLamps(ao, half, src) {
  const M = ao.image.width, px = ao.image.data, c = half * 2 / M, f16 = THREE.DataUtils.fromHalfFloat, h16 = THREE.DataUtils.toHalfFloat, h = new Float32Array(M * M), F = new Float32Array(M * M * 4); for (let i = 0; i < h.length; i++) h[i] = f16(px[i * 4 + 1]);
  for (const [x, y, z, power, R = REACH] of src) {
    const ci = (x + half) / c - 0.5, cj = (z + half) / c - 0.5, r = R / c;
    for (let j = max(0, ceil(cj - r)); j <= min(M - 1, floor(cj + r)); j++) for (let i = max(0, ceil(ci - r)); i <= min(M - 1, floor(ci + r)); i++) {
      const dx = (ci - i) * c, dz = (cj - j) * c, D = hypot(dx, dz); if (D > R) continue; const o = j * M + i, y1 = h[o], n = ceil(D / c); let see = 1;
      for (let k = 1; k < n - 1 && see > 0; k++) { const t = k / n; if (D * (1 - t) < 1) break; const q = h[Math.round(j + (cj - j) * t) * M + Math.round(i + (ci - i) * t)] - (y1 + (y - y1) * t); if (q > 0) see = min(see, 1 - q / 0.5); }
      if (see <= 0) continue; const fall = 1 - (D / R) ** 2, a = see * power * fall * fall / (D * D + HEAD * HEAD), e = max(D, 0.01), p = o * 4; F[p] += a * dx / e; F[p + 1] += a * dz / e; F[p + 2] += a; F[p + 3] += a * D;
    }
  }
  const out = new Uint16Array(F.length); for (let i = 0; i < F.length; i++) if (F[i]) out[i] = h16(F[i]); const t = new THREE.DataTexture(out, M, M, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; if (map.value !== blank) map.value.dispose(); map.value = t; span.value = half;
}
// ореоли: по одній картці на ліхтар, завжди обличчям до камери
export function halos(list) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.attributes = { ...q.attributes }; g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => l.slice(0, 3))), 3)); g.instanceCount = list.length;
  const at = attribute('at', 'vec3'), f = at.sub(cameraPosition), l = length(f), d = f.div(l), r = normalize(cross(vec3(0, 1, 0), d)), u = cross(d, r), s = N.mist.mul(2.6).add(1.5), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }), e = length(uv().sub(0.5)).mul(2).oneMinus().clamp(0, 1);
  m.positionNode = at.sub(d.mul(0.55)).add(r.mul(positionGeometry.x.mul(s))).add(u.mul(positionGeometry.y.mul(s))); m.colorNode = mix(WARM, vec3(1, 0.86, 0.66), e.pow(4)).mul(e.pow(3).mul(0.5).add(smoothstep(0.84, 1, e).mul(3))).mul(N.lamp).mul(exp(l.toVarying().mul(N.mist.mul(0.02).add(0.003)).negate()));
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; o.onBeforeRender = () => {}; return o;
}
// найближчі ліхтарі для відблисків
export function nearest(list, eye) { const l = list.map((p) => [hypot(p[0] - eye.x, p[2] - eye.z), p]).sort((a, b) => a[0] - b[0]); for (let i = 0; i < NEAR; i++) { const v = near.array[i], e = l[i]; if (e) v.set(e[1][0], e[1][1], e[1][2], max(0, min(1, (62 - e[0]) / 20))); else v.w = 0; } }

// ---------- вивіски ----------
const WORDS = [['КАВА', '#ffb25a'], ['ХЛІБ', '#ffd27a'], ['АПТЕКА', '#4dff9a'], ['ЗЕРНО', '#ffc93c'], ['КІНО', '#ff5a6e'], ['ПЕРУКАРНЯ', '#ff8ad0'], ['ГОТЕЛЬ', '#6ab8ff'], ['ПРОДУКТИ', '#ffe9b8'], ['КНИГАРНЯ', '#9ad4ff'], ['ЛОМБАРД', '#ffd23c'], ['КВІТИ', '#ff7aa8'], ['БАР «ДАХ»', '#ff6a3c'], ['ОПТИКА', '#7af0ff'], ['ЗОНТИ', '#b89aff'], ['ГОДИННИКИ', '#ffdca0'], ['24 / 7', '#5affd0']];
export const SIGNS = WORDS.length, signUV = (i) => { const x = i % 2, y = i >> 1; return [x / 2, 1 - (y + 1) / 8, (x + 1) / 2, 1 - y / 8]; };
export function signTex() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#15171b'; g.fillRect(0, 0, 1024, 1024);
  WORDS.forEach(([w, col], i) => { const x = (i % 2) * 512, y = (i >> 1) * 128; g.strokeStyle = col; g.globalAlpha = 0.55; g.lineWidth = 5; g.strokeRect(x + 13, y + 13, 486, 102); g.globalAlpha = 1; g.fillStyle = col; let s = 84; do g.font = `700 ${s -= 2}px "Arial Narrow", Arial, sans-serif`; while (g.measureText(w).width > 440); g.fillText(w, x + 256, y + 68); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
