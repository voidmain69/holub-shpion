// «Об'єктив»: сонячні промені, розмиття далини в прицілі, розмиття країв на швидкості, краплі дощу й пил вибуху.
// Кожне ввімкнене лише тоді, коли діє: решту часу коштує одного порівняння.
import * as THREE from 'three/webgpu';
import { cos, float, Fn, If, floor, fract, getViewPosition, interleavedGradientNoise, length, Loop, mix, mx_cell_noise_float, mx_noise_float, normalize, rtt, screenCoordinate, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { live, U, wx } from './weather.js';
import { N } from './night.js';
const { exp, max: Max, min: Min, hypot, log2 } = Math, still = matchMedia('(prefers-reduced-motion: reduce)').matches, k01 = (x) => Max(0, Min(1, x));
// Розмиття з налаштувань: кожне 0…1. near — де закінчується різкість (0,5 — як задумано, менше — ближче)
const BASE = { move: still ? 0 : 0.35, rush: still ? 0 : 0.7, aim: 0.5, far: 0, near: 0.5, menu: 1 }, P = {};
for (const k in BASE) { let v = null; try { v = localStorage.getItem('hs.' + (k === 'rush' ? k : 'blur.' + k)); } catch {} P[k] = v == null || !Number.isFinite(+v) ? BASE[k] : k01(+v); }
let peek = null; // поки відкрита вкладка розмиття, кадр показує те, що крутять
export const blur = {
  list: [['move', 'У поворотах', 'Тло змазується, коли повертаєш погляд. Твій герой лишається різким.'], ['rush', 'На швидкості', 'Краї кадру в пікіруванні й з прискорювачем.'], ['aim', 'Тло в прицілі', 'Усе, що далі за ціль, розпливається.'], ['far', 'Далина', 'Далекі будинки м’які й без прицілу.'], ['near', 'Різко до', 'Як далеко видно чітко, перш ніж тло почне розпливатися.'], ['menu', 'У меню', 'Гра за меню та після загибелі.']],
  sets: [['Вимкнено', { move: 0, rush: 0, aim: 0, far: 0, near: 0.5, menu: 0 }], ['Легке', { move: 0.2, rush: 0.4, aim: 0.3, far: 0, near: 0.6, menu: 1 }], ['Звичайне', { move: 0.35, rush: 0.7, aim: 0.5, far: 0, near: 0.5, menu: 1 }], ['Кіно', { move: 0.75, rush: 1, aim: 0.85, far: 0.55, near: 0.35, menu: 1 }]],
  get: (k) => P[k], set(k, v) { P[k] = k01(v); try { localStorage.setItem('hs.' + (k === 'rush' ? k : 'blur.' + k), P[k]); } catch {} }, peek(k) { peek = k; },
};

export class Lens {
  constructor(v) {
    this.v = v; this.u = { dof: uniform(0), focus: uniform(8), rush: uniform(0), move: uniform(0), prev: uniform(new THREE.Matrix4()), solid: uniform(5), near: uniform(1), drop: uniform(0), dust: uniform(0), ray: uniform(0), t: uniform(0), asp: uniform(1.6), inv: uniform(new THREE.Matrix4()), cam: uniform(new THREE.Matrix4()), eye: uniform(new THREE.Vector3()), vp: uniform(new THREE.Matrix4()), sun: uniform(new THREE.Vector3(0, 1, 0)) }; this.sky = 1; this.skyT = 0; this.pvp = new THREE.Matrix4(); this.pp = new THREE.Vector3(); this.pq = new THREE.Quaternion(); this.fresh = true; this.was = 0;
  }
  // скільки повітря на промені погляду освітлено: 14 кроків карткою тіней міста, у третині роздільності
  shafts(depth, map, gpu) {
    const u = this.u; return rtt(Fn(() => {
      const d = depth.sample(uv()).r, p = u.cam.mul(vec4(getViewPosition(uv(), d, u.inv), 1)).xyz, ray = p.sub(u.eye), L = length(ray).min(75).toVar(), dir = normalize(ray).toVar(), n = interleavedGradientNoise(screenCoordinate.xy), sum = float(0).toVar(), S = 14;
      If(u.ray.greaterThan(0.005), () => { Loop(S, ({ i }) => { const t = float(i).add(n).div(S), q = u.eye.add(dir.mul(L.mul(t))), s = u.vp.mul(vec4(q, 1)).xyz, z = (gpu ? s.z : s.z.mul(0.5).add(0.5)).sub(0.0012), lit = texture(map, vec2(s.x.mul(0.5).add(0.5), s.y.mul(-0.5).add(0.5))).compare(z); sum.addAssign(lit.mul(q.y.max(0).mul(-0.028).exp())); }); });
      const c = dir.dot(u.sun), ph = c.mul(0.5).add(0.5).pow(5).mul(0.85).add(0.1); return vec4(sum.div(S).mul(L.div(75)).mul(ph).mul(u.ray), 0, 0, 1);
    })(), null, null, { resolutionScale: 0.34, depthBuffer: false });
  }
  // c — кадр, depth — глибина, far — дальня площина; повертає колір до сяйва й тональної кривої
  see(c, depth, rays) {
    const u = this.u, dist = (q) => getViewPosition(q, depth.sample(q).r, u.inv).z.negate(), edge0 = u.focus.mul(1.5).add(3).mul(u.near).max(u.solid), coc = (z) => smoothstep(edge0, edge0.add(u.focus.mul(1.7).add(13).mul(u.near)), z), cc = (q) => c.sample(q).level(0).rgb, asp = vec2(u.asp, 1);
    return Fn(() => {
      const at = uv().toVar(), e = at.sub(0.5).toVar(), edge = length(e.mul(vec2(1.25, 1.05))).toVar(), shine = float(0).toVar();
      If(u.drop.greaterThan(0.01), () => {
        const lay = (k, seed, live, big) => { const g = at.mul(asp).mul(k), cell = floor(g), a = mx_cell_noise_float(vec3(cell, seed)), T = u.t.div(live).add(a.mul(7)), ep = floor(T), life = fract(T), r1 = mx_cell_noise_float(vec3(cell, ep.add(seed * 3))), r2 = mx_cell_noise_float(vec3(cell, ep.add(seed * 5 + 9))), r3 = mx_cell_noise_float(vec3(cell, ep.add(seed * 7 + 31))), slide = big ? life.pow(4).mul(0.42) : float(0), o = fract(g).sub(vec2(r1.mul(0.4).add(0.3), r2.mul(0.3).add(0.5).sub(slide.mul(-1)).min(0.8))).mul(vec2(1, big ? life.mul(-0.25).add(1) : 1)), R = r3.mul(0.11).add(0.075), l = length(o).div(R), on = step(big ? 0.66 : 0.6, r3.mul(0.5).add(a.mul(0.5))).mul(smoothstep(0, 0.05, life)).mul(smoothstep(1, 0.75, life)).mul(smoothstep(0.34, 0.56, edge)).mul(u.drop), body = smoothstep(1, 0.72, l).mul(on); at.addAssign(o.div(asp).div(k).mul(body).mul(-3.4)); shine.addAssign(body.mul(smoothstep(0.45, 0.05, length(o.div(R).sub(vec2(-0.35, -0.4))))).mul(0.3).sub(body.mul(smoothstep(0.55, 1, l)).mul(0.22))); };
        lay(5, 2, 7, true); lay(15, 4, 5, false);
      });
      const col = cc(at).toVar();
      If(u.dof.greaterThan(0.01), () => {
        const R = coc(dist(at)).mul(u.dof).toVar(); If(R.greaterThan(0.03), () => { const n = interleavedGradientNoise(screenCoordinate.xy).mul(6.283), s = col.min(6).toVar(), w = float(1).toVar(); Loop(14, ({ i }) => { const f = float(i).add(0.7), r = f.div(14).sqrt(), a = f.mul(2.39996).add(n), q = at.add(vec2(cos(a), sin(a)).mul(r).mul(R).mul(0.0125).div(asp)), k = smoothstep(0, 0.12, coc(dist(q))).mul(0.97).add(0.03); s.addAssign(cc(q).min(6).mul(k)); w.addAssign(k); }); col.assign(s.div(w)); });
      });
      // змаз поворотів: звідки точка прийшла за минулий кадр, стільки й тягнеться. Герой поруч із камерою не бере участі
      If(u.move.greaterThan(0.005), () => {
        const p = getViewPosition(at, depth.sample(at).r, u.inv), q = u.prev.mul(vec4(p, 1)), was = vec2(q.x.div(q.w).mul(0.5).add(0.5), q.y.div(q.w).mul(-0.5).add(0.5)), d = at.sub(was).mul(u.move).toVar(), l = length(d).toVar(), own = smoothstep(u.solid, u.solid.add(1.6), p.z.negate()); d.mulAssign(float(0.055).div(l.max(0.055)).mul(own).mul(step(0.0001, q.w)));
        If(length(d).greaterThan(0.0012), () => { const n = interleavedGradientNoise(screenCoordinate.xy), s = col.min(6).toVar(), w = float(1).toVar(); Loop(9, ({ i }) => { const o = at.add(d.mul(float(i).add(n).div(9).sub(0.5))), k = smoothstep(u.solid, u.solid.add(1.6), dist(o)).add(0.001); s.addAssign(cc(o).min(6).mul(k)); w.addAssign(k); }); col.assign(s.div(w)); });
      });
      If(u.rush.greaterThan(0.01), () => {
        const m = smoothstep(0.3, 0.72, edge).mul(u.rush).toVar(); If(m.greaterThan(0.01), () => { const n = interleavedGradientNoise(screenCoordinate.xy), s = col.min(6).toVar(); Loop(8, ({ i }) => { s.addAssign(cc(at.sub(at.sub(0.5).mul(float(i).add(n).div(8)).mul(m).mul(0.17))).min(6)); }); col.assign(s.div(9)); });
      });
      if (rays) { const k = vec2(0.0035).div(asp), r = (x, y) => rays.sample(uv().add(vec2(x, y).mul(k))).r; col.addAssign(U.sun.mul(r(0, 0).mul(2).add(r(1, 0.4)).add(r(-0.4, 1)).add(r(-1, -0.4)).add(r(0.4, -1)).div(6))); }
      col.mulAssign(shine.add(1).max(0));
      If(u.dust.greaterThan(0.01), () => { const g = mx_noise_float(vec3(uv().mul(asp).mul(3.2), 1.7)).mul(0.5).add(0.5), f = mx_noise_float(vec3(uv().mul(asp).mul(46), 5.1)), a = smoothstep(0.1, 0.75, edge).mul(0.55).add(0.16).mul(g.add(0.35)).add(smoothstep(0.42, 0.6, f).mul(0.35)).mul(u.dust).clamp(0, 0.75); col.assign(mix(col, U.haze.mul(vec3(0.62, 0.54, 0.44)), a)); });
      return vec4(col, 1);
    })();
  }
  // раз на кадр: що зараз діє
  step(dt) {
    const { v, u } = this, pk = peek, g = live.g && performance.now() - live.gt < 120 ? live.g : null, cam = v.cam, to = (k, x, up, dn = up) => { const q = u[k]; q.value += (x - q.value) * (1 - exp(-(x > q.value ? up : dn) * dt)); if (q.value < 0.004 && x === 0) q.value = 0; };
    cam.updateMatrixWorld(); u.t.value = performance.now() / 1000 % 600; u.asp.value = cam.aspect; u.inv.value.copy(cam.projectionMatrixInverse); u.cam.value.copy(cam.matrixWorld); u.eye.value.setFromMatrixPosition(cam.matrixWorld); u.sun.value.copy(v.sun.position).normalize(); const s = v.sun.shadow.camera; u.vp.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
    // промені: у пилюці й тумані густіші; за суцільних хмар світити нічому
    u.ray.value = (1 - wx.over) ** 1.5 * (0.07 + 0.04 * wx.dust + 0.08 * wx.gold + 0.22 * wx.fog) * (1 - 0.55 * N.night.value);
    // змаз: затвор триває однаково за будь-якої частоти кадрів; стрибок камери — не рух
    const vp = this.m ??= new THREE.Matrix4(), at = this.a ??= new THREE.Vector3(), tq = this.q ??= new THREE.Quaternion(); tq.setFromRotationMatrix(cam.matrixWorld); at.copy(u.eye.value); const cut = this.fresh || at.distanceTo(this.pp) > 3 || tq.angleTo(this.pq) > 0.7 || dt > 0.09;
    u.solid.value = g ? Max(1.5, g.scoped ? 0.5 : (g.cd ?? 4)) + 1.3 : 0.5; u.near.value = 4 ** (P.near * 2 - 1);
    if (pk === 'move') { vp.copy(cam.matrixWorld).invert(); const s = (this.w ??= new THREE.Matrix4()).makeRotationY(0.035 + 0.012 * Math.sin(performance.now() / 420)); u.prev.value.copy(cam.projectionMatrix).multiply(s); u.move.value = P.move * 1.6; }
    else { u.prev.value.multiplyMatrices(this.pvp, cam.matrixWorld); u.move.value = cut || pk || !g?.playing || g.me?.dead ? 0 : P.move * 1.6 * (g.aim ? 0.35 : 1) * Min(2, 1 / 60 / Max(dt, 0.004)); }
    this.pvp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.pp.copy(at); this.pq.copy(tq); this.fresh = false;
    let dof = 0, focus = 9, rush = 0, drop = 0; if (!g) dof = P.menu; else {
      const p = g.pos, me = g.me, o = cam.position, dead = me?.dead && !g.spec; const far = hypot(g.aimAt.x - o.x, g.aimAt.y - o.y, g.aimAt.z - o.z); if (!g.playing && !pk) { dof = P.menu; focus = 6; } else if (dead) { dof = 0.9 * P.menu; focus = 5; } else if (g.aim) { dof = Max(P.far, (g.scoped ? 1.6 : 1.3) * P.aim); focus = Max(6, far); } else { dof = P.far * 1.2; focus = Max(8, Min(far, 60)); }
      if (me && !me.dead && !g.aim) rush = (me.bt > g.serverNow && p.flying ? 1 : k01((-p.vy - 8) / 13) * k01(hypot(p.vx, p.vy, p.vz) / 15)) * P.rush; if ((this.skyT -= dt) < 0 && g.phys) { this.skyT = 0.3; this.sky = g.phys.ray(o.x, o.y, o.z, 0, 1, 0, 40) >= 39 ? 1 : 0; } drop = wx.rain * this.sky * (g.aim ? 0.3 : 1);
      if (g.shake > this.was + 0.05 && g.shake > 0.25) u.dust.value = Max(u.dust.value, Min(1, g.shake * 1.1)); this.was = g.shake;
    }
    if (pk) { dof = pk === 'aim' || pk === 'near' ? 1.3 * Max(P.aim, pk === 'near' ? 0.4 : 0) : pk === 'menu' ? P.menu : pk === 'far' ? P.far * 1.2 : 0; focus = pk === 'menu' ? 6 : 8; rush = pk === 'rush' ? P.rush : 0; }
    to('dof', dof, 9, 12); to('rush', rush, 7, 5); to('drop', drop, 1.5, 0.5); u.dust.value *= exp(-0.95 * dt); if (u.dust.value < 0.012) u.dust.value = 0; const f = u.focus; f.value = 2 ** (log2(f.value) + (log2(focus) - log2(f.value)) * (1 - exp(-9 * dt)));
  }
}
