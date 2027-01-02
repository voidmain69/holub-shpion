// Погода: сонце й тіні хмар, захід, вітер, пил, дощ із калюжами, туман. Іде за годинником, тож у всіх гравців однакова.
// Для перевірки: ?wx=clear|gold|wind|grey|rain|fog|dusk|night|neon|dawn (neon — нічний дощ)
import * as THREE from 'three/webgpu';
import { Howler } from 'howler';
import { N, lampLight, shine } from './night.js';
import { castShadow } from './post.js';
import { attribute, equirectUV, exp as expN, float, floor, fract, length, mix, mx_cell_noise_float, mx_noise_float, normalize, normalWorldGeometry, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4, cross, cameraViewMatrix, cameraPosition, positionView, fog as fogOf } from 'three/tsl';
const { min, max, exp, sin: Sin, hypot, PI } = Math, lerp = (a, b, k) => a + (b - a) * k, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// over — хмарність, sun — множник сонця, gold — надвечір'я, wind — вітер, dust — пил
const SKY = {
  clear: { over: 0, gold: 0, fog: 0, rain: 0, wind: 0.3, dust: 0.55 }, gold: { over: 0.05, gold: 1, fog: 0.12, rain: 0, wind: 0.22, dust: 1 }, wind: { over: 0.35, gold: 0.15, fog: 0, rain: 0, wind: 1, dust: 1 },
  grey: { over: 0.85, gold: 0, fog: 0.15, rain: 0, wind: 0.6, dust: 0.2 }, rain: { over: 1, gold: 0, fog: 0.4, rain: 1, wind: 0.7, dust: 0 }, fog: { over: 0.8, gold: 0, fog: 1, rain: 0, wind: 0.08, dust: 0 },
  dusk: { over: 0.1, gold: 0.8, fog: 0.15, rain: 0, wind: 0.25, dust: 0.2, night: 0.55 }, night: { over: 0.08, gold: 0, fog: 0.06, rain: 0, wind: 0.25, dust: 0, night: 1 }, neon: { over: 0.9, gold: 0, fog: 0.3, rain: 0.85, wind: 0.45, dust: 0, night: 1 }, dawn: { over: 0.15, gold: 0.7, fog: 0.5, rain: 0, wind: 0.1, dust: 0.3, night: 0.3 },
};
// low — низовий туман: стелиться по газонах і вулицях, дахи чисті
for (const [k, v] of Object.entries({ dawn: 1, fog: 0.8, night: 0.28, dusk: 0.25, gold: 0.12 })) SKY[k].low = v;
for (const k in SKY) { SKY[k].night ??= 0; SKY[k].low ??= 0; }
const PLAN = [['clear', 130], ['wind', 80], ['grey', 50], ['rain', 110], ['fog', 80], ['clear', 90], ['gold', 110], ['dusk', 60], ['night', 120], ['neon', 120], ['night', 70], ['dawn', 60]], LONG = PLAN.reduce((a, p) => a + p[1], 0), BLEND = 22, KEYS = Object.keys(SKY.clear), DIR = V(0.86, 0, 0.5);
export const wx = { ...SKY.clear, gust: 0.3, wet: 0, name: 'clear', vx: 0, vz: 0 };
// те, що читають шейдери
export const U = { gust: uniform(0.3), phase: uniform(0), wet: uniform(0), cloud: uniform(vec2(0, 0).value ?? new THREE.Vector2()), sun: uniform(new THREE.Color()), over: uniform(0), fog: uniform(0), grey: uniform(new THREE.Color()), haze: uniform(new THREE.Color()), tint: uniform(new THREE.Color(1, 1, 1)), eye: uniform(V()), drop: uniform(V()), fall: uniform(V(0, -1, 0)), rain: uniform(0), ring: uniform(0), mote: uniform(V()), dust: uniform(0), low: uniform(0), toSun: uniform(V(0, 1, 0)), near: uniform(100), far: uniform(250) };
U.cloud.value = new THREE.Vector2();
const force = new URLSearchParams(location.search).get('wx');
function plan() { if (SKY[force]) return [SKY[force], SKY[force], 0, force]; let t = Date.now() / 1000 % LONG; for (let i = 0; i < PLAN.length; i++) { const [n, d] = PLAN[i]; if (t < d) { const b = PLAN[(i + 1) % PLAN.length][0]; return [SKY[n], SKY[b], max(0, (t - (d - BLEND)) / BLEND), n]; } t -= d; } }
// листя й трава: нахил за вітром і тремтіння, фаза накопичується, тож пориви не смикають
export const swayBy = (p, w) => { const a = U.phase.add(p.x.mul(0.16)).add(p.z.mul(0.11)), g = U.gust; return p.add(vec3(sin(a).add(sin(a.mul(2.3).add(p.y)).mul(0.4)).mul(g.mul(1.5).add(0.45)).add(g.mul(g).mul(DIR.x * 2.6)), sin(a.mul(1.7).add(p.y)).mul(g.mul(0.5).add(0.12)), sin(a.mul(0.8).add(1.3)).mul(g.add(0.3)).add(g.mul(g).mul(DIR.z * 2.6))).mul(w)); };

export class Weather {
  constructor(v, sky, hz, noise, Q) {
    this.v = v; this.Q = Q; this.hz = new THREE.Color().setRGB(...hz, THREE.LinearSRGBColorSpace); this.vel = V(); this.o = V(); this.m = V(); this.first = true; this.rings = []; const { scene, sun } = v;
    // тінь хмар пливе містом
    const q = positionWorld.xz.sub(positionWorld.y.mul(vec2(0.4, 0.3))).mul(0.0052).add(U.cloud), n = texture(noise, q).r.mul(0.65).add(texture(noise, q.mul(2.7).add(0.3)).r.mul(0.35)); sun.colorNode = U.sun.mul(mix(float(1), smoothstep(0.43, 0.51, n.oneMinus()).mul(0.7).add(0.3), U.over.oneMinus())).mul(castShadow(Q, v.gpu)); scene.add(lampLight());
    // небо: фото, поверх нього хмарна пелена, унизу серпанок
    const d = normalize(normalWorldGeometry), h = d.y.max(0), p = d.xz.div(h.add(0.18)).mul(1.1).add(U.cloud.mul(9)), c = mx_noise_float(p).mul(0.6).add(mx_noise_float(p.mul(2.7)).mul(0.28)), pall = U.grey.mul(c.mul(0.3).add(1)).mul(h.mul(0.25).add(0.92)); const cover = U.over.mul(U.over.mul(0.3).add(c.mul(0.5)).add(0.7).clamp(0, 1)).clamp(0, 1), day = mix(texture(sky, equirectUV(d)).rgb.mul(U.tint), pall, cover).mul(N.night.oneMinus().pow(2));
    // ніч: зорі, місяць із плямами й ореолом, хмари, підсвічені містом
    const g = d.mul(150), star = smoothstep(0.3, 0.02, length(fract(g).sub(0.5))).mul(smoothstep(0.985, 1, mx_cell_noise_float(floor(g)))).mul(smoothstep(0.05, 0.35, h)), ang = length(d.sub(N.moon)), face = mx_noise_float(d.mul(55)).mul(0.3).add(0.95), moon = smoothstep(0.034, 0.031, ang).mul(face).mul(2.6).add(expN(ang.mul(-16)).mul(0.1)), veil = smoothstep(-0.05, 0.5, c).mul(0.5), dark = mix(vec3(0.036, 0.042, 0.064), vec3(0.009, 0.013, 0.026), h.pow(0.6)).add(vec3(0.75, 0.85, 1).mul(star.add(moon)).mul(veil.oneMinus())).add(vec3(0.045, 0.05, 0.075).mul(veil)), lid = vec3(0.05, 0.05, 0.062).mul(c.mul(0.5).add(1));
    scene.backgroundNode = mix(day.add(mix(dark, lid, cover).mul(N.night)), U.haze, smoothstep(U.fog.mul(0.75).add(0.015), 0, d.y).mul(U.fog.mul(0.6).add(0.4)));
    this.haze(noise, Q); this.drops(Q.fx < 1 ? 900 : 2600); this.motes(Q.fx < 1 ? 110 : 340); this.splash(); scene.add(this.rain, this.air, this.ring);
  }
  // серпанок здалеку й туман біля землі: скільки його на промені погляду, рахується точно, тож жодних площин, що врізаються в стіни
  haze(noise, Q) {
    const H = 1.9, a = cameraPosition.y.max(-0.5), b = positionWorld.y.max(-0.5), t0 = b.sub(a).div(H), t = t0.abs().lessThan(0.03).select(0.03, t0), L = length(positionWorld.sub(cameraPosition)), sum = L.mul(a.div(-H).exp()).mul(t.negate().exp().oneMinus()).div(t), patch = Q.shadow ? texture(noise, positionWorld.xz.mul(0.011).add(U.cloud.mul(3))).r.mul(1.5).add(0.25) : float(1);
    const low = sum.mul(U.low).mul(0.042).mul(patch).negate().exp().oneMinus().mul(0.72), range = smoothstep(U.near, U.far, positionView.z.negate()); this.v.scene.fogNode = fogOf(U.haze.mul(low.mul(0.12).add(1)), low.oneMinus().mul(range.oneMinus()).oneMinus());
  }
  ripple(x, y, z) { if (this.rings.length < 70) this.rings.push({ x, y, z, t: -0.02 }); }
  cloudOf(n, plane) { const g = new THREE.InstancedBufferGeometry(); g.index = plane.index; g.attributes = { ...plane.attributes }; const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; return g; }
  drops(n) {
    const box = vec3(26, 17, 26), s = attribute('seed', 'vec4'), q = positionGeometry, p = fract(s.xyz.add(U.drop)).sub(0.5).mul(box).add(U.eye), side = normalize(cross(U.fall, p.sub(U.eye))), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), near = length(p.sub(U.eye));
    m.positionNode = p.add(U.fall.mul(q.y.mul(s.w.mul(0.35).add(0.45)))).add(side.mul(q.x.mul(near.mul(0.0011).add(0.008)))); m.colorNode = U.haze.mul(1.25); m.opacityNode = uv().y.mul(uv().y.oneMinus()).mul(4).mul(0.34).mul(smoothstep(0.5, 2, near.toVarying())).mul(smoothstep(13, 8, near.toVarying())).mul(U.rain); this.max = n; this.rain = new THREE.Mesh(this.cloudOf(n, new THREE.PlaneGeometry(1, 1)), m); this.rain.frustumCulled = false; this.rain.renderOrder = 7;
  }
  motes(n) { // порошинки, що світяться в сонці
    const s = attribute('seed', 'vec4'), q = positionGeometry, w = U.phase.mul(0.5).add(s.w.mul(40)), p = fract(s.xyz.add(U.mote)).sub(0.5).mul(vec3(15, 8, 15)).add(U.eye).add(vec3(sin(w), sin(w.mul(0.7).add(2)).mul(0.6), sin(w.mul(0.83).add(4))).mul(0.16)), f = p.sub(U.eye), l = length(f), r = normalize(cross(vec3(0, 1, 0), f)), u = normalize(cross(f, r)), k = s.w.mul(0.013).add(0.006), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.positionNode = p.add(r.mul(q.x.mul(k))).add(u.mul(q.y.mul(k))); m.colorNode = U.sun.mul(0.42); m.opacityNode = smoothstep(0.5, 0.1, length(uv().sub(0.5))).mul(smoothstep(0.7, 1.8, l.toVarying())).mul(smoothstep(7, 4.5, l.toVarying())).mul(U.dust).mul(0.55); this.air = new THREE.Mesh(this.cloudOf(n, new THREE.PlaneGeometry(2, 2)), m); this.air.frustumCulled = false; this.air.renderOrder = 7;
  }
  splash() { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), r = length(uv().sub(0.5)).mul(2); m.colorNode = U.haze.mul(1.3); m.opacityNode = smoothstep(0.7, 0.86, r).mul(smoothstep(1, 0.9, r)).mul(0.5).mul(U.rain.max(U.wet.mul(0.8))); this.ring = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), m, 70); this.ring.frustumCulled = false; this.ring.count = 0; this.ring.renderOrder = 6; }
  wind() { return wx.gust; }
  sound() { // дощ і вітер із шуму; гучність — від загального повзунка гри
    const c = Howler.ctx; if (!c || c.state !== 'running' || this.snd) return; const b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; e = e * 0.6 + w * 0.4; d[i] = e + (Math.random() < 0.0025 ? w * 1.6 : 0); } const mk = (type, f, q) => { const s = c.createBufferSource(), a = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; s.loop = true; a.type = type; a.frequency.value = f; a.Q.value = q; g.gain.value = 0; s.connect(a).connect(g).connect(Howler.masterGain); s.start(); return { g: g.gain, f: a.frequency }; }; this.snd = { rain: mk('highpass', 900, 0.4), wind: mk('bandpass', 260, 1.1) };
  }
  update(t, eye) {
    const dt = max(0, min(0.1, t - (this.t ?? t))); this.t = t; const [a, b, k, name] = plan(), s = k * k * (3 - 2 * k); for (const q of KEYS) wx[q] = lerp(a[q], b[q], s); wx.name = name;
    if (this.first) { this.first = false; wx.wet = wx.rain; } wx.wet += (wx.rain > 0.2 ? dt / 18 : -dt / 70); wx.wet = max(0, min(1, wx.wet));
    const T = Date.now() / 1000, puff = 0.62 + 0.38 * Sin(T * 0.43) * Sin(T * 0.17 + 1) + 0.25 * max(0, Sin(T * 0.91 + 2 * Sin(T * 0.2))) ** 3; wx.gust = wx.wind * puff; wx.vx = DIR.x * wx.gust * 5; wx.vz = DIR.z * wx.gust * 5; const { v, Q } = this, { scene, sun, hemi } = v, { over, gold } = wx;
    U.gust.value = wx.gust; U.phase.value += dt * (0.9 + wx.gust * 2.4); U.wet.value = wx.wet; U.over.value = over; U.fog.value = wx.fog; U.dust.value = wx.dust; U.rain.value = wx.rain; U.ring.value = T % 1000; const day = T % 100000; U.cloud.value.set(-day * 0.0035 % 1000, -day * 0.002 % 1000);
    const C = this.c ??= [new THREE.Color(), new THREE.Color()], dim = wx.night, ss = (a, b, x) => { const k = max(0, min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }, isMoon = dim > 0.56, power = (isMoon ? 1.5 * ss(0.58, 0.95, dim) * (1 - 0.8 * over) : 7 * ss(0.54, 0.08, dim) * (1 - 0.95 * over ** 1.3)); C[0].set(0xfff0da).lerp(C[1].set(0xffa65c), gold * 0.8); if (isMoon) C[0].set(0xb4c6f5);
    // сонце й місяць — одне світло: міняє місце, коли обидва згасли, тоді ж раз оновлюється карта тіней міста
    if (isMoon !== this.moon) { this.moon = isMoon; this.day ??= sun.position.clone(); sun.position.copy(isMoon ? N.moon.value : this.day).normalize().multiplyScalar(300); live.shadow?.(); }
    N.night.value = dim; N.lamp.value = ss(0.25, 0.6, dim) * LAMP; N.mist.value = max(wx.fog, wx.rain * 0.35); v.expo = 0.72 * (1 + 0.5 * dim); U.sun.value.copy(C[0]).multiplyScalar(power); sun.color.copy(C[0]); sun.intensity = power; U.toSun.value.copy(sun.position).normalize();
    hemi.intensity = lerp(1.05, 2.1, over) * (1 - 0.12 * gold); hemi.color.set(0xdfeaff).lerp(C[1].set(0xd3dbe2), over).lerp(C[1].set(0xe9d9e6), gold * 0.6); hemi.groundColor.set(0xc9bfae).lerp(C[1].set(0x9fa3a5), over); scene.environmentIntensity = lerp(0.78, 0.68, over) * (1 - 0.15 * gold) * (1 - 0.93 * ss(0, 0.9, dim)); hemi.intensity *= 1 - 0.36 * ss(0, 0.9, dim); hemi.color.lerp(C[1].set(0x9fb0dc), dim * 0.85); hemi.groundColor.lerp(C[1].set(0x4a4a60), dim);
    U.tint.value.setRGB(1 + gold * 0.12, 1 - gold * 0.12, 1 - gold * 0.32); U.grey.value.setRGB(0.5, 0.535, 0.575).multiplyScalar(1 - 0.32 * wx.rain); const H = U.haze.value.copy(this.hz).multiply(U.tint.value).lerp(C[1].setRGB(0.47, 0.5, 0.53).multiplyScalar(1 - 0.28 * wx.rain), max(over, wx.fog)).multiplyScalar((1 - dim) ** 2).add(C[1].setRGB(0.04, 0.045, 0.062).multiplyScalar(dim)); const F = scene.fog; if (F) { this.f0 ??= [Q.far * 0.9 * 0.44, Q.far]; F.color.copy(H); F.near = lerp(this.f0[0], 6, wx.fog ** 0.6); F.far = lerp(this.f0[1], 88, wx.fog ** 0.7); U.near.value = F.near; U.far.value = F.far; } U.low.value = max(wx.low, wx.wet * (1 - wx.rain) * 0.6) * (1 - 0.5 * min(1, wx.gust)); N.clock.value = T % 36000;
    // краплі й порошинки: зсув рахуємо тут, щоб точність не псувалась із часом
    U.eye.value.copy(eye); this.vel.set(wx.vx * 1.1, -19, wx.vz * 1.1); U.fall.value.copy(this.vel).normalize(); const wrap = (o, x, y, z, bx, by, bz, u) => { o.x = (o.x + x * dt / bx) % 1; o.y = (o.y + y * dt / by) % 1; o.z = (o.z + z * dt / bz) % 1; u.value.set(((o.x - eye.x / bx) % 1 + 1) % 1, ((o.y - eye.y / by) % 1 + 1) % 1, ((o.z - eye.z / bz) % 1 + 1) % 1); }; wrap(this.o, this.vel.x, this.vel.y, this.vel.z, 26, 17, 26, U.drop); wrap(this.m, wx.vx * 0.35, -0.05, wx.vz * 0.35, 15, 8, 15, U.mote);
    this.rain.visible = wx.rain > 0.02; this.rain.geometry.instanceCount = max(1, this.max * min(1, wx.rain * 1.2) | 0); this.air.visible = wx.dust > 0.02 && over < 0.95;
    this.sound(); if (this.snd) { const n = Howler.ctx.currentTime; this.snd.rain.g.setTargetAtTime(wx.rain * 0.075, n, 0.4); this.snd.wind.g.setTargetAtTime(wx.gust ** 1.5 * 0.16, n, 0.5); this.snd.wind.f.setTargetAtTime(180 + wx.gust * 330, n, 0.6); }
  }
  // те, чому потрібна земля під ногами: кола від крапель, пил і сміття за вітром
  ground(dt, eye, fx, phys) {
    const R = this.rings, W = this.shots, M = this.M ??= new THREE.Matrix4(); if (wx.rain > 0.1) for (let i = 0; i < 2; i++) if (R.length < 70) { const a = Math.random() * 6.28, r = 1 + 11 * Math.sqrt(Math.random()), x = eye.x + Math.cos(a) * r, z = eye.z + Sin(a) * r, y = phys.floor(x, eye.y + 3, z); if (eye.y - y < 14) R.push({ x, y: y + 0.035, z, t: 0 }); }
    this.rings = R.filter((o) => (o.t += dt) < 0.32); this.rings.forEach((o, i) => { const s = 0.06 + o.t * 0.9; this.ring.setMatrixAt(i, M.makeScale(s, 1, s).setPosition(o.x, o.y, o.z)); }); this.ring.count = this.rings.length; this.ring.visible = this.ring.count > 0; if (this.ring.count) this.ring.instanceMatrix.needsUpdate = true;
    if (!W || wx.gust < 0.45 || wx.wet > 0.3) return; if ((this.next = (this.next ?? 0) - dt) > 0) return; this.next = 0.3 / wx.gust; const a = Math.random() * 6.28, r = 7 + Math.random() * 22, x = eye.x + Math.cos(a) * r, z = eye.z + Sin(a) * r, y = phys.floor(x, 2, z); if (y > 1.2) return;
    W.puff(x, y + 0.25, z, wx.vx * 1.4, 0.15, wx.vz * 1.4, 0.7, 2.6 + Math.random() * 1.6, 2.2, 0xb5a68c, 0.24); if (Math.random() < 0.3) fx.piece({ x, y: y + 0.1, z, vx: wx.vx, vy: 1.4, vz: wx.vz, c: [0x9a8a5a, 0x7d6a3e, 0xc9c2b4][Math.random() * 3 | 0], s: 0.13, l: 4, g: 1.1, flat: true, fl: y });
  }
}
const LAMP = 1;
export const live = { w: null };
// мокрі поверхні: темнішають і блищать, у западинах асфальту стоять калюжі
export function wetten(m, flat, nz, up, Q) {
  const w = U.wet, base = m.roughnessNode ?? float(m.roughness), pud = flat ? smoothstep(0.5, 0.6, nz).mul(up).mul(w) : float(0), P = positionWorld; if (flat && Q.shadow) m.emissiveNode = shine(nz, up, w, pud);
  // пористе темнішає сильніше, де вода стікає й збирається
  const soak = flat || !Q.shadow ? w : w.mul(smoothstep(0.25, 0.7, nz).mul(0.5).add(0.62)); m.colorNode = m.colorNode.mul(mix(float(1), float(0.62), soak.mul(flat ? 1 : 0.7))).mul(mix(float(1), float(0.6), pud)); m.roughnessNode = mix(base, base.mul(flat ? 0.45 : 0.5), soak).mul(mix(float(1), float(0.1), pud)).max(0.04);
  if (!flat || !Q.shadow || !m.normalNode) return;
  // вода в калюжі рівна: фактура дна її не мне, лише кола від крапель
  const ring = (k, s) => { const g = P.xz.mul(k).add(s), c = floor(g), h = mx_cell_noise_float(vec3(c, s)), t = fract(U.ring.mul(0.9).add(h)), f = fract(g).sub(0.5).sub(vec2(h.sub(0.5), fract(h.mul(7.3)).sub(0.5)).mul(0.4)), l = length(f).max(0.001), e = l.sub(t.mul(0.42)); return f.div(l).mul(sin(e.mul(55)).mul(smoothstep(0.1, 0, e.abs())).mul(t.oneMinus())); }, r = ring(1.7, 0.3).add(ring(2.6, 4.1)).mul(U.rain.mul(0.28)), flatN = cameraViewMatrix.mul(vec4(r.x, 1, r.y, 0)).xyz;
  m.normalNode = normalize(mix(m.normalNode, flatN, pud.mul(0.94)));
}
