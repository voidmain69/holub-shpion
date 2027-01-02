// Та сама сцена, що в грі, але зі справжнім світлом: небо з фото, лінійні кольори, плівкова тональна крива.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { attribute, uniform, vec3 } from 'three/tsl';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Weather, live } from './weather.js';
import { N } from './night.js';
import { Post } from './post.js';
import { Feel, feelPower } from './feel.js';
import { blur } from './lens.js';
import { Trails } from './air.js';
import { hush, Place } from './place.js';
import { loadCity, noiseTex, RealCity } from './city.js';
import { loadCat, warmCats } from './cats.js';
import { loadPeople } from './people.js';
import { createView as baseView, Q, models } from 'base:view.js';
export { QUALITY, qualityId, Q, models, LOOK, applyLook } from 'base:view.js';

THREE.ColorManagement.enabled = true;
// вершинні кольори гри записані в sRGB, а світло тепер рахується лінійно
const raw = THREE.NodeMaterial.prototype.setupDiffuseColor;
THREE.NodeMaterial.prototype.setupDiffuseColor = function (b) { if (!this.vertexColors || !b.geometry.hasAttribute('color')) return raw.call(this, b); const keep = this.colorNode, c = attribute('color', 'vec4'); this.vertexColors = false; this.colorNode = (keep ? vec3(keep) : vec3(1)).mul(c.rgb.pow(vec3(2.2))); if (this.transparent) { const o = this.opacityNode; this.opacityNode = (o ?? 1) === 1 ? c.a.mul(this.opacity) : o; raw.call(this, b); this.opacityNode = o; } else raw.call(this, b); this.colorNode = keep; this.vertexColors = true; };

export const real = { dove: null };
export async function createView(canvas) {
  const at = import.meta.env.BASE_URL, [v, sky, dove, parts, cat] = await Promise.all([baseView(canvas), new HDRLoader().loadAsync(at + 'sky.hdr'), new GLTFLoader().loadAsync(at + 'pigeon.glb'), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(at + 'city.glb'), new GLTFLoader().loadAsync(at + 'cat.glb'), loadPeople(at + 'people.bin')]); await loadCity(parts, Q); real.dove = dove; loadCat(cat); const t0 = performance.now(); warmCats(); const t1 = performance.now(); if (location.search.includes('debug')) console.info('warm', t1 - t0 | 0, performance.now() - t1 | 0);
  const { r, scene, sun } = v; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; v.expo = r.toneMappingExposure = 0.72; v.feel = () => new Feel(); v.feelPower = feelPower; v.blur = blur; blur.on = !!Q.shadow; const trails = new Trails(); v.life = (g, dt) => { live.g = g; live.gt = performance.now(); trails.step(g, dt); live.tracks?.step(g); };
  // де на фото сонце: туди ж ставимо й світло
  const { data: d, width: w, height: h } = sky.image; let top = -1, bi = 0; for (let i = 0; i < w * h; i++) { const q = d[i * 4] + d[i * 4 + 1]; if (q > top) { top = q; bi = i; } } const az = ((bi % w) / w) * Math.PI * 2 - Math.PI, el = (0.5 - ((bi / w) | 0) / h) * Math.PI;
  N.moon.value.set(Math.cos(az + 2.3) * 0.68, 0.73, Math.sin(az + 2.3) * 0.68).normalize();
  const hz = [0, 0, 0]; { let n = 0; const y = Math.floor(h * 0.485); for (let x = 0; x < w; x += 4, n++) for (let c = 0; c < 3; c++) hz[c] += THREE.DataUtils.fromHalfFloat ? (d instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(d[(y * w + x) * 4 + c]) : d[(y * w + x) * 4 + c]) : 0; for (let c = 0; c < 3; c++) hz[c] /= n; } // колір обрію — для серпанку
  sky.mapping = THREE.EquirectangularReflectionMapping; v.sky.visible = false; const set = v.setCity;
  const light = () => { scene.background = scene.environment = sky; scene.environmentIntensity = 0.95; v.hemi.intensity = 2.7; v.hemi.color.set(0xdfeaff); v.hemi.groundColor.set(0xc9bfae); sun.color.set(0xfff0da); sun.intensity = 3.9; sun.position.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(300); scene.fog?.color.setRGB(...hz, THREE.LinearSRGBColorSpace); if (Q.shadow) sun.shadow.needsUpdate = true; if (live.w) live.w.moon = null; };
  // місто гри лишається для зіткнень, кольору уламків і затемнення, але його не видно
  const zoneK = uniform(1), dress = (c, W) => { const zm = c.zone.material = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }); zm.colorNode = vec3(1, 0.3, 0.05).mul(N.night.mul(-0.6).add(1)); zm.opacityNode = attribute('color', 'vec4').a.mul(zoneK); const old = c.group.children.filter((o) => o.isMesh && !o.isInstancedMesh && o !== c.zone); for (const o of old) { o.visible = false; o.castShadow = false; } const n = new RealCity(W, models, c, Q), place = new Place(W); c.group.add(n.g); live.shadow = () => { if (Q.shadow) { n.whole(); sun.shadow.needsUpdate = true; } }; const up = c.update.bind(c); c.update = (t, eye, ...a) => { up(t, eye, ...a); n.update(eye); live.w.update(t, eye); const dt = Math.max(0, Math.min(0.1, t - (n.t ?? t))), g = live.g && performance.now() - live.gt < 200 ? live.g : null; n.t = t; n.air.update(dt, eye); if (g) place.update(dt, eye, Math.hypot(g.pos.vx, g.pos.vy, g.pos.vz)); else hush(); zoneK.value = c.zone.material.opacity * (1 - 0.45 * N.night.value); if (live.warm && !live.warm()) live.warm = null; }; const lv = c.leaves.bind(c); c.leaves = (dt, eye, fx, phys) => { lv(dt * (0.5 + live.w.wind() * 2.5), eye, fx, phys); live.w.ground(dt, eye, fx, phys); }; const col = c.colorAt.bind(c); c.colorAt = (x, y, z) => { const q = col(x, y, z), l = q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11; return q.map((u) => Math.min(255, (l + (u - l) * 0.4) * 0.7)); }; };
  const plain = scene.background; light(); import('./prewarm.js').then((m) => { live.warm = m.prewarm(scene); }); live.w = new Weather(v, sky, hz, noiseTex(), Q); const post = (v.post = new Post(v, Q)); v.draw = () => post.draw(); v.setCity = (W) => { scene.background = plain; const c = set(W); light(); dress(c, W); return c; };
  return v;
}
