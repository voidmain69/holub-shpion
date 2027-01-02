// Повітря: пух, мошка, метелики, нетлі; пара з люків і дим; конуси світла під ліхтарями; зграї в небі; білизна й прапори.
// Усе рухає відеокарта: на процесорі лише сліди руху персонажів. Кожен вид — один виклик малювання.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, cos, float, floor, fract, length, mix, normalize, normalWorld, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { rng } from '../../../shared/world.js';
import { F } from '../../../shared/config.js';
import { live, U, wx } from './weather.js';
import { N, WARM } from './night.js';
import { smoke } from './shots.js';
import { SKIN } from './birds.js';
const { hypot, random: rnd, floor: fl } = Math, isLawn = (b) => !b.thin && !b.solid && b.color !== 0xcfc6b4;
// A.t — секунди (по колу), blow — куди вже віднесло вітром, day/dry/high — чи літають комахи й птахи
export const A = { t: uniform(0), blow: uniform(new THREE.Vector2()), day: uniform(1), dry: uniform(1), steam: uniform(1) };
const inst = (plane, n, o) => { const g = new THREE.InstancedBufferGeometry(); g.index = plane.index; for (const k in plane.attributes) g.setAttribute(k, plane.attributes[k]); for (const k in o) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(o[k]), o[k].length / n)); g.instanceCount = n; return g; };
const add = (to, g, m, order = 7) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; to.add(o); return o; };
// картка обличчям до ока: p — центр, s — розмір, turn — поворот
const board = (p, s, turn) => { const f = p.sub(cameraPosition), r = normalize(cross(vec3(0, 1, 0), f)), u = normalize(cross(f, r)), q = positionGeometry, c = cos(turn), n = sin(turn), x = q.x.mul(c).sub(q.y.mul(n)), y = q.x.mul(n).add(q.y.mul(c)); return p.add(r.mul(x.mul(s))).add(u.mul(y.mul(s))); };

export class Air {
  constructor(to, W, { lamps, roofs, stacks, cloth }, Q) {
    this.g = new THREE.Group(); this.g.name = 'air'; this.g.userData.air = this; this.clothL = cloth; to.add(this.g); this.R = rng(W.seed ^ 0x3c1f); this.k = Q.fx < 1 ? 0.5 : 1; this.near = new Map();
    this.specks(W, lamps); this.butterflies(W); this.plumes(W, roofs, stacks, Q); if (Q.shadow) this.cones(lamps); this.flocks(W); this.cloth(cloth);
  }
  // 0 — пух і насіння кульбаб над газоном, 1 — мошка над баком, 2 — нетлі довкола ліхтаря
  specks(W, lamps) {
    const R = this.R, at = [], seed = [], put = (x, y, z, k, n) => { for (let i = 0; i < n * this.k; i++) { at.push(x, y, z, k); seed.push(R(), R(), R(), R()); } };
    for (const b of W.boxes.filter(isLawn)) put(b.x, b.y + b.h, b.z, 0, 80); for (const c of W.containers) if (c.type === 'dumpster' || c.type === 'bin') put(c.x, c.y + (c.type === 'dumpster' ? 3.3 : 2.3), c.z, 1, 22); for (const l of lamps) put(l[0], l[1] - 0.1, l[2], 2, 9);
    const n = at.length / 4; if (!n) return; const a = attribute('at', 'vec4'), s = attribute('seed', 'vec4'), kind = a.w, t = A.t, is = (k) => kind.sub(k).abs().lessThan(0.5);
    const B = 17, w0 = fract(s.xz.add(A.blow.div(B))), fluff = a.xyz.add(vec3(w0.x.sub(0.5).mul(B), s.y.mul(s.y).mul(3.6).add(0.35).add(sin(t.mul(0.5).add(s.w.mul(40))).mul(0.3)), w0.y.sub(0.5).mul(B))).add(vec3(sin(t.mul(0.9).add(s.w.mul(20))), 0, cos(t.mul(0.7).add(s.y.mul(30)))).mul(0.25)), rim = smoothstep(0.5, 0.4, w0.x.sub(0.5).abs()).mul(smoothstep(0.5, 0.4, w0.y.sub(0.5).abs()));
    const buzz = (r, v) => vec3(sin(t.mul(v).mul(s.x.add(0.6)).add(s.w.mul(50))).add(sin(t.mul(v * 2.3).add(s.y.mul(60))).mul(0.4)), sin(t.mul(v * 1.3).mul(s.y.add(0.5)).add(s.x.mul(70))).mul(0.6), cos(t.mul(v * 1.1).mul(s.z.add(0.6)).add(s.y.mul(80)))).mul(s.z.mul(0.6).add(0.4)).mul(r);
    const p = is(0).select(fluff, is(1).select(a.xyz.add(buzz(0.62, 2.1)), a.xyz.add(buzz(0.6, 3.1)))), d = length(p.sub(cameraPosition)), base = is(0).select(s.w.mul(0.03).add(0.026), is(1).select(0.015, 0.034)), size = base.max(d.mul(0.0011)), far = is(0).select(smoothstep(30, 18, d), is(1).select(smoothstep(17, 9, d), smoothstep(46, 26, d)));
    const kv = is(0).select(A.day.mul(A.dry).mul(rim).mul(0.85), is(1).select(A.day.mul(A.dry).mul(0.75), N.lamp.mul(A.dry).mul(0.9))).mul(far).mul(base.div(size).pow(1.3)).mul(smoothstep(0.5, 1.2, d)), k = varying(kv), kd = varying(kind), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.positionNode = board(p, kv.greaterThan(0.01).select(size, 0), s.w.mul(6).add(t.mul(0.4))); const q = uv().sub(0.5), r = length(q).mul(2), ang = q.y.atan(q.x), rays = ang.mul(5).cos().abs().pow(6).mul(0.75).add(0.25);
    // пух — зірочка з волосків довкола насінини; решта — крапки
    m.opacityNode = kd.lessThan(0.5).select(smoothstep(1, 0.5, r).mul(rays).max(smoothstep(0.3, 0.1, r)), smoothstep(1, 0.6, r)).mul(k); m.colorNode = kd.lessThan(0.5).select(U.haze.mul(1.5).add(U.sun.mul(0.16)), kd.lessThan(1.5).select(vec3(0.03, 0.028, 0.022), WARM.mul(2.6))); this.sp = add(this.g, inst(new THREE.PlaneGeometry(2, 2), n, { at, seed }), m);
  }
  // метелик: дві трикутні пари крил на петлі; політ ривками від квітки до квітки
  butterflies(W) {
    const R = this.R, at = [], seed = []; for (const b of W.boxes.filter(isLawn)) for (let i = 0; i < 4; i++) { at.push(b.x + (R() - 0.5) * b.w * 0.7, b.y + b.h, b.z + (R() - 0.5) * b.d * 0.7); seed.push(R(), R(), R(), R()); } const n = at.length / 3; if (!n) return;
    const g = new THREE.BufferGeometry(), P = []; for (const s of [-1, 1]) P.push(0, 0, -0.1, s, 0, -0.95, s * 0.95, 0, 0.05, 0, 0, -0.1, s * 0.95, 0, 0.05, 0, 0, 0.15, 0, 0, 0.1, s * 0.8, 0, 0.1, s * 0.62, 0, 0.85); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex([...Array(P.length / 3).keys()]);
    const a = attribute('at', 'vec3'), s = attribute('seed', 'vec4'), t = A.t.mul(s.x.mul(0.25).add(0.3)).add(s.y.mul(60)), path = vec3(sin(t).add(sin(t.mul(2.7)).mul(0.4)).mul(2.4), sin(t.mul(1.9)).mul(0.45).add(sin(t.mul(11)).mul(0.09)).add(1), cos(t.mul(0.8)).add(sin(t.mul(2.1)).mul(0.5)).mul(2.4)), c = a.add(path), h = t.add(s.z.mul(6)).add(sin(t.mul(2.7))), q = positionGeometry, flap = sin(A.t.mul(21).add(s.w.mul(30))).mul(0.75).add(0.35), d = length(c.sub(cameraPosition)), K = smoothstep(34, 26, d).mul(A.day).mul(A.dry), z = s.w.mul(0.05).add(0.085).mul(K.greaterThan(0.02).select(1, 0));
    const x = q.x.mul(cos(flap)), y = q.x.abs().mul(sin(flap)), ch = cos(h), sh = sin(h); const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.positionNode = c.add(vec3(x.mul(ch).add(q.z.mul(sh)), y, q.z.mul(ch).sub(x.mul(sh))).mul(z)); const e = varying(length(q.xz)), col = varying(s.z), hue = col.lessThan(0.4).select(vec3(0.9, 0.88, 0.8), col.lessThan(0.7).select(vec3(0.95, 0.72, 0.12), col.lessThan(0.88).select(vec3(0.85, 0.3, 0.06), vec3(0.25, 0.42, 0.85))));
    m.colorNode = hue.mul(smoothstep(1.05, 0.82, e).mul(0.85).add(0.15)).mul(U.haze.mul(0.9).add(U.sun.mul(0.13))); this.bf = add(this.g, inst(g, n, { at, seed }), m, 0);
  }
  // пара з люків, витяжок і димарів. Клуб народжується малим, росте, тане; вітер зносить його щораз сильніше
  plumes(W, roofs, stacks, Q) {
    const R = this.R, at = [], seed = [], pow = [], put = (x, y, z, s, rise, n, a) => { for (let i = 0; i < n; i++) { at.push(x, y, z, s); seed.push((i + R() * 0.5) / n, R(), R(), R()); pow.push(rise, a); } }, lids = [], road = W.objs.filter((o) => /^road_straight/.test(o.m));
    for (const o of road) if (R() < 0.3) { const q = o.ry ? [R() < 0.5 ? 3 : -3, (R() - 0.5) * 3] : [(R() - 0.5) * 3, R() < 0.5 ? 3 : -3]; lids.push([o.x + q[0], o.y + 0.755, o.z + q[1]]); }
    lids.forEach((l, i) => { if (i % 2 === 0) put(...l, 0.5, 2.6, Q.fx < 1 ? 6 : 10, 0.36); }); for (const p of roofs) put(...p, 0.3, 2.2, Q.fx < 1 ? 5 : 8, 0.34); for (const p of stacks) put(...p, 2, 15, Q.fx < 1 ? 9 : 16, 0.42); this.lids(lids);
    const n = at.length / 4; if (!n) return; const a = attribute('at', 'vec4'), s = attribute('seed', 'vec4'), w = attribute('lift', 'vec2'), big = smoothstep(1, 1.5, a.w), life = fract(A.t.mul(mix(float(0.24), float(0.075), big)).add(s.x)), drift = vec2(0.86, 0.5).mul(life.pow(1.5)).mul(w.x).mul(U.gust.mul(2.2).add(0.25)), p = a.xyz.add(vec3(drift.x, life.pow(0.8).mul(w.x).mul(U.gust.mul(-0.5).add(1)), drift.y)).add(vec3(s.y.sub(0.5), 0, s.z.sub(0.5)).mul(a.w).mul(life.add(0.3))), d = length(p.sub(cameraPosition));
    const size = a.w.mul(life.mul(2.6).add(0.55)), fv = smoothstep(0, 0.14, life).mul(smoothstep(1, 0.3, life)).mul(w.y).mul(mix(A.steam, float(1), big)).mul(mix(smoothstep(75, 45, d), float(1), big)).mul(smoothstep(0.8, 3, d)), fade = varying(fv), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.positionNode = board(p, fv.greaterThan(0.004).select(size, 0), s.w.mul(6.28).add(life.mul(s.y.sub(0.5)).mul(2.5)));
    const t = texture(smoke(), uv()); m.opacityNode = t.a.mul(fade); m.colorNode = U.haze.mul(t.r.mul(0.75).add(0.55)).add(U.sun.mul(0.035)).add(WARM.mul(N.lamp).mul(0.035)); this.pl = add(this.g, inst(new THREE.PlaneGeometry(2, 2), n, { at, seed, lift: pow }), m, 6);
  }
  lids(L) {
    if (!L.length) return; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#35332f'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = '#151412'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke(); g.fillStyle = '#5a564f'; for (let y = -4; y < 5; y++) for (let x = -4; x < 5; x++) if (hypot(x, y) < 4.3) g.fillRect(64 + x * 11 - 4, 64 + y * 11 - 4, 7, 7); g.fillStyle = '#080807'; for (const s of [-1, 1]) g.fillRect(64 + s * 26 - 4, 60, 8, 8);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, metalness: 0.55, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), m, L.length); L.forEach((p, i) => o.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i * 1.3).setPosition(p[0], p[1], p[2]))); o.receiveShadow = true; o.computeBoundingSphere(); this.g.add(o);
  }
  // світло під ліхтарем видно в повітрі: слабко — ясної ночі, виразно — в тумані й дощі
  cones(lamps) {
    if (!lamps.length) return; const H = 7.4, g = new THREE.CylinderGeometry(0.22, 3.5, H, 28, 1, true).translate(0, -H / 2, 0), at = lamps.flatMap((l) => l.slice(0, 3)), a = attribute('at', 'vec3'), p = a.add(positionGeometry), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }), h = uv().y, v = positionWorld.sub(cameraPosition), d = length(v), slope = vec3(normalWorld.x, 0, normalWorld.z).normalize(), face = slope.dot(vec3(v.x, 0, v.z).normalize()).abs();
    m.positionNode = p; m.normalNode = null; m.colorNode = WARM.mul(face.pow(2.2)).mul(h.pow(1.5)).mul(N.lamp).mul(N.mist.mul(1.1).add(0.3)).mul(smoothstep(2, 7, d)).mul(smoothstep(90, 50, d)); this.cn = add(this.g, inst(g, lamps.length, { at }), m, 5);
  }
  // зграї високо над стелею польоту: з голубами гравців не сплутаєш
  flocks(W) {
    const R = this.R, at = [], seed = []; for (let f = 0; f < 4; f++) { const r = W.half * (0.5 + R() * 0.8) + 20, h = 84 + R() * 26, ph = R(), sp = (R() < 0.5 ? -1 : 1) * (0.035 + R() * 0.02), cx = (R() - 0.5) * W.half, cz = (R() - 0.5) * W.half, n = 9 + fl(R() * 9); for (let i = 0; i < n; i++) { const row = Math.ceil(i / 2) , s = i % 2 ? 1 : -1; at.push(cx, h + R() * 2, cz, r + s * row * 2.3 + R()); seed.push(ph - row * 1.9 / r * Math.sign(sp), sp, R(), 0.8 + R() * 0.35); } }
    const n = at.length / 4, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.7, 0.1, 0, 0.1, -0.1, 0, 0.1, 0, 0, 0.7, -0.1, 0, 0.1, 0.1, 0, 0.1, 0.05, 0, -0.25, 1.25, 0, 0.1, 0.05, 0, 0.25, -0.05, 0, -0.25, -0.05, 0, 0.25, -1.25, 0, 0.1], 3)); g.setIndex([...Array(12).keys()]);
    const a = attribute('at', 'vec4'), s = attribute('seed', 'vec4'), ph = s.x.mul(1).add(A.t.mul(s.y)).mul(1), q = positionGeometry, c = cos(ph), n2 = sin(ph), dir = s.y.sign(), glide = smoothstep(-0.3, 0.4, sin(A.t.mul(0.5).add(s.x.mul(9)))), y = q.x.abs().mul(sin(A.t.mul(9).add(s.z.mul(3))).mul(0.55).mul(glide).add(0.12)), rx = q.x, rz = q.z.mul(dir), o = vec3(c.mul(rx).add(n2.mul(rz)), y, n2.mul(rx).sub(c.mul(rz))).mul(s.w);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false }); m.positionNode = vec3(a.x.add(c.mul(a.w)), a.y, a.z.add(n2.mul(a.w))).add(o.mul(A.day.greaterThan(0.02).select(1, 0))); m.colorNode = mix(vec3(0.05, 0.055, 0.07), U.haze, U.fog.mul(0.5).add(U.over.mul(0.25)).add(0.15)); m.opacityNode = A.day.mul(U.fog.oneMinus()).mul(0.9); this.fk = add(this.g, inst(g, n, { at, seed }), m, 1);
  }
  // тканина висить на верхньому краї: що нижче, то більше її несе вітер
  cloth(L) {
    if (!L.length) return; const n = L.length, g0 = new THREE.PlaneGeometry(1, 1, 6, 6).translate(0, -0.5, 0), at = [], ax = [], col = [], sz = []; for (const c of L) { at.push(...c.p, c.flag ? 1 : 0); ax.push(...c.x, this.R() * 6); col.push(...c.c); sz.push(c.w, c.h, ...(c.c2 ? [1] : [0])); } const c2 = L.flatMap((c) => c.c2 ?? c.c);
    const a = attribute('at', 'vec4'), x = attribute('ax', 'vec4'), s = attribute('size', 'vec3'), q = positionGeometry, t = U.phase.mul(1.5).add(x.w), flag = a.w, side = normalize(cross(x.xyz, vec3(0, 1, 0))), u = q.x.add(0.5), free = mix(q.y.negate().pow(1.3), u, flag), wave = sin(t.mul(2.2).sub(u.mul(mix(float(2.5), float(7), flag))).add(q.y.mul(3))).mul(0.5).add(sin(t.mul(0.9)).mul(0.5)), g = U.gust.mul(0.8).add(0.12);
    const droop = flag.mul(u).mul(U.gust.mul(1.4).oneMinus().clamp(0, 1)), m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95 }); m.positionNode = a.xyz.add(x.xyz.mul(q.x.mul(s.x).add(flag.mul(0.5).mul(s.x)).mul(droop.mul(0.3).oneMinus()))).add(vec3(0, 1, 0).mul(q.y.mul(s.y).sub(droop.mul(s.x).mul(0.55)))).add(side.mul(wave.mul(free).mul(g).mul(mix(float(0.55), float(0.4), flag)))).add(vec3(0.86, 0, 0.5).mul(free.mul(U.gust).mul(0.35).mul(flag.oneMinus())));
    const up = L.filter((c) => c.flag); if (up.length) { const o = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.045, 4.6, 6).translate(0, -2.1, 0), new THREE.MeshStandardMaterial({ color: 0x8b8f94, metalness: 0.6, roughness: 0.5 }), up.length); up.forEach((c, i) => o.setMatrixAt(i, new THREE.Matrix4().setPosition(...c.p))); o.receiveShadow = true; o.computeBoundingSphere(); this.g.add(o); }
    const fold = varying(wave.mul(free).mul(g)), low = varying(q.y); m.colorNode = mix(attribute('col', 'vec3'), attribute('col2', 'vec3'), smoothstep(-0.49, -0.51, low)).mul(fold.mul(0.35).add(0.9)); m.normalNode = null; const o = add(this.g, inst(g0, n, { at, ax, col, col2: c2, size: sz }), m, 0); o.receiveShadow = true;
  }
  update(dt, eye) {
    const day = Math.max(0, 1 - wx.night * 2.2), still = 1 - Math.min(1, wx.gust * 0.5); A.t.value = Date.now() / 1000 % 3600; A.blow.value.x = (A.blow.value.x + wx.vx * dt * 0.3 + dt * 0.12) % 17; A.blow.value.y = (A.blow.value.y + wx.vz * dt * 0.3 + dt * 0.05) % 17; A.day.value = day; A.dry.value = Math.max(0, 1 - wx.rain * 2.5) * (1 - wx.fog * 0.6) * still;
    A.steam.value = 0.6 + 0.4 * Math.max(wx.wet, wx.night, wx.over * 0.6, wx.low); if (this.bf) this.bf.visible = day > 0.02 && wx.rain < 0.35; if (this.cn) this.cn.visible = N.lamp.value > 0.01; if (this.fk) this.fk.visible = day > 0.02 && wx.fog < 0.95; void eye;
  }
}

// ---------- сліди руху ----------
const LEAF = [0x8f7a3a, 0x6f7a34, 0xa5692c, 0x7a5a30];
export class Trails {
  constructor() { this.m = new Map(); }
  step(g, dt) {
    const eye = g.cam.position, S = g.shots, fx = g.fx, wet = wx.wet; for (const [id, b] of g.birds) {
      const c = b.cur, v = b.vel; if (!v || c.flags & (F.DEAD | F.GONE) || hypot(c.x - eye.x, c.z - eye.z) > 48) { this.m.delete(id); continue; }
      let o = this.m.get(id); if (!o) this.m.set(id, (o = { x: v.x, y: v.y, z: v.z, n: 0, w: 0, f: 2, on: b.on })); const sp = hypot(v.x, v.z), h = c.y - (b.floor ?? c.y), street = (b.floor ?? 9) < 0.35; o.n -= dt; o.w -= dt; o.f -= dt;
      // крутий віраж чи різке гальмування — одна-дві пір'їни
      const k = 1 - Math.exp(-7 * dt); o.x += (v.x - o.x) * k; o.y += (v.y - o.y) * k; o.z += (v.z - o.z) * k; if (!b.human && c.flags & F.FLY && o.f < 0 && hypot(v.x - o.x, v.y - o.y, v.z - o.z) > 8.5) { o.f = 1.3; const q = SKIN[g.S.birds.get(id)?.skin ?? 0]; fx.feathers(c.x, c.y + 0.5, c.z, rnd() < 0.5 ? 2 : 3, [q[0], q[3]], b.floor); }
      // низький політ здіймає з землі пил і листя, а з мокрої — водяний пил
      if (c.flags & F.FLY && h < 2.4 && h > 0.15 && (sp > 7 || v.y > 2) && o.n < 0) { o.n = 0.09; const x = c.x + (rnd() - 0.5), z = c.z + (rnd() - 0.5), y = b.floor; if (wet > 0.35) S.puff(x, y + 0.15, z, v.x * 0.2, 0.5, v.z * 0.2, 0.2, 0.9, 0.5, 0xbfc8d0, 0.2); else { S.puff(x, y + 0.15, z, v.x * 0.18, 0.35, v.z * 0.18, 0.25, 1.3, 1, 0xb5a68c, 0.2); } if (rnd() < (street ? 0.3 : 0.5) && y < 1) fx.piece({ x, y: y + 0.1, z, vx: v.x * 0.25 + rnd() - 0.5, vy: 2 + rnd(), vz: v.z * 0.25 + rnd() - 0.5, c: LEAF[rnd() * 4 | 0], s: 0.14, l: 3.5, g: 2.4, flat: true, fl: y }); }
      // біг і приземлення по мокрому: бризки
      const hit = b.on && o.on === false; if (wet > 0.35 && b.on && (hit || (sp > 3.2 && o.w < 0)) && (b.floor ?? 9) < 1) { o.w = 0.16; const n = hit ? 12 : 3; for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = 1 + rnd() * (hit ? 2.4 : 1.1); fx.piece({ x: c.x, y: c.y + 0.06, z: c.z, vx: Math.cos(a) * r + v.x * 0.15, vy: 1.4 + rnd() * (hit ? 2.4 : 1), vz: Math.sin(a) * r + v.z * 0.15, c: wx.night > 0.5 ? 0x14171b : 0x454b52, s: 0.035, st: 0.022, l: 0.4, g: 14 }); } live.w?.ripple?.(c.x, (b.floor ?? c.y) + 0.035, c.z); } o.on = b.on;
    }
  }
}
