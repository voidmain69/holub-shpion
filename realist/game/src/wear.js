// Знос матеріалів: подряпини, пил, бруд, іржа, облуплені кути, скло з кімнатами за ним.
// Усе рахується з однієї намальованої фактури й місця точки у світі, тож повторів не видно, а нових файлів не треба.
import * as THREE from 'three/webgpu';
import { abs, attribute, bumpMap, cameraPosition, cameraViewMatrix, cross, dot, float, floor, fract, length, max, min, mix, mx_cell_noise_float, normalize, normalViewGeometry, normalWorldGeometry, positionLocal, positionWorld, sin, smoothstep, step, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { rng } from '../../../shared/world.js';
import { N, awake } from './night.js';

// R — подряпини, G — дрібне зерно, B — плями (іржа, облуплення), A — патьоки
let D = null; const S = 1024;
export function detail() {
  if (D) return D; const R = rng(4711), px = new Uint8Array(S * S * 4), put = (ch, bg, fn) => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = bg; g.fillRect(0, 0, S, S); const at = (x, y, r, f) => { for (const a of x < r ? [0, S] : x > S - r ? [0, -S] : [0]) for (const b of y < r ? [0, S] : y > S - r ? [0, -S] : [0]) { g.setTransform(1, 0, 0, 1, x + a, y + b); f(); } g.setTransform(1, 0, 0, 1, 0, 0); }; fn(g, at); const d = g.getImageData(0, 0, S, S).data; for (let i = 0; i < px.length; i += 4) px[i + ch] = d[i]; };
  put(0, '#000', (g, at) => { g.lineCap = 'round'; for (let i = 0; i < 620; i++) { const deep = R() < 0.07, l = deep ? 60 + R() * 190 : 14 + R() * 90, a = R() < 0.5 ? R() * 6.28 : (R() - 0.5) * 0.7, b = (R() - 0.5) * l * 0.12, al = deep ? 0.55 + R() * 0.45 : 0.12 + R() * 0.38; at(R() * S, R() * S, 130, () => { g.rotate(a); g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = deep ? 1.6 + R() : 0.9; g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, b, l / 2, 0); g.stroke(); }); } });
  put(1, '#808080', (g, at) => { for (let i = 0; i < 16000; i++) { const r = 0.7 + R() * R() * 3.4, c = R() < 0.5 ? 20 : 235; at(R() * S, R() * S, 5, () => { g.fillStyle = `rgba(${c},${c},${c},${0.15 + R() * 0.4})`; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }); } });
  put(2, '#808080', (g, at) => { for (const [n, r0, al] of [[34, 210, 0.3], [150, 90, 0.26], [900, 30, 0.26], [3600, 9, 0.3]]) for (let i = 0; i < n; i++) { const r = r0 * (0.5 + R() * 0.7), c = R() < 0.5 ? 0 : 255; at(R() * S, R() * S, r, () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(${c},${c},${c},${al})`); q.addColorStop(0.55, `rgba(${c},${c},${c},${al * 0.6})`); q.addColorStop(1, `rgba(${c},${c},${c},0)`); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); }); } });
  put(3, '#000', (g, at) => { for (let i = 0; i < 210; i++) { const l = 120 + R() * 420, w = 2 + R() * R() * 20, al = 0.15 + R() * 0.5; at(R() * S, R() * S, 560, () => { const q = g.createLinearGradient(0, 0, 0, l); q.addColorStop(0, `rgba(255,255,255,${al})`); q.addColorStop(0.25, `rgba(255,255,255,${al * 0.7})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.lineTo(w * 0.15, l); g.lineTo(-w * 0.15, l); g.fill(); }); } });
  // у фактурі рядки йдуть знизу вгору: патьок має починатись угорі
  const row = S * 4, t = new Uint8Array(row); for (let y = 0; y < S / 2; y++) { const a = y * row, b = (S - 1 - y) * row; t.set(px.subarray(a, a + row)); px.copyWithin(a, b, b + row); px.set(t, b); }
  D = new THREE.DataTexture(px, S, S, THREE.RGBAFormat); D.wrapS = D.wrapT = THREE.RepeatWrapping; D.magFilter = THREE.LinearFilter; D.minFilter = THREE.LinearMipmapLinearFilter; D.generateMipmaps = true; D.anisotropy = 4; D.needsUpdate = true; return D;
}
export const EDGE = 64; // найдовша відстань до ребра, м
const RUST = [vec3(0.035, 0.014, 0.008), vec3(0.125, 0.047, 0.018)], DUST = vec3(0.3, 0.265, 0.21), MUD = vec3(0.085, 0.066, 0.047);

// спільні маски. at — координати на поверхні (м), low — висота над землею біля стіни, wet — мокрість
export function masks(at, nz, up, low, wet) {
  const t = detail(), a = texture(t, at.mul(0.42)), b = texture(t, at.mul(0.083)).b, drip = texture(t, vec2(at.x.mul(0.13), positionWorld.y.mul(0.055))).a.mul(up.oneMinus()), e3 = attribute('edge', 'vec4').xyz.mul(EDGE), e = min(e3.x, min(e3.y, e3.z));
  const edge = smoothstep(0.2, 0.015, e.add(a.b.sub(0.5).mul(0.34)).add(b.sub(0.5).mul(0.22))), near = smoothstep(26, 9, length(positionWorld.sub(cameraPosition)));
  const splash = low.mul(-1.15).exp().mul(up.oneMinus()).mul(nz.mul(1.1).add(a.b.mul(0.5)).sub(0.1)).clamp(0, 1), dust = up.mul(smoothstep(0.3, 0.72, b.mul(0.6).add(a.g.mul(0.2)).add(nz.mul(0.25)))).mul(wet.oneMinus());
  return { at, a, b, drip, edge: edge.mul(smoothstep(75, 30, length(positionWorld.sub(cameraPosition)))), near, splash, dust, scr: a.r.mul(near) };
}
// бруд від землі й патьоки — на всьому, що стоїть
export const soil = (c, q, k = 1) => mix(c.mul(mix(float(1), float(0.5), q.drip.mul(0.8).mul(k))), MUD, q.splash.mul(0.62 * k));
export const dusty = (c, q, k = 0.55) => mix(c, DUST.mul(q.a.g.mul(0.5).add(0.72)), q.dust.mul(k));

// фарбований метал: фарба → ґрунт і гола сталь на ребрах → іржа з патьоками
export function metal(m, col, rough, q) {
  const sc = texture(detail(), q.at.mul(1.15)), scr = sc.r.mul(q.near).mul(smoothstep(0.42, 0.6, q.b)).mul(0.42), k = q.b.mul(0.62).add(q.a.b.mul(0.42)).add(q.edge.mul(0.12)).add(q.splash.mul(0.12)), rust = smoothstep(0.685, 0.75, k), halo = smoothstep(0.6, 0.7, k).mul(rust.oneMinus()), bare = q.edge.mul(smoothstep(0.52, 0.66, q.a.b)).mul(0.8).max(scr).mul(rust.oneMinus()), run = q.drip.mul(smoothstep(0.42, 0.56, q.b)).mul(0.75);
  let c = mix(col, RUST[1].mul(0.9), halo.mul(0.35).max(run.mul(0.8))); c = mix(c, vec3(0.25, 0.245, 0.235), bare); c = mix(c, mix(RUST[0], RUST[1], q.a.g.mul(1.3).sub(0.15).add(q.a.b.sub(0.5)).clamp(0, 1)), rust);
  m.colorNode = dusty(mix(c, MUD, q.splash.mul(0.45)), q); m.metalnessNode = bare.mul(0.85).mul(q.dust.oneMinus()); m.roughnessNode = mix(mix(rough.add(q.a.g.sub(0.5).mul(0.22)).add(sc.b.sub(0.5).mul(0.3)).add(sc.r.mul(q.near).mul(0.16)), float(0.38), bare), float(0.96), rust.max(q.dust.mul(0.8)).max(q.splash.mul(0.6))).clamp(0.1, 1);
  m.normalNode = bumpMap(texture(detail(), q.at.mul(0.42)).b.mul(rust.mul(0.05).add(0.006)).sub(texture(detail(), q.at.mul(0.42)).r.mul(0.006)), q.near);
}
// дрібний метал і зброя: подряпини в місцевих координатах речі
export function scratched(k = 1.6) { const p = positionLocal, t = texture(detail(), vec2(p.z.add(p.x.mul(0.37)), p.y.add(p.x.mul(0.21))).mul(k)); return { s: t.r, g: t.g, b: t.b }; }

// ---------- скло ----------
// uv — метри від середини вікна й від його низу. За склом — кімната: стіни, стеля, підлога, штори, меблі
export function glass(m, tint, wet, rain) {
  const P = positionWorld, Nw = normalWorldGeometry, side = normalize(cross(vec3(0, 1, 0), Nw).add(vec3(1e-5, 0, 0))), V = normalize(P.sub(cameraPosition)), at = uv(), u = at.x, v = at.y, W = 2.9, LO = -1.05, HI = 4.9, DEEP = 5.2;
  const c = P.sub(side.mul(u)).sub(vec3(0, 1, 0).mul(v)), id = floor(c.mul(0.73).add(0.213)), h = mx_cell_noise_float(id), h2 = mx_cell_noise_float(id.add(vec3(17, 3, 5))), h3 = mx_cell_noise_float(id.add(vec3(5, 29, 11))), lamp = step(3.5, tint.a), lit = smoothstep(1.5, 1.9, tint.a).mul(N.lamp).mul(lamp.oneMinus()).mul(awake(tint.a.mul(91.7).fract()));
  const rx = dot(V, side), ry = V.y, rz = dot(V, Nw).negate().max(0.02), far = (o, d, lo, hi) => mix(float(lo), float(hi), step(0, d)).sub(o).div(mix(float(-1), float(1), step(0, d)).mul(abs(d).max(1e-4))), tx = far(u, rx, -W, W), ty = far(v, ry, LO, HI), tz = float(DEEP).div(rz), t = min(tx, min(ty, tz)), hx = u.add(rx.mul(t)), hy = v.add(ry.mul(t)), hz = rz.mul(t);
  const isZ = step(tz, min(tx, ty)), isY = step(ty, min(tx, tz)).mul(isZ.oneMinus()), paper = mix(mix(vec3(0.62, 0.5, 0.36), vec3(0.36, 0.45, 0.4), step(0.35, h2)), mix(vec3(0.58, 0.55, 0.5), vec3(0.5, 0.3, 0.24), step(0.85, h2)), step(0.6, h2));
  const shelf = isZ.mul(step(abs(hx.sub(h.sub(0.5).mul(3))), h3.mul(0.9).add(0.5))).mul(step(hy, h2.mul(1.9).add(0.5))), pic = isZ.mul(step(abs(hx.add(h3.sub(0.5).mul(3.4))), 0.55)).mul(step(abs(hy.sub(2.6)), 0.42)), plank = smoothstep(0.03, 0.06, abs(fract(hx.mul(1.7)).sub(0.5))).mul(0.3).add(0.7);
  let room = mix(paper.mul(isZ.mul(0.12).add(0.88)), mix(vec3(0.25, 0.15, 0.085).mul(plank), vec3(0.72, 0.69, 0.63), step(0, ry)), isY); room = mix(room, vec3(0.1, 0.06, 0.035).mul(h.add(0.6)), shelf.mul(0.9)); room = mix(room, mix(vec3(0.12, 0.2, 0.28), vec3(0.45, 0.25, 0.1), h), pic);
  const corner = min(float(W).sub(abs(hx)), min(hy.sub(LO), float(HI).sub(hy))).mul(mix(float(1), float(0), float(0))), ao = smoothstep(-0.2, 1.1, mix(corner, float(DEEP).sub(hz).min(float(W).sub(abs(hx)).add(isY.oneMinus().mul(9))), isZ.oneMinus())).mul(0.45).add(0.55);
  // світло: удень із вікна, вночі — лампа під стелею
  const day = hz.mul(-0.42).exp().mul(0.5).add(0.05).mul(N.night.oneMinus()), d2 = vec3(hx, hy.sub(3.9), hz.sub(2.3)), bulb = float(1.9).div(dot(d2, d2).mul(0.35).add(1)), k = tint.a.sub(2).clamp(0, 1), hue = mix(vec3(1, 0.56, 0.24), mix(vec3(1, 0.74, 0.44), vec3(0.5, 0.72, 1), smoothstep(0.86, 0.9, k)), smoothstep(0.3, 0.5, k));
  // штори: або з боків, або щільні (світлий відтінок скла з розкладки)
  const shut = smoothstep(0.06, 0.1, tint.r), fold = sin(u.mul(34).add(sin(u.mul(9)).mul(1.4))).mul(0.22).add(0.78), open = h3.mul(0.75).add(0.3), cur = max(shut, step(0.42, h).mul(step(open, abs(u)))).mul(lamp.oneMinus()), cloth = mix(vec3(0.66, 0.6, 0.5), mix(vec3(0.42, 0.17, 0.12), vec3(0.24, 0.32, 0.36), step(0.5, h2)), step(0.45, h3).mul(shut.oneMinus())).mul(fold);
  const seen = mix(room.mul(ao).mul(vec3(day).mul(0.6).add(hue.mul(bulb).mul(lit))), cloth.mul(vec3(N.night.oneMinus().mul(0.2)).add(hue.mul(lit).mul(0.85))), cur), fres = dot(V, Nw).abs().oneMinus().pow(5).mul(0.9).add(0.1);
  // саме скло: нерівне, кожна шибка під своїм кутом; пил у кутках і патьоки; у дощ — краплі
  const t1 = texture(detail(), vec2(u, v).mul(0.5)), wave = texture(detail(), P.xz.add(P.y).mul(0.05)).b.sub(0.5), film = smoothstep(0.5, 0.02, v).mul(0.5).add(smoothstep(0.6, 1.25, abs(u)).mul(0.25)).add(t1.a.mul(0.5)).add(t1.b.sub(0.45).mul(0.35)).clamp(0, 1).mul(t1.g.mul(0.7).add(0.45)).mul(wet.mul(0.7).oneMinus()).mul(lamp.oneMinus());
  const g = vec2(u, v.add(0)).mul(8.5), cell = floor(g), q = mx_cell_noise_float(vec3(cell, 3)), q2 = mx_cell_noise_float(vec3(cell, 8)), f = fract(g).sub(0.5).sub(vec2(q.sub(0.5), q2.sub(0.5)).mul(0.5)), r = q2.mul(0.16).add(0.07), bead = smoothstep(r, r.mul(0.6), length(f)).mul(step(0.35, q)).mul(wet).mul(smoothstep(20, 8, length(P.sub(cameraPosition)))).mul(lamp.oneMinus()), run = t1.a.mul(rain).mul(smoothstep(0.55, 0.9, fract(v.mul(0.4).add(time.mul(0.35)).add(floor(u.mul(7)).mul(0.37)))));
  const tilt = vec2(h.sub(0.5).mul(0.03).add(wave.mul(0.05)), h3.sub(0.5).mul(0.03).add(wave.mul(0.035))).add(f.div(r).mul(bead).mul(0.55)); m.normalNode = normalize(normalViewGeometry.add(cameraViewMatrix.transformDirection(side.mul(tilt.x).add(vec3(0, tilt.y, 0)).add(vec3(1e-6, 0, 0))).mul(length(tilt).add(1e-6))));
  m.colorNode = mix(mix(vec3(0.012, 0.014, 0.015), tint.rgb, lamp).mul(N.night.mul(0.5).oneMinus()), DUST, film.mul(0.34)); m.roughnessNode = film.mul(0.42).add(run.mul(0.15)).add(t1.r.mul(0.1)).add(0.035).clamp(0.03, 1); return { light: seen.mul(fres.oneMinus()).mul(film.mul(0.45).oneMinus()).mul(bead.mul(0.3).add(1)), lamp };
}
