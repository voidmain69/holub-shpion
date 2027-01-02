// Обробка кадру й рухомі тіні. На «Низькій» якості обидві вимкнені: кадр малюється напряму, як раніше.
import * as THREE from 'three/webgpu';
import { float, length, luminance, max, mix, pass, positionWorld, normalWorld, rand, renderOutput, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { wx } from './weather.js';
import { N } from './night.js';
import { Meter } from './meter.js';
import { Lens } from './lens.js';

// ---------- тіні персонажів: маленька карта довкола гравця, щокадру. Місто має свою, нерухому ----------
const SPAN = 30, DEEP = 130, VP = uniform(new THREE.Matrix4()), blobK = uniform(0.32); let depth = null;
export function castShadow(Q, gpu) {
  if (!Q.shadow) return float(1); const S = Q.shadow > 1024 ? 2048 : 1024; depth = new THREE.DepthTexture(S, S); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
  const q = VP.mul(vec4(positionWorld.add(normalWorld.mul(0.05)), 1)).xyz, at = vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)), z = (gpu ? q.z : q.z.mul(0.5).add(0.5)).sub(0.0006), t = 1.1 / S, tap = (x, y) => texture(depth, at.add(vec2(x * t, y * t))).compare(z);
  const lit = tap(0, 0).mul(2).add(tap(1, 1)).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1)).div(6), e = at.sub(0.5).abs(), edge = smoothstep(0.49, 0.42, max(e.x, e.y)).mul(smoothstep(1, 0.97, z)); return mix(float(1), lit, edge);
}
export class Post {
  constructor(v, Q) {
    this.v = v; this.Q = Q; this.on = !!Q.shadow; this.seen = new WeakSet(); if (!this.on) return; const { r, scene, cam } = v;
    this.rt = new THREE.RenderTarget(depth.image.width, depth.image.height, { depthTexture: depth }); this.sc = new THREE.Scene(); this.sc.matrixWorldAutoUpdate = true; const m = (this.sc.overrideMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })); m.colorNode = vec4(0, 0, 0, 1); this.lc = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 1, DEEP * 2); this.lc.layers.set(1); this.f = new THREE.Vector3(); this.d = new THREE.Vector3(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3();
    // кадр: сяйво → плівкова крива → кольори за погодою → віньєтка й зерно
    this.lens = new Lens(v); this.t = performance.now(); const sp = (this.sp = pass(scene, cam)), c = sp.getTextureNode('output'), G = (this.G = { cold: uniform(new THREE.Vector3(1, 1, 1)), hot: uniform(new THREE.Vector3(1, 1, 1)), sat: uniform(1), con: uniform(1), grain: uniform(0.02), seed: uniform(0) }); this.bloom = bloom(c, 0.3, 0.55, 1); this.bloom.smoothWidth.value = 0.5; this.bloom.setResolutionScale?.(Q.shadow > 1024 ? 0.5 : 0.35);
    // промені читають карту тіней міста, а вона з'являється лише з першим кадром: тоді кадр збирається вдруге
    this.look = (map) => { const d = sp.getTextureNode('depth'), q = renderOutput(vec4(this.lens.see(c, d, map && this.lens.shafts(d, map, v.gpu)).rgb.add(this.bloom.rgb), 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace).rgb, l = luminance(q), t = q.mul(mix(G.cold, G.hot, smoothstep(0.12, 0.75, l))), s = mix(vec3(luminance(t)), t, G.sat), k = mix(s, s.mul(s).mul(s.mul(-2).add(3)), G.con.sub(1)), vig = smoothstep(0.45, 0.98, length(uv().sub(0.5).mul(vec2(1.15, 1)))).mul(0.34).oneMinus(), g = rand(uv().add(G.seed)).sub(0.5).mul(G.grain).mul(l.oneMinus().mul(0.7).add(0.3));
    return vec4(k.mul(vig).add(g).clamp(0, 1), 1); };
    this.meter = new Meter(r, sp.renderTarget.texture); this.pipe = new THREE.RenderPipeline(r); this.pipe.outputColorTransform = false; this.pipe.outputNode = this.look(null);
  }
  // темні кружечки під ногами: тепер це лише м'який дотик до землі, а форму дає справжня тінь
  blob(o) { const m = o.material; if (this.seen.has(m)) return; this.seen.add(m); m.opacityNode = smoothstep(0.5, 0.08, length(uv().sub(0.5))).mul(blobK); m.needsUpdate = true; }
  cast() {
    const { v, lc, f, d } = this, { sun, cam, scene } = v, L = this.sc.children; L.length = 0; cam.getWorldDirection(d); d.y = 0; f.copy(cam.position).addScaledVector(d.normalize(), 15);
    for (const o of scene.children) { const u = o.userData; if (u.blob) this.blob(o); if (!u.cast || !o.visible || (!o.isInstancedMesh && o.position.y > -60 && Math.hypot(o.position.x - f.x, o.position.z - f.z) > 70)) continue; if (o.isInstancedMesh) { if (o.count) { o.layers.enable(1); L.push(o); } } else { o.traverse((q) => { if (q.isMesh) { if (q.material.transparent || q.userData.blob) q.layers.disable(1); else q.layers.enable(1); } }); L.push(o); } }
    // центр карти рухається цілими текселями, щоб край тіні не тремтів
    const dir = this.a.copy(sun.position).normalize(); lc.position.copy(dir); lc.up.set(0, 1, 0); lc.lookAt(0, 0, 0); const X = this.b.setFromMatrixColumn(lc.matrix.makeRotationFromQuaternion(lc.quaternion), 0).clone(), Y = this.b.setFromMatrixColumn(lc.matrix, 1).clone(), T = SPAN * 2 / depth.image.width, x = f.dot(X), y = f.dot(Y); f.addScaledVector(X, Math.round(x / T) * T - x).addScaledVector(Y, Math.round(y / T) * T - y);
    lc.position.copy(f).addScaledVector(dir, DEEP); lc.coordinateSystem = v.r.coordinateSystem; lc.updateProjectionMatrix(); lc.updateMatrixWorld(true); VP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
    const r = v.r; r.setRenderTarget(this.rt); r.render(this.sc, lc); r.setRenderTarget(null);
  }
  draw() {
    const { v } = this; v.r.toneMappingExposure = v.expo * (this.on ? this.meter.step() : 1); if (!this.on) { v.r.render(v.scene, v.cam); return; } const { G } = this, n = N.night.value, { over, gold, fog, rain } = wx, mixv = (u, a) => { u.value.set(1, 1, 1); for (const [k, x, y, z] of a) u.value.multiply(this.a.set(1 + (x - 1) * k, 1 + (y - 1) * k, 1 + (z - 1) * k)); };
    mixv(G.cold, [[1 - over, 0.95, 0.99, 1.06], [gold * (1 - n), 1.02, 0.95, 1.05], [over * (1 - n), 0.96, 1, 1.03], [n, 0.97, 0.99, 1.04]]); mixv(G.hot, [[1 - over, 1.03, 1, 0.95], [gold * (1 - n), 1.05, 1, 0.9], [n, 1.04, 1, 0.95]]);
    G.sat.value = 1.06 - 0.16 * over + 0.08 * gold - 0.06 * n; G.con.value = 1.22 - 0.1 * fog - 0.04 * rain; G.grain.value = 0.022 + 0.022 * n; G.seed.value = performance.now() % 997 / 997;
    const B = this.bloom; B.threshold.value = 1.5 - 0.7 * n; B.strength.value = 0.22 + 0.12 * gold + 0.16 * fog + 0.1 * n; blobK.value = 0.16 + 0.24 * Math.max(over, n); this.cast(); const now = performance.now(); this.lens.step(Math.min(0.1, (now - this.t) / 1000)); this.t = now; const map = v.sun.shadow.map?.depthTexture; if (map && map !== this.map) { this.map = map; this.pipe.outputNode = this.look(map); this.pipe.needsUpdate = true; } this.pipe.render(); this.meter.read();
  }
}
